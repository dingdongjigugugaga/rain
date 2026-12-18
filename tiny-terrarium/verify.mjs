#!/usr/bin/env node
/* 瓶中花园 · 零依赖回归脚本
 * 用法：node tiny-terrarium/verify.mjs
 * 1) 提取 <script> 用 node --check 校验语法
 * 2) 静态检查关键结构与 Tab 数量
 * 3) 用本机 Edge / Chrome 无头模式跑一遍真实页面逻辑（Windows/macOS/Linux，找不到浏览器则跳过）
 */
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const htmlPath = join(__dirname, 'index.html');
const html = readFileSync(htmlPath, 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function section(name){ console.log(`\n[${name}]`); }
function ok(cond, msg){
  if (cond) console.log(`  ok   - ${msg}`);
  else { failures++; console.error(`  FAIL - ${msg}`); }
}

section('syntax');
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) throw new Error('index.html 中找不到 <script>');
const tmpJs = join(tmpdir(), `tt-verify-${process.pid}.js`);
writeFileSync(tmpJs, m[1]);
const syn = spawnSync(process.execPath, ['--check', tmpJs], { encoding: 'utf8' });
rmSync(tmpJs, { force: true });
ok(syn.status === 0, 'script syntax valid (node --check)' + (syn.stderr ? `: ${syn.stderr.split('\n')[0]}` : ''));

section('static');
ok((html.match(/data-tab="/g) || []).length === 5, '5 primary tabs');
ok(/data-tab="codex">收藏</.test(html), 'codex tab renamed 收藏');
ok(/id="codexWishes"/.test(html) && /id="codexBody"/.test(html), 'wishes + codex live inside collection panel');
ok(/id:'lotus'/.test(html) && /w_lotus/.test(html), 'lotus bottle & world plant present');
ok(/ambVol/.test(html) && /id="ambVolRange"/.test(html), 'ambience volume & slider present');
ok(/id="insideZenBtn"/.test(html) && /id="insideSnapBtn"/.test(html), 'inside zen toggle & snapshot button present');
ok(/function insideSnapshotDataURL\(/.test(html) && /const INSIDE_BURST = \{/.test(html), 'inside tap bursts & snapshot helper present');
ok(/id="insideWaterBtn"/.test(html) && /const INSIDE_EGGS = \{/.test(html), 'inside watering button & hidden egg hotspots present');
ok(/id="eventExtra"/.test(html) && /id:'memory'/.test(html) && /id:'timing'/.test(html), 'garden table memory & timing games present');
ok(/id="insideShareBtn"/.test(html) && /property="og:title"/.test(html) && /property="og:description"/.test(html), 'inside share button & share meta tags present');
ok(/function graduationImageDataURL\(/.test(html) && /function postcardImageDataURL\(/.test(html) && /function gradCardHTML\(/.test(html), 'graduation poster, postcard image & grad card helpers present');
ok(!/function spawnEvent\(/.test(html), 'legacy auto-popup spawnEvent removed');

function findBrowser(){
  const env = process.env;
  const cands = [];
  if (env.EDGE_PATH) cands.push(env.EDGE_PATH);
  if (env.CHROME_PATH) cands.push(env.CHROME_PATH);
  if (process.platform === 'win32'){
    cands.push(
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    );
  } else if (process.platform === 'darwin'){
    cands.push(
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    );
  } else {
    cands.push('/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser');
  }
  return cands.find((p) => p && existsSync(p)) || null;
}

async function runBrowser(){
  section('browser');
  const exe = findBrowser();
  if (!exe){ console.log('  skip - 未找到 Edge / Chrome 可执行文件（可用 EDGE_PATH 或 CHROME_PATH 指定）'); return; }
  const profile = mkdtempSync(join(tmpdir(), 'tt-edge-'));
  const port = 9300 + Math.floor(Math.random() * 300);
  const child = spawn(exe, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore' });
  let ws = null;
  const pending = new Map();
  const pageErrors = [];
  let msgId = 0;
  try {
    let page = null;
    for (let i = 0; i < 80 && !page; i++){
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl) || null;
      } catch (e) { /* not ready */ }
      if (!page) await sleep(200);
    }
    if (!page) throw new Error('浏览器调试端口未就绪');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)){
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown'){
        const d = msg.params.exceptionDetails;
        pageErrors.push((d.exception && d.exception.description) || d.text || 'exception');
      } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error'){
        pageErrors.push(msg.params.entry.text || 'console error');
      }
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++msgId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails){
        const d = r.exceptionDetails;
        throw new Error((d.exception && d.exception.description) || d.text || 'page eval failed');
      }
      return r.result ? r.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Log.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: pathToFileURL(htmlPath).href });
    await sleep(900);
    const report = await evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const out = {};
      const welcomeBtn = modalBoxEl.querySelector('[data-action="welcome-go"]');
      if (welcomeBtn) welcomeBtn.click();
      await sleep(80);
      out.welcome = { closed: !modalOpen, welcomed: state.settings.welcomed };
      out.data = {
        bottles: BOTTLES.length,
        world: WORLD_PLANTS.length,
        icons: Object.keys(ICONS).length,
        tabs: [...document.querySelectorAll('.tab')].map((t) => t.textContent.trim()),
        lotus: BOTTLE_BY_ID.lotus ? { need: BOTTLE_BY_ID.lotus.need, cost: BOTTLE_BY_ID.lotus.cost, bonus: BOTTLE_BY_ID.lotus.bonus, flag: BOTTLE_BY_ID.lotus.flag } : null,
        lotusWorld: WORLD_PLANT_BY_ID.w_lotus ? { price: WORLD_PLANT_BY_ID.w_lotus.price, base: WORLD_PLANT_BY_ID.w_lotus.base } : null,
        bottleBonusSum: +BOTTLES.reduce((s, b) => s + b.bonus, 0).toFixed(2),
      };
      const savedSd = state.seasonDew;
      state.seasonDew = 1000000;
      out.numeric = {
        growth: PLANT_GROWTH, upgradeGrow: UPGRADE_GROW, ring: RING_BASE, deerRing: RING_DEER_EXTRA,
        rings1M: ringsGain(), wakeSakura: worldWakeCost(WORLD_PLANT_BY_ID.w_sakura),
        firstWinterGain: winterTotalGain(),
      };
      state.seasonDew = savedSd;
      // 隔离出一个干净状态
      closeModal(); closeBottleInside(); winterFx = null; hideEventCard(); eventBuff = null;
      state.season = 1; state.winters = 0; state.rings = 0; state.seasonDew = 0; state.dew = 60000; state.totalDew = 2000000;
      state.plants = { moss: 1 }; state.tools = { watering: 0, miststone: 0, jar: 0, lamp: 0, trowel: 0 }; state.pals = {};
      state.bottles = {}; state.worldPlants = {}; state.worldAwake = {}; state.inbox = []; state.gameCharges = 3; state.chargeT = 0;
      state.wishes = wishGroupForSeason(1); state.wishesDone = []; state.postcards = [false, false, false, false];
      state.seasonStats = Object.fromEntries(SEASON_STAT_KEYS.map((k) => [k, 0]));
      renderWishes(); renderCodex(); updateCards(); resizeCanvas();
      out.wishes = { cards: panelWishesEl.querySelectorAll('.wish-card').length, postcards: codexBodyEl.querySelectorAll('.postcard').length };
      buyPlant(PLANT_BY_ID.clover); buyPlant(PLANT_BY_ID.fern); buyPlant(PLANT_BY_ID.succulent); buyPlant(PLANT_BY_ID.forget);
      updateCards();
      const wishBtn = panelWishesEl.querySelector('[data-claim-wish="plant4"]');
      const dew0 = state.dew, rate0 = calmRate();
      if (wishBtn && !wishBtn.disabled) wishBtn.click();
      out.wishClaim = {
        buys: state.seasonStats.plantBuys,
        done: state.wishesDone.slice(),
        gain: Math.round(state.dew - dew0),
        expected: Math.max(30, Math.floor(rate0 * 40)),
        postcard: state.postcards.slice(),
      };
      // 换季自动结算未领取的已完成心愿
      state.seasonStats.lettersRead = 2; state.seasonStats.insideVisits = 3;
      state.seasonDew = 1000000; state.dew = 1000; updateHud(); updateCards();
      const beforePc = state.postcards.slice();
      doWinter();
      for (let i = 0; i < 38; i++) step(0.1);
      winterFx = null; updateHud(); updateCards();
      out.winter = {
        season: state.season, seasonName: seasonName(), wishes: state.wishes.slice(), done: state.wishesDone.slice(),
        postcardsBefore: beforePc, postcardsAfter: state.postcards.slice(),
        dew: Math.round(state.dew), toast: toastEl.textContent,
        statsZero: Object.values(state.seasonStats).every((v) => v === 0),
      };
      // 全 9 瓶两排布局与命中
      for (const b of BOTTLES){ state.bottles[b.id] = true; if (b.plantId){ state.worldPlants[b.plantId] = 6; state.worldAwake[b.plantId] = true; } }
      state.dayT = 0.42; state.weather = 'breeze'; updateCards(); resizeCanvas();
      const lay = deskBottleLayout();
      out.layout = {
        n: lay.length, rowCount: new Set(lay.map((s) => Math.round(s.y))).size,
        hitsOk: lay.every((s) => (bottleAtPoint(s.x, s.y - 40 * s.k) || {}).id === s.b.id),
        kFront: +Math.max(...lay.map((s) => s.k)).toFixed(2),
      };
      // 明信片放大弹窗与分享按钮
      state.postcards = [true, false, false, false]; renderCodex(); setTab('codex');
      const pcBtn = codexBodyEl.querySelector('button.postcard[data-pc-index="0"]');
      if (pcBtn) pcBtn.click();
      await sleep(50);
      out.postcard = {
        open: modalOpen,
        title: modalBoxEl.querySelector('.modal-title') ? modalBoxEl.querySelector('.modal-title').textContent : '',
        big: !!modalBoxEl.querySelector('.postcard.big'),
        shareBtn: !!modalBoxEl.querySelector('[data-action="share-pc"]'),
      };
      closeModal();
      // 全部瓶内场景（含莲池瓶）渲染
      const insideErrs = [];
      for (const id of ['main', ...BOTTLES.map((b) => b.id)]){
        openBottleInside(id); resizeInsideCanvas();
        try { for (let k = 0; k < 12; k++){ insideCtx.setTransform(insideDPR, 0, 0, insideDPR, 0, 0); drawInsideScene(insideCtx, k * 0.07, id, k * 0.07); } }
        catch (e) { insideErrs.push(id + ': ' + e.message); }
      }
      out.insideErrs = insideErrs;
      openBottleInside('lotus');
      out.lotusTheme = { id: insideId, title: insideTitleEl.textContent, theme: Sound.musicInfo().theme, label: Sound.musicInfo().themeLabel };
      closeBottleInside();
      // 瓶内触碰互动（花瓣 / 轻晃 / 名字标签）+ 赏景模式 + 存图
      state.plants = { moss: 1, clover: 3, fern: 2, lily: 4 };
      state.season = 1; state.worldAwake = state.worldAwake || {};
      openBottleInside('main'); resizeInsideCanvas();
      insidePar.x = insidePar.tx = 0; insidePar.y = insidePar.ty = 0;
      const mClover = insideMainPlantMetrics(PLANT_BY_ID.clover, insideW, insideH, insideH * 0.80, 0, 0);
      const rectI = insideCanvasEl.getBoundingClientRect();
      const tapX = mClover.x, tapY = mClover.y - 30 * mClover.sc;
      const tapsBefore = state.seasonStats.insideTaps;
      insideCanvasEl.dispatchEvent(new PointerEvent('pointerdown', { clientX: rectI.left + tapX, clientY: rectI.top + tapY, bubbles: true }));
      const bitsAfterTap = insideBits.length, labelsAfterTap = insideLabels.map((l) => l.text);
      const swaySample = insideTapPulse[0] ? insideSwayOffset(insideTapPulse[0].born + 0.08) : 0;
      let fxErr = '';
      try {
        const nowT = performance.now() / 1000;
        insideCtx.setTransform(insideDPR, 0, 0, insideDPR, 0, 0);
        for (let k = 0; k < 8; k++) drawInsideFx(insideCtx, nowT + 0.12 * k);
      } catch (e) { fxErr = e.message; }
      out.touch = {
        ripple: insideFx.length, bits: bitsAfterTap, pulses: insideTapPulse.length,
        labels: labelsAfterTap, tapsDelta: state.seasonStats.insideTaps - tapsBefore,
        sway: +swaySample.toFixed(2), fxErr,
      };
      insideZenBtnEl.click();
      const zenOn = { zen: insideZen, cls: insideViewEl.classList.contains('is-zen'), label: insideZenBtnEl.textContent, snapVisible: !insideSnapBtnEl.hidden, pressed: insideZenBtnEl.getAttribute('aria-pressed') };
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const zenOff = { zen: insideZen, cls: insideViewEl.classList.contains('is-zen'), open: insideOpen, label: insideZenBtnEl.textContent, snapHidden: insideSnapBtnEl.hidden };
      let snapUrl = '';
      try { snapUrl = insideSnapshotDataURL(); } catch (e) {}
      const origAnchorClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function(){};
      insideZenBtnEl.click();
      insideSnapBtnEl.click();
      HTMLAnchorElement.prototype.click = origAnchorClick;
      out.zen = { ...zenOn, off: zenOff, snapPng: snapUrl.startsWith('data:image/png;base64,'), snapLen: snapUrl.length, snapToast: toastEl.textContent };
      state.worldPlants.w_sakura = 2; state.worldAwake.w_sakura = true;
      openBottleInside('sakura'); resizeInsideCanvas();
      insideLabels.length = 0; insideBits.length = 0;
      handleInsideTap(insideW / 2, insideH * 0.62);
      out.bottleTap = { label: insideLabels.map((l) => l.text), bits: insideBits.length };
      closeBottleInside();
      // 瓶内浇水 + 隐藏彩蛋：逐一渲染全部瓶子的浇水与全部小动物动画
      const critterErrs = [];
      const critterKindSet = new Set();
      for (const id of ['main', ...BOTTLES.map((b) => b.id)]){
        openBottleInside(id); resizeInsideCanvas();
        const nowW = performance.now() / 1000;
        insideWater = { born: nowW, dur: 3.6, id };
        insideEggs = [];
        const spots = insideHotspots(id);
        for (const hs of spots){
          critterKindSet.add(hs.kind);
          insideEggs.push({ kind: hs.kind, x: hs.x, y: hs.y, born: nowW + 0.1, life: 2.25, idx: hs.idx || 0 });
        }
        try {
          insideCtx.setTransform(insideDPR, 0, 0, insideDPR, 0, 0);
          drawInsideScene(insideCtx, nowW + 0.9, id, nowW + 0.9);
          drawInsideFx(insideCtx, nowW + 0.9);
          drawInsideScene(insideCtx, nowW + 1.7, id, nowW + 1.7);
          drawInsideFx(insideCtx, nowW + 2.3);
        } catch (e) { critterErrs.push(id + ': ' + e.message); }
        clearInsideWater(); insideEggs = [];
      }
      openBottleInside('sakura'); resizeInsideCanvas();
      insidePar.x = insidePar.tx = 0; insidePar.y = insidePar.ty = 0;
      const sSpot = insideHotspots('sakura')[0];
      insideEggs.length = 0; insideLabels.length = 0; insideBits.length = 0;
      const rI2 = insideCanvasEl.getBoundingClientRect();
      const tapsPreEgg = state.seasonStats.insideTaps;
      insideCanvasEl.dispatchEvent(new PointerEvent('pointerdown', { clientX: rI2.left + sSpot.x, clientY: rI2.top + sSpot.y, bubbles: true }));
      const eggTap = { kinds: insideEggs.map((e) => e.kind), labels: insideLabels.slice(), bits: insideBits.length, tapDelta: state.seasonStats.insideTaps - tapsPreEgg };
      insideWaterBtnEl.click();
      const waterMid = insideWaterAmt(insideWater.born + 0.9);
      const waterOn = { active: !!insideWater, amtMid: +waterMid.toFixed(2), btnOn: insideWaterBtnEl.classList.contains('is-on'), eggs: insideEggs.length };
      const nowW2 = insideWater.born + 1.2;
      insideCtx.setTransform(insideDPR, 0, 0, insideDPR, 0, 0);
      drawInsideScene(insideCtx, nowW2, 'sakura', nowW2);
      drawInsideFx(insideCtx, nowW2);
      switchInside(1);
      const waterCleared = insideWater === null && insideEggs.length === 0 && !insideWaterBtnEl.classList.contains('is-on');
      closeBottleInside();
      out.insideWater = { eggTap, waterOn, waterCleared, critterErrs, critterKinds: [...critterKindSet].sort() };
      // 园艺台新玩法：花叶配对（记忆翻牌）+ 接露时机（节奏/时机）
      closeModal(); closeBottleInside(); winterFx = null; hideEventCard(); eventBuff = null; hideChipPop();
      state.season = 1; state.seasonStats = Object.fromEntries(SEASON_STAT_KEYS.map((k) => [k, 0]));
      state.gameCharges = 3; state.chargeT = 0; state.dew = 5000000; state.totalDew = 5000000;
      out.gameDefs = { ids: minigameDefs().map((g) => g.id), events: eventDefs().length };
      startMinigame('memory');
      const memStart = {
        mode: eventCurrent ? eventCurrent.gameType : '', cards: eventCurrent ? eventCurrent.cards.length : 0,
        domCards: eventExtraEl.querySelectorAll('.mcard').length, hasExtra: eventCardEl.classList.contains('has-extra'),
        extraShown: !eventExtraEl.hidden, charges: state.gameCharges,
      };
      const findPair = (cards) => {
        for (let i = 0; i < cards.length; i++){
          if (cards[i].state !== 'hidden') continue;
          for (let j = i + 1; j < cards.length; j++){
            if (cards[j].state === 'hidden' && cards[j].key === cards[i].key) return [i, j];
          }
        }
        return null;
      };
      const mcardEl = (k) => eventExtraEl.querySelector('[data-mcard="' + k + '"]');
      const pair1 = findPair(eventCurrent.cards);
      const dewM0 = state.dew, expM = Math.floor(Math.max(6, calmRate() * 5));
      mcardEl(pair1[0]).click();
      mcardEl(pair1[1]).click();
      const memPair = {
        collected: eventCurrent ? eventCurrent.collected : -1, gain: Math.floor(state.dew - dewM0), expected: expM,
        matchedDom: eventExtraEl.querySelectorAll('.mcard.is-matched').length, targets: state.seasonStats.gameTargets,
      };
      const hiddenIds = eventCurrent.cards.map((c, i) => (c.state === 'hidden' ? i : -1)).filter((i) => i >= 0);
      let misA = -1, misB = -1;
      for (const a of hiddenIds){ for (const b of hiddenIds){ if (a < b && eventCurrent.cards[a].key !== eventCurrent.cards[b].key){ misA = a; misB = b; break; } } if (misA >= 0) break; }
      mcardEl(misA).click();
      mcardEl(misB).click();
      const misBusy = eventCurrent ? eventCurrent.busyT : -1;
      tickEvents(0.8);
      const memMismatch = { busy: misBusy, flippedAfter: eventCurrent ? eventCurrent.flipped.length : -1, openAfter: eventExtraEl.querySelectorAll('.mcard.is-open').length };
      let guardM = 0;
      while (eventCurrent && eventCurrent.collected < 6 && guardM++ < 12){
        const fp = findPair(eventCurrent.cards);
        if (!fp) break;
        mcardEl(fp[0]).click();
        mcardEl(fp[1]).click();
      }
      const memDone = {
        currentNull: eventCurrent === null, hidden: eventCardEl.hidden && eventExtraEl.hidden, hasExtra: eventCardEl.classList.contains('has-extra'),
        gamesDone: state.seasonStats.gamesDone, targets: state.seasonStats.gameTargets, toast: toastEl.textContent, charges: state.gameCharges,
      };
      startMinigame('timing');
      const timingStart = {
        mode: eventCurrent ? eventCurrent.gameType : '', track: !!document.getElementById('timingTrack'), marker: !!document.getElementById('timingMarker'),
        hitBtn: !!eventActionsEl.querySelector('[data-timing-hit]'), domCards: eventExtraEl.querySelectorAll('.mcard').length, charges: state.gameCharges,
      };
      const tg1 = eventCurrent.timing;
      tg1.coolT = 0; tg1.zoneCenter = 0.5; tg1.zoneW = 0.24; tg1.phase = 0; updateTimingDom();
      const dewT0 = state.dew, expT = Math.floor(Math.max(8, calmRate() * 7.5));
      eventActionsEl.querySelector('[data-timing-hit]').click();
      const timingHit = { collected: eventCurrent ? eventCurrent.collected : -1, gain: Math.floor(state.dew - dewT0), expected: expT, targets: state.seasonStats.gameTargets };
      if (eventCurrent){ const t2 = eventCurrent.timing; t2.coolT = 0; t2.zoneCenter = 0.15; t2.zoneW = 0.2; t2.phase = Math.PI / 2; updateTimingDom(); }
      eventActionsEl.querySelector('[data-timing-hit]').click();
      const timingMiss = { collected: eventCurrent ? eventCurrent.collected : -1, coolT: eventCurrent ? +eventCurrent.timing.coolT.toFixed(2) : -1 };
      let guardT = 0;
      while (eventCurrent && eventCurrent.collected < 4 && guardT++ < 8){
        const t3 = eventCurrent.timing; t3.coolT = 0; t3.zoneCenter = 0.5; t3.zoneW = 0.24; t3.phase = 0; updateTimingDom();
        eventActionsEl.querySelector('[data-timing-hit]').click();
      }
      const timingDone = {
        currentNull: eventCurrent === null, hidden: eventCardEl.hidden && eventExtraEl.hidden, gamesDone: state.seasonStats.gamesDone,
        targets: state.seasonStats.gameTargets, toast: toastEl.textContent, charges: state.gameCharges,
      };
      startMinigame('memory');
      const earlyPair = findPair(eventCurrent.cards);
      mcardEl(earlyPair[0]).click();
      mcardEl(earlyPair[1]).click();
      eventActionsEl.querySelector('[data-finish]').click();
      const memEarly = { currentNull: eventCurrent === null, toast: toastEl.textContent, hidden: eventExtraEl.hidden, charges: state.gameCharges };
      state.gameCharges = 3; state.chargeT = 0;
      out.newGames = { memStart, memPair, memMismatch, memDone, timingStart, timingHit, timingMiss, timingDone, memEarly };
      // 第十五轮：毕业进度卡 / 毕业纪念页 / 分享闭环 / 温和收口
      closeModal(); closeBottleInside(); winterFx = null; hideEventCard(); eventBuff = null; hideChipPop();
      state.season = 2; state.winters = 1; state.rings = 7; state.totalDew = 123456789; state.dew = 999999;
      state.bottles = {}; state.worldPlants = {}; state.worldAwake = {}; state.postcards = [false, false, false, false];
      state.pals = {}; renderWishes(); updateCards();
      const grad0Host = document.getElementById('gradCardHost');
      const gradBtn0 = panelWishesEl.querySelector('[data-open-grad]');
      const grad0 = {
        status: graduationStatus(), host: !!grad0Host, items: panelWishesEl.querySelectorAll('.grad-item').length,
        doneItems: panelWishesEl.querySelectorAll('.grad-item.is-done').length, btnDisabled: !!(gradBtn0 && gradBtn0.disabled),
        seal: !!panelWishesEl.querySelector('.grad-seal'), firstInWishes: panelWishesEl.firstElementChild === grad0Host,
        wishesBeforeCodex: !!(panelWishesEl.compareDocumentPosition(codexBodyEl) & Node.DOCUMENT_POSITION_FOLLOWING),
      };
      for (const b of BOTTLES.slice(0, 5)) state.bottles[b.id] = true;
      state.worldPlants.w_sakura = 1; state.worldPlants.w_tulip = 1; state.postcards[0] = true;
      renderWishes(); updateCards();
      const gradBtn1 = panelWishesEl.querySelector('[data-open-grad]');
      const grad1 = { status: graduationStatus(), btnDisabled: !!(gradBtn1 && gradBtn1.disabled), seal: !!panelWishesEl.querySelector('.grad-seal') };
      for (const b of BOTTLES) state.bottles[b.id] = true;
      for (const w of WORLD_PLANTS){ state.worldPlants[w.id] = 3; state.worldAwake[w.id] = true; }
      state.postcards = [true, true, true, true];
      state.pals = Object.fromEntries(PALS.map((p) => [p.id, true]));
      renderWishes(); updateCards();
      const gradReadyBtn = panelWishesEl.querySelector('[data-open-grad]');
      const gradReady = {
        status: graduationStatus(), readyClass: !!panelWishesEl.querySelector('.grad-card.is-ready'),
        seal: !!panelWishesEl.querySelector('.grad-seal'), btnDisabled: !!(gradReadyBtn && gradReadyBtn.disabled),
        btnText: gradReadyBtn ? gradReadyBtn.textContent : '', doneItems: panelWishesEl.querySelectorAll('.grad-item.is-done').length,
      };
      const origAnchorClick2 = HTMLAnchorElement.prototype.click;
      const downloads = [];
      HTMLAnchorElement.prototype.click = function(){ downloads.push({ href: this.href, name: this.download }); };
      const origCopy = copyTextToClipboard;
      let copiedText = '';
      copyTextToClipboard = function(text, okMsg){ copiedText = text; showToast(okMsg || '', 1500); };
      if (gradReadyBtn) gradReadyBtn.click();
      const gradPosterEl = modalBoxEl.querySelector('.grad-poster');
      const gradTitleEl = modalBoxEl.querySelector('.modal-title');
      const gradModal = {
        open: modalOpen, label: modalBoxEl.getAttribute('aria-label'), title: gradTitleEl ? gradTitleEl.textContent : '',
        poster: !!gradPosterEl && gradPosterEl.src.startsWith('data:image/png;base64,'), posterLen: gradPosterEl ? gradPosterEl.src.length : 0,
        saveBtn: !!modalBoxEl.querySelector('[data-action="save-grad"]'), shareBtn: !!modalBoxEl.querySelector('[data-action="share-grad"]'),
      };
      const gradUrl = graduationImageDataURL();
      const gradShare = shareTextGraduation();
      downloads.length = 0;
      const saveGradBtn = modalBoxEl.querySelector('[data-action="save-grad"]');
      if (saveGradBtn) saveGradBtn.click();
      const gradSaved = downloads.slice();
      const gradSaveToast = toastEl.textContent;
      copiedText = '';
      const shareGradBtn = modalBoxEl.querySelector('[data-action="share-grad"]');
      if (shareGradBtn) shareGradBtn.click();
      const gradCopied = copiedText, gradShareToast = toastEl.textContent;
      closeModal();
      showPostcard(0);
      const pcModal = { open: modalOpen, saveBtn: !!modalBoxEl.querySelector('[data-action="save-pc"]'), shareBtn: !!modalBoxEl.querySelector('[data-action="share-pc"]') };
      const pcUrl = postcardImageDataURL(0);
      const pcShare = shareTextPostcard(0);
      downloads.length = 0;
      const savePcBtn = modalBoxEl.querySelector('[data-action="save-pc"]');
      if (savePcBtn) savePcBtn.click();
      const pcSaved = downloads.slice(), pcSaveToast = toastEl.textContent;
      copiedText = '';
      const sharePcBtn = modalBoxEl.querySelector('[data-action="share-pc"]');
      if (sharePcBtn) sharePcBtn.click();
      const pcCopied = copiedText, pcShareToast = toastEl.textContent;
      closeModal();
      openBottleInside('sakura'); resizeInsideCanvas();
      copiedText = '';
      insideShareBtnEl.click();
      const insideShare = { exists: !!insideShareBtnEl, copied: copiedText, expected: shareTextInside('sakura'), toast: toastEl.textContent };
      closeBottleInside();
      HTMLAnchorElement.prototype.click = origAnchorClick2;
      copyTextToClipboard = origCopy;
      // 温和收口：欢迎 3 句 / 首次提示宽限 / 手札短条目
      coachGraceUntil = 0;
      showWelcome();
      const welcomeBody = modalBoxEl.querySelector('.modal-body');
      const welcomeInfo = { pCount: welcomeBody ? welcomeBody.querySelectorAll('p').length : 0, len: welcomeBody ? welcomeBody.textContent.length : 0 };
      const wgoBtn = modalBoxEl.querySelector('[data-action="welcome-go"]');
      if (wgoBtn) wgoBtn.click();
      state.settings.coach = {};
      state.dew = 1000;
      updateCards();
      const coachDuringGrace = coachTipEl.classList.contains('is-on');
      coachGraceUntil = performance.now() - 1;
      updateCards();
      const coachAfterGrace = { on: coachTipEl.classList.contains('is-on'), tools: !!state.settings.coach.tools, text: coachTipEl.textContent };
      coachTipEl.classList.remove('is-on'); coachTipEl.hidden = true;
      showHelp();
      const helpInfo = {
        open: modalOpen, items: modalBoxEl.querySelectorAll('.hand-list li').length, notes: modalBoxEl.querySelectorAll('.modal-body > p.note').length,
        hasRange: !!document.getElementById('musicVolRange') && !!document.getElementById('soundVolRange') && !!document.getElementById('ambVolRange'),
      };
      closeModal();
      out.grad = { grad0, grad1, gradReady, gradModal, gradUrlLen: gradUrl.length, gradShare, gradSaved, gradSaveToast, gradShareToast, gradCopied, pcModal, pcUrlLen: pcUrl.length, pcShare, pcSaved, pcSaveToast, pcCopied, pcShareToast, insideShare, welcomeInfo, coachDuringGrace, coachAfterGrace, helpInfo };
      // 存档码往返
      const code = exportSaveCode();
      const decoded = decodeSaveCode(code);
      out.save = { codeLen: code.length, roundtrip: !!decoded && decoded.season === state.season && decoded.bottles.lotus === true, badRejected: decodeSaveCode('bad') === null };
      return out;
    })()`);

    ok(report.welcome.closed && report.welcome.welcomed, 'welcome flow starts a fresh garden');
    ok(report.data.tabs.length === 5 && report.data.tabs.join('/') === '植物/器具/伙伴/瓶子/收藏', 'tabs = 植物/器具/伙伴/瓶子/收藏');
    ok(report.data.bottles === 9 && report.data.world === 6 && report.data.icons === 44, '9 bottles / 6 world plants / 44 icons');
    ok(report.data.lotus && report.data.lotus.need === 60000000 && report.data.lotus.cost === 90000000 && report.data.lotus.flag === 'in', 'lotus bottle data (60M / 90M / flag in)');
    ok(report.data.lotusWorld && report.data.lotusWorld.price === 18000000 && report.data.lotusWorld.base === 18000, 'lotus world plant data (18M / 18k base)');
    ok(Math.abs(report.data.bottleBonusSum - 0.68) < 1e-9, 'bottle additive bonus = +0.68');
    ok(report.numeric.growth === 1.28 && report.numeric.upgradeGrow === 1.30 && report.numeric.ring === 0.05 && report.numeric.deerRing === 0.01, 'core growth / ring constants');
    ok(report.numeric.rings1M === 1 && report.numeric.wakeSakura === 50000 && report.numeric.firstWinterGain === 2, 'ringsGain / wake cost / first winter gain');
    ok(report.wishes.cards === 3 && report.wishes.postcards === 4, 'collection page renders 3 wishes + 4 postcards');
    ok(report.wishClaim.buys === 4 && report.wishClaim.done.includes('plant4') && report.wishClaim.gain === report.wishClaim.expected, 'claiming plant4 wish pays expected dew');
    ok(report.winter.season === 2 && report.winter.seasonName === '夏' && report.winter.wishes.join(',') === 'game2,targets16,tap6', 'winter advances season & rotates wishes');
    ok(report.winter.done.length === 0 && report.winter.statsZero, 'new season resets wish progress & stats');
    ok(report.winter.postcardsAfter[0] === true && report.winter.toast.includes('心愿自动结算'), 'completed unclaimed wishes auto-settle at winter (postcard + bonus)');
    ok(report.layout.n === 9 && report.layout.rowCount === 2 && report.layout.hitsOk, '9 bottles use two-row layout and every slot is hittable');
    ok(report.postcard.open && report.postcard.title === '春 · 樱信' && report.postcard.big && report.postcard.shareBtn, 'postcard zoom modal + share button');
    ok(report.insideErrs.length === 0, 'all bottle inside scenes render without error');
    ok(report.lotusTheme.id === 'lotus' && report.lotusTheme.title === '莲池瓶' && report.lotusTheme.theme === 'in' && report.lotusTheme.label === '天竺莲谣', 'lotus inside scene uses 天竺莲谣 theme');
    ok(report.touch.ripple >= 1 && report.touch.bits >= 6 && report.touch.pulses >= 1 && report.touch.labels.includes('三叶草 · Lv.3') && report.touch.tapsDelta === 1 && report.touch.sway !== 0 && !report.touch.fxErr, 'inside tap bursts petals, sways flora and labels plant + level');
    ok(report.zen.zen && report.zen.cls && report.zen.label === '退出' && report.zen.snapVisible && report.zen.pressed === 'true', 'zen mode toggles chrome off and reveals snapshot button');
    ok(!report.zen.off.zen && !report.zen.off.cls && report.zen.off.open && report.zen.off.label === '赏景' && report.zen.off.snapHidden, 'Esc exits zen mode before closing the bottle');
    ok(report.zen.snapPng && report.zen.snapLen > 2000 && report.zen.snapToast.includes('已保存'), 'snapshot exports PNG data URL and toasts');
    ok(report.bottleTap.label.includes('樱花 · Lv.2') && report.bottleTap.bits >= 6, 'exotic bottle tap labels world plant and spawns particles');
    ok(report.insideWater.critterErrs.length === 0 && report.insideWater.critterKinds.length >= 10, 'watering + all hidden critter animations render on all bottles');
    ok(report.insideWater.eggTap.kinds.includes('bird') && report.insideWater.eggTap.labels.length === 0 && report.insideWater.eggTap.bits >= 5 && report.insideWater.eggTap.tapDelta === 1, 'hidden egg hotspot responds with critter and still counts inside tap');
    ok(report.insideWater.waterOn.active && report.insideWater.waterOn.amtMid === 1 && report.insideWater.waterOn.btnOn && report.insideWater.waterOn.eggs >= 2 && report.insideWater.waterCleared, 'watering button starts 3s rain (auto-wakes a critter) and clears on bottle switch');
    ok(report.gameDefs.ids.length === 6 && report.gameDefs.ids.includes('memory') && report.gameDefs.ids.includes('timing') && report.gameDefs.events === 9, 'garden table offers 6 minigames (3 letters + 6 games = 9 event defs)');
    ok(report.newGames.memStart.mode === 'memory' && report.newGames.memStart.cards === 12 && report.newGames.memStart.domCards === 12 && report.newGames.memStart.hasExtra && report.newGames.memStart.charges === 2, 'memory game deals 12 cards in extra board and spends 1 charge');
    ok(report.newGames.memPair.collected === 1 && report.newGames.memPair.gain === report.newGames.memPair.expected && report.newGames.memPair.matchedDom === 2 && report.newGames.memPair.targets === 1, 'matching a flower pair pays per-pair reward and counts target');
    ok(report.newGames.memMismatch.busy > 0 && report.newGames.memMismatch.flippedAfter === 0 && report.newGames.memMismatch.openAfter === 0, 'mismatched memory cards flip back after busy delay');
    ok(report.newGames.memDone.currentNull && report.newGames.memDone.hidden && !report.newGames.memDone.hasExtra && report.newGames.memDone.gamesDone === 1 && report.newGames.memDone.targets === 6 && report.newGames.memDone.toast.includes('完成了「花叶配对」'), 'clearing all 6 pairs completes memory game with bonus toast');
    ok(report.newGames.timingStart.mode === 'timing' && report.newGames.timingStart.track && report.newGames.timingStart.marker && report.newGames.timingStart.hitBtn && report.newGames.timingStart.domCards === 0 && report.newGames.timingStart.charges === 1, 'timing game shows track, marker and hit button');
    ok(report.newGames.timingHit.collected === 1 && report.newGames.timingHit.gain === report.newGames.timingHit.expected && report.newGames.timingHit.targets === 7, 'timing hit pays reward when marker is inside zone');
    ok(report.newGames.timingMiss.collected === 1 && report.newGames.timingMiss.coolT > 0, 'timing miss does not score and triggers short cooldown');
    ok(report.newGames.timingDone.currentNull && report.newGames.timingDone.hidden && report.newGames.timingDone.gamesDone === 2 && report.newGames.timingDone.targets === 10 && report.newGames.timingDone.toast.includes('完成了「接露时机」'), '4 timing hits complete timing game with bonus toast');
    ok(report.newGames.memEarly.currentNull && report.newGames.memEarly.hidden && report.newGames.memEarly.toast.includes('先收下了 1 对'), 'early finish keeps memory pairs and reports unit 对');
    ok(report.grad.grad0.status.ready === false && report.grad.grad0.host && report.grad.grad0.items === 3 && report.grad.grad0.doneItems === 0 && report.grad.grad0.btnDisabled && !report.grad.grad0.seal, 'graduation progress card starts incomplete and disabled');
    ok(report.grad.grad0.firstInWishes && report.grad.grad0.wishesBeforeCodex, 'collection page order: graduation card -> wishes -> postcards/codex');
    ok(report.grad.grad1.status.bottlesOwned === 5 && report.grad.grad1.status.worldsPlanted === 2 && report.grad.grad1.status.postcardsOwned === 1 && !report.grad.grad1.status.ready && report.grad.grad1.btnDisabled && !report.grad.grad1.seal, 'partial graduation progress tracks 5/9 bottles, 2/6 plants, 1/4 postcards');
    ok(report.grad.gradReady.status.ready && report.grad.gradReady.readyClass && report.grad.gradReady.seal && !report.grad.gradReady.btnDisabled && report.grad.gradReady.btnText.includes('翻开毕业纪念页') && report.grad.gradReady.doneItems === 3, 'full collection unlocks graduation card, seal and button');
    ok(report.grad.gradModal.open && report.grad.gradModal.label === '花园毕业纪念页' && report.grad.gradModal.title === '四季集齐 · 毕业纪念' && report.grad.gradModal.poster && report.grad.gradModal.posterLen > 5000 && report.grad.gradModal.saveBtn && report.grad.gradModal.shareBtn, 'graduation modal shows poster image + save/share buttons');
    ok(report.grad.gradUrlLen > 5000 && report.grad.gradShare.includes('毕业啦') && report.grad.gradShare.includes('TINY TERRARIUM') && report.grad.gradShare.includes('github.io/rain/tiny-terrarium') && report.grad.gradCopied.includes('毕业啦') && report.grad.gradShareToast.includes('已复制'), 'graduation share text copies with game name, stats and URL');
    ok(report.grad.gradSaved.length === 1 && report.grad.gradSaved[0].href.startsWith('data:image/png;base64,') && report.grad.gradSaved[0].name.includes('毕业纪念') && report.grad.gradSaved[0].name.endsWith('.png') && report.grad.gradSaveToast.includes('已保存'), 'graduation poster downloads as PNG with season filename');
    ok(report.grad.pcModal.open && report.grad.pcModal.saveBtn && report.grad.pcModal.shareBtn && report.grad.pcUrlLen > 2000 && report.grad.pcShare.includes('春 · 樱信') && report.grad.pcShare.includes('tiny-terrarium'), 'postcard modal offers save image + copy share text');
    ok(report.grad.pcSaved.length === 1 && report.grad.pcSaved[0].href.startsWith('data:image/png;base64,') && report.grad.pcSaved[0].name.includes('明信片') && report.grad.pcSaved[0].name.includes('春-樱信') && report.grad.pcSaveToast.includes('已保存') && report.grad.pcCopied.includes('春 · 樱信') && report.grad.pcShareToast.includes('已复制'), 'postcard saves PNG and copies unified share copy');
    ok(report.grad.insideShare.exists && report.grad.insideShare.copied === report.grad.insideShare.expected && report.grad.insideShare.copied.includes('樱庭瓶') && report.grad.insideShare.copied.includes('tiny-terrarium') && report.grad.insideShare.toast.includes('已复制'), 'inside view share button copies bottle share text with URL');
    ok(report.grad.welcomeInfo.pCount === 3 && report.grad.welcomeInfo.len < 190 && report.grad.helpInfo.open && report.grad.helpInfo.items === 7 && report.grad.helpInfo.notes === 3 && report.grad.helpInfo.hasRange, 'welcome trimmed to 3 lines; help split into 7 short items + 3 notes with volume sliders');
    ok(report.grad.coachDuringGrace === false && report.grad.coachAfterGrace.on && report.grad.coachAfterGrace.tools && report.grad.coachAfterGrace.text.includes('器具页'), 'coach tips wait out grace period after welcome then fire when actionable');
    ok(report.save.roundtrip && report.save.badRejected, 'save code export/decode roundtrip');
    ok(pageErrors.length === 0, 'zero runtime/console errors' + (pageErrors.length ? `: ${pageErrors.slice(0, 3).join(' | ')}` : ''));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try {
      if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      else child.kill('SIGKILL');
    } catch (e) {}
    try { child.kill(); } catch (e) {}
    await sleep(350);
    try { rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }
}

await runBrowser();
if (failures){
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
} else {
  console.log('\nAll checks passed.');
}
