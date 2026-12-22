const assert = require("node:assert/strict");
const { afterEach, beforeEach, test } = require("node:test");
const ordersHandler = require("../api/orders");
const configHandler = require("../api/config");
const receiptSignHandler = require("../api/receipts/sign");
const receiptCompleteHandler = require("../api/receipts/complete");
const adminPortfolioHandler = require("../api/admin/portfolio");
const adminOrdersHandler = require("../api/admin/orders");
const { hashToken } = require("../lib/backend");

function responseHarness() {
  return {
    statusCode: 200,
    headers: {},
    body: "",
    setHeader(name, value) { this.headers[name] = value; },
    end(value) { this.body = value; },
    json() { return JSON.parse(this.body); }
  };
}

function request(method, body, headers = {}) {
  return { method, body, headers };
}

const originalFetch = global.fetch;
const originalEnv = { ...process.env };

beforeEach(() => {
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_ANON_KEY = "public-test-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "private-test-service-key";
  process.env.ADMIN_EMAIL = "admin@example.test";
});

afterEach(() => {
  global.fetch = originalFetch;
  for (const key of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "ADMIN_EMAIL"]) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

test("order creation stores server-selected service price and only a token hash", async () => {
  let inserted;
  global.fetch = async (url, options) => {
    assert.match(String(url), /\/rest\/v1\/orders$/);
    inserted = JSON.parse(options.body);
    return new Response(null, { status: 201 });
  };

  const res = responseHarness();
  await ordersHandler(request("POST", {
    name: "Ada Design",
    whatsapp: "+234 913 141 0628",
    service: "Premium Flyer",
    details: "A premium launch flyer with the supplied text."
  }), res);

  const result = res.json();
  assert.equal(res.statusCode, 201);
  assert.match(result.reference, /^MG-\d{8}-[A-F0-9]{8}$/);
  assert.equal(result.displayPrice, "₦4,500");
  assert.equal(inserted.price_naira, 4500);
  assert.equal(inserted.status, "Awaiting Payment");
  assert.equal(inserted.access_token_hash, hashToken(result.accessToken));
  assert.notEqual(inserted.access_token_hash, result.accessToken);
});

test("order creation accepts multiple services and computes the aggregate price on the server", async () => {
  let inserted;
  global.fetch = async (url, options) => {
    assert.match(String(url), /\/rest\/v1\/orders$/);
    inserted = JSON.parse(options.body);
    return new Response(null, { status: 201 });
  };

  const res = responseHarness();
  await ordersHandler(request("POST", {
    name: "Ada Design",
    whatsapp: "09131410628",
    services: ["Simple Flyer", "Premium Flyer", "YouTube Thumbnail"],
    price_naira: 1,
    details: "Three designs for a product campaign."
  }), res);

  const result = res.json();
  assert.equal(res.statusCode, 201);
  assert.deepEqual(inserted.items, [
    { service: "Simple Flyer", price_naira: 3000 },
    { service: "Premium Flyer", price_naira: 4500 },
    { service: "YouTube Thumbnail", price_naira: 3000 }
  ]);
  assert.equal(inserted.price_naira, 10500);
  assert.equal(result.total, 10500);
  assert.equal(result.displayPrice, "₦10,500");
  assert.equal(result.items.length, 3);
  assert.equal(inserted.status, "Awaiting Payment");
});

test("order creation rejects services outside the published catalogue", async () => {
  global.fetch = async () => { throw new Error("Should not call the database."); };
  const res = responseHarness();
  await ordersHandler(request("POST", {
    name: "Ada Design",
    whatsapp: "09131410628",
    service: "AI video advertising",
    details: "Please create a video."
  }), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.json().error, /published catalogue/);
});

test("order creation rejects duplicate service selections", async () => {
  global.fetch = async () => { throw new Error("Should not call the database."); };
  const res = responseHarness();
  await ordersHandler(request("POST", {
    name: "Ada Design",
    whatsapp: "09131410628",
    services: ["Simple Flyer", "Simple Flyer"],
    details: "A simple flyer with the supplied text."
  }), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.json().error, /different services/);
});

test("portfolio upload paths are grouped by the real project title", async () => {
  let storageUrl;
  global.fetch = async (url) => {
    if (String(url).includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ email: "admin@example.test" }), { status: 200 });
    }
    storageUrl = String(url);
    return new Response(JSON.stringify({ signedURL: "/object/upload/sign/portfolio/path", token: "upload-token" }), { status: 200 });
  };

  const res = responseHarness();
  await adminPortfolioHandler(request("POST", {
    action: "upload",
    title: "Eco Card Advert",
    name: "original-image.png",
    contentType: "image/png",
    size: 1024
  }, { authorization: "Bearer valid-admin-token" }), res);

  assert.equal(res.statusCode, 200);
  assert.match(res.json().path, /^projects\/eco-card-advert\/[0-9a-f-]+\.png$/);
  assert.match(storageUrl, /\/storage\/v1\/object\/upload\/sign\/portfolio\/projects\/eco-card-advert\//);
});

test("public configuration never exposes the service-role key", async () => {
  global.fetch = async () => new Response("[]", { status: 200 });
  const res = responseHarness();
  await configHandler(request("GET"), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().configured, true);
  assert.equal(res.json().supabaseAnonKey, "public-test-key");
  assert.equal(JSON.stringify(res.json()).includes("private-test-service-key"), false);
});

test("receipt upload signing requires a matching order access token", async () => {
  let calledStorage = false;
  global.fetch = async (url) => {
    if (String(url).includes("/rest/v1/orders?")) {
      return new Response(JSON.stringify([{
        reference: "MG-20261222-AB12CD34",
        access_token_hash: hashToken("a".repeat(64)),
        status: "Awaiting Payment",
        receipt_path: null
      }]), { status: 200 });
    }
    calledStorage = true;
    return new Response(JSON.stringify({ signedURL: "/object/upload/sign/receipts/file", token: "upload-token" }), { status: 200 });
  };

  const res = responseHarness();
  await receiptSignHandler(request("POST", {
    reference: "MG-20261222-AB12CD34",
    accessToken: "b".repeat(64),
    contentType: "application/pdf",
    name: "receipt.pdf",
    size: 1024
  }), res);

  assert.equal(res.statusCode, 403);
  assert.equal(calledStorage, false);
});

test("receipt upload signing creates only private-bucket upload URLs for valid owners", async () => {
  let storageUrl;
  global.fetch = async (url) => {
    if (String(url).includes("/rest/v1/orders?")) {
      return new Response(JSON.stringify([{
        reference: "MG-20261222-AB12CD34",
        access_token_hash: hashToken("a".repeat(64)),
        status: "Awaiting Payment",
        receipt_path: null
      }]), { status: 200 });
    }
    storageUrl = String(url);
    return new Response(JSON.stringify({ signedURL: "/object/upload/sign/receipts/file", token: "upload-token" }), { status: 200 });
  };

  const res = responseHarness();
  await receiptSignHandler(request("POST", {
    reference: "MG-20261222-AB12CD34",
    accessToken: "a".repeat(64),
    contentType: "image/png",
    name: "receipt.png",
    size: 1024
  }), res);

  assert.equal(res.statusCode, 200);
  assert.match(storageUrl, /\/storage\/v1\/object\/upload\/sign\/receipts\//);
  assert.equal(res.json().token, "upload-token");
});

test("one receipt completes the order upload without approving payment", async () => {
  let update;
  global.fetch = async (url, options = {}) => {
    if (String(url).includes("/rest/v1/orders?") && options.method !== "PATCH") {
      return new Response(JSON.stringify([{
        reference: "MG-20261222-AB12CD34",
        access_token_hash: hashToken("a".repeat(64)),
        status: "Awaiting Payment",
        receipt_path: null,
        reference_files: []
      }]), { status: 200 });
    }
    if (String(url).includes("/storage/v1/object/receipts/") && options.method === "HEAD") {
      return new Response(null, { status: 200 });
    }
    if (options.method === "PATCH") {
      update = JSON.parse(options.body);
      return new Response(null, { status: 204 });
    }
    throw new Error("Unexpected backend request.");
  };

  const res = responseHarness();
  await receiptCompleteHandler(request("POST", {
    reference: "MG-20261222-AB12CD34",
    accessToken: "a".repeat(64),
    path: "MG-20261222-AB12CD34/receipt.png"
  }), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.json().status, "Receipt Submitted");
  assert.equal(update.status, "Receipt Submitted");
  assert.notEqual(update.status, "Payment Approved");
});

test("admin status changes require an authenticated allowlisted administrator", async () => {
  let restWasCalled = false;
  global.fetch = async url => {
    if (String(url).includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ email: "someone-else@example.test" }), { status: 200 });
    }
    restWasCalled = true;
    return new Response("[]", { status: 200 });
  };
  const res = responseHarness();
  await adminOrdersHandler(request("PATCH", {
    reference: "MG-20261222-AB12CD34",
    status: "Payment Approved"
  }, { authorization: "Bearer user-token" }), res);
  assert.equal(res.statusCode, 401);
  assert.equal(restWasCalled, false);
});

test("orders cannot be completed before payment has been approved", async () => {
  let patchWasCalled = false;
  global.fetch = async (url, options = {}) => {
    if (String(url).includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ email: "admin@example.test" }), { status: 200 });
    }
    if (options.method === "PATCH") patchWasCalled = true;
    return new Response(JSON.stringify([{
      reference: "MG-20261222-AB12CD34",
      customer_whatsapp: "09131410628",
      status: "Awaiting Payment"
    }]), { status: 200 });
  };
  const res = responseHarness();
  await adminOrdersHandler(request("PATCH", {
    reference: "MG-20261222-AB12CD34",
    status: "Completed"
  }, { authorization: "Bearer valid-admin-token" }), res);
  assert.equal(res.statusCode, 409);
  assert.equal(patchWasCalled, false);
});
