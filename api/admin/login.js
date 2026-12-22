const { config, readJson, respond } = require("../../lib/backend");

module.exports = async (req, res) => {
  if (req.method !== "POST") return respond(res, 405, { error: "Method not allowed." });
  const settings = config();
  if (!settings.configured) return respond(res, 503, { error: "Admin authentication is not configured yet." });
  try {
    const body = await readJson(req);
    if (typeof body.email !== "string" || typeof body.password !== "string" ||
        body.email.trim().toLowerCase() !== settings.adminEmail || body.password.length < 1) {
      return respond(res, 401, { error: "Invalid administrator credentials." });
    }
    const response = await fetch(`${settings.url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        apikey: settings.anonKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ email: body.email.trim(), password: body.password })
    });
    const result = await response.json();
    if (!response.ok || !result.access_token) {
      return respond(res, 401, { error: "Invalid administrator credentials." });
    }
    respond(res, 200, {
      accessToken: result.access_token,
      expiresIn: result.expires_in
    });
  } catch (error) {
    console.error("Admin login failed:", error.message);
    respond(res, 500, { error: "Admin login could not be completed." });
  }
};
