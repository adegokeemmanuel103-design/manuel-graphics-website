const { config, respond, supabase } = require("../lib/backend");

module.exports = async (req, res) => {
  if (req.method !== "GET") return respond(res, 405, { error: "Method not allowed." });
  if (!config().configured) return respond(res, 200, { projects: [] });
  try {
    const { data } = await supabase(
      "/rest/v1/portfolio?select=id,title,category,storage_path,created_at&order=created_at.desc"
    );
    respond(res, 200, { projects: data });
  } catch (error) {
    console.error("Portfolio retrieval failed:", error.message);
    respond(res, 500, { error: "Portfolio could not be loaded." });
  }
};
