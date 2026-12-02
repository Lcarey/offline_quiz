/* Optional: NODE_PATH=/tmp/sciquiz-browser-check/node_modules node tests/updates.browser.cjs
 * Uses a private local fixture server to test real service-worker upgrades without
 * modifying repository files or contacting production.
 */
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const release = JSON.parse(fs.readFileSync(path.join(root,'release.json')));
assert.ok(Number.isFinite(Date.parse(release.updatedAt)), 'Use a valid release timestamp');
assert.ok(fs.readFileSync(path.join(root,'sw.js'),'utf8').includes(`'sciquiz-cache-v${release.version}'`), 'Cache and release versions must match');
let revision = 0;
let failSync = false;
const currentRelease = () => ({version: revision ? `${release.version}-test-${revision}` : release.version,
  updatedAt: new Date(Date.parse(release.updatedAt) + revision * 60000).toISOString()});
const mime = {'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const server = http.createServer((request,response) => {
  const url = new URL(request.url,'http://localhost');
  if (!url.pathname.startsWith('/offline_quiz/')) {response.writeHead(404).end();return;}
  const file = url.pathname.slice('/offline_quiz/'.length) || 'index.html';
  if (file === 'release.json' && url.searchParams.has('sync') && failSync) {response.writeHead(503).end();return;}
  const filename = path.resolve(root,file);
  if (!filename.startsWith(root + path.sep) || !fs.existsSync(filename) || fs.statSync(filename).isDirectory()) {response.writeHead(404).end();return;}
  let body = fs.readFileSync(filename);
  if (file === 'release.json') body = JSON.stringify(currentRelease());
  if (file === 'sw.js' && revision) body = body.toString().replace(/const CACHE_NAME = '[^']+';/,`const CACHE_NAME = 'sciquiz-cache-v${currentRelease().version}';`);
  response.writeHead(200,{'Content-Type':mime[path.extname(file)] || 'application/octet-stream','Cache-Control':'no-store'});
  response.end(body);
});

(async () => {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const url = `http://127.0.0.1:${server.address().port}/offline_quiz/`;
  const browser = process.env.QUIZ_BROWSER === 'webkit' ? await webkit.launch({headless:true})
    : await chromium.launch({channel:process.env.QUIZ_BROWSER || 'chrome',headless:true});
  try {
    const context = await browser.newContext({viewport:{width:1024,height:1366},timezoneId:'Europe/Madrid'});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror',error => errors.push(String(error)));
    await page.goto(url);
    await page.waitForFunction(() => document.getElementById('lastSyncedOnline').dateTime && !document.getElementById('syncStatus').textContent);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const dates = () => page.evaluate(() => ({sync:document.getElementById('lastSyncedOnline').dateTime,
      release:document.getElementById('softwareUpdated').dateTime,version:document.getElementById('softwareVersion').textContent}));
    const first = await dates();
    assert.equal(first.release,new Date(release.updatedAt).toISOString());
    assert.match(first.version,new RegExp(release.version.replaceAll('.','\\.')));
    assert.ok(Date.parse(first.sync) <= Date.now());
    assert.match(await page.locator('#lastSyncedOnline').innerText(),/CET|GMT\+1/);
    await page.screenshot({path:'/tmp/sciquiz-sync-footer.png',fullPage:true,animations:'disabled'});

    // Offline opening keeps both timestamps; an online flag alone is insufficient.
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => document.getElementById('softwareUpdated').dateTime);
    assert.deepEqual(await dates(),first);
    failSync = true;
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForFunction(() => document.getElementById('syncStatus').textContent.startsWith('Could not sync'));
    assert.equal((await dates()).sync,first.sync);
    failSync = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForFunction(previous => document.getElementById('lastSyncedOnline').dateTime > previous,first.sync);
    assert.equal((await dates()).release,first.release);

    // A background/resume check installs a new release and reloads the home page.
    revision = 1;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction(version => document.getElementById('softwareVersion').textContent === `(v${version})`,currentRelease().version);
    assert.equal((await dates()).release,currentRelease().updatedAt);

    // A later upgrade must not interrupt a saved question or its open hint.
    await page.evaluate(() => localStorage.setItem('sciquiz_sound','false'));
    await page.locator('.quiz-card').first().locator('button').first().click();
    await page.locator('.chapter-card').first().click();
    await page.locator('#hintToggleBtn').click();
    await page.locator('#optionsContainer .option-btn').nth(1).click();
    const run = await page.evaluate(() => {
      const key = Object.keys(localStorage).find(key=>key.startsWith('sciquiz_run:'));
      window.upgradeMarker = 'quiz-still-open';
      return {key,snapshot:JSON.parse(localStorage.getItem(key))};
    });
    revision = 2;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction(() => document.getElementById('syncStatus').textContent.includes('Software update ready'));
    assert.equal(await page.evaluate(() => window.upgradeMarker),'quiz-still-open');
    assert.match((await dates()).version,/test-1/);
    assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).answers,run.key),run.snapshot.answers);
    await page.locator('#headerHomeBtn').click();
    await page.waitForFunction(version => document.getElementById('softwareVersion').textContent === `(v${version})`,currentRelease().version);
    await page.locator('#hubResume button').first().click();
    await page.locator('#viewQuiz.active').waitFor();
    assert.equal(await page.locator('#hintToggleBtn').getAttribute('aria-expanded'),'true');
    assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).answers,run.key),run.snapshot.answers);

    // The first worker claim must not disable later updates in a long first visit.
    const firstVisit = await browser.newContext();
    const freshPage = await firstVisit.newPage();
    await freshPage.goto(url);
    await freshPage.waitForFunction(() => document.getElementById('lastSyncedOnline').dateTime && !document.getElementById('syncStatus').textContent);
    revision = 3;
    await freshPage.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await freshPage.waitForFunction(version => document.getElementById('softwareVersion').textContent === `(v${version})`,currentRelease().version);
    await firstVisit.close();
    assert.equal(errors.length,0,errors.join('\n'));
    console.log('Update checks passed: truthful sync timestamps, device time zone, offline persistence, failed connection, online resume, automatic home reload, deferred quiz update and saved progress.');
  } finally {await browser.close(); await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
