const crypto = require("node:crypto");
const {
  config,
  createSignedUpload,
  readJson,
  requireOrderAccess,
  respond,
  safeFileName
} = require("../../lib/backend");

const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

module.exports = async (req, res) => {
  if (req.method !== "POST") return respond(res, 405, { error: "Method not allowed." });
  if (!config().configured) return respond(res, 503, { error: "Secure reference-image storage is not configured yet." });
  try {
    const body = await readJson(req);
    const order = await requireOrderAccess(body.reference, body.accessToken);
    if (!order) return respond(res, 403, { error: "Order reference or access token is invalid." });
    if (Array.isArray(order.reference_files) && order.reference_files.length >= 6) {
      return respond(res, 409, { error: "An order can include no more than six reference images." });
    }
    if (!allowedTypes.has(body.contentType)) return respond(res, 400, { error: "Reference images must be JPG, PNG, or WebP." });
    if (!Number.isInteger(body.size) || body.size < 1 || body.size > 5 * 1024 * 1024) {
      return respond(res, 400, { error: "Reference images must be no larger than 5 MB each." });
    }
    const extension = body.contentType === "image/png" ? "png" :
      body.contentType === "image/webp" ? "webp" : "jpg";
    const path = `${order.reference}/${crypto.randomUUID()}-${safeFileName(body.name || `reference.${extension}`)}`;
    const signed = await createSignedUpload("references", path, body.contentType);
    respond(res, 200, { path, ...signed });
  } catch (error) {
    console.error("Reference upload authorization failed:", error.message);
    respond(res, 500, { error: "We could not prepare a secure reference-image upload." });
  }
};
