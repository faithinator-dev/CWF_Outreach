const express = require("express");
const multer = require("multer");
const csv = require("csv-parser");
const { Readable } = require("stream");

const Lead = require("../models/Lead");

const router = express.Router();

/*
|--------------------------------------------------------------------------
| Upload configuration
|--------------------------------------------------------------------------
*/

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: 2 * 1024 * 1024,
  },

  fileFilter: (req, file, cb) => {
    const isCsv =
      file.mimetype === "text/csv" ||
      file.mimetype === "application/csv" ||
      file.originalname.toLowerCase().endsWith(".csv");

    if (!isCsv) {
      return cb(new Error("Only CSV files are allowed."));
    }

    cb(null, true);
  },
});

/*
|--------------------------------------------------------------------------
| Helpers
|--------------------------------------------------------------------------
*/

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function clean(value) {
  return String(value || "").trim();
}

function normalizeEmail(value) {
  return clean(value).toLowerCase();
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/*
|--------------------------------------------------------------------------
| GET /api/leads
|
| Search + filter + pagination
|--------------------------------------------------------------------------
*/

router.get("/", async (req, res) => {
  try {
    const { search = "", status = "", page = 1, limit = 25 } = req.query;

    const pageNumber = Math.max(Number(page) || 1, 1);

    const requestedLimit = Number(limit) || 25;

    const pageSize = Math.min(Math.max(requestedLimit, 1), 100);

    const filter = {};

    /*
    |----------------------------------------------------------------------
    | Status filter
    |----------------------------------------------------------------------
    */

    const allowedStatuses = [
      "pending",
      "sending",
      "sent",
      "failed",
      "replied",
      "unsubscribed",
    ];

    if (status && allowedStatuses.includes(status)) {
      filter.status = status;
    }

    /*
    |----------------------------------------------------------------------
    | Search
    |----------------------------------------------------------------------
    */

    const searchText = clean(search);

    if (searchText) {
      const regex = new RegExp(escapeRegex(searchText), "i");

      filter.$or = [{ name: regex }, { email: regex }, { company: regex }];
    }

    const [leads, total] = await Promise.all([
      Lead.find(filter)
        .sort({ createdAt: -1 })
        .skip((pageNumber - 1) * pageSize)
        .limit(pageSize)
        .lean(),

      Lead.countDocuments(filter),
    ]);

    const totalPages = Math.max(Math.ceil(total / pageSize), 1);

    res.json({
      leads,
      pagination: {
        page: pageNumber,
        limit: pageSize,
        total,
        totalPages,
        hasNextPage: pageNumber < totalPages,
        hasPreviousPage: pageNumber > 1,
      },
    });
  } catch (error) {
    console.error("Load leads error:", error);

    res.status(500).json({
      error: "Could not load leads.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| GET /api/leads/stats
|--------------------------------------------------------------------------
*/

router.get("/stats", async (req, res) => {
  try {
    const results = await Lead.aggregate([
      {
        $group: {
          _id: "$status",
          count: {
            $sum: 1,
          },
        },
      },
    ]);

    const stats = {
      total: 0,
      pending: 0,
      sending: 0,
      sent: 0,
      failed: 0,
      replied: 0,
      unsubscribed: 0,
    };

    for (const item of results) {
      if (Object.prototype.hasOwnProperty.call(stats, item._id)) {
        stats[item._id] = item.count;
      }
    }

    stats.total = results.reduce((total, item) => total + item.count, 0);

    res.json(stats);
  } catch (error) {
    console.error("Stats error:", error);

    res.status(500).json({
      error: "Could not load statistics.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| POST /api/leads/import
|--------------------------------------------------------------------------
*/

router.post("/import", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: "CSV file is required.",
      });
    }

    const rows = [];

    await new Promise((resolve, reject) => {
      Readable.from(req.file.buffer)
        .pipe(csv())
        .on("data", (row) => {
          rows.push(row);
        })
        .on("end", resolve)
        .on("error", reject);
    });

    if (rows.length === 0) {
      return res.status(400).json({
        error: "The CSV file contains no rows.",
      });
    }

    const uniqueEmails = new Set();
    const validLeads = [];

    let invalid = 0;
    let duplicates = 0;

    for (const row of rows) {
      const name = clean(row.name);
      const email = normalizeEmail(row.email);
      const company = clean(row.company);

      if (!validEmail(email)) {
        invalid++;
        continue;
      }

      if (uniqueEmails.has(email)) {
        duplicates++;
        continue;
      }

      uniqueEmails.add(email);

      validLeads.push({
        name,
        email,
        company,
        status: "pending",
      });
    }

    if (validLeads.length === 0) {
      return res.json({
        message: "Import completed.",
        imported: 0,
        skipped: rows.length,
        invalid,
        duplicates,
        existing: 0,
        totalRows: rows.length,
      });
    }

    /*
    |--------------------------------------------------------------------------
    | Find emails already inside MongoDB
    |--------------------------------------------------------------------------
    */

    const emails = validLeads.map((lead) => lead.email);

    const existingLeads = await Lead.find(
      {
        email: {
          $in: emails,
        },
      },
      {
        email: 1,
      },
    ).lean();

    const existingEmails = new Set(existingLeads.map((lead) => lead.email));

    const newLeads = validLeads.filter(
      (lead) => !existingEmails.has(lead.email),
    );

    const existingCount = validLeads.length - newLeads.length;

    /*
    |--------------------------------------------------------------------------
    | Insert in bulk
    |--------------------------------------------------------------------------
    */

    let imported = 0;

    if (newLeads.length > 0) {
      const inserted = await Lead.insertMany(newLeads, {
        ordered: false,
      });

      imported = inserted.length;
    }

    const skipped = invalid + duplicates + existingCount;

    res.json({
      message: "Import completed.",

      imported,

      skipped,

      invalid,

      duplicates,

      existing: existingCount,

      totalRows: rows.length,
    });
  } catch (error) {
    console.error("CSV import error:", error);

    res.status(500).json({
      error: "Could not import CSV.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| GET /api/leads/:id
|--------------------------------------------------------------------------
*/

router.get("/:id", async (req, res) => {
  try {
    const lead = await Lead.findById(req.params.id).lean();

    if (!lead) {
      return res.status(404).json({
        error: "Lead not found.",
      });
    }

    res.json(lead);
  } catch (error) {
    console.error("Get lead error:", error);

    res.status(500).json({
      error: "Could not load lead.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| DELETE /api/leads/:id
|--------------------------------------------------------------------------
*/

router.delete("/:id", async (req, res) => {
  try {
    const lead = await Lead.findByIdAndDelete(req.params.id);

    if (!lead) {
      return res.status(404).json({
        error: "Lead not found.",
      });
    }

    res.json({
      success: true,
      message: "Lead deleted successfully.",
      lead,
    });
  } catch (error) {
    console.error("Delete lead error:", error);

    res.status(500).json({
      error: "Failed to delete lead.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| POST /api/leads/:id/unsubscribe
|--------------------------------------------------------------------------
*/

router.post("/:id/unsubscribe", async (req, res) => {
  try {
    const lead = await Lead.findById(req.params.id);

    if (!lead) {
      return res.status(404).json({
        error: "Lead not found.",
      });
    }

    lead.status = "unsubscribed";

    await lead.save();

    res.json({
      success: true,
      message: "Lead unsubscribed successfully.",
      lead,
    });
  } catch (error) {
    console.error("Unsubscribe error:", error);

    res.status(500).json({
      error: "Could not unsubscribe lead.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| POST /api/leads/:id/retry
|--------------------------------------------------------------------------
*/

router.post("/:id/retry", async (req, res) => {
  try {
    const lead = await Lead.findById(req.params.id);

    if (!lead) {
      return res.status(404).json({
        error: "Lead not found.",
      });
    }

    if (lead.status === "unsubscribed") {
      return res.status(400).json({
        error: "Unsubscribed leads cannot be retried.",
      });
    }

    if (lead.status !== "failed") {
      return res.status(400).json({
        error: "Only failed leads can be retried.",
      });
    }

    lead.status = "pending";
    lead.lastError = "";

    await lead.save();

    res.json({
      success: true,
      message: "Lead moved back to pending.",
      lead,
    });
  } catch (error) {
    console.error("Retry lead error:", error);

    res.status(500).json({
      error: "Could not retry lead.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| POST /api/leads/bulk-delete
|--------------------------------------------------------------------------
*/

router.post("/bulk-delete", async (req, res) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        error: "No leads selected.",
      });
    }

    const result = await Lead.deleteMany({
      _id: {
        $in: ids,
      },
    });

    res.json({
      success: true,
      message: `${result.deletedCount} lead(s) deleted.`,
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    console.error("Bulk delete error:", error);

    res.status(500).json({
      error: "Could not delete selected leads.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| POST /api/leads/bulk-unsubscribe
|--------------------------------------------------------------------------
*/

router.post("/bulk-unsubscribe", async (req, res) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        error: "No leads selected.",
      });
    }

    const result = await Lead.updateMany(
      {
        _id: {
          $in: ids,
        },

        status: {
          $ne: "unsubscribed",
        },
      },
      {
        $set: {
          status: "unsubscribed",
        },
      },
    );

    res.json({
      success: true,
      message: `${result.modifiedCount} lead(s) unsubscribed.`,
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    console.error("Bulk unsubscribe error:", error);

    res.status(500).json({
      error: "Could not unsubscribe selected leads.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| POST /api/leads/bulk-retry
|--------------------------------------------------------------------------
*/

router.post("/bulk-retry", async (req, res) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        error: "No leads selected.",
      });
    }

    const result = await Lead.updateMany(
      {
        _id: {
          $in: ids,
        },

        status: "failed",
      },
      {
        $set: {
          status: "pending",
          lastError: "",
        },
      },
    );

    res.json({
      success: true,
      message: `${result.modifiedCount} failed lead(s) moved to pending.`,
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    console.error("Bulk retry error:", error);

    res.status(500).json({
      error: "Could not retry selected leads.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| Multer error handler
|--------------------------------------------------------------------------
*/

router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({
        error: "CSV file is too large. Maximum size is 2MB.",
      });
    }

    return res.status(400).json({
      error: error.message,
    });
  }

  if (error) {
    return res.status(400).json({
      error: error.message || "Request failed.",
    });
  }

  next();
});

module.exports = router;
