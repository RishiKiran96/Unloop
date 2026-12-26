"use strict";

const STORAGE_KEY = "daddict.local.v1";
const TYPES = {
  craving: { label: "Craving", color: "#b28cff", plural: "Cravings" },
  bong: { label: "Bong shot", color: "#69dc98", plural: "Bong shots" },
  cigarette: { label: "Cigarette", color: "#f0a85e", plural: "Cigarettes" },
  masturbation: { label: "Masturbated", color: "#67b8f7", plural: "Masturbation" }
};
const REPLACEMENTS = {
  relaxation: "Take a hot shower or listen to one full song.",
  sleep: "Dim the lights, put the phone away, and start a 10-minute wind-down.",
  "boredom relief": "Walk for five minutes or play one short, contained game.",
  "switching off": "Step outside, drink cold water, and do nothing for five minutes.",
  "a break": "Make tea and leave the current room for ten minutes."
};

let state = loadState();
let activeCravingId = null;
let lastDeleted = null;
let toastTimer = null;
let deferredInstallPrompt = null;
let hiddenSeries = new Set();
let selectedHeatDate = null;

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.events)) return normalizeBackup(saved);
  } catch (_) {}
  return { events: [], settings: { goal: "observe" } };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function uid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function localDateKey(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function dateFromKey(key) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function addDays(date, amount) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + amount);
  return copy;
}

function formatTime(ts) {
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(ts));
}

function formatShortDate(date) {
  return new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric" }).format(date);
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
}

function eventsForDate(key, type) {
  return state.events.filter(event => localDateKey(event.ts) === key && (!type || event.type === type));
}

function logEvent(type) {
  const event = { id: uid(), type, ts: new Date().toISOString() };
  state.events.push(event);
  saveState();
  renderAll();
  showToast(`${TYPES[type].label} recorded`, event, "add");
  navigator.vibrate?.(type === "craving" ? 35 : [25, 35, 25]);

  if (type === "craving") {
    activeCravingId = event.id;
    openCravingSheet();
    document.querySelector("#pauseCard").hidden = false;
  }
}

function updateActiveCraving(patch) {
  const event = state.events.find(item => item.id === activeCravingId);
  if (!event) return;
  Object.assign(event, patch);
  saveState();
  renderAll();
}

function deleteEvent(id, offerUndo = false) {
  const index = state.events.findIndex(event => event.id === id);
  if (index < 0) return;
  const [event] = state.events.splice(index, 1);
  saveState();
  renderAll();
  renderEditList();
  if (offerUndo) showToast(`${TYPES[event.type].label} removed`, { event, index }, "delete");
}

function showToast(message, payload, mode) {
  clearTimeout(toastTimer);
  lastDeleted = { payload, mode };
  document.querySelector("#toastMessage").textContent = message;
  document.querySelector("#toast").hidden = false;
  toastTimer = setTimeout(hideToast, 8000);
}

function hideToast() {
  document.querySelector("#toast").hidden = true;
  lastDeleted = null;
}

function undoLast() {
  if (!lastDeleted) return;
  if (lastDeleted.mode === "add") {
    const id = lastDeleted.payload.id;
    state.events = state.events.filter(event => event.id !== id);
  } else {
    const { event, index } = lastDeleted.payload;
    state.events.splice(Math.min(index, state.events.length), 0, event);
  }
  saveState();
  renderAll();
  renderEditList();
  hideToast();
}

function eventMeta(event) {
  const parts = [];
  if (event.intensity) parts.push(event.intensity);
  if (event.emotion) parts.push(event.emotion);
  if (event.situation) parts.push(event.situation);
  if (event.reward) parts.push(`seeking ${event.reward}`);
  if (event.replacementTried) parts.push("replacement tried");
  return parts.join(" · ");
}

function eventRow(event, editable = false) {
  const meta = eventMeta(event);
  return `<div class="event-row" style="--event-color:${TYPES[event.type].color}">
    <span class="event-dot"></span>
    <div><div class="event-name">${TYPES[event.type].label}</div>${meta ? `<div class="event-meta">${escapeHtml(meta)}</div>` : ""}</div>
    <time class="event-time">${formatTime(event.ts)}</time>
    ${editable ? `<button class="delete-event" data-delete="${escapeHtml(event.id)}" aria-label="Delete ${TYPES[event.type].label}">×</button>` : ""}
  </div>`;
}

function renderToday() {
  const today = localDateKey();
  const todayEvents = eventsForDate(today).sort((a, b) => new Date(b.ts) - new Date(a.ts));
  document.querySelector("#todayLabel").textContent = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date());
  document.querySelector("#todayTotal").textContent = todayEvents.length;
  Object.keys(TYPES).forEach(type => {
    document.querySelector(`#count-${type}`).textContent = todayEvents.filter(event => event.type === type).length;
  });
  const recent = document.querySelector("#recentList");
  recent.innerHTML = todayEvents.length ? todayEvents.slice(0, 6).map(event => eventRow(event)).join("") : `<p class="empty">Nothing logged yet. One tap is enough.</p>`;
}

function renderEditList() {
  const todayEvents = eventsForDate(localDateKey()).sort((a, b) => new Date(b.ts) - new Date(a.ts));
  document.querySelector("#editList").innerHTML = todayEvents.length ? todayEvents.map(event => eventRow(event, true)).join("") : `<p class="empty">No entries today.</p>`;
}

function datesInRange(days) {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  return Array.from({ length: days }, (_, index) => addDays(today, index - days + 1));
}

function countInDates(dates, type) {
  const keys = new Set(dates.map(localDateKey));
  return state.events.filter(event => keys.has(localDateKey(event.ts)) && (!type || event.type === type)).length;
}

function matchCravings(events) {
  const sorted = [...events].sort((a, b) => new Date(a.ts) - new Date(b.ts));
  const open = [];
  const matches = [];
  sorted.forEach(event => {
    if (event.type === "craving") open.push(event);
    if (event.type === "bong") {
      const bongTime = new Date(event.ts).getTime();
      for (let i = open.length - 1; i >= 0; i -= 1) {
        const delay = bongTime - new Date(open[i].ts).getTime();
        if (delay >= 0 && delay <= 4 * 60 * 60 * 1000 && !matches.some(match => match.craving.id === open[i].id)) {
          matches.push({ craving: open[i], bong: event, delay });
          break;
        }
      }
    }
  });
  return matches;
}

function renderStats() {
  const days = Number(document.querySelector("#statsRange").value);
  const dates = datesInRange(days);
  const keys = new Set(dates.map(localDateKey));
  const periodEvents = state.events.filter(event => keys.has(localDateKey(event.ts)));
  const cravings = periodEvents.filter(event => event.type === "craving");
  const bongs = periodEvents.filter(event => event.type === "bong");
  const matches = matchCravings(periodEvents);
  const convertedIds = new Set(matches.map(match => match.craving.id));
  const fourHours = 4 * 60 * 60 * 1000;
  const passed = cravings.filter(event => !convertedIds.has(event.id) && Date.now() - new Date(event.ts).getTime() >= fourHours).length;
  const avgDelay = matches.length ? matches.reduce((sum, item) => sum + item.delay, 0) / matches.length / 60000 : 0;

  document.querySelector("#summaryCards").innerHTML = [
    [cravings.length, "cravings"],
    [bongs.length, "bong shots"],
    [cravings.length ? `${Math.round((matches.length / cravings.length) * 100)}%` : "—", "craving → bong"],
    [passed, "recorded cravings without linked use"]
  ].map(([value, label]) => `<div class="summary-card"><strong>${value}</strong><span>${label} · ${days} days</span></div>`).join("");

  renderLegend();
  renderDailyChart(dates);

  const goalText = state.settings.goal === "stop" ? "Each craving that passes is progress toward stopping." : state.settings.goal === "reduce" ? "Longer delays and fewer conversions may help you reflect on recorded patterns." : "Keep observing without judging individual entries.";
  const strongest = mostCommon(cravings.map(event => event.situation || event.emotion).filter(Boolean));
  document.querySelector("#controlInsights").innerHTML = [
    [`${passed} cravings passed`, `${cravings.length ? Math.round((passed / cravings.length) * 100) : 0}% were not followed by a bong shot within four hours; recent cravings are not counted as passed. This is a logging heuristic, not a clinical measure.`],
    [matches.length ? `${Math.round(avgDelay)} minute average delay` : "No craving-to-bong pairs yet", matches.length ? "Measured from a craving to the next linked bong shot." : "The app links a bong shot to a preceding craving within four hours."],
    [strongest ? `Most common cue: ${strongest.value}` : "Cue pattern needs more detail", strongest ? `Recorded ${strongest.count} times in this period.` : "Add an optional cue to a few cravings to reveal a pattern."],
    ["Your current goal", goalText]
  ].map(([title, body]) => `<div class="insight"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(body)}</span></div>`).join("");

  const intensities = ["mild", "moderate", "strong"];
  const counts = Object.fromEntries(intensities.map(level => [level, cravings.filter(event => event.intensity === level).length]));
  const max = Math.max(1, ...Object.values(counts));
  document.querySelector("#intensityBars").innerHTML = intensities.map(level => `<div class="intensity-row"><span>${level[0].toUpperCase() + level.slice(1)}</span><div class="track"><div class="fill" style="width:${(counts[level] / max) * 100}%"></div></div><strong>${counts[level]}</strong></div>`).join("");
}

function mostCommon(values) {
  if (!values.length) return null;
  const counts = values.reduce((map, value) => map.set(value, (map.get(value) || 0) + 1), new Map());
  return [...counts.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count)[0];
}

function renderLegend() {
  document.querySelector("#chartLegend").innerHTML = Object.entries(TYPES).map(([type, details]) => `<button data-series="${type}" class="${hiddenSeries.has(type) ? "off" : ""}" style="--legend-color:${details.color}">${details.plural}</button>`).join("");
}

function renderDailyChart(dates) {
  const counts = dates.flatMap(date => Object.keys(TYPES).map(type => eventsForDate(localDateKey(date), type).length));
  const max = Math.max(1, ...counts);
  document.querySelector("#dailyChart").innerHTML = `<div class="chart">${dates.map(date => {
    const key = localDateKey(date);
    const bars = Object.entries(TYPES).filter(([type]) => !hiddenSeries.has(type)).map(([type, details]) => {
      const value = eventsForDate(key, type).length;
      return `<span class="bar" data-value="${value}" title="${details.plural}: ${value}" style="--bar-color:${details.color};height:${Math.max(2, (value / max) * 100)}%"></span>`;
    }).join("");
    return `<div class="chart-day"><div class="bar-group">${bars}</div><div class="chart-label">${formatShortDate(date)}</div></div>`;
  }).join("")}</div>`;
}

function renderCalendar() {
  const metric = document.querySelector("#calendarMetric").value;
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const start = addDays(today, -77 - today.getDay());
  const dates = Array.from({ length: 84 }, (_, index) => addDays(start, index));
  const counts = dates.map(date => eventsForDate(localDateKey(date), metric).length);
  const max = Math.max(1, ...counts);
  const color = TYPES[metric].color;
  const heatmap = document.querySelector("#heatmap");
  heatmap.style.setProperty("--heat-color", color);
  document.querySelector(".heat-legend").style.setProperty("--heat-color", color);
  heatmap.innerHTML = dates.map((date, index) => {
    const key = localDateKey(date);
    const count = counts[index];
    const level = count === 0 ? 0 : Math.min(4, Math.ceil((count / max) * 4));
    const isFuture = date > today;
    return `<button class="heat-cell ${selectedHeatDate === key ? "selected" : ""}" data-date="${key}" data-level="${isFuture ? 0 : level}" ${isFuture ? "disabled" : ""} title="${key}: ${count} ${TYPES[metric].plural.toLowerCase()}" aria-label="${key}, ${count} ${TYPES[metric].plural.toLowerCase()}"></button>`;
  }).join("");
  if (selectedHeatDate) renderSelectedDay(selectedHeatDate);
}

function renderSelectedDay(key) {
  const events = eventsForDate(key).sort((a, b) => new Date(b.ts) - new Date(a.ts));
  document.querySelector("#selectedDayTitle").textContent = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(dateFromKey(key));
  document.querySelector("#selectedDayEvents").innerHTML = events.length ? events.map(event => eventRow(event)).join("") : `<p class="empty">Nothing logged on this day.</p>`;
}

function renderSettings() {
  document.querySelector("#goalSelect").value = state.settings.goal;
}

function renderAll() {
  renderToday();
  renderStats();
  renderCalendar();
  renderSettings();
}

function openCravingSheet() {
  document.querySelectorAll("[data-intensity]").forEach(button => button.classList.remove("selected"));
  document.querySelector("#emotionSelect").value = "";
  document.querySelector("#situationSelect").value = "";
  document.querySelector("#cravingNote").value = "";
  document.querySelector("#cravingSheet").hidden = false;
  document.body.style.overflow = "hidden";
}

function closeSheet() {
  document.querySelector("#cravingSheet").hidden = true;
  document.body.style.overflow = "";
}

function saveCravingDetails() {
  updateActiveCraving({
    emotion: document.querySelector("#emotionSelect").value,
    situation: document.querySelector("#situationSelect").value,
    note: document.querySelector("#cravingNote").value.trim()
  });
  closeSheet();
}

function selectReward(reward, button) {
  if (!activeCravingId) return;
  updateActiveCraving({ reward });
  document.querySelectorAll("#rewardChips button").forEach(item => item.classList.toggle("selected", item === button));
  document.querySelector("#replacementArea").innerHTML = `<div class="replacement"><strong>Replacement experiment</strong><small>${escapeHtml(REPLACEMENTS[reward])}</small><button id="triedReplacement">I tried this</button></div>`;
}

function openView(name) {
  document.querySelectorAll(".view").forEach(view => view.classList.remove("active"));
  document.querySelector(`#${name}View`).classList.add("active");
  document.querySelectorAll(".nav-item").forEach(button => button.classList.toggle("active", button.dataset.view === name));
  document.querySelector("#main").focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (name === "stats") renderStats();
  if (name === "calendar") renderCalendar();
}

function download(name, content, type) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name;
  document.body.appendChild(link);
  link.click();
  setTimeout(() => { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
}

function exportJson() {
  download(`daddict-backup-${localDateKey()}.json`, JSON.stringify({ app: "Unloop", version: 1, exportedAt: new Date().toISOString(), ...state }, null, 2), "application/json");
}

function csvCell(value) {
  let text = value == null ? "" : String(value);
  if (/^[\s]*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
  return `"${text.replace(/"/g, '""')}"`;
}

function exportCsv() {
  const columns = ["timestamp", "local_date", "type", "intensity", "emotion", "situation", "reward", "replacement_tried", "note"];
  const rows = state.events.map(event => [event.ts, localDateKey(event.ts), event.type, event.intensity, event.emotion, event.situation, event.reward, event.replacementTried, event.note].map(csvCell).join(","));
  download(`daddict-log-${localDateKey()}.csv`, [columns.join(","), ...rows].join("\n"), "text/csv;charset=utf-8");
}

// Treat imported files as untrusted. Keep only known fields.
function normalizeBackup(incoming) {
  if (!incoming || !Array.isArray(incoming.events)) throw new Error("Invalid backup");
  const seen = new Set();
  const events = incoming.events.map(event => {
    if (!event || typeof event.id !== "string" || !/^[a-zA-Z0-9-]{1,100}$/.test(event.id) ||
        seen.has(event.id) || !Object.hasOwn(TYPES, event.type) ||
        typeof event.ts !== "string" || !Number.isFinite(Date.parse(event.ts))) {
      throw new Error("Invalid log entry");
    }
    seen.add(event.id);
    const clean = { id: event.id, type: event.type, ts: new Date(event.ts).toISOString() };
    for (const key of ["intensity", "emotion", "situation", "reward", "note"]) {
      if (typeof event[key] === "string") clean[key] = event[key].slice(0, 500);
    }
    if (typeof event.replacementTried === "boolean") clean.replacementTried = event.replacementTried;
    return clean;
  });
  const goal = incoming.settings?.goal;
  return { events, settings: { goal: ["observe", "reduce", "stop"].includes(goal) ? goal : "observe" } };
}

function importBackup(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const incoming = JSON.parse(reader.result);
      const validated = normalizeBackup(incoming);
      if (!confirm(`Import ${validated.events.length} entries? This will replace the current local data.`)) return;
      state = validated;
      saveState();
      renderAll();
      alert("Backup imported.");
    } catch (_) {
      alert("This is not a valid Unloop backup.");
    }
    document.querySelector("#importInput").value = "";
  };
  reader.readAsText(file);
}

function eraseAll() {
  if (!confirm("Erase every Unloop entry and setting from this browser? This cannot be undone.")) return;
  if (!confirm("Final check: have you exported a backup if you want to keep the history?")) return;
  state = { events: [], settings: { goal: "observe" } };
  saveState();
  activeCravingId = null;
  selectedHeatDate = null;
  renderAll();
}

function bindEvents() {
  document.querySelectorAll("[data-log]").forEach(button => button.addEventListener("click", () => logEvent(button.dataset.log)));
  document.querySelectorAll(".nav-item").forEach(button => button.addEventListener("click", () => openView(button.dataset.view)));
  document.querySelector("#undoButton").addEventListener("click", undoLast);
  document.querySelector("#closeSheet").addEventListener("click", closeSheet);
  document.querySelector("#skipDetailsButton").addEventListener("click", closeSheet);
  document.querySelector("#saveDetailsButton").addEventListener("click", saveCravingDetails);
  document.querySelector("#cravingSheet").addEventListener("click", event => { if (event.target.id === "cravingSheet") closeSheet(); });
  document.querySelectorAll("[data-intensity]").forEach(button => button.addEventListener("click", () => {
    document.querySelectorAll("[data-intensity]").forEach(item => item.classList.toggle("selected", item === button));
    updateActiveCraving({ intensity: button.dataset.intensity });
    setTimeout(closeSheet, 180);
  }));
  document.querySelector("#rewardChips").addEventListener("click", event => {
    const button = event.target.closest("button[data-reward]");
    if (button) selectReward(button.dataset.reward, button);
  });
  document.querySelector("#replacementArea").addEventListener("click", event => {
    if (event.target.id === "triedReplacement") {
      updateActiveCraving({ replacementTried: true, replacementTriedAt: new Date().toISOString() });
      event.target.textContent = "Recorded as tried";
      event.target.disabled = true;
    }
  });
  document.querySelector("#clearTodayButton").addEventListener("click", () => {
    renderEditList();
    document.querySelector("#editDialog").hidden = false;
    document.body.style.overflow = "hidden";
  });
  document.querySelector("#closeEdit").addEventListener("click", () => {
    document.querySelector("#editDialog").hidden = true;
    document.body.style.overflow = "";
  });
  document.querySelector("#editDialog").addEventListener("click", event => {
    if (event.target.id === "editDialog") {
      event.currentTarget.hidden = true;
      document.body.style.overflow = "";
    }
  });
  document.querySelector("#editList").addEventListener("click", event => {
    const button = event.target.closest("[data-delete]");
    if (button) deleteEvent(button.dataset.delete, true);
  });
  document.querySelector("#statsRange").addEventListener("change", renderStats);
  document.querySelector("#chartLegend").addEventListener("click", event => {
    const button = event.target.closest("[data-series]");
    if (!button) return;
    hiddenSeries.has(button.dataset.series) ? hiddenSeries.delete(button.dataset.series) : hiddenSeries.add(button.dataset.series);
    renderStats();
  });
  document.querySelector("#calendarMetric").addEventListener("change", renderCalendar);
  document.querySelector("#heatmap").addEventListener("click", event => {
    const cell = event.target.closest("[data-date]");
    if (!cell) return;
    selectedHeatDate = cell.dataset.date;
    renderCalendar();
    renderSelectedDay(selectedHeatDate);
  });
  document.querySelector("#goalSelect").addEventListener("change", event => {
    state.settings.goal = event.target.value;
    saveState();
    renderStats();
  });
  document.querySelector("#exportJsonButton").addEventListener("click", exportJson);
  document.querySelector("#exportCsvButton").addEventListener("click", exportCsv);
  document.querySelector("#importInput").addEventListener("change", event => importBackup(event.target.files[0]));
  document.querySelector("#eraseButton").addEventListener("click", eraseAll);
  document.querySelector("#installButton").addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    document.querySelector("#installButton").hidden = true;
  });
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    document.querySelector("#installButton").hidden = false;
  });
  window.addEventListener("appinstalled", () => { document.querySelector("#installButton").hidden = true; });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeSheet();
      document.querySelector("#editDialog").hidden = true;
      document.body.style.overflow = "";
    }
  });
}

function init() {
  bindEvents();
  renderAll();
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

init();
