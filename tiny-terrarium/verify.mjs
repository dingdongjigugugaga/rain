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
