const crypto = require("node:crypto");
const services = require("../lib/catalog.json");
const {
  config,
  hashToken,
  newOrderReference,
  readJson,
  respond,
  supabase
} = require("../lib/backend");

module.exports = async (req, res) => {
  if (req.method !== "POST") return respond(res, 405, { error: "Method not allowed." });
  if (!config().configured) return respond(res, 503, { error: "Online order storage is not configured yet. Please contact Manuel Graphics on WhatsApp." });

  try {
    const body = await readJson(req);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const whatsapp = typeof body.whatsapp === "string" ? body.whatsapp.trim() : "";
    const details = typeof body.details === "string" ? body.details.trim() : "";
    const service = services.find(item => item.name === body.service);
    if (name.length < 2 || name.length > 100) return respond(res, 400, { error: "Enter a name between 2 and 100 characters." });
    if (!/^[+()\d\s-]{7,24}$/.test(whatsapp)) return respond(res, 400, { error: "Enter a valid WhatsApp number." });
    if (!service) return respond(res, 400, { error: "Choose one of the listed design services." });
    if (details.length < 5 || details.length > 3000) return respond(res, 400, { error: "Describe your design in 5 to 3,000 characters." });

    const reference = newOrderReference();
    const accessToken = crypto.randomBytes(32).toString("hex");
    const order = {
      reference,
      customer_name: name,
      customer_whatsapp: whatsapp,
      service: service.name,
      price_naira: service.price,
      details,
      status: "Awaiting Payment",
      access_token_hash: hashToken(accessToken)
    };
    await supabase("/rest/v1/orders", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(order)
    });
    respond(res, 201, {
      reference,
      accessToken,
      service: service.name,
      displayPrice: service.displayPrice,
      status: "Awaiting Payment"
    });
  } catch (error) {
    console.error("Order submission failed:", error.message);
    respond(res, error.message === "Backend is not configured." ? 503 : 500, {
      error: "We could not save your order. Please try again or contact Manuel Graphics on WhatsApp."
    });
  }
};
