const express = require("express");
const multer = require("multer");
const fs = require("fs");
const csv = require("csv-parser");

const Lead = require("../models/Lead");

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024,
  },
  fileFilter: (req, file, cb) => {
    if (
      file.mimetype === "text/csv" ||
      file.originalname.toLowerCase().endsWith(".csv")
    ) {
      cb(null, true);
    } else {
      cb(new Error("Only CSV files are allowed."));
    }
  },
});

// DELETE a lead
router.delete("/:id", async (req, res) => {
  try {
    const lead = await Lead.findByIdAndDelete(req.params.id);

    if (!lead) {
      return res.status(404).json({
        message: "Lead not found"
      });
    }

    res.json({
      message: "Lead deleted successfully",
      lead
    });

  } catch (error) {
    console.error("Delete lead error:", error);

    res.status(500).json({
      message: "Failed to delete lead"
    });
  }
});

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/*
POST /api/leads/import
*/
router.post("/import", upload.single("file"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      error: "CSV file is required.",
    });
  }

  const rows = [];

  try {
    await new Promise((resolve, reject) => {
      fs.createReadStream(req.file.buffer)
        .pipe(csv())
        .on("data", (row) => {
          rows.push(row);
        })
        .on("end", resolve)
        .on("error", reject);
    });

    let imported = 0;
    let skipped = 0;

    for (const row of rows) {
      const email = String(row.email || "")
        .trim()
        .toLowerCase();

      if (!validEmail(email)) {
        skipped++;
        continue;
      }

      try {
        await Lead.create({
          name: String(row.name || "").trim(),
          email,
          company: String(row.company || "").trim(),
        });

        imported++;
      } catch (error) {
        if (error.code === 11000) {
          skipped++;
        } else {
          throw error;
        }
      }
    }

    fs.unlink(req.file.buffer, () => {});

    res.json({
      message: "Import completed.",
      imported,
      skipped,
      totalRows: rows.length,
    });
  } catch (error) {
    fs.unlink(req.file.buffer, () => {});

    console.error(error);

    res.status(500).json({
      error: "Could not import CSV.",
    });
  }
});

/*
GET /api/leads
*/
router.get("/", async (req, res) => {
  try {
    const leads = await Lead.find().sort({ createdAt: -1 }).limit(500);

    res.json(leads);
  } catch (error) {
    res.status(500).json({
      error: "Could not load leads.",
    });
  }
});

/*
GET /api/leads/stats
*/
router.get("/stats", async (req, res) => {
  try {
    const [total, pending, sent, failed, replied, unsubscribed] =
      await Promise.all([
        Lead.countDocuments(),
        Lead.countDocuments({ status: "pending" }),
        Lead.countDocuments({ status: "sent" }),
        Lead.countDocuments({ status: "failed" }),
        Lead.countDocuments({ status: "replied" }),
        Lead.countDocuments({
          status: "unsubscribed",
        }),
      ]);

    res.json({
      total,
      pending,
      sent,
      failed,
      replied,
      unsubscribed,
    });
  } catch (error) {
    res.status(500).json({
      error: "Could not load statistics.",
    });
  }
});

/*
POST /api/leads/:id/unsubscribe
*/
router.post("/:id/unsubscribe", async (req, res) => {
  try {
    const lead = await Lead.findByIdAndUpdate(
      req.params.id,
      {
        status: "unsubscribed",
      },
      {
        new: true,
      },
    );

    if (!lead) {
      return res.status(404).json({
        error: "Lead not found.",
      });
    }

    res.json(lead);
  } catch (error) {
    res.status(500).json({
      error: "Could not unsubscribe lead.",
    });
  }
});

module.exports = router;
