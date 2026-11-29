/* ==============================================================
   1️⃣  AUTH & PROGRESS (LOCAL STORAGE ONLY)
   ============================================================== */

/* ----------  Helpers ---------- */
const USERS_KEY = 'amc8_users';   // key in localStorage

// Simple SHA‑256 hash (Web Crypto API)
async function hashPassword(password) {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function loadUsers() {
  const json = localStorage.getItem(USERS_KEY);
  return json ? JSON.parse(json) : {};
}

function saveUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

/* ----------  Sign‑Up / Sign‑In ---------- */
async function signUp(email, password) {
  const users = loadUsers();
  if (users[email]) throw new Error('User already exists');

  const pwdHash = await hashPassword(password);
  users[email] = { pwdHash, progress: {} };
  saveUsers(users);
  return { email };
}

async function signIn(email, password) {
  const users = loadUsers();
  const user = users[email];
  if (!user) throw new Error('User not found');

  const pwdHash = await hashPassword(password);
  if (pwdHash !== user.pwdHash) throw new Error('Wrong password');

  return { email };
}

/* ----------  Password Reset ---------- */
async function resetPassword(email, newPassword) {
  const users = loadUsers();
  const user = users[email];
  if (!user) throw new Error('User not found');

  const newHash = await hashPassword(newPassword);
  user.pwdHash = newHash;
  saveUsers(users);
  return { email };
}

/* ----------  Progress ---------- */
function loadProgress(email) {
  const users = loadUsers();
  return users[email]?.progress || {};
}

function saveProgress(email, progress) {
  const users = loadUsers();
  if (!users[email]) throw new Error('User not found');
  users[email].progress = progress;
  saveUsers(users);
}

/* ==============================================================
   2️⃣  UI HANDLERS
   ============================================================== */

let currentUser = null;

// Login / Sign‑up button
document.getElementById('login-btn').onclick = async () => {
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  try {
    currentUser = await signIn(email, password);
  } catch (e) {
    try {
      currentUser = await signUp(email, password);
    } catch (e2) {
      document.getElementById('login-msg').textContent = e2.message;
      return;
    }
  }
  document.getElementById('login-modal').classList.add('hidden');
  loadUserProgress();   // start the app
};

// Forgot‑password flow
document.getElementById('forgot-link').onclick = async () => {
  const email = prompt('Enter your email to reset password:');
  if (!email) return;

  const users = loadUsers();
  if (!users[email]) {
    alert('No account found with that email.');
    return;
  }

  const newPassword = prompt('Enter a new password:');
  if (!newPassword) return;

  const confirmPassword = prompt('Confirm new password:');
  if (newPassword !== confirmPassword) {
    alert('Passwords do not match.');
    return;
  }

  try {
    await resetPassword(email, newPassword);
    alert('Password reset successful! You can now log in with the new password.');
  } catch (e) {
    alert('Error resetting password: ' + e.message);
  }
};

/* ==============================================================
   3️⃣  QUIZ LOGIC (minimal example – replace with your own)
   ============================================================== */

function loadUserProgress() {
  const progress = loadProgress(currentUser.email);
  // Example: show last set if you want to resume
  console.log('Loaded progress:', progress);
  // You can now call startQuiz() with the selected sets
}

// Set selector
document.getElementById('start-quiz').onclick = async () => {
  const questions = await loadSelectedSets();
  startQuiz(questions);
  document.getElementById('set-selector').classList.add('hidden');
  document.getElementById('quiz-container').classList.remove('hidden');
};

// Load selected sets (shuffle)
async function loadSelectedSets() {
  const checkboxes = document.querySelectorAll('#set-selector input[type=checkbox]:checked');
  const allQuestions = [];
  for (const cb of checkboxes) {
    const data = await fetch(`data/sets/${cb.value}`).then(r => r.json());
    allQuestions.push(...data.questions); // adjust if your JSON structure differs
  }
  // shuffle
  for (let i = allQuestions.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [allQuestions[i], allQuestions[j]] = [allQuestions[j], allQuestions[i]];
  }
  return allQuestions;
}

// --- Minimal quiz skeleton (replace with your real logic) ---
let currentQuestionIndex = 0;
let score = 0;
let questions = [];

function startQuiz(qs) {
  questions = qs;
  currentQuestionIndex = 0;
  score = 0;
  showQuestion();
  startTimer(60); // 60‑second timer
}

function showQuestion() {
  const q = questions[currentQuestionIndex];
  const area = document.getElementById('question-area');
  area.innerHTML = `
    <p>${q.text}</p>
    ${q.options.map((opt, i) => `<label><input type="radio" name="ans" value="${i}"> ${opt}</label>`).join('')}
    <button class="hint-btn">Hint</button>
    <div class="hint" style="display:none;">${q.hint || ''}</div>
  `;
}

document.addEventListener('click', e => {
  if (e.target.classList.contains('hint-btn')) {
    const hintDiv = e.target.nextElementSibling;
    hintDiv.style.display = hintDiv.style.display === 'none' ? 'block' : 'none';
  }
});

document.getElementById('next-btn').onclick = () => {
  const selected = document.querySelector('input[name=ans]:checked');
  if (!selected) {
    alert('Please select an answer.');
    return;
  }
  const ans = parseInt(selected.value, 10);
  if (ans === questions[currentQuestionIndex].answer) score++;
  currentQuestionIndex++;
  if (currentQuestionIndex < questions.length) {
    showQuestion();
  } else {
    finishQuiz();
  }
};

function finishQuiz() {
  clearInterval(timerInterval);
  document.getElementById('final-score').textContent = score;
  document.getElementById('post-quiz').classList.remove('hidden');
  document.getElementById('quiz-container').classList.add('hidden');

  // Save progress
  const progress = loadProgress(currentUser.email);
  progress.lastScore = score;
  progress.lastSet = questions.map(q => q.id || q.text); // adjust as needed
  progress.history = progress.history || [];
  progress.history.push({ date: Date.now(), score });
  saveProgress(currentUser.email, progress);
}

document.getElementById('play-again').onclick = () => {
  document.getElementById('post-quiz').classList.add('hidden');
  document.getElementById('quiz-container').classList.remove('hidden');
  // Optionally let user pick sets again
  document.getElementById('set-selector').classList.remove('hidden');
};

function startTimer(duration) {
  let time = duration;
  document.getElementById('timer').classList.remove('hidden');
  document.getElementById('time').textContent = time;
  timerInterval = setInterval(() => {
    time--;
    document.getElementById('time').textContent = time;
    if (time <= 0) {
      clearInterval(timerInterval);
      finishQuiz(); // auto‑submit
    }
  }, 1000);
}