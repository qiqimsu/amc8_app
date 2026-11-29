/**
 * AMC 8 Trainer Pro - Core Logic
 * Handles: Set Loading -> Test Config -> Round Management -> Summary -> Review
 */

let state = {
    selectedSet: null,
    allProblems: [],
    currentRound: 1,
    totalRounds: 1,
    problemsPerRound: 10,
    roundProblems: [],
    currentIndex: 0,
    userAnswers: [], // Stores { problem, selectedIdx, isCorrect }
};

// --- 1. Initialization & Navigation ---

window.onload = async () => {
    // Register Service Worker for PWA
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('sw.js').catch(err => console.log("SW failed", err));
    }
    await initSetSelection();
};

async function initSetSelection() {
    try {
        const response = await fetch('data/index.json');
        const sets = await response.json();
        const list = document.getElementById('set-list');
        
        sets.forEach(set => {
            const card = document.createElement('div');
            card.className = 'card set-card';
            card.style.cursor = 'pointer';
            card.innerHTML = `<h3>${set.displayName}</h3><p>${set.description}</p>`;
            card.onclick = () => selectSet(set);
            list.appendChild(card);
        });
    } catch (e) {
        alert("Error loading problem sets. Please check your data folder.");
    }
}

function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
    document.getElementById(id).classList.remove('hidden');
}

async function selectSet(set) {
    state.selectedSet = set;
    try {
        const resp = await fetch(set.filePath);
        state.allProblems = await resp.json();
        showScreen('setup-screen');
    } catch (e) {
        alert("Failed to load the problem file.");
    }
}

// --- 2. Test Configuration ---

document.getElementById('btn-start-test').onclick = () => {
    const roundsInput = document.getElementById('input-rounds').value;
    const perRoundInput = document.getElementById('input-per-round').value;

    const requestedRounds = Number.parseInt(roundsInput, 10);
    const requestedProblems = Number.parseInt(perRoundInput, 10);
    state.totalRounds = Math.min(10, Math.max(1, Number.isFinite(requestedRounds) ? requestedRounds : 1));
    state.problemsPerRound = Math.min(
        state.allProblems.length,
        Math.max(1, Number.isFinite(requestedProblems) ? requestedProblems : 10)
    );
    state.currentRound = 1;

    startRound();
};

// --- 3. Quiz Logic ---

function startRound() {
    // Shuffle all problems and pick a slice for this specific round
    const shuffled = [...state.allProblems].sort(() => 0.5 - Math.random());
    state.roundProblems = shuffled.slice(0, state.problemsPerRound);
    state.currentIndex = 0;
    state.userAnswers = []; // Reset answers for the new round
    
    showScreen('quiz-screen');
    loadProblem();
}

function loadProblem() {
    const prob = state.roundProblems[state.currentIndex];
    
    // Update Header
    document.getElementById('round-indicator').innerText = `Round ${state.currentRound}/${state.totalRounds}`;
    document.getElementById('progress-indicator').innerText = `Problem ${state.currentIndex + 1}/${state.roundProblems.length}`;
    
    // Update Question
    document.getElementById('q-type').innerText = prob.type;
    document.getElementById('q-text').innerText = prob.question;
    
    // Render Options
    const optionsList = document.getElementById('options-list');
    optionsList.innerHTML = '';
    
    prob.options.forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.className = 'option-btn';
        btn.innerText = opt;
        btn.onclick = () => handleAnswer(idx, btn);
        optionsList.appendChild(btn);
    });

    document.getElementById('btn-next').classList.add('hidden');
}

function handleAnswer(selectedIdx, btn) {
    const prob = state.roundProblems[state.currentIndex];
    const isCorrect = selectedIdx === prob.answer;
    
    // Disable all buttons to prevent multiple clicks
    const allBtns = document.querySelectorAll('.option-btn');
    allBtns.forEach(b => b.disabled = true);

    // Visual Feedback
    if (isCorrect) {
        btn.classList.add('correct');
    } else {
        btn.classList.add('incorrect');
        // Highlight the correct one
        allBtns[prob.answer].classList.add('correct');
    }

    // Store result for the review phase
    state.userAnswers.push({
        problem: prob,
        selectedIdx: selectedIdx,
        isCorrect: isCorrect
    });

    document.getElementById('btn-next').classList.remove('hidden');
}

document.getElementById('btn-next').onclick = () => {
    state.currentIndex++;
    if (state.currentIndex < state.roundProblems.length) {
        loadProblem();
    } else {
        showSummary();
    }
};

// --- 4. Summary & Review ---

function showSummary() {
    showScreen('summary-screen');
    
    const correctCount = state.userAnswers.filter(a => a.isCorrect).length;
    const total = state.roundProblems.length;
    
    document.getElementById('score-text').innerText = `${correctCount}/${total}`;
    document.getElementById('summary-stats').innerHTML = `
        <p>Accuracy: ${Math.round((correctCount/total)*100)}%</p>
        <p>Round ${state.currentRound} complete!</p>
    `;

    // Configure buttons based on whether more rounds exist
    const nextBtn = document.getElementById('btn-next-round');
    if (state.currentRound < state.totalRounds) {
        nextBtn.innerText = "Start Next Round";
        nextBtn.onclick = () => {
            state.currentRound++;
            startRound();
        };
    } else {
        nextBtn.innerText = "Finish All Training";
        nextBtn.onclick = () => {
            alert("Training Complete! Great job.");
            location.reload(); // Reset app
        };
    }

    document.getElementById('btn-review').onclick = showReview;
}

function showReview() {
    showScreen('review-screen');
    const list = document.getElementById('review-list');
    list.innerHTML = '';

    state.userAnswers.forEach((ans, idx) => {
        const item = document.createElement('div');
        item.className = `review-item ${ans.isCorrect ? 'correct' : 'incorrect'}`;
        
        item.innerHTML = `
            <div class="status">${ans.isCorrect ? '✅ Correct' : '❌ Incorrect'}</div>
            <div class="q-text">${idx + 1}. ${ans.problem.question}</div>
            <div class="user-ans">Your answer: ${ans.problem.options[ans.selectedIdx]}</div>
            <div class="correct-ans">Correct answer: ${ans.problem.options[ans.problem.answer]}</div>
            <div class="explanation">
                <strong>Explanation:</strong> ${ans.problem.explanation}
            </div>
        `;
        list.appendChild(item);
    });
}