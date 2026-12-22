const crypto = require("node:crypto");

function config() {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const adminEmail = process.env.ADMIN_EMAIL;
  return {
    url: url && url.replace(/\/+$/, ""),
    anonKey,
    serviceKey,
    adminEmail: adminEmail && adminEmail.trim().toLowerCase(),
    configured: Boolean(url && anonKey && serviceKey && adminEmail)
  };
}

function respond(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function readJson(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  if (typeof req.body === "string") {
    try {
      return Promise.resolve(JSON.parse(req.body || "{}"));
    } catch {
      return Promise.reject(new Error("Invalid JSON request."));
    }
  }
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 64 * 1024) {
        reject(new Error("Request is too large."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new Error("Invalid JSON request."));
      }
    });
    req.on("error", reject);
  });
}

async function supabase(path, options = {}) {
  const settings = config();
  if (!settings.configured) throw new Error("Backend is not configured.");
  const response = await fetch(`${settings.url}${path}`, {
    ...options,
    headers: {
      apikey: settings.serviceKey,
      Authorization: `Bearer ${settings.serviceKey}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers
    }
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!response.ok) {
    const error = new Error(
      typeof data === "object" && data && data.message
        ? data.message
        : "Backend request failed."
    );
    error.status = response.status;
    throw error;
  }
  return { data, response };
}

async function authenticateAdmin(req) {
  const settings = config();
  const authorization = req.headers.authorization || "";
  if (!authorization.startsWith("Bearer ")) return null;
  const response = await fetch(`${settings.url}/auth/v1/user`, {
    headers: {
      apikey: settings.anonKey,
      Authorization: authorization
    }
  });
  if (!response.ok) return null;
  const user = await response.json();
  return user.email && user.email.toLowerCase() === settings.adminEmail
    ? user
    : null;
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function newOrderReference() {
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const suffix = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `MG-${date}-${suffix}`;
}

function validReference(value) {
  return typeof value === "string" && /^MG-\d{8}-[A-F0-9]{8}$/.test(value);
}

function validToken(value) {
  return typeof value === "string" && /^[A-Fa-f0-9]{64}$/.test(value);
}

function safeFileName(value) {
  return String(value || "upload")
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .slice(-100);
}

async function requireOrderAccess(reference, token) {
  if (!validReference(reference) || !validToken(token)) return null;
  const result = await supabase(
    `/rest/v1/orders?reference=eq.${encodeURIComponent(reference)}&select=reference,access_token_hash,status,receipt_path,reference_files&limit=1`
  );
  const order = result.data[0];
  if (!order) return null;
  const actual = Buffer.from(hashToken(token), "hex");
  const expected = Buffer.from(order.access_token_hash, "hex");
  return actual.length === expected.length &&
    crypto.timingSafeEqual(actual, expected)
    ? order
    : null;
}

async function createSignedUpload(bucket, path, contentType) {
  const settings = config();
  const { data } = await supabase(
    `/storage/v1/object/upload/sign/${bucket}/${path}`,
    {
      method: "POST",
      body: JSON.stringify({ contentType, upsert: false })
    }
  );
  const signedUrl = data.signedURL || data.url;
  if (!signedUrl) throw new Error("Storage did not return an upload URL.");
  const absoluteUrl = signedUrl.startsWith("http")
    ? signedUrl
    : `${settings.url}/storage/v1${signedUrl.startsWith("/") ? signedUrl : `/${signedUrl}`}`;
  return {
    url: absoluteUrl,
    token: data.token
  };
}

module.exports = {
  authenticateAdmin,
  config,
  createSignedUpload,
  hashToken,
  newOrderReference,
  readJson,
  requireOrderAccess,
  respond,
  safeFileName,
  supabase,
  validReference,
  validToken
};
