const { config, respond, supabase } = require("../lib/backend");

module.exports = async (req, res) => {
  if (req.method !== "GET") return respond(res, 405, { error: "Method not allowed." });
  const settings = config();
  const result = {
    configured: settings.configured,
    supabaseUrl: settings.configured ? settings.url : null,
    supabaseAnonKey: settings.configured ? settings.anonKey : null,
    logoUrl: null
  };
  if (settings.configured) {
    try {
      const { data } = await supabase(
        "/rest/v1/site_settings?key=eq.logo_path&select=value&limit=1"
      );
      if (data[0]?.value) {
        result.logoUrl = `${settings.url}/storage/v1/object/public/portfolio/${data[0].value.split("/").map(encodeURIComponent).join("/")}`;
      }
    } catch (error) {
      console.error("Site settings retrieval failed:", error.message);
    }
  }
  respond(res, 200, result);
};
