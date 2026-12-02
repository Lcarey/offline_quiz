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
    customQuizzes: readSaved('sciquiz_custom') || [],
    scores: Object.assign(Object.create(null), readSaved('sciquiz_scores')),
    
    currentQuiz: null,
    activeBook: null,
    activeChapter: null,
    currentQuestionIndex: 0,
    currentStreak: 0,
    maxStreak: 0,
    answeredQuestions: [],
    baseCount: 0,
    kind: 'book',
    isAnswered: false,
    updatePending: false,
    audioCtx: null
  };

  const fallbackBooks = ['physics', 'genetics'];
  const unitsReady = fetch('quizzes/units.json').then(response => {
    if (!response.ok) throw new Error('Unit table unavailable');
    return response.json();
  }).then(QuizRules.setUnits).catch(err => console.warn('Using authored answer spellings.', err));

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

  function escapeText(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]));
  }

  function readSaved(key) {
    try { return JSON.parse(localStorage.getItem(key)); }
    catch { return null; }
  }

  function save(key, data) {
    try {
      if (data === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(data));
      return true;
    } catch {
      const warning = document.getElementById('saveWarning');
      warning.textContent = 'This device could not save your changes. Check available storage before leaving.';
      warning.classList.remove('hidden');
      return false;
    }
  }

  const runPrefix = 'sciquiz_run:';
  function runKey(bookId, kind, chapter) {
    return runPrefix + JSON.stringify([bookId, kind, chapter]);
  }

  function runsFor(bookId) {
    return Object.keys(localStorage).filter(key => key.startsWith(runPrefix))
      .map(readSaved).filter(run => run && Array.isArray(run.ids) && (!bookId || run.bookId === bookId))
      .sort((a,b) => b.updated - a.updated);
  }

  // Detect edited questions when resuming an older saved order.
  function signature(questions) {
    let hash = 2166136261;
    for (const ch of JSON.stringify(questions)) hash = Math.imul(hash ^ ch.codePointAt(0), 16777619);
    return hash.toString(36);
  }

  function saveRun() {
    const {activeBook, currentQuiz, activeChapter, currentQuestionIndex, kind} = STATE;
    const snapshot = {
      bookId: activeBook.id, kind, chapter: activeChapter, ids: currentQuiz.questions.map(q => q.id),
      signature: signature(currentQuiz.questions), baseCount: STATE.baseCount,
      index: currentQuestionIndex, answers: STATE.answeredQuestions,
      draft: DOM.shortAnswerInput.value, hintOpen: !DOM.hintContent.classList.contains('hidden'), updated: Date.now()
    };
    return save(runKey(activeBook.id, kind, activeChapter), snapshot);
  }

  const reviewKey = bookId => 'sciquiz_review:' + bookId;
  const day = 86400000;
  function reviewHistory(bookId) {
    return Object.assign(Object.create(null), readSaved(reviewKey(bookId)));
  }

  function recordPractice(id, correct) {
    const bookId = STATE.activeBook.id;
    const history = reviewHistory(bookId);
    const record = history[id];
    const now = Date.now();
    if (!correct) {
      history[id] = {stage: 0, due: now + day};
    } else if (record && record.due <= now) {
      const stage = record.stage + 1;
      if (stage >= 3) delete history[id];
      else history[id] = {stage, due: now + [1, 3, 7][stage] * day};
    } else return;
    save(reviewKey(bookId), history);
  }

  function dueQuestions(book, history = reviewHistory(book.id)) {
    const now = Date.now();
    return book.questions.filter(q => history[q.id]?.due <= now)
      .sort((a,b) => history[a.id].due - history[b.id].due);
  }

  function shuffled(items) {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i],copy[j]] = [copy[j],copy[i]];
    }
    return copy;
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

    const heading = document.querySelector('.view-section.active h1, .view-section.active h2');
    if (heading && viewId !== 'quiz') {
      heading.tabIndex = -1;
      heading.focus({preventScroll: true});
    }
    window.scrollTo(0, 0);
    if (viewId === 'hub' && STATE.updatePending) window.location.reload();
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
        throw new Error('Catalog unavailable');
      }
    } catch (e) {
      console.warn('Loading bundled books directly:', e);
      list = await Promise.all(fallbackBooks.map(id => fetchQuizData({file: `quizzes/${id}.json`}).catch(() => null)));
      list = list.filter(Boolean);
    }

    await unitsReady;
    const bundled = new Set([...fallbackBooks, ...list.map(q => q.id)]);
    const taken = new Set([...bundled, ...STATE.customQuizzes.map(book => book?.id)]);
    // Older browser imports could omit question IDs. Give those items stable positional IDs.
    for (const book of STATE.customQuizzes) {
      if (!book || !Array.isArray(book.questions)) continue;
      if (bundled.has(book.id)) {
        let id = book.id + '-custom';
        while (taken.has(id)) id += '-custom';
        book.id = id;
        taken.add(id);
      }
      if (!book.description) book.description = book.title;
      const used = new Set();
      for (const [index,q] of book.questions.entries()) {
        if (!q || typeof q !== 'object') continue;
        if (typeof q.id !== 'string' || !q.id.trim() || used.has(q.id)) {
          let id = `legacy-${index + 1}`;
          while (used.has(id) || book.questions.some(other => other?.id === id)) id += '-';
          q.id = id;
        }
        used.add(q.id);
      }
    }
    const all = [...list, ...STATE.customQuizzes.filter(q => q && typeof q.id === 'string' && !bundled.has(q.id))];
    STATE.quizzes = all;
    STATE.bundledIds = bundled;
    renderHub();
  }

  async function fetchQuizData(quizItem) {
    if (quizItem.questions) {
      const errors = QuizRules.validate(quizItem);
      if (errors.length) throw new Error(errors.join('\n'));
      return quizItem;
    }
    const res = await fetch(quizItem.file);
    if (!res.ok) throw new Error(`Failed to load ${quizItem.file}`);
    return await res.json();
  }

  function renderResume(container, runs, bookId) {
    container.replaceChildren();
    runs.forEach(run => {
      const meta = STATE.quizzes.find(q => q.id === run.bookId);
      if (!meta) return;
      const btn = document.createElement('button');
      btn.className = 'btn btn-secondary';
      const name = run.kind === 'chapter' ? run.chapter : {mix:'Quick Mix',practice:'Missed questions',book:'Quiz'}[run.kind];
      const position = run.baseCount && run.index >= run.baseCount
        ? 'topic recovery' : `question ${run.index + 1} of ${run.baseCount || run.ids.length}`;
      btn.textContent = `Continue ${bookId ? '' : meta.title + ' · '}${name} · ${position}`;
      btn.addEventListener('click', () => openBook(meta, {preferredRun: run}));
      container.append(btn);
    });
  }

  function renderHub() {
    const savedRuns = runsFor();
    const booksInProgress = new Set(savedRuns.map(run => run.bookId));
    renderResume(document.getElementById('hubResume'), savedRuns);
    DOM.quizGrid.replaceChildren();
    STATE.quizzes.forEach(q => {
      const chapters = Array.isArray(q.questions) ? getChaptersFromBook(q).map(ch => ch.name) : (q.chapters || []);
      const multi = chapters.length > 1;
      const best = STATE.scores[q.id];
      const chapterScores = chapters.map(ch => STATE.scores[`${q.id}::${ch}`]).filter(Boolean);
      const hasSavedRun = booksInProgress.has(q.id);
      const betweenChapters = multi && chapterScores.length > 0 && chapterScores.length < chapters.length;
      let action = multi ? 'Choose a chapter' : 'Start quiz';
      if (betweenChapters) action = 'Next chapter';
      if (hasSavedRun) action = 'Resume quiz';
      const canBrowse = hasSavedRun || betweenChapters;
      const progress = multi
        ? `${chapterScores.length} of ${chapters.length} chapters completed · ${chapterScores.filter(s => s.percent >= 80).length} mastered${best ? ` · Earlier book score ${best.score}/${best.total}` : ''}`
        : (best ? `Best ${best.score}/${best.total} (${best.percent}%)` : '');
      const card = document.createElement('article');
      card.className = 'quiz-card';
      card.innerHTML = `
        <div class="quiz-card-glow"></div>
        <div class="quiz-card-header"><span aria-hidden="true" class="quiz-card-icon">${escapeText(q.icon || '📖')}</span>
        <div class="quiz-card-titles"><h3>${escapeText(q.title)}</h3>
        <p class="quiz-card-subtitle">${escapeText(q.subtitle || q.author)}</p></div></div>
        ${q.description && q.description !== q.title ? `<p class="quiz-card-desc">${escapeText(q.description)}</p>` : ''}
        <div class="quiz-card-footer"><div class="quiz-card-meta">
        <span class="quiz-meta-count">${q.questions ? QuizRules.coreQuestions(q).length : (q.coreQuestionCount ?? q.questionCount)} quiz questions${multi ? ' · ' + chapters.length + ' chapters' : ''}${(q.recoveryQuestionCount || q.questions?.some(item => item.recovery)) ? ' · topic recovery included' : ''}</span>
        <span class="quiz-meta-score">${escapeText(progress)}</span></div>
        <button class="btn btn-primary btn-sm">${action} →</button>
        ${canBrowse ? `<button class="btn btn-secondary btn-sm" data-browse>${multi ? 'All chapters' : 'All activities'}</button>` : ''}</div>`;
      card.querySelector('.quiz-card-glow').style.backgroundColor = q.color || '#4F46E5';
      for (const button of card.querySelectorAll('button')) {
        button.setAttribute('aria-label', `${button.textContent.replace(' →', '')} · ${q.title}`);
      }
      card.addEventListener('click', event => {
        Sound.click();
        openBook(q, {browse: Boolean(event.target.closest('[data-browse]'))});
      });
      DOM.quizGrid.appendChild(card);
    });
  }

  // ================= 7.5 CHAPTER SELECTOR =================
  function getChaptersFromBook(fullQuiz) {
    const map = new Map();
    QuizRules.coreQuestions(fullQuiz).forEach(q => {
      if (!q || typeof q !== 'object') return;
      const ch = q.chapter || 'General';
      if (!map.has(ch)) map.set(ch, []);
      map.get(ch).push(q);
    });
    return Array.from(map.entries()).map(([name, questions]) => ({ name, questions }));
  }

  async function openBook(quizMeta, {browse = false, preferredRun} = {}) {
    try {
      const fullQuiz = await fetchQuizData(quizMeta);
      STATE.activeBook = fullQuiz;
      const chapters = getChaptersFromBook(fullQuiz);

      if (!browse) {
        const runs = runsFor(fullQuiz.id);
        if (preferredRun) {
          const index = runs.findIndex(run => run.kind === preferredRun.kind && run.chapter === preferredRun.chapter);
          if (index > 0) {
            const [selected] = runs.splice(index, 1);
            runs.unshift(selected);
          }
        }
        for (const run of runs) {
          if (startActivity(run.kind, run.chapter, null, run)) return;
        }
        if (chapters.length <= 1 && !dueQuestions(fullQuiz).length) {
          startActivity('book', null, QuizRules.coreQuestions(fullQuiz));
          return;
        }
        const unfinished = chapters.filter(ch => !STATE.scores[`${fullQuiz.id}::${ch.name}`]);
        if (unfinished.length > 0 && unfinished.length < chapters.length) {
          const next = unfinished[0];
          startActivity('chapter', next.name, next.questions);
          return;
        }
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
    DOM.bookBannerSubtitle.textContent = `${chapters.length} Chapters • ${QuizRules.coreQuestions(fullQuiz).length} quiz questions • ${fullQuiz.questions.filter(q => q.recovery).length} recovery questions`;

    renderResume(document.getElementById('chapterResume'), runsFor(fullQuiz.id), fullQuiz.id);
    const due = dueQuestions(fullQuiz);
    if (due.length) {
      const btn = document.createElement('button');
      btn.className = 'btn btn-secondary';
      btn.textContent = `Practice due questions · ${Math.min(due.length, 5)}`;
      btn.addEventListener('click', () => startPractice(due.slice(0,5)));
      document.getElementById('chapterResume').append(btn);
    }
    DOM.quickMixBtn.textContent = `Quick Mix · ${Math.min(15,QuizRules.coreQuestions(fullQuiz).length)} questions`;
    let completedCount = 0;
    DOM.chaptersGrid.innerHTML = '';

    chapters.forEach(ch => {
      const scoreKey = chapters.length === 1 ? fullQuiz.id : `${fullQuiz.id}::${ch.name}`;
      const best = STATE.scores[scoreKey];
      if (best && best.percent >= 80) completedCount++;

      const card = document.createElement('button');
      card.className = 'chapter-card';
      const statusIcon = best ? (best.percent >= 80 ? '✅' : '📝') : '👉';

      card.innerHTML = `
        <span class="chapter-card-top">
          <span class="chapter-title">${escapeText(ch.name)}</span>
          <span class="chapter-status-icon" aria-hidden="true">${statusIcon}</span>
        </span>
        <span class="chapter-card-bottom">
          <span>${ch.questions.length} questions${fullQuiz.questions.some(q => q.recovery && q.chapter === ch.name) ? ' + topic recovery' : ''}</span>
          ${best ? `<span class="chapter-best">⭐ ${best.score}/${best.total} (${best.percent}%)</span>` : `<span>Start →</span>`}
        </span>
      `;

      card.addEventListener('click', () => {
        Sound.click();
        if (chapters.length === 1) startActivity('book', null, ch.questions);
        else startActivity('chapter', ch.name, ch.questions);
      });

      DOM.chaptersGrid.appendChild(card);
    });

    DOM.bookProgressText.textContent = `${completedCount} of ${chapters.length} chapters mastered (80%+)`;
  }

  function startPractice(questions) {
    // Keep distinct review sets resumable, even if a different chapter ends with mistakes.
    startActivity('practice', JSON.stringify(questions.map(q => q.id)), questions);
  }

  function startQuickMix() {
    const book = STATE.activeBook;
    const history = reviewHistory(book.id);
    const due = dueQuestions(book, history).slice(0,3);
    const selected = new Set(due.map(q => q.id));
    const fresh = [], later = [];
    for (const q of QuizRules.coreQuestions(book)) {
      if (selected.has(q.id)) continue;
      if (history[q.id]) later.push(q);
      else fresh.push(q);
    }
    const rest = [...shuffled(fresh), ...shuffled(later)];
    startActivity('mix', null, shuffled([...due, ...rest.slice(0,15-due.length)]));
  }

  function startActivity(kind, chapter, questions, snapshot, syncFromTab = false) {
    const book = STATE.activeBook;
    const key = runKey(book.id, kind, chapter);
    let saved = snapshot || readSaved(key);
    if (saved) {
      const lookup = new Map(book.questions.map(q => [q.id,q]));
      const restored = Array.isArray(saved.ids) ? saved.ids.map(id => lookup.get(id)) : [];
      // Old runs predate topic metadata. Match their original content without those new fields.
      const legacy = saved.baseCount === undefined && signature(restored.map(q => {
        if (!q) return q;
        const {topic, recovery, ...original} = q;
        return original;
      })) === saved.signature;
      if (restored.length && restored.every(Boolean) && (signature(restored) === saved.signature || legacy) && Number.isInteger(saved.index) && saved.index >= 0 &&
          saved.index < restored.length && Array.isArray(saved.answers) &&
          [saved.index,saved.index + 1].includes(saved.answers.length) &&
          saved.answers.every(answer => typeof answer?.isCorrect === 'boolean') &&
          (saved.baseCount === undefined || (Number.isInteger(saved.baseCount) && saved.baseCount > 0 && saved.baseCount <= restored.length))) {
        questions = restored;
      } else {
        save(key, null);
        saved = null;
      }
    }
    if (!questions?.length) return false;
    const id = kind === 'chapter' ? `${book.id}::${chapter}` : kind === 'mix' ? `${book.id}::Quick Mix` : book.id;
    STATE.currentQuiz = {...book, id, questions: questions.slice()};
    STATE.activeChapter = chapter;
    STATE.kind = kind;
    STATE.currentQuestionIndex = saved?.index ?? 0;
    STATE.answeredQuestions = saved?.answers ?? [];
    STATE.baseCount = saved?.baseCount ?? questions.length;
    STATE.currentStreak = 0;
    STATE.maxStreak = 0;
    for (const answer of STATE.answeredQuestions) countAnswer(answer.isCorrect);
    showView('quiz');
    renderQuestion(saved);
    if (!syncFromTab) saveRun();
    return true;
  }

  function countAnswer(correct) {
    STATE.currentStreak = correct ? STATE.currentStreak + 1 : 0;
    STATE.maxStreak = Math.max(STATE.maxStreak, STATE.currentStreak);
  }

  function currentMastery() {
    return QuizRules.mastery(STATE.activeBook, STATE.currentQuiz.questions,
      STATE.answeredQuestions, STATE.baseCount, STATE.kind !== 'practice');
  }

  function updateQuizTopBar() {
    const total = STATE.currentQuiz.questions.length;
    const current = STATE.currentQuestionIndex + 1;
    const mastery = currentMastery();
    DOM.quizProgressText.textContent = current > STATE.baseCount
      ? `Topic recovery · ${mastery.remaining} correct answers still needed`
      : `Question ${current} of ${STATE.baseCount}${mastery.remaining ? ` · ${mastery.remaining} recovery answers needed` : ''}`;
    
    const pct = STATE.answeredQuestions.length / (total + mastery.remaining) * 100;
    DOM.progressBarFill.style.width = `${pct}%`;

    DOM.currentScoreDisplay.textContent = `⭐ ${mastery.score}/${mastery.total}`;

    if (STATE.currentStreak >= 2) {
      DOM.quizStreakBadge.classList.remove('hidden');
      DOM.streakCount.textContent = STATE.currentStreak;
    } else {
      DOM.quizStreakBadge.classList.add('hidden');
    }
  }

  function renderQuestion(saved) {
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
    document.getElementById('masteryHelp').textContent = STATE.kind !== 'practice' && QuizRules.recoveryPool(STATE.activeBook, q).length
      ? 'Hints are free. After a mistake, two correct answers on the same topic earn back full credit.'
      : 'Hints are free and never reduce your score.';
    if (STATE.currentQuestionIndex >= STATE.baseCount) DOM.qTypeBadge.textContent = `Topic recovery · ${q.topic}`;
    DOM.questionText.textContent = q.question;
    const diagram = QuizRules.diagrams[q.diagram];
    const image = document.getElementById('questionDiagram');
    image.classList.toggle('hidden', !diagram);
    if (diagram) { image.src = diagram.file; image.alt = diagram.alt; }
    else { image.removeAttribute('src'); image.alt = ''; }
    DOM.hintContent.classList.toggle('hidden', !saved?.hintOpen);
    DOM.hintToggleBtn.setAttribute('aria-expanded', String(!!saved?.hintOpen));
    document.getElementById('answerAnnouncement').textContent = '';
    document.getElementById('followUp').replaceChildren();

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
          <span class="option-text">${escapeText(optText)}</span>
        `;
        btn.addEventListener('click', () => {
          if (!STATE.isAnswered) {
            handleAnswer(idx);
          }
        });
        DOM.optionsContainer.appendChild(btn);
      });

    } else if (q.type === 'short_answer') {
      DOM.optionsContainer.classList.add('hidden');
      DOM.shortAnswerContainer.classList.remove('hidden');
      DOM.shortAnswerInput.disabled = false;
      DOM.submitShortAnswerBtn.disabled = false;
      DOM.shortAnswerInput.value = saved?.draft || '';
      document.getElementById('answerHelp').textContent = ({
        caseSensitive: 'Uppercase and lowercase letters have different meanings here.',
        quantity: 'Use the units in the question. You can type ^ for powers, such as m/s^2.'
      })[q.matchMode] || 'Capitalization and leading articles are flexible for word answers.';
    }

    const answer = STATE.answeredQuestions[STATE.currentQuestionIndex];
    if (answer) displayAnswer(q, answer);
    updateQuizTopBar();
    DOM.questionText.focus();
  }

  function handleAnswer(choice) {
    if (STATE.isAnswered) return;
    const q = STATE.currentQuiz.questions[STATE.currentQuestionIndex];
    const isCorrect = q.type === 'multiple_choice' ? choice === q.answerIndex : QuizRules.matches(q,choice);
    const answer = {choice, isCorrect};
    STATE.answeredQuestions.push(answer);
    countAnswer(isCorrect);
    recordPractice(q.id, isCorrect);
    displayAnswer(q, answer);
    updateQuizTopBar();
    saveRun();
    if (isCorrect) Sound.correct(); else Sound.wrong();
    document.getElementById('answerAnnouncement').textContent = `${DOM.feedbackTitle.textContent} ${DOM.feedbackExplanation.textContent}`;
    DOM.feedbackTitle.focus();
  }

  function displayAnswer(q, answer) {
    STATE.isAnswered = true;
    const mc = q.type === 'multiple_choice';
    const correct = mc ? q.options[q.answerIndex] : q.acceptedAnswers[0];
    if (mc) {
      DOM.optionsContainer.querySelectorAll('button').forEach((btn,index) => {
        btn.disabled = true;
        btn.classList.add('disabled');
        if (index === q.answerIndex) btn.classList.add('selected-correct');
        else if (index === answer.choice) btn.classList.add('selected-wrong');
      });
    } else {
      DOM.shortAnswerInput.value = answer.choice;
      DOM.shortAnswerInput.disabled = true;
      DOM.submitShortAnswerBtn.disabled = true;
    }
    const branch = q.followUps?.find(f => f.choice === answer.choice);
    let feedback = answer.isCorrect ? q.explanation : `Correct answer: ${correct}.\n\n${branch?.feedback || q.explanation}`;
    if (STATE.kind !== 'practice' && QuizRules.recoveryPool(STATE.activeBook, q).length) {
      if (!answer.isCorrect) feedback += `\n\nYou can still earn 100%! Answer two more questions correctly about ${q.topic}.${STATE.currentQuestionIndex < STATE.baseCount ? ' Recovery comes after the main questions.' : ''}`;
      else if (STATE.currentQuestionIndex >= STATE.baseCount) {
        const remaining = currentMastery().remaining;
        feedback += remaining ? `\n\n${remaining} more correct recovery ${remaining === 1 ? 'answer' : 'answers'} needed.` : '\n\nRecovery complete! You have earned full credit.';
      }
    }
    showFeedback(answer.isCorrect, feedback);
    DOM.chatgptExplainBtn.classList.toggle('hidden', !navigator.onLine);
    renderFollowUp(branch,answer);
  }

  function renderFollowUp(branch,answer) {
    const panel = document.getElementById('followUp');
    const target = branch && STATE.activeBook.questions.find(q => q.id === branch.questionId);
    panel.replaceChildren();
    panel.classList.toggle('hidden', !target);
    if (!target) return;
    const heading = document.createElement('h4');
    heading.textContent = 'Check your thinking · unscored';
    const prompt = document.createElement('p');
    prompt.textContent = target.question;
    panel.append(heading,prompt);
    if (target.diagram) {
      const img = document.createElement('img');
      Object.assign(img, {className:'question-diagram', src:QuizRules.diagrams[target.diagram].file, alt:QuizRules.diagrams[target.diagram].alt});
      panel.append(img);
    }
    const group = document.createElement('div');
    group.className = 'options-grid';
    panel.append(group);
    const response = document.createElement('p');
    response.setAttribute('role','status');
    response.tabIndex = -1;
    function reveal(index) {
      for (const btn of group.children) btn.disabled = true;
      const correct = target.options[target.answerIndex];
      const verdict = index === target.answerIndex ? 'Correct.' : 'Correct answer: ' + correct + '.';
      response.textContent = branch.reflection ? verdict + ' ' + branch.reflection : verdict + ' ' + target.explanation;
      if (branch.reflection) {
        const solution = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = 'Check my reasoning';
        solution.append(summary, document.createTextNode(target.explanation));
        panel.append(solution);
      }
    }
    target.options.forEach((option,index) => {
      const btn = document.createElement('button');
      btn.textContent = option;
      btn.className = 'option-btn';
      btn.addEventListener('click', () => {
        answer.followChoice = index;
        reveal(index);
        saveRun();
        response.focus();
      });
      group.append(btn);
    });
    panel.append(response);
    if (Number.isInteger(answer.followChoice)) reveal(answer.followChoice);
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
    DOM.feedbackTitle.tabIndex = -1;

    const isLast = (STATE.currentQuestionIndex >= STATE.currentQuiz.questions.length - 1);
    DOM.nextQuestionBtn.textContent = isLast && currentMastery().remaining
      ? 'Continue Topic Recovery →' : isLast ? 'Finish & See Score 🏆' : 'Next Question →';
  }

  function nextQuestion() {
    if (!STATE.isAnswered) return;
    Sound.click();
    if (STATE.currentQuestionIndex === STATE.currentQuiz.questions.length - 1) {
      const next = QuizRules.nextRecovery(STATE.activeBook, STATE.currentQuiz.questions,
        STATE.answeredQuestions, STATE.baseCount, STATE.kind !== 'practice');
      if (next) STATE.currentQuiz.questions.push(next);
    }
    if (STATE.currentQuestionIndex < STATE.currentQuiz.questions.length - 1) {
      STATE.currentQuestionIndex++;
      updateQuizTopBar();
      renderQuestion();
      saveRun();
    } else {
      finishQuiz();
    }
  }

  // ================= 9. RESULTS & CELEBRATION =================
  function finishQuiz() {
    const {total, score, remaining} = currentMastery();
    if (remaining) return;
    const percent = score === total ? 100 : Math.min(99, Math.round((score / total) * 100));

    // Save high score
    STATE.scores = Object.assign(Object.create(null), readSaved('sciquiz_scores'));
    const prevBest = STATE.scores[STATE.currentQuiz.id];
    if (STATE.kind !== 'practice' && (!prevBest || percent > prevBest.percent)) {
      STATE.scores[STATE.currentQuiz.id] = {
        score: score,
        total: total,
        percent: percent,
        date: new Date().toISOString()
      };
      if (!save('sciquiz_scores', STATE.scores)) return;
    }

    DOM.resultsScore.textContent = `${score}/${total}`;
    DOM.resultsPercent.textContent = `${percent}%`;
    DOM.resultsCorrect.textContent = `${STATE.answeredQuestions.filter(a => a.isCorrect).length}`;
    const recoveryCount = STATE.answeredQuestions.length - STATE.baseCount;
    document.getElementById('resultsRecovery').textContent = recoveryCount
      ? `Full credit includes ${recoveryCount} topic recovery answers. Hints never reduce your score.`
      : 'Hints never reduce your score.';
    DOM.resultsStreak.textContent = `${STATE.maxStreak}`;

    if (percent === 100) {
      DOM.resultsEmoji.textContent = '👑';
      DOM.resultsTitle.textContent = 'Perfect Score!';
      DOM.resultsSubtitle.textContent = recoveryCount ? 'You learned from your mistakes and mastered every topic!' : 'You mastered every question!';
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
    save(runKey(STATE.activeBook.id, STATE.kind, STATE.activeChapter), null);
    const missed = STATE.answeredQuestions.map((answer,i) => ({answer,q:STATE.currentQuiz.questions[i]})).filter(item => !item.answer.isCorrect);
    document.getElementById('practiceMissedBtn').classList.toggle('hidden', !missed.length);
    if (missed.length > 0) {
      DOM.mistakesReviewSection.classList.remove('hidden');
      DOM.mistakesList.innerHTML = '';
      missed.forEach(({answer,q}) => {
        const div = document.createElement('div');
        div.className = 'mistake-item';
        const mc = q.type === 'multiple_choice';
        const given = mc ? q.options[answer.choice] : answer.choice;
        const correct = mc ? q.options[q.answerIndex] : q.acceptedAnswers[0];
        div.innerHTML = `
          <p class="mistake-q"><strong>Question</strong> ${escapeText(q.question)}</p>
          <p class="mistake-ans">Your answer: ${escapeText(given)} · Correct answer: ${escapeText(correct)}</p>
          <p>${escapeText(q.explanation)}</p>`;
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
    const errors = QuizRules.validate(quizData);
    if (STATE.bundledIds?.has(quizData?.id)) errors.push('Choose a quiz ID distinct from the built-in books.');
    if (errors.length) { showImportErrors(errors.join('\n')); return; }

    // Assign color/icon if missing
    if (!quizData.icon) quizData.icon = '📘';
    if (!quizData.color) quizData.color = '#8B5CF6';
    quizData.questionCount = quizData.questions.length;

    // Remove existing if duplicate id
    const updated = STATE.customQuizzes.filter(q => q.id !== quizData.id).concat(quizData);
    if (!save('sciquiz_custom', updated)) { showImportErrors('Could not save this quiz on the device.'); return; }
    STATE.customQuizzes = updated;
    loadQuizzes();
    DOM.importModal.classList.add('hidden');
    alert(`Successfully added quiz: "${quizData.title}" (${quizData.questions.length} questions)!`);
  }

  function showImportErrors(message) {
    const el = document.getElementById('importErrors');
    el.textContent = message;
    el.classList.toggle('hidden', !message);
    if (message) el.focus();
  }

  // ================= 11. EVENT LISTENERS =================
  function setupEvents() {
    window.addEventListener('storage', event => {
      const currentKey = STATE.activeBook && runKey(STATE.activeBook.id, STATE.kind, STATE.activeChapter);
      if (event.key === 'sciquiz_scores') STATE.scores = Object.assign(Object.create(null), readSaved(event.key));
      if (event.key === currentKey && DOM.viewQuiz.classList.contains('active')) {
        const saved = readSaved(currentKey);
        if (!saved || !startActivity(saved.kind, saved.chapter, null, saved, true)) {
          renderHub();
          showView('hub');
        }
      } else if (event.key?.startsWith(runPrefix) || event.key === 'sciquiz_scores') {
        if (DOM.viewHub.classList.contains('active')) renderHub();
        else if (DOM.viewChapters.classList.contains('active') && STATE.activeBook) {
          renderChapters(STATE.activeBook, getChaptersFromBook(STATE.activeBook));
        }
      }
    });
    DOM.headerHomeBtn.addEventListener('click', () => {
      if (DOM.viewQuiz.classList.contains('active') && !saveRun()) return;
      Sound.click();
      renderHub();
      showView('hub');
    });

    DOM.quizBackBtn.addEventListener('click', () => {
      Sound.click();
      if (!saveRun()) return;
      if (STATE.activeBook && getChaptersFromBook(STATE.activeBook).length > 1) {
        renderChapters(STATE.activeBook, getChaptersFromBook(STATE.activeBook));
        showView('chapters');
      } else { renderHub(); showView('hub'); }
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
      const closed = DOM.hintContent.classList.toggle('hidden');
      DOM.hintToggleBtn.setAttribute('aria-expanded', String(!closed));
      saveRun();
    });

    DOM.shortAnswerInput.addEventListener('input', saveRun);

    // Short answer submit
    DOM.submitShortAnswerBtn.addEventListener('click', () => {
      const val = DOM.shortAnswerInput.value.trim();
      if (val) handleAnswer(val);
    });

    DOM.shortAnswerInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const val = DOM.shortAnswerInput.value.trim();
        if (val) handleAnswer(val);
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
      startActivity(STATE.kind, STATE.activeChapter, STATE.currentQuiz.questions.slice(0, STATE.baseCount));
    });

    document.getElementById('practiceMissedBtn').addEventListener('click', () => {
      const missed = STATE.currentQuiz.questions.filter((q,i) => !STATE.answeredQuestions[i].isCorrect);
      startPractice(missed.slice(0,5));
    });

    DOM.returnHubBtn.addEventListener('click', () => {
      Sound.click();
      renderHub();
      showView('hub');
    });

    // Custom Quiz Modal
    DOM.openImportModalBtn.addEventListener('click', () => {
      Sound.click();
      showImportErrors('');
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
    DOM.quizFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const json = JSON.parse(event.target.result);
          handleImportedQuiz(json);
        } catch (err) {
          showImportErrors(`Invalid JSON file: ${err.message}`);
        }
      };
      reader.onerror = () => showImportErrors('Could not read that file. Select it again.');
      reader.readAsText(file);
      e.target.value = '';
    });

    // Paste import
    DOM.importPasteBtn.addEventListener('click', () => {
      const raw = DOM.pasteJsonInput.value.trim();
      if (!raw) return;
      try {
        const json = JSON.parse(raw);
        handleImportedQuiz(json);
      } catch (err) {
        showImportErrors(`Invalid JSON: ${err.message}`);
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
    window.addEventListener('offline', () => DOM.chatgptExplainBtn.classList.add('hidden'));
    window.addEventListener('online', () => {
      if (STATE.isAnswered) DOM.chatgptExplainBtn.classList.remove('hidden');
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
    const bookId = STATE.activeBook.id;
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
    if (!STATE.currentQuiz || !STATE.isAnswered) return;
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
  const syncTimeKey = 'sciquiz_last_synced_online';

  function displayTimestamp(id, value, fallback) {
    const element = document.getElementById(id);
    const date = new Date(value || '');
    if (Number.isNaN(date.getTime())) {
      element.textContent = fallback;
      element.removeAttribute('datetime');
      return;
    }
    element.dateTime = date.toISOString();
    element.title = date.toISOString();
    element.textContent = new Intl.DateTimeFormat(undefined, {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
      second: '2-digit', timeZoneName: 'short'
    }).format(date);
  }

  async function loadReleaseInfo() {
    displayTimestamp('lastSyncedOnline', readSaved(syncTimeKey), 'Not yet synced');
    try {
      // The service worker serves the release belonging to this cached app.
      const response = await fetch('release.json');
      if (!response.ok) throw new Error('Release information unavailable');
      const release = await response.json();
      displayTimestamp('softwareUpdated', release.updatedAt, 'Unavailable');
      document.getElementById('softwareVersion').textContent = `(v${release.version})`;
    } catch {
      document.getElementById('softwareUpdated').textContent = 'Unavailable';
    }
  }

  function workerStatus(worker, type) {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => { channel.port1.close(); reject(new Error('Sync check timed out')); }, 15000);
      channel.port1.onmessage = event => {
        clearTimeout(timer);
        channel.port1.close();
        resolve(event.data);
      };
      worker.postMessage({type}, [channel.port2]);
    });
  }

  function showSyncStatus(status) {
    if (status.lastSyncedAt) {
      save(syncTimeKey, status.lastSyncedAt);
      displayTimestamp('lastSyncedOnline', status.lastSyncedAt, 'Not yet synced');
    }
    setOfflineStatus(status.offlineReady, status.offlineReady ? 'Offline Ready' : 'Online Only',
      status.offlineReady ? 'Books and app are saved for offline use' : 'Offline download is incomplete');
  }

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

    let registration;
    let checking = false;
    let controller = navigator.serviceWorker.controller;
    const statusText = document.getElementById('syncStatus');
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      const previous = controller;
      controller = navigator.serviceWorker.controller;
      if (!previous) return;
      STATE.updatePending = true;
      statusText.textContent = 'Software update ready. It will apply when you return to the home screen.';
      if (DOM.viewHub.classList.contains('active')) window.location.reload();
    });

    async function checkForUpdates() {
      if (!registration || checking || !navigator.onLine || STATE.updatePending) return;
      checking = true;
      statusText.textContent = 'Checking for updates…';
      try {
        await registration.update();
        const status = await workerStatus(navigator.serviceWorker.controller || registration.active, 'SYNC_ONLINE');
        showSyncStatus(status);
        if (!STATE.updatePending) statusText.textContent = status.updateAvailable
          ? 'Downloading a software update…' : status.synced ? '' : 'Could not sync online. Last successful sync shown above.';
      } catch {
        if (!STATE.updatePending) statusText.textContent = 'Could not sync online. Last successful sync shown above.';
      } finally { checking = false; }
    }

    async function start() {
      setOfflineStatus(false, 'Caching...', 'Caching quizzes for offline use');
      try {
        registration = await navigator.serviceWorker.register('./sw.js', {updateViaCache: 'none'});
        await navigator.serviceWorker.ready;
        const status = await workerStatus(navigator.serviceWorker.controller || registration.active, 'GET_SYNC_STATUS');
        showSyncStatus(status);
        await checkForUpdates();
      } catch (err) {
        console.warn('[PWA] ServiceWorker registration failed:', err);
        setOfflineStatus(false, 'Online Only', 'Offline caching failed');
      }
    }
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, {once: true});
    window.addEventListener('online', checkForUpdates);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkForUpdates();
    });
    window.addEventListener('pageshow', event => { if (event.persisted) checkForUpdates(); });
  }

  // ================= 13. INIT =================
  function init() {
    Confetti.init();
    setupEvents();
    updatePendingReportsUI();
    loadQuizzes();
    loadReleaseInfo();
    registerServiceWorker();
  }

  init();
})();
