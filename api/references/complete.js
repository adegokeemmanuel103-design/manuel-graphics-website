const {
  config,
  readJson,
  requireOrderAccess,
  respond,
  supabase
} = require("../../lib/backend");

module.exports = async (req, res) => {
  if (req.method !== "POST") return respond(res, 405, { error: "Method not allowed." });
  if (!config().configured) return respond(res, 503, { error: "Secure reference-image storage is not configured yet." });
  try {
    const body = await readJson(req);
    const order = await requireOrderAccess(body.reference, body.accessToken);
    if (!order) return respond(res, 403, { error: "Order reference or access token is invalid." });
    if (typeof body.path !== "string" || !body.path.startsWith(`${order.reference}/`) ||
        body.path.includes("..")) {
      return respond(res, 400, { error: "The reference-image path is invalid." });
    }
    const { response } = await supabase(
      `/storage/v1/object/references/${body.path}`,
      { method: "HEAD" }
    );
    if (!response.ok) return respond(res, 400, { error: "The uploaded reference image could not be verified." });
    const { data } = await supabase(
      `/rest/v1/orders?reference=eq.${encodeURIComponent(order.reference)}&select=reference_files&limit=1`
    );
    const paths = Array.isArray(data[0]?.reference_files) ? data[0].reference_files : [];
    if (paths.length >= 6) return respond(res, 409, { error: "An order can include no more than six reference images." });
    await supabase(
      `/rest/v1/orders?reference=eq.${encodeURIComponent(order.reference)}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ reference_files: [...paths, body.path] })
      }
    );
    respond(res, 200, { reference: order.reference, uploaded: true });
  } catch (error) {
    console.error("Reference image submission failed:", error.message);
    respond(res, 500, { error: "The reference image could not be saved to the order." });
  }
};
