const express = require("express");

const Lead = require("../models/Lead");
const Campaign = require("../models/Campaign");
const { sendEmail } = require("../services/mailer");

const router = express.Router();

let workerRunning = false;
let activeCampaignId = null;
let stopRequested = false;

const SEND_DELAY = 5000;

function personalize(text, lead) {
  const name = String(lead.name || "").trim();
  const company = String(lead.company || "").trim();

  return String(text)
    .replace(/\{\{\s*name\s*\}\}/gi, name || "there")
    .replace(/\{\{\s*company\s*\}\}/gi, company || "your business");
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/*
|--------------------------------------------------------------------------
| START CAMPAIGN
|--------------------------------------------------------------------------
*/

router.post("/start", async (req, res) => {
  try {
    if (workerRunning) {
      return res.status(400).json({
        error: "A campaign is already running.",
      });
    }

    const { subject, message } = req.body;

    if (typeof subject !== "string" || !subject.trim()) {
      return res.status(400).json({
        error: "Subject is required.",
      });
    }

    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        error: "Message is required.",
      });
    }

    const pendingCount = await Lead.countDocuments({
      status: "pending",
    });

    if (pendingCount === 0) {
      return res.status(400).json({
        error: "There are no pending leads.",
      });
    }

    /*
     * Create a fresh campaign.
     */

    const campaign = await Campaign.create({
      subject: subject.trim(),
      message: message.trim(),
      status: "running",
      startedAt: new Date(),
      sentCount: 0,
      failedCount: 0,
    });

    activeCampaignId = campaign._id.toString();

    stopRequested = false;
    workerRunning = true;

    /*
     * Start worker without blocking
     * the HTTP response.
     */

    runCampaign(campaign._id.toString()).catch(async (error) => {
      console.error("Campaign worker crashed:", error);

      try {
        await Campaign.findByIdAndUpdate(campaign._id, {
          status: "stopped",
        });
      } catch (dbError) {
        console.error("Could not update crashed campaign:", dbError);
      }

      workerRunning = false;
      activeCampaignId = null;
    });

    return res.json({
      success: true,
      message: "Campaign started.",
      campaignId: campaign._id,
      pending: pendingCount,
    });
  } catch (error) {
    console.error("Start campaign error:", error);

    return res.status(500).json({
      error: "Could not start campaign.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| PAUSE CAMPAIGN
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

    await campaign.save();

    return res.json({
      success: true,
      message: "Campaign paused.",
    });
  } catch (error) {
    console.error("Pause campaign error:", error);

    return res.status(500).json({
      error: "Could not pause campaign.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| STOP CAMPAIGN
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

    await campaign.save();

    return res.json({
      success: true,
      message: "Campaign stopped.",
    });
  } catch (error) {
    console.error("Stop campaign error:", error);

    return res.status(500).json({
      error: "Could not stop campaign.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| CAMPAIGN STATUS
|--------------------------------------------------------------------------
*/

router.get("/status", async (req, res) => {
  try {
    let campaign = null;

    if (activeCampaignId) {
      campaign = await Campaign.findById(activeCampaignId);
    }

    /*
     * If there is no active campaign,
     * return the most recent one.
     */

    if (!campaign) {
      campaign = await Campaign.findOne().sort({
        createdAt: -1,
      });
    }

    return res.json({
      workerRunning,
      activeCampaignId,
      campaign,
    });
  } catch (error) {
    console.error("Campaign status error:", error);

    return res.status(500).json({
      error: "Could not get campaign status.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| CAMPAIGN WORKER
|--------------------------------------------------------------------------
*/

async function runCampaign(campaignId) {
  console.log(`Campaign worker started: ${campaignId}`);

  try {
    while (true) {
      /*
       * Check our local stop flag.
       */

      if (stopRequested) {
        console.log("Stop requested.");

        break;
      }

      /*
       * Reload campaign from MongoDB.
       */

      const campaign = await Campaign.findById(campaignId);

      if (!campaign) {
        console.log("Campaign no longer exists.");

        break;
      }

      /*
       * PAUSED
       */

      if (campaign.status === "paused") {
        console.log("Campaign paused.");

        workerRunning = false;

        return;
      }

      /*
       * STOPPED
       */

      if (campaign.status === "stopped") {
        console.log("Campaign stopped.");

        break;
      }

      /*
       * Only running campaigns
       * are allowed to send.
       */

      if (campaign.status !== "running") {
        break;
      }

      /*
       * Find the next pending lead.
       */

      const lead = await Lead.findOneAndUpdate(
        {
          status: "pending",
        },
        {
          $set: {
            status: "sending",
          },
        },
        {
          sort: {
            createdAt: 1,
          },
          new: true,
        },
      );

      /*
       * No more leads.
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

      try {
        /*
         * Personalize message.
         */

        const personalizedMessage = personalize(campaign.message, lead);
        const personalizedSubject = personalize(campaign.subject, lead);

        /*
         * Send email.
         */

        await sendEmail({
          to: lead.email,
          subject: personalizedSubject,
          text: personalizedMessage,
        });

        /*
         * Mark lead as sent.
         */

        await Lead.findByIdAndUpdate(lead._id, {
          status: "sent",
          sentAt: new Date(),
          lastError: "",
        });

        /*
         * Increase sent count.
         */

        await Campaign.findByIdAndUpdate(campaignId, {
          $inc: {
            sentCount: 1,
          },
        });

        console.log(`Successfully sent to ${lead.email}`);
      } catch (error) {
        console.error(`Failed to send to ${lead.email}:`, error.message);

        /*
         * Mark failed.
         */

        await Lead.findByIdAndUpdate(lead._id, {
          status: "failed",
          lastError: error.message || "Email failed",
        });

        /*
         * Increase failed count.
         */

        await Campaign.findByIdAndUpdate(campaignId, {
          $inc: {
            failedCount: 1,
          },
        });
      }

      /*
       * Wait before next email.
       */

      if (!stopRequested) {
        await sleep(SEND_DELAY);
      }
    }
  } catch (error) {
    console.error("Worker error:", error);

    /*
     * If something unexpected happens,
     * don't leave the campaign saying
     * "running" forever.
     */

    try {
      await Campaign.findByIdAndUpdate(campaignId, {
        status: "stopped",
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
