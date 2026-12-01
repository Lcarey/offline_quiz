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
    return issues;
  }
  return { matches, validate, diagrams, setUnits };
})();
