/* Optional end-to-end check: install playwright outside the repo, run serve.py,
 * then NODE_PATH=/tmp/sciquiz-browser-check/node_modules node tests/recovery.browser.cjs.
 * Uses installed Chrome; set QUIZ_BROWSER=chromium for Playwright's bundled browser.
 */
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const book = JSON.parse(fs.readFileSync(path.join(root, 'quizzes/physics.json')));
const lookup = new Map(book.questions.map(q => [q.id,q]));
const chapter = book.questions[0].chapter;
const key = 'sciquiz_run:' + JSON.stringify(['physics','chapter',chapter]);
const scoreKey = `physics::${chapter}`;
const url = process.env.QUIZ_URL || 'http://localhost:8080/';
const browserErrors = [];

(async () => {
  const browser = await chromium.launch({channel: process.env.QUIZ_BROWSER || 'chrome', headless:true});
  const context = await browser.newContext({viewport:{width:1024,height:1366},hasTouch:true});
  const page = await context.newPage();
  page.on('pageerror', err => browserErrors.push(String(err)));
  await page.goto(url);
  await page.locator('.quiz-card').first().waitFor();
  await page.evaluate(() => localStorage.setItem('sciquiz_sound','false'));
  await page.reload();
  await page.locator('.quiz-card').first().locator('button').first().click();
  await page.locator('.chapter-card').first().waitFor();
  assert.equal(await page.locator('.chapter-card').count(),24);
  assert.match(await page.locator('.chapter-card').first().innerText(),/15 questions/);
  await page.locator('.chapter-card').first().click();

  const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)),key);
  const answer = async correct => {
    const run = await saved();
    const q = lookup.get(run.ids[run.index]);
    if (q.type === 'multiple_choice') await page.locator('#optionsContainer .option-btn').nth(correct ? q.answerIndex : (q.answerIndex + 1) % q.options.length).click();
    else {
      await page.locator('#shortAnswerInput').fill(correct ? q.acceptedAnswers[0] : 'incorrect');
      await page.locator('#submitShortAnswerBtn').click();
    }
  };
  const next = () => page.locator('#nextQuestionBtn').click();

  // Hint state is saved, but never changes answer correctness or recovery requirements.
  await page.locator('#hintToggleBtn').click();
  assert.equal((await saved()).hintOpen,true);
  for (let i=0;i<15;i++) {
    await answer(![1,6,14].includes(i));
    await next();
  }
  assert.match(await page.locator('#quizProgressText').innerText(),/6 correct answers/);
  await page.locator('#hintToggleBtn').click();
  await answer(false);
  assert.match(await page.locator('#quizProgressText').innerText(),/8 correct answers/);
  const before = await saved();
  assert.equal(before.hintOpen,true);
  await page.reload();
  await page.locator('#hubResume button').first().click();
  await page.locator('#viewQuiz.active').waitFor();
  assert.deepEqual((await saved()).answers,before.answers);
  assert.equal(await page.locator('#hintToggleBtn').getAttribute('aria-expanded'),'true');
  assert.match(await page.locator('#quizProgressText').innerText(),/8 correct answers/);
  await next();
  let recovered = 0;
  while (await page.locator('#viewQuiz').evaluate(el => el.classList.contains('active'))) {
    await answer(true);
    await next();
    assert.ok(++recovered < 20);
  }
  assert.equal(recovered,8);
  assert.equal(await page.locator('#resultsScore').innerText(),'15/15');
  assert.equal(await page.locator('#resultsPercent').innerText(),'100%');
  assert.match(await page.locator('#resultsSubtitle').innerText(),/learned from your mistakes/);
  assert.match(await page.locator('#resultsRecovery').innerText(),/9 topic recovery answers/);
  assert.equal(await page.locator('.mistake-item').count(),4);
  assert.equal(await saved(),null);
  const best = await page.evaluate(k => JSON.parse(localStorage.getItem('sciquiz_scores'))[k],scoreKey);
  assert.equal(best.score,15);
  assert.equal(best.total,15);
  await page.screenshot({path:'/tmp/sciquiz-recovered-perfect-score.png',fullPage:true,animations:'disabled'});

  await page.locator('#retryQuizBtn').click();
  assert.equal((await saved()).ids.length,15);
  assert.equal((await saved()).baseCount,15);
  assert.equal((await saved()).answers.length,0);
  await page.locator('#hintToggleBtn').click();
  for (let i=0;i<15;i++) {await answer(true);await next();}
  assert.equal(await page.locator('#resultsScore').innerText(),'15/15');
  assert.match(await page.locator('#resultsRecovery').innerText(),/Hints never reduce/);
  assert.equal(await page.locator('.mistake-item:visible').count(),0);

  // A pre-upgrade signature must still resume after new topic metadata is added.
  const oldQuestions = book.questions.filter(q => !q.recovery && q.chapter === chapter).map(({topic,recovery,...q}) => q);
  let hash = 2166136261;
  for (const ch of JSON.stringify(oldQuestions)) hash = Math.imul(hash ^ ch.codePointAt(0),16777619);
  const legacy = {bookId:'physics',kind:'chapter',chapter,ids:oldQuestions.map(q=>q.id),signature:hash.toString(36),index:1,answers:[{choice:oldQuestions[0].answerIndex,isCorrect:true}],draft:'',hintOpen:true,updated:Date.now()};
  await page.evaluate(({key,legacy}) => localStorage.setItem(key,JSON.stringify(legacy)),{key,legacy});
  await page.reload();
  await page.locator('#hubResume button').first().click();
  await page.locator('#viewQuiz.active').waitFor();
  assert.equal((await saved()).index,1);
  assert.equal((await saved()).baseCount,15);
  assert.equal((await saved()).answers.length,1);
  assert.equal(await page.locator('#hintToggleBtn').getAttribute('aria-expanded'),'true');

  // Use only precached assets with an actual offline context.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await page.locator('#hubResume button').first().click();
  await page.locator('#viewQuiz.active').waitFor();
  await answer(false);
  await next();
  for (let i=2;i<15;i++) {await answer(true);await next();}
  assert.match(await page.locator('#quizProgressText').innerText(),/2 correct answers/);
  await answer(true);await next();await answer(true);await next();
  assert.equal(await page.locator('#resultsScore').innerText(),'15/15');
  assert.equal(browserErrors.length,0,browserErrors.join('\n'));
  await browser.close();
  console.log('Browser checks passed: recovery, mistakes during recovery, reload, hints, retake, legacy resume, offline completion.');
})().catch(err => {console.error(err);process.exit(1);});
