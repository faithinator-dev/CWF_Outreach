const nodemailer = require("nodemailer");

const smtpPort = Number(process.env.SMTP_PORT || 465);

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: smtpPort,
  secure: process.env.SMTP_SECURE === "true" || smtpPort === 465,

  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },

  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 20000,
});

/*
|--------------------------------------------------------------------------
| SMTP verification
|--------------------------------------------------------------------------
*/

async function verifyMailer() {
  if (
    !process.env.SMTP_HOST ||
    !process.env.SMTP_USER ||
    !process.env.SMTP_PASS
  ) {
    throw new Error("SMTP configuration is incomplete.");
  }

  return transporter.verify();
}

/*
|--------------------------------------------------------------------------
| Send email
|--------------------------------------------------------------------------
*/

async function sendEmail({ to, subject, text }) {
  if (!to) {
    throw new Error("Recipient email is required.");
  }

  if (!subject) {
    throw new Error("Email subject is required.");
  }

  if (!text) {
    throw new Error("Email message is required.");
  }

  return transporter.sendMail({
    from: `"${process.env.FROM_NAME || "CWF Outreach"}" <${
      process.env.FROM_EMAIL || process.env.SMTP_USER
    }>`,
    to,
    subject,
    text,
  });
}

/*
|--------------------------------------------------------------------------
| Mailer configuration status
|--------------------------------------------------------------------------
*/

function getMailerStatus() {
  return {
    configured: Boolean(
      process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS,
    ),

    host: process.env.SMTP_HOST || "",

    port: smtpPort,

    secure: process.env.SMTP_SECURE === "true" || smtpPort === 465,

    from: process.env.FROM_EMAIL || process.env.SMTP_USER || "",
  };
}

module.exports = {
  sendEmail,
  verifyMailer,
  getMailerStatus,
};
