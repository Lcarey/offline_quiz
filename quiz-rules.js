'use strict';

const QuizRules = (() => {
  const diagrams = {
    'electric-field': {
      file: 'diagrams/electric-field.png',
      alt: 'Two equal-width regions contain straight parallel arrows pointing right. In A the arrows are spaced farther apart than in B.'
    },
    'pea-cross': {
      file: 'diagrams/pea-cross.png',
      alt: 'Punnett square. The column and row headings are each A and a. The top row contains AA and Aa. The bottom row contains Aa and aa.'
    }
  };
  const unitTable = new Map();
  function setUnits(definitions) {
    unitTable.clear();
    for (const entry of definitions) {
      for (const unit of entry.units) unitTable.set(unit, entry);
    }
  }
  const superscripts = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  function normalize(text, mode) {
    let value = text.trim().replace(/\s+/g, ' ');
    if (mode === 'caseSensitive') return value;
    value = value.replace(/[−–]/g, '-').replace(/[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, group =>
      '^' + [...group].map(c => c === '⁻' ? '-' : c === '⁺' ? '+' : superscripts.indexOf(c)).join(''));
    if (mode === 'quantity') {
      const match = value.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(.*)$/);
      if (match) {
        let unit = match[2].replace(/\s*([/·^])\s*/g, '$1');
        const written = unit.toLowerCase();
        if (unitTable.has(written) && /^[a-z]{3,}(?: [a-z]{2,})*$/.test(written)) unit = written;
        const number = Number(match[1]);
        const conversion = unitTable.get(unit);
        if (conversion) {
          const scaled = Number((number * conversion.factor).toPrecision(13));
          return `quantity|${conversion.dimension}|${scaled}`;
        }
        return `literal|${unit}|${number}`;
      }
      value = value.replace(/^(the|a|an)\s+/i, '');
      return /^[a-zA-Z ]{3,}$/.test(value) ? value.toLowerCase() : value;
    }
    value = value.toLowerCase().replace(/^(the|a|an)\s+/, '');
    if (/\d/.test(value)) return value.replace(/\s*([:/%.])\s*/g, '$1');
    return value.replace(/[^\p{L}\p{N}\s^-]/gu, ' ').replace(/\s+/g, ' ').trim();
  }

  function matches(question, input) {
    const value = normalize(input, question.matchMode);
    if (!value) return false;
    return question.acceptedAnswers.some(answer => {
      // Standalone symbols such as eV and MHz also carry case information.
      if (question.matchMode === 'quantity' && /^[A-Za-zΩµμ]+$/.test(answer) &&
          (answer.length <= 2 || /[A-Z]/.test(answer))) return input.trim() === answer;
      return value === normalize(answer, question.matchMode);
    });
  }

  const hasText = value => typeof value === 'string' && value.trim().length > 0;
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const coreQuestions = book => book.questions.filter(q => !q.recovery);
  const topicKey = q => JSON.stringify([q.chapter || 'General', q.topic]);
  const recoveryPool = (book, q) => q.topic ? book.questions.filter(candidate =>
    candidate.recovery && topicKey(candidate) === topicKey(q)) : [];

  // Rebuild mastery from the answer log, so reloads and other tabs use the same rules.
  function mastery(book, questions, answers, baseCount, enabled = true) {
    const groups = new Map();
    const availableTopics = new Set(book.questions.filter(q => q.recovery).map(topicKey));
    let score = 0;
    answers.forEach((answer, i) => {
      const q = questions[i];
      if (i < baseCount && answer.isCorrect) { score++; return; }
      if (!enabled || !q.topic || !availableTopics.has(topicKey(q))) return;
      const key = topicKey(q);
      if (!groups.has(key)) groups.set(key, {question: q, remaining: 0, missed: 0});
      const group = groups.get(key);
      if (!answer.isCorrect) {
        group.remaining += 2;
        if (i < baseCount) group.missed++;
      } else if (i >= baseCount) group.remaining = Math.max(0, group.remaining - 1);
    });
    for (const group of groups.values()) if (!group.remaining) score += group.missed;
    return {score, total: baseCount, pending: [...groups.values()].filter(g => g.remaining > 0),
      remaining: [...groups.values()].reduce((sum, g) => sum + g.remaining, 0)};
  }

  function nextRecovery(book, questions, answers, baseCount, enabled = true) {
    const group = mastery(book, questions, answers, baseCount, enabled).pending[0];
    if (!group) return null;
    const uses = new Map();
    for (const q of questions) uses.set(q.id, (uses.get(q.id) || 0) + 1);
    const pool = recoveryPool(book, group.question);
    // Use every fresh question before recycling. Avoid an immediate repeat on a new cycle.
    const last = questions.at(-1)?.id;
    pool.sort((a,b) => (uses.get(a.id) || 0) - (uses.get(b.id) || 0) ||
      Number(a.id === last) - Number(b.id === last));
    return pool[0];
  }

  function validate(book) {
    const issues = [];
    if (!isRecord(book)) return ['The quiz must be a JSON object.'];
    for (const field of ['id', 'title', 'description']) {
      if (!hasText(book[field])) issues.push(`Add a nonempty ${field} to the quiz.`);
    }
    for (const field of ['subtitle', 'author', 'icon', 'color']) {
      if (book[field] !== undefined && typeof book[field] !== 'string') issues.push(`Use text for ${field}.`);
    }
    if (!Array.isArray(book.questions) || !book.questions.length) return [...issues, 'Add at least one question.'];
    const ids = new Set();
    const targets = new Set(book.questions.filter(q => isRecord(q) && q.type === 'multiple_choice').map(q => q.id));
    book.questions.forEach((q, i) => {
      const error = message => issues.push(`Question ${i + 1} ${message}`);
      if (!isRecord(q)) { error('must be an object.'); return; }
      if (!hasText(q.id) || ids.has(q.id)) error('needs a unique, nonempty ID.');
      ids.add(q.id);
      if (!hasText(q.question)) error('needs question text.');
      if (!hasText(q.explanation)) error('needs an explanation.');
      if (['hint','chapter'].some(key => q[key] !== undefined && typeof q[key] !== 'string')) error('needs text for its hint and chapter.');
      if (q.topic !== undefined && !hasText(q.topic)) error('needs a nonempty topic.');
      if (q.recovery !== undefined && typeof q.recovery !== 'boolean') error('needs a boolean recovery flag.');
      if (q.recovery && (!hasText(q.topic) || !hasText(q.chapter))) error('needs a chapter and topic for recovery.');
      if (q.diagram !== undefined && (typeof q.diagram !== 'string' || !Object.hasOwn(diagrams,q.diagram))) error('uses an unknown diagram.');
      if (q.type === 'multiple_choice') {
        if (!Array.isArray(q.options) || q.options.length < 2 || !q.options.every(hasText)) error('needs at least two nonempty choices.');
        if (!Number.isInteger(q.answerIndex) || q.answerIndex < 0 || !Array.isArray(q.options) || q.answerIndex >= q.options.length) error('needs a correct option within its choices.');
      } else if (q.type === 'short_answer') {
        if (!Array.isArray(q.acceptedAnswers) || !q.acceptedAnswers.length || !q.acceptedAnswers.every(hasText)) error('needs at least one nonempty accepted answer.');
      } else error('needs a supported question type.');
      if (q.matchMode !== undefined && (q.type !== 'short_answer' || !['text','caseSensitive','quantity'].includes(q.matchMode))) error('has an invalid matchMode.');
      if (q.followUps !== undefined) {
        if (q.type !== 'multiple_choice' || !Array.isArray(q.followUps)) { error('needs a list of multiple-choice follow-ups.'); return; }
        const seen = new Set();
        for (const f of q.followUps) {
          if (!isRecord(f) || !Number.isInteger(f.choice) || f.choice < 0 || f.choice >= (q.options?.length || 0) ||
              f.choice === q.answerIndex || seen.has(f.choice) || !hasText(f.feedback) ||
              (f.reflection !== undefined && !hasText(f.reflection)) || !targets.has(f.questionId) || f.questionId === q.id) {
            error('needs a follow-up linking a distinct wrong choice to another multiple-choice question with feedback.');
          } else seen.add(f.choice);
        }
      }
    });
    const coreTopics = new Set(book.questions.filter(q => isRecord(q) && !q.recovery && hasText(q.chapter) && hasText(q.topic)).map(topicKey));
    book.questions.forEach((q,i) => {
      if (isRecord(q) && q.recovery && hasText(q.chapter) && hasText(q.topic) && !coreTopics.has(topicKey(q))) {
        issues.push(`Question ${i + 1} needs a main question with the same chapter and topic.`);
      }
    });
    return issues;
  }
  return { matches, validate, diagrams, setUnits, coreQuestions, recoveryPool, mastery, nextRecovery };
})();
