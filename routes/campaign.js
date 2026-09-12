const express = require("express");

const Lead = require("../models/Lead");
const Campaign = require("../models/Campaign");

const {
  sendEmail,
  verifyMailer,
  getMailerStatus,
} = require("../services/mailer");

const router = express.Router();

/*
|--------------------------------------------------------------------------
| Worker state
|--------------------------------------------------------------------------
*/

let workerRunning = false;
let activeCampaignId = null;
let stopRequested = false;

const SEND_DELAY = 5000;

/*
|--------------------------------------------------------------------------
| Helpers
|--------------------------------------------------------------------------
*/

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function personalize(text, lead) {
  const name = String(lead.name || "").trim();

  const company = String(lead.company || "").trim();

  return String(text)
    .replace(/\{\{\s*name\s*\}\}/gi, name || "there")
    .replace(/\{\{\s*company\s*\}\}/gi, company || "your business");
}

/*
|--------------------------------------------------------------------------
| GET /api/campaign/mailer-status
|--------------------------------------------------------------------------
*/

router.get("/mailer-status", async (req, res) => {
  const config = getMailerStatus();

  if (!config.configured) {
    return res.json({
      configured: false,
      connected: false,
      message: "SMTP configuration is incomplete.",
      config,
    });
  }

  try {
    await verifyMailer();

    res.json({
      configured: true,
      connected: true,
      message: "SMTP connection is working.",
      config,
    });
  } catch (error) {
    res.json({
      configured: true,
      connected: false,
      message: error.message || "SMTP verification failed.",
      config,
    });
  }
});

/*
|--------------------------------------------------------------------------
| POST /api/campaign/test-email
|--------------------------------------------------------------------------
*/

router.post("/test-email", async (req, res) => {
  try {
    const { email, subject, message } = req.body;

    if (!email || !String(email).trim()) {
      return res.status(400).json({
        error: "Test email address is required.",
      });
    }

    if (!subject || !String(subject).trim()) {
      return res.status(400).json({
        error: "Subject is required.",
      });
    }

    if (!message || !String(message).trim()) {
      return res.status(400).json({
        error: "Message is required.",
      });
    }

    await verifyMailer();

    await sendEmail({
      to: String(email).trim(),
      subject: String(subject).trim(),
      text: String(message).trim(),
    });

    res.json({
      success: true,
      message: "Test email sent successfully.",
    });
  } catch (error) {
    console.error("Test email error:", error);

    res.status(500).json({
      error: error.message || "Could not send test email.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| POST /api/campaign/start
|--------------------------------------------------------------------------
*/

router.post("/start", async (req, res) => {
  try {
    if (workerRunning) {
      return res.status(400).json({
        error: "A campaign is already running.",
      });
    }

    const subject = String(req.body.subject || "").trim();

    const message = String(req.body.message || "").trim();

    if (!subject) {
      return res.status(400).json({
        error: "Subject is required.",
      });
    }

    if (!message) {
      return res.status(400).json({
        error: "Message is required.",
      });
    }

    /*
    |--------------------------------------------------------------------------
    | SMTP preflight
    |--------------------------------------------------------------------------
    */

    try {
      await verifyMailer();
    } catch (error) {
      return res.status(503).json({
        error:
          "SMTP is unavailable. Check your mail settings before starting the campaign.",
        details: error.message,
      });
    }

    /*
    |--------------------------------------------------------------------------
    | Count sendable leads
    |--------------------------------------------------------------------------
    */

    const pendingCount = await Lead.countDocuments({
      status: "pending",
    });

    if (pendingCount === 0) {
      return res.status(400).json({
        error: "There are no pending leads.",
      });
    }

    /*
    |--------------------------------------------------------------------------
    | Create campaign
    |--------------------------------------------------------------------------
    */

    const campaign = await Campaign.create({
      subject,
      message,

      status: "running",

      totalCount: pendingCount,

      sentCount: 0,

      failedCount: 0,

      startedAt: new Date(),

      lastError: "",
    });

    activeCampaignId = campaign._id.toString();

    stopRequested = false;
    workerRunning = true;

    /*
    |--------------------------------------------------------------------------
    | Start worker
    |--------------------------------------------------------------------------
    */

    runCampaign(campaign._id.toString()).catch(async (error) => {
      console.error("Campaign worker crashed:", error);

      try {
        await Campaign.findByIdAndUpdate(campaign._id, {
          status: "stopped",
          lastError: error.message || "Campaign worker crashed.",
          stoppedAt: new Date(),
        });
      } catch (dbError) {
        console.error("Campaign crash cleanup error:", dbError);
      }

      workerRunning = false;
      activeCampaignId = null;
    });

    res.json({
      success: true,

      message: "Campaign started.",

      campaignId: campaign._id,

      total: pendingCount,
    });
  } catch (error) {
    console.error("Start campaign error:", error);

    res.status(500).json({
      error: "Could not start campaign.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| POST /api/campaign/pause
|--------------------------------------------------------------------------
*/

router.post("/pause", async (req, res) => {
  try {
    if (!activeCampaignId) {
      return res.status(400).json({
        error: "No active campaign.",
      });
    }

    const campaign = await Campaign.findById(activeCampaignId);

    if (!campaign) {
      return res.status(404).json({
        error: "Campaign not found.",
      });
    }

    if (campaign.status !== "running") {
      return res.status(400).json({
        error: `Campaign is already ${campaign.status}.`,
      });
    }

    campaign.status = "paused";
    campaign.pausedAt = new Date();

    await campaign.save();

    res.json({
      success: true,
      message: "Campaign paused.",
    });
  } catch (error) {
    console.error("Pause campaign error:", error);

    res.status(500).json({
      error: "Could not pause campaign.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| POST /api/campaign/stop
|--------------------------------------------------------------------------
*/

router.post("/stop", async (req, res) => {
  try {
    if (!activeCampaignId) {
      return res.status(400).json({
        error: "No active campaign.",
      });
    }

    stopRequested = true;

    const campaign = await Campaign.findById(activeCampaignId);

    if (!campaign) {
      return res.status(404).json({
        error: "Campaign not found.",
      });
    }

    campaign.status = "stopped";
    campaign.stoppedAt = new Date();

    await campaign.save();

    res.json({
      success: true,
      message: "Campaign stopped.",
    });
  } catch (error) {
    console.error("Stop campaign error:", error);

    res.status(500).json({
      error: "Could not stop campaign.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| GET /api/campaign/status
|--------------------------------------------------------------------------
*/

router.get("/status", async (req, res) => {
  try {
    let campaign = null;

    if (activeCampaignId) {
      campaign = await Campaign.findById(activeCampaignId);
    }

    if (!campaign) {
      campaign = await Campaign.findOne().sort({
        createdAt: -1,
      });
    }

    let progress = 0;

    if (campaign && campaign.totalCount > 0) {
      const processed = campaign.sentCount + campaign.failedCount;

      progress = Math.round((processed / campaign.totalCount) * 100);
    }

    res.json({
      workerRunning,

      activeCampaignId,

      campaign,

      progress,
    });
  } catch (error) {
    console.error("Campaign status error:", error);

    res.status(500).json({
      error: "Could not get campaign status.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| GET /api/campaign/history
|--------------------------------------------------------------------------
*/

router.get("/history", async (req, res) => {
  try {
    const campaigns = await Campaign.find()
      .sort({ createdAt: -1 })
      .limit(25)
      .lean();

    res.json(campaigns);
  } catch (error) {
    console.error("Campaign history error:", error);

    res.status(500).json({
      error: "Could not load campaign history.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| Campaign worker
|--------------------------------------------------------------------------
*/

async function runCampaign(campaignId) {
  console.log(`Campaign worker started: ${campaignId}`);

  try {
    while (true) {
      if (stopRequested) {
        console.log("Campaign stop requested.");

        break;
      }

      const campaign = await Campaign.findById(campaignId);

      if (!campaign) {
        console.log("Campaign no longer exists.");

        break;
      }

      /*
      |--------------------------------------------------------------------------
      | Pause
      |--------------------------------------------------------------------------
      */

      if (campaign.status === "paused") {
        console.log("Campaign paused.");

        return;
      }

      /*
      |--------------------------------------------------------------------------
      | Stop
      |--------------------------------------------------------------------------
      */

      if (campaign.status === "stopped") {
        console.log("Campaign stopped.");

        break;
      }

      if (campaign.status !== "running") {
        break;
      }

      /*
      |--------------------------------------------------------------------------
      | Claim next pending lead
      |--------------------------------------------------------------------------
      */

      const lead = await Lead.findOneAndUpdate(
        {
          status: "pending",
        },

        {
          $set: {
            status: "sending",
            lastAttemptAt: new Date(),
          },
        },

        {
          sort: {
            createdAt: 1,
          },

          returnDocument: "after",
        },
      );

      /*
      |--------------------------------------------------------------------------
      | No more leads
      |--------------------------------------------------------------------------
      */

      if (!lead) {
        await Campaign.findByIdAndUpdate(campaignId, {
          status: "completed",
          completedAt: new Date(),
        });

        console.log("Campaign completed.");

        break;
      }

      console.log(`Sending to ${lead.email}`);

      /*
      |--------------------------------------------------------------------------
      | Send
      |--------------------------------------------------------------------------
      */

      try {
        const personalizedMessage = personalize(campaign.message, lead);

        const personalizedSubject = personalize(campaign.subject, lead);

        await sendEmail({
          to: lead.email,

          subject: personalizedSubject,

          text: personalizedMessage,
        });

        /*
        |--------------------------------------------------------------------------
        | Success
        |--------------------------------------------------------------------------
        */

        await Lead.findByIdAndUpdate(lead._id, {
          $set: {
            status: "sent",

            sentAt: new Date(),

            lastAttemptAt: new Date(),

            lastError: "",
          },
        });

        await Campaign.findByIdAndUpdate(campaignId, {
          $inc: {
            sentCount: 1,
          },
        });

        console.log(`Successfully sent to ${lead.email}`);
      } catch (error) {
        /*
        |--------------------------------------------------------------------------
        | Failed
        |--------------------------------------------------------------------------
        */

        const errorMessage = error.message || "Email failed.";

        console.error(`Failed to send to ${lead.email}:`, errorMessage);

        await Lead.findByIdAndUpdate(lead._id, {
          $set: {
            status: "failed",

            lastError: errorMessage,

            lastAttemptAt: new Date(),
          },

          $inc: {
            retryCount: 1,
          },
        });

        await Campaign.findByIdAndUpdate(campaignId, {
          $inc: {
            failedCount: 1,
          },

          $set: {
            lastError: errorMessage,
          },
        });
      }

      /*
      |--------------------------------------------------------------------------
      | Delay
      |--------------------------------------------------------------------------
      */

      if (!stopRequested) {
        await sleep(SEND_DELAY);
      }
    }
  } catch (error) {
    console.error("Campaign worker error:", error);

    try {
      await Campaign.findByIdAndUpdate(campaignId, {
        status: "stopped",

        stoppedAt: new Date(),

        lastError: error.message || "Campaign worker failed.",
      });
    } catch (dbError) {
      console.error("Campaign cleanup error:", dbError);
    }
  } finally {
    workerRunning = false;

    if (activeCampaignId === campaignId) {
      activeCampaignId = null;
    }

    console.log(`Campaign worker finished: ${campaignId}`);
  }
}

module.exports = router;
