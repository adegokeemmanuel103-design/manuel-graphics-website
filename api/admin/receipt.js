const { authenticateAdmin, config, readJson, respond, supabase, validReference } = require("../../lib/backend");

module.exports = async (req, res) => {
  if (req.method !== "POST") return respond(res, 405, { error: "Method not allowed." });
  if (!config().configured) return respond(res, 503, { error: "Admin dashboard is not configured yet." });
  try {
    if (!await authenticateAdmin(req)) return respond(res, 401, { error: "Administrator sign-in is required." });
    const body = await readJson(req);
    if (!validReference(body.reference)) return respond(res, 400, { error: "Invalid order reference." });
    const { data: orders } = await supabase(
      `/rest/v1/orders?reference=eq.${encodeURIComponent(body.reference)}&select=receipt_path,reference_files&limit=1`
    );
    if (!orders.length) return respond(res, 404, { error: "Order not found." });
    const referenceFiles = Array.isArray(orders[0].reference_files) ? orders[0].reference_files : [];
    const path = body.path || orders[0].receipt_path;
    const bucket = path === orders[0].receipt_path
      ? "receipts"
      : referenceFiles.includes(path) ? "references" : null;
    if (!path || !bucket) return respond(res, 404, { error: "No matching private file is available." });
    const { data } = await supabase(
      `/storage/v1/object/sign/${bucket}/${path}`,
      { method: "POST", body: JSON.stringify({ expiresIn: 60 }) }
    );
    const signedUrl = data.signedURL || data.signedUrl;
    if (!signedUrl) throw new Error("Storage did not return a signed receipt link.");
    respond(res, 200, {
      url: signedUrl.startsWith("http") ? signedUrl : `${config().url}/storage/v1${signedUrl}`
    });
  } catch (error) {
    console.error("Receipt access failed:", error.message);
    respond(res, 500, { error: "The private receipt could not be opened." });
  }
};
