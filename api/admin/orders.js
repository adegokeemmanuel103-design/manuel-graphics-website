const {
  authenticateAdmin,
  config,
  readJson,
  respond,
  supabase,
  validReference
} = require("../../lib/backend");

const statuses = new Set([
  "Awaiting Payment",
  "Receipt Submitted",
  "Payment Verification Pending",
  "Payment Approved",
  "Payment Rejected",
  "Design In Progress",
  "Completed"
]);
const transitions = {
  "Awaiting Payment": new Set(["Receipt Submitted", "Payment Verification Pending", "Payment Approved", "Payment Rejected"]),
  "Receipt Submitted": new Set(["Payment Verification Pending", "Payment Approved", "Payment Rejected"]),
  "Payment Verification Pending": new Set(["Payment Approved", "Payment Rejected"]),
  "Payment Approved": new Set(["Design In Progress", "Completed"]),
  "Payment Rejected": new Set(["Awaiting Payment", "Receipt Submitted", "Payment Verification Pending"]),
  "Design In Progress": new Set(["Completed"]),
  "Completed": new Set()
};

module.exports = async (req, res) => {
  if (!["GET", "PATCH"].includes(req.method)) return respond(res, 405, { error: "Method not allowed." });
  if (!config().configured) return respond(res, 503, { error: "Admin dashboard is not configured yet." });
  try {
    const admin = await authenticateAdmin(req);
    if (!admin) return respond(res, 401, { error: "Administrator sign-in is required." });
    if (req.method === "GET") {
      const { data } = await supabase(
        "/rest/v1/orders?select=reference,customer_name,customer_whatsapp,service,price_naira,items,details,status,receipt_path,reference_files,created_at,updated_at&order=created_at.desc"
      );
      return respond(res, 200, { orders: data });
    }
    const body = await readJson(req);
    if (!validReference(body.reference) || !statuses.has(body.status)) {
      return respond(res, 400, { error: "Choose a valid order and status." });
    }
    const { data } = await supabase(
      `/rest/v1/orders?reference=eq.${encodeURIComponent(body.reference)}&select=reference,customer_whatsapp,status&limit=1`
    );
    if (!data.length) return respond(res, 404, { error: "Order not found." });
    const currentStatus = data[0].status;
    if (!transitions[currentStatus]?.has(body.status)) {
      return respond(res, 409, { error: `Order status cannot move from ${currentStatus} to ${body.status}.` });
    }
    const { data: updated } = await supabase(
      `/rest/v1/orders?reference=eq.${encodeURIComponent(body.reference)}&status=eq.${encodeURIComponent(currentStatus)}&select=reference`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ status: body.status, updated_at: new Date().toISOString() })
      }
    );
    if (!updated.length) return respond(res, 409, { error: "The order status changed in another session. Refresh and try again." });
    respond(res, 200, {
      reference: body.reference,
      status: body.status,
      customerWhatsapp: data[0].customer_whatsapp
    });
  } catch (error) {
    console.error("Admin order operation failed:", error.message);
    respond(res, 500, { error: "Orders could not be loaded or updated." });
  }
};
