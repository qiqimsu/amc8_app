const USERS_KEY = "amc8_users";
const SESSION_KEY = "amc8_current_user";
const GUEST_ACCOUNT = "__guest__";
const SUPPORT_FIELDS = [
  { field: "hint", buttonId: "hint-btn" },
  { field: "big_hint", buttonId: "big-hint-btn" },
  { field: "explanation", buttonId: "explanation-btn" },
];
const YEAR_SET_GROUPS = [
  { id: "years-1985-1994", label: "AMC 8 1985-1994", start: 1985, end: 1994 },
  { id: "years-1995-2004", label: "AMC 8 1995-2004", start: 1995, end: 2004 },
  { id: "years-2005-2014", label: "AMC 8 2005-2014", start: 2005, end: 2014 },
  { id: "years-2015-2026", label: "AMC 8 2015-2026", start: 2015, end: 2026 },
];

let currentUser = null;
let availableSets = [];
let selectedSetEntries = [];
let allProblems = [];
let roundProblems = [];
let currentIndex = 0;
let currentRound = 1;
let totalRounds = 1;
let roundAnswers = [];
let attemptsForCurrentProblem = 0;
let elapsedSeconds = 0;
let timerInterval = null;
let roundStartTime = 0;
let calculatorExpression = "";
let calculatorResultDisplayed = false;
let calculatorErrorDisplayed = false;
let calculatorVisible = false;
const setProblemCache = new Map();
const selectedWrongAnswers = new Set();
let typeLoadGeneration = 0;
let historyDetailReturnScreen = "setup-screen";
let soundEffectsEnabled = true;
let musicEnabled = false;
let audioContext = null;
let musicTimeout = null;
let musicNoteIndex = 0;
let musicSession = 0;
const CUSTOM_MUSIC_KEY = "noteWriterComposition";
const DEFAULT_MUSIC_NOTES = [
  { frequency: 261.63, beats: 1 },
  { frequency: 329.63, beats: 1 },
  { frequency: 392, beats: 1 },
  { frequency: 329.63, beats: 1 },
  { frequency: 293.66, beats: 1 },
  { frequency: 349.23, beats: 1 },
  { frequency: 440, beats: 1 },
  { frequency: 349.23, beats: 1 },
];
const MUSIC_PITCH_FREQUENCIES = {
  C4: 261.63, "C#4": 277.18, D4: 293.66, "D#4": 311.13,
  E4: 329.63, F4: 349.23, "F#4": 369.99, G4: 392,
  "G#4": 415.30, A4: 440, "A#4": 466.16, B4: 493.88, C5: 523.25,
};
const MUSIC_NOTE_VALUES = {
  "1": 1, "&": 0.5, "16": 0.25, "3×16": 0.75,
  "32": 0.125, "2": 2, "1&": 1.5,
};

async function sha256(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

function loadUsers() {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function getUser(email) {
  return loadUsers()[email] || null;
}

function ensureUserProgress(email) {
  const users = loadUsers();
  users[email] = users[email] || { history: [] };
  users[email].history = Array.isArray(users[email].history) ? users[email].history : [];
  saveUsers(users);
}

function saveHistorySession(session) {
  const users = loadUsers();
  const user = users[currentUser];
  user.history = Array.isArray(user.history) ? user.history : [];
  user.history.unshift(session);
  saveUsers(users);
  renderHistory();
}

function showScreen(id) {
  if (id !== "quiz-screen" && musicEnabled) {
    setMusicEnabled(false);
  }
  document.querySelectorAll(".screen").forEach(screen => screen.classList.add("hidden"));
  document.getElementById(id).classList.remove("hidden");
}

async function initAuth() {
  const savedEmail = localStorage.getItem(SESSION_KEY);
  if (savedEmail && getUser(savedEmail)) {
    currentUser = savedEmail;
    await initApp();
  } else {
    await startGuestAccount();
  }
}

async function startGuestAccount() {
  currentUser = GUEST_ACCOUNT;
  localStorage.setItem(SESSION_KEY, GUEST_ACCOUNT);
  await initApp();
}

document.getElementById("continue-as-guest").addEventListener("click", async () => {
  try {
    await startGuestAccount();
  } catch (error) {
    currentUser = null;
    showAuthError(`Unable to continue as guest: ${error.message}`);
  }
});

document.getElementById("auth-submit").addEventListener("click", async () => {
  const email = document.getElementById("email").value.trim().toLowerCase();
  const password = document.getElementById("password").value;
  const message = document.getElementById("auth-message");

  if (!email || !password) {
    message.textContent = "Enter an email and password.";
    return;
  }

  const users = loadUsers();
  try {
    if (users[email]) {
      if (await sha256(password) !== users[email].passwordHash) {
        message.textContent = "Incorrect password.";
        return;
      }
    } else {
      users[email] = { passwordHash: await sha256(password), history: [] };
      saveUsers(users);
    }
    currentUser = email;
    localStorage.setItem(SESSION_KEY, email);
    await initApp();
  } catch (error) {
    message.textContent = error.message || "Unable to access account.";
  }
});

document.getElementById("forgot-password").addEventListener("click", async () => {
  const email = document.getElementById("email").value.trim().toLowerCase();
  if (!email || !getUser(email)) {
    alert("No account exists for that email.");
    return;
  }
  const newPassword = prompt("Enter a new password:");
  if (!newPassword) return;
  const users = loadUsers();
  users[email].passwordHash = await sha256(newPassword);
  saveUsers(users);
  alert("Password updated.");
});

function openMusicEditor() {
  window.open("features/write_notes.html", "_blank", "noopener,noreferrer");
}

document.getElementById("edit-music-btn").addEventListener("click", openMusicEditor);
document.getElementById("quiz-edit-music-btn").addEventListener("click", openMusicEditor);

document.getElementById("logout-btn").addEventListener("click", () => {
  localStorage.removeItem(SESSION_KEY);
  currentUser = null;
  clearInterval(timerInterval);
  document.getElementById("auth-message").textContent = "";
  showScreen("auth-screen");
});

async function initApp() {
  document.getElementById("account-name").textContent = currentUser === GUEST_ACCOUNT
    ? "Guest account — progress saved on this device"
    : `Signed in as ${currentUser}`;
  ensureUserProgress(currentUser);
  try {
    await loadSetManifest();
  } catch (error) {
    document.getElementById("set-selection").textContent =
      `Unable to load problem sets: ${error.message}`;
  }
  renderHistory();
  showScreen("setup-screen");
}

function showAuthError(message) {
  document.getElementById("auth-message").textContent = message;
  showScreen("auth-screen");
}

async function loadSetManifest() {
  const response = await fetch("data/index.json", { cache: "no-store" });
  if (!response.ok) throw new Error("Unable to load problem sets.");
  availableSets = await response.json();

  const container = document.getElementById("set-selection");
  container.replaceChildren();

  const groups = [
    ...YEAR_SET_GROUPS.map(group => ({ ...group, sets: [] })),
    { id: "practice-sets", label: "Practice sets", sets: [] },
  ];
  availableSets.forEach(set => {
    const match = /^amc8_(\d{4})$/.exec(set.setId);
    const year = match ? Number(match[1]) : null;
    const group = groups.find(candidate =>
      candidate.start !== undefined && year >= candidate.start && year <= candidate.end
    ) || groups[groups.length - 1];
    group.sets.push(set);
  });

  groups.filter(group => group.sets.length > 0).forEach(group => {
    const groupElement = document.createElement("section");
    groupElement.className = "set-group";

    const header = document.createElement("div");
    header.className = "set-group-header";
    const toggle = document.createElement("button");
    toggle.className = "set-group-toggle";
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-controls", `${group.id}-items`);
    toggle.textContent = group.label;

    const items = document.createElement("div");
    items.className = "set-group-items";
    items.id = `${group.id}-items`;
    items.hidden = true;
    toggle.addEventListener("click", () => {
      const expanded = toggle.getAttribute("aria-expanded") !== "true";
      toggle.setAttribute("aria-expanded", String(expanded));
      items.hidden = !expanded;
    });

    const selectLabel = document.createElement("label");
    selectLabel.className = "set-group-select";
    const groupCheckbox = document.createElement("input");
    groupCheckbox.type = "checkbox";
    groupCheckbox.setAttribute("aria-label", `Select all ${group.label} sets`);
    const selectText = document.createElement("span");
    selectText.textContent = "Select all";
    selectLabel.append(groupCheckbox, selectText);
    header.append(toggle, selectLabel);

    group.sets.forEach(set => {
      const option = document.createElement("div");
      option.className = "set-option";
      const label = document.createElement("label");
      label.className = "set-option-label";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = set.setId;
      checkbox.disabled = set.available === false;
      if (checkbox.disabled) option.classList.add("unavailable");

      const details = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = set.displayName;
      const description = document.createElement("small");
      description.textContent = set.available === false
        ? `${set.description} (Not uploaded yet)`
        : set.description;
      details.append(name, description);
      label.append(checkbox, details);

      const reviewButton = document.createElement("button");
      reviewButton.type = "button";
      reviewButton.className = "btn-secondary set-review-button";
      reviewButton.textContent = "Review";
      reviewButton.setAttribute("aria-label", `Review ${set.displayName}`);
      reviewButton.disabled = set.available === false;
      reviewButton.addEventListener("click", () => openProblemSetReview(set));

      option.append(label, reviewButton);
      items.appendChild(option);
    });

    groupElement.append(header, items);
    container.appendChild(groupElement);
  });
  updateSetGroupControls();
  updateProblemTypeSelection();
}

document.getElementById("set-selection").addEventListener("change", event => {
  if (event.target.matches(".set-group-select input")) {
    const checked = event.target.checked;
    event.target.closest(".set-group").querySelectorAll(".set-option input:not(:disabled)")
      .forEach(input => {
        input.checked = checked;
      });
  }
  updateSetGroupControls();
  updateProblemTypeSelection();
});

document.getElementById("select-all-sets").addEventListener("click", () => {
  document.querySelectorAll("#set-selection .set-option input:not(:disabled)").forEach(input => {
    input.checked = true;
  });
  updateSetGroupControls();
  updateProblemTypeSelection();
});

document.getElementById("clear-all-sets").addEventListener("click", () => {
  document.querySelectorAll("#set-selection .set-option input").forEach(input => {
    input.checked = false;
  });
  updateSetGroupControls();
  updateProblemTypeSelection();
});

function updateSetGroupControls() {
  document.querySelectorAll("#set-selection .set-group").forEach(group => {
    const groupCheckbox = group.querySelector(".set-group-select input");
    const availableInputs = [...group.querySelectorAll(".set-option input:not(:disabled)")];
    const selectedCount = availableInputs.filter(input => input.checked).length;
    groupCheckbox.disabled = availableInputs.length === 0;
    groupCheckbox.checked = availableInputs.length > 0 && selectedCount === availableInputs.length;
    groupCheckbox.indeterminate = selectedCount > 0 && selectedCount < availableInputs.length;
  });
}

function getProblemType(problem) {
  return problem &&
    typeof problem === "object" &&
    typeof problem.type === "string" &&
    problem.type.trim()
    ? problem.type.trim()
    : "General";
}

function getProblemLevel(problem) {
  const problemId = Number(problem?.id);
  if (!Number.isInteger(problemId)) return "other";
  if (problemId >= 1 && problemId <= 10) return "1-10";
  if (problemId > 10 && problemId <= 20) return "11-20";
  if (problemId >= 21 && problemId <= 25) return "21-25";
  return "other";
}

async function loadSetProblems(set) {
  if (setProblemCache.has(set.setId)) {
    return setProblemCache.get(set.setId);
  }

  const loadPromise = (async () => {
    const response = await fetch(set.filePath, { cache: "no-store" });
    if (!response.ok) throw new Error(`Unable to load ${set.displayName}.`);
    const data = await response.json();
    const problems = Array.isArray(data) ? data : data?.questions;
    if (!Array.isArray(problems)) {
      throw new Error(`${set.displayName} does not contain a valid problem list.`);
    }
    return problems.map((problem, index) => {
      if (!problem || typeof problem !== "object") return problem;
      return {
        ...problem,
        problemId: problem.id ?? index + 1,
        problemSetId: set.setId,
        problemSetName: set.displayName,
      };
    });
  })();
  setProblemCache.set(set.setId, loadPromise);

  try {
    return await loadPromise;
  } catch (error) {
    setProblemCache.delete(set.setId);
    throw error;
  }
}

async function updateProblemTypeSelection() {
  const typeContainer = document.getElementById("type-selection");
  const startButton = document.getElementById("start-test");
  const existingTypeInputs = [...typeContainer.querySelectorAll("input[type=checkbox]")];
  const previouslyKnownTypes = new Set(existingTypeInputs.map(input => input.value));
  const previouslySelectedTypes = new Set(
    existingTypeInputs.filter(input => input.checked).map(input => input.value)
  );
  const hasPreviousSelection = existingTypeInputs.length > 0;
  const checkedSetIds = [...document.querySelectorAll("#set-selection .set-option input:checked")]
    .map(input => input.value);
  const selectedSets = availableSets.filter(set => checkedSetIds.includes(set.setId));
  const generation = ++typeLoadGeneration;

  if (selectedSets.length === 0) {
    typeContainer.textContent = "Select one or more problem sets to load available types.";
    startButton.disabled = false;
    return;
  }

  startButton.disabled = true;
  typeContainer.textContent = "Loading problem types...";
  try {
    const problemLists = await Promise.all(selectedSets.map(loadSetProblems));
    if (generation !== typeLoadGeneration) return;

    const types = [...new Set(problemLists.flat().map(getProblemType))].sort((a, b) => a.localeCompare(b));
    typeContainer.replaceChildren();
    if (types.length === 0) {
      typeContainer.textContent = "No problems are available in the selected sets.";
      startButton.disabled = false;
      return;
    }

    types.forEach(type => {
      const label = document.createElement("label");
      label.className = "type-option";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = type;
      checkbox.checked = !hasPreviousSelection ||
        !previouslyKnownTypes.has(type) ||
        previouslySelectedTypes.has(type);
      const name = document.createElement("span");
      name.textContent = type;
      label.append(checkbox, name);
      typeContainer.appendChild(label);
    });
    startButton.disabled = false;
  } catch (error) {
    if (generation !== typeLoadGeneration) return;
    typeContainer.textContent = `Unable to load problem types: ${error.message}`;
    startButton.disabled = true;
  }
}

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

document.getElementById("start-test").addEventListener("click", async () => {
  const checkedIds = [...document.querySelectorAll("#set-selection .set-option input:checked")]
    .map(input => input.value);
  if (checkedIds.length === 0) {
    alert("Select at least one problem set.");
    return;
  }
  const selectedTypes = new Set(
    [...document.querySelectorAll("#type-selection input:checked")].map(input => input.value)
  );
  const selectedLevels = new Set(
    [...document.querySelectorAll("#level-selection input:checked")].map(input => input.value)
  );
  if (selectedTypes.size === 0) {
    alert("Select at least one problem type.");
    return;
  }
  if (selectedLevels.size === 0) {
    alert("Select at least one problem level.");
    return;
  }

  try {
    selectedSetEntries = availableSets.filter(set => checkedIds.includes(set.setId));
    const results = await Promise.all(selectedSetEntries.map(async set => {
      const problems = await loadSetProblems(set);
      validateProblemSet(set, problems);
      return problems;
    }));

    allProblems = results.flat().filter(problem =>
      selectedTypes.has(getProblemType(problem)) &&
      selectedLevels.has(getProblemLevel(problem))
    );
    if (allProblems.length === 0) {
      alert("No problems match the selected types in the selected sets.");
      return;
    }

    totalRounds = Math.min(10, Math.max(1, Number.parseInt(document.getElementById("round-count").value, 10) || 1));
    const requestedCount = Number.parseInt(document.getElementById("problem-count").value, 10) || 10;
    const shouldShuffle = document.getElementById("shuffle-options").checked;
    let problemCount = Math.min(allProblems.length, Math.max(1, requestedCount));
    allProblems = shouldShuffle ? shuffle(allProblems) : allProblems;

    const firstRoundQuestions = allProblems.slice(0, problemCount);
    if (problemCount > allProblems.length) problemCount = allProblems.length;

    currentRound = 1;
    stateStartRound(firstRoundQuestions);
  } catch (error) {
    alert(error.message);
  }
});

document.getElementById("select-all-types").addEventListener("click", () => {
  document.querySelectorAll("#type-selection input[type=checkbox]").forEach(input => {
    input.checked = true;
  });
});

document.getElementById("clear-all-types").addEventListener("click", () => {
  document.querySelectorAll("#type-selection input[type=checkbox]").forEach(input => {
    input.checked = false;
  });
});

document.getElementById("select-all-levels").addEventListener("click", () => {
  document.querySelectorAll("#level-selection input[type=checkbox]").forEach(input => {
    input.checked = true;
  });
});

document.getElementById("clear-all-levels").addEventListener("click", () => {
  document.querySelectorAll("#level-selection input[type=checkbox]").forEach(input => {
    input.checked = false;
  });
});

function stateStartRound(initialProblems) {
  roundProblems = initialProblems
    ? [...initialProblems]
    : shuffle(allProblems).slice(0, document.getElementById("problem-count").value);
  currentIndex = 0;
  roundAnswers = [];
  elapsedSeconds = 0;
  roundStartTime = Date.now();
  startTimer();
  showScreen("quiz-screen");
  renderProblem();
}

function startTimer() {
  clearInterval(timerInterval);
  document.getElementById("timer").textContent = "00:00";
  timerInterval = setInterval(() => {
    elapsedSeconds++;
    const minutes = Math.floor(elapsedSeconds / 60).toString().padStart(2, "0");
    const seconds = (elapsedSeconds % 60).toString().padStart(2, "0");
    document.getElementById("timer").textContent = `${minutes}:${seconds}`;
  }, 1000);
}

function formatElapsed(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${remainder.toString().padStart(2, "0")}`;
}

function renderProblem() {
  const problem = roundProblems[currentIndex];
  if (!problem) {
    showSummary();
    return;
  }

  attemptsForCurrentProblem = 0;
  clearCalculator();
  document.getElementById("round-indicator").textContent = `Round ${currentRound}/${totalRounds}`;
  document.getElementById("progress-indicator").textContent =
    `Problem ${currentIndex + 1}/${roundProblems.length}`;
  document.getElementById("question-type").textContent = problem.type || "Problem";
  document.getElementById("question-text").textContent = problem.question || problem.text || "";
  const questionMedia = document.getElementById("question-media");
  questionMedia.replaceChildren();
  const problemImage = createProblemImage(problem);
  if (problemImage) questionMedia.appendChild(problemImage);
  const supportContent = document.getElementById("support-content");
  supportContent.textContent = "";
  supportContent.classList.add("hidden");
  delete supportContent.dataset.field;
  SUPPORT_FIELDS.forEach(({ field, buttonId }) => {
    const button = document.getElementById(buttonId);
    const content = problem[field];
    button.disabled = typeof content !== "string" ||
      content.trim() === "" ||
      field === "explanation";
    button.classList.remove("active");
    button.setAttribute("aria-pressed", "false");
  });
  document.getElementById("next-btn").classList.add("hidden");
  document.getElementById("answer-feedback").textContent = "";

  const optionsList = document.getElementById("options-list");
  optionsList.innerHTML = "";
  (problem.options || []).forEach((option, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "option-btn";
    appendOptionContent(button, option, index);
    if (typeof option !== "string") {
      button.setAttribute(
        "aria-label",
        option.text || option.image_alt || `Option ${index + 1}`
      );
    }
    button.addEventListener("click", () => handleAnswer(index, button));
    optionsList.appendChild(button);
  });
}

function isValidOption(option) {
  if (typeof option === "string") return true;
  if (!option || typeof option !== "object" || Array.isArray(option)) return false;

  const validOptionalString = value =>
    value === undefined || value === null || typeof value === "string";
  const hasText = typeof option.text === "string" && option.text.trim();
  const hasImage = typeof option.image === "string" && option.image.trim();
  return validOptionalString(option.text) &&
    validOptionalString(option.image) &&
    validOptionalString(option.image_alt) &&
    Boolean(hasText || hasImage);
}

function validateProblemSet(set, problems) {
  const invalidIds = problems
    .map((problem, index) => ({
      problem,
      id: problem && typeof problem === "object" ? problem.id ?? index + 1 : index + 1,
    }))
    .filter(({ problem }) =>
      !problem ||
      typeof problem !== "object" ||
      !Array.isArray(problem.options) ||
      problem.options.length === 0 ||
      problem.options.some(option => !isValidOption(option)) ||
      !Number.isInteger(problem.answer) ||
      problem.answer < 0 ||
      problem.answer >= problem.options.length ||
      (problem.image !== undefined && problem.image !== null && typeof problem.image !== "string") ||
      (problem.image_alt !== undefined && problem.image_alt !== null && typeof problem.image_alt !== "string")
    )
    .map(({ id }) => id);

  if (invalidIds.length > 0) {
    throw new Error(
      `${set.displayName} has invalid problem data for IDs ${invalidIds.join(", ")}. ` +
      "Each problem needs valid options and an answer index; image fields must be strings or null."
    );
  }
}

async function openProblemSetReview(set) {
  const container = document.getElementById("problem-set-review-list");
  document.getElementById("problem-set-review-heading").textContent = `${set.displayName} review`;
  container.textContent = "Loading problems...";
  showScreen("problem-set-review-screen");

  try {
    const problems = await loadSetProblems(set);
    validateProblemSet(set, problems);
    renderReview(container, problems.map(problem => ({
      problem,
      problemId: problem.problemId,
    })), false);
  } catch (error) {
    container.textContent = `Unable to review ${set.displayName}: ${error.message}`;
  }
}

SUPPORT_FIELDS.forEach(({ field, buttonId }) => {
  document.getElementById(buttonId).addEventListener("click", () => toggleSupport(field));
});

document.querySelector(".calculator-keypad").addEventListener("click", event => {
  const button = event.target.closest("[data-calculator-key]");
  if (button) handleCalculatorKey(button.dataset.calculatorKey);
});

document.getElementById("calculator-toggle").addEventListener("click", () => {
  calculatorVisible = !calculatorVisible;
  renderCalculatorVisibility();
});

function renderCalculatorVisibility() {
  const panel = document.getElementById("calculator-panel");
  const layout = document.querySelector(".quiz-layout");
  const toggle = document.getElementById("calculator-toggle");
  panel.hidden = !calculatorVisible;
  panel.classList.toggle("hidden", !calculatorVisible);
  layout.classList.toggle("calculator-hidden", !calculatorVisible);
  toggle.textContent = calculatorVisible ? "Hide calculator" : "Show calculator";
  toggle.setAttribute("aria-expanded", String(calculatorVisible));
}

document.getElementById("sound-toggle").addEventListener("click", () => {
  soundEffectsEnabled = !soundEffectsEnabled;
  renderAudioControls();
});

document.getElementById("test-sound").addEventListener("click", async () => {
  try {
    await playTone(660, 0.35, "sine", 0.18);
  } catch (error) {
    reportAudioError(error);
  }
});

document.getElementById("music-toggle").addEventListener("click", async () => {
  if (musicEnabled) {
    setMusicEnabled(false);
    return;
  }

  try {
    setMusicEnabled(true);
    await startBackgroundMusic();
  } catch (error) {
    setMusicEnabled(false);
    reportAudioError(error);
  }
});

function getAudioContext() {
  const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextConstructor) {
    throw new Error("Audio is not supported by this browser.");
  }
  if (!audioContext) audioContext = new AudioContextConstructor();
  return audioContext;
}

async function playTone(frequency, duration, waveform, volume) {
  const context = getAudioContext();
  if (context.state !== "running") await context.resume();
  if (context.state !== "running") throw new Error("Audio playback could not be started.");
  document.getElementById("audio-status").textContent = "";

  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const startTime = context.currentTime;
  oscillator.type = waveform;
  oscillator.frequency.setValueAtTime(frequency, startTime);
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startTime);
  oscillator.stop(startTime + duration);
}

function playAnswerSound(correct) {
  if (!soundEffectsEnabled) return;
  const notes = correct ? [659, 880] : [330, 220];
  const waveform = correct ? "sine" : "triangle";
  notes.forEach((frequency, index) => {
    setTimeout(() => {
      void playTone(frequency, 0.24, waveform, 0.14).catch(reportAudioError);
    }, index * 110);
  });
}

async function startBackgroundMusic() {
  const context = getAudioContext();
  if (context.state !== "running") await context.resume();
  if (context.state !== "running") throw new Error("Audio playback could not be started.");
  clearTimeout(musicTimeout);
  const session = ++musicSession;
  musicNoteIndex = 0;

  const composition = getCustomMusicComposition();
  const playNextNote = async () => {
    if (session !== musicSession || !musicEnabled) return;
    const note = composition.notes[musicNoteIndex % composition.notes.length];
    musicNoteIndex++;
    await playTone(note.frequency, note.duration, "sine", 0.055);
    if (session !== musicSession || !musicEnabled) return;
    musicTimeout = setTimeout(() => {
      void playNextNote().catch(reportAudioError);
    }, Math.max(40, note.duration * 1000));
  };
  await playNextNote();
}

function setMusicEnabled(enabled) {
  musicEnabled = enabled;
  if (!enabled) {
    musicSession++;
    clearTimeout(musicTimeout);
  }
  renderAudioControls();
}

function getCustomMusicComposition() {
  try {
    const saved = JSON.parse(localStorage.getItem(CUSTOM_MUSIC_KEY) || "null");
    if (saved && Array.isArray(saved.notes) && saved.notes.length) {
      const bpm = Number(saved.bpm);
      const safeBpm = Number.isFinite(bpm) && bpm >= 40 && bpm <= 200 ? bpm : 100;
      const notes = saved.notes.flatMap(note => {
        const frequency = MUSIC_PITCH_FREQUENCIES[note.pitch];
        const beats = MUSIC_NOTE_VALUES[note.value];
        return Number.isFinite(frequency) && Number.isFinite(beats)
          ? [{ frequency, duration: beats * 60 / safeBpm, beats }]
          : [];
      });
      if (notes.length) return { notes, bpm: safeBpm };
    }
  } catch {
    // Fall back to the built-in melody when saved music is invalid.
  }
  return {
    notes: DEFAULT_MUSIC_NOTES.map(note => ({
      ...note,
      duration: note.beats * 60 / 100,
    })),
    bpm: 100,
  };
}

function renderAudioControls() {
  const soundToggle = document.getElementById("sound-toggle");
  const musicToggle = document.getElementById("music-toggle");
  soundToggle.textContent = `Sound effects: ${soundEffectsEnabled ? "On" : "Off"}`;
  soundToggle.setAttribute("aria-pressed", String(soundEffectsEnabled));
  musicToggle.textContent = `Music: ${musicEnabled ? "On" : "Off"}`;
  musicToggle.setAttribute("aria-pressed", String(musicEnabled));
}

function reportAudioError(error) {
  document.getElementById("audio-status").textContent = `Audio unavailable: ${error.message}`;
}

function clearCalculator() {
  calculatorExpression = "";
  calculatorResultDisplayed = false;
  calculatorErrorDisplayed = false;
  renderCalculatorDisplay();
}

function renderCalculatorDisplay() {
  const display = document.getElementById("calculator-display");
  display.textContent = calculatorErrorDisplayed
    ? "Error"
    : calculatorExpression
      ? calculatorExpression.replace(/\*/g, "×").replace(/\//g, "÷")
      : "0";
}

function handleCalculatorKey(key) {
  if (key === "clear") {
    clearCalculator();
    return;
  }
  if (key === "backspace") {
    if (calculatorErrorDisplayed) {
      clearCalculator();
      return;
    }
    calculatorExpression = calculatorExpression.slice(0, -1);
    calculatorResultDisplayed = false;
    renderCalculatorDisplay();
    return;
  }
  if (key === "equals") {
    if (!calculatorExpression || calculatorErrorDisplayed) return;
    try {
      const result = evaluateCalculatorExpression(calculatorExpression);
      calculatorExpression = String(Number(result.toPrecision(12)));
      calculatorResultDisplayed = true;
      calculatorErrorDisplayed = false;
    } catch {
      calculatorExpression = "";
      calculatorResultDisplayed = true;
      calculatorErrorDisplayed = true;
    }
    renderCalculatorDisplay();
    return;
  }

  if (calculatorErrorDisplayed) clearCalculator();
  if (calculatorResultDisplayed && (/^\d$/.test(key) || key === ".")) {
    calculatorExpression = "";
  }
  calculatorResultDisplayed = false;
  calculatorErrorDisplayed = false;

  if (/^\d$/.test(key)) {
    if (calculatorExpression.endsWith(")")) calculatorExpression += "*";
    calculatorExpression += key;
  } else if (key === ".") {
    if (calculatorExpression.endsWith(")")) {
      calculatorExpression += "*0.";
    } else if (/[+\-*/]$/.test(calculatorExpression) || !calculatorExpression) {
      calculatorExpression += "0.";
    } else {
      const currentNumber = calculatorExpression.match(/(\d*\.?\d*)$/)?.[1] || "";
      if (!currentNumber.includes(".")) calculatorExpression += ".";
    }
  } else if (/^[+\-*/]$/.test(key)) {
    if (!calculatorExpression && key !== "-") return;
    if (/[*/]$/.test(calculatorExpression) && /[*/]$/.test(key)) {
      calculatorExpression = calculatorExpression.slice(0, -1) + key;
    } else {
      calculatorExpression += key;
    }
  }
  renderCalculatorDisplay();
}

function evaluateCalculatorExpression(expression) {
  const tokens = expression.match(/\d+(?:\.\d*)?|\.\d+|[()+\-*/]/g) || [];
  if (!tokens.length || tokens.join("") !== expression) throw new Error("Invalid expression");
  let position = 0;

  function parsePrimary() {
    const token = tokens[position++];
    if (token === "(") {
      const value = parseExpression();
      if (tokens[position++] !== ")") throw new Error("Unclosed parenthesis");
      return value;
    }
    if (!token || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) {
      throw new Error("Expected a number");
    }
    return Number(token);
  }

  function parseUnary() {
    if (tokens[position] === "+") {
      position++;
      return parseUnary();
    }
    if (tokens[position] === "-") {
      position++;
      return -parseUnary();
    }
    return parsePrimary();
  }

  function parseTerm() {
    let value = parseUnary();
    while (tokens[position] === "*" || tokens[position] === "/") {
      const operator = tokens[position++];
      const operand = parseUnary();
      if (operator === "/" && operand === 0) throw new Error("Division by zero");
      value = operator === "*" ? value * operand : value / operand;
    }
    return value;
  }

  function parseExpression() {
    let value = parseTerm();
    while (tokens[position] === "+" || tokens[position] === "-") {
      const operator = tokens[position++];
      const operand = parseTerm();
      value = operator === "+" ? value + operand : value - operand;
    }
    return value;
  }

  const result = parseExpression();
  if (position !== tokens.length || !Number.isFinite(result)) {
    throw new Error("Invalid expression");
  }
  return result;
}

function toggleSupport(field) {
  const problem = roundProblems[currentIndex];
  const content = problem?.[field];
  if (typeof content !== "string" || content.trim() === "") return;

  const supportField = SUPPORT_FIELDS.find(item => item.field === field);
  if (!supportField) return;
  const supportButton = document.getElementById(supportField.buttonId);
  if (supportButton.disabled) return;

  const panel = document.getElementById("support-content");
  const isOpen = panel.dataset.field === field && !panel.classList.contains("hidden");
  SUPPORT_FIELDS.forEach(({ buttonId }) => {
    const button = document.getElementById(buttonId);
    button.classList.remove("active");
    button.setAttribute("aria-pressed", "false");
  });

  if (isOpen) {
    panel.textContent = "";
    panel.classList.add("hidden");
    delete panel.dataset.field;
    return;
  }

  panel.textContent = content.trim();
  panel.dataset.field = field;
  panel.classList.remove("hidden");
  supportButton.classList.add("active");
  supportButton.setAttribute("aria-pressed", "true");
}

function handleAnswer(selectedIndex, selectedButton) {
  const problem = roundProblems[currentIndex];
  const buttons = [...document.querySelectorAll(".option-btn")];
  if (buttons[selectedIndex]?.disabled) return;

  const correct = selectedIndex === problem.answer;
  playAnswerSound(correct);
  attemptsForCurrentProblem++;

  if (!correct && attemptsForCurrentProblem === 1) {
    selectedButton.classList.add("incorrect");
    selectedButton.disabled = true;
    document.getElementById("answer-feedback").textContent = "Incorrect. Try one more time.";
    return;
  }

  buttons.forEach(button => button.disabled = true);
  selectedButton.classList.add(correct ? "correct" : "incorrect");
  if (!correct && buttons[problem.answer]) {
    buttons[problem.answer].classList.add("correct");
  }
  document.getElementById("answer-feedback").textContent = correct
    ? ""
    : "Incorrect. The correct answer is shown.";

  const explanationButton = document.getElementById("explanation-btn");
  explanationButton.disabled =
    typeof problem.explanation !== "string" || problem.explanation.trim() === "";

  roundAnswers.push({
    problem,
    selectedIndex,
    correct,
  });
  document.getElementById("next-btn").classList.remove("hidden");
}

document.getElementById("next-btn").addEventListener("click", () => {
  currentIndex++;
  if (currentIndex < roundProblems.length) {
    renderProblem();
  } else {
    showSummary();
  }
});

function showSummary() {
  clearInterval(timerInterval);
  showScreen("summary-screen");

  const correctCount = roundAnswers.filter(answer => answer.correct).length;
  const total = roundProblems.length;
  document.getElementById("score-text").textContent = `${correctCount}/${total}`;
  document.getElementById("summary-stats").innerHTML =
    `<p>Accuracy: ${total ? Math.round((correctCount / total) * 100) : 0}%</p>` +
    `<p>Time: ${formatElapsed(elapsedSeconds)}</p>` +
    `<p>Round ${currentRound} of ${totalRounds}</p>`;

  const nextRoundButton = document.getElementById("next-round-btn");
  const playAgainButton = document.getElementById("play-again-btn");
  if (currentRound < totalRounds) {
    nextRoundButton.classList.remove("hidden");
    playAgainButton.classList.add("hidden");
  } else {
    nextRoundButton.classList.add("hidden");
    playAgainButton.classList.remove("hidden");
  }
  saveCurrentSession();
}

document.getElementById("next-round-btn").addEventListener("click", () => {
  currentRound++;
  const requestedCount = Math.min(allProblems.length, Math.max(1,
    Number.parseInt(document.getElementById("problem-count").value, 10) || 10));
  stateStartRound(shuffle(allProblems).slice(0, requestedCount));
});

document.getElementById("play-again-btn").addEventListener("click", () => {
  document.getElementById("start-test").click();
});

document.getElementById("new-training-btn").addEventListener("click", () => {
  clearInterval(timerInterval);
  showScreen("setup-screen");
});

document.getElementById("clear-history-btn").addEventListener("click", () => {
  if (!confirm("Clear all saved test history for this account? This cannot be undone.")) return;

  const users = loadUsers();
  users[currentUser].history = [];
  saveUsers(users);
  renderHistory();
});

document.getElementById("review-btn").addEventListener("click", () => {
  showScreen("review-screen");
  renderReview(document.getElementById("review-list"), roundAnswers);
});

document.getElementById("back-summary-btn").addEventListener("click", () => showScreen("summary-screen"));
document.getElementById("back-history-btn").addEventListener("click", () => {
  showScreen(historyDetailReturnScreen);
});
document.getElementById("back-error-summary-btn").addEventListener("click", () => {
  showScreen("setup-screen");
});
document.getElementById("back-problem-set-review-btn").addEventListener("click", () => {
  showScreen("setup-screen");
});

function renderReview(container, answers, showUserAnswers = true) {
  container.innerHTML = "";
  answers.forEach((answer, index) => {
    const problem = answer.problem;
    const item = document.createElement("article");
    const status = showUserAnswers ? (answer.correct ? "Correct" : "Incorrect") : "Problem";
    item.className = `review-item ${showUserAnswers ? (answer.correct ? "correct" : "incorrect") : ""}`;
    item.innerHTML = `
      <div class="status">${status}</div>
      <h3>${answer.problemId ?? index + 1}. ${problem.question || problem.text || ""}</h3>
      <div class="explanation"><strong>Explanation:</strong> ${problem.explanation || "No explanation provided."}</div>
    `;
    const problemImage = createProblemImage(problem);
    const heading = item.querySelector("h3");
    const reviewAnswers = [];
    if (showUserAnswers) {
      reviewAnswers.push(
        createReviewOption("Your answer:", problem.options?.[answer.selectedIndex], answer.selectedIndex, "No answer")
      );
      reviewAnswers.push(
        createReviewOption("Correct answer:", problem.options?.[problem.answer], problem.answer, "Unavailable")
      );
    } else {
      problem.options?.forEach((option, optionIndex) => {
        const label = `${String.fromCharCode(65 + optionIndex)}${optionIndex === problem.answer ? " (Correct)" : ""}:`;
        reviewAnswers.push(createReviewOption(label, option, optionIndex, "Unavailable"));
      });
    }
    heading.after(...reviewAnswers);
    if (problemImage) heading.after(problemImage);
    container.appendChild(item);
  });
}

function createReviewOption(labelText, option, index, fallbackText) {
  const paragraph = document.createElement("p");
  const label = document.createElement("strong");
  label.textContent = labelText;
  const content = document.createElement("span");
  content.className = "review-option-content";
  if (option === undefined || option === null) content.textContent = fallbackText;
  else appendOptionContent(content, option, index);
  paragraph.append(label, document.createTextNode(" "), content);
  return paragraph;
}

function appendOptionContent(container, option, index) {
  if (typeof option === "string") {
    container.textContent = option;
    return;
  }

  if (typeof option.text === "string" && option.text.trim()) {
    const text = document.createElement("span");
    text.textContent = option.text;
    container.appendChild(text);
  }
  const optionImage = createProblemImage(option, `Option ${index + 1} image`);
  if (optionImage) {
    optionImage.classList.add("option-image");
    container.appendChild(optionImage);
  }
}

function createProblemImage(problem, fallbackAlt) {
  if (typeof problem.image !== "string" || !problem.image.trim()) return null;

  const image = document.createElement("img");
  const imagePath = problem.image.trim();
  const imageSource = imagePath.startsWith("/") && !imagePath.startsWith("//")
    ? imagePath.slice(1)
    : imagePath;
  image.className = "problem-image";
  image.alt = typeof problem.image_alt === "string" && problem.image_alt.trim()
    ? problem.image_alt.trim()
    : fallbackAlt || `Illustration for problem ${problem.problemId ?? problem.id ?? ""}`;
  image.src = imageSource;
  image.addEventListener("error", () => {
    const message = document.createElement("p");
    message.className = "problem-image-error";
    message.setAttribute("role", "status");
    message.textContent = `Unable to load problem image: ${imagePath}`;
    image.replaceWith(message);
  }, { once: true });
  return image;
}

function saveCurrentSession() {
  const correctCount = roundAnswers.filter(answer => answer.correct).length;
  const session = {
    date: new Date().toISOString(),
    round: currentRound,
    totalRounds,
    sets: selectedSetEntries.map(set => set.displayName),
    score: `${correctCount}/${roundAnswers.length}`,
    accuracy: roundAnswers.length ? Math.round((correctCount / roundAnswers.length) * 100) : 0,
    elapsedSeconds,
    answers: roundAnswers.map(answer => ({
      question: answer.problem.question || answer.problem.text || "",
      options: answer.problem.options || [],
      selectedIndex: answer.selectedIndex,
      correctIndex: answer.problem.answer,
      correct: answer.correct,
      problemId: answer.problem.problemId ?? answer.problem.id ?? null,
      problemSetId: answer.problem.problemSetId || null,
      problemSetName: answer.problem.problemSetName || null,
      image: answer.problem.image || null,
      image_alt: answer.problem.image_alt || null,
      explanation: answer.problem.explanation || "",
    })),
  };
  saveHistorySession(session);
}

function renderHistory() {
  if (!currentUser) return;
  const history = getUser(currentUser)?.history || [];
  const summary = document.getElementById("history-summary");
  const list = document.getElementById("history-list");
  const wrongAnswers = getWrongAnswers(history);
  selectedWrongAnswers.clear();

  if (history.length === 0) {
    summary.textContent = "No completed tests yet.";
    list.textContent = "No history yet.";
    return;
  }

  const average = Math.round(history.reduce((sum, session) => sum + (session.accuracy || 0), 0) / history.length);
  summary.innerHTML = `
    <p><strong>${history.length}</strong> completed rounds</p>
    <p><strong>${average}%</strong> average accuracy</p>
  `;

  list.innerHTML = "";
  const errorSummaryEntry = document.createElement("article");
  errorSummaryEntry.className = "history-entry error-summary-entry";
  const errorSummaryButton = document.createElement("button");
  errorSummaryButton.type = "button";
  errorSummaryButton.className = "history-item";
  const errorSummaryTitle = document.createElement("strong");
  errorSummaryTitle.textContent = "Error summary";
  const errorSummaryCount = document.createElement("span");
  errorSummaryCount.textContent = `${wrongAnswers.length} incorrect problem${wrongAnswers.length === 1 ? "" : "s"}`;
  const errorSummaryDetails = document.createElement("small");
  errorSummaryDetails.className = "history-item-details";
  errorSummaryDetails.textContent = "Review and manage incorrect answers from all past tests";
  errorSummaryButton.append(errorSummaryTitle, errorSummaryCount, errorSummaryDetails);
  errorSummaryButton.addEventListener("click", openErrorSummary);
  errorSummaryEntry.appendChild(errorSummaryButton);
  list.appendChild(errorSummaryEntry);

  history.slice(0, 20).forEach((session, index) => {
    const entry = document.createElement("article");
    entry.className = "history-entry";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "history-item";
    const date = new Date(session.date).toLocaleString();
    const values = [
      session.score || "0/0",
      `${session.accuracy || 0}% accuracy`,
      formatElapsed(session.elapsedSeconds || 0),
      date,
    ];
    values.forEach((value, valueIndex) => {
      const element = document.createElement(valueIndex === 3 ? "small" : "span");
      if (valueIndex === 0) {
        const score = document.createElement("strong");
        score.textContent = value;
        element.appendChild(score);
      } else {
        element.textContent = value;
      }
      button.appendChild(element);
    });
    const details = document.createElement("small");
    details.className = "history-item-details";
    details.textContent = getSessionConfiguration(session);
    button.appendChild(details);
    button.addEventListener("click", () => showHistoryDetail(history, index));
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "delete-button";
    deleteButton.textContent = "Delete test";
    deleteButton.addEventListener("click", () => deleteHistorySession(index));
    entry.append(button, deleteButton);
    list.appendChild(entry);
  });
}

function getWrongAnswers(history) {
  const wrongAnswers = [];
  history.forEach((session, sessionIndex) => {
    (session.answers || []).forEach((answer, answerIndex) => {
      if (!answer.correct) wrongAnswers.push({ session, sessionIndex, answer, answerIndex });
    });
  });
  return wrongAnswers;
}

function openErrorSummary() {
  const history = getUser(currentUser)?.history || [];
  selectedWrongAnswers.clear();
  showScreen("error-summary-screen");
  renderErrorSummary(
    document.getElementById("error-summary-detail-list"),
    getWrongAnswers(history)
  );
}

function getSessionConfiguration(session) {
  const answers = session.answers || [];
  const sets = [...new Set(answers.map(answer => answer.problemSetName).filter(Boolean))];
  const problems = answers.map(answer => {
    const setName = answer.problemSetName || answer.problemSetId;
    const id = answer.problemId;
    return `${setName || "Problem set unavailable"} · Problem ${id ?? "ID unavailable"}`;
  });
  const setSummary = sets.length > 0
    ? sets.join(", ")
    : (session.sets || []).join(", ") || "Problem set unavailable";
  return `Problem set${sets.length === 1 ? "" : "s"}: ${setSummary} · Problems: ${
    problems.length > 0 ? problems.join(", ") : "IDs unavailable"
  }`;
}

function renderErrorSummary(container, wrongAnswers) {
  container.replaceChildren();
  const heading = document.createElement("div");
  heading.className = "error-summary-heading";
  const title = document.createElement("h3");
  title.textContent = `Incorrect problems (${wrongAnswers.length})`;
  heading.appendChild(title);

  if (wrongAnswers.length > 0) {
    const selectAllLabel = document.createElement("label");
    const selectAll = document.createElement("input");
    selectAll.type = "checkbox";
    selectAll.setAttribute("aria-label", "Select all incorrect problems");
    selectAll.addEventListener("change", () => {
      container.querySelectorAll(".wrong-answer-checkbox").forEach(checkbox => {
        checkbox.checked = selectAll.checked;
        if (selectAll.checked) selectedWrongAnswers.add(checkbox.value);
        else selectedWrongAnswers.delete(checkbox.value);
      });
      updateDeleteSelectedButton(container);
    });
    selectAllLabel.append(selectAll, document.createTextNode("Select all"));
    const deleteSelected = document.createElement("button");
    deleteSelected.type = "button";
    deleteSelected.className = "delete-button";
    deleteSelected.textContent = "Delete selected";
    deleteSelected.disabled = true;
    deleteSelected.addEventListener("click", () => {
      const selectedEntries = wrongAnswers.filter(({ sessionIndex, answerIndex }) =>
        selectedWrongAnswers.has(`${sessionIndex}:${answerIndex}`)
      );
      if (selectedEntries.length > 0) deleteWrongAnswers(selectedEntries);
    });
    heading.append(selectAllLabel, deleteSelected);
  }
  container.appendChild(heading);

  if (wrongAnswers.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "No incorrect problems in past tests.";
    container.appendChild(empty);
    return;
  }

  const items = document.createElement("div");
  items.className = "error-summary-items";
  wrongAnswers.forEach(({ session, sessionIndex, answer, answerIndex }) => {
    const item = document.createElement("div");
    item.className = "error-summary-item";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "wrong-answer-checkbox";
    checkbox.value = `${sessionIndex}:${answerIndex}`;
    const setName = answer.problemSetName || answer.problemSetId || "Problem set unavailable";
    const problemId = answer.problemId ?? "ID unavailable";
    const date = new Date(session.date).toLocaleString();
    checkbox.setAttribute(
      "aria-label",
      `Select ${setName} problem ${problemId} from ${date}`
    );
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) selectedWrongAnswers.add(checkbox.value);
      else selectedWrongAnswers.delete(checkbox.value);
      updateDeleteSelectedButton(container);
    });
    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.className = "error-summary-open";
    const details = document.createElement("span");
    details.textContent = `${date} · ${setName} · Problem ${problemId}`;
    const question = document.createElement("small");
    question.textContent = answer.question || "Question text unavailable";
    openButton.append(details, question);
    openButton.addEventListener("click", () => showHistoryAnswer(answer));
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "delete-button";
    deleteButton.textContent = "Delete problem";
    deleteButton.addEventListener("click", () =>
      deleteWrongAnswers([{ session, sessionIndex, answer, answerIndex }])
    );
    item.append(checkbox, openButton, deleteButton);
    items.appendChild(item);
  });
  container.appendChild(items);
}

function updateDeleteSelectedButton(container) {
  const button = container.querySelector(".error-summary-heading .delete-button");
  if (button) button.disabled = selectedWrongAnswers.size === 0;
}

function deleteWrongAnswers(entries) {
  if (!confirm(`Delete ${entries.length} incorrect problem${entries.length === 1 ? "" : "s"} from saved history?`)) {
    return;
  }
  const users = loadUsers();
  const history = users[currentUser].history;
  const bySession = new Map();
  entries.forEach(({ sessionIndex, answerIndex }) => {
    if (!bySession.has(sessionIndex)) bySession.set(sessionIndex, []);
    bySession.get(sessionIndex).push(answerIndex);
  });
  bySession.forEach((answerIndexes, sessionIndex) => {
    const session = history[sessionIndex];
    answerIndexes.sort((a, b) => b - a).forEach(answerIndex => session.answers.splice(answerIndex, 1));
    const correctCount = session.answers.filter(answer => answer.correct).length;
    session.score = `${correctCount}/${session.answers.length}`;
    session.accuracy = session.answers.length
      ? Math.round((correctCount / session.answers.length) * 100)
      : 0;
  });
  saveUsers(users);
  renderHistory();
  if (!document.getElementById("error-summary-screen").classList.contains("hidden")) {
    openErrorSummary();
  }
}

function deleteHistorySession(index) {
  if (!confirm("Delete this saved test and all of its answers? This cannot be undone.")) return;
  const users = loadUsers();
  users[currentUser].history.splice(index, 1);
  saveUsers(users);
  renderHistory();
}

function showHistoryDetail(history, index) {
  const session = history[index];
  historyDetailReturnScreen = "setup-screen";
  document.getElementById("back-history-btn").textContent = "Back to setup";
  document.getElementById("history-detail-heading").textContent = "Saved test review";
  const answers = (session.answers || []).map(answer => ({
    problem: {
      question: answer.question,
      options: answer.options,
      answer: answer.correctIndex,
      explanation: answer.explanation,
      image: answer.image,
      image_alt: answer.image_alt,
    },
    selectedIndex: answer.selectedIndex,
    correct: answer.correct,
    problemId: answer.problemId,
  }));
  showScreen("history-detail-screen");
  renderReview(document.getElementById("history-detail-list"), answers);
}

function showHistoryAnswer(answer) {
  historyDetailReturnScreen = "error-summary-screen";
  document.getElementById("back-history-btn").textContent = "Back to error summary";
  document.getElementById("history-detail-heading").textContent = "Incorrect problem review";
  showScreen("history-detail-screen");
  renderReview(document.getElementById("history-detail-list"), [{
    problem: {
      question: answer.question,
      options: answer.options,
      answer: answer.correctIndex,
      explanation: answer.explanation,
      image: answer.image,
      image_alt: answer.image_alt,
    },
    selectedIndex: answer.selectedIndex,
    correct: answer.correct,
    problemId: answer.problemId,
  }]);
}

window.addEventListener("DOMContentLoaded", () => {
  initAuth().catch(error => {
    showAuthError(`Unable to start the app: ${error.message}`);
  });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
});
