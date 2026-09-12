CWF Lead Outreach

«A Node.js and MongoDB-powered outreach management system for importing business leads from CSV, managing campaigns, personalizing emails, and sending them through Gmail SMTP with controlled delivery.»

Overview

CWF Lead Outreach is a lightweight email outreach platform built with Node.js, Express, MongoDB, and Nodemailer.

It allows you to import business leads from a CSV file, create an email campaign, personalize messages using lead information, and send emails automatically through an SMTP provider.

The system was designed to make legitimate business outreach easier to manage without manually sending individual emails.

---

Features

- 📥 Import leads from CSV
- 📋 Lead management dashboard
- 🗑️ Delete individual leads
- 🚫 Unsubscribe leads
- 🔎 Track lead status
- ✉️ Gmail SMTP email delivery
- 🎯 Personalized email messages
- 🏢 Company personalization
- 📝 Personalized email subjects
- ⏱️ Controlled delay between emails
- ▶️ Start campaigns
- ⏸️ Pause campaigns
- ⏹️ Stop campaigns
- 📊 Track sent and failed emails
- ❌ Store email failure reasons
- 📈 Campaign status tracking
- 💾 MongoDB persistence
- 🔐 Environment-based configuration

---

Personalization

Campaigns support dynamic variables.

Available variables

{{name}}
{{company}}

For example:

Hello {{name}},

I came across {{company}} and wanted to reach out.

I'm a web developer and I help businesses build modern websites.

If the lead is:

Name: John
Company: John's Bakery

The recipient receives:

Hello John,

I came across John's Bakery and wanted to reach out.

I'm a web developer and I help businesses build modern websites.

Variables can also be used in the email subject:

A website for {{company}}

The system supports variations such as:

{{name}}
{{ name }}
{{NAME}}
{{ Name }}

---

Tech Stack

Technology| Purpose
Node.js| Backend runtime
Express.js| API and server
MongoDB| Database
Mongoose| MongoDB ODM
Nodemailer| Email delivery
Multer| CSV file uploads
csv-parser| CSV processing
dotenv| Environment configuration
HTML/CSS/JavaScript| Frontend

---

Project Structure

lead_Outreach/
│
├── models/
│   ├── Lead.js
│   └── Campaign.js
│
├── routes/
│   ├── leads.js
│   └── campaign.js
│
├── services/
│   └── mailer.js
│
├── public/
│   ├── index.html
│   ├── style.css
│   └── app.js
│
├── uploads/
│
├── .env
├── .gitignore
├── package.json
├── package-lock.json
└── server.js

---

Installation

1. Clone the repository

git clone YOUR_REPOSITORY_URL
cd lead_Outreach

1. Install dependencies

npm install

1. Configure environment variables

Create a ".env" file in the project root:

PORT=3000

MONGO_URI=mongodb://127.0.0.1:27017/cwf_outreach

SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true

SMTP_USER=<your-email@gmail.com>
SMTP_PASS=your-google-app-password

FROM_NAME=Faith Toluwanimi
FROM_EMAIL=<your-email@gmail.com>

«Important: "SMTP_PASS" should contain a Google App Password rather than your normal Gmail password.»

Never commit ".env" to GitHub.

---

Running the Application

Start the development server:

npm run dev

Or with Nodemon directly:

nodemon

Without Nodemon:

node server.js

The application will be available at:

<http://localhost:3000>

---

CSV Import

The application accepts CSV files containing lead information.

Example:

name,email,company
John,<john@example.com>,John's Bakery
Sarah,<sarah@example.com>,Sarah Designs
David,<david@example.com>,David Technologies

The system stores the leads in MongoDB and prevents duplicate email addresses from being imported.

---

Lead Statuses

Each lead can have one of several statuses:

pending
sending
sent
failed
replied
unsubscribed

Status meanings

Pending

The lead is waiting to be processed.

Sending

The system is currently processing the lead.

Sent

The email was successfully handed to the SMTP server.

Failed

The email could not be sent. The system stores the error message.

Replied

Reserved for future reply tracking.

Unsubscribed

The lead should no longer receive outreach.

---

Campaign System

A campaign contains:

Subject
Message
Status
Started At
Completed At
Sent Count
Failed Count

Campaign statuses include:

idle
running
paused
stopped
completed

When a campaign starts, the worker:

1. Finds the next pending lead.
2. Marks the lead as "sending".
3. Personalizes the subject.
4. Personalizes the message.
5. Sends the email through SMTP.
6. Marks the lead as "sent" or "failed".
7. Updates campaign statistics.
8. Waits before processing the next lead.
9. Continues until there are no pending leads.

---

Email Delivery

The project uses Nodemailer for SMTP delivery.

For Gmail, the application uses:

SMTP Host: smtp.gmail.com
SMTP Port: 465
Secure: true

Before sending campaigns, the application verifies the SMTP connection.

This helps identify configuration problems before attempting to process a campaign.

---

API

Leads

GET /api/leads

Returns imported leads.

GET /api/leads/stats

Returns lead statistics.

POST /api/leads/import

Imports leads from a CSV file.

DELETE /api/leads/:id

Deletes a lead.

POST /api/leads/:id/unsubscribe

Unsubscribes a lead.

---

Campaigns

POST /api/campaign/start

Starts a campaign.

POST /api/campaign/pause

Pauses the active campaign.

POST /api/campaign/stop

Stops the active campaign.

GET /api/campaign/status

Returns campaign and worker status.

---

Safety & Outreach Practices

This project is intended for legitimate business outreach.

When using the system:

- Contact businesses with relevant offers.
- Use appropriate business contact information.
- Avoid sending unwanted high-volume messages.
- Respect unsubscribe requests.
- Do not repeatedly contact people who have opted out.
- Follow the email and privacy laws applicable to your location and recipients.
- Keep your sending volume appropriate for your SMTP provider.
- Never commit passwords, App Passwords, or API keys to the repository.

---

Error Handling

The application records failed email attempts.

For example:

Failed to send to <user@example.com>:
Authentication failed

The corresponding lead can be marked:

failed

while the error is stored for troubleshooting.

---

Current Version

V1

The current version focuses on the core outreach workflow:

CSV
 ↓
Lead Import
 ↓
MongoDB
 ↓
Campaign
 ↓
Personalization
 ↓
SMTP
 ↓
Email Delivery
 ↓
Campaign Statistics

---

Future Improvements

Planned improvements include:

- 🔄 Retry failed emails
- 🔍 Advanced lead search
- 🏷️ Lead tags
- 📊 Advanced campaign analytics
- 📈 Delivery statistics
- 📧 Reply tracking
- 📨 Multiple email templates
- 👥 Contact segmentation
- 📤 Export leads
- 📑 Campaign history
- 🔐 Authentication
- 👤 Multiple users
- ⚙️ SMTP provider management
- 🗓️ Campaign scheduling
- 🧪 Email preview/testing mode

---

Author

Faith Toluwanimi

Full-Stack Developer focused on building practical software products and developer tools.

Portfolio

<https://coft-teal.vercel.app>

---

License

This project is intended for educational, development, and legitimate business outreach purposes.

Use responsibly and comply with applicable email and privacy regulations.
