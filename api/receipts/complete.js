const {
  config,
  readJson,
  requireOrderAccess,
  respond,
  supabase,
  validReference
} = require("../../lib/backend");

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
    if (typeof body.path !== "string" || !body.path.startsWith(`${order.reference}/`) ||
        body.path.includes("..") || !validReference(body.reference)) {
      return respond(res, 400, { error: "The receipt upload path is invalid." });
    }
    const { response } = await supabase(
      `/storage/v1/object/receipts/${body.path}`,
      { method: "HEAD" }
    );
    if (!response.ok) return respond(res, 400, { error: "The uploaded receipt could not be verified." });
    await supabase(
      `/rest/v1/orders?reference=eq.${encodeURIComponent(order.reference)}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          receipt_path: body.path,
          status: "Receipt Submitted",
          updated_at: new Date().toISOString()
        })
      }
    );
    respond(res, 200, { reference: order.reference, status: "Receipt Submitted" });
  } catch (error) {
    console.error("Receipt submission failed:", error.message);
    respond(res, 500, { error: "The receipt could not be submitted. Please try again." });
  }
};
