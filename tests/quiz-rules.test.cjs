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
