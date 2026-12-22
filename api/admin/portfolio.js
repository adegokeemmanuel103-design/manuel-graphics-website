const crypto = require("node:crypto");
const {
  authenticateAdmin,
  config,
  createSignedUpload,
  readJson,
  respond,
  safeFileName,
  supabase
} = require("../../lib/backend");

const categories = new Set([
  "Flyer Designs",
  "Logo Designs",
  "Business Advertisements",
  "Birthday Designs",
  "Banners and Social Media Designs",
  "Other Creative Works"
]);
const imageTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"]
]);

module.exports = async (req, res) => {
  if (!["POST", "DELETE"].includes(req.method)) return respond(res, 405, { error: "Method not allowed." });
  if (!config().configured) return respond(res, 503, { error: "Portfolio management is not configured yet." });
  try {
    if (!await authenticateAdmin(req)) return respond(res, 401, { error: "Administrator sign-in is required." });
    const body = await readJson(req);
    if (req.method === "POST" && body.action === "upload-logo") {
      const extension = imageTypes.get(body.contentType);
      if (!extension) return respond(res, 400, { error: "Upload the official logo as JPG, PNG, or WebP." });
      if (!Number.isInteger(body.size) || body.size < 1 || body.size > 8 * 1024 * 1024) {
        return respond(res, 400, { error: "The logo file must be no larger than 8 MB." });
      }
      const path = `brand/${crypto.randomUUID()}-${safeFileName(body.name || `manuel-graphics-logo.${extension}`)}`;
      const signed = await createSignedUpload("portfolio", path, body.contentType);
      return respond(res, 200, { path, ...signed });
    }
    if (req.method === "POST" && body.action === "set-logo") {
      if (typeof body.path !== "string" || !body.path.startsWith("brand/") || body.path.includes("..")) {
        return respond(res, 400, { error: "The logo upload path is invalid." });
      }
      const { response } = await supabase(`/storage/v1/object/portfolio/${body.path}`, { method: "HEAD" });
      if (!response.ok) return respond(res, 400, { error: "The uploaded logo could not be verified." });
      await supabase("/rest/v1/site_settings?on_conflict=key", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ key: "logo_path", value: body.path })
      });
      return respond(res, 200, { updated: true });
    }
    if (req.method === "DELETE") {
      if (typeof body.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id)) {
        return respond(res, 400, { error: "Choose a valid portfolio project." });
      }
      const { data } = await supabase(
        `/rest/v1/portfolio?id=eq.${encodeURIComponent(body.id)}&select=id,storage_path`
      );
      if (!data.length) return respond(res, 404, { error: "Project not found." });
      await supabase(
        `/storage/v1/object/portfolio`,
        { method: "DELETE", body: JSON.stringify({ prefixes: [data[0].storage_path] }) }
      );
      await supabase(`/rest/v1/portfolio?id=eq.${encodeURIComponent(body.id)}`, {
        method: "DELETE",
        headers: { Prefer: "return=minimal" }
      });
      return respond(res, 200, { deleted: true });
    }

    if (body.action === "upload") {
      const extension = imageTypes.get(body.contentType);
      if (!extension) return respond(res, 400, { error: "Upload a JPG, PNG, or WebP project image." });
      if (!Number.isInteger(body.size) || body.size < 1 || body.size > 8 * 1024 * 1024) {
        return respond(res, 400, { error: "Portfolio images must be no larger than 8 MB." });
      }
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const projectKey = (title || "project")
        .normalize("NFKD")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 60) || "project";
      const path = `projects/${projectKey}/${crypto.randomUUID()}.${extension}`;
      const signed = await createSignedUpload("portfolio", path, body.contentType);
      return respond(res, 200, { path, ...signed });
    }

    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (title.length < 2 || title.length > 100 || !categories.has(body.category) ||
        typeof body.path !== "string" || !body.path.startsWith("projects/") ||
        body.path.includes("..")) {
      return respond(res, 400, { error: "Enter a title, select a category, and upload an image." });
    }
    const { response: imageResponse } = await supabase(
      `/storage/v1/object/portfolio/${body.path}`,
      { method: "HEAD" }
    );
    if (!imageResponse.ok) return respond(res, 400, { error: "The uploaded project image could not be verified." });
    const { data } = await supabase("/rest/v1/portfolio", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ title, category: body.category, storage_path: body.path })
    });
    respond(res, 201, { project: data[0] });
  } catch (error) {
    console.error("Portfolio update failed:", error.message);
    respond(res, 500, { error: "The portfolio could not be updated." });
  }
};
