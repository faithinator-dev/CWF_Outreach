"use strict";

require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const path = require("path");

const leadRoutes = require("./routes/leads");
const campaignRoutes = require("./routes/campaign");

const app = express();

const PORT = Number(process.env.PORT || 3000);

const MONGO_URI =
  process.env.MONGO_URI || "mongodb://127.0.0.1:27017/cwf_outreach";

/*
|--------------------------------------------------------------------------
| EJS
|--------------------------------------------------------------------------
*/

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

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

/*
|--------------------------------------------------------------------------
| Request logger
|--------------------------------------------------------------------------
*/

app.use((req, res, next) => {
  const started = Date.now();

  res.on("finish", () => {
    const duration = Date.now() - started;

    console.log(
      `${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`,
    );
  });

  next();
});

/*
|--------------------------------------------------------------------------
| Static files
|--------------------------------------------------------------------------
*/

app.use(express.static(path.join(__dirname, "public")));

/*
|--------------------------------------------------------------------------
| Dashboard
|--------------------------------------------------------------------------
*/

app.get("/", async (req, res) => {
  try {
    res.render("index", {
      title: "CWF Outreach",
      appName: "CWF Outreach",
      version: "V1.5",
    });
  } catch (error) {
    console.error("Dashboard render error:", error);

    res.status(500).send("Unable to load dashboard.");
  }
});

/*
|--------------------------------------------------------------------------
| Health
|--------------------------------------------------------------------------
*/

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    message: "CWF Outreach API is running.",
    database:
      mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
});

/*
|--------------------------------------------------------------------------
| API routes
|--------------------------------------------------------------------------
*/

app.use("/api/leads", leadRoutes);

app.use("/api/campaign", campaignRoutes);

/*
|--------------------------------------------------------------------------
| Unknown API route
|--------------------------------------------------------------------------
*/

app.use("/api", (req, res) => {
  res.status(404).json({
    ok: false,
    message: "API endpoint not found.",
    path: req.originalUrl,
  });
});

/*
|--------------------------------------------------------------------------
| Unknown page
|--------------------------------------------------------------------------
*/

app.use((req, res) => {
  res.status(404).render("index", {
    title: "CWF Outreach",
    appName: "CWF Outreach",
    version: "V1.5",
    notFound: true,
  });
});

/*
|--------------------------------------------------------------------------
| Error handler
|--------------------------------------------------------------------------
*/

app.use((error, req, res, next) => {
  console.error("Server error:", error);

  if (res.headersSent) {
    return next(error);
  }

  if (req.originalUrl.startsWith("/api")) {
    return res.status(error.status || 500).json({
      ok: false,
      message: error.message || "Internal server error.",
    });
  }

  res.status(error.status || 500).render("index", {
    title: "CWF Outreach",
    appName: "CWF Outreach",
    version: "V1.5",
    serverError: error.message || "Internal server error.",
  });
});

/*
|--------------------------------------------------------------------------
| MongoDB
|--------------------------------------------------------------------------
*/

async function connectDatabase() {
  try {
    console.log("Connecting to MongoDB...");

    await mongoose.connect(MONGO_URI);

    console.log("MongoDB connected successfully.");
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);

    console.error("Check MONGO_URI and make sure MongoDB is running.");
  }
}

/*
|--------------------------------------------------------------------------
| MongoDB events
|--------------------------------------------------------------------------
*/

mongoose.connection.on("connected", () => {
  console.log("MongoDB connection established.");
});

mongoose.connection.on("error", (error) => {
  console.error("MongoDB error:", error.message);
});

mongoose.connection.on("disconnected", () => {
  console.log("MongoDB disconnected.");
});

/*
|--------------------------------------------------------------------------
| Start
|--------------------------------------------------------------------------
*/

async function startServer() {
  await connectDatabase();

  app.listen(PORT, () => {
    console.log("");
    console.log("======================================");
    console.log("       CWF LEAD OUTREACH V1.5");
    console.log("======================================");
    console.log(`Dashboard: http://localhost:${PORT}`);
    console.log(`Health:    http://localhost:${PORT}/api/health`);
    console.log("View:      EJS");
    console.log("======================================");
    console.log("");
  });
}

startServer();

/*
|--------------------------------------------------------------------------
| Graceful shutdown
|--------------------------------------------------------------------------
*/

async function shutdown(signal) {
  console.log(`\n${signal} received.`);

  try {
    await mongoose.connection.close();

    console.log("MongoDB connection closed.");

    process.exit(0);
  } catch (error) {
    console.error("Shutdown error:", error.message);

    process.exit(1);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));

process.on("SIGTERM", () => shutdown("SIGTERM"));
