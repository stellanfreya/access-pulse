const reportList = document.querySelector("#report-list");
const dialog = document.querySelector("#report-dialog");
const form = document.querySelector("#report-form");
const errorMessage = document.querySelector("#form-error");
const connectionLabel = document.querySelector("#connection-label");
const toast = document.querySelector("#toast");
const areaSearch = document.querySelector("#area-search");
const areaResult = document.querySelector("#area-result");
let reports = [];
let toastTimeout;

const iconFor = (type) => {
  if (type === "Elevator outage") return { symbol: "↕", kind: "" };
  if (type === "Blocked ramp") return { symbol: "↗", kind: "ramp" };
  if (type === "Broken automatic door") return { symbol: "⇥", kind: "door" };
  return { symbol: "◎", kind: "other" };
};

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function relativeTime(value) {
  const elapsed = Math.max(0, Date.now() - Date.parse(value));
  if (elapsed < 60_000) return "Just now";
  if (elapsed < 3_600_000) return `${Math.floor(elapsed / 60_000)}m ago`;
  return `${Math.floor(elapsed / 3_600_000)}h ${Math.floor((elapsed % 3_600_000) / 60_000)}m ago`;
}

function render() {
  const active = reports.filter((report) => Date.parse(report.expiresAt) > Date.now());
  renderAreaResults(active);
  document.querySelector("#elevator-count").textContent = active.filter((report) => report.type === "Elevator outage").length;
  document.querySelector("#ramp-count").textContent = active.filter((report) => report.type === "Blocked ramp").length;
  document.querySelector("#door-count").textContent = active.filter((report) => report.type === "Broken automatic door").length;
  document.querySelector("#report-count").textContent = active.length;

  if (!active.length) {
    reportList.innerHTML = `<div class="empty-state"><div><div class="empty-symbol">⌁</div><h4>No active access reports yet</h4><p>That doesn’t always mean everything’s accessible. Share what you find.</p></div></div>`;
    return;
  }

  reportList.innerHTML = active.map((report) => {
    const icon = iconFor(report.type);
    return `<article class="report-row">
      <span class="report-symbol ${icon.kind}" aria-hidden="true">${icon.symbol}</span>
      <div><h4 class="report-title">${escapeHtml(report.type)}</h4><p class="report-location">${escapeHtml(report.location)}</p>${report.details ? `<p class="report-details">${escapeHtml(report.details)}</p>` : ""}</div>
      <div class="report-meta"><time class="report-time" datetime="${escapeHtml(report.confirmedAt)}">${relativeTime(report.confirmedAt)}</time><button class="confirm-button" type="button" data-confirm="${escapeHtml(report.id)}">Still an issue?</button></div>
    </article>`;
  }).join("");
}

function renderAreaResults(activeReports) {
  const query = areaSearch.value.trim();
  if (!query) {
    areaResult.textContent = "Enter a place to see matching reports as they come in.";
    return;
  }
  const matches = activeReports.filter((report) => report.location.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  if (!matches.length) {
    areaResult.innerHTML = `No active reports match <strong>${escapeHtml(query)}</strong>. This feed may not include every access issue.`;
    return;
  }
  const summary = matches.map((report) => `${escapeHtml(report.type)} — ${escapeHtml(report.location)}`).join("; ");
  areaResult.innerHTML = `<strong>${matches.length} active ${matches.length === 1 ? "report" : "reports"} matching ${escapeHtml(query)}:</strong><span class="area-match">${summary}</span>`;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("show"), 2800);
}

function receiveReports(incoming) {
  if (!Array.isArray(incoming)) return;
  reports = incoming;
  render();
}

async function loadReports() {
  try {
    const response = await fetch("/api/reports");
    if (!response.ok) throw new Error("Could not load reports.");
    const data = await response.json();
    receiveReports(data.reports);
  } catch {
    showToast("Could not load live reports. Refresh to try again.");
  }
}

function connectLiveUpdates() {
  const events = new EventSource("/api/events");
  events.onopen = () => {
    connectionLabel.textContent = "Live updates";
    connectionLabel.parentElement.setAttribute("aria-label", "Connected to live updates");
  };
  events.onmessage = (event) => {
    const update = JSON.parse(event.data);
    if (update.type === "reports") receiveReports(update.reports);
  };
  events.onerror = () => {
    connectionLabel.textContent = "Reconnecting";
    connectionLabel.parentElement.setAttribute("aria-label", "Reconnecting to live updates");
  };
}

document.querySelectorAll("[data-open-report]").forEach((button) => {
  button.addEventListener("click", () => {
    errorMessage.textContent = "";
    dialog.showModal();
  });
});
document.querySelector("[data-close-report]").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorMessage.textContent = "";
  const submitButton = form.querySelector('[type="submit"]');
  submitButton.disabled = true;
  try {
    const response = await fetch("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(form)))
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not share this report.");
    receiveReports([data.report, ...reports.filter((report) => report.id !== data.report.id)]);
    dialog.close();
    form.reset();
    showToast("Thanks for sharing. Your report is now live.");
  } catch (error) {
    errorMessage.textContent = error.message || "Could not share this report.";
  } finally {
    submitButton.disabled = false;
  }
});

reportList.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-confirm]");
  if (!button) return;
  button.disabled = true;
  try {
    const response = await fetch(`/api/reports/${encodeURIComponent(button.dataset.confirm)}/confirm`, { method: "POST" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not reconfirm this report.");
    receiveReports(reports.map((report) => report.id === data.report.id ? data.report : report));
    showToast("Report reconfirmed. Thanks for keeping it current.");
  } catch (error) {
    showToast(error.message || "Could not reconfirm this report.");
  } finally {
    button.disabled = false;
  }
});

areaSearch.addEventListener("input", render);
document.querySelector("#area-search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  render();
});

loadReports();
connectLiveUpdates();
setInterval(render, 30_000);
