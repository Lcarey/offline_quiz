/**
 * SciQuiz — Progressive Web App Engine
 * Built for 100% offline usage on iPadOS and modern browsers.
 */

(() => {
  'use strict';

  // ================= 1. STATE & STORAGE =================
  const STATE = {
    soundEnabled: localStorage.getItem('sciquiz_sound') !== 'false',
    quizzes: [],
    customQuizzes: JSON.parse(localStorage.getItem('sciquiz_custom') || '[]'),
    scores: JSON.parse(localStorage.getItem('sciquiz_scores') || '{}'),
    
    currentQuiz: null,
    activeBook: null,
    activeChapter: null,
    currentQuestionIndex: 0,
    currentScore: 0,
    currentStreak: 0,
    maxStreak: 0,
    answeredQuestions: [], // { question, userAns, isCorrect, correctAns }
    isAnswered: false,
    audioCtx: null
  };

  // Pre-bundled fallback quizzes in case fetch fails before SW caches
  const EMBEDDED_INDEX = [
    {
      id: "physics",
      file: "quizzes/physics.json",
      title: "The Cartoon Guide to Physics",
      subtitle: "Motion, Forces, Gravity & Electricity",
      author: "Larry Gonick & Art Huffman",
      icon: "⚡",
      color: "#3B82F6",
      questionCount: 15
    },
    {
      id: "genetics",
      file: "quizzes/genetics.json",
      title: "The Cartoon Guide to Genetics",
      subtitle: "Peas, DNA, Chromosomes & Molecular Biology",
      author: "Larry Gonick & Mark Wheelis",
      icon: "🧬",
      color: "#10B981",
      questionCount: 15
    }
  ];

  // ================= 2. WEB AUDIO SYNTHESIZER (100% OFFLINE) =================
  function initAudio() {
    if (!STATE.audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        STATE.audioCtx = new AudioContext();
      }
    }
    if (STATE.audioCtx && (STATE.audioCtx.state === 'suspended' || STATE.audioCtx.state === 'interrupted')) {
      STATE.audioCtx.resume().catch(() => {});
    }
  }

  function playTone(freq, type, duration, delay = 0, gainLevel = 0.15) {
    if (!STATE.soundEnabled) return;
    initAudio();
    if (!STATE.audioCtx) return;

    const ctx = STATE.audioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);

    gain.gain.setValueAtTime(0.001, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(gainLevel, ctx.currentTime + delay + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration + 0.05);
  }

  const Sound = {
    click: () => {
      playTone(400, 'sine', 0.05, 0, 0.08);
    },
    correct: () => {
      // Cheerful major chord arpeggio
      playTone(523.25, 'triangle', 0.12, 0.00, 0.2); // C5
      playTone(659.25, 'triangle', 0.12, 0.08, 0.2); // E5
      playTone(783.99, 'triangle', 0.18, 0.16, 0.22); // G5
      playTone(1046.50, 'triangle', 0.28, 0.24, 0.25); // C6
    },
    wrong: () => {
      // Soft low boop
      playTone(220, 'sine', 0.18, 0.00, 0.18);
      playTone(185, 'sine', 0.25, 0.14, 0.20);
    },
    fanfare: () => {
      // Victory fanfare
      const notes = [
        [523.25, 0.12, 0.00],
        [659.25, 0.12, 0.12],
        [783.99, 0.12, 0.24],
        [1046.5, 0.40, 0.36]
      ];
      notes.forEach(([freq, dur, delay]) => {
        playTone(freq, 'triangle', dur, delay, 0.25);
      });
    }
  };

  // ================= 3. CANVAS CONFETTI CELEBRATION =================
  const Confetti = {
    canvas: document.getElementById('confettiCanvas'),
    ctx: null,
    particles: [],
    animationId: null,

    init() {
      this.ctx = this.canvas.getContext('2d');
      this.resize();
      window.addEventListener('resize', () => this.resize());
    },

    resize() {
      this.canvas.width = window.innerWidth * window.devicePixelRatio;
      this.canvas.height = window.innerHeight * window.devicePixelRatio;
      if (this.ctx) {
        this.ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
      }
    },

    start() {
      this.resize();
      this.particles = [];
      const colors = ['#6366F1', '#EC4899', '#F59E0B', '#10B981', '#38BDF8', '#F43F5E'];
      const count = 90;

      for (let i = 0; i < count; i++) {
        this.particles.push({
          x: window.innerWidth * (0.3 + Math.random() * 0.4),
          y: window.innerHeight * 0.7,
          vx: (Math.random() - 0.5) * 18,
          vy: - (Math.random() * 18 + 12),
          color: colors[Math.floor(Math.random() * colors.length)],
          size: Math.random() * 8 + 6,
          rotation: Math.random() * 360,
          rotationSpeed: (Math.random() - 0.5) * 12,
          opacity: 1
        });
      }

      if (this.animationId) cancelAnimationFrame(this.animationId);
      this.animate();
    },

    animate() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.ctx.clearRect(0, 0, w, h);

      let activeCount = 0;
      this.particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.45; // gravity
        p.vx *= 0.985; // air resistance
        p.rotation += p.rotationSpeed;
        p.opacity -= 0.007;

        if (p.opacity > 0 && p.y < h + 50) {
          activeCount++;
          this.ctx.save();
          this.ctx.translate(p.x, p.y);
          this.ctx.rotate((p.rotation * Math.PI) / 180);
          this.ctx.globalAlpha = Math.max(0, p.opacity);
          this.ctx.fillStyle = p.color;
          this.ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 1.5);
          this.ctx.restore();
        }
      });

      if (activeCount > 0) {
        this.animationId = requestAnimationFrame(() => this.animate());
      } else {
        this.ctx.clearRect(0, 0, w, h);
      }
    }
  };

  // ================= 4. STRING NORMALIZATION FOR SHORT ANSWER =================
  function normalizeAnswer(str) {
    if (!str) return '';
    const superMap = {
      '⁰': '^0', '¹': '^1', '²': '^2', '³': '^3', '⁴': '^4',
      '⁵': '^5', '⁶': '^6', '⁷': '^7', '⁸': '^8', '⁹': '^9', '⁻': '^-'
    };
    let s = str.trim().toLowerCase();
    // Normalize unicode minus and superscripts (e.g. m/s² -> m/s^2)
    s = s.replace(/[−–]/g, '-');
    s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]/g, ch => superMap[ch] || ch);
    // Remove leading articles like 'the', 'a', 'an'
    s = s.replace(/^(the|a|an)\s+/, '');
    // Preserve letters, digits, whitespace, '-', and '^'
    s = s.replace(/[^\w\s^-]/g, ' ');
    return s.replace(/\s+/g, ' ').trim();
  }

  function isAnswerMatch(userInput, acceptedList) {
    const cleanUser = normalizeAnswer(userInput);
    if (!cleanUser) return false;

    return acceptedList.some(target => {
      const cleanTarget = normalizeAnswer(target);
      return cleanUser === cleanTarget;
    });
  }

  // ================= 5. DOM ELEMENT REFERENCES =================
  const DOM = {
    viewHub: document.getElementById('viewHub'),
    viewChapters: document.getElementById('viewChapters'),
    viewQuiz: document.getElementById('viewQuiz'),
    viewResults: document.getElementById('viewResults'),

    // Chapter View elements
    chaptersBackBtn: document.getElementById('chaptersBackBtn'),
    quickMixBtn: document.getElementById('quickMixBtn'),
    bookBannerIcon: document.getElementById('bookBannerIcon'),
    bookBannerTitle: document.getElementById('bookBannerTitle'),
    bookBannerSubtitle: document.getElementById('bookBannerSubtitle'),
    bookProgressText: document.getElementById('bookProgressText'),
    chaptersGrid: document.getElementById('chaptersGrid'),
    backToChaptersBtn: document.getElementById('backToChaptersBtn'),

    quizGrid: document.getElementById('quizGrid'),
    headerHomeBtn: document.getElementById('headerHomeBtn'),
    soundToggleBtn: document.getElementById('soundToggleBtn'),
    soundIcon: document.getElementById('soundIcon'),
    guideBtn: document.getElementById('guideBtn'),
    offlineStatusPill: document.getElementById('offlineStatusPill'),

    // Quiz View elements
    quizBackBtn: document.getElementById('quizBackBtn'),
    quizProgressText: document.getElementById('quizProgressText'),
    progressBarFill: document.getElementById('progressBarFill'),
    currentScoreDisplay: document.getElementById('currentScoreDisplay'),
    quizStreakBadge: document.getElementById('quizStreakBadge'),
    streakCount: document.getElementById('streakCount'),
    chapterBadge: document.getElementById('chapterBadge'),
    qTypeBadge: document.getElementById('qTypeBadge'),
    questionText: document.getElementById('questionText'),
    hintToggleBtn: document.getElementById('hintToggleBtn'),
    hintContent: document.getElementById('hintContent'),
    hintText: document.getElementById('hintText'),
    optionsContainer: document.getElementById('optionsContainer'),
    shortAnswerContainer: document.getElementById('shortAnswerContainer'),
    shortAnswerInput: document.getElementById('shortAnswerInput'),
    submitShortAnswerBtn: document.getElementById('submitShortAnswerBtn'),
    feedbackCard: document.getElementById('feedbackCard'),
    feedbackIcon: document.getElementById('feedbackIcon'),
    feedbackTitle: document.getElementById('feedbackTitle'),
    feedbackExplanation: document.getElementById('feedbackExplanation'),
    chatgptExplainBtn: document.getElementById('chatgptExplainBtn'),
    nextQuestionBtn: document.getElementById('nextQuestionBtn'),

    // Results View elements
    resultsScore: document.getElementById('resultsScore'),
    resultsPercent: document.getElementById('resultsPercent'),
    resultsCorrect: document.getElementById('resultsCorrect'),
    resultsStreak: document.getElementById('resultsStreak'),
    resultsRating: document.getElementById('resultsRating'),
    resultsTitle: document.getElementById('resultsTitle'),
    resultsSubtitle: document.getElementById('resultsSubtitle'),
    resultsEmoji: document.getElementById('resultsEmoji'),
    mistakesReviewSection: document.getElementById('mistakesReviewSection'),
    mistakesList: document.getElementById('mistakesList'),
    retryQuizBtn: document.getElementById('retryQuizBtn'),
    returnHubBtn: document.getElementById('returnHubBtn'),

    // Modals
    guideModal: document.getElementById('guideModal'),
    closeGuideModalBtn: document.getElementById('closeGuideModalBtn'),
    guideUnderstoodBtn: document.getElementById('guideUnderstoodBtn'),
    importModal: document.getElementById('importModal'),
    openImportModalBtn: document.getElementById('openImportModalBtn'),
    closeImportModalBtn: document.getElementById('closeImportModalBtn'),
    tabUploadBtn: document.getElementById('tabUploadBtn'),
    tabPasteBtn: document.getElementById('tabPasteBtn'),
    tabFormatBtn: document.getElementById('tabFormatBtn'),
    tabUploadContent: document.getElementById('tabUploadContent'),
    tabPasteContent: document.getElementById('tabPasteContent'),
    tabFormatContent: document.getElementById('tabFormatContent'),
    fileDropzone: document.getElementById('fileDropzone'),
    quizFileInput: document.getElementById('quizFileInput'),
    pasteJsonInput: document.getElementById('pasteJsonInput'),
    importPasteBtn: document.getElementById('importPasteBtn'),

    // Bug Report Modal
    reportBugBtn: document.getElementById('reportBugBtn'),
    bugReportModal: document.getElementById('bugReportModal'),
    closeBugModalBtn: document.getElementById('closeBugModalBtn'),
    cancelBugModalBtn: document.getElementById('cancelBugModalBtn'),
    bugQuestionPreview: document.getElementById('bugQuestionPreview'),
    bugProblemInput: document.getElementById('bugProblemInput'),
    bugSolutionInput: document.getElementById('bugSolutionInput'),
    ghTokenInput: document.getElementById('ghTokenInput'),
    saveGhTokenBtn: document.getElementById('saveGhTokenBtn'),
    ghTokenStatus: document.getElementById('ghTokenStatus'),
    submitBugReportBtn: document.getElementById('submitBugReportBtn'),
    pendingReportsBtn: document.getElementById('pendingReportsBtn'),
    pendingReportsCount: document.getElementById('pendingReportsCount')
  };

  // ================= 6. NAVIGATION & VIEWS =================
  function showView(viewId) {
    [DOM.viewHub, DOM.viewChapters, DOM.viewQuiz, DOM.viewResults].forEach(v => {
      if (v) v.classList.remove('active');
    });
    if (viewId === 'hub') DOM.viewHub.classList.add('active');
    else if (viewId === 'chapters') DOM.viewChapters.classList.add('active');
    else if (viewId === 'quiz') DOM.viewQuiz.classList.add('active');
    else if (viewId === 'results') DOM.viewResults.classList.add('active');

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ================= 7. QUIZ LOADING & REGISTRATION =================
  async function loadQuizzes() {
    let list = [];
    try {
      const res = await fetch('quizzes/index.json');
      if (res.ok) {
        const data = await res.json();
        list = data.quizzes || [];
      } else {
        list = EMBEDDED_INDEX;
      }
    } catch (e) {
      console.warn('Using embedded quiz catalog fallback:', e);
      list = EMBEDDED_INDEX;
    }

    // Merge custom quizzes added by user/dad
    const all = [...list, ...STATE.customQuizzes];
    STATE.quizzes = all;
    renderHub();
  }

  async function fetchQuizData(quizItem) {
    if (quizItem.questions) {
      // Already fully loaded (e.g. custom quiz)
      return quizItem;
    }
    const res = await fetch(quizItem.file);
    if (!res.ok) throw new Error(`Failed to load ${quizItem.file}`);
    return await res.json();
  }

  function renderHub() {
    DOM.quizGrid.innerHTML = '';

    STATE.quizzes.forEach(q => {
      const best = STATE.scores[q.id];
      const card = document.createElement('div');
      card.className = 'quiz-card';
      card.style.setProperty('--quiz-accent', q.color || '#4F46E5');

      const glowColor = q.color || '#4F46E5';
      card.innerHTML = `
        <div class="quiz-card-glow" style="background-color: ${glowColor}"></div>
        <div class="quiz-card-header">
          <span class="quiz-card-icon">${q.icon || '📖'}</span>
          <div class="quiz-card-titles">
            <h3>${q.title}</h3>
            <p class="quiz-card-subtitle">${q.subtitle || q.author || ''}</p>
          </div>
        </div>
        <p class="quiz-card-desc">${q.description || 'Test your knowledge offline!'}</p>
        <div class="quiz-card-footer">
          <div class="quiz-card-meta">
            <span class="quiz-meta-count">📝 ${q.questionCount || (q.questions ? q.questions.length : 15)} Questions</span>
            ${best ? `<span class="quiz-meta-score">⭐ Best: ${best.score}/${best.total} (${best.percent}%)</span>` : ''}
          </div>
          <button class="btn btn-primary btn-sm">Start Quiz →</button>
        </div>
      `;

      card.addEventListener('click', () => {
        Sound.click();
        openBook(q);
      });

      DOM.quizGrid.appendChild(card);
    });
  }

  // ================= 7.5 CHAPTER SELECTOR =================
  function getChaptersFromBook(fullQuiz) {
    const map = new Map();
    fullQuiz.questions.forEach(q => {
      const ch = q.chapter || 'General';
      if (!map.has(ch)) map.set(ch, []);
      map.get(ch).push(q);
    });
    return Array.from(map.entries()).map(([name, questions]) => ({ name, questions }));
  }

  async function openBook(quizMeta) {
    try {
      const fullQuiz = await fetchQuizData(quizMeta);
      STATE.activeBook = fullQuiz;
      const chapters = getChaptersFromBook(fullQuiz);

      // If single-chapter or small custom quiz, start directly
      if (chapters.length <= 1) {
        STATE.activeChapter = null;
        startQuiz(fullQuiz);
        return;
      }

      renderChapters(fullQuiz, chapters);
      showView('chapters');
    } catch (err) {
      alert(`Could not open book: ${err.message}`);
    }
  }

  function renderChapters(fullQuiz, chapters) {
    DOM.bookBannerIcon.textContent = fullQuiz.icon || '📖';
    DOM.bookBannerTitle.textContent = fullQuiz.title;
    DOM.bookBannerSubtitle.textContent = `${chapters.length} Chapters • ${fullQuiz.questions.length} Total Questions`;

    let completedCount = 0;
    DOM.chaptersGrid.innerHTML = '';

    chapters.forEach(ch => {
      const scoreKey = `${fullQuiz.id}::${ch.name}`;
      const best = STATE.scores[scoreKey];
      if (best && best.percent >= 80) completedCount++;

      const card = document.createElement('div');
      card.className = 'chapter-card';
      const statusIcon = best ? (best.percent >= 80 ? '✅' : '📝') : '👉';

      card.innerHTML = `
        <div class="chapter-card-top">
          <div class="chapter-title">${ch.name}</div>
          <span class="chapter-status-icon">${statusIcon}</span>
        </div>
        <div class="chapter-card-bottom">
          <span>${ch.questions.length} Questions</span>
          ${best ? `<span class="chapter-best">⭐ ${best.score}/${best.total} (${best.percent}%)</span>` : `<span>Start →</span>`}
        </div>
      `;

      card.addEventListener('click', () => {
        Sound.click();
        STATE.activeChapter = ch.name;
        startQuiz({
          ...fullQuiz,
          id: scoreKey,
          questions: ch.questions
        });
      });

      DOM.chaptersGrid.appendChild(card);
    });

    DOM.bookProgressText.textContent = `${completedCount} of ${chapters.length} chapters mastered (80%+)`;
  }

  function startQuickMix() {
    if (!STATE.activeBook) return;
    const allQ = [...STATE.activeBook.questions];
    // Fisher-Yates shuffle
    for (let i = allQ.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allQ[i], allQ[j]] = [allQ[j], allQ[i]];
    }
    const mix = allQ.slice(0, 15);
    STATE.activeChapter = 'Quick Mix';
    startQuiz({
      ...STATE.activeBook,
      id: `${STATE.activeBook.id}::Quick Mix`,
      questions: mix
    });
  }

  // ================= 8. QUIZ RUNNER =================
  async function startQuiz(quizObj) {
    try {
      const fullQuiz = quizObj.questions ? quizObj : await fetchQuizData(quizObj);
      STATE.currentQuiz = fullQuiz;
      STATE.currentQuestionIndex = 0;
      STATE.currentScore = 0;
      STATE.currentStreak = 0;
      STATE.maxStreak = 0;
      STATE.answeredQuestions = [];
      STATE.isAnswered = false;

      updateQuizTopBar();
      renderQuestion();
      showView('quiz');
    } catch (err) {
      alert(`Could not open quiz: ${err.message}`);
    }
  }

  function updateQuizTopBar() {
    const total = STATE.currentQuiz.questions.length;
    const current = STATE.currentQuestionIndex + 1;
    DOM.quizProgressText.textContent = `Question ${current} of ${total}`;
    
    const pct = ((STATE.currentQuestionIndex) / total) * 100;
    DOM.progressBarFill.style.width = `${pct}%`;

    DOM.currentScoreDisplay.textContent = `⭐ ${STATE.currentScore}`;

    if (STATE.currentStreak >= 2) {
      DOM.quizStreakBadge.classList.remove('hidden');
      DOM.streakCount.textContent = STATE.currentStreak;
    } else {
      DOM.quizStreakBadge.classList.add('hidden');
    }
  }

  function renderQuestion() {
    STATE.isAnswered = false;
    const q = STATE.currentQuiz.questions[STATE.currentQuestionIndex];

    // Reset hints & feedback
    DOM.hintContent.classList.add('hidden');
    DOM.hintText.textContent = q.hint || "Think carefully about what you read in the chapter!";
    DOM.hintToggleBtn.style.display = q.hint ? 'inline-flex' : 'none';

    DOM.feedbackCard.classList.add('hidden');
    DOM.feedbackCard.classList.remove('correct', 'wrong');

    DOM.chapterBadge.textContent = q.chapter || `Question ${STATE.currentQuestionIndex + 1}`;
    DOM.qTypeBadge.textContent = q.type === 'short_answer' ? 'Fill in the blank' : 'Multiple Choice';
    DOM.questionText.textContent = q.question;

    // Reset inputs
    DOM.optionsContainer.innerHTML = '';
    DOM.shortAnswerInput.value = '';

    if (q.type === 'multiple_choice') {
      DOM.optionsContainer.classList.remove('hidden');
      DOM.shortAnswerContainer.classList.add('hidden');

      const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
      q.options.forEach((optText, idx) => {
        const btn = document.createElement('button');
        btn.className = 'option-btn';
        btn.innerHTML = `
          <span class="option-letter">${letters[idx] || (idx+1)}</span>
          <span class="option-text">${optText}</span>
        `;
        btn.addEventListener('click', () => {
          if (!STATE.isAnswered) {
            handleAnswer(idx, btn);
          }
        });
        DOM.optionsContainer.appendChild(btn);
      });

    } else if (q.type === 'short_answer') {
      DOM.optionsContainer.classList.add('hidden');
      DOM.shortAnswerContainer.classList.remove('hidden');
      DOM.shortAnswerInput.disabled = false;
      DOM.submitShortAnswerBtn.disabled = false;
      setTimeout(() => DOM.shortAnswerInput.focus(), 150);
    }
  }

  function handleAnswer(userChoice, targetElem) {
    if (STATE.isAnswered) return;
    STATE.isAnswered = true;

    const q = STATE.currentQuiz.questions[STATE.currentQuestionIndex];
    let isCorrect = false;
    let correctText = "";

    if (q.type === 'multiple_choice') {
      isCorrect = (userChoice === q.answerIndex);
      correctText = q.options[q.answerIndex];

      // Highlight options
      const allButtons = DOM.optionsContainer.querySelectorAll('.option-btn');
      allButtons.forEach((btn, idx) => {
        btn.classList.add('disabled');
        if (idx === q.answerIndex) {
          btn.classList.add('selected-correct');
        } else if (idx === userChoice && !isCorrect) {
          btn.classList.add('selected-wrong');
        }
      });

    } else if (q.type === 'short_answer') {
      isCorrect = isAnswerMatch(userChoice, q.acceptedAnswers);
      correctText = q.acceptedAnswers[0];
      DOM.shortAnswerInput.disabled = true;
      DOM.submitShortAnswerBtn.disabled = true;
    }

    // Scoring & streak
    if (isCorrect) {
      STATE.currentScore++;
      STATE.currentStreak++;
      if (STATE.currentStreak > STATE.maxStreak) {
        STATE.maxStreak = STATE.currentStreak;
      }
      Sound.correct();
      showFeedback(true, q.explanation);
    } else {
      STATE.currentStreak = 0;
      Sound.wrong();
      const answerReveal = `The correct answer is: "${correctText}".\n\n${q.explanation}`;
      showFeedback(false, answerReveal);
    }

    STATE.answeredQuestions.push({
      question: q.question,
      userAns: (q.type === 'multiple_choice') ? q.options[userChoice] : userChoice,
      isCorrect: isCorrect,
      correctAns: correctText,
      explanation: q.explanation
    });

    updateQuizTopBar();
  }

  function showFeedback(isCorrect, explanation) {
    DOM.feedbackCard.classList.remove('hidden');
    if (isCorrect) {
      DOM.feedbackCard.classList.add('correct');
      DOM.feedbackIcon.textContent = '🎉';
      DOM.feedbackTitle.textContent = 'Spot On! Excellent Job!';
    } else {
      DOM.feedbackCard.classList.add('wrong');
      DOM.feedbackIcon.textContent = '💡';
      DOM.feedbackTitle.textContent = 'Good Try!';
    }
    DOM.feedbackExplanation.textContent = explanation;

    const isLast = (STATE.currentQuestionIndex >= STATE.currentQuiz.questions.length - 1);
    DOM.nextQuestionBtn.textContent = isLast ? 'Finish & See Score 🏆' : 'Next Question →';
  }

  function nextQuestion() {
    Sound.click();
    if (STATE.currentQuestionIndex < STATE.currentQuiz.questions.length - 1) {
      STATE.currentQuestionIndex++;
      updateQuizTopBar();
      renderQuestion();
    } else {
      finishQuiz();
    }
  }

  // ================= 9. RESULTS & CELEBRATION =================
  function finishQuiz() {
    const total = STATE.currentQuiz.questions.length;
    const score = STATE.currentScore;
    const percent = Math.round((score / total) * 100);

    // Save high score
    const prevBest = STATE.scores[STATE.currentQuiz.id];
    if (!prevBest || score > prevBest.score) {
      STATE.scores[STATE.currentQuiz.id] = {
        score: score,
        total: total,
        percent: percent,
        date: new Date().toISOString()
      };
      localStorage.setItem('sciquiz_scores', JSON.stringify(STATE.scores));
    }

    DOM.resultsScore.textContent = `${score}/${total}`;
    DOM.resultsPercent.textContent = `${percent}%`;
    DOM.resultsCorrect.textContent = `${score}`;
    DOM.resultsStreak.textContent = `${STATE.maxStreak}`;

    if (percent === 100) {
      DOM.resultsEmoji.textContent = '👑';
      DOM.resultsTitle.textContent = 'Flawless Victory!';
      DOM.resultsSubtitle.textContent = 'You answered every single question perfectly! A true scientific genius!';
      DOM.resultsRating.textContent = 'Genius';
      Sound.fanfare();
      Confetti.start();
    } else if (percent >= 80) {
      DOM.resultsEmoji.textContent = '🚀';
      DOM.resultsTitle.textContent = 'Outstanding Job!';
      DOM.resultsSubtitle.textContent = 'Galileo and Mendel would be thoroughly impressed!';
      DOM.resultsRating.textContent = 'Master';
      Sound.fanfare();
      Confetti.start();
    } else if (percent >= 60) {
      DOM.resultsEmoji.textContent = '⚡';
      DOM.resultsTitle.textContent = 'Great Effort!';
      DOM.resultsSubtitle.textContent = 'Solid grasp of the cartoon science basics!';
      DOM.resultsRating.textContent = 'Apprentice';
    } else {
      DOM.resultsEmoji.textContent = '🌱';
      DOM.resultsTitle.textContent = 'Keep Exploring!';
      DOM.resultsSubtitle.textContent = 'Review the book chapters and give it another shot!';
      DOM.resultsRating.textContent = 'Explorer';
    }

    // Build mistakes review list if any questions missed
    const missed = STATE.answeredQuestions.filter(a => !a.isCorrect);
    if (missed.length > 0) {
      DOM.mistakesReviewSection.classList.remove('hidden');
      DOM.mistakesList.innerHTML = '';
      missed.forEach((item, idx) => {
        const div = document.createElement('div');
        div.className = 'mistake-item';
        div.innerHTML = `
          <p class="mistake-q"><strong>Q:</strong> ${item.question}</p>
          <p class="mistake-ans"><strong>Expected:</strong> ${item.correctAns} &nbsp;|&nbsp; <em>${item.explanation}</em></p>
        `;
        DOM.mistakesList.appendChild(div);
      });
    } else {
      DOM.mistakesReviewSection.classList.add('hidden');
    }

    if (STATE.activeBook && getChaptersFromBook(STATE.activeBook).length > 1) {
      DOM.backToChaptersBtn.classList.remove('hidden');
    } else {
      DOM.backToChaptersBtn.classList.add('hidden');
    }

    showView('results');
  }

  // ================= 10. CUSTOM QUIZ IMPORT =================
  function handleImportedQuiz(quizData) {
    if (!quizData.id || !quizData.title || !Array.isArray(quizData.questions) || quizData.questions.length === 0) {
      alert("Invalid quiz JSON format. Ensure 'id', 'title', and a non-empty 'questions' array exist.");
      return;
    }

    // Assign color/icon if missing
    if (!quizData.icon) quizData.icon = '📘';
    if (!quizData.color) quizData.color = '#8B5CF6';
    quizData.questionCount = quizData.questions.length;

    // Remove existing if duplicate id
    STATE.customQuizzes = STATE.customQuizzes.filter(q => q.id !== quizData.id);
    STATE.customQuizzes.push(quizData);
    localStorage.setItem('sciquiz_custom', JSON.stringify(STATE.customQuizzes));

    loadQuizzes();
    DOM.importModal.classList.add('hidden');
    alert(`Successfully added quiz: "${quizData.title}" (${quizData.questions.length} questions)!`);
  }

  // ================= 11. EVENT LISTENERS =================
  function setupEvents() {
    // Top Bar Actions
    DOM.headerHomeBtn.addEventListener('click', () => {
      Sound.click();
      renderHub();
      showView('hub');
    });

    DOM.quizBackBtn.addEventListener('click', () => {
      Sound.click();
      if (confirm('Exit current quiz? Your current progress will not be saved.')) {
        if (STATE.activeBook && getChaptersFromBook(STATE.activeBook).length > 1) {
          renderChapters(STATE.activeBook, getChaptersFromBook(STATE.activeBook));
          showView('chapters');
        } else {
          renderHub();
          showView('hub');
        }
      }
    });

    DOM.chaptersBackBtn.addEventListener('click', () => {
      Sound.click();
      STATE.activeBook = null;
      renderHub();
      showView('hub');
    });

    DOM.quickMixBtn.addEventListener('click', () => {
      Sound.click();
      startQuickMix();
    });

    DOM.backToChaptersBtn.addEventListener('click', () => {
      Sound.click();
      if (STATE.activeBook) {
        renderChapters(STATE.activeBook, getChaptersFromBook(STATE.activeBook));
        showView('chapters');
      }
    });

    DOM.soundToggleBtn.addEventListener('click', () => {
      STATE.soundEnabled = !STATE.soundEnabled;
      localStorage.setItem('sciquiz_sound', STATE.soundEnabled);
      DOM.soundIcon.textContent = STATE.soundEnabled ? '🔊' : '🔇';
      if (STATE.soundEnabled) Sound.click();
    });
    DOM.soundIcon.textContent = STATE.soundEnabled ? '🔊' : '🔇';

    DOM.guideBtn.addEventListener('click', () => {
      Sound.click();
      DOM.guideModal.classList.remove('hidden');
    });
    DOM.closeGuideModalBtn.addEventListener('click', () => DOM.guideModal.classList.add('hidden'));
    DOM.guideUnderstoodBtn.addEventListener('click', () => DOM.guideModal.classList.add('hidden'));

    // Question hint toggle
    DOM.hintToggleBtn.addEventListener('click', () => {
      Sound.click();
      DOM.hintContent.classList.toggle('hidden');
    });

    // Short answer submit
    DOM.submitShortAnswerBtn.addEventListener('click', () => {
      const val = DOM.shortAnswerInput.value.trim();
      if (val) handleAnswer(val, DOM.shortAnswerInput);
    });

    DOM.shortAnswerInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const val = DOM.shortAnswerInput.value.trim();
        if (val) handleAnswer(val, DOM.shortAnswerInput);
      }
    });

    // Next button & ChatGPT Explain button
    DOM.nextQuestionBtn.addEventListener('click', nextQuestion);
    if (DOM.chatgptExplainBtn) {
      DOM.chatgptExplainBtn.addEventListener('click', () => {
        Sound.click();
        openChatGPTExplanation();
      });
    }

    // Results Actions
    DOM.retryQuizBtn.addEventListener('click', () => {
      Sound.click();
      startQuiz(STATE.currentQuiz);
    });

    DOM.returnHubBtn.addEventListener('click', () => {
      Sound.click();
      renderHub();
      showView('hub');
    });

    // Custom Quiz Modal
    DOM.openImportModalBtn.addEventListener('click', () => {
      Sound.click();
      DOM.importModal.classList.remove('hidden');
    });
    DOM.closeImportModalBtn.addEventListener('click', () => DOM.importModal.classList.add('hidden'));

    // Modal Tabs
    DOM.tabUploadBtn.addEventListener('click', () => {
      DOM.tabUploadBtn.classList.add('active');
      DOM.tabPasteBtn.classList.remove('active');
      DOM.tabFormatBtn.classList.remove('active');
      DOM.tabUploadContent.classList.remove('hidden');
      DOM.tabPasteContent.classList.add('hidden');
      DOM.tabFormatContent.classList.add('hidden');
    });
    DOM.tabPasteBtn.addEventListener('click', () => {
      DOM.tabUploadBtn.classList.remove('active');
      DOM.tabPasteBtn.classList.add('active');
      DOM.tabFormatBtn.classList.remove('active');
      DOM.tabUploadContent.classList.add('hidden');
      DOM.tabPasteContent.classList.remove('hidden');
      DOM.tabFormatContent.classList.add('hidden');
    });
    DOM.tabFormatBtn.addEventListener('click', () => {
      DOM.tabUploadBtn.classList.remove('active');
      DOM.tabPasteBtn.classList.remove('active');
      DOM.tabFormatBtn.classList.add('active');
      DOM.tabUploadContent.classList.add('hidden');
      DOM.tabPasteContent.classList.add('hidden');
      DOM.tabFormatContent.classList.remove('hidden');
    });

    // Dropzone file picker
    DOM.fileDropzone.addEventListener('click', () => DOM.quizFileInput.click());
    DOM.quizFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const json = JSON.parse(event.target.result);
          handleImportedQuiz(json);
        } catch (err) {
          alert(`Invalid JSON file: ${err.message}`);
        }
      };
      reader.readAsText(file);
    });

    // Paste import
    DOM.importPasteBtn.addEventListener('click', () => {
      const raw = DOM.pasteJsonInput.value.trim();
      if (!raw) return;
      try {
        const json = JSON.parse(raw);
        handleImportedQuiz(json);
      } catch (err) {
        alert(`JSON parse error: ${err.message}`);
      }
    });

    // First user gesture to initialize Web Audio
    document.addEventListener('touchstart', initAudio, { once: true });
    document.addEventListener('click', initAudio, { once: true });

    // Bug Report Modal & Offline Queue
    if (DOM.reportBugBtn) {
      DOM.reportBugBtn.addEventListener('click', () => {
        Sound.click();
        openBugReportModal();
      });
    }
    if (DOM.closeBugModalBtn) {
      DOM.closeBugModalBtn.addEventListener('click', () => DOM.bugReportModal.classList.add('hidden'));
    }
    if (DOM.cancelBugModalBtn) {
      DOM.cancelBugModalBtn.addEventListener('click', () => DOM.bugReportModal.classList.add('hidden'));
    }
    if (DOM.saveGhTokenBtn) {
      DOM.saveGhTokenBtn.addEventListener('click', saveGhToken);
    }
    if (DOM.submitBugReportBtn) {
      DOM.submitBugReportBtn.addEventListener('click', submitBugReport);
    }
    if (DOM.pendingReportsBtn) {
      DOM.pendingReportsBtn.addEventListener('click', syncPendingBugReports);
    }
    window.addEventListener('online', () => {
      updatePendingReportsUI();
      if (getGhToken() && getBugQueue().length > 0) {
        syncPendingBugReports();
      }
    });
  }

  // ================= 11.5 BUG REPORT -> GITHUB ISSUE =================
  const GITHUB_REPO = 'Lcarey/offline_quiz';

  function getGhToken() {
    return localStorage.getItem('sciquiz_gh_token') || '';
  }

  function getBugQueue() {
    try {
      return JSON.parse(localStorage.getItem('sciquiz_bug_queue') || '[]');
    } catch {
      return [];
    }
  }

  function setBugQueue(queue) {
    localStorage.setItem('sciquiz_bug_queue', JSON.stringify(queue));
    updatePendingReportsUI();
  }

  function updatePendingReportsUI() {
    if (!DOM.pendingReportsBtn || !DOM.pendingReportsCount) return;
    const count = getBugQueue().length;
    DOM.pendingReportsCount.textContent = count;
    if (count > 0) {
      DOM.pendingReportsBtn.classList.remove('hidden');
    } else {
      DOM.pendingReportsBtn.classList.add('hidden');
    }
  }

  function updateTokenStatusUI() {
    if (!DOM.ghTokenStatus) return;
    const hasToken = Boolean(getGhToken());
    DOM.ghTokenStatus.textContent = hasToken
      ? '✅ Token saved on this device (issues will be created directly via GitHub API).'
      : 'No token saved (will open a pre-filled GitHub Issue page when online).';
  }

  function saveGhToken() {
    const val = (DOM.ghTokenInput.value || '').trim();
    if (val) {
      localStorage.setItem('sciquiz_gh_token', val);
      DOM.ghTokenInput.value = '';
    } else {
      localStorage.removeItem('sciquiz_gh_token');
    }
    updateTokenStatusUI();
  }

  function openBugReportModal() {
    if (!STATE.currentQuiz) return;
    const q = STATE.currentQuiz.questions[STATE.currentQuestionIndex];
    if (!q) return;

    DOM.bugQuestionPreview.innerHTML = '';
    const metaLine = document.createElement('div');
    const strongMeta = document.createElement('strong');
    strongMeta.textContent = `${STATE.currentQuiz.title || STATE.currentQuiz.id} — ${q.chapter || 'General'} (${q.id || `Q${STATE.currentQuestionIndex + 1}`})`;
    metaLine.appendChild(strongMeta);

    const qLine = document.createElement('div');
    qLine.style.marginTop = '4px';
    qLine.textContent = q.question;

    DOM.bugQuestionPreview.appendChild(metaLine);
    DOM.bugQuestionPreview.appendChild(qLine);

    DOM.bugProblemInput.value = '';
    DOM.bugSolutionInput.value = '';
    updateTokenStatusUI();
    DOM.bugReportModal.classList.remove('hidden');
    setTimeout(() => DOM.bugProblemInput.focus(), 100);
  }

  function buildBugIssuePayload(problemText, solutionText) {
    const quiz = STATE.currentQuiz;
    const q = quiz.questions[STATE.currentQuestionIndex];
    const bookId = (quiz.id || 'unknown').split('::')[0];
    const qId = q.id || `index_${STATE.currentQuestionIndex}`;
    const shortQ = (q.question || '').slice(0, 60).replace(/\s+/g, ' ').trim();

    const title = `[Quiz Bug] ${bookId}/${qId}: ${shortQ}${q.question && q.question.length > 60 ? '...' : ''}`;

    let answerDetails = '';
    if (q.type === 'multiple_choice' && Array.isArray(q.options)) {
      const opts = q.options.map((opt, idx) => `- [${idx === q.answerIndex ? 'x' : ' '}] (${idx}) ${opt}`).join('\n');
      answerDetails = `**Options (answerIndex: ${q.answerIndex}):**\n${opts}`;
    } else {
      answerDetails = `**Accepted Answers:** ${JSON.stringify(q.acceptedAnswers || [])}`;
    }

    const body = [
      '## Quiz Question Context',
      `- **Book / Quiz ID:** \`${bookId}\` (${quiz.title || ''})`,
      `- **Chapter:** ${q.chapter || 'N/A'}`,
      `- **Question ID:** \`${qId}\` (Question ${STATE.currentQuestionIndex + 1} of ${quiz.questions.length})`,
      `- **Type:** \`${q.type}\``,
      '',
      `**Question:**`,
      `> ${q.question}`,
      '',
      answerDetails,
      '',
      q.hint ? `**Hint:** ${q.hint}` : '',
      q.explanation ? `**Explanation:** ${q.explanation}` : '',
      '',
      '---',
      '',
      '## What is the problem?',
      problemText,
      '',
      '## Suggested solution',
      solutionText || '_No suggested solution provided._'
    ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');

    return { title, body, labels: ['bug'] };
  }

  async function postIssueToGitHub(payload, token) {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/issues`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.message || `GitHub API returned ${res.status}`);
    }
    return await res.json();
  }

  function openPrefilledGitHubIssue(payload) {
    const url = `https://github.com/${GITHUB_REPO}/issues/new?title=${encodeURIComponent(payload.title)}&body=${encodeURIComponent(payload.body)}&labels=bug`;
    window.open(url, '_blank', 'noopener');
  }

  async function submitBugReport() {
    const problemText = (DOM.bugProblemInput.value || '').trim();
    const solutionText = (DOM.bugSolutionInput.value || '').trim();
    if (!problemText) {
      alert('Please describe what the problem is before submitting.');
      DOM.bugProblemInput.focus();
      return;
    }

    const payload = buildBugIssuePayload(problemText, solutionText);
    const token = getGhToken();

    if (!navigator.onLine) {
      const queue = getBugQueue();
      queue.push(payload);
      setBugQueue(queue);
      DOM.bugReportModal.classList.add('hidden');
      alert('You are currently offline. Bug report saved locally—tap "Sync Bug Reports" on the home screen when back online!');
      return;
    }

    if (token) {
      DOM.submitBugReportBtn.disabled = true;
      DOM.submitBugReportBtn.textContent = 'Creating Issue...';
      try {
        const issue = await postIssueToGitHub(payload, token);
        DOM.bugReportModal.classList.add('hidden');
        alert(`GitHub Issue #${issue.number} created!`);
      } catch (err) {
        if (!navigator.onLine || err.name === 'TypeError') {
          const queue = getBugQueue();
          queue.push(payload);
          setBugQueue(queue);
          DOM.bugReportModal.classList.add('hidden');
          alert('Could not reach GitHub. Bug report queued locally to sync when back online.');
        } else {
          alert(`GitHub API error: ${err.message}`);
        }
      } finally {
        DOM.submitBugReportBtn.disabled = false;
        DOM.submitBugReportBtn.textContent = 'Create GitHub Issue';
      }
    } else {
      openPrefilledGitHubIssue(payload);
      DOM.bugReportModal.classList.add('hidden');
    }
  }

  async function syncPendingBugReports() {
    const queue = getBugQueue();
    if (queue.length === 0) return;
    if (!navigator.onLine) {
      alert('Still offline—connect to Wi-Fi to sync pending bug reports.');
      return;
    }

    const token = getGhToken();
    if (!token) {
      const nextReport = queue.shift();
      setBugQueue(queue);
      openPrefilledGitHubIssue(nextReport);
      return;
    }

    const remaining = [];
    let createdCount = 0;
    for (const payload of queue) {
      try {
        await postIssueToGitHub(payload, token);
        createdCount++;
      } catch (err) {
        remaining.push(payload);
      }
    }
    setBugQueue(remaining);
    if (createdCount > 0) {
      alert(`Synced ${createdCount} bug report(s) to GitHub!`);
    }
    if (remaining.length > 0) {
      alert(`${remaining.length} report(s) could not be synced yet.`);
    }
  }

  function openChatGPTExplanation() {
    if (!STATE.currentQuiz) return;
    const q = STATE.currentQuiz.questions[STATE.currentQuestionIndex];
    if (!q) return;

    if (!navigator.onLine) {
      alert('You are currently offline—connect to Wi-Fi to open ChatGPT.');
      return;
    }

    const lines = [
      `I'm studying "${STATE.currentQuiz.title || STATE.currentQuiz.id}"${q.chapter ? ` (${q.chapter})` : ''}.`,
      `Please explain this science question and its answer clearly and thoroughly, including why the answer is right and any helpful intuition or examples:`,
      '',
      `Question: ${q.question}`
    ];

    if (q.type === 'multiple_choice' && Array.isArray(q.options)) {
      lines.push('Options:');
      q.options.forEach((opt, idx) => {
        lines.push(`- ${opt}`);
      });
      if (typeof q.answerIndex === 'number' && q.options[q.answerIndex]) {
        lines.push(`Correct Answer: ${q.options[q.answerIndex]}`);
      }
    } else if (Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length > 0) {
      lines.push(`Correct Answer: ${q.acceptedAnswers[0]}`);
    }

    if (q.explanation) {
      lines.push(`Brief Explanation: ${q.explanation}`);
    }

    const prompt = lines.join('\n');
    const url = `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`;
    window.open(url, '_blank', 'noopener');
  }

  // ================= 12. SERVICE WORKER REGISTRATION =================
  function setOfflineStatus(ready, labelText, titleText) {
    if (!DOM.offlineStatusPill) return;
    const dot = DOM.offlineStatusPill.querySelector('.status-dot');
    const label = DOM.offlineStatusPill.querySelector('.status-label');
    if (label) label.textContent = labelText;
    DOM.offlineStatusPill.title = titleText;
    if (dot) {
      dot.style.backgroundColor = ready ? 'var(--accent-green)' : 'var(--accent-amber)';
      dot.style.boxShadow = ready ? '0 0 8px var(--accent-green)' : '0 0 8px var(--accent-amber)';
    }
    DOM.offlineStatusPill.style.borderColor = ready ? 'rgba(16, 185, 129, 0.3)' : 'rgba(245, 158, 11, 0.35)';
    DOM.offlineStatusPill.style.background = ready ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)';
    DOM.offlineStatusPill.style.color = ready ? '#34D399' : '#FBBF24';
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) {
      setOfflineStatus(false, 'Online Only', 'Service Worker unavailable (requires HTTPS)');
      return;
    }

    setOfflineStatus(false, 'Caching...', 'Caching quizzes for offline use');
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js')
        .then((reg) => {
          console.log('[PWA] Service Worker registered:', reg.scope);
          return navigator.serviceWorker.ready;
        })
        .then(() => {
          setOfflineStatus(true, 'Offline Ready', 'Cached for 100% offline usage on iPad');
        })
        .catch((err) => {
          console.warn('[PWA] ServiceWorker registration failed:', err);
          setOfflineStatus(false, 'Online Only', 'Offline caching failed');
        });
    });
  }

  // ================= 13. INIT =================
  function init() {
    Confetti.init();
    setupEvents();
    updatePendingReportsUI();
    loadQuizzes();
    registerServiceWorker();
  }

  init();
})();
