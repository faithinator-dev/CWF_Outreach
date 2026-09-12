require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const path = require("path");

const leadsRoutes = require("./routes/leads");
const campaignRoutes = require("./routes/campaign");
const { verifyMailer } = require("./services/mailer");

const app = express();

const PORT = process.env.PORT || 3000;

/*
|--------------------------------------------------------------------------
| Middleware
|--------------------------------------------------------------------------
*/

app.use(express.json({ limit: "1mb" }));

app.use(
  express.urlencoded({
    extended: true,
    limit: "1mb",
  }),
);

app.use(express.static(path.join(__dirname, "public")));

/*
|--------------------------------------------------------------------------
| API routes
|--------------------------------------------------------------------------
*/

app.use("/api/leads", leadsRoutes);

app.use("/api/campaign", campaignRoutes);

/*
|--------------------------------------------------------------------------
| Health check
|--------------------------------------------------------------------------
*/

app.get("/api/health", async (req, res) => {
  const mongoConnected = mongoose.connection.readyState === 1;

  res.json({
    ok: true,

    message: "CWF Outreach API is running.",

    database: mongoConnected ? "connected" : "disconnected",

    uptime: process.uptime(),

    timestamp: new Date().toISOString(),
  });
});

/*
|--------------------------------------------------------------------------
| Frontend fallback
|--------------------------------------------------------------------------
*/

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

/*
|--------------------------------------------------------------------------
| MongoDB connection
|--------------------------------------------------------------------------
*/

let mongoConnectionPromise = null;

async function connectDatabase() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is not configured.");
  }

  if (!mongoConnectionPromise) {
    mongoConnectionPromise = mongoose.connect(process.env.MONGO_URI);
  }

  try {
    await mongoConnectionPromise;

    console.log("MongoDB connected.");

    return mongoose.connection;
  } catch (error) {
    mongoConnectionPromise = null;
    throw error;
  }
}

/*
|--------------------------------------------------------------------------
| Startup
|--------------------------------------------------------------------------
*/

async function startServer() {
  try {
    await connectDatabase();

    try {
      await verifyMailer();

      console.log("SMTP connection verified.");
    } catch (error) {
      console.warn("SMTP verification failed:", error.message);

      console.warn(
        "Lead management will still work, but email sending is unavailable.",
      );
    }

    app.listen(PORT, () => {
      console.log(`CWF Outreach running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Startup failed:", error);

    process.exit(1);
  }
}

/*
|--------------------------------------------------------------------------
| Local development
|--------------------------------------------------------------------------
*/

if (require.main === module) {
  startServer();
}

/*
|--------------------------------------------------------------------------
| Export
|--------------------------------------------------------------------------
*/

module.exports = {
  app,
  connectDatabase,
};
