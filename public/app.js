/*
|--------------------------------------------------------------------------
| CWF OUTREACH V1.5
| Frontend Controller
|--------------------------------------------------------------------------
*/

"use strict";

/*
|--------------------------------------------------------------------------
| State
|--------------------------------------------------------------------------
*/

const state = {
  currentSection: "overview",

  leads: [],
  selectedLeads: new Set(),

  page: 1,
  limit: 15,

  search: "",
  status: "",

  totalPages: 1,

  campaign: null,

  refreshTimer: null,
};

/*
|--------------------------------------------------------------------------
| DOM Helpers
|--------------------------------------------------------------------------
*/

const $ = (selector) => document.querySelector(selector);

const $$ = (selector) => document.querySelectorAll(selector);

function escapeHTML(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatNumber(number) {
  return Number(number || 0).toLocaleString();
}

function formatDate(date) {
  if (!date) return "—";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return "—";
  }

  return parsed.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function capitalize(value) {
  if (!value) return "";

  return value.charAt(0).toUpperCase() + value.slice(1);
}

/*
|--------------------------------------------------------------------------
| Toast
|--------------------------------------------------------------------------
*/

function showToast(message, type = "success") {
  const toast = $("#toast");
  const toastMessage = $("#toastMessage");

  if (!toast || !toastMessage) return;

  toastMessage.textContent = message;

  toast.classList.remove("hidden", "success", "error", "warning");

  toast.classList.add(type);

  clearTimeout(showToast.timer);

  showToast.timer = setTimeout(() => {
    toast.classList.add("hidden");
  }, 3500);
}

/*
|--------------------------------------------------------------------------
| API
|--------------------------------------------------------------------------
*/

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,

    headers: {
      ...(options.body instanceof FormData
        ? {}
        : {
            "Content-Type": "application/json",
          }),

      ...(options.headers || {}),
    },
  });

  let data = null;

  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (!response.ok) {
    throw new Error(
      data.message || data.error || `Request failed (${response.status})`,
    );
  }

  return data;
}

/*
|--------------------------------------------------------------------------
| Navigation
|--------------------------------------------------------------------------
*/

function switchSection(section) {
  if (!section) return;

  state.currentSection = section;

  $$(".page-section").forEach((element) => {
    element.classList.remove("active");
  });

  const target = $(`#section-${section}`);

  if (target) {
    target.classList.add("active");
  }

  $$(".nav-item").forEach((button) => {
    button.classList.toggle("active", button.dataset.section === section);
  });

  const titles = {
    overview: ["Overview", "Manage your leads and outreach campaigns."],

    leads: ["Leads", "Search and manage your outreach contacts."],

    campaign: ["Campaign", "Create and manage personalized outreach."],

    history: ["History", "Review previous campaigns."],
  };

  const title = titles[section] || titles.overview;

  $("#pageTitle").textContent = title[0];

  $("#pageSubtitle").textContent = title[1];

  if (section === "leads") {
    loadLeads();
  }

  if (section === "history") {
    loadCampaignHistory();
  }

  if (section === "campaign") {
    loadCampaignStatus();
    updatePendingCount();
  }

  /*
  |--------------------------------------------------------------------------
  | Close mobile sidebar
  |--------------------------------------------------------------------------
  */

  $("#sidebar")?.classList.remove("open");
}

/*
|--------------------------------------------------------------------------
| Navigation listeners
|--------------------------------------------------------------------------
*/

$$("[data-section]").forEach((element) => {
  element.addEventListener("click", () => {
    switchSection(element.dataset.section);
  });
});

/*
|--------------------------------------------------------------------------
| Mobile menu
|--------------------------------------------------------------------------
*/

$("#mobileMenu")?.addEventListener("click", () => {
  $("#sidebar")?.classList.toggle("open");
});

/*
|--------------------------------------------------------------------------
| Stats
|--------------------------------------------------------------------------
*/

async function loadStats() {
  try {
    const data = await apiRequest("/api/leads/stats");

    const stats = data.stats || data;

    $("#statTotal").textContent = formatNumber(stats.total);

    $("#statPending").textContent = formatNumber(stats.pending);

    $("#statSent").textContent = formatNumber(stats.sent);

    $("#statFailed").textContent = formatNumber(stats.failed);

    $("#statReplies").textContent = formatNumber(stats.replied);

    $("#statUnsubscribed").textContent = formatNumber(stats.unsubscribed);

    $("#campaignPendingCount").textContent = formatNumber(stats.pending);
  } catch (error) {
    console.error("Stats error:", error);
  }
}

/*
|--------------------------------------------------------------------------
| Leads
|--------------------------------------------------------------------------
*/

async function loadLeads() {
  const tbody = $("#leadsTableBody");

  if (!tbody) return;

  tbody.innerHTML = `
    <tr>
      <td colspan="7" class="empty-state">
        Loading leads...
      </td>
    </tr>
  `;

  try {
    const params = new URLSearchParams();

    params.set("page", state.page);

    params.set("limit", state.limit);

    if (state.search.trim()) {
      params.set("search", state.search.trim());
    }

    if (state.status) {
      params.set("status", state.status);
    }

    const data = await apiRequest(`/api/leads?${params.toString()}`);

    state.leads = data.leads || [];

    const pagination = data.pagination || {};

    state.totalPages = pagination.totalPages || 1;

    renderLeads();

    renderPagination(pagination);
  } catch (error) {
    console.error("Lead loading error:", error);

    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="empty-state error-state">
          ${escapeHTML(error.message)}
        </td>
      </tr>
    `;
  }
}

/*
|--------------------------------------------------------------------------
| Render leads
|--------------------------------------------------------------------------
*/

function renderLeads() {
  const tbody = $("#leadsTableBody");

  if (!tbody) return;

  if (!state.leads.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="empty-state">
          No leads found.
        </td>
      </tr>
    `;

    updateBulkBar();

    return;
  }

  tbody.innerHTML = state.leads
    .map((lead) => {
      const id = lead._id;

      const selected = state.selectedLeads.has(id);

      const initials = getInitials(lead.name || lead.company || lead.email);

      return `
          <tr data-lead-id="${escapeHTML(id)}">

            <td class="check-column">
              <input
                type="checkbox"
                class="lead-checkbox"
                data-id="${escapeHTML(id)}"
                ${selected ? "checked" : ""}
              />
            </td>

            <td>

              <div class="lead-person">

                <div class="lead-avatar">
                  ${escapeHTML(initials)}
                </div>

                <div>
                  <strong>
                    ${escapeHTML(lead.name || "Unnamed lead")}
                  </strong>

                  <small>
                    ${escapeHTML(
                      lead.retryCount ? `${lead.retryCount} retry` : "Lead",
                    )}
                  </small>
                </div>

              </div>

            </td>

            <td>
              ${escapeHTML(lead.company || "—")}
            </td>

            <td>
              <span class="email-text">
                ${escapeHTML(lead.email)}
              </span>
            </td>

            <td>
              <span
                class="status-badge status-${escapeHTML(lead.status)}"
              >
                ${escapeHTML(capitalize(lead.status))}
              </span>
            </td>

            <td>
              ${formatDate(lead.lastAttemptAt)}
            </td>

            <td>

              <div class="row-actions">

                ${
                  lead.status !== "unsubscribed"
                    ? `
                      <button
                        class="row-action unsubscribe-lead"
                        data-id="${escapeHTML(id)}"
                        title="Unsubscribe"
                      >
                        ⊘
                      </button>
                    `
                    : ""
                }

                ${
                  lead.status === "failed"
                    ? `
                      <button
                        class="row-action retry-lead"
                        data-id="${escapeHTML(id)}"
                        title="Retry"
                      >
                        ↻
                      </button>
                    `
                    : ""
                }

                <button
                  class="row-action delete-lead"
                  data-id="${escapeHTML(id)}"
                  title="Delete"
                >
                  ×
                </button>

              </div>

            </td>

          </tr>
        `;
    })
    .join("");

  attachLeadActions();

  updateBulkBar();
}

/*
|--------------------------------------------------------------------------
| Initials
|--------------------------------------------------------------------------
*/

function getInitials(value) {
  if (!value) return "?";

  const parts = String(value).trim().split(/\s+/).filter(Boolean);

  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/*
|--------------------------------------------------------------------------
| Lead actions
|--------------------------------------------------------------------------
*/

function attachLeadActions() {
  $$(".lead-checkbox").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      const id = checkbox.dataset.id;

      if (checkbox.checked) {
        state.selectedLeads.add(id);
      } else {
        state.selectedLeads.delete(id);
      }

      updateBulkBar();
    });
  });

  $$(".delete-lead").forEach((button) => {
    button.addEventListener("click", () => deleteLead(button.dataset.id));
  });

  $$(".unsubscribe-lead").forEach((button) => {
    button.addEventListener("click", () => unsubscribeLead(button.dataset.id));
  });

  $$(".retry-lead").forEach((button) => {
    button.addEventListener("click", () => retryLead(button.dataset.id));
  });
}

/*
|--------------------------------------------------------------------------
| Delete lead
|--------------------------------------------------------------------------
*/

async function deleteLead(id) {
  if (!confirm("Delete this lead permanently?")) {
    return;
  }

  try {
    await apiRequest(`/api/leads/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });

    state.selectedLeads.delete(id);

    showToast("Lead deleted successfully.");

    await refreshAll();
  } catch (error) {
    showToast(error.message, "error");
  }
}

/*
|--------------------------------------------------------------------------
| Unsubscribe lead
|--------------------------------------------------------------------------
*/

async function unsubscribeLead(id) {
  if (!confirm("Unsubscribe this lead?")) {
    return;
  }

  try {
    await apiRequest(`/api/leads/${encodeURIComponent(id)}/unsubscribe`, {
      method: "POST",
    });

    showToast("Lead unsubscribed.");

    await refreshAll();
  } catch (error) {
    showToast(error.message, "error");
  }
}

/*
|--------------------------------------------------------------------------
| Retry lead
|--------------------------------------------------------------------------
*/

async function retryLead(id) {
  try {
    await apiRequest(`/api/leads/${encodeURIComponent(id)}/retry`, {
      method: "POST",
    });

    showToast("Lead moved back to pending.");

    await refreshAll();
  } catch (error) {
    showToast(error.message, "error");
  }
}

/*
|--------------------------------------------------------------------------
| Select all
|--------------------------------------------------------------------------
*/

$("#selectAll")?.addEventListener("change", (event) => {
  const checked = event.target.checked;

  state.leads.forEach((lead) => {
    if (checked) {
      state.selectedLeads.add(lead._id);
    } else {
      state.selectedLeads.delete(lead._id);
    }
  });

  renderLeads();
});

/*
|--------------------------------------------------------------------------
| Bulk bar
|--------------------------------------------------------------------------
*/

function updateBulkBar() {
  const bar = $("#bulkBar");
  const count = $("#selectedCount");

  if (!bar || !count) return;

  const selected = state.selectedLeads.size;

  count.textContent = selected;

  bar.classList.toggle("hidden", selected === 0);
}

/*
|--------------------------------------------------------------------------
| Bulk action helper
|--------------------------------------------------------------------------
*/

async function performBulkAction(endpoint, confirmation) {
  const ids = [...state.selectedLeads];

  if (!ids.length) return;

  if (confirmation && !confirm(confirmation)) {
    return;
  }

  try {
    const data = await apiRequest(endpoint, {
      method: "POST",

      body: JSON.stringify({
        ids,
      }),
    });

    state.selectedLeads.clear();

    showToast(data.message || "Bulk action completed.");

    await refreshAll();
  } catch (error) {
    showToast(error.message, "error");
  }
}

$("#bulkDelete")?.addEventListener("click", () =>
  performBulkAction("/api/leads/bulk-delete", "Delete all selected leads?"),
);

$("#bulkUnsubscribe")?.addEventListener("click", () =>
  performBulkAction(
    "/api/leads/bulk-unsubscribe",
    "Unsubscribe all selected leads?",
  ),
);

$("#bulkRetry")?.addEventListener("click", () =>
  performBulkAction(
    "/api/leads/bulk-retry",
    "Retry all selected failed leads?",
  ),
);

/*
|--------------------------------------------------------------------------
| Search
|--------------------------------------------------------------------------
*/

let searchTimer = null;

$("#leadSearch")?.addEventListener("input", (event) => {
  clearTimeout(searchTimer);

  searchTimer = setTimeout(() => {
    state.search = event.target.value;

    state.page = 1;

    loadLeads();
  }, 350);
});

/*
|--------------------------------------------------------------------------
| Status filter
|--------------------------------------------------------------------------
*/

$("#statusFilter")?.addEventListener("change", (event) => {
  state.status = event.target.value;

  state.page = 1;

  loadLeads();
});

/*
|--------------------------------------------------------------------------
| Clear filters
|--------------------------------------------------------------------------
*/

$("#clearFilters")?.addEventListener("click", () => {
  state.search = "";
  state.status = "";
  state.page = 1;

  $("#leadSearch").value = "";
  $("#statusFilter").value = "";

  loadLeads();
});

/*
|--------------------------------------------------------------------------
| Pagination
|--------------------------------------------------------------------------
*/

function renderPagination(pagination) {
  const info = $("#paginationInfo");

  const current = $("#currentPage");

  if (!info || !current) return;

  const page = pagination.page || state.page;

  const total = pagination.total || 0;

  const limit = pagination.limit || state.limit;

  const start = total === 0 ? 0 : (page - 1) * limit + 1;

  const end = Math.min(page * limit, total);

  info.textContent =
    total === 0 ? "Showing 0 leads" : `Showing ${start}–${end} of ${total}`;

  current.textContent = page;

  $("#previousPage").disabled = page <= 1;

  $("#nextPage").disabled = page >= (pagination.totalPages || 1);

  const selectAll = $("#selectAll");

  if (selectAll) {
    selectAll.checked =
      state.leads.length > 0 &&
      state.leads.every((lead) => state.selectedLeads.has(lead._id));
  }
}

$("#previousPage")?.addEventListener("click", () => {
  if (state.page <= 1) return;

  state.page--;

  loadLeads();
});

$("#nextPage")?.addEventListener("click", () => {
  if (state.page >= state.totalPages) {
    return;
  }

  state.page++;

  loadLeads();
});

/*
|--------------------------------------------------------------------------
| CSV Import
|--------------------------------------------------------------------------
*/

$("#csvFile")?.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];

  if (!file) return;

  try {
    const formData = new FormData();

    formData.append("file", file);

    const data = await apiRequest("/api/leads/import", {
      method: "POST",
      body: formData,
    });

    showToast(data.message || "CSV imported successfully.");

    event.target.value = "";

    state.page = 1;

    await refreshAll();
    switchSection("leads");
  } catch (error) {
    showToast(error.message, "error");

    event.target.value = "";
  }
});

/*
|--------------------------------------------------------------------------
| Campaign status
|--------------------------------------------------------------------------
*/

async function loadCampaignStatus() {
  try {
    const data = await apiRequest("/api/campaign/status");

    state.campaign = data.campaign || null;

    renderCampaignStatus();
  } catch (error) {
    console.error("Campaign status error:", error);
  }
}

/*
|--------------------------------------------------------------------------
| Render campaign
|--------------------------------------------------------------------------
*/

function renderCampaignStatus() {
  const campaign = state.campaign;

  if (!campaign) {
    setCampaignUI(null);
    return;
  }

  const progress = campaign.progress || {};

  const percentage = Number(progress.percentage || 0);

  $("#overviewCampaignTitle").textContent = campaign.subject || "Campaign";

  $("#overviewCampaignStatus").textContent = capitalize(
    campaign.status || "idle",
  );

  $("#overviewProgressText").textContent = `${percentage}%`;

  $("#overviewProgressBar").style.width = `${percentage}%`;

  $("#overviewSent").textContent = formatNumber(progress.sent);

  $("#overviewFailed").textContent = formatNumber(progress.failed);

  $("#overviewRemaining").textContent = formatNumber(progress.remaining);

  $("#campaignStatusTitle").textContent = campaign.subject || "Campaign";

  $("#campaignStatusBadge").textContent = capitalize(campaign.status || "idle");

  $("#campaignProgressBar").style.width = `${percentage}%`;

  $("#campaignProgressPercent").textContent = `${percentage}%`;

  $("#campaignSent").textContent = formatNumber(progress.sent);

  $("#campaignFailed").textContent = formatNumber(progress.failed);

  $("#campaignRemaining").textContent = formatNumber(progress.remaining);

  updateCampaignButtons(campaign.status);
}

/*
|--------------------------------------------------------------------------
| Empty campaign UI
|--------------------------------------------------------------------------
*/

function setCampaignUI(campaign) {
  if (!campaign) {
    $("#overviewCampaignTitle").textContent = "No campaign";

    $("#overviewCampaignStatus").textContent = "Idle";

    $("#overviewProgressText").textContent = "0%";

    $("#overviewProgressBar").style.width = "0%";

    $("#overviewSent").textContent = "0";

    $("#overviewFailed").textContent = "0";

    $("#overviewRemaining").textContent = "0";

    $("#campaignStatusTitle").textContent = "No active campaign";

    $("#campaignStatusBadge").textContent = "Idle";

    $("#campaignProgressBar").style.width = "0%";

    $("#campaignProgressPercent").textContent = "0%";

    $("#campaignSent").textContent = "0";

    $("#campaignFailed").textContent = "0";

    $("#campaignRemaining").textContent = "0";

    updateCampaignButtons("idle");
  }
}

/*
|--------------------------------------------------------------------------
| Campaign buttons
|--------------------------------------------------------------------------
*/

function updateCampaignButtons(status) {
  const start = $("#startCampaign");

  const pause = $("#pauseCampaign");

  const stop = $("#stopCampaign");

  if (!start || !pause || !stop) {
    return;
  }

  if (status === "running") {
    start.disabled = true;
    pause.disabled = false;
    stop.disabled = false;
    return;
  }

  if (status === "paused") {
    start.disabled = false;
    pause.disabled = true;
    stop.disabled = false;

    start.textContent = "▶ Resume Campaign";

    return;
  }

  start.disabled = false;
  pause.disabled = true;
  stop.disabled = true;

  start.textContent = "▶ Start Campaign";
}

/*
|--------------------------------------------------------------------------
| Start campaign
|--------------------------------------------------------------------------
*/

async function startCampaign() {
  const subject = $("#campaignSubject").value.trim();

  const message = $("#campaignMessage").value.trim();

  if (!subject) {
    showToast("Campaign subject is required.", "warning");

    return;
  }

  if (!message) {
    showToast("Campaign message is required.", "warning");

    return;
  }

  try {
    const data = await apiRequest("/api/campaign/start", {
      method: "POST",

      body: JSON.stringify({
        subject,
        message,
      }),
    });

    showToast(data.message || "Campaign started.");

    await loadCampaignStatus();
    await loadStats();
  } catch (error) {
    showToast(error.message, "error");
  }
}

$("#startCampaign")?.addEventListener("click", startCampaign);

/*
|--------------------------------------------------------------------------
| Pause campaign
|--------------------------------------------------------------------------
*/

$("#pauseCampaign")?.addEventListener("click", async () => {
  try {
    const data = await apiRequest("/api/campaign/pause", {
      method: "POST",
    });

    showToast(data.message || "Campaign paused.");

    await loadCampaignStatus();
  } catch (error) {
    showToast(error.message, "error");
  }
});

/*
|--------------------------------------------------------------------------
| Stop campaign
|--------------------------------------------------------------------------
*/

$("#stopCampaign")?.addEventListener("click", async () => {
  if (!confirm("Stop the current campaign?")) {
    return;
  }

  try {
    const data = await apiRequest("/api/campaign/stop", {
      method: "POST",
    });

    showToast(data.message || "Campaign stopped.");

    await loadCampaignStatus();
  } catch (error) {
    showToast(error.message, "error");
  }
});

/*
|--------------------------------------------------------------------------
| Test email
|--------------------------------------------------------------------------
*/

$("#sendTestEmail")?.addEventListener("click", async () => {
  const to = $("#testEmail").value.trim();

  const subject = $("#campaignSubject").value.trim();

  const message = $("#campaignMessage").value.trim();

  if (!to) {
    showToast("Enter a test recipient.", "warning");

    return;
  }

  if (!subject || !message) {
    showToast("Enter the campaign subject and message first.", "warning");

    return;
  }

  try {
    const button = $("#sendTestEmail");

    button.disabled = true;
    button.textContent = "Sending...";

    const data = await apiRequest("/api/campaign/test-email", {
      method: "POST",

      body: JSON.stringify({
        to,
        subject,
        message,
      }),
    });

    showToast(data.message || "Test email sent.");
  } catch (error) {
    showToast(error.message, "error");
  } finally {
    const button = $("#sendTestEmail");

    button.disabled = false;
    button.textContent = "Send Test";
  }
});

/*
|--------------------------------------------------------------------------
| Campaign preview
|--------------------------------------------------------------------------
*/

$("#previewCampaign")?.addEventListener("click", () => {
  const subject = $("#campaignSubject").value.trim();

  const message = $("#campaignMessage").value.trim();

  $("#previewSubject").textContent = subject || "No subject";

  /*
    |--------------------------------------------------------------------------
    | Fake lead for preview
    |--------------------------------------------------------------------------
    */

  const previewName = "John";

  const previewCompany = "Example Company";

  const previewEmail = "john@example.com";

  const personalized = message
    .replace(/{{\s*name\s*}}/gi, previewName)
    .replace(/{{\s*company\s*}}/gi, previewCompany)
    .replace(/{{\s*email\s*}}/gi, previewEmail);

  $("#previewMessage").textContent = personalized;

  $("#previewModal").classList.remove("hidden");
});

/*
|--------------------------------------------------------------------------
| Close preview
|--------------------------------------------------------------------------
*/

$("#closePreview")?.addEventListener("click", () => {
  $("#previewModal").classList.add("hidden");
});

$("#previewModal")?.addEventListener("click", (event) => {
  if (event.target === $("#previewModal")) {
    $("#previewModal").classList.add("hidden");
  }
});

/*
|--------------------------------------------------------------------------
| Variables
|--------------------------------------------------------------------------
*/

$$(".variable").forEach((button) => {
  button.addEventListener("click", () => {
    insertVariable(button.dataset.variable);
  });
});

function insertVariable(variable) {
  const textarea = $("#campaignMessage");

  if (!textarea) return;

  const start = textarea.selectionStart;

  const end = textarea.selectionEnd;

  const value = textarea.value;

  textarea.value = value.slice(0, start) + variable + value.slice(end);

  textarea.focus();

  textarea.selectionStart = start + variable.length;

  textarea.selectionEnd = start + variable.length;

  updateCharacterCount();
}

/*
|--------------------------------------------------------------------------
| Character count
|--------------------------------------------------------------------------
*/

$("#campaignMessage")?.addEventListener("input", updateCharacterCount);

function updateCharacterCount() {
  const textarea = $("#campaignMessage");

  const counter = $("#characterCount");

  if (!textarea || !counter) {
    return;
  }

  const count = textarea.value.length;

  counter.textContent = `${formatNumber(count)} characters`;
}

/*
|--------------------------------------------------------------------------
| SMTP
|--------------------------------------------------------------------------
*/

async function loadSMTPStatus() {
  try {
    const data = await apiRequest("/api/campaign/mailer-status");

    const configured = Boolean(data.configured);

    $("#smtpHost").textContent = data.host || "—";

    $("#smtpPort").textContent = data.port || "—";

    $("#smtpSecure").textContent = data.secure ? "Yes" : "No";

    $("#smtpFrom").textContent = data.from || "—";

    $("#smtpBadge").textContent = configured ? "Configured" : "Not configured";

    $("#smtpMiniText").textContent = configured
      ? "Configured"
      : "Not configured";

    $("#smtpMini")?.classList.toggle("offline", !configured);
  } catch (error) {
    console.error("SMTP status error:", error);

    $("#smtpBadge").textContent = "Unavailable";

    $("#smtpMiniText").textContent = "Unavailable";
  }
}

/*
|--------------------------------------------------------------------------
| Campaign history
|--------------------------------------------------------------------------
*/

async function loadCampaignHistory() {
  const container = $("#historyList");

  if (!container) return;

  container.innerHTML = `
    <div class="empty-state">
      Loading campaign history...
    </div>
  `;

  try {
    const data = await apiRequest("/api/campaign/history");

    const campaigns = data.campaigns || [];

    if (!campaigns.length) {
      container.innerHTML = `
        <div class="empty-state">
          No campaigns yet.
        </div>
      `;

      return;
    }

    container.innerHTML = campaigns
      .map((campaign) => {
        const progress = campaign.progress || {};

        return `
            <div class="history-item">

              <div class="history-main">

                <div class="history-icon">
                  ✉
                </div>

                <div>

                  <strong>
                    ${escapeHTML(campaign.subject)}
                  </strong>

                  <span>
                    Created
                    ${formatDate(campaign.createdAt)}
                  </span>

                </div>

              </div>


              <div class="history-progress">

                <div class="mini-progress">
                  <div
                    class="progress-bar"
                    style="width:${Number(progress.percentage || 0)}%"
                  ></div>
                </div>

                <small>
                  ${Number(progress.percentage || 0)}% complete
                </small>

              </div>


              <div class="history-stats">

                <span>
                  <strong>
                    ${formatNumber(progress.sent)}
                  </strong>
                  sent
                </span>

                <span>
                  <strong>
                    ${formatNumber(progress.failed)}
                  </strong>
                  failed
                </span>

              </div>


              <span
                class="status-badge status-${escapeHTML(campaign.status)}"
              >
                ${escapeHTML(capitalize(campaign.status))}
              </span>

            </div>
          `;
      })
      .join("");
  } catch (error) {
    container.innerHTML = `
      <div class="empty-state error-state">
        ${escapeHTML(error.message)}
      </div>
    `;
  }
}

/*
|--------------------------------------------------------------------------
| Pending count
|--------------------------------------------------------------------------
*/

async function updatePendingCount() {
  try {
    const data = await apiRequest("/api/leads/stats");

    const stats = data.stats || data;

    $("#campaignPendingCount").textContent = formatNumber(stats.pending);
  } catch (error) {
    console.error("Pending count error:", error);
  }
}

/*
|--------------------------------------------------------------------------
| Refresh everything
|--------------------------------------------------------------------------
*/

async function refreshAll() {
  await Promise.all([loadStats(), loadSMTPStatus(), loadCampaignStatus()]);

  if (state.currentSection === "leads") {
    await loadLeads();
  }

  if (state.currentSection === "history") {
    await loadCampaignHistory();
  }

  if (state.currentSection === "campaign") {
    await updatePendingCount();
  }
}

/*
|--------------------------------------------------------------------------
| Refresh button
|--------------------------------------------------------------------------
*/

$("#refreshButton")?.addEventListener("click", async () => {
  const button = $("#refreshButton");

  button.classList.add("rotating");

  try {
    await refreshAll();

    showToast("Dashboard refreshed.");
  } finally {
    setTimeout(() => {
      button.classList.remove("rotating");
    }, 500);
  }
});

/*
|--------------------------------------------------------------------------
| Automatic refresh
|--------------------------------------------------------------------------
*/

function startAutoRefresh() {
  clearInterval(state.refreshTimer);

  state.refreshTimer = setInterval(async () => {
    await loadStats();
    await loadCampaignStatus();

    /*
        |--------------------------------------------------------------------------
        | Only reload the visible dynamic section
        |--------------------------------------------------------------------------
        */

    if (state.currentSection === "leads") {
      await loadLeads();
    }

    if (state.currentSection === "history") {
      await loadCampaignHistory();
    }
  }, 10000);
}

/*
|--------------------------------------------------------------------------
| Health check
|--------------------------------------------------------------------------
*/

async function checkHealth() {
  try {
    await apiRequest("/api/health");

    document.body.classList.add("api-online");
  } catch (error) {
    document.body.classList.add("api-offline");

    console.error("API health check failed:", error);
  }
}

/*
|--------------------------------------------------------------------------
| Keyboard shortcuts
|--------------------------------------------------------------------------
*/

document.addEventListener("keydown", (event) => {
  /*
    |--------------------------------------------------------------------------
    | Escape closes modal
    |--------------------------------------------------------------------------
    */

  if (event.key === "Escape") {
    $("#previewModal")?.classList.add("hidden");
  }

  /*
    |--------------------------------------------------------------------------
    | Ctrl/Cmd + K focuses search
    |--------------------------------------------------------------------------
    */

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();

    switchSection("leads");

    $("#leadSearch")?.focus();
  }
});

/*
|--------------------------------------------------------------------------
| Initial boot
|--------------------------------------------------------------------------
*/

async function boot() {
  updateCharacterCount();

  await Promise.all([
    checkHealth(),
    loadStats(),
    loadSMTPStatus(),
    loadCampaignStatus(),
  ]);

  startAutoRefresh();
}

boot();
