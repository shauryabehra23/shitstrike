const BRIDGE_BASE = "http://127.0.0.1:47832";
const LAST_SHEET_KEY = "sheetstreak:lastSheetId";
const NEW_SHEET_OPTION = "__new__";

const statusPill = document.getElementById("statusPill");
const titleInput = document.getElementById("titleInput");
const topicInput = document.getElementById("topicInput");
const topicSuggestions = document.getElementById("topicSuggestions");
const difficultySelect = document.getElementById("difficultySelect");
const urlInput = document.getElementById("urlInput");
const sheetSelect = document.getElementById("sheetSelect");
const newSheetField = document.getElementById("newSheetField");
const newSheetInput = document.getElementById("newSheetInput");
const submitBtn = document.getElementById("submitBtn");
const retryBtn = document.getElementById("retryBtn");
const feedback = document.getElementById("feedback");
const clipForm = document.getElementById("clipForm");

let sheetsCache = [];

function setFeedback(text, kind = "") {
  feedback.textContent = text;
  feedback.className = kind ? `feedback ${kind}` : "feedback";
}

function updateTopicSuggestions(sheetId) {
  topicSuggestions.innerHTML = "";
  const sheet = sheetsCache.find((s) => s.id === sheetId);
  for (const topic of sheet?.topics || []) {
    const opt = document.createElement("option");
    opt.value = topic;
    topicSuggestions.appendChild(opt);
  }
}

function syncNewSheetVisibility() {
  const isNew = sheetSelect.value === NEW_SHEET_OPTION;
  newSheetField.classList.toggle("hidden", !isNew);
  newSheetInput.required = isNew;
}

async function fetchLeetCodeMetadata(slug) {
  try {
    const res = await fetch("https://leetcode.com/graphql", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: `query q($titleSlug: String!) {
          question(titleSlug: $titleSlug) {
            title
            difficulty
            topicTags { name }
          }
        }`,
        variables: { titleSlug: slug },
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const q = json?.data?.question;
    if (!q) return null;
    return {
      title: q.title || "",
      difficulty: q.difficulty || "",
      topic: Array.isArray(q.topicTags) && q.topicTags[0]?.name ? q.topicTags[0].name : "",
    };
  } catch {
    return null;
  }
}

async function extractFromActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url) return;

  urlInput.value = tab.url;
  if (tab.title) {
    titleInput.value = tab.title;
  }

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["extractor.js"],
    });
    const data = results?.[0]?.result;
    if (!data) return;

    if (data.url) urlInput.value = data.url;
    if (data.title) titleInput.value = data.title;
    if (data.difficulty) difficultySelect.value = data.difficulty;
    if (data.topic) topicInput.value = data.topic;

    if (data.lcSlug) {
      const lc = await fetchLeetCodeMetadata(data.lcSlug);
      if (lc) {
        if (lc.title) titleInput.value = lc.title;
        if (lc.difficulty) difficultySelect.value = lc.difficulty;
        if (lc.topic && !topicInput.value) topicInput.value = lc.topic;
      }
    }
  } catch {
    // Restricted pages (e.g. chrome://) cannot be scripted; keep tab title & URL.
  }
}

async function loadSheets() {
  statusPill.textContent = "Connecting...";
  statusPill.className = "status status-checking";
  retryBtn.classList.add("hidden");

  try {
    const res = await fetch(`${BRIDGE_BASE}/api/sheets`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    sheetsCache = Array.isArray(data.sheets) ? data.sheets : [];

    sheetSelect.innerHTML = "";
    for (const sheet of sheetsCache) {
      const opt = document.createElement("option");
      opt.value = sheet.id;
      opt.textContent = `${sheet.name} (${sheet.problemCount})`;
      sheetSelect.appendChild(opt);
    }

    const createOpt = document.createElement("option");
    createOpt.value = NEW_SHEET_OPTION;
    createOpt.textContent = "+ Create new sheet...";
    sheetSelect.appendChild(createOpt);

    const stored = await chrome.storage.local.get(LAST_SHEET_KEY);
    const savedId = stored?.[LAST_SHEET_KEY];
    if (savedId && sheetsCache.some((s) => s.id === savedId)) {
      sheetSelect.value = savedId;
    }

    updateTopicSuggestions(sheetSelect.value);
    syncNewSheetVisibility();

    statusPill.textContent = "Connected";
    statusPill.className = "status status-ok";
    submitBtn.disabled = false;
  } catch {
    statusPill.textContent = "App offline";
    statusPill.className = "status status-offline";
    sheetSelect.innerHTML = `<option value="">Open SheetStreak Desktop first</option>`;
    submitBtn.disabled = true;
    retryBtn.classList.remove("hidden");
  }
}

sheetSelect.addEventListener("change", () => {
  updateTopicSuggestions(sheetSelect.value);
  syncNewSheetVisibility();
});

retryBtn.addEventListener("click", () => {
  setFeedback("");
  void loadSheets();
});

clipForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  setFeedback("");
  submitBtn.disabled = true;

  const isNew = sheetSelect.value === NEW_SHEET_OPTION;
  const targetSheetId = isNew ? "" : sheetSelect.value;
  const newSheetName = isNew ? newSheetInput.value.trim() : "";

  try {
    const res = await fetch(`${BRIDGE_BASE}/api/problems`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetSheetId,
        newSheetName,
        problem: {
          title: titleInput.value.trim(),
          topic: topicInput.value.trim() || "Custom",
          difficulty: difficultySelect.value,
          url: urlInput.value.trim(),
        },
      }),
    });

    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || "Failed to add problem");
    }

    if (data.sheetId) {
      await chrome.storage.local.set({ [LAST_SHEET_KEY]: data.sheetId });
    }

    setFeedback(`Added "${data.problem?.title || "problem"}" to SheetStreak.`, "ok");
    await loadSheets();
    if (data.sheetId) {
      sheetSelect.value = data.sheetId;
      updateTopicSuggestions(data.sheetId);
      syncNewSheetVisibility();
    }
  } catch (err) {
    setFeedback(err instanceof Error ? err.message : "Could not reach SheetStreak.", "err");
  } finally {
    submitBtn.disabled = false;
  }
});

void Promise.all([extractFromActiveTab(), loadSheets()]);
