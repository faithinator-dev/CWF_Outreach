const uploadForm = document.getElementById("uploadForm");

const uploadResult = document.getElementById("uploadResult");

const campaignResult = document.getElementById("campaignResult");

async function loadStats() {
  const response = await fetch("/api/leads/stats");

  const data = await response.json();

  document.getElementById("total").textContent = data.total;

  document.getElementById("pending").textContent = data.pending;

  document.getElementById("sent").textContent = data.sent;

  document.getElementById("replied").textContent = data.replied;
}

async function loadLeads() {
  const response = await fetch("/api/leads");

  const leads = await response.json();

  const table = document.getElementById("leadTable");

  table.innerHTML = "";

  for (const lead of leads) {
    const row = document.createElement("tr");

    row.innerHTML = `
      <td>${escapeHTML(lead.company)}</td>

      <td>${escapeHTML(lead.name)}</td>

      <td>${escapeHTML(lead.email)}</td>

      <td>
        <span class="status">
          ${escapeHTML(lead.status)}
        </span>
      </td>

      <th><button onclick="deleteLead('${lead._id}')">
  Delete
</button></th>
    `;

    table.appendChild(row);
  }
}

function escapeHTML(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

uploadForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const file = document.getElementById("csvFile").files[0];

  if (!file) {
    return;
  }

  const formData = new FormData();

  formData.append("file", file);

  uploadResult.textContent = "Importing...";

  try {
    const response = await fetch("/api/leads/import", {
      method: "POST",
      body: formData,
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Import failed.");
    }

    uploadResult.textContent =
      `Imported ${data.imported} leads. ` + `${data.skipped} skipped.`;

    uploadForm.reset();

    await loadStats();
    await loadLeads();
  } catch (error) {
    uploadResult.textContent = error.message;
  }
});

document.getElementById("startBtn").addEventListener("click", async () => {
  const subject = document.getElementById("subject").value.trim();

  const message = document.getElementById("message").value.trim();

  if (!subject || !message) {
    campaignResult.textContent = "Subject and message are required.";

    return;
  }

  campaignResult.textContent = "Starting campaign...";

  try {
    const response = await fetch("/api/campaign/start", {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        subject,
        message,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error);
    }

    campaignResult.textContent = "Campaign started.";

    await loadStats();
  } catch (error) {
    campaignResult.textContent = error.message;
  }
});

document.getElementById("pauseBtn").addEventListener("click", async () => {
  const response = await fetch("/api/campaign/pause", {
    method: "POST",
  });

  const data = await response.json();

  campaignResult.textContent = data.message || data.error;
});

document.getElementById("stopBtn").addEventListener("click", async () => {
  const response = await fetch("/api/campaign/stop", {
    method: "POST",
  });

  const data = await response.json();

  campaignResult.textContent = data.message || data.error;
});

async function deleteLead(id) {
  const confirmed = confirm("Delete this lead?");

  if (!confirmed) return;

  const response = await fetch(`/api/leads/${id}`, {
    method: "DELETE",
  });

  const data = await response.json();

  if (!response.ok) {
    alert(data.message || "Failed to delete lead");
    return;
  }

  alert("Lead deleted successfully");

  // Reload your leads table
  loadLeads();
}

async function refresh() {
  await loadStats();
  await loadLeads();
}

refresh();

setInterval(refresh, 5000);
