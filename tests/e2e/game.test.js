import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = new URL('../../dist/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.map': 'application/json' };
let server; let base; let browser;
const N = Number(process.env.PHONES || 6);

before(async () => {
  server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
    try { const body = await readFile(join(ROOT, path)); res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  }).listen(0);
  base = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); });

test(`full game: TV + ${N} phones`, { timeout: 300_000 }, async () => {
  const ctx = await browser.newContext();
  const errors = [];
  const tv = await ctx.newPage();
  await tv.setViewportSize({ width: 1920, height: 1080 });
  tv.on('pageerror', (e) => errors.push('tv: ' + e.message));
  await tv.goto(base + 'index.html?net=local');
  await tv.click('#hatch-go');
  await tv.waitForFunction(() => document.getElementById('room-code').textContent.length === 4);
  const code = await tv.textContent('#room-code');

  const phones = [];
  for (let i = 0; i < N; i++) {
    const ph = await ctx.newPage();
    await ph.setViewportSize({ width: 390, height: 844 });
    ph.on('pageerror', (e) => errors.push(`phone${i}: ` + e.message));
    await ph.goto(`${base}play.html?room=${code}&net=local`);
    await ph.waitForSelector('#s-join:not(.hidden)');
    await ph.fill('#name-input', 'Diver' + i);
    await ph.click(`.swatch:not(.taken) >> nth=0`);
    await ph.click(`.helmet >> nth=${i % 8}`);
    await ph.click('#join-go');
    await ph.waitForSelector('#s-wait:not(.hidden)', { timeout: 5000 });
    phones.push(ph);
  }
  await tv.waitForFunction((n) => window.__deepspot.state.order.length === n, N);
  const colors = await tv.evaluate(() => Object.values(window.__deepspot.state.players).map((p) => p.color));
  assert.equal(new Set(colors).size, N, 'every diver has a unique color');
  await tv.screenshot({ path: 'tests/e2e/shots/lobby.png' });

  await tv.click('.cat[data-id="general"]');
  await tv.click('#start');

  for (let round = 0; round < 7; round++) {
    await tv.waitForFunction((r) => window.__deepspot.state.phase === 'prompt' && window.__deepspot.state.round === r, round);
    // wait out get-ready
    await phones[0].waitForSelector('#answer-input:visible', { timeout: 10_000 });
    const answers = await tv.evaluate(() => {
      const s = window.__deepspot.state;
      return s.prompts[s.round].answers.map((a) => ({ name: a.name, tier: a.tier }));
    });
    for (let i = 0; i < N; i++) {
      const ph = phones[i];
      await ph.waitForSelector('#answer-input:visible');
      if (i === 1) { // a wrong guess first: red X, then retry
        await ph.fill('#answer-input', 'zzqqxx not real');
        await ph.press('#answer-input', 'Enter');
        await ph.waitForSelector('.redx');
      }
      if (i === 2 && round === 0) { // refresh mid-prompt keeps the player
        await ph.reload();
        await ph.waitForSelector('#answer-input:visible');
      }
      if (i === N - 1 && round === 1) { // this one never answers properly -> can appeal
        await ph.fill('#answer-input', 'my deep cut guess');
        await ph.press('#answer-input', 'Enter');
        continue;
      }
      // phones 0 and 3 give the same answer -> duplicate penalty
      const pick = i === 3 ? answers[0] : answers[(i * 7 + round) % answers.length];
      await ph.fill('#answer-input', pick.name);
      await ph.press('#answer-input', 'Enter');
      await ph.waitForSelector('#locked:not(.hidden), #s-result:not(.hidden)');
    }
    if (round === 0) await tv.screenshot({ path: 'tests/e2e/shots/prompt.png' });
    if (round === 1) {
      // player N-1 never locked: wait for the timer to run out
      await tv.waitForFunction(() => window.__deepspot.state.phase === 'reveal', null, { timeout: 45_000 });
    } else {
      await tv.waitForFunction(() => window.__deepspot.state.phase === 'reveal');
    }
    if (round === 0) {
      await tv.waitForTimeout(6000);
      await tv.screenshot({ path: 'tests/e2e/shots/reveal-mid.png' });
      await tv.waitForTimeout(4500);
      await tv.screenshot({ path: 'tests/e2e/shots/reveal-after.png' });
    }
    if (round === 1) {
      // let the reveal finish naturally, then appeal from the phone
      await tv.waitForFunction(() => window.__deepspot.state.phase === 'appeals', null, { timeout: 30_000 });
      const ph = phones[N - 1];
      await ph.waitForSelector('#appeal-go:visible');
      await ph.click('#appeal-go');
      await tv.waitForSelector('.ap-state');
      // the other 5 phones vote: three say +30, one says +100, one says NO -> passes for 30
      const picks = [30, 30, 100, 0, 30];
      for (let i = 0; i < N - 1; i++) {
        await phones[i].waitForSelector('#vote-box button[data-p]');
        await phones[i].click(`#vote-box button[data-p="${picks[i]}"]`);
        if (i === 1) {
          await phones[i].waitForSelector('#vote-box button.sel');
          await phones[i].screenshot({ path: 'tests/e2e/shots/phone-vote.png' });
          await tv.screenshot({ path: 'tests/e2e/shots/appeal.png' });
        }
      }
      await ph.waitForFunction(() => document.getElementById('appeal-status').textContent.includes('APPROVED! +30'));
      const res = await tv.evaluate((pid) => window.__deepspot.state.results[pid], await ph.evaluate(() => sessionStorage.getItem('deepspot-local-pid')));
      assert.equal(res.total, 30, 'majority vote: passes for the most-picked amount');
      await tv.screenshot({ path: 'tests/e2e/shots/appeal-result.png' });
      await tv.waitForFunction(() => window.__deepspot.state.phase !== 'appeals', null, { timeout: 10_000 });
      continue;
    }
    await tv.waitForTimeout(400);
    await tv.keyboard.press(' ');
    await tv.waitForFunction(() => window.__deepspot.state.phase !== 'reveal');
    const ph = await tv.evaluate(() => window.__deepspot.state.phase);
    if (ph === 'appeals') { await tv.waitForTimeout(200); await tv.keyboard.press(' '); }
  }
  await tv.waitForFunction(() => window.__deepspot.state.phase === 'finale');
  const players = await tv.evaluate(() => Object.values(window.__deepspot.state.players));
  assert.equal(players.length, N);
  assert.ok(players.every((p) => p.depth >= 0 && p.depth <= 700));
  await tv.waitForTimeout(15_000);
  await tv.screenshot({ path: 'tests/e2e/shots/finale.png' });
  await phones[0].screenshot({ path: 'tests/e2e/shots/phone-final.png' });
  assert.ok(await tv.isVisible('#finale-ui'));
  // play again returns everyone to the lobby with fresh depth
  await tv.click('#again');
  await tv.waitForFunction(() => window.__deepspot.state.phase === 'lobby');
  assert.deepEqual(errors, []);
  await ctx.close();
});
