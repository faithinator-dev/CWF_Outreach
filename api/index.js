const { app, connectDatabase } = require("../server");

module.exports = async (req, res) => {
  try {
    await connectDatabase();

    return app(req, res);
  } catch (error) {
    console.error("Vercel API error:", error);

    return res.status(500).json({
      ok: false,
      message: "Server failed to initialize.",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};
