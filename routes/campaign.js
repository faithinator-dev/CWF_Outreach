const express = require("express");
const router = express.Router();

const Lead = require("../models/Lead");
const Campaign = require("../models/Campaign");

const {
  sendEmail,
  verifyMailer,
  getMailerStatus,
} = require("../services/mailer");

const BATCH_SIZE = Number(process.env.CAMPAIGN_BATCH_SIZE || 5);

const SEND_DELAY = Number(process.env.SEND_DELAY || 2000);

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
  if (!text) return "";

  return text.replace(/{{\s*(name|company|email)\s*}}/gi, (_, variable) => {
    const key = variable.toLowerCase();

    if (key === "name") {
      return lead.name || "there";
    }

    if (key === "company") {
      return lead.company || "your company";
    }

    if (key === "email") {
      return lead.email || "";
    }

    return "";
  });
}

function getProgress(campaign) {
  const total = campaign.totalCount || 0;

  const processed = (campaign.sentCount || 0) + (campaign.failedCount || 0);

  const percentage =
    total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0;

  return {
    total,
    sent: campaign.sentCount || 0,
    failed: campaign.failedCount || 0,
    processed,
    remaining: Math.max(0, total - processed),
    percentage,
  };
}

/*
|--------------------------------------------------------------------------
| SMTP status
|--------------------------------------------------------------------------
*/

router.get("/mailer-status", async (req, res) => {
  try {
    const status = getMailerStatus();

    res.json({
      ok: true,
      ...status,
    });
  } catch (error) {
    res.status(500).json({
      ok: false,
      message: error.message,
    });
  }
});

/*
|--------------------------------------------------------------------------
| Test email
|--------------------------------------------------------------------------
*/

router.post("/test-email", async (req, res) => {
  try {
    const { to, subject, message } = req.body;

    if (!to) {
      return res.status(400).json({
        ok: false,
        message: "Test recipient email is required.",
      });
    }

    if (!subject) {
      return res.status(400).json({
        ok: false,
        message: "Subject is required.",
      });
    }

    if (!message) {
      return res.status(400).json({
        ok: false,
        message: "Message is required.",
      });
    }

    await verifyMailer();

    await sendEmail({
      to,
      subject,
      text: message,
    });

    return res.json({
      ok: true,
      message: "Test email sent successfully.",
    });
  } catch (error) {
    console.error("Test email failed:", error);

    return res.status(500).json({
      ok: false,
      message: error.message || "Test email failed.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| Start campaign
|--------------------------------------------------------------------------
*/

router.post("/start", async (req, res) => {
  try {
    const { subject, message } = req.body;

    if (!subject?.trim()) {
      return res.status(400).json({
        ok: false,
        message: "Campaign subject is required.",
      });
    }

    if (!message?.trim()) {
      return res.status(400).json({
        ok: false,
        message: "Campaign message is required.",
      });
    }

    /*
    |--------------------------------------------------------------------------
    | Only one active campaign at a time
    |--------------------------------------------------------------------------
    */

    const activeCampaign = await Campaign.findOne({
      status: "running",
    });

    if (activeCampaign) {
      return res.status(409).json({
        ok: false,
        message: "Another campaign is already running.",
        campaignId: activeCampaign._id,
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
        ok: false,
        message: "SMTP verification failed.",
        error: error.message,
      });
    }

    /*
    |--------------------------------------------------------------------------
    | Count pending leads
    |--------------------------------------------------------------------------
    */

    const totalCount = await Lead.countDocuments({
      status: "pending",
    });

    if (totalCount === 0) {
      return res.status(400).json({
        ok: false,
        message: "There are no pending leads to send.",
      });
    }

    /*
    |--------------------------------------------------------------------------
    | Create campaign
    |--------------------------------------------------------------------------
    */

    const campaign = await Campaign.create({
      subject: subject.trim(),
      message: message.trim(),

      status: "running",

      totalCount,

      sentCount: 0,
      failedCount: 0,

      startedAt: new Date(),

      pausedAt: null,
      stoppedAt: null,
      completedAt: null,

      lastError: "",
    });

    return res.status(201).json({
      ok: true,
      message:
        "Campaign started. The campaign processor will handle the leads.",
      campaign: {
        id: campaign._id,
        status: campaign.status,
        ...getProgress(campaign),
      },
    });
  } catch (error) {
    console.error("Campaign start failed:", error);

    return res.status(500).json({
      ok: false,
      message: error.message || "Failed to start campaign.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| Pause campaign
|--------------------------------------------------------------------------
*/

router.post("/pause", async (req, res) => {
  try {
    const campaign = await Campaign.findOneAndUpdate(
      {
        status: "running",
      },
      {
        $set: {
          status: "paused",
          pausedAt: new Date(),
        },
      },
      {
        returnDocument: "after",
      },
    );

    if (!campaign) {
      return res.status(404).json({
        ok: false,
        message: "No running campaign found.",
      });
    }

    return res.json({
      ok: true,
      message: "Campaign paused.",
      campaign: {
        id: campaign._id,
        status: campaign.status,
        ...getProgress(campaign),
      },
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      message: error.message,
    });
  }
});

/*
|--------------------------------------------------------------------------
| Stop campaign
|--------------------------------------------------------------------------
*/

router.post("/stop", async (req, res) => {
  try {
    const campaign = await Campaign.findOneAndUpdate(
      {
        status: {
          $in: ["running", "paused"],
        },
      },
      {
        $set: {
          status: "stopped",
          stoppedAt: new Date(),
        },
      },
      {
        returnDocument: "after",
      },
    );

    if (!campaign) {
      return res.status(404).json({
        ok: false,
        message: "No active campaign found.",
      });
    }

    return res.json({
      ok: true,
      message: "Campaign stopped.",
      campaign: {
        id: campaign._id,
        status: campaign.status,
        ...getProgress(campaign),
      },
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      message: error.message,
    });
  }
});

/*
|--------------------------------------------------------------------------
| Campaign status
|--------------------------------------------------------------------------
*/

router.get("/status", async (req, res) => {
  try {
    const campaign = await Campaign.findOne().sort({ createdAt: -1 }).lean();

    if (!campaign) {
      return res.json({
        ok: true,
        campaign: null,
      });
    }

    return res.json({
      ok: true,

      campaign: {
        ...campaign,
        progress: getProgress(campaign),
      },
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      message: error.message,
    });
  }
});

/*
|--------------------------------------------------------------------------
| Campaign history
|--------------------------------------------------------------------------
*/

router.get("/history", async (req, res) => {
  try {
    const campaigns = await Campaign.find()
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return res.json({
      ok: true,

      campaigns: campaigns.map((campaign) => ({
        ...campaign,
        progress: getProgress(campaign),
      })),
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      message: error.message,
    });
  }
});

/*
|--------------------------------------------------------------------------
| PROCESS CAMPAIGN BATCH
|--------------------------------------------------------------------------
|
| This endpoint processes a small number of leads.
|
| It is intentionally NOT an infinite worker.
|
| Vercel Cron can call this endpoint repeatedly.
|
|--------------------------------------------------------------------------
*/

router.post("/process", async (req, res) => {
  try {
    /*
    |--------------------------------------------------------------------------
    | Optional cron protection
    |--------------------------------------------------------------------------
    */

    const cronSecret = process.env.CRON_SECRET;

    if (cronSecret) {
      const authorization = req.headers.authorization || "";

      const expected = `Bearer ${cronSecret}`;

      if (authorization !== expected) {
        return res.status(401).json({
          ok: false,
          message: "Unauthorized.",
        });
      }
    }

    /*
    |--------------------------------------------------------------------------
    | Find running campaign
    |--------------------------------------------------------------------------
    */

    const campaign = await Campaign.findOne({
      status: "running",
    });

    if (!campaign) {
      return res.json({
        ok: true,
        message: "No running campaign.",
        processed: 0,
      });
    }

    let processed = 0;
    let sent = 0;
    let failed = 0;

    /*
    |--------------------------------------------------------------------------
    | Process a controlled batch
    |--------------------------------------------------------------------------
    */

    for (let i = 0; i < BATCH_SIZE; i++) {
      /*
      |--------------------------------------------------------------------------
      | Re-check campaign status
      |--------------------------------------------------------------------------
      */

      const currentCampaign = await Campaign.findById(campaign._id);

      if (!currentCampaign || currentCampaign.status !== "running") {
        break;
      }

      /*
      |--------------------------------------------------------------------------
      | Atomically claim one pending lead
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
          returnDocument: "after",
          sort: {
            createdAt: 1,
          },
        },
      );

      if (!lead) {
        /*
        |--------------------------------------------------------------------------
        | No more pending leads
        |--------------------------------------------------------------------------
        */

        await Campaign.findByIdAndUpdate(campaign._id, {
          $set: {
            status: "completed",
            completedAt: new Date(),
          },
        });

        break;
      }

      try {
        const personalizedSubject = personalize(currentCampaign.subject, lead);

        const personalizedMessage = personalize(currentCampaign.message, lead);

        await sendEmail({
          to: lead.email,
          subject: personalizedSubject,
          text: personalizedMessage,
        });

        await Lead.findByIdAndUpdate(lead._id, {
          $set: {
            status: "sent",
            sentAt: new Date(),
            lastError: "",
          },
        });

        await Campaign.findByIdAndUpdate(campaign._id, {
          $inc: {
            sentCount: 1,
          },
        });

        sent++;
        processed++;
      } catch (error) {
        console.error(`Failed to send ${lead.email}:`, error.message);

        await Lead.findByIdAndUpdate(lead._id, {
          $set: {
            status: "failed",
            lastError: error.message || "Email sending failed.",
          },

          $inc: {
            retryCount: 1,
          },
        });

        await Campaign.findByIdAndUpdate(campaign._id, {
          $inc: {
            failedCount: 1,
          },

          $set: {
            lastError: error.message || "Email sending failed.",
          },
        });

        failed++;
        processed++;
      }

      /*
      |--------------------------------------------------------------------------
      | Small delay between messages
      |--------------------------------------------------------------------------
      */

      if (i < BATCH_SIZE - 1) {
        await sleep(SEND_DELAY);
      }
    }

    /*
    |--------------------------------------------------------------------------
    | Check whether campaign has finished
    |--------------------------------------------------------------------------
    */

    const remaining = await Lead.countDocuments({
      status: "pending",
    });

    const updatedCampaign = await Campaign.findById(campaign._id);

    if (
      updatedCampaign &&
      updatedCampaign.status === "running" &&
      remaining === 0
    ) {
      updatedCampaign.status = "completed";

      updatedCampaign.completedAt = new Date();

      await updatedCampaign.save();
    }

    return res.json({
      ok: true,

      campaignId: campaign._id,

      processed,
      sent,
      failed,

      remaining,

      campaign: updatedCampaign
        ? {
            status: updatedCampaign.status,

            ...getProgress(updatedCampaign),
          }
        : null,
    });
  } catch (error) {
    console.error("Campaign processor failed:", error);

    return res.status(500).json({
      ok: false,
      message: error.message || "Campaign processing failed.",
    });
  }
});

module.exports = router;
