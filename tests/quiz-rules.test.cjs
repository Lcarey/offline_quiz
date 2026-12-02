const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');

const root = path.resolve(__dirname, '..');
const rules = vm.runInNewContext(fs.readFileSync(path.join(root, 'quiz-rules.js'), 'utf8') + '\nQuizRules');
rules.setUnits(require('../quizzes/units.json'));
const books = ['physics', 'genetics'].map(id => require(`../quizzes/${id}.json`));
const questions = new Map(books.flatMap(book => book.questions.map(q => [q.id, q])));

function runPython(script, input) {
  return JSON.parse(execFileSync('python3', ['-B', '-c', script], {
    cwd: root, input: JSON.stringify(input), encoding: 'utf8'
  }));
}

test('browser and CLI graders preserve scientific meaning and accept supported equivalents', () => {
  const cases = [
    ['gen_45', 'aa', true], ['gen_45', 'Aa', false], ['gen_45', 'AA', false],
    ['phys_17', '600 cm/s', true], ['phys_17', '0.006 km/s', true], ['phys_17', '21.6 km/h', true], ['phys_17', '6', false], ['phys_17', '6.0 m / s', true], ['phys_17', '6 m·s', false],
    ['phys_22', '−4 m/s²', true], ['phys_22', '+4 m/s²', false],
    ['phys_219', '0.004 kA', true], ['phys_219', '4 V', false], ['phys_219', '4000 mA', true], ['phys_219', '4000 MA', false],
    ['phys_212', 'ev', false], ['phys_212', 'eV', true], ['gen_17', '  The INHERITANCE  ', true], ['gen_50', '25', false], ['gen_50', '1/4', true]
  ];
  for (const q of questions.values()) {
    for (const accepted of q.acceptedAnswers || []) cases.push([q.id, accepted, true]);
  }
  const cli = runPython(`
import json, sys
from tools.quiz_creator import matches_answer
checks = json.load(sys.stdin)
print(json.dumps([matches_answer({'matchMode': mode, 'acceptedAnswers': answers}, value)
                  for mode, answers, value in checks]))
`, cases.map(([id,value]) => {
    const q = questions.get(id);
    return [q.matchMode || 'text', q.acceptedAnswers, value];
  }));
  cases.forEach(([id,value,expected], i) => {
    assert.equal(rules.matches(questions.get(id),value), expected, 'Browser: ' + id + ' ' + value);
    assert.equal(cli[i], expected, 'CLI: ' + id + ' ' + value);
  });
});

test('both validators reject malformed questions and broken follow-up links before import', () => {
  const choice = {id:'q1', type:'multiple_choice', question:'Pick one.', options:['A','B'], answerIndex:0, explanation:'A is correct.'};
  const book = {id:'example', title:'Example', description:'Example quiz'};
  const invalid = [
    [null], [{...choice, answerIndex:2}], [{...choice, options:['A','']}], [choice,choice],
    [{...choice, explanation:' '}], [{...choice, diagram:'unknown'}],
    [{...choice, followUps:[{choice:1, feedback:'Try again.', questionId:'missing'}]}],
    [{...choice, followUps:[{choice:0, feedback:'Try again.', questionId:'q2'}]}, {...choice,id:'q2'}],
    [{...choice, type:'short_answer', acceptedAnswers:['']}]
  ].map(questions => ({...book, questions}));
  const samples = [...books, ...invalid];
  const cli = runPython(`
import json, sys
from tools.quiz_creator import validate_quiz
print(json.dumps([validate_quiz(book)[0] for book in json.load(sys.stdin)]))
`, samples);
  samples.forEach((sample,i) => {
    const valid = i < books.length;
    const errors = rules.validate(sample);
    assert.equal(errors.length === 0, valid);
    if (!valid) assert.match(errors[0], /Question \d/);
    assert.equal(cli[i], valid);
  });
});

function runRecovery(book, core, wrongCoreIndices, failRecovery = () => false) {
  const sequence = core.slice();
  const answers = core.map((_, i) => ({isCorrect: !wrongCoreIndices.includes(i)}));
  let count = 0;
  for (;;) {
    const next = rules.nextRecovery(book, sequence, answers, core.length);
    if (!next) break;
    sequence.push(next);
    answers.push({isCorrect: !failRecovery(count++)});
    assert.ok(count < 300, 'Recovery must be finishable');
  }
  return {sequence, answers, count, result: rules.mastery(book, sequence, answers, core.length)};
}

test('all 37 chapters retain 15 main questions and add exactly 45 unique recovery questions', () => {
  let chapters = 0;
  for (const book of books) {
    assert.equal(new Set(book.questions.map(q => q.id)).size, book.questions.length);
    const core = rules.coreQuestions(book);
    for (const chapter of new Set(core.map(q => q.chapter))) {
      chapters++;
      const original = core.filter(q => q.chapter === chapter);
      const recovery = book.questions.filter(q => q.chapter === chapter && q.recovery);
      assert.equal(original.length, 15, chapter);
      assert.equal(recovery.length, 45, chapter);
      assert.equal(new Set(recovery.map(q => q.question)).size, 45, chapter);
      for (const q of original) {
        assert.ok(q.topic, q.id);
        const pool = rules.recoveryPool(book, q);
        assert.ok(pool.length >= 2, q.id);
        assert.ok(pool.every(item => item.recovery && item.chapter === q.chapter && item.topic === q.topic));
      }
      for (const q of recovery) assert.equal(new Set(q.options).size, q.options.length, q.id);
    }
  }
  assert.equal(chapters, 37);
});

test('each original mistake requires two correct topic-matched recovery answers in every chapter', () => {
  for (const book of books) {
    const core = rules.coreQuestions(book);
    for (const chapter of new Set(core.map(q => q.chapter))) {
      const questions = core.filter(q => q.chapter === chapter);
      const perfect = runRecovery(book, questions, []);
      assert.equal(perfect.count, 0);
      assert.equal(perfect.result.score, 15);
      for (let i = 0; i < questions.length; i++) {
        const recovered = runRecovery(book, questions, [i]);
        assert.equal(recovered.count, 2, questions[i].id);
        assert.equal(recovered.result.score, 15);
        assert.equal(recovered.result.total, 15);
        assert.equal(recovered.result.remaining, 0);
        assert.notEqual(recovered.sequence.at(-1).id, recovered.sequence.at(-2).id);
        assert.ok(recovered.sequence.slice(15).every(q => q.topic === questions[i].topic));
      }
      const allMissed = runRecovery(book, questions, questions.map((_,i) => i));
      assert.equal(allMissed.count, 30);
      assert.equal(allMissed.result.score, 15);
    }
  }
});

test('later core successes do not pay off mistakes; recovery mistakes each add two correct answers', () => {
  const book = books[0];
  const core = rules.coreQuestions(book).slice(0,15);
  const answers = core.map((_,i) => ({isCorrect:i !== 1}));
  assert.equal(rules.mastery(book,core,answers,15).remaining,2);
  const result = runRecovery(book, core, [1], i => i === 0 || i === 2);
  assert.equal(result.count, 8, '2 original debt + 4 additional debt + 2 wrong attempts');
  assert.equal(result.result.score, 15);
  assert.equal(result.answers.filter(a => !a.isCorrect).length, 3, 'Mistakes are preserved for review');
});

test('unrelated topics and chapters cannot satisfy recovery requirements', () => {
  const book = books[0];
  const q = rules.coreQuestions(book)[0];
  const wrongTopic = book.questions.find(item => item.recovery && item.chapter === q.chapter && item.topic !== q.topic);
  const otherChapter = {...q, id:'other-chapter', chapter:'Elsewhere', recovery:true};
  const otherBook = {...book, questions:[...book.questions,otherChapter]};
  const result = rules.mastery(otherBook, [q,wrongTopic,otherChapter], [{isCorrect:false},{isCorrect:true},{isCorrect:true}], 1);
  assert.equal(result.remaining,2);
  assert.equal(result.score,0);
});

test('pool exhaustion recycles least-used questions and never makes perfection unreachable', () => {
  const book = books[0];
  const q = rules.coreQuestions(book)[0];
  const recovered = runRecovery(book, [q], [0], i => i < 20);
  assert.equal(recovered.count, 62);
  assert.equal(recovered.result.score, 1);
  const pool = rules.recoveryPool(book,q);
  assert.equal(new Set(recovered.sequence.slice(1,1+pool.length).map(q => q.id)).size,pool.length);
  const serialized = JSON.parse(JSON.stringify({ids:recovered.sequence.map(q => q.id),answers:recovered.answers,baseCount:1}));
  const restored = serialized.ids.map(id => book.questions.find(q => q.id === id));
  assert.equal(rules.mastery(book,restored,serialized.answers,serialized.baseCount).score,1);
});

test('practice and imported quizzes without recovery pools retain ordinary scoring', () => {
  const book = books[0];
  const q = rules.coreQuestions(book)[0];
  const answers = [{isCorrect:false}];
  assert.equal(rules.mastery(book,[q],answers,1,false).remaining,0);
  assert.equal(rules.mastery(book,[q],answers,1,false).score,0);
  assert.equal(rules.nextRecovery(book,[q],answers,1,false),null);
  const custom = {questions:[{...q,topic:undefined}]};
  assert.equal(rules.mastery(custom,custom.questions,answers,1).score,0);
  assert.equal(rules.nextRecovery(custom,custom.questions,answers,1),null);
});

test('browser and CLI reject invalid recovery metadata and orphan recovery pools', () => {
  const choice = {id:'main',type:'multiple_choice',question:'Pick one.',options:['A','B'],answerIndex:0,explanation:'A.',chapter:'Ch',topic:'Topic'};
  const base = {id:'sample',title:'Sample',description:'Sample quiz'};
  const invalid = [
    [{...choice,topic:''}], [{...choice,recovery:'yes'}],
    [choice,{...choice,id:'r',recovery:true,topic:undefined}],
    [choice,{...choice,id:'r',recovery:true,chapter:'Elsewhere'}],
    [{...choice,recovery:true}]
  ].map(questions => ({...base,questions}));
  const valid = {...base,questions:[choice,{...choice,id:'r',recovery:true}]};
  const samples = [...invalid,valid];
  const cli = runPython(`
import json, sys
from tools.quiz_creator import validate_quiz
print(json.dumps([validate_quiz(book)[0] for book in json.load(sys.stdin)]))
`, samples);
  samples.forEach((book,i) => {
    assert.equal(rules.validate(book).length === 0,i === samples.length - 1);
    assert.equal(cli[i],i === samples.length - 1);
  });
});
