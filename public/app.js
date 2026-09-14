"use strict";

/*
=========================================================
CWF LEAD OUTREACH — V1.5
Production Dashboard Frontend
=========================================================
*/

document.addEventListener("DOMContentLoaded", () => {
  init();
});

/* =========================================================
   STATE
   ========================================================= */

const state = {
  currentSection: "dashboard",

  leads: [],
  selectedLeads: new Set(),

  page: 1,
  limit: 10,

  search: "",
  status: "",

  totalPages: 1,
  totalLeads: 0,

  campaign: null,

  refreshTimer: null,

  loading: false,
};

/* =========================================================
   HELPERS
   ========================================================= */

const $ = (selector, parent = document) => parent.querySelector(selector);

const $$ = (selector, parent = document) =>
  Array.from(parent.querySelectorAll(selector));

function escapeHTML(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatDate(date) {
  if (!date) return "—";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return "—";
  }

  return parsed.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(date) {
  if (!date) return "—";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return "—";
  }

  return parsed.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function setText(selector, value) {
  const element = $(selector);

  if (element) {
    element.textContent = value ?? "";
  }
}

function setWidth(selector, percentage) {
  const element = $(selector);

  if (element) {
    element.style.width = `${Math.max(
      0,
      Math.min(100, Number(percentage) || 0),
    )}%`;
  }
}

async function api(url, options = {}) {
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
    data = null;
  }

  if (!response.ok) {
    throw new Error(
      data?.message ||
        data?.error ||
        `Request failed with status ${response.status}`,
    );
  }

  return data;
}

/* =========================================================
   TOAST
   ========================================================= */

function showToast(message, type = "success", title = null) {
  const container = $("#toastContainer");

  if (!container) return;

  const toast = document.createElement("div");

  toast.className = `toast ${type}`;

  const icons = {
    success: "✓",
    error: "!",
    warning: "!",
    info: "i",
  };

  toast.innerHTML = `
    <div class="toast-icon">
      ${icons[type] || "i"}
    </div>

    <div>
      <div class="toast-title">
        ${escapeHTML(
          title ||
            (type === "error"
              ? "Error"
              : type === "warning"
                ? "Warning"
                : "Success"),
        )}
      </div>

      <div class="toast-message">
        ${escapeHTML(message)}
      </div>
    </div>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(15px)";

    setTimeout(() => {
      toast.remove();
    }, 220);
  }, 4000);
}

/* =========================================================
   NAVIGATION
   ========================================================= */

const sectionTitles = {
  dashboard: ["Dashboard", "Manage your leads and outreach campaigns."],

  leads: ["Leads", "Search and manage your outreach contacts."],

  campaigns: ["Campaigns", "Create and manage personalized outreach."],

  history: ["History", "Review previous campaigns."],

  import: ["Import Leads", "Upload contacts into your lead database."],

  "test-email": ["Test Email", "Verify your email delivery configuration."],

  settings: ["System", "Monitor your application status."],
};

function switchSection(section) {
  if (!section) return;

  const sectionIds = {
    dashboard: "dashboardSection",
    leads: "leadsSection",
    campaigns: "campaignsSection",
    import: "importSection",
    "test-email": "test-emailSection",
    settings: "settingsSection",
  };

  const target = document.getElementById(sectionIds[section]);

  if (!target) {
    console.warn(`CWF: Section not found: ${section}`);

    return;
  }

  state.currentSection = section;

  /*
  ---------------------------------------------------------
  Hide every section
  ---------------------------------------------------------
  */

  $$(".page-section").forEach((page) => {
    page.classList.remove("active");
    page.classList.add("hidden");
  });

  /*
  ---------------------------------------------------------
  Show selected section
  ---------------------------------------------------------
  */

  target.classList.add("active");
  target.classList.remove("hidden");

  /*
  ---------------------------------------------------------
  Update navigation
  ---------------------------------------------------------
  */

  $$(".nav-item").forEach((item) => {
    item.classList.toggle("active", item.dataset.section === section);
  });

  /*
  ---------------------------------------------------------
  Update page title
  ---------------------------------------------------------
  */

  const title = sectionTitles[section] || sectionTitles.overview;

  setText("#pageTitle", title[0]);
  setText("#pageSubtitle", title[1]);

  /*
  ---------------------------------------------------------
  Load section data
  ---------------------------------------------------------
  */

  if (section === "dashboard") {
    loadStats();
    loadRecentLeads();
    loadCampaignStatus();
  }

  if (section === "leads") {
    loadLeads();
  }

  if (section === "campaigns") {
    loadCampaignStatus();
    updatePendingCount();
  }

  if (section === "history") {
    loadCampaignHistory();
  }

  if (section === "test-email") {
    loadSMTPStatus();
  }

  if (section === "settings") {
    checkHealth();
    loadSMTPStatus();
  }

  /*
  ---------------------------------------------------------
  Close mobile sidebar
  ---------------------------------------------------------
  */

  $("#sidebar")?.classList.remove("open");
  $("#mobileOverlay")?.classList.remove("active");

  /*
  ---------------------------------------------------------
  Scroll to top
  ---------------------------------------------------------
  */

  window.scrollTo({
    top: 0,
    behavior: "smooth",
  });
}

window.switchSection = switchSection;

/* =========================================================
   NAVIGATION EVENTS
   ========================================================= */

function setupNavigation() {
  /*
  Use event delegation so sidebar buttons,
  hero buttons and quick actions all work.
  */

  document.addEventListener("click", (event) => {
    const sectionButton = event.target.closest("[data-section]");

    if (sectionButton) {
      event.preventDefault();

      const section = sectionButton.dataset.section;

      if (section) {
        switchSection(section);
      }

      return;
    }

    /*
    -------------------------------------------------------
    Modal close
    -------------------------------------------------------
    */

    const closeButton = event.target.closest("[data-close-modal]");

    if (closeButton) {
      closeModal(closeButton.dataset.closeModal);
    }
  });
}

function setupPublicPageActions() {
  const sectionActions = {
    heroCampaignBtn: "campaigns",
    emptyCampaignBtn: "campaigns",
    campaignsNewBtn: "campaigns",
    quickCampaignBtn: "campaigns",
    heroImportBtn: "import",
    quickImport: "import",
    leadsImportBtn: "import",
    quickTestEmail: "test-email",
    quickViewLeads: "leads",
    viewAllLeadsBtn: "leads",
    quickHistory: "campaigns",
  };

  Object.entries(sectionActions).forEach(([id, section]) => {
    document.getElementById(id)?.addEventListener("click", () => {
      switchSection(section);
    });
  });

  $("#refreshBtn")?.addEventListener("click", refreshAll);
}

/* =========================================================
   MOBILE MENU
   ========================================================= */

function setupMobileMenu() {
  const menu = $("#mobileMenu");
  const sidebar = $("#sidebar");
  const overlay = $("#mobileOverlay");

  if (menu) {
    menu.addEventListener("click", () => {
      sidebar?.classList.add("open");
      overlay?.classList.add("active");
    });
  }

  if (overlay) {
    overlay.addEventListener("click", () => {
      sidebar?.classList.remove("open");
      overlay.classList.remove("active");
    });
  }
}

/* =========================================================
   STATS
   ========================================================= */

async function loadStats() {
  try {
    const data = await api("/api/leads/stats");

    const stats = data?.stats || data || {};

    setText("#statTotal", stats.total ?? stats.count ?? 0);

    setText("#statPending", stats.pending ?? 0);

    setText("#statSent", stats.sent ?? 0);

    setText("#statFailed", stats.failed ?? 0);
  } catch (error) {
    console.error("Stats error:", error);
  }
}

/* =========================================================
   RECENT LEADS
   ========================================================= */

async function loadRecentLeads() {
  const body = $("#recentLeadsBody");

  if (!body) return;

  try {
    const data = await api("/api/leads?page=1&limit=5");

    const leads = data?.leads || data?.data || [];

    if (!leads.length) {
      body.innerHTML = `
        <tr>
          <td colspan="4">
            <div class="empty-state">
              <div class="empty-icon">♙</div>

              <div class="empty-title">
                No leads yet
              </div>

              <div class="empty-text">
                Import your first CSV to start building
                your outreach database.
              </div>
            </div>
          </td>
        </tr>
      `;

      return;
    }

    body.innerHTML = leads
      .map(
        (lead) => `
        <tr>

          <td>
            <div class="lead-name">
              ${escapeHTML(lead.name || "Unnamed Lead")}
            </div>

            <div class="lead-email">
              ${escapeHTML(lead.email || "")}
            </div>
          </td>

          <td>
            ${escapeHTML(lead.company || "—")}
          </td>

          <td>
            <span class="badge badge-${escapeHTML(lead.status || "pending")}">
              ${escapeHTML(lead.status || "pending")}
            </span>
          </td>

          <td>
            ${formatDate(lead.createdAt)}
          </td>

        </tr>
      `,
      )
      .join("");
  } catch (error) {
    console.error("Recent leads error:", error);

    body.innerHTML = `
      <tr>
        <td colspan="4">
          <div class="empty-state">
            <div class="empty-title">
              Unable to load leads
            </div>

            <div class="empty-text">
              ${escapeHTML(error.message)}
            </div>
          </div>
        </td>
      </tr>
    `;
  }
}

/* =========================================================
   LEADS
   ========================================================= */

async function loadLeads() {
  const body = $("#leadsBody");

  if (!body) return;

  body.innerHTML = `
    <tr>
      <td colspan="6">
        <div class="empty-state">
          <div class="spinner"></div>
        </div>
      </td>
    </tr>
  `;

  try {
    const params = new URLSearchParams();

    params.set("page", state.page);

    params.set("limit", state.limit);

    if (state.search) {
      params.set("search", state.search);
    }

    if (state.status) {
      params.set("status", state.status);
    }

    const data = await api(`/api/leads?${params.toString()}`);

    state.leads = data?.leads || data?.data || [];

    const pagination = data?.pagination || {};

    state.totalLeads = pagination.total ?? data?.total ?? state.leads.length;

    state.totalPages =
      pagination.totalPages ??
      Math.max(1, Math.ceil(state.totalLeads / state.limit));

    renderLeads();

    renderPagination();
  } catch (error) {
    console.error("Load leads error:", error);

    body.innerHTML = `
      <tr>
        <td colspan="6">
          <div class="empty-state">

            <div class="empty-title">
              Failed to load leads
            </div>

            <div class="empty-text">
              ${escapeHTML(error.message)}
            </div>

          </div>
        </td>
      </tr>
    `;
  }
}

function renderLeads() {
  const body = $("#leadsBody");

  if (!body) return;

  if (!state.leads.length) {
    body.innerHTML = `
      <tr>
        <td colspan="6">

          <div class="empty-state">

            <div class="empty-icon">
              ♙
            </div>

            <div class="empty-title">
              No leads found
            </div>

            <div class="empty-text">
              Try changing your search or filter.
            </div>

          </div>

        </td>
      </tr>
    `;

    return;
  }

  body.innerHTML = state.leads
    .map((lead) => {
      const selected = state.selectedLeads.has(lead._id);

      const status = lead.status || "pending";

      return `
        <tr>

          <td>
            <input
              type="checkbox"
              class="lead-checkbox"
              data-id="${escapeHTML(lead._id)}"
              ${selected ? "checked" : ""}
            />
          </td>

          <td>

            <div class="lead-name">
              ${escapeHTML(lead.name || "Unnamed Lead")}
            </div>

            <div class="lead-email">
              ${escapeHTML(lead.email || "")}
            </div>

          </td>

          <td>
            ${escapeHTML(lead.company || "—")}
          </td>

          <td>

            <span class="badge badge-${escapeHTML(status)}">
              ${escapeHTML(status)}
            </span>

          </td>

          <td>
            ${formatDate(lead.createdAt)}
          </td>

          <td>

            <div class="actions">

              ${
                status === "failed"
                  ? `
                    <button
                      type="button"
                      class="action-btn"
                      data-action="retry"
                      data-id="${escapeHTML(lead._id)}"
                      title="Retry"
                    >
                      ↻
                    </button>
                  `
                  : ""
              }

              ${
                status !== "unsubscribed"
                  ? `
                    <button
                      type="button"
                      class="action-btn"
                      data-action="unsubscribe"
                      data-id="${escapeHTML(lead._id)}"
                      title="Unsubscribe"
                    >
                      ×
                    </button>
                  `
                  : ""
              }

              <button
                type="button"
                class="action-btn danger"
                data-action="delete"
                data-id="${escapeHTML(lead._id)}"
                title="Delete"
              >
                🗑
              </button>

            </div>

          </td>

        </tr>
      `;
    })
    .join("");
}

/* =========================================================
   LEAD ACTIONS
   ========================================================= */

async function deleteLead(id) {
  if (!id) return;

  const confirmed = window.confirm("Delete this lead permanently?");

  if (!confirmed) return;

  try {
    await api(`/api/leads/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });

    state.selectedLeads.delete(id);

    showToast("Lead deleted successfully.");

    await refreshLeadData();
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function unsubscribeLead(id) {
  if (!id) return;

  try {
    await api(`/api/leads/${encodeURIComponent(id)}/unsubscribe`, {
      method: "POST",
    });

    showToast("Lead unsubscribed.");

    await refreshLeadData();
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function retryLead(id) {
  if (!id) return;

  try {
    await api(`/api/leads/${encodeURIComponent(id)}/retry`, {
      method: "POST",
    });

    showToast("Lead moved back to pending.");

    await refreshLeadData();
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function bulkAction(endpoint, message) {
  const ids = Array.from(state.selectedLeads);

  if (!ids.length) {
    showToast("Select at least one lead first.", "warning");

    return;
  }

  const buttons = [
    $("#bulkRetryBtn"),
    $("#bulkUnsubscribeBtn"),
    $("#bulkDeleteBtn"),
  ].filter(Boolean);

  buttons.forEach((button) => {
    button.disabled = true;
  });

  try {
    await api(endpoint, {
      method: "POST",

      body: JSON.stringify({
        ids,
      }),
    });

    state.selectedLeads.clear();

    showToast(message);

    await refreshLeadData();
  } catch (error) {
    showToast(error.message, "error");
  } finally {
    buttons.forEach((button) => {
      button.disabled = false;
    });
  }
}

async function refreshLeadData() {
  await Promise.all([
    loadLeads(),
    loadStats(),
    loadRecentLeads(),
    updatePendingCount(),
  ]);
}

/* =========================================================
   LEAD EVENT HANDLERS
   ========================================================= */

function setupLeadEvents() {
  $("#leadSearch")?.addEventListener(
    "input",
    debounce((event) => {
      state.search = event.target.value.trim();

      state.page = 1;

      loadLeads();
    }, 350),
  );

  $("#leadStatusFilter")?.addEventListener("change", (event) => {
    state.status = event.target.value;

    state.page = 1;

    loadLeads();
  });

  $("#selectAllLeads")?.addEventListener("change", (event) => {
    const checked = event.target.checked;

    state.leads.forEach((lead) => {
      if (!lead._id) return;

      if (checked) {
        state.selectedLeads.add(lead._id);
      } else {
        state.selectedLeads.delete(lead._id);
      }
    });

    renderLeads();
  });

  $("#leadsBody")?.addEventListener("change", (event) => {
    const checkbox = event.target.closest(".lead-checkbox");

    if (!checkbox) return;

    const id = checkbox.dataset.id;

    if (!id) return;

    if (checkbox.checked) {
      state.selectedLeads.add(id);
    } else {
      state.selectedLeads.delete(id);
    }
  });

  $("#leadsBody")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");

    if (!button) return;

    const id = button.dataset.id;

    const action = button.dataset.action;

    if (action === "delete") {
      deleteLead(id);
    }

    if (action === "unsubscribe") {
      unsubscribeLead(id);
    }

    if (action === "retry") {
      retryLead(id);
    }
  });

  $("#bulkDeleteBtn")?.addEventListener("click", () => {
    const ids = Array.from(state.selectedLeads);

    if (!ids.length) {
      showToast("Select at least one lead first.", "warning");

      return;
    }

    const confirmed = window.confirm(`Delete ${ids.length} selected lead(s)?`);

    if (!confirmed) return;

    bulkAction("/api/leads/bulk-delete", "Selected leads deleted.");
  });

  $("#bulkUnsubscribeBtn")?.addEventListener("click", () => {
    bulkAction("/api/leads/bulk-unsubscribe", "Selected leads unsubscribed.");
  });

  $("#bulkRetryBtn")?.addEventListener("click", () => {
    bulkAction(
      "/api/leads/bulk-retry",
      "Selected leads moved back to pending.",
    );
  });

  $("#prevPage")?.addEventListener("click", () => {
    if (state.page <= 1) return;

    state.page -= 1;

    loadLeads();
  });

  $("#nextPage")?.addEventListener("click", () => {
    if (state.page >= state.totalPages) {
      return;
    }

    state.page += 1;

    loadLeads();
  });
}

/* =========================================================
   PAGINATION
   ========================================================= */

function renderPagination() {
  setText(
    "#paginationInfo",
    `${state.totalLeads} lead${state.totalLeads === 1 ? "" : "s"} · Page ${
      state.page
    } of ${state.totalPages}`,
  );

  const prev = $("#prevPage");
  const next = $("#nextPage");

  if (prev) {
    prev.disabled = state.page <= 1;
  }

  if (next) {
    next.disabled = state.page >= state.totalPages;
  }
}

/* =========================================================
   IMPORT
   ========================================================= */

function setupImport() {
  const input = $("#csvFile");

  const form = $("#importForm");

  const filename = $("#selectedFileName");

  input?.addEventListener("change", () => {
    const file = input.files?.[0];

    if (!file) {
      if (filename) {
        filename.textContent = "";
      }

      return;
    }

    if (filename) {
      filename.textContent = `${file.name} · ${formatFileSize(file.size)}`;
    }
  });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const file = input?.files?.[0];

    if (!file) {
      showToast("Please select a CSV file.", "warning");

      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      showToast("The CSV file must be smaller than 2MB.", "error");

      return;
    }

    const formData = new FormData();

    formData.append("file", file);

    const button = $("#importBtn");

    if (button) {
      button.disabled = true;
      button.innerHTML = `<span class="spinner"></span> Importing...`;
    }

    try {
      const data = await api("/api/leads/import", {
        method: "POST",
        body: formData,
      });

      showToast(data?.message || "Leads imported successfully.");

      form.reset();

      if (filename) {
        filename.textContent = "";
      }

      await refreshAll();

      switchSection("leads");
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "Import Leads";
      }
    }
  });
}

/* =========================================================
   CAMPAIGN
   ========================================================= */

async function loadCampaignStatus() {
  try {
    const data = await api("/api/campaign/status");

    state.campaign = data?.campaign || data || null;

    renderCampaignStatus();
  } catch (error) {
    console.error("Campaign status error:", error);
  }
}

function renderCampaignStatus() {
  const campaign = state.campaign;

  if (!campaign) {
    setText("#campaignStatusText", "Idle");

    setText("#campaignProgressText", "0%");

    setWidth("#campaignProgressBar", 0);

    setText("#campaignTotal", "0");

    setText("#campaignSent", "0");

    setText("#campaignFailed", "0");

    setText("#overviewCampaignText", "No active campaign");

    setText("#overviewCampaignProgress", "0%");

    setWidth("#overviewProgressBar", 0);

    updateCampaignButtons("idle");

    return;
  }

  const total = Number(campaign.totalCount || 0);

  const sent = Number(campaign.sentCount || 0);

  const failed = Number(campaign.failedCount || 0);

  const progress = total > 0 ? Math.round(((sent + failed) / total) * 100) : 0;

  const status = campaign.status || "idle";

  setText("#campaignStatusText", status);

  setText("#campaignProgressText", `${progress}%`);

  setWidth("#campaignProgressBar", progress);

  setText("#campaignTotal", total);

  setText("#campaignSent", sent);

  setText("#campaignFailed", failed);

  setText(
    "#overviewCampaignText",
    status === "idle" ? "No active campaign" : status,
  );

  setText("#overviewCampaignProgress", `${progress}%`);

  setWidth("#overviewProgressBar", progress);

  updateCampaignStatusDot("#campaignStatusDot", status);

  updateCampaignStatusDot("#overviewCampaignDot", status);

  updateCampaignButtons(status);
}

function updateCampaignStatusDot(selector, status) {
  const dot = $(selector);

  if (!dot) return;

  dot.className = "status-dot";

  if (["running", "paused", "failed", "completed"].includes(status)) {
    dot.classList.add(status);
  }
}

function updateCampaignButtons(status) {
  const start = $("#startCampaignBtn");

  const pause = $("#pauseCampaignBtn");

  const stop = $("#stopCampaignBtn");

  if (start) {
    start.disabled = status === "running";
  }

  if (pause) {
    pause.disabled = status !== "running";
  }

  if (stop) {
    stop.disabled = !["running", "paused"].includes(status);
  }
}

async function updatePendingCount() {
  try {
    const data = await api("/api/leads/stats");

    const stats = data?.stats || data || {};

    setText("#pendingCount", stats.pending ?? 0);
  } catch (error) {
    console.error("Pending count error:", error);
  }
}

/* =========================================================
   START CAMPAIGN
   ========================================================= */

async function startCampaign() {
  const subject = $("#campaignSubject")?.value.trim();

  const message = $("#campaignMessage")?.value.trim();

  if (!subject) {
    showToast("Campaign subject is required.", "warning");

    return;
  }

  if (!message) {
    showToast("Campaign message is required.", "warning");

    return;
  }

  const button = $("#startCampaignBtn");

  if (button) {
    button.disabled = true;
    button.innerHTML = `<span class="spinner"></span> Starting...`;
  }

  try {
    const data = await api("/api/campaign/start", {
      method: "POST",

      body: JSON.stringify({
        subject,
        message,
      }),
    });

    state.campaign = data?.campaign || data || null;

    showToast(data?.message || "Campaign started.");

    renderCampaignStatus();

    await updatePendingCount();
  } catch (error) {
    showToast(error.message, "error");
  } finally {
    if (button) {
      button.disabled = state.campaign?.status === "running";
      button.textContent = "Start Campaign";
    }
  }
}

/* =========================================================
   PAUSE CAMPAIGN
   ========================================================= */

async function pauseCampaign() {
  try {
    const data = await api("/api/campaign/pause", {
      method: "POST",
    });

    state.campaign = data?.campaign || data || state.campaign;

    showToast(data?.message || "Campaign paused.", "warning");

    renderCampaignStatus();
  } catch (error) {
    showToast(error.message, "error");
  }
}

/* =========================================================
   STOP CAMPAIGN
   ========================================================= */

async function stopCampaign() {
  const confirmed = window.confirm("Stop the current campaign?");

  if (!confirmed) return;

  try {
    const data = await api("/api/campaign/stop", {
      method: "POST",
    });

    state.campaign = data?.campaign || data || state.campaign;

    showToast(data?.message || "Campaign stopped.", "warning");

    renderCampaignStatus();
  } catch (error) {
    showToast(error.message, "error");
  }
}

/* =========================================================
   CAMPAIGN FORM
   ========================================================= */

function setupCampaign() {
  $("#campaignForm")?.addEventListener("submit", (event) => {
    event.preventDefault();

    startCampaign();
  });

  $("#pauseCampaignBtn")?.addEventListener("click", pauseCampaign);

  $("#stopCampaignBtn")?.addEventListener("click", stopCampaign);

  /*
  Variable insertion
  */

  $$("[data-variable]").forEach((button) => {
    button.addEventListener("click", () => {
      insertVariable(button.dataset.variable);
    });
  });

  /*
  Character count
  */

  $("#campaignMessage")?.addEventListener("input", updateMessageCount);

  /*
  Preview
  */

  $("#previewCampaignBtn")?.addEventListener("click", previewCampaign);
}

function insertVariable(variable) {
  const textarea = $("#campaignMessage");

  if (!textarea || !variable) {
    return;
  }

  const start = textarea.selectionStart;

  const end = textarea.selectionEnd;

  const value = textarea.value;

  textarea.value = value.slice(0, start) + variable + value.slice(end);

  textarea.focus();

  const cursor = start + variable.length;

  textarea.setSelectionRange(cursor, cursor);

  updateMessageCount();
}

function updateMessageCount() {
  const message = $("#campaignMessage")?.value || "";

  setText("#messageCount", `${message.length} characters`);
}

/* =========================================================
   PREVIEW
   ========================================================= */

function previewCampaign() {
  const subject = $("#campaignSubject")?.value || "";

  const message = $("#campaignMessage")?.value || "";

  setText("#previewSubject", subject || "No subject");

  setText("#previewMessage", message || "No message");

  openModal("previewModal");
}

/* =========================================================
   MODALS
   ========================================================= */

function openModal(id) {
  const modal = document.getElementById(id);

  if (!modal) return;

  modal.classList.add("active");

  document.body.style.overflow = "hidden";
}

function closeModal(id) {
  const modal = document.getElementById(id);

  if (!modal) return;

  modal.classList.remove("active");

  document.body.style.overflow = "";
}

function setupModals() {
  $$(".modal-backdrop").forEach((modal) => {
    modal.addEventListener("click", (event) => {
      if (event.target === modal) {
        closeModal(modal.id);
      }
    });
  });
}

/* =========================================================
   TEST EMAIL
   ========================================================= */

function setupTestEmail() {
  $("#testEmailForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const recipient = $("#testEmailRecipient")?.value.trim();

    const subject = $("#testEmailSubject")?.value.trim();

    const message = $("#testEmailMessage")?.value.trim();

    if (!recipient || !subject || !message) {
      showToast("Recipient, subject and message are required.", "warning");

      return;
    }

    const button = $("#testEmailBtn");

    if (button) {
      button.disabled = true;
      button.innerHTML = `<span class="spinner"></span> Sending...`;
    }

    try {
      const data = await api("/api/campaign/test-email", {
        method: "POST",

        body: JSON.stringify({
          to: recipient,
          subject,
          text: message,
          message,
        }),
      });

      showToast(data?.message || "Test email sent successfully.");
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "Send Test Email";
      }
    }
  });
}

/* =========================================================
   SMTP
   ========================================================= */

async function loadSMTPStatus() {
  try {
    const data = await api("/api/campaign/mailer-status");

    const configured = Boolean(data?.configured);

    setText("#smtpStatusText", configured ? "Configured" : "Not configured");

    setText("#smtpHost", data?.host || "—");

    setText("#smtpPort", data?.port || "—");

    setText("#smtpFrom", data?.from || "—");

    const dot = $("#smtpStatusDot");

    if (dot) {
      dot.className = "status-dot";

      dot.classList.add(configured ? "completed" : "failed");
    }

    setText("#systemSMTPStatus", configured ? "Ready" : "Offline");
  } catch (error) {
    console.error("SMTP status error:", error);

    setText("#smtpStatusText", "Unavailable");

    setText("#systemSMTPStatus", "Error");
  }
}

/* =========================================================
   HISTORY
   ========================================================= */

async function loadCampaignHistory() {
  const container = $("#historyList");

  if (!container) return;

  container.innerHTML = `
    <div class="empty-state">
      <div class="spinner"></div>
    </div>
  `;

  try {
    const data = await api("/api/campaign/history");

    const campaigns = data?.campaigns || data?.history || data?.data || [];

    if (!campaigns.length) {
      container.innerHTML = `
        <div class="empty-state">

          <div class="empty-icon">
            ◷
          </div>

          <div class="empty-title">
            No campaign history
          </div>

          <div class="empty-text">
            Completed campaigns will appear here.
          </div>

        </div>
      `;

      return;
    }

    container.innerHTML = campaigns
      .map((campaign) => {
        const total = Number(campaign.totalCount || 0);

        const sent = Number(campaign.sentCount || 0);

        const failed = Number(campaign.failedCount || 0);

        return `
            <div class="history-item">

              <div class="history-main">

                <div class="history-subject">
                  ${escapeHTML(campaign.subject || "Untitled Campaign")}
                </div>

                <div class="history-date">
                  ${formatDateTime(campaign.createdAt || campaign.startedAt)}
                </div>

              </div>

              <div class="history-stats">

                <span class="history-stat">
                  Total:
                  <strong>
                    ${total}
                  </strong>
                </span>

                <span class="history-stat">
                  Sent:
                  <strong>
                    ${sent}
                  </strong>
                </span>

                <span class="history-stat">
                  Failed:
                  <strong>
                    ${failed}
                  </strong>
                </span>

                <span class="badge badge-${escapeHTML(
                  campaign.status || "pending",
                )}">
                  ${escapeHTML(campaign.status || "unknown")}
                </span>

              </div>

            </div>
          `;
      })
      .join("");
  } catch (error) {
    container.innerHTML = `
      <div class="empty-state">

        <div class="empty-title">
          Failed to load history
        </div>

        <div class="empty-text">
          ${escapeHTML(error.message)}
        </div>

      </div>
    `;
  }
}

/* =========================================================
   HEALTH
   ========================================================= */

async function checkHealth() {
  try {
    const data = await api("/api/health");

    const healthy = data?.ok === true;

    setText("#healthStatus", healthy ? "Online" : "Warning");

    setText(
      "#healthMessage",
      healthy
        ? "API is responding normally."
        : "API returned an unexpected response.",
    );
  } catch (error) {
    setText("#healthStatus", "Offline");

    setText("#healthMessage", error.message || "API unavailable.");
  }
}

/* =========================================================
   REFRESH
   ========================================================= */

async function refreshAll() {
  await Promise.allSettled([
    loadStats(),
    loadRecentLeads(),
    loadCampaignStatus(),
    updatePendingCount(),
    loadSMTPStatus(),
    checkHealth(),
  ]);

  if (state.currentSection === "leads") {
    await loadLeads();
  }

  if (state.currentSection === "history") {
    await loadCampaignHistory();
  }
}

function startAutoRefresh() {
  if (state.refreshTimer) {
    clearInterval(state.refreshTimer);
  }

  state.refreshTimer = setInterval(async () => {
    /*
        Don't constantly refresh while
        the user is typing in a form.
        */

    if (
      state.currentSection === "campaign" ||
      state.currentSection === "test-email"
    ) {
      await loadCampaignStatus();
      await updatePendingCount();
      return;
    }

    await refreshAll();
  }, 15000);
}

/* =========================================================
   KEYBOARD SHORTCUTS
   ========================================================= */

function setupKeyboard() {
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      $$(".modal-backdrop.active").forEach((modal) => {
        closeModal(modal.id);
      });
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();

      switchSection("leads");

      setTimeout(() => {
        $("#leadSearch")?.focus();
      }, 100);
    }
  });
}

/* =========================================================
   DEBOUNCE
   ========================================================= */

function debounce(callback, delay = 300) {
  let timeout;

  return (...args) => {
    clearTimeout(timeout);

    timeout = setTimeout(() => callback(...args), delay);
  };
}

/* =========================================================
   FILE SIZE
   ========================================================= */

function formatFileSize(bytes) {
  if (!bytes) {
    return "0 B";
  }

  const units = ["B", "KB", "MB", "GB"];

  const index = Math.floor(Math.log(bytes) / Math.log(1024));

  return `${(bytes / Math.pow(1024, index)).toFixed(
    index === 0 ? 0 : 1,
  )} ${units[index]}`;
}

/* =========================================================
   INITIALIZATION
   ========================================================= */

async function init() {
  console.log("CWF Lead Outreach V1.5 initialized.");

  /*
  ---------------------------------------------------------
  Setup UI
  ---------------------------------------------------------
  */

  setupNavigation();

  setupPublicPageActions();

  setupMobileMenu();

  setupLeadEvents();

  setupImport();

  setupCampaign();

  setupTestEmail();

  setupModals();

  setupKeyboard();

  /*
  ---------------------------------------------------------
  Initial data
  ---------------------------------------------------------
  */

  await Promise.allSettled([
    loadStats(),
    loadRecentLeads(),
    loadCampaignStatus(),
    updatePendingCount(),
    loadSMTPStatus(),
    checkHealth(),
  ]);

  /*
  ---------------------------------------------------------
  Message count
  ---------------------------------------------------------
  */

  updateMessageCount();

  /*
  ---------------------------------------------------------
  Auto refresh
  ---------------------------------------------------------
  */

  startAutoRefresh();

  /*
  ---------------------------------------------------------
  Server error
  ---------------------------------------------------------
  */

  if (window.__SERVER_ERROR__) {
    showToast(window.__SERVER_ERROR__, "error", "Server Error");
  }

  /*
  ---------------------------------------------------------
  Ensure Overview is visible
  ---------------------------------------------------------
  */

  switchSection("dashboard");
}

/* =========================================================
   CLEANUP
   ========================================================= */

window.addEventListener("beforeunload", () => {
  if (state.refreshTimer) {
    clearInterval(state.refreshTimer);
  }
});
