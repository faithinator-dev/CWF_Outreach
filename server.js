require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const path = require("path");

const leadsRoutes = require("./routes/leads");

const campaignRoutes = require("./routes/campaign");

const { verifyMailer } = require("./services/mailer");

const app = express();

const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(
  express.urlencoded({
    extended: true,
  }),
);

app.use(express.static(path.join(__dirname, "public")));

app.use("/api/leads", leadsRoutes);

app.use("/api/campaign", campaignRoutes);

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    message: "CWF Outreach API is running.",
  });
});

async function startServer() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    console.log("MongoDB connected.");

    try {
      await verifyMailer();

      console.log("SMTP connection verified.");
    } catch (error) {
      console.warn("SMTP verification failed:", error.message);

      console.warn("Check your SMTP settings before sending.");
    }

    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Startup failed:", error);

    process.exit(1);
  }
}

startServer();
