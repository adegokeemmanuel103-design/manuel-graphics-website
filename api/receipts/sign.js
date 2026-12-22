const crypto = require("node:crypto");
const {
  config,
  createSignedUpload,
  readJson,
  requireOrderAccess,
  respond,
  safeFileName
} = require("../../lib/backend");

const allowedTypes = new Set(["image/jpeg", "image/png", "application/pdf"]);

module.exports = async (req, res) => {
  if (req.method !== "POST") return respond(res, 405, { error: "Method not allowed." });
  if (!config().configured) return respond(res, 503, { error: "Receipt storage is not configured yet." });
  try {
    const body = await readJson(req);
    const order = await requireOrderAccess(body.reference, body.accessToken);
    if (!order) return respond(res, 403, { error: "Order reference or access token is invalid." });
    if (!["Awaiting Payment", "Receipt Submitted", "Payment Verification Pending"].includes(order.status)) {
      return respond(res, 409, { error: "This order cannot accept a receipt in its current status." });
    }
    if (typeof body.contentType !== "string" || !allowedTypes.has(body.contentType)) {
      return respond(res, 400, { error: "Upload a JPG, JPEG, PNG, or PDF receipt." });
    }
    if (!Number.isInteger(body.size) || body.size < 1 || body.size > 5 * 1024 * 1024) {
      return respond(res, 400, { error: "Receipt files must be no larger than 5 MB." });
    }
    const extension = body.contentType === "application/pdf" ? "pdf" :
      body.contentType === "image/png" ? "png" : "jpg";
    const path = `${order.reference}/${crypto.randomUUID()}-${safeFileName(body.name || `receipt.${extension}`)}`;
    const signed = await createSignedUpload("receipts", path, body.contentType);
    respond(res, 200, { path, ...signed });
  } catch (error) {
    console.error("Receipt upload authorization failed:", error.message);
    respond(res, 500, { error: "We could not prepare a secure receipt upload." });
  }
};
