let allAvailableSets = [];
let currentProblems = [];
let currentQuestionIndex = 0;
let score = 0;
let timerInterval;
let secondsElapsed = 0;

window.onload = async () => {
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('sw.js');
    }
    try {
        const response = await fetch(`data/index.json?updated=${Date.now()}`, {
            cache: 'no-store'
        });
        allAvailableSets = await response.json();
        renderSetList();
    } catch (err) {
        alert("Error loading problem manifest.");
    }
    document.getElementById('username').value = localStorage.getItem('math_user') || '';
};

function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
    document.getElementById(`screen-${screenId}`).classList.remove('hidden');
}

function saveProfile() {
    const name = document.getElementById('username').value;
    localStorage.setItem('math_user', name);
    alert('Profile saved!');
}

function renderSetList() {
    const listContainer = document.getElementById('set-selection-list');
    listContainer.innerHTML = '';
    allAvailableSets.forEach(set => {
        const div = document.createElement('div');
        div.className = 'set-item';
        div.innerHTML = `
            <input type="checkbox" id="set-${set.setId}" value="${set.filePath}">
            <label for="set-${set.setId}" class="set-info">
                <strong>${set.displayName}</strong>
                <small>${set.description}</small>
            </label>
        `;
        div.onclick = (e) => {
            if(e.target !== document.querySelector(`#set-${set.setId}`)) {
                const cb = document.getElementById(`set-${set.setId}`);
                cb.checked = !cb.checked;
            }
        };
        listContainer.appendChild(div);
    });
}

async function prepareCombinedQuiz() {
    const checkboxes = document.querySelectorAll('#set-selection-list input:checked');
    if (checkboxes.length === 0) {
        alert("Please select at least one set!");
        return;
    }

    const paths = Array.from(checkboxes).map(cb => cb.value);
    try {
        const results = await Promise.all(paths.map(path =>
            fetch(`${path}?updated=${Date.now()}`, { cache: 'no-store' }).then(res => res.json())
        ));
        let combined = results.flat();

        if (document.getElementById('shuffle-problems').checked) {
            combined = shuffleArray(combined);
        }

        currentProblems = combined;
        startQuiz();
    } catch (err) {
        alert("Error loading problem sets.");
    }
}

function shuffleArray(array) {
    let shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

function startQuiz() {
    currentQuestionIndex = 0;
    score = 0;
    secondsElapsed = 0;
    showScreen('quiz');
    startTimer();
    loadQuestion();
}

function startTimer() {
    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
        secondsElapsed++;
        const mins = Math.floor(secondsElapsed / 60).toString().padStart(2, '0');
        const secs = (secondsElapsed % 60).toString().padStart(2, '0');
        document.getElementById('timer').innerText = `${mins}:${secs}`;
    }, 1000);
}

function loadQuestion() {
    const q = currentProblems[currentQuestionIndex];
    document.getElementById('progress').innerText = `Question ${currentQuestionIndex + 1}/${currentProblems.length}`;
    document.getElementById('question-text').innerText = q.question;
    
    const grid = document.getElementById('options-grid');
    grid.innerHTML = '';
    q.options.forEach((opt, index) => {
        const btn = document.createElement('button');
        btn.className = 'option-btn';
        btn.innerText = opt;
        btn.onclick = () => checkAnswer(index, btn);
        grid.appendChild(btn);
    });

    document.getElementById('explanation-box').classList.add('hidden');
    document.getElementById('next-btn').classList.add('hidden');
}

function checkAnswer(selectedIndex, btn) {
    const q = currentProblems[currentQuestionIndex];
    const allBtns = document.querySelectorAll('.option-btn');
    allBtns.forEach(b => b.disabled = true);

    if (selectedIndex === q.answer) {
        btn.classList.add('correct');
        score++;
    } else {
        btn.classList.add('wrong');
        allBtns[q.answer].classList.add('correct');
    }
    
    document.getElementById('explanation-text').innerText = q.explanation;
    document.getElementById('explanation-box').classList.remove('hidden');
    document.getElementById('next-btn').classList.remove('hidden');
}

function nextQuestion() {
    currentQuestionIndex++;
    if (currentQuestionIndex < currentProblems.length) {
        loadQuestion();
    } else {
        endQuiz();
    }
}

function endQuiz() {
    clearInterval(timerInterval);
    const finalTime = document.getElementById('timer').innerText;
    const history = JSON.parse(localStorage.getItem('math_history') || '[]');
    history.push({
        date: new Date().toLocaleDateString(),
        score: `${score}/${currentProblems.length}`,
        time: finalTime
    });
    localStorage.setItem('math_history', JSON.stringify(history));
    alert(`Quiz Complete!\nScore: ${score}/${currentProblems.length}\nTime: ${finalTime}`);
    showScreen('home');
}

function showHistory() {
    showScreen('history');
    const list = document.getElementById('history-list');
    const history = JSON.parse(localStorage.getItem('math_history') || '[]');
    list.innerHTML = history.length ? '' : '<p style="text-align:center; color:gray;">No records yet.</p>';
    history.slice().reverse().forEach(item => {
        list.innerHTML += `<div class="history-item"><div><strong>${item.date}</strong><br><small>${item.time}</small></div><div style="color:var(--primary); font-weight:bold;">${item.score}</div></div>`;
    });
}