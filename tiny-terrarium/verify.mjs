#!/usr/bin/env node
/* 一捧春山 · 零依赖回归脚本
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
const bgmMatch = html.match(/<script type="application\/json" id="ttBgm">([\s\S]*?)<\/script>/);
let bgmStatic = null;
try { bgmStatic = bgmMatch ? JSON.parse(bgmMatch[1]) : null; } catch (e) { bgmStatic = null; }
const bgmStaticKeys = ['sunny', 'rain', 'breeze', 'jp', 'nl', 'fr', 'mx', 'cn', 'in'];
const bgmPrefix = 'data:audio/mpeg;base64,';
ok(!!bgmStatic && bgmStaticKeys.every((k) => bgmStatic[k] && bgmStatic[k].license === 'CC0' && bgmStatic[k].artist === 'HoliznaCC0' && /^https:\/\/freemusicarchive\.org\/music\/holiznacc0\/.+/.test(bgmStatic[k].source) && bgmStatic[k].bytes > 300000) && new Set(bgmStaticKeys.map((k) => bgmStatic[k].source)).size === 9, '9 embedded real CC0 music tracks (3 weather + 6 country) from HoliznaCC0 / FMA');
ok(!!bgmStatic && bgmStaticKeys.every((k) => {
  const d = bgmStatic[k].data || '';
  const b64 = d.startsWith(bgmPrefix) ? d.slice(bgmPrefix.length) : '';
  return b64.length > 400000 && Buffer.from(b64, 'base64').length === bgmStatic[k].bytes;
}), 'each of the 9 embedded MP3 data URLs decodes to its declared byte size');
ok(['dewRush', 'sortDew', 'holdDew', 'cupDew', 'memory', 'timing'].every((id) => new RegExp(`id:'${id}'`).test(html)) && !/id:'(meteor|rainCatch|seedChase)'/.test(html), 'garden table now has 6 distinct minigames including sort/hold/cup');
ok(/const INSIDE_PALS = \{/.test(html) && /function drawInsidePals\(/.test(html) && /function triggerInsidePal\(/.test(html) && /function startInsideWind\(/.test(html) && /function insideSkySpot\(/.test(html), 'inside companions, sky spot and hold-to-wind helpers present');
ok(/const INSIDE_GUEST = \{/.test(html) && /function resetInsideGuest\(/.test(html) && /function insideGuestPick\(/.test(html) && /function insideGuestAdvance\(/.test(html), 'invited companions stay in bottles while uninvited ones only visit occasionally');
ok(/function drawMountainScene\(/.test(html) && /function openWindowView\(/.test(html) && /id="windowSceneCanvas"/.test(html) && /function panoCreekA\(/.test(html) && /function drawCozyCottage\(/.test(html) && /function drawBottleRiser\(/.test(html) && /function tapLockedBottle\(/.test(html) && /const GAME_RECHARGE = 120;/.test(html), 'room wall, bottle riser, full-screen 360° mountain/creek/cottage window scene, locked bottle hints and 2-minute charge recovery present');
ok(/function showPlantStory\(/.test(html) && /function showBottleStory\(/.test(html) && /story:'它总是悄悄伏在土面/.test(html) && /story:'三月的风从远山那边吹来/.test(html) && /function roomBoardNote\(/.test(html) && /function drawInsidePanoBackdrop\(/.test(html) && /function insidePanoShift\(/.test(html) && /PANO_FOV_FULL/.test(html), 'plant & bottle stories, room weather boards, 360° inside-bottle panorama and 360° window scene helpers present');
ok(/id:'dewbowl'/.test(html) && /id:'hourglass'/.test(html) && /id:'wishbell'/.test(html) && /dewbowl: ico\(/.test(html) && /hourglass: ico\(/.test(html) && /wishbell: ico\(/.test(html) && /pal\(\)\{/.test(html), 'three new tools, their icons and pal purchase sound present');
ok(/<title>一捧春山 · A HANDFUL OF SPRING<\/title>/.test(html) && /<h1>一捧春山<\/h1>/.test(html) && /<span class="en">A HANDFUL OF SPRING<\/span>/.test(html) && !/瓶中花园|TINY TERRARIUM/.test(html), 'new brand 一捧春山 / A HANDFUL OF SPRING replaces old name');
ok(/function drawWindowFestoon\(/.test(html) && /function drawSillLife\(/.test(html) && /function drawPictureFrame\(/.test(html) && /function drawHerbRail\(/.test(html) && /function drawHangingPlanter\(/.test(html) && /function drawReadingShelf\(/.test(html) && /function drawApron\(/.test(html) && /function drawStrawHat\(/.test(html) && /function drawWallClock\(/.test(html) && /function drawRoomDecor\(/.test(html) && /function drawRoomMotes\(/.test(html) && /drawRoomWindow\(t, pal\);\s*drawRoomDecor\(t, pal\);\s*drawTable\(t, pal\);/.test(html) && /drawDeskBottles\(t, pal\);\s*drawRoomMotes\(t, pal\);\s*drawRain\(t\);/.test(html), 'room has lived-in decor (festoon lights, sill cat/plant, picture frames, herb rail, hanging planter, reading shelf, apron, straw hat, wall clock, light motes) wired into render order');
const motifSrc = html.slice(html.indexOf('function insidePanoMotif('), html.indexOf('function drawInsidePanoBackdrop('));
ok(/function insidePanoMotif\(/.test(motifSrc) && /function drawInsidePanoBackdrop\(/.test(html) && /Math\.sin\(a \* 5 \+ layer \* 2\.1\)/.test(html) && !/Math\.sin\(a \* 5\.3/.test(html) && /function insidePanoMotif\(c, id, kind, x, baseY, s, t, night, cols, th, seed\)/.test(html) && /const sd = seed == null \? 0 : seed;/.test(html) && motifSrc.length > 4000 && !/rnd\([^)]*\bx\b/.test(motifSrc) && !/Math\.sin\(t[^)]*\bx\b/.test(motifSrc), 'panorama ridge waves use integer frequencies and motif randomness/sway derive from fixed seed instead of screen x');
ok(/soilTop = mainMode/.test(html) && /const gateAng = -1\.35;/.test(html) && ['trellis','shed','wheelbarrow','birdbath','clothesline','bench','wateringcan','gate'].every((k) => new RegExp(`kind:'${k}', s:`).test(html)) && /insidePanoMotif\(c, id, pr\.kind, px0, gy, ps, t, night, cols, th, pr\.seed\)/.test(html), 'main bottle 360° garden shares warm soil and ring fence with gate plus storybook props');
ok(/function drawInsideSceneLegacy\(c, t, id, nowSec, skipGlass, floraOnly\)/.test(html) && /drawInsideSceneLegacy\(lc, t, id, nowSec, true, true\)/.test(html) && !/drawInsideSceneLegacy\(lc, t, id, nowSec, true\);/.test(html) && /const lx = x - insidePanoShift\(W\);/.test(html) && /const fw = id === 'main' \? 0\.07 : 0\.06;/.test(html), 'bottle interiors composite flora over one 360° world with soft-edged shifting layer and shift-aware main plant hit-testing');
ok(/const WEATHER_KEYS = \['sunny', 'rain', 'breeze'\]/.test(html) && /const WEATHER_WEIGHTS = \{/.test(html) && /const WEATHER_MUSIC = \{/.test(html) && /function randomWeather\(exclude\)/.test(html) && /function nextWeatherDelay\(\)/.test(html) && /function ensureAmbBed\(/.test(html) && /function updateAmbBed\(/.test(html) && /Sound\.setWeather\(state\.weather\)/.test(html), 'weighted random weather, continuous ambience bed and weather-conditioned music helpers present');
ok(/function drawWindowGlassWeather\(/.test(html) && /function windowGlassRainDrops\(/.test(html) && /function drawWindowChime\(/.test(html) && /drawWindowFestoon\(r, n, t, small\);\s*drawWindowChime\(r, n, t, small\);/.test(html) && /const windPulse = state\.weather === 'rain'/.test(html) && /const tw = 0\.82 \+ 0\.18 \* Math\.sin\(t \* 1\.15/.test(html), 'room window glass shows drifting rain drops and fog on wet days, curtains and chime answer the wind, festoon lights twinkle');
ok(/function sillCatMetrics\(/.test(html) && /function teaCupMetrics\(/.test(html) && /function readingShelfMetrics\(/.test(html) && /function wallClockMetrics\(/.test(html) && /function roomLifeHitAt\(/.test(html) && /function performRoomLife\(/.test(html) && /const ROOM_LIFE_LINES = \{/.test(html) && /roomLife: \{ cat: 0, tea: 0, record: 0, clock: 0, allDone: false \}/.test(html) && /const rl = raw\.roomLife/.test(html) && /const roomHit = roomLifeHitAt\(px, py\);\s*if \(roomHit\)\{ performRoomLife\(roomHit\.id\); return; \}\s*\/\/ 点中房间里的窗户/.test(html), 'clickable room life (sill cat, tea, turntable, wall clock) shares metric helpers, takes pointer priority before the window and saves roomLife counters');
ok(/roomCat\(\)\{/.test(html) && /roomTea\(\)\{/.test(html) && /roomRecord\(\)\{/.test(html) && /roomClock\(\)\{/.test(html) && /roomAll\(\)\{/.test(html) && /function toggleMusicSetting\(/.test(html) && /musicBtnEl\.addEventListener\('click', toggleMusicSetting\)/.test(html), 'room life interactions have dedicated WebAudio feedback and a shared music toggle helper');
ok(/const PAL_ROAM = \{\}/.test(html) && /function palRoamOf\(/.test(html) && /function updatePalRoam\(/.test(html) && /updatePalRoam\(dt\);/.test(html) && /PAL_DRAW\.spider = function/.test(html) && /st\.mode === 'perch'/.test(html) && /st\.mode === 'hop'/.test(html) && /st\.mode === 'climb'/.test(html) && /const wander = Math\.sin\(wa\)/.test(html) && /for \(let i = 0; i < 6; i\+\+\)\{\s*const ph = i \* 1\.7/.test(html), 'main-bottle companions roam (walk, hop, fly, perch, spider silk) instead of staying pinned as stickers');
ok(/const INSIDE_PAL_GOLDEN = 2\.399963/.test(html) && /function insidePalHash\(/.test(html) && /function insidePalUnit\(/.test(html) && /const onscreen = Math\.abs\(da\) <= INSIDE_PANO_FOV \* 0\.5/.test(html) && /if \(!pal\.onscreen\) continue;/.test(html) && /if \(pal\.face < 0\) c\.scale\(-1, 1\)/.test(html) && /handleInsideTap\(x, y\);/.test(html) && /insideMainPlantAt\(x - insidePanoShift\(W\), y\)/.test(html), 'inside-bottle companions live in the ring world, project with camera yaw and skip off-screen sprites instead of sticking to the screen');
ok(/const HOME_ROOMS = \{/.test(html) && /study: \{ name: '园艺房'/.test(html) && /living: \{ name: '客厅'/.test(html) && /bedroom: \{ name: '卧室'/.test(html) && /sunroom: \{ name: '阳光房'/.test(html) && /id="houseNav"/.test(html) && /data-room="study"/.test(html) && /data-room="living"/.test(html) && /data-room="bedroom"/.test(html) && /data-room="sunroom"/.test(html) && /function setHomeRoom\(/.test(html) && /function drawLivingRoom\(/.test(html) && /function drawBedroomRoom\(/.test(html) && /function drawSunroomRoom\(/.test(html) && /if \(homeRoom === 'study'\)\{/.test(html) && /function livingCatLayout\(/.test(html) && /function bedroomCatLayout\(/.test(html) && /function sunroomCatLayout\(/.test(html), 'cozy house expands to four switchable rooms (study, living, bedroom, sunroom) with a room dock and per-room cat walkways');
ok(/function catUpdate\(/.test(html) && /function houseCatMetrics\(/.test(html) && /function drawHouseCat\(/.test(html) && /function drawCatWalking\(/.test(html) && /function drawCatSitting\(/.test(html) && /function drawCatJumping\(/.test(html) && /const meow = \(f, delay, pan\) =>/.test(html) && /meow\(620, 0, -0\.08\)/.test(html) && /meow\(700, 0\.27, 0\.03\)/.test(html) && /meow\(560, 0\.58, 0\.1\)/.test(html) && /cat: \['喵～', '喵喵！', '喵呜～'/.test(html) && /size: isCat \? Math\.round\(clamp\(11 \+ view\.S \* 0\.6, 11, 13\)\)/.test(html) && /function houseSpecialHitAt\(/.test(html) && /function performHouseSpecial\(/.test(html) && /roomFire\(\)\{/.test(html) && /roomLamp\(\)\{/.test(html) && /roomMist\(\)\{/.test(html), 'the cat walks/sits/sleeps/jumps between perches, meows three times with a smaller whisper text, and rooms offer clickable fire/lamp/mist details');
ok(/const fxVisible = \(f\) => f\.room \? f\.room === homeRoom : inStudy;/.test(html) && /if \(!fxVisible\(p\)\) continue;/.test(html) && /if \(!fxVisible\(tx\)\) continue;/.test(html) && /homeRoom !== 'study' \|\| !spawnFlyDrop\(x, y\)/.test(html) && /if \(homeRoom !== 'study' \|\| REDUCED \|\| !flyLayerEl/.test(html) && /if \(room !== 'study'\) clearFlyDrops\(\);/.test(html) && /text: line, age: 0, life: isCat \? 1\.9 : 2\.25, color: col, room: homeRoom/.test(html) && /text: houseJoy\.fire \? '炉火噼啪，屋子暖起来了'/.test(html), 'dew/bottle-world fx (floating gains, droplets, ripples, fly drops) render only in the study while room-tagged house fx show only in their own room');
ok(/id="ttRoomBgm"/.test(html) && /const BGM_XFADE = 2600/.test(html) && /bgmOldEl/.test(html) && /function roomBgmTracks\(/.test(html) && /setRoom\(room\)\{/.test(html) && /Sound\.setRoom\(room\);/.test(html) && /const rk = bgmRoom \+ '_' \+ w;/.test(html) && /function bgmFadeSingle\(/.test(html) && /双播放器长交叉淡化/.test(html), 'room BGM engine uses a separate ttRoomBgm bank, per-room weather keys, setRoom hooks and a 2.6s dual-player crossfade');
{
  let roomBgmOk = false, roomBgmKeys = '';
  try {
    const mm = html.match(/<script type="application\/json" id="ttRoomBgm">([\s\S]*?)<\/script>/);
    if (mm){
      const rb = JSON.parse(mm[1]);
      const need = ['living_sunny', 'living_rain', 'living_breeze', 'bedroom_sunny', 'bedroom_rain', 'bedroom_breeze', 'sunroom_sunny', 'sunroom_rain', 'sunroom_breeze'];
      roomBgmKeys = Object.keys(rb).sort().join(',');
      const titles = new Set();
      roomBgmOk = need.every((k) => {
        const t = rb[k];
        if (!t || !(t.duration >= 100) || !(t.bytes > 200000) || typeof t.label !== 'string' || !t.label) return false;
        if (typeof t.data !== 'string' || !t.data.startsWith('data:audio/mpeg;base64,')) return false;
        if (Buffer.from(t.data.split(',')[1], 'base64').length !== t.bytes) return false;
        titles.add(t.title || t.label);
        return true;
      }) && titles.size >= 9;
    }
  } catch (e) { roomBgmOk = false; }
  ok(roomBgmOk, 'ttRoomBgm embeds nine long (>=100s) distinct room+weather MP3 tracks for living/bedroom/sunroom');
}
ok(/function drawDreamWindowScene\(/.test(html) && /function drawLivingPano\(/.test(html) && /function drawBedroomPano\(/.test(html) && /function drawSunroomPano\(/.test(html) && /const WINDOW_PANO_META = \{/.test(html) && /客厅窗外的湖畔牧场/.test(html) && /卧室窗外的花园与狐狸/.test(html) && /阳光房窗外的野花草甸/.test(html) && /function roomWindowAtPoint\(/.test(html) && /function openWindowView\(room\)/.test(html) && /if \(windowSceneRoom === 'study'\) drawMountainScene\(/.test(html) && /else drawDreamWindowScene\(/.test(html) && /function panoRabbit\(/.test(html) && /function panoFox\(/.test(html) && /function panoOwl\(/.test(html) && /function panoSwan\(/.test(html) && /function panoDuck\(/.test(html) && /function panoSheep\(/.test(html) && /function panoDog\(/.test(html) && /function panoEgret\(/.test(html) && /function panoGoose\(/.test(html) && /function panoPony\(/.test(html) && /function panoDove\(/.test(html) && /function panoDragonfly\(/.test(html), 'living / bedroom / sunroom each have their own 360° window panorama populated with non-bottle wildlife (swan, duck, sheep, dog, fox, owl, dove, rabbit, egret, goose, pony)');
ok(/const CAT_BREEDS = \[/.test(html) && /name: '小橘猫'/.test(html) && /name: '奶牛猫'/.test(html) && /name: '三花猫'/.test(html) && /function catPackOf\(/.test(html) && /function catLayoutFor\(/.test(html) && /function houseCatsMetrics\(/.test(html) && /function drawHouseCats\(/.test(html) && /function drawCatSleeping\(/.test(html) && /function drawCatSitting\(/.test(html) && /function drawCatWalking\(/.test(html) && /function drawCatJumping\(/.test(html) && /function catShade\(/.test(html) && /function catStepOne\(/.test(html) && /const roomCatMates = \{\}/.test(html), 'three coat-styled cats (orange / tuxedo / calico) share the camera helpers and each keeps its own roaming state');
ok(['drawWallCatPerch','drawStudyCatNooks','drawLivingSideboard','drawLivingRadio','drawLivingCatCushion','drawLivingWallDecor','drawBedroomDresser','drawBedroomMusicBox','drawDreamcatcher','drawBedroomWallDecor','drawBedroomCatCushion','drawSunroomHangingCatBaskets','drawSunroomFloorCatBasket','drawSunroomPinwheels','drawSunroomGlassChime','drawSunroomSeedTray','studyChimeMetrics','studyShelfPlantMetrics','livingRadioMetrics','livingBlanketMetrics','bedroomMusicBoxMetrics','bedroomDreamcatcherMetrics','bedroomMobileMetrics','sunroomPinwheelMetrics','sunroomGlassChimeMetrics','sunroomSeedTrayMetrics'].every((f) => new RegExp('function ' + f + '\\(').test(html)) && ['roomChime','roomLeaf','roomRadio','roomCloth','roomMusicBox','roomDream','roomMobile','roomPinwheel'].every((m) => new RegExp(m + '\\(\\)\\{').test(html)) && /radio: true, blanket: true, musicBox: true/.test(html), 'each room gains extra furniture, cat nooks and clickable details with dedicated WebAudio feedback');
{
  let csOk = false;
  try {
    const mm = html.match(/<script type="application\/json" id="ttCatSprites">([\s\S]*?)<\/script>/);
    if (mm) {
      const cs = JSON.parse(mm[1]);
      let n = 0, okPng = true;
      for (const b of ['orange', 'tuxedo', 'calico']) {
        const raw = cs.breeds && cs.breeds[b];
        const urls = raw ? [raw.sit && raw.sit.open, raw.sit && raw.sit.blink, raw.sit && raw.sit.happy, raw.sleep, ...(raw.walk || []), ...(raw.jump || [])] : [];
        if (!raw || urls.length !== 11 || (raw.walk || []).length !== 4 || (raw.jump || []).length !== 3 || !raw.sit || !raw.sit.open || !raw.sit.blink || !raw.sit.happy) { okPng = false; break; }
        for (const u of urls) {
          n++;
          if (typeof u !== 'string' || !u.startsWith('data:image/png;base64,')) { okPng = false; continue; }
          const buf = Buffer.from(u.split(',')[1], 'base64');
          const sig = buf.length > 32 && buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
          const w = sig ? buf.readUInt32BE(16) : 0, h = sig ? buf.readUInt32BE(20) : 0, depth = buf[24], ctype = buf[25];
          if (!sig || w !== 320 || h !== 320 || depth !== 8 || ctype !== 6) okPng = false;
        }
      }
      csOk = okPng && n === 33 && cs.size === 320 && cs.version === 2 && Array.isArray(cs.anchor) && cs.anchor[0] === 0.5 && Math.abs(cs.anchor[1] - 0.9) < 0.001;
    }
  } catch (e) { csOk = false; }
  ok(csOk, 'ttCatSprites embeds 33 transparent 320px RGBA PNG frames rendered from high-detail Blender 3D models for orange / tuxedo / calico cats');
  ok(/function drawCatSprite\(/.test(html) && /const CAT_SPRITES = \{\}/.test(html) && /CAT_SPRITE_META/.test(html) && /catSpriteDrawCount/.test(html) && /drawCatSprite\(t, n, pose, breed, rise, purr\)/.test(html) && /function drawCatSleeping\(/.test(html) && /function drawCatSitting\(/.test(html) && /function drawCatWalking\(/.test(html) && /function drawCatJumping\(/.test(html) && /Blender 4\.5 3D 建模渲染/.test(html), 'sprite cats prefer Blender frames at runtime and keep the hand-drawn vector poses as fallback');
}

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
        tools: TOOLS.length,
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
      state.plants = { moss: 1 }; state.tools = Object.fromEntries(TOOLS.map((t) => [t.id, 0])); state.pals = {};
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
      // 全 9 瓶（含未解锁）都摆在桌子上：两排错落、不规则但全部可命中
      state.bottles = {};
      state.dayT = 0.42; state.weather = 'breeze'; updateCards(); resizeCanvas();
      const layLocked = deskBottleLayout();
      for (const b of BOTTLES){ state.bottles[b.id] = true; if (b.plantId){ state.worldPlants[b.plantId] = 6; state.worldAwake[b.plantId] = true; } }
      updateCards(); resizeCanvas();
      const lay = deskBottleLayout();
      const backLay = lay.filter((s) => s.tier === 'back'), frontLay = lay.filter((s) => s.tier === 'front');
      out.layout = {
        n: lay.length, back: backLay.length, front: frontLay.length, tiers: [...new Set(lay.map((s) => s.tier))].sort().join(','),
        lockedN: layLocked.length, lockedOwned: layLocked.filter((s) => s.owned).length, owned: lay.filter((s) => s.owned).length,
        hitsOk: lay.every((s) => (bottleAtPoint(s.x, s.y - 40 * s.k) || {}).id === s.b.id),
        irregular: new Set(frontLay.map((s) => s.y.toFixed(1))).size > 1 && frontLay.some((s) => Math.abs(s.rot) > 0.01) && new Set(lay.map((s) => s.x.toFixed(1))).size === 9,
        inBounds: lay.every((s) => s.x - 36 * s.k >= -2 && s.x + 36 * s.k <= view.W + 2 && s.y >= 0 && s.y <= view.H),
        kFront: +Math.max(...lay.map((s) => s.k)).toFixed(2),
      };
      // 未解锁小瓶提示 + 房间窗户看窗外青山
      {
        const savedRoom = { bottles: { ...state.bottles }, totalDew: state.totalDew, dew: state.dew, tab: activeTab, dayT: state.dayT, weather: state.weather };
        state.bottles = {}; state.totalDew = 0; state.dew = 0; updateCards(); resizeCanvas();
        const bLock = BOTTLE_BY_ID.bamboo;
        const lockSpot = deskBottleSpotOf(bLock.id);
        const rectGL = canvas.getBoundingClientRect();
        canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: rectGL.left + lockSpot.x, clientY: rectGL.top + lockSpot.y - 40 * lockSpot.k, bubbles: true }));
        const toastNeed = toastEl.textContent;
        const clickNoOpen = !modalOpen && !insideOpen;
        state.totalDew = bLock.need; state.dew = 0;
        tapLockedBottle(bLock);
        const toastCost = toastEl.textContent;
        state.dew = bLock.cost;
        tapLockedBottle(bLock);
        const lockedTap = { toastNeed, clickNoOpen, toastCost, toastReady: toastEl.textContent, tabAfter: activeTab, owned: !!state.bottles.bamboo };
        state.bottles = savedRoom.bottles; state.totalDew = savedRoom.totalDew; state.dew = savedRoom.dew; state.dayT = savedRoom.dayT; state.weather = savedRoom.weather;
        setTab(savedRoom.tab); updateCards();
        resizeCanvas();
        const winR = windowRect();
        const winHit = windowAtPoint(winR.x + winR.w / 2, winR.y + winR.h / 2);
        const winMiss = windowAtPoint(5, 5);
        let winPix = 0, winErr = '';
        try {
          const tc = document.createElement('canvas'); tc.width = 320; tc.height = 200;
          const tctx = tc.getContext('2d');
          const savedDay = state.dayT, savedWeather = state.weather, savedSeason = state.season;
          for (const [se, d, w] of [[1, 0.5, 'sunny'], [2, 0.95, 'rain'], [3, 0.32, 'breeze'], [4, 0.95, 'sunny']]){
            state.season = se; state.dayT = d; state.weather = w;
            drawMountainScene(tctx, 320, 200, 1.2 + se, { weather: w });
          }
          winPix = tctx.getImageData(160, 120, 1, 1).data[3];
          state.dayT = savedDay; state.weather = savedWeather; state.season = savedSeason;
        } catch (e) { winErr = e.message; }
        const rectGW = canvas.getBoundingClientRect();
        canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: rectGW.left + winR.x + winR.w / 2, clientY: rectGW.top + winR.y + winR.h / 2, bubbles: true }));
        await sleep(140);
        const wc = windowSceneCanvasEl;
        const wcRect = wc.getBoundingClientRect();
        const openedWin = {
          open: windowSceneOpen, visible: !windowSceneEl.hidden, bodyCls: document.body.classList.contains('is-window-open'),
          label: windowSceneEl.getAttribute('aria-label'), title: windowSceneEl.querySelector('.inside-title').textContent,
          canvas: !!wc, w: wc.width, h: wc.height, raf: windowViewRaf > 0, modal: modalOpen,
          full: Math.abs(wcRect.width - window.innerWidth) < 2 && Math.abs(wcRect.height - window.innerHeight) < 2,
          sub: windowSceneSubEl.textContent, time: windowSceneTimeEl.textContent, weather: windowSceneWeatherEl.textContent,
        };
        wc.dispatchEvent(new PointerEvent('pointermove', { clientX: wcRect.left + wcRect.width * 0.8, clientY: wcRect.top + wcRect.height * 0.3, pointerType: 'mouse', bubbles: true }));
        const parAfterMove = +windowLook.yawT.toFixed(2);
        wc.dispatchEvent(new PointerEvent('pointerdown', { clientX: wcRect.left + wcRect.width * 0.5, clientY: wcRect.top + wcRect.height * 0.6, pointerType: 'mouse', bubbles: true }));
        const interactWin = { parX: parAfterMove, ripples: windowSceneRipples.length };
        windowLook.yaw = windowLook.yawT = Math.PI;
        windowLook.pitch = windowLook.pitchT = 0;
        updateWindowSceneChrome();
        await sleep(80);
        const facing = { yaw: +windowLook.yaw.toFixed(2), sub: windowSceneSubEl.textContent };
        windowSceneBackEl.click();
        const closedWin = { open: windowSceneOpen, hidden: windowSceneEl.hidden, bodyCls: document.body.classList.contains('is-window-open'), raf: windowViewRaf };
        canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: rectGW.left + winR.x + winR.w / 2, clientY: rectGW.top + winR.y + winR.h / 2, bubbles: true }));
        await sleep(60);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        const escClosed = !windowSceneOpen && windowSceneEl.hidden && !document.body.classList.contains('is-window-open');
        let decorErr = '';
        try { for (const tt of [0.6, 4.2, 8.8]) render(tt); } catch (e) { decorErr = e.message; }
        const decorFns = ['drawRoomDecor','drawRoomMotes','drawWindowFestoon','drawSillLife','drawPictureFrame','drawHerbRail','drawHangingPlanter','drawReadingShelf','drawApron','drawStrawHat','drawWallClock'];
        const decorOk = decorFns.every((f) => typeof window[f] === 'function');
        out.room = {
          lockedTap,
          decor: { err: decorErr, fns: decorOk, count: decorFns.length },
          window: {
            inCanvas: winR.x > 0 && winR.x + winR.w <= view.W + 1 && winR.y > 0 && winR.y + winR.h < view.tableY,
            hit: winHit, miss: winMiss, pix: winPix, err: winErr, opened: openedWin, interact: interactWin, facing, closed: closedWin, escClosed,
          },
        };
      }
      // 第二十六轮：小屋日常热点（猫 / 茶 / 唱片机 / 挂钟）与天气细节
      const rlOut = {};
      let rlErr = '';
      try {
        const savedRL = {
          weather: state.weather, wTimer: state.wTimer, dayT: state.dayT, dew: state.dew,
          music: state.settings.music, sound: state.settings.sound, roomLife: { ...state.roomLife },
        };
        rlOut.fns = ['drawWindowChime','drawWindowGlassWeather','windowGlassRainDrops','roomLifeHitAt','performRoomLife','sillCatMetrics','teaCupMetrics','readingShelfMetrics','wallClockMetrics'].every((f) => typeof window[f] === 'function');
        roomJoy.catAt = roomJoy.teaAt = roomJoy.recordAt = roomJoy.clockAt = roomJoy.allAt = -99;
        roomJoy.lastId = ''; roomJoy.lastAt = -99;
        state.roomLife = { cat: 0, tea: 0, record: 0, clock: 0, allDone: false };
        state.weather = 'rain'; state.dayT = 0.58; state.settings.music = true; state.settings.sound = true;
        resizeCanvas();
        fxTexts.length = 0; fxParticles.length = 0;
        const wrL = windowRect();
        const catM = sillCatMetrics();
        const clkM = wallClockMetrics();
        const shM = readingShelfMetrics();
        const teaM = teaCupMetrics();
        const catSpot = { x: catM.x - catM.k, y: catM.y - 10 * catM.k };
        const clkSpot = { x: clkM.x, y: clkM.y };
        const recSpot = shM ? { x: shM.turntable.x, y: shM.turntable.y - 12 * shM.k } : null;
        const teaSpot = teaM.visible ? { x: teaM.x, y: teaM.y - 16 * teaM.k } : null;
        rlOut.available = { cat: !!catM, clock: !!clkM, record: !!shM, tea: !!teaM.visible };
        rlOut.hits = {
          cat: (roomLifeHitAt(catSpot.x, catSpot.y) || {}).id || '',
          clock: (roomLifeHitAt(clkSpot.x, clkSpot.y) || {}).id || '',
          record: recSpot ? ((roomLifeHitAt(recSpot.x, recSpot.y) || {}).id || '') : 'na',
          tea: teaSpot ? ((roomLifeHitAt(teaSpot.x, teaSpot.y) || {}).id || '') : 'na',
          miss: (roomLifeHitAt(4, view.H - 4) || {}).id || '',
          label: (roomLifeHitAt(catSpot.x, catSpot.y) || {}).label || '',
          centerMiss: !roomLifeHitAt(wrL.x + wrL.w / 2, wrL.y + wrL.h / 2),
        };
        const wDropsA = windowGlassRainDrops(wrL.w, wrL.h, 1.0);
        const wDropsB = windowGlassRainDrops(wrL.w, wrL.h, 2.4);
        rlOut.rain = {
          n: wDropsA.length,
          moved: wDropsA.filter((d, i) => Math.abs(d.y - wDropsB[i].y) > 0.5 || Math.abs(d.x - wDropsB[i].x) > 0.05).length,
          inside: wDropsA.every((d) => d.x >= 0 && d.x <= wrL.w && d.y >= 0 && d.y <= wrL.h),
        };
        const rectL = canvas.getBoundingClientRect();
        canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: rectL.left + catSpot.x, clientY: rectL.top + catSpot.y, pointerType: 'mouse', bubbles: true }));
        const catHover = { title: canvas.title, cursor: canvas.style.cursor };
        canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: rectL.left + catSpot.x, clientY: rectL.top + catSpot.y, bubbles: true }));
        const catClick = {
          count: state.roomLife.cat, joy: roomJoy.catAt > 0,
          fx: fxTexts.map((x) => x.text), particles: fxParticles.length,
          open: windowSceneOpen || insideOpen || modalOpen,
        };
        let teaClick = { skipped: true };
        if (teaSpot){
          canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: rectL.left + teaSpot.x, clientY: rectL.top + teaSpot.y, bubbles: true }));
          teaClick = {
            count: state.roomLife.tea, joy: roomJoy.teaAt > 0,
            fx: fxTexts.some((x) => x.text === roomJoy.lastLine),
            open: windowSceneOpen || insideOpen || modalOpen,
          };
        }
        canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: rectL.left + clkSpot.x, clientY: rectL.top + clkSpot.y, bubbles: true }));
        const clockClick = { count: state.roomLife.clock, joy: roomJoy.clockAt > 0, open: windowSceneOpen || insideOpen || modalOpen };
        let recClick = { skipped: true };
        if (recSpot){
          canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: rectL.left + recSpot.x, clientY: rectL.top + recSpot.y, bubbles: true }));
          const off = { count: state.roomLife.record, music: state.settings.music, bodyOff: document.body.classList.contains('is-music-off') };
          canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: rectL.left + recSpot.x, clientY: rectL.top + recSpot.y, bubbles: true }));
          recClick = {
            off,
            on: { count: state.roomLife.record, music: state.settings.music, bodyOff: document.body.classList.contains('is-music-off') },
            open: windowSceneOpen || insideOpen || modalOpen,
          };
        }
        rlOut.done = {
          allDone: state.roomLife.allDone === true,
          counts: [state.roomLife.cat, state.roomLife.tea, state.roomLife.record, state.roomLife.clock].join(','),
          celebrateText: fxTexts.some((x) => x.text.includes('四样小物')),
          toast: toastEl.textContent,
        };
        const codeRL = exportSaveCode();
        const decodedRL = decodeSaveCode(codeRL);
        rlOut.save = {
          roundtrip: !!decodedRL && !!decodedRL.roomLife && decodedRL.roomLife.cat === 1 && decodedRL.roomLife.tea === 1 &&
            decodedRL.roomLife.record === 2 && decodedRL.roomLife.clock === 1 && decodedRL.roomLife.allDone === true,
        };
        const normRL = normalizeState({ roomLife: { cat: -3, tea: '7', record: 2.9, clock: 'x', allDone: 1 } }).roomLife;
        rlOut.norm = { cat: normRL.cat, tea: normRL.tea, record: normRL.record, clock: normRL.clock, allDone: normRL.allDone };
        // 窗口中心仍归窗户；猫的热点不抢中心
        canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: rectL.left + wrL.x + wrL.w / 2, clientY: rectL.top + wrL.y + wrL.h / 2, pointerType: 'mouse', bubbles: true }));
        const winHover = { title: canvas.title, cursor: canvas.style.cursor };
        canvas.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
        const leave = { title: canvas.title, cursor: canvas.style.cursor };
        // 雨天、被摸、被抿、报时、唱片旋转同时跑多帧渲染
        for (const [tt, catA, teaA, clkA, recA] of [[0.5, 0.2, 0.2, 0.2, 0.2], [2.2, 0.7, 0.8, 3.8, 0.9], [6.4, 4.2, 4.2, 4.2, 4.2], [10.8, 12, 12, 1.5, 1.5]]){
          curTime = tt; roomJoy.catAt = tt - catA; roomJoy.teaAt = tt - teaA; roomJoy.clockAt = tt - clkA; roomJoy.recordAt = tt - recA;
          render(tt);
        }
        rlOut.swift = { catHover, catClick, teaClick, clockClick, recClick, winHover, leave };
        // 恢复现场与界面音量状态
        state.weather = savedRL.weather; state.wTimer = savedRL.wTimer; state.dayT = savedRL.dayT; state.dew = savedRL.dew;
        state.settings.music = savedRL.music; state.settings.sound = savedRL.sound;
        syncMusicBtn(); Sound.musicSync();
        state.roomLife = savedRL.roomLife;
        roomJoy.catAt = roomJoy.teaAt = roomJoy.recordAt = roomJoy.clockAt = roomJoy.allAt = -99;
        roomJoy.lastId = ''; roomJoy.lastAt = -99;
        canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: rectL.left + 5, clientY: rectL.top + 5, pointerType: 'mouse', bubbles: true }));
        canvas.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
        fxTexts.length = 0; fxParticles.length = 0;
      } catch (e) { rlErr = e.message || String(e); }
      rlOut.err = rlErr;
      out.roomLife = rlOut;
      // 第二十九轮：春山小屋（四房间 + 会走动的小橘猫 + 喵喵叫 + 小字）
      const hsOut = {};
      let hsErr = '';
      try {
        const savedRoomH = homeRoom;
        const savedCatsH = JSON.parse(JSON.stringify(roomCats));
        const savedHouseJoy = { ...houseJoy };
        const savedRLH = { ...state.roomLife };
        const savedFxH = fxTexts.length, savedCurH = curTime;
        const savedWeatherH = state.weather, savedDayTH = state.dayT, savedMusicH = state.settings.music;
        hsOut.rooms = Object.keys(HOME_ROOMS).join(',');
        hsOut.navBtns = document.querySelectorAll('#houseNav .room-btn').length;
        const btnLiving = document.querySelector('#houseNav .room-btn[data-room="living"]');
        if (btnLiving) btnLiving.click();
        hsOut.switchClick = {
          room: homeRoom,
          active: btnLiving ? btnLiving.classList.contains('is-active') : false,
          banner: roomBannerEl.classList.contains('is-on'),
          bannerName: roomBannerNameEl.textContent,
        };
        // 客厅里点窗中心不该开窗外全屏（瓶子/窗户只在园艺房可点）
        const wL = windowRect(), rectH = canvas.getBoundingClientRect();
        canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: rectH.left + wL.x + wL.w / 2, clientY: rectH.top + wL.y + wL.h / 2, bubbles: true }));
        hsOut.noWindowInLiving = !windowSceneOpen && !insideOpen && !modalOpen;
        hsOut.flyHidden = { spawn: spawnFlyDrop(60, 60), len: flyDrops.length, layerKids: flyLayerEl ? flyLayerEl.children.length : 0 };
        const roomIdsH = ['study', 'living', 'bedroom', 'sunroom'];
        hsOut.catRoam = {};
        for (const room of roomIdsH){
          homeRoom = room;
          const st = catStateOf(room);
          st.node = 0; st.mode = 'walk'; st.dir = 1; st.u = 0.2; st.timer = 9; st.jump = null;
          const seen = new Set();
          let minX = Infinity, maxX = -Infinity, maxJump = 0, okBounds = true;
          for (let i = 0; i < 1600; i++){
            catUpdate(0.05);
            const p = houseCatMetrics(room);
            seen.add(p.mode);
            if (p.mode === 'jump') maxJump = Math.max(maxJump, p.dy);
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.x < -60 || p.x > view.W + 60 || p.y < -60 || p.y > view.H + 60) okBounds = false;
          }
          hsOut.catRoam[room] = {
            modes: [...seen].sort().join(','), range: +(maxX - minX).toFixed(1),
            jump: +maxJump.toFixed(1), bounds: okBounds, nodes: houseCatLayout(room).nodes.length,
          };
        }
        // 点猫：小小的一句喵 + 计数
        homeRoom = 'study'; catStateOf('study');
        roomJoy.catAt = -99; roomJoy.lastId = ''; roomJoy.lastAt = -99;
        fxTexts.length = 0; state.roomLife = { cat: 0, tea: 0, record: 0, clock: 0, allDone: false };
        const catRes = performRoomLife('cat');
        const catTx = fxTexts[fxTexts.length - 1] || {};
        hsOut.catClick = { line: catRes && catRes.line, size: catTx.size || 0, life: +(catTx.life || 0).toFixed(2), count: state.roomLife.cat, mode: catStateOf('study').mode, room: catTx.room || '' };
        const inter = {};
        homeRoom = 'living';
        const fireM = livingFireMetrics();
        inter.fireHit = (houseSpecialHitAt(fireM.cx, fireM.baseY - fireM.h * 0.2) || {}).kind || '';
        const fireBefore = houseJoy.fire;
        performHouseSpecial('fire');
        inter.fireToggled = houseJoy.fire !== fireBefore;
        inter.fireRoom = (fxTexts[fxTexts.length - 1] || {}).room || '';
        houseJoy.fire = fireBefore;
        const lmL = livingLampMetrics();
        inter.lampHit = (houseSpecialHitAt(lmL.x, lmL.topY) || {}).kind || '';
        const lampBefore = houseJoy.lamp;
        performHouseSpecial('lamp');
        inter.lampToggled = houseJoy.lamp !== lampBefore;
        houseJoy.lamp = lampBefore;
        homeRoom = 'bedroom';
        const stB = bedroomNightstandMetrics();
        inter.bedLampHit = (houseSpecialHitAt(stB.cx, stB.topY - 20) || {}).kind || '';
        homeRoom = 'sunroom';
        const canS = sunroomCanMetrics();
        inter.mistHit = (houseSpecialHitAt(canS.cx, canS.topY + 10) || {}).kind || '';
        houseJoy.mistAt = -99;
        performHouseSpecial('mist');
        inter.mistOn = curTime - houseJoy.mistAt < 0.5;
        hsOut.inter = inter;
        // 四个房间在白天/夜晚/雨天都渲染无异常
        const roomErrs = [];
        for (const room of roomIdsH){
          homeRoom = room;
          for (const [tt, dayT, wt] of [[1.1, 0.5, 'sunny'], [4.3, 0.93, 'rain'], [8.8, 0.3, 'breeze']]){
            state.dayT = dayT; state.weather = wt; curTime = tt;
            try {
              ctx.setTransform(view.DPR || 1, 0, 0, view.DPR || 1, 0, 0);
              render(tt);
            } catch (e) { roomErrs.push(room + ':' + (e.message || e)); }
          }
        }
        hsOut.renErr = roomErrs.join('|');
        homeRoom = savedRoomH;
        syncHouseNav();
        roomBannerEl.classList.remove('is-on');
        roomFade = 0;
        state.weather = savedWeatherH;
        state.dayT = savedDayTH;
        Sound.setRoom(savedRoomH);
        Sound.setWeather(savedWeatherH);
        state.settings.music = savedMusicH;
        state.roomLife = savedRLH;
        Object.assign(houseJoy, savedHouseJoy);
        roomJoy.catAt = -99; roomJoy.lastId = ''; roomJoy.lastAt = -99;
        fxTexts.length = 0;
        curTime = savedCurH;
        for (const k in roomCats) delete roomCats[k];
        Object.assign(roomCats, savedCatsH);
      } catch (e) { hsErr = e.message || String(e); }
      hsOut.fatal = hsErr;
      out.house = hsOut;
      // 第三十轮：每个房间自己的长 BGM（随天气切换、双播放器长交叉淡化）
      const rbOut = {};
      let rbErr = '';
      try {
        const savedRH = homeRoom, savedWeatherB = state.weather, savedDayTB = state.dayT, savedMusicB = state.settings.music;
        state.settings.music = false; // 只校验选曲元数据与键，不实际播放
        const combos = [];
        const keysB = new Set(), labelsB = new Set(), titlesB = new Set();
        let badInfo = 0;
        for (const room of ['living', 'bedroom', 'sunroom']){
          setHomeRoom(room, true);
          for (const w of ['sunny', 'rain', 'breeze']){
            state.weather = w; Sound.setWeather(w);
            const mi = Sound.musicInfo();
            combos.push({ room, w, theme: mi.theme, label: mi.themeLabel, track: mi.track, roomField: mi.room, place: mi.placeTheme });
            keysB.add(mi.theme); labelsB.add(mi.themeLabel); titlesB.add(mi.track);
            if (mi.theme !== room + '_' + w || mi.room !== room || mi.placeTheme !== 'default' || !mi.track) badInfo++;
          }
        }
        setHomeRoom('study', true);
        const studyB = {};
        for (const w of ['sunny', 'rain', 'breeze']){
          state.weather = w; Sound.setWeather(w);
          const mi = Sound.musicInfo();
          studyB[w] = { theme: mi.theme, label: mi.themeLabel, track: mi.track };
        }
        // 进异国瓶时国家曲优先；回小屋恢复当前房间 + 天气曲
        state.weather = 'rain'; Sound.setWeather('rain');
        setHomeRoom('living', true);
        const livingRainLabel = Sound.musicInfo().themeLabel;
        Sound.setTheme('in');
        const inBottleB = { theme: Sound.musicInfo().theme, label: Sound.musicInfo().themeLabel };
        Sound.setRoom('bedroom');
        const inBottleB2 = { theme: Sound.musicInfo().theme };
        Sound.setTheme('default');
        const backHomeB = { theme: Sound.musicInfo().theme, label: Sound.musicInfo().themeLabel };
        const bedroomRainB = combos.find((c) => c.theme === 'bedroom_rain') || {};
        rbOut.combos = combos;
        rbOut.unique = { keys: keysB.size, labels: labelsB.size, titles: titlesB.size, badInfo };
        rbOut.study = studyB; rbOut.inBottle = inBottleB; rbOut.inBottle2 = inBottleB2; rbOut.backHome = backHomeB; rbOut.livingRainLabel = livingRainLabel; rbOut.bedroomRainLabel = bedroomRainB.label || '';
        const rm = [];
        try {
          const parsedB = JSON.parse(document.getElementById('ttRoomBgm').textContent);
          for (const k of Object.keys(parsedB)) rm.push({ k, dur: parsedB[k].duration || 0, bytes: parsedB[k].bytes || 0, label: parsedB[k].label || '', mp3: String(parsedB[k].data || '').startsWith('data:audio/mpeg;base64,') });
        } catch (e) {}
        rbOut.tracksMeta = rm;
        Sound.setTheme('default');
        state.weather = savedWeatherB; state.dayT = savedDayTB;
        Sound.setWeather(savedWeatherB);
        setHomeRoom(savedRH, true);
        Sound.setRoom(savedRH);
        roomBannerEl.classList.remove('is-on');
        roomFade = 0;
        state.settings.music = savedMusicB;
        if (savedMusicB) Sound.musicSync();
      } catch (e) { rbErr = e.message || String(e); }
      rbOut.fatal = rbErr;
      out.roomBgm = rbOut;
      // 第三十一轮：各房间不同的窗外风景、三只猫与新增家具互动
      const r31Out = {};
      let r31Err = '';
      try {
        const saved31 = {
          home: homeRoom, weather: state.weather, dayT: state.dayT, season: state.season,
          roomLife: { ...state.roomLife }, joy: { ...houseJoy }, fxLen: fxTexts.length,
          cur: curTime, music: state.settings.music, sound: state.settings.sound,
        };
        state.settings.music = false; state.settings.sound = false;
        homeRoom = 'study'; syncHouseNav(); roomBannerEl.classList.remove('is-on'); roomFade = 0;
        const r31Rooms = ['study', 'living', 'bedroom', 'sunroom'];
        r31Out.windows = {};
        for (const r of r31Rooms) {
          homeRoom = r;
          const rectW = canvas.getBoundingClientRect();
          let px = 0, py = 0;
          if (r === 'study'){ const w = windowRect(); px = w.x + w.w / 2; py = w.y + w.h / 2; }
          else if (r === 'living'){ const w = livingWindowMetrics(); px = w.x + w.w / 2; py = w.y + w.h / 2; }
          else if (r === 'bedroom'){ const w = bedroomWindowMetrics(); px = w.cx; py = w.cy; }
          else { px = view.W * 0.42; py = view.H * 0.28; }
          const hitPoint = !!roomWindowAtPoint(px, py, r);
          hoverRoom = null; hoverWindow = false; hoverBottleId = null; canvas.title = ''; canvas.style.cursor = '';
          canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: rectW.left + px, clientY: rectW.top + py, pointerType: 'mouse', bubbles: true }));
          const tip = canvas.title, cursor = canvas.style.cursor;
          canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: rectW.left + px, clientY: rectW.top + py, bubbles: true }));
          const opened = {
            open: windowSceneOpen, room: windowSceneRoom, aria: windowSceneEl.getAttribute('aria-label'),
            title: windowSceneEl.querySelector('.inside-title').textContent, sub0: windowSceneSubEl.textContent, subPi: '',
          };
          const frameErrs = [];
          for (const yaw of [0, 1.35, Math.PI]) {
            windowLook.yaw = windowLook.yawT = yaw; windowLook.pitch = windowLook.pitchT = 0;
            for (const [dt, wt] of [[0.5, 'sunny'], [0.93, 'rain'], [0.28, 'breeze']]) {
              state.dayT = dt; state.weather = wt;
              try { updateWindowSceneChrome(); windowViewFrame(3.3); } catch (e) { frameErrs.push(yaw + ':' + e.message); }
            }
            if (Math.abs(yaw - Math.PI) < 0.01) opened.subPi = windowSceneSubEl.textContent;
          }
          opened.frameErrs = frameErrs.join('|');
          try {
            const cv = document.createElement('canvas'); cv.width = 360; cv.height = 240;
            const cx2 = cv.getContext('2d');
            state.dayT = 0.5; state.weather = 'sunny';
            if (r === 'study') drawMountainScene(cx2, 360, 240, 2.2, { yaw: 0, fov: PANO_FOV_FULL, pitch: 0, weather: 'sunny' });
            else drawDreamWindowScene(cx2, 360, 240, 2.2, { room: r, yaw: 0, fov: PANO_FOV_FULL, pitch: 0, weather: 'sunny' });
            const dd = cx2.getImageData(0, 0, 360, 240).data;
            let sx = 0, sy = 0, sb = 0, n = 0;
            for (let i = 0; i < dd.length; i += 16 * 4){ sx += dd[i]; sy += dd[i + 1]; sb += dd[i + 2]; n++; }
            opened.pix = { r: Math.round(sx / n), g: Math.round(sy / n), b: Math.round(sb / n), n };
          } catch (e) { opened.pix = { err: e.message || String(e) }; }
          if (windowSceneOpen) closeWindowView();
          r31Out.windows[r] = { hitPoint, tip, cursor, opened };
          state.dayT = 0.5; state.weather = 'sunny';
        }
        canvas.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
        // three cats per room
        r31Out.cats = {};
        for (const r of r31Rooms) {
          homeRoom = r;
          for (const k in roomCats) delete roomCats[k];
          for (const k in roomCatMates) delete roomCatMates[k];
          catStateOf(r); catPackOf(r);
          const initCats = houseCatsMetrics(r);
          const entry = {
            names: initCats.map((c) => c.catName), k: initCats.map((c) => +c.k.toFixed(2)),
            layoutNodes: [0, 1, 2].map((i) => catLayoutFor(r, i).nodes.length),
          };
          const pack = catPackOf(r);
          roomJoy.catAt = -99; roomJoy.catWhich = -1;
          for (let i = 0; i < 3; i++){
            const nn = catLayoutFor(r, i).nodes.length;
            pack[i].node = i % nn; pack[i].mode = 'walk'; pack[i].dir = 1; pack[i].u = 0.2; pack[i].timer = 9; pack[i].jump = null;
          }
          const seen = [new Set(), new Set(), new Set()];
          const maxJump = [0, 0, 0];
          let bounds = true;
          for (let step = 0; step < 3200; step++) {
            catUpdate(0.05);
            let allSeen = step >= 1399;
            for (let i = 0; i < 3; i++) {
              const p = houseCatMetrics(r, i);
              seen[i].add(p.mode);
              if (p.mode === 'jump') maxJump[i] = Math.max(maxJump[i], p.dy);
              if (p.x < -70 || p.x > view.W + 70 || p.y < -70 || p.y > view.H + 70) bounds = false;
              if (!(seen[i].has('walk') && seen[i].has('sit') && seen[i].has('jump'))) allSeen = false;
            }
            if (allSeen) break;
          }
          entry.roam = { modes: seen.map((st) => [...st].sort().join(',')), jump: maxJump.map((v) => +v.toFixed(1)), bounds };
          const hitNode = r === 'bedroom' ? [0, 0, 1] : [0, 0, 0];
          for (let i = 0; i < 3; i++) {
            const st = catPackOf(r)[i];
            st.node = hitNode[i]; st.u = 0.5; st.mode = 'sit'; st.timer = 5; st.jump = null; st.dir = 1;
          }
          const hits = [], pet = [];
          for (let i = 0; i < 3; i++) {
            const p = houseCatMetrics(r, i);
            const h = roomLifeHitAt(p.x - p.k, p.y - 10 * p.k);
            hits.push(h ? { id: h.id, idx: h.catIndex, label: h.label } : null);
            if (h && h.id === 'cat') {
              roomJoy.catAt = -99; roomJoy.lastId = ''; roomJoy.lastAt = -99; fxTexts.length = 0;
              const res = performRoomLife('cat');
              const tx = fxTexts[fxTexts.length - 1] || {};
              pet.push({ idx: roomJoy.catWhich, line: res && res.line, meow: /喵/.test((res && res.line) || ''), size: tx.size, life: +(tx.life || 0).toFixed(2), room: tx.room });
            }
          }
          entry.hits = hits; entry.pet = pet;
          r31Out.cats[r] = entry;
        }
        // new room props
        houseJoy.radio = true; houseJoy.blanket = true; houseJoy.musicBox = true; houseJoy.fire = true; houseJoy.lamp = true;
        state.roomLife = { cat: 0, tea: 0, record: 0, clock: 0, allDone: false };
        fxTexts.length = 0;
        const sp = {};
        const trySpecial = (room, key, pt, want, afterFn) => {
          homeRoom = room; curTime = 5;
          const hit = houseSpecialHitAt(pt.x, pt.y);
          let after = false, okk = !!(hit && hit.kind === want);
          if (okk) { performHouseSpecial(hit.kind); after = !!afterFn(); }
          const tx = fxTexts[fxTexts.length - 1] || {};
          sp[key] = { kind: hit ? hit.kind : '', ok: okk, label: hit ? hit.label : '', after, fxRoom: tx.room || '', open: windowSceneOpen || insideOpen || modalOpen };
        };
        {
          homeRoom = 'study';
          const ch = studyChimeMetrics(), hp = studyShelfPlantMetrics();
          trySpecial('study', 'chime', { x: ch.x - 4, y: ch.y + 18 * ch.k }, 'chime', () => roomJoy.chimeAt > 0);
          trySpecial('study', 'herb', { x: hp.x, y: hp.y }, 'herb', () => roomJoy.herbAt > 0);
        }
        {
          homeRoom = 'living';
          const rm = livingRadioMetrics(), bm = livingBlanketMetrics(), fm = livingFireMetrics(), lm = livingLampMetrics();
          trySpecial('living', 'radio', { x: rm.x, y: rm.y - rm.h * 0.5 }, 'radio', () => houseJoy.radio === false && roomJoy.radioAt > 0);
          trySpecial('living', 'blanket', { x: bm.x + 8 * bm.k, y: bm.y + 4 * bm.k }, 'blanket', () => houseJoy.blanket === false && roomJoy.blanketAt > 0);
          trySpecial('living', 'fire', { x: fm.cx, y: fm.baseY - fm.h * 0.2 }, 'fire', () => houseJoy.fire === false);
          trySpecial('living', 'lamp', { x: lm.x, y: lm.topY }, 'lamp', () => houseJoy.lamp === false);
        }
        {
          homeRoom = 'bedroom';
          const mb = bedroomMusicBoxMetrics(), dm = bedroomDreamcatcherMetrics(), mo = bedroomMobileMetrics(), stB = bedroomNightstandMetrics();
          trySpecial('bedroom', 'musicBox', { x: mb.cx, y: mb.baseY - mb.h * 0.4 }, 'musicBox', () => houseJoy.musicBox === false && roomJoy.musicBoxAt > 0);
          trySpecial('bedroom', 'dream', { x: dm.x, y: dm.y + dm.r * 0.4 }, 'dream', () => roomJoy.dreamAt > 0);
          trySpecial('bedroom', 'mobile', { x: mo.cx, y: mo.topY + mo.h * 0.5 }, 'mobile', () => roomJoy.mobileAt > 0);
          trySpecial('bedroom', 'bedLamp', { x: stB.cx, y: stB.topY - 20 }, 'lamp', () => houseJoy.lamp === true);
        }
        {
          homeRoom = 'sunroom';
          const pw = sunroomPinwheelMetrics(), ch = sunroomGlassChimeMetrics(), tr = sunroomSeedTrayMetrics(), can = sunroomCanMetrics();
          trySpecial('sunroom', 'pinwheel', { x: pw.x, y: pw.baseY - 35 * pw.k }, 'pinwheel', () => roomJoy.pinwheelAt > 0);
          trySpecial('sunroom', 'sunChime', { x: ch.x, y: ch.topY + ch.len * 0.5 }, 'sunChime', () => roomJoy.sunChimeAt > 0);
          trySpecial('sunroom', 'seed', { x: tr.cx, y: tr.y - tr.h * 0.5 }, 'seed', () => roomJoy.seedAt > 0);
          trySpecial('sunroom', 'mist', { x: can.cx, y: can.topY + 10 }, 'mist', () => houseJoy.mistAt === 5);
        }
        r31Out.specials = sp;
        for (const k in sp) sp[k].open = sp[k].open || windowSceneOpen || insideOpen || modalOpen;
        // every toggleable prop off: rooms still render
        houseJoy.fire = false; houseJoy.lamp = false; houseJoy.radio = false; houseJoy.blanket = false; houseJoy.musicBox = false;
        const renOff = [];
        for (const r of r31Rooms) {
          homeRoom = r;
          for (const [tt, dt, wt] of [[2.1, 0.5, 'sunny'], [5.4, 0.92, 'rain'], [9.6, 0.31, 'breeze']]) {
            state.dayT = dt; state.weather = wt; curTime = tt;
            try { ctx.setTransform(view.DPR || 1, 0, 0, view.DPR || 1, 0, 0); render(tt); } catch (e) { renOff.push(r + ':' + (e.message || e)); }
          }
        }
        r31Out.renErrOff = renOff.join('|');
        // restore
        state.weather = saved31.weather; state.dayT = saved31.dayT; state.season = saved31.season;
        state.roomLife = saved31.roomLife; Object.assign(houseJoy, saved31.joy);
        state.settings.music = saved31.music; state.settings.sound = saved31.sound;
        syncMusicBtn(); Sound.musicSync();
        fxTexts.length = saved31.fxLen; curTime = saved31.cur;
        homeRoom = saved31.home; syncHouseNav(); roomBannerEl.classList.remove('is-on'); roomFade = 0;
        Sound.setRoom(saved31.home); Sound.setWeather(saved31.weather);
        canvas.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
        for (const k in roomCats) delete roomCats[k];
        for (const k in roomCatMates) delete roomCatMates[k];
        catStateOf(saved31.home);
      } catch (e) { r31Err = (e && e.stack) || String(e); }
      r31Out.fatal = r31Err;
      out.r31 = r31Out;
      // 第三十二轮：Blender 4.5 建模渲染的三只猫 3D 精灵
      const c3Out = {};
      let c3Err = '';
      try {
        await new Promise((resolve) => {
          const t0 = performance.now();
          const tick = () => {
            if (catSpriteBroken > 0 || (catSpriteTotal > 0 && catSpriteReady >= catSpriteTotal) || performance.now() - t0 > 4000) resolve();
            else setTimeout(tick, 30);
          };
          tick();
        });
        c3Out.total = catSpriteTotal; c3Out.ready = catSpriteReady; c3Out.broken = catSpriteBroken;
        c3Out.breeds = Object.keys(CAT_SPRITES);
        c3Out.frames = {};
        for (const b of Object.keys(CAT_SPRITES)) {
          const bank = CAT_SPRITES[b];
          c3Out.frames[b] = {
            sit: Object.keys(bank.sit || {}).filter((k) => catSpriteOk(bank.sit[k])).length,
            sleep: catSpriteOk(bank.sleep), walk: (bank.walk || []).filter(catSpriteOk).length, jump: (bank.jump || []).filter(catSpriteOk).length,
          };
        }
        const off = document.createElement('canvas'); off.width = 320; off.height = 320;
        const octx = off.getContext('2d');
        const im = CAT_SPRITES.orange && CAT_SPRITES.orange.sit && CAT_SPRITES.orange.sit.open;
        if (im) {
          octx.clearRect(0, 0, 320, 320);
          octx.drawImage(im, 0, 0);
          const d = octx.getImageData(0, 0, 320, 320).data;
          let opaque = 0, transparent = 0, minA = 255, maxA = 0;
          for (let i = 3; i < d.length; i += 4) { const a = d[i]; if (a > 20) opaque++; if (a < 10) transparent++; if (a < minA) minA = a; if (a > maxA) maxA = a; }
          c3Out.alpha = { opaque, transparent, minA, maxA };
        }
        const saved3 = { home: homeRoom, dayT: state.dayT, weather: state.weather, cur: curTime, fx: fxTexts.length };
        const before = catSpriteDrawCount;
        homeRoom = 'study'; syncHouseNav(); roomBannerEl.classList.remove('is-on'); roomFade = 0;
        for (const tt of [1.2, 2.4, 3.6]) {
          curTime = tt;
          ctx.setTransform(view.DPR || 1, 0, 0, view.DPR || 1, 0, 0);
          render(tt);
        }
        c3Out.draws = catSpriteDrawCount - before;
        homeRoom = saved3.home; state.dayT = saved3.dayT; state.weather = saved3.weather; curTime = saved3.cur; fxTexts.length = saved3.fx;
        syncHouseNav(); roomBannerEl.classList.remove('is-on'); roomFade = 0;
      } catch (e) { c3Err = (e && e.stack) || String(e); }
      c3Out.fatal = c3Err;
      out.cats3d = c3Out;
      // 第二十八轮：瓶内 360° 伙伴住在环形世界（随镜头转动、自己慢慢走动）
      const iprOut = {};
      let iprErr = '';
      try {
        const savedPalsI = { ...state.pals };
        state.pals = Object.fromEntries(PALS.map((p) => [p.id, true]));
        openBottleInside('main'); resizeInsideCanvas();
        const savedYawI = insideYaw, savedYawTI = insideYawT;
        insideYaw = insideYawT = 0;
        insidePar.x = insidePar.tx = insidePar.y = insidePar.ty = 0;
        resetInsideGuest();
        const tI0 = performance.now() / 1000;
        const listA = insidePalList('main', tI0);
        const listB = insidePalList('main', tI0 + 40);
        iprOut.all = listA.length;
        iprOut.inBounds = listA.every((p) => p.x >= 0 && p.x <= insideW && p.y >= 0 && p.y <= insideH);
        iprOut.moved = listA.filter((p, i) => Math.abs(p.ang - listB[i].ang) > 0.04).length;
        iprOut.visibleAt0 = listA.filter((p) => p.onscreen).length;
        const ff0 = listA.find((p) => p.kind === 'firefly');
        const yawT1 = 0.5;
        insideYaw = yawT1;
        const listR = insidePalList('main', tI0);
        const ff1 = listR.find((p) => p.kind === 'firefly');
        const expShift = yawT1 * (insideW / INSIDE_PANO_FOV);
        iprOut.rot = {
          from: +ff0.x.toFixed(1), to: +ff1.x.toFixed(1),
          expect: +(ff0.x - expShift).toFixed(1),
          sameWorldAng: Math.abs(ff0.ang - ff1.ang) < 1e-9,
          offBefore: ff0.onscreen, onAfter: ff1.onscreen,
        };
        insideYaw = Math.PI;
        const ffPi = insidePalList('main', tI0).find((p) => p.kind === 'firefly');
        iprOut.rotateAway = { onscreen: ffPi.onscreen };
        // 扫一圈看谁在前后左右：12 只散在整圈，不是全挤在正面
        const seen = new Set();
        const perYaw = [];
        for (let k = 0; k < 24; k++){
          insideYaw = -Math.PI + (k + 0.5) * (TAU / 24);
          const ls = insidePalList('main', tI0);
          perYaw.push(ls.filter((p) => p.onscreen).length);
          for (const p of ls) if (p.onscreen) seen.add(p.kind);
        }
        iprOut.sweep = { kinds: seen.size, maxOn: Math.max(...perYaw), minOn: Math.min(...perYaw) };
        // 转到身后就点不到；转回正面又能点到
        insideYaw = Math.PI;
        const ffPi2 = insidePalList('main', tI0).find((p) => p.kind === 'firefly');
        iprOut.hitHidden = (insidePalAt(ffPi2.hx, ffPi2.hy) || {}).kind === 'firefly';
        insideYaw = 0;
        const ffFront = insidePalList('main', tI0).find((p) => p.kind === 'firefly');
        const hitTest = insidePalAt(ffFront.hx, ffFront.hy);
        iprOut.hitVisible = !!(hitTest && hitTest.kind === 'firefly');
        // 多角度渲染无异常
        const iprRenderErrs = [];
        for (const y of [0, 0.8, 2.1, -1.4]){
          insideYaw = y;
          try {
            insideCtx.setTransform(insideDPR, 0, 0, insideDPR, 0, 0);
            drawInsidePals(insideCtx, tI0, 'main', tI0);
            drawInsideScene(insideCtx, tI0, 'main', tI0);
          } catch (e) { iprRenderErrs.push(e.message || String(e)); }
        }
        iprOut.renErr = iprRenderErrs.join('|');
        closeBottleInside();
        insideYaw = savedYawI; insideYawT = savedYawTI;
        state.pals = savedPalsI;
        resetInsideGuest();
        insidePalPulses = [];
      } catch (e) { iprErr = e.message || String(e); }
      iprOut.fatal = iprErr;
      out.insidePalRoam = iprOut;
      // 第二十七轮：主瓶里的小动物漫游（散步 / 蹦跳 / 飞行 / 落枝 / 蜘蛛升降）
      const prOut = {};
      let prErr = '';
      try {
        const savedPalsR = { ...state.pals };
        const savedDayR = state.dayT, savedWeatherR = state.weather, savedWR = state.wTimer;
        const savedCurR = curTime;
        for (const k in PAL_ROAM) delete PAL_ROAM[k];
        state.pals = Object.fromEntries(PALS.map((p) => [p.id, true]));
        state.weather = 'sunny'; state.dayT = 0.5;
        const keysR = ['snail', 'ant', 'ladybug', 'spider', 'bird', 'frog', 'deer', 'squirrel'];
        const minXR = {}, maxXR = {}, modesR = {};
        for (const k of keysR){ minXR[k] = Infinity; maxXR[k] = -Infinity; modesR[k] = new Set(); }
        let yMinBirdR = Infinity, yMaxBirdR = -Infinity, yMinSpiderR = Infinity, yMaxSpiderR = -Infinity;
        let outOfBoundsR = 0;
        for (let i = 0; i < 1800; i++){
          updatePalRoam(0.05);
          for (const k of keysR){
            const st = palRoamOf(k);
            if (st.x < minXR[k]) minXR[k] = st.x;
            if (st.x > maxXR[k]) maxXR[k] = st.x;
            if (k === 'bird'){
              if (st.y < yMinBirdR) yMinBirdR = st.y;
              if (st.y > yMaxBirdR) yMaxBirdR = st.y;
            }
            if (k === 'spider'){
              if (st.y < yMinSpiderR) yMinSpiderR = st.y;
              if (st.y > yMaxSpiderR) yMaxSpiderR = st.y;
            }
            modesR[k].add(st.mode);
            if (st.x < -152 || st.x > 152) outOfBoundsR++;
            if (k === 'bird' && (st.y < -432 || st.y > -56)) outOfBoundsR++;
            if (k === 'spider' && (st.y < -384 || st.y > -56)) outOfBoundsR++;
          }
        }
        prOut.ranges = Object.fromEntries(keysR.map((k) => [k, +(maxXR[k] - minXR[k]).toFixed(1)]));
        prOut.modes = Object.fromEntries(keysR.map((k) => [k, [...modesR[k]].sort().join(',')]));
        prOut.birdY = [+yMinBirdR.toFixed(1), +yMaxBirdR.toFixed(1)];
        prOut.spiderY = [+yMinSpiderR.toFixed(1), +yMaxSpiderR.toFixed(1)];
        prOut.outOfBounds = outOfBoundsR;
        const renErrsR = [];
        for (const [tt, dayT] of [[1.2, 0.5], [4.6, 0.5], [9.3, 0.92], [16.4, 0.3]]){
          state.dayT = dayT;
          curTime = tt;
          try { render(tt); } catch (e){ renErrsR.push(e.message || String(e)); }
        }
        // 接下来几秒内每只小动物都有动作（不是只靠更新状态、画面上不动）
        const snapR = Object.fromEntries(keysR.map((k) => { const st = palRoamOf(k); return [k, { x: st.x, y: st.y, mode: st.mode }]; }));
        const movedSetR = new Set();
        for (let i = 0; i < 160; i++){
          updatePalRoam(0.05);
          for (const k of keysR){
            const st = palRoamOf(k), s0 = snapR[k];
            if (Math.abs(st.x - s0.x) > 0.05 || Math.abs(st.y - s0.y) > 0.05 || st.mode !== s0.mode) movedSetR.add(k);
          }
        }
        if (palRoamOf('spider').mode === 'web') movedSetR.add('spider');
        prOut.movedNow = movedSetR.size;
        prOut.renErr = renErrsR.join('|');
        // 恢复现场
        state.pals = savedPalsR; state.dayT = savedDayR; state.weather = savedWeatherR; state.wTimer = savedWR; curTime = savedCurR;
        for (const k in PAL_ROAM) delete PAL_ROAM[k];
      } catch (e) { prErr = e.message || String(e); }
      prOut.fatal = prErr;
      out.palRoam = prOut;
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
      state.weather = 'sunny'; Sound.setWeather('sunny');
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
      insideYaw = insideYawT = 0.6;
      const shiftHit = (insideMainPlantAt(mClover.x + insidePanoShift(insideW), mClover.y - 30 * mClover.sc) || {}).id || '';
      const shiftMiss = !!insideMainPlantAt(mClover.x + insidePanoShift(insideW) + insideW * 1.2, mClover.y - 30 * mClover.sc);
      insideYaw = insideYawT = 0;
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
        sway: +swaySample.toFixed(2), fxErr, shiftHit, shiftMiss,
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
      // 第十六轮：真实 CC0 音乐 / 瓶内伙伴、日月与长按起风 / 露珠排序、屏息蓄露、引露入盏
      closeModal(); closeBottleInside(); winterFx = null; hideEventCard(); eventBuff = null; hideChipPop();
      const renderFxAges = (ages) => {
        try {
          const t0 = performance.now() / 1000;
          insideCtx.setTransform(insideDPR, 0, 0, insideDPR, 0, 0);
          for (const a of ages) drawInsideFx(insideCtx, t0 + a);
          return '';
        } catch (e) { return e.message; }
      };
      // —— 音乐与天气：3 首天气曲 + 6 首国家曲、随机天气与雨声环境 ——
      const bgmNode = document.getElementById('ttBgm');
      let bgmJson = {};
      try { bgmJson = bgmNode ? JSON.parse(bgmNode.textContent) : {}; } catch (e) {}
      const bgmKeys = ['sunny', 'rain', 'breeze', 'jp', 'nl', 'fr', 'mx', 'cn', 'in'];
      const audioDataset = {
        node: !!bgmNode, keys: Object.keys(bgmJson).sort().join(','), count: Object.keys(bgmJson).length,
        allValid: bgmKeys.every((k) => bgmJson[k] && bgmJson[k].license === 'CC0' && bgmJson[k].artist === 'HoliznaCC0' && String(bgmJson[k].source || '').startsWith('https://freemusicarchive.org/music/holiznacc0/') && String(bgmJson[k].data || '').startsWith('data:audio/mpeg;base64,') && bgmJson[k].bytes > 300000),
        sources: new Set(bgmKeys.map((k) => bgmJson[k] && bgmJson[k].source)).size,
        bytesSum: bgmKeys.reduce((s, k) => s + ((bgmJson[k] && bgmJson[k].bytes) || 0), 0),
      };
      state.settings.music = true; state.settings.sound = true; state.weather = 'sunny';
      Sound.setWeather('sunny'); Sound.syncVolumes(); Sound.wake();
      const musicDef = Sound.musicInfo();
      const weatherMusic = {};
      for (const w of ['rain', 'breeze', 'sunny']){
        state.weather = w; Sound.setWeather(w);
        const mi = Sound.musicInfo();
        weatherMusic[w] = { theme: mi.theme, label: mi.themeLabel, track: mi.track, artist: mi.artist, source: mi.source, license: mi.license, place: mi.placeTheme, weatherTheme: mi.weatherTheme, weather: mi.weather, ambienceBed: mi.ambienceBed };
      }
      openBottleInside('lotus');
      const musicLotus = Sound.musicInfo();
      state.weather = 'rain'; Sound.setWeather('rain');
      const musicLotusRain = Sound.musicInfo();
      state.weather = 'sunny'; Sound.setWeather('sunny');
      closeBottleInside();
      const musicBack = Sound.musicInfo();
      const ACtor2 = window.AudioContext || window.webkitAudioContext;
      const origNoiseSrc = ACtor2 && ACtor2.prototype.createBufferSource;
      const origOsc2 = ACtor2 && ACtor2.prototype.createOscillator;
      let noiseSrcCount = 0, toneOscCount = 0;
      if (origNoiseSrc) ACtor2.prototype.createBufferSource = function(){ noiseSrcCount++; return origNoiseSrc.call(this); };
      if (origOsc2) ACtor2.prototype.createOscillator = function(){ toneOscCount++; return origOsc2.call(this); };
      let rainSfx = {};
      try {
        state.weather = 'rain';
        const nb0 = noiseSrcCount, ob0 = toneOscCount;
        Sound.weather('rain');
        const popTxt = weatherPopData().body;
        rainSfx = { noise: noiseSrcCount - nb0, tones: toneOscCount - ob0, theme: Sound.musicInfo().theme, label: Sound.musicInfo().themeLabel, pop: popTxt.includes('雨落玻璃') && popTxt.includes('雨声') };
      } finally {
        if (origNoiseSrc) ACtor2.prototype.createBufferSource = origNoiseSrc;
        if (origOsc2) ACtor2.prototype.createOscillator = origOsc2;
      }
      const origRand = Math.random;
      const randSeq = [], rollSeq = [];
      let rollTimer = 0;
      try {
        Math.random = () => 0.05; randSeq.push(randomWeather());
        Math.random = () => 0.45; randSeq.push(randomWeather());
        Math.random = () => 0.80; randSeq.push(randomWeather());
        state.weather = 'sunny'; state.settings.sound = false;
        Math.random = () => 0.99;
        rollWeather(false); rollSeq.push(state.weather); rollTimer = state.wTimer;
        rollWeather(false); rollSeq.push(state.weather);
        rollWeather(false); rollSeq.push(state.weather);
      } finally { Math.random = origRand; state.settings.sound = true; }
      state.weather = 'sunny'; state.wTimer = 30; Sound.setWeather('sunny'); state.settings.sound = true;
      out.audio = {
        ...audioDataset,
        def: { enabled: musicDef.enabled, theme: musicDef.theme, label: musicDef.themeLabel, track: musicDef.track, artist: musicDef.artist, source: musicDef.source, license: musicDef.license, audio: musicDef.audio, place: musicDef.placeTheme },
        weather: weatherMusic,
        lotus: { theme: musicLotus.theme, label: musicLotus.themeLabel, track: musicLotus.track, artist: musicLotus.artist, source: musicLotus.source, license: musicLotus.license, place: musicLotus.placeTheme, weatherTheme: musicLotus.weatherTheme },
        lotusRain: { theme: musicLotusRain.theme, label: musicLotusRain.themeLabel, track: musicLotusRain.track, place: musicLotusRain.placeTheme, weatherTheme: musicLotusRain.weatherTheme },
        back: { theme: musicBack.theme, label: musicBack.themeLabel, track: musicBack.track, artist: musicBack.artist, source: musicBack.source, license: musicBack.license, place: musicBack.placeTheme },
        rainSfx,
        weatherRand: { initial: randSeq.join(','), rolls: rollSeq.join(','), changedEveryTime: rollSeq.every((w, i) => i === 0 || w !== rollSeq[i - 1]), timer: +rollTimer.toFixed(2) },
      };
      // —— 瓶内伙伴：已邀请常驻瓶内，未邀请只在偶尔来串门时出现；12 种齐全，未邀请/已邀请不同标签，各有脉冲与专属特效 ——
      openBottleInside('main'); resizeInsideCanvas();
      insidePar.x = insidePar.tx = 0; insidePar.y = insidePar.ty = 0;
      const palKinds = [...new Set(Object.values(INSIDE_PALS).flat().map((p) => p.kind))].sort();
      const palPerBottle = Object.fromEntries(['main', ...BOTTLES.map((b) => b.id)].map((id) => [id, INSIDE_PALS[id] ? INSIDE_PALS[id].length : 0]));
      const savedPalsForPalTest = { ...state.pals };
      state.pals = {};
      resetInsideGuest();
      const palUninvitedEmpty = insidePalList('main');
      const palFirstDelay = +(insideGuest.next - performance.now() / 1000).toFixed(1);
      const origRandPal = Math.random;
      let palGuestAuto = null, palGuestMid = null, palGuestAfter = null;
      try {
        Math.random = () => 0;
        resetInsideGuest();
        insideGuest.id = 'main'; insideGuest.next = 0;
        const g1 = insidePalList('main');
        palGuestAuto = {
          len: g1.length, kind: g1[0] && g1[0].kind, owned: g1[0] && g1[0].owned, guest: g1[0] && g1[0].guest,
          stay: +(insideGuest.end - insideGuest.start).toFixed(2),
        };
        insideGuest.start = performance.now() / 1000 - 2;
        insideGuest.end = performance.now() / 1000 + 2;
        const gMid = insidePalList('main');
        palGuestMid = { len: gMid.length, fade: gMid[0] ? +gMid[0].fade.toFixed(2) : 0 };
        const gT = performance.now() / 1000;
        insideGuest.end = gT - 0.1;
        const gAfter = insidePalList('main');
        palGuestAfter = { len: gAfter.length, kind: insideGuest.kind, last: insideGuest.last, gap: +(insideGuest.next - gT).toFixed(2) };
      } finally { Math.random = origRandPal; }
      state.pals = { firefly: true, butterfly: true, ant: true, bird: true };
      resetInsideGuest();
      const palOwnedVisible = insidePalList('main');
      const palOwnedSummary = {
        kinds: palOwnedVisible.map((p) => p.kind).join(','),
        allOwned: palOwnedVisible.every((p) => p.owned && !p.guest),
        fallbackKinds: palOwnedVisible.filter((p) => p.kind === 'ant' || p.kind === 'bird').map((p) => p.kind).join(','),
      };
      state.pals = Object.fromEntries(PALS.map((p) => [p.id, true]));
      resetInsideGuest();
      const palAllOwned = insidePalList('main');
      const palAllOwnedSummary = {
        len: palAllOwned.length,
        inBounds: palAllOwned.every((p) => p.x >= 0 && p.x <= insideW && p.y >= 0 && p.y <= insideH),
      };
      state.pals = { butterfly: true, ant: true, bird: true };
      insideFx = []; insideBits = []; insideLabels = []; insidePalPulses = []; insideTapPulse = [];
      const palNow = performance.now() / 1000;
      insideGuest = { id:'main', kind:'firefly', start: palNow - 2, end: palNow + 8, next: 0, last: null };
      const guestPal = insidePalList('main').find((p) => p.kind === 'firefly');
      const palTaps0 = state.seasonStats.insideTaps;
      handleInsideTap(guestPal.hx, guestPal.hy);
      const palDrawErr = (() => {
        try {
          const tt = performance.now() / 1000;
          insideCtx.setTransform(insideDPR, 0, 0, insideDPR, 0, 0);
          drawInsidePals(insideCtx, tt, 'main', tt);
          return '';
        } catch (e) { return e.message; }
      })();
      const palUnowned = {
        label: insideLabels.length ? insideLabels[insideLabels.length - 1].text : '',
        pulses: insidePalPulses.length, palFx: insideFx.filter((f) => f.type === 'pal').length,
        bits: insideBits.length, tapDelta: state.seasonStats.insideTaps - palTaps0,
        fxErr: renderFxAges([0.15, 0.55, 1.05]), drawErr: palDrawErr,
      };
      insideFx = []; insideBits = []; insideLabels = []; insidePalPulses = []; insideTapPulse = [];
      state.pals.firefly = true;
      const palOwnedNow = performance.now() / 1000;
      insideGuest = { id:'main', kind:null, start:0, end:0, next: palOwnedNow + 999, last:null };
      const palTapsOwned0 = state.seasonStats.insideTaps;
      const ownedPal = insidePalList('main').find((p) => p.kind === 'firefly');
      handleInsideTap(ownedPal.hx, ownedPal.hy);
      const palOwned = {
        label: insideLabels.length ? insideLabels[insideLabels.length - 1].text : '',
        expected: PAL_TAP_LINE.firefly || '', pulses: insidePalPulses.length,
        palFx: insideFx.filter((f) => f.type === 'pal').length, bits: insideBits.length,
        tapDelta: state.seasonStats.insideTaps - palTapsOwned0,
      };
      const palSummary = {
        kinds: palKinds.join(','), drawKinds: Object.keys(PAL_INSIDE).sort().join(','), tapLines: Object.keys(PAL_TAP_LINE).length,
        perBottle: Object.values(palPerBottle).join(','),
        uninvitedEmpty: palUninvitedEmpty.length, firstDelay: palFirstDelay,
        guestAuto: palGuestAuto, guestMid: palGuestMid, guestAfter: palGuestAfter, ownedVisible: palOwnedSummary,
        allOwned: palAllOwnedSummary,
        inBounds: palOwnedVisible.every((p) => p.x >= 0 && p.x <= insideW && p.y >= 0 && p.y <= insideH),
      };
      state.pals = savedPalsForPalTest;
      resetInsideGuest();
      // —— 点日 / 月：sky 特效 + 标签 ——
      insideFx = []; insideBits = []; insideLabels = []; insideTapPulse = [];
      const savedDayT = state.dayT;
      state.dayT = 0.5;
      const skyDaySpot = insideSkySpot();
      handleInsideTap(skyDaySpot.x, skyDaySpot.y);
      const skyDayFx = insideFx[insideFx.length - 1];
      const skyDay = {
        night: +skyDaySpot.night.toFixed(2), type: skyDayFx && skyDayFx.type, sky: skyDayFx && skyDayFx.sky,
        label: insideLabels.length ? insideLabels[insideLabels.length - 1].text : '', bits: insideBits.length,
        fxErr: renderFxAges([0.2, 0.7, 1.25]),
      };
      insideFx = []; insideBits = []; insideLabels = []; insideTapPulse = [];
      state.dayT = 0.95;
      const skyNightSpot = insideSkySpot();
      handleInsideTap(skyNightSpot.x, skyNightSpot.y);
      const skyNightFx = insideFx[insideFx.length - 1];
      const skyNight = {
        night: +skyNightSpot.night.toFixed(2), type: skyNightFx && skyNightFx.type, sky: skyNightFx && skyNightFx.sky,
        label: insideLabels.length ? insideLabels[insideLabels.length - 1].text : '', bits: insideBits.length,
        fxErr: renderFxAges([0.2, 0.7, 1.25]),
      };
      state.dayT = savedDayT;
      // —— 长按 520ms 起风（合成事件不误触；真实按住生效；拖动 / 松手取消） ——
      insideFx = []; insideBits = []; insideLabels = []; insideTapPulse = []; clearInsideHold();
      const rWind = insideCanvasEl.getBoundingClientRect();
      const windX = rWind.left + insideW * 0.35, windY = rWind.top + insideH * 0.55;
      insideCanvasEl.dispatchEvent(new PointerEvent('pointerdown', { clientX: windX, clientY: windY, bubbles: true }));
      const windSynth = {
        timer: insideHoldTimer === 0 && !insideHoldAt,
        windFx: insideFx.filter((f) => f.type === 'wind').length,
      };
      insideFx = []; insideBits = []; insideLabels = []; insideTapPulse = []; clearInsideHold();
      insideCanvasEl.dispatchEvent(new PointerEvent('pointerdown', { clientX: windX, clientY: windY, bubbles: true, pointerType: 'mouse', buttons: 1, button: 0, pointerId: 41 }));
      const windArmed = { timer: insideHoldTimer > 0, at: !!insideHoldAt };
      await sleep(600);
      const windAfter = {
        armed: windArmed, cleared: insideHoldTimer === 0 && !insideHoldAt,
        windFx: insideFx.filter((f) => f.type === 'wind').length, bits: insideBits.length,
        label: insideLabels.length ? insideLabels[insideLabels.length - 1].text : '',
        fxErr: renderFxAges([0.25, 0.9, 1.7]),
      };
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 41 }));
      insideFx = []; insideBits = []; insideLabels = []; clearInsideHold();
      insideCanvasEl.dispatchEvent(new PointerEvent('pointerdown', { clientX: windX, clientY: windY, bubbles: true, pointerType: 'touch', pointerId: 42 }));
      const dragArmed = insideHoldTimer > 0;
      insideCanvasEl.dispatchEvent(new PointerEvent('pointermove', { clientX: windX + 28, clientY: windY, bubbles: true, pointerType: 'touch', pointerId: 42 }));
      const dragCleared = insideHoldTimer === 0 && !insideHoldAt;
      await sleep(600);
      const dragNoWind = !insideFx.some((f) => f.type === 'wind') && !insideLabels.some((l) => l.text.includes('轻风'));
      window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 42 }));
      closeBottleInside();
      out.round16Inside = {
        pals: { ...palSummary, unowned: palUnowned, owned: palOwned },
        sky: { day: skyDay, night: skyNight },
        wind: { synth: windSynth, after: windAfter, drag: { armed: dragArmed, cleared: dragCleared, noWind: dragNoWind } },
      };
      // —— 三个新小游戏与提前收下 / 超时文案 ——
      closeModal(); closeBottleInside(); winterFx = null; hideEventCard(); eventBuff = null; hideChipPop();
      state.gameCharges = 3; state.chargeT = 0; state.letterCooldown = 999; state.inbox = [];
      const miniBase = { games: state.seasonStats.gamesDone, targets: state.seasonStats.gameTargets };
      const rewardSort = Math.floor(Math.max(5, calmRate() * 5));
      const rewardHold = Math.floor(Math.max(6, calmRate() * 6));
      const rewardCup = Math.floor(Math.max(5, calmRate() * 5));
      const bonusAll = Math.floor(Math.max(20, calmRate() * 22));
      // 1) 露珠排序
      startMinigame('sortDew');
      const sortStart = {
        mode: eventCurrent ? eventCurrent.gameType : '', drops: eventExtraEl.querySelectorAll('.sort-drop').length,
        remain: eventCurrent ? eventCurrent.order.remain.join(',') : '',
        wrap: !!document.getElementById('sortWrap'), row: !!document.getElementById('sortRow'),
        charges: state.gameCharges, hasExtra: eventCardEl.classList.contains('has-extra'),
      };
      const sortDew0 = state.dew;
      const sortBadBtn = eventExtraEl.querySelector('[data-sort-drop="36"]');
      if (sortBadBtn) sortBadBtn.click();
      const sortWrong = {
        collected: eventCurrent ? eventCurrent.collected : -1, remain: eventCurrent ? eventCurrent.order.remain.join(',') : '',
        coolT: eventCurrent ? +eventCurrent.order.coolT.toFixed(2) : -1,
        badClass: !!(sortBadBtn && sortBadBtn.classList.contains('is-bad')), gain: Math.round(state.dew - sortDew0),
      };
      tickEvents(0.3);
      const sortCoolCleared = eventCurrent ? eventCurrent.order.coolT : -1;
      const sortGains = [];
      for (let r = 0; r < 4; r++){
        let guardS = 0;
        while (eventCurrent && eventCurrent.order.coolT > 0 && guardS++ < 6) tickEvents(eventCurrent.order.coolT + 0.02);
        if (!eventCurrent) break;
        const dr0 = state.dew;
        for (const sz of [74, 60, 47, 36]){
          const dropBtn = eventExtraEl.querySelector('[data-sort-drop="' + sz + '"]');
          if (!dropBtn) break;
          dropBtn.click();
          if (!eventCurrent) break;
        }
        sortGains.push(Math.round(state.dew - dr0));
      }
      const sortDone = {
        currentNull: eventCurrent === null, hidden: eventCardEl.hidden && eventExtraEl.hidden && !eventCardEl.classList.contains('has-extra'),
        gains: sortGains.join(','), gainsOk: sortGains.length === 4 && sortGains.slice(0, 3).every((g) => g === rewardSort) && sortGains[3] === rewardSort + bonusAll,
        gamesDone: state.seasonStats.gamesDone - miniBase.games, targets: state.seasonStats.gameTargets - miniBase.targets,
        toast: toastEl.textContent,
      };
      // 2) 屏息蓄露
      state.gameCharges = 3; state.chargeT = 0;
      startMinigame('holdDew');
      const holdStartInfo = {
        mode: eventCurrent ? eventCurrent.gameType : '', wrap: !!document.getElementById('holdWrap'), zone: !!document.getElementById('holdZone'),
        water: !!document.getElementById('holdWater'), pad: !!document.getElementById('holdPad'), charges: state.gameCharges,
      };
      let ch = eventCurrent.charge;
      const prepHold = () => {
        ch = eventCurrent.charge;
        ch.zoneCenter = 0.5; ch.zoneW = 0.24; ch.speed = 0.86; ch.coolT = 0; ch.fill = 0; ch.holding = false;
        updateChargeDom();
      };
      prepHold();
      const dewHoldOver0 = state.dew;
      holdStart(); tickEvents(1.3);
      const holdOverflow = {
        holding: ch.holding, fill: +ch.fill.toFixed(2), coolT: +ch.coolT.toFixed(2),
        collected: eventCurrent.collected, gain: Math.round(state.dew - dewHoldOver0),
      };
      tickEvents(0.4);
      prepHold();
      const dewHoldWrong0 = state.dew;
      holdStart(); tickEvents(0.2); holdEnd();
      const holdWrong = {
        holding: ch.holding, fill: +ch.fill.toFixed(2), coolT: +ch.coolT.toFixed(2),
        collected: eventCurrent.collected, gain: Math.round(state.dew - dewHoldWrong0),
      };
      tickEvents(0.4);
      prepHold();
      const holdGains = [];
      for (let r = 0; r < 4; r++){
        if (!eventCurrent) break;
        prepHold();
        const dr0 = state.dew;
        holdStart(); tickEvents(0.58); holdEnd();
        holdGains.push(Math.round(state.dew - dr0));
      }
      const holdDone = {
        currentNull: eventCurrent === null, hidden: eventCardEl.hidden && eventExtraEl.hidden && !eventCardEl.classList.contains('has-extra'),
        gains: holdGains.join(','), gainsOk: holdGains.length === 4 && holdGains.slice(0, 3).every((g) => g === rewardHold) && holdGains[3] === rewardHold + bonusAll,
        gamesDone: state.seasonStats.gamesDone - miniBase.games, targets: state.seasonStats.gameTargets - miniBase.targets,
        toast: toastEl.textContent,
      };
      // 3) 引露入盏
      state.gameCharges = 3; state.chargeT = 0;
      startMinigame('cupDew');
      const cp = eventCurrent.catch;
      const cupFieldEl = document.getElementById('cupField');
      const cupCupEl = document.getElementById('cupCup');
      const cupStart = {
        mode: eventCurrent ? eventCurrent.gameType : '', field: !!cupFieldEl, cup: !!cupCupEl,
        left0: cupCupEl ? cupCupEl.style.left : '', charges: state.gameCharges,
      };
      cupFieldEl.focus();
      cupFieldEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      const cupKeyRight = { cup: +cp.cup.toFixed(2), aria: cupFieldEl.getAttribute('aria-valuenow'), left: cupCupEl.style.left };
      cupFieldEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      const cupKeyLeft = { cup: +cp.cup.toFixed(2) };
      const cupRect = cupFieldEl.getBoundingClientRect();
      cupFieldEl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: cupRect.left + cupRect.width * 0.5, clientY: cupRect.top + 24, pointerId: 77, pointerType: 'mouse', buttons: 1 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: cupRect.left + cupRect.width * 0.25, clientY: cupRect.top + 24, pointerId: 77, pointerType: 'mouse' }));
      const cupDrag = { cup: +cp.cup.toFixed(2), pointer: cupDragPointer };
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cupRect.left + cupRect.width * 0.25, clientY: cupRect.top + 24, pointerId: 77, pointerType: 'mouse' }));
      const cupDragEnd = { pointer: cupDragPointer };
      cp.spawnT = 999; moveCup(0.5);
      while (cp.drops.length) removeCupDrop(cp.drops.length - 1);
      const dewCupMiss0 = state.dew;
      spawnCupDrop(0.1);
      tickEvents(1.3);
      const cupMiss = { collected: eventCurrent.collected, gain: Math.round(state.dew - dewCupMiss0) };
      const cupGains = [];
      for (let r = 0; r < 5; r++){
        if (!eventCurrent) break;
        while (cp.drops.length) removeCupDrop(cp.drops.length - 1);
        cp.spawnT = 999;
        moveCup(0.5);
        spawnCupDrop(0.5);
        const dr0 = state.dew;
        const targetC = eventCurrent.collected + 1;
        for (let k = 0; k < 60 && eventCurrent && eventCurrent.collected < targetC; k++) tickEvents(0.05);
        cupGains.push(Math.round(state.dew - dr0));
      }
      const cupDone = {
        currentNull: eventCurrent === null, hidden: eventCardEl.hidden && eventExtraEl.hidden && !eventCardEl.classList.contains('has-extra'),
        gains: cupGains.join(','), gainsOk: cupGains.length === 5 && cupGains.slice(0, 4).every((g) => g === rewardCup) && cupGains[4] === rewardCup + bonusAll,
        gamesDone: state.seasonStats.gamesDone - miniBase.games, targets: state.seasonStats.gameTargets - miniBase.targets,
        toast: toastEl.textContent,
      };
      // 提前「先收下」
      state.gameCharges = 3; state.chargeT = 0;
      startMinigame('sortDew');
      for (const sz of [74, 60, 47, 36]) eventExtraEl.querySelector('[data-sort-drop="' + sz + '"]').click();
      const earlySortDew0 = state.dew, earlySortGames0 = state.seasonStats.gamesDone;
      eventActionsEl.querySelector('[data-finish]').click();
      const earlySort = {
        currentNull: eventCurrent === null, hidden: eventCardEl.hidden && eventExtraEl.hidden && !eventCardEl.classList.contains('has-extra'),
        toast: toastEl.textContent, gainOnFinish: Math.round(state.dew - earlySortDew0), gameDelta: state.seasonStats.gamesDone - earlySortGames0,
      };
      state.gameCharges = 3; state.chargeT = 0;
      startMinigame('holdDew');
      ch = eventCurrent.charge; ch.zoneCenter = 0.5; ch.zoneW = 0.24; ch.speed = 0.86; ch.coolT = 0; ch.fill = 0; ch.holding = false;
      holdStart(); tickEvents(0.58); holdEnd();
      const earlyHoldDew0 = state.dew, earlyHoldGames0 = state.seasonStats.gamesDone;
      eventActionsEl.querySelector('[data-finish]').click();
      const earlyHold = {
        currentNull: eventCurrent === null, hidden: eventCardEl.hidden && eventExtraEl.hidden && !eventCardEl.classList.contains('has-extra'),
        toast: toastEl.textContent, gainOnFinish: Math.round(state.dew - earlyHoldDew0), gameDelta: state.seasonStats.gamesDone - earlyHoldGames0,
      };
      state.gameCharges = 3; state.chargeT = 0;
      startMinigame('cupDew');
      const cpE = eventCurrent.catch;
      cpE.spawnT = 999; moveCup(0.5); spawnCupDrop(0.5);
      for (let k = 0; k < 60 && eventCurrent && eventCurrent.collected < 1; k++) tickEvents(0.05);
      const earlyCupDew0 = state.dew, earlyCupGames0 = state.seasonStats.gamesDone;
      eventActionsEl.querySelector('[data-finish]').click();
      const earlyCup = {
        currentNull: eventCurrent === null, hidden: eventCardEl.hidden && eventExtraEl.hidden && !eventCardEl.classList.contains('has-extra'),
        toast: toastEl.textContent, gainOnFinish: Math.round(state.dew - earlyCupDew0), gameDelta: state.seasonStats.gamesDone - earlyCupGames0,
      };
      // 超时文案
      const timeouts = {};
      for (const [id, key, dur] of [['sortDew', 'sort', 18], ['holdDew', 'hold', 18], ['cupDew', 'cup', 16]]){
        state.gameCharges = 3; state.chargeT = 0;
        startMinigame(id);
        const dewT0 = state.dew, gamesT0 = state.seasonStats.gamesDone, targetsT0 = state.seasonStats.gameTargets;
        tickEvents(dur + 0.5);
        timeouts[key] = {
          currentNull: eventCurrent === null, hidden: eventCardEl.hidden && eventExtraEl.hidden && !eventCardEl.classList.contains('has-extra'),
          toast: toastEl.textContent, gain: Math.round(state.dew - dewT0),
          gameDelta: state.seasonStats.gamesDone - gamesT0, targetDelta: state.seasonStats.gameTargets - targetsT0,
        };
      }
      hideEventCard();
      state.gameCharges = 3; state.chargeT = 0; state.letterCooldown = 120; state.inbox = [];
      out.round16 = {
        rewards: { sort: rewardSort, hold: rewardHold, cup: rewardCup, bonus: bonusAll },
        sort: { start: sortStart, wrong: sortWrong, coolCleared: sortCoolCleared, done: sortDone },
        hold: { start: holdStartInfo, overflow: holdOverflow, wrong: holdWrong, done: holdDone },
        cup: { start: cupStart, keyRight: cupKeyRight, keyLeft: cupKeyLeft, drag: cupDrag, dragEnd: cupDragEnd, miss: cupMiss, done: cupDone },
        early: { sort: earlySort, hold: earlyHold, cup: earlyCup },
        timeouts,
      };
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
      coachTipEl.classList.remove('is-on'); coachTipEl.hidden = true;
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
        text: (modalBoxEl.querySelector('.modal-body') || {}).textContent || '',
      };
      closeModal();
      out.grad = { grad0, grad1, gradReady, gradModal, gradUrlLen: gradUrl.length, gradShare, gradSaved, gradSaveToast, gradShareToast, gradCopied, pcModal, pcUrlLen: pcUrl.length, pcShare, pcSaved, pcSaveToast, pcCopied, pcShareToast, insideShare, welcomeInfo, coachDuringGrace, coachAfterGrace, helpInfo };
      // 第二十三轮：植物/瓶中小传 + 屋内小画板 + 瓶内 360°
      closeModal(); closeBottleInside();
      const stories = {
        plants: PLANTS.filter((p) => p.story && p.story.length >= 60).length,
        bottles: BOTTLES.filter((b) => b.story && b.story.length >= 60).length,
        plantKinds: PLANTS.length, bottleKinds: BOTTLES.length,
      };
      let plantStoryInfo = {}, bottleStoryInfo = {};
      const pCard = panelPlantsEl.querySelector('.card[data-kind="plant"][data-id="moss"]');
      const pBadge = pCard && pCard.querySelector('.badge.has-story');
      if (pBadge) pBadge.click();
      await sleep(30);
      plantStoryInfo = {
        open: modalOpen, label: modalBoxEl.getAttribute('aria-label'), title: (modalBoxEl.querySelector('.modal-title') || {}).textContent || '',
        text: (modalBoxEl.querySelector('.plant-story-text') || {}).textContent || '', owned: (state.plants.moss || 0),
      };
      closeModal();
      const bCard = panelBottlesEl.querySelector('.card[data-kind="bottle"][data-id="sakura"]');
      const bBadge = bCard && bCard.querySelector('.badge.has-story');
      const bBefore = !!state.bottles.sakura;
      if (bBadge) bBadge.click();
      await sleep(30);
      bottleStoryInfo = {
        open: modalOpen, label: modalBoxEl.getAttribute('aria-label'), title: (modalBoxEl.querySelector('.modal-title') || {}).textContent || '',
        text: (modalBoxEl.querySelector('.plant-story-text') || {}).textContent || '', ownedBefore: bBefore, ownedAfter: !!state.bottles.sakura, inside: insideOpen,
      };
      closeModal();
      const savedNoteState = { weather: state.weather, dayT: state.dayT, season: state.season };
      state.weather = 'rain'; state.dayT = 0.5; state.season = 1;
      const noteRain = roomBoardNote();
      state.weather = 'sunny'; state.dayT = 0.95;
      const noteNight = roomBoardNote();
      state.weather = 'breeze'; state.dayT = 0.5;
      const noteBreeze = roomBoardNote();
      state.weather = savedNoteState.weather; state.dayT = savedNoteState.dayT; state.season = savedNoteState.season;
      let panoErr = '', panoYawMoved = 0, panoSnapLen = 0;
      const panoYaws = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
      try {
        for (const id of ['main', ...BOTTLES.map((b) => b.id)]){
          openBottleInside(id); resizeInsideCanvas();
          for (const y of panoYaws){
            insideYawT = y; insideYaw = y;
            insideCtx.setTransform(insideDPR, 0, 0, insideDPR, 0, 0);
            drawInsideScene(insideCtx, 1.2, id, 1.2);
            drawInsideFx(insideCtx, 1.2);
          }
        }
        openBottleInside('sakura'); resizeInsideCanvas();
        const rIP = insideCanvasEl.getBoundingClientRect();
        insideCanvasEl.dispatchEvent(new PointerEvent('pointermove', { clientX: rIP.left + rIP.width * 0.8, clientY: rIP.top + rIP.height * 0.3, pointerType: 'mouse', bubbles: true }));
        panoYawMoved = +insideYawT.toFixed(2);
        insideYaw = insideYawT = Math.PI;
        panoSnapLen = insideSnapshotDataURL().length;
        closeBottleInside();
      } catch (e) { panoErr = e.message; }
      closeBottleInside();
      let ridgeMax = 0;
      let motifStable = [];
      try {
        for (const a of [-2.4, -0.7, 0, 1.1, 2.9]) for (let l = 1; l <= 3; l++) ridgeMax = Math.max(ridgeMax, Math.abs(panoRidgeY(l, a + Math.PI * 2) - panoRidgeY(l, a)));
        const th0 = INSIDE_THEMES.main, cols0 = insidePanoThemeCols('main', th0, '#DCE8DF', 0, seasonTheme());
        motifStable = ['tree','windmill','lavbush','glowflower','trellis','clothesline','shed','gate'].map((kind) => {
          const tc2 = document.createElement('canvas'); tc2.width = 560; tc2.height = 240; const x2 = tc2.getContext('2d');
          const grab = (xx) => { x2.setTransform(1, 0, 0, 1, 0, 0); x2.clearRect(0, 0, 560, 240); insidePanoMotif(x2, 'main', kind, xx, 200, 90, 1.25, 0, cols0, th0, 13.7); return x2.getImageData(0, 0, 560, 240).data; };
          const A = grab(140), B = grab(380);
          let diff = 0, lit = 0, bad = 0;
          for (let yy = 0; yy < 240; yy++) for (let xx = 0; xx < 240; xx++){
            const iA = (yy * 560 + xx) * 4, iB = (yy * 560 + xx + 240) * 4;
            if (A[iA + 3] > 0) lit++;
            let md = 0;
            for (let k = 0; k < 4; k++){ const d = Math.abs(A[iA + k] - B[iB + k]); diff += d; if (d > md) md = d; }
            if (md > 24) bad++;
          }
          return { kind, lit, diff, bad };
        });
      } catch (e) { panoErr = panoErr || ('motif: ' + e.message); }
      out.stories = { ...stories, plantStoryInfo, bottleStoryInfo, noteRain, noteNight, noteBreeze };
      out.insidePano = { err: panoErr, yawMoved: panoYawMoved, snapLen: panoSnapLen, yaws: panoYaws.length, ridgeMax: +ridgeMax.toFixed(7), motifStable };
      // 存档码往返
      const code = exportSaveCode();
      const decoded = decodeSaveCode(code);
      out.save = { codeLen: code.length, roundtrip: !!decoded && decoded.season === state.season && decoded.bottles.lotus === true, badRejected: decodeSaveCode('bad') === null };
      // 第十七轮：三件新器具 + 小动物入住音效
      closeModal(); closeBottleInside(); winterFx = null; hideEventCard(); eventBuff = null; hideChipPop();
      const oldNorm = normalizeState({ season: 1, tools: { watering: 2, trowel: 1, dewbowl: 3, hourglass: 99, bogus: 7 } });
      state.tools = Object.fromEntries(TOOLS.map((t) => [t.id, 0]));
      state.dew = 5000000; state.totalDew = 5000000; state.season = 1; state.rings = 0; state.winters = 0;
      state.plants = { moss: 1 }; state.pals = {}; state.discovered = { plants: { moss: true }, pals: {} };
      state.bottles = {}; state.worldPlants = {}; state.worldAwake = {};
      state.seasonStats = Object.fromEntries(SEASON_STAT_KEYS.map((k) => [k, 0]));
      state.gameCharges = 2; state.chargeT = 0; state.letterCooldown = 999; state.inbox = [];
      state.settings.sound = true; state.settings.coach = {};
      updateHud(); updateCards();
      const toolsData = {
        keys: TOOLS.map((t) => t.id).join(','), count: TOOLS.length, icons: Object.keys(ICONS).length,
        allIcons: TOOLS.every((t) => !!t.icon), newIcons: ['dewbowl', 'hourglass', 'wishbell'].every((id) => ICONS[id] && ICONS[id].includes('<svg')),
        oldNorm: { watering: oldNorm.tools.watering, trowel: oldNorm.tools.trowel, dewbowl: oldNorm.tools.dewbowl, hourglass: oldNorm.tools.hourglass, wishbell: oldNorm.tools.wishbell },
      };
      const beforeBuy = state.dew;
      buyTool(TOOL_BY_ID.dewbowl);
      const buyDewbowl = { lv: state.tools.dewbowl, spent: Math.round(beforeBuy - state.dew), cost: 360, toast: toastEl.textContent };
      state.tools.dewbowl = 5; state.pals = { ant: true };
      const g = gatherers();
      const dewbowlFx = {
        garden: +gatherInterval(GATHER_BASE).toFixed(4), ant: +gatherInterval(2.5).toFixed(4),
        gardenG: +g.find((x) => x.id === 'garden').interval.toFixed(4), antG: +g.find((x) => x.id === 'ant').interval.toFixed(4),
        expectedGarden: +(4 / 1.3).toFixed(4), expectedAnt: +(2.5 / 1.3).toFixed(4),
      };
      state.tools.hourglass = 0;
      const recBase = gameRechargeTime();
      state.tools.hourglass = 5;
      const recFast = gameRechargeTime();
      state.gameCharges = 2; state.chargeT = 79; state.letterCooldown = 999; state.inbox = [];
      tickEvents(2);
      const hourglassFx = { base: recBase, fast: recFast, charges: state.gameCharges, chargeT: state.chargeT, waitText: chargeWaitText() };
      state.plants = { moss: 10, clover: 10 }; state.rings = 5;
      state.tools.wishbell = 0;
      const wishBase = wishRewardAmount(WISH_BY_ID.plant4), postBase = postcardBonusAmount();
      state.tools.wishbell = 4;
      const wishExpected = Math.max(30, Math.floor(calmRate() * 40 * 1.4));
      const postExpected = Math.max(60, Math.floor(calmRate() * 90 * 1.4));
      state.season = 1; state.wishes = wishGroupForSeason(1); state.wishesDone = []; renderWishes();
      const wishText = (panelWishesEl.querySelector('.wish-card[data-wish="plant4"] .wish-reward') || {}).textContent || '';
      const wishbellFx = {
        base: wishBase, boosted: wishRewardAmount(WISH_BY_ID.plant4), expected: wishExpected,
        postBase: postBase, postBoosted: postcardBonusAmount(), postExpected, text: wishText,
      };
      state.pals = {}; state.discovered.pals = {}; state.dew = 100000; state.settings.sound = true;
      const ACtor = window.AudioContext || window.webkitAudioContext;
      const origOsc = ACtor && ACtor.prototype.createOscillator;
      let oscCount = 0;
      if (origOsc) ACtor.prototype.createOscillator = function(){ oscCount++; return origOsc.call(this); };
      let palBuy = {};
      let palSilent = -1;
      try {
        Sound.wake();
        const baseOsc = oscCount;
        buyPal(PAL_BY_ID.ant);
        palBuy = {
          owned: !!state.pals.ant, discovered: !!state.discovered.pals.ant, spent: Math.round(100000 - state.dew),
          osc: oscCount - baseOsc, hasSound: typeof Sound.pal === 'function', toast: toastEl.textContent,
        };
        state.settings.sound = false;
        const silentBase = oscCount;
        Sound.pal();
        palSilent = oscCount - silentBase;
        state.settings.sound = true;
      } finally {
        if (origOsc) ACtor.prototype.createOscillator = origOsc;
      }
      out.tools = { data: toolsData, dewbowl: dewbowlFx, hourglass: hourglassFx, wishbell: wishbellFx, buyDewbowl, palBuy, palSilent };
      return out;
    })()`);

    ok(report.welcome.closed && report.welcome.welcomed, 'welcome flow starts a fresh garden');
    ok(report.data.tabs.length === 5 && report.data.tabs.join('/') === '植物/器具/伙伴/瓶子/收藏', 'tabs = 植物/器具/伙伴/瓶子/收藏');
    ok(report.data.bottles === 9 && report.data.world === 6 && report.data.tools === 8 && report.data.icons === 47, '9 bottles / 6 world plants / 8 tools / 47 icons');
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
    ok(report.layout.n === 9 && report.layout.tiers === 'back,front' && report.layout.back === 4 && report.layout.front === 5 && report.layout.hitsOk && report.layout.lockedN === 9 && report.layout.lockedOwned === 0 && report.layout.owned === 9 && report.layout.irregular && report.layout.inBounds, 'all 9 bottles (locked and unlocked) are scattered around the table like lived-in clutter, and every slot is hittable');
    ok(report.room.lockedTap.toastNeed.includes('累计露珠还差') && report.room.lockedTap.clickNoOpen && report.room.lockedTap.toastCost.includes('露珠还差') && report.room.lockedTap.toastReady.includes('可以添置') && report.room.lockedTap.toastReady.includes('青竹瓶') && report.room.lockedTap.tabAfter === 'bottles' && report.room.lockedTap.owned === false, 'tapping a locked bottle on the table gives unlock / afford hints and opens bottles tab when ready');
    ok(report.room.window.inCanvas && report.room.window.hit && !report.room.window.miss && report.room.window.pix > 0 && report.room.window.err === '' && report.room.window.opened.open && report.room.window.opened.visible && report.room.window.opened.bodyCls && report.room.window.opened.label === '窗外的青山与小溪' && report.room.window.opened.title === '窗外' && report.room.window.opened.canvas && report.room.window.opened.w > 0 && report.room.window.opened.h > 0 && report.room.window.opened.raf && !report.room.window.opened.modal && report.room.window.opened.full && report.room.window.opened.sub.includes('窗外') && report.room.window.interact.parX > 0.3 && report.room.window.interact.ripples >= 1 && Math.abs(Math.abs(report.room.window.facing.yaw) - 3.14) < 0.05 && report.room.window.facing.sub.includes('小屋') && !report.room.window.closed.open && report.room.window.closed.hidden && !report.room.window.closed.bodyCls && report.room.window.closed.raf === 0 && report.room.window.escClosed, 'room window opens a full-screen 360° panorama (back side shows our cottage) with rotation/ripple and closes via button / Esc');
    ok(report.stories.plants === 12 && report.stories.bottles === 9 && report.stories.plantKinds === 12 && report.stories.bottleKinds === 9 && report.stories.plantStoryInfo.open && report.stories.plantStoryInfo.label.includes('植物小传') && report.stories.plantStoryInfo.title === '苔藓' && report.stories.plantStoryInfo.text.includes('绒绒') && report.stories.bottleStoryInfo.open && report.stories.bottleStoryInfo.label.includes('瓶中故事') && report.stories.bottleStoryInfo.title === '樱庭瓶' && report.stories.bottleStoryInfo.text.includes('樱花') && report.stories.bottleStoryInfo.ownedBefore === report.stories.bottleStoryInfo.ownedAfter && !report.stories.bottleStoryInfo.inside && report.stories.noteRain.includes('听雨') && report.stories.noteNight.includes('好梦') && report.stories.noteBreeze.includes('风'), 'plant & bottle essays open from badge icons without triggering cards; room boards follow weather/time');
    ok(report.insidePano.err === '' && report.insidePano.yawMoved > 1.5 && report.insidePano.snapLen > 2000 && report.insidePano.yaws === 4, 'every bottle renders a 360° inside panorama across yaw angles and mouse movement turns the view');
    ok(report.insidePano.ridgeMax < 1e-9, 'panorama ridge waves repeat seamlessly after a full 360° turn');
    ok(Array.isArray(report.insidePano.motifStable) && report.insidePano.motifStable.length === 8 && report.insidePano.motifStable.every((m) => m.lit > 400 && m.bad <= 6 && m.diff < 2000), 'panorama motifs (trees, windmill, lavender, glow-flowers, garden props) stay identical when translated — no x-driven randomness or flying trees');
    ok(report.room.decor && report.room.decor.err === '' && report.room.decor.fns && report.room.decor.count === 11, 'lived-in room decor functions render through full frames without errors');
    {
      const rl = report.roomLife || {};
      ok(rl.err === '' && rl.fns === true && rl.available && rl.available.cat && rl.available.clock && rl.available.record && rl.available.tea, 'room life helpers present and all four hotspots measurable on desktop');
      ok(rl.hits && rl.hits.cat === 'cat' && rl.hits.clock === 'clock' && rl.hits.record === 'record' && rl.hits.tea === 'tea' && rl.hits.miss === '' && rl.hits.label.includes('小橘猫') && rl.hits.centerMiss, 'sill cat, tea cup, turntable and wall clock hit-test separately while window centre stays free');
      ok(rl.rain && rl.rain.n === 14 && rl.rain.moved >= 12 && rl.rain.inside, 'rainy window glass draws 14 drifting droplets inside the pane');
      const sw = rl.swift || {};
      ok(sw.catHover && sw.catHover.title.includes('小橘猫') && sw.catHover.cursor === 'pointer' && sw.winHover && sw.winHover.title.includes('窗外') && sw.winHover.cursor === 'pointer' && sw.leave && sw.leave.title === '' && sw.leave.cursor === '', 'hovering the cat or window shows its tip and pointer cursor, pointerleave clears both');
      ok(sw.catClick && sw.catClick.count === 1 && sw.catClick.joy && sw.catClick.fx.length >= 1 && sw.catClick.particles >= 7 && !sw.catClick.open, 'petting the sill cat bumps roomLife, floats a line, bursts particles and never opens the window');
      ok(sw.teaClick && sw.teaClick.count === 1 && sw.teaClick.joy && sw.teaClick.fx && !sw.teaClick.open && sw.clockClick && sw.clockClick.count === 1 && sw.clockClick.joy && !sw.clockClick.open, 'sipping tea and tapping the clock answer in place with floating lines and no overlay');
      ok(sw.recClick && sw.recClick.off && sw.recClick.off.count === 1 && sw.recClick.off.music === false && sw.recClick.off.bodyOff && sw.recClick.on && sw.recClick.on.count === 2 && sw.recClick.on.music === true && !sw.recClick.on.bodyOff && !sw.recClick.open, 'turntable toggles music off and on again (button state synced) and counts both taps');
      ok(rl.done && rl.done.allDone && rl.done.counts === '1,1,2,1' && rl.done.celebrateText && rl.done.toast.includes('小屋的日常'), 'touching all four little things completes the room-life set with a celebration and toast');
      ok(rl.save && rl.save.roundtrip && rl.norm && rl.norm.cat === 0 && rl.norm.tea === 7 && rl.norm.record === 2 && rl.norm.clock === 0 && rl.norm.allDone === false, 'roomLife counters survive save-code roundtrip and sanitize bad values');
      const hi = report.grad && report.grad.helpInfo ? report.grad.helpInfo.text : '';
      ok(['小橘猫', '唱片机', '挂钟', '风铃', '雨痕'].every((t) => hi.includes(t)), 'in-game help mentions the clickable cat, tea, turntable, clock and weather-reactive details');
    }
    {
      const pr = report.palRoam || {};
      const rng = pr.ranges || {};
      ok(pr.fatal === '' && pr.renErr === '' && pr.outOfBounds === 0, 'roaming main-bottle pals simulate and render cleanly across day/night without leaving the glass');
      ok(rng.snail > 40 && rng.ant > 100 && rng.ladybug > 60 && rng.frog > 80 && rng.deer > 90 && rng.squirrel > 80 && rng.spider > 40 && rng.bird > 60, 'every main-bottle companion travels across the bottle (snail, ant, ladybug, frog, deer, squirrel, spider, bird)');
      const md = pr.modes || {};
      ok(md.frog === 'hop,sit' && md.squirrel === 'hop,sit' && md.ladybug === 'fly,pause,walk' && md.bird === 'fly,land,perch,takeoff' && md.spider === 'climb,drop,ground,web' && /walk/.test(md.deer) && /walk/.test(md.snail) && /walk/.test(md.ant), 'species use their own roaming behaviours (hopping frog/squirrel, flying ladybug, perching bird, silk-climbing spider)');
      ok(pr.birdY && pr.birdY[0] < -300 && pr.birdY[1] > -140 && pr.spiderY && pr.spiderY[0] < -340 && pr.spiderY[1] > -130 && pr.movedNow === 8, 'bird flies high and descends to the soil, spider drops from its web, and all eight companions move within a few seconds');
      const hi2 = report.grad && report.grad.helpInfo ? report.grad.helpInfo.text : '';
      ok(hi2.includes('不再呆呆钉在原地'), 'in-game help mentions that main-bottle companions now roam around');
    }
    {
      const ip = report.insidePalRoam || {};
      ok(ip.fatal === '' && ip.renErr === '' && ip.all === 12 && ip.inBounds && ip.moved >= 6, 'inside-bottle companions are anchored in the bottle world, stay in bounds and drift on their own');
      ok(ip.rot && ip.rot.sameWorldAng && ip.rot.offBefore && ip.rot.onAfter && Math.abs(ip.rot.to - ip.rot.expect) < 1.5, 'turning the camera pans companions with the panorama while their world angle stays fixed');
      ok(ip.rotateAway && ip.rotateAway.onscreen === false && ip.sweep && ip.sweep.kinds === 12 && ip.sweep.maxOn < 12 && ip.sweep.maxOn >= 2, 'companions are scattered all around the bottle: turning away hides them and sweeping the full circle reveals all 12');
      ok(ip.hitHidden === false && ip.hitVisible === true, 'a companion can only be tapped when it is on the visible side of the bottle');
      const hi3 = report.grad && report.grad.helpInfo ? report.grad.helpInfo.text : '';
      ok(hi3.includes('跟着瓶内世界一起转'), 'in-game help explains that bottle companions stay in the bottle world as the camera turns');
    }
    {
      const hs = report.house || {};
      ok(hs.fatal === '' && hs.renErr === '' && hs.rooms === 'study,living,bedroom,sunroom' && hs.navBtns === 4 && hs.switchClick && hs.switchClick.room === 'living' && hs.switchClick.active && hs.switchClick.banner && hs.switchClick.bannerName === '客厅' && hs.noWindowInLiving, 'cozy house ships four switchable rooms with a nav dock, banner and study-only bottle/window interactions');
      const cr = hs.catRoam || {};
      ok(['study', 'living', 'bedroom', 'sunroom'].every((r) => cr[r] && cr[r].nodes >= 1 && cr[r].bounds && cr[r].range > 35 && /walk/.test(cr[r].modes) && /sit/.test(cr[r].modes)), 'the cat wanders and rests across every room without leaving the stage');
      ok(['study', 'living', 'bedroom', 'sunroom'].every((r) => cr[r] && cr[r].nodes >= 2 && /jump/.test(cr[r].modes) && cr[r].jump > 15), 'the cat hops between furniture spots in every room');
      const cc = hs.catClick || {};
      ok(cc.count === 1 && cc.size >= 10 && cc.size <= 13 && cc.life <= 2.0 && /喵/.test(cc.line || ''), 'petting the cat floats a small whisper-sized meow line and keeps her seated briefly');
      const it = hs.inter || {};
      ok(it.fireHit === 'fire' && it.fireToggled && it.lampHit === 'lamp' && it.lampToggled && it.bedLampHit === 'lamp' && it.mistHit === 'mist' && it.mistOn, 'living-room fireplace/lamp, bedroom night lamp and sunroom watering can are clickable room props');
      ok(hs.flyHidden && hs.flyHidden.spawn === false && hs.flyHidden.len === 0 && hs.flyHidden.layerKids === 0 && cc.room === 'study' && it.fireRoom === 'living', 'dew-drop effects stay hidden outside the study while house props keep their own room-tagged fx');
      const hi4 = report.grad && report.grad.helpInfo ? report.grad.helpInfo.text : '';
      ok(['客厅', '卧室', '阳光房', '喵喵叫'].every((t) => hi4.includes(t)), 'in-game help introduces the extra rooms and the meowing cat');
    }
    {
      const rb = report.roomBgm || {};
      const combos = rb.combos || [];
      const needKeys = ['living_sunny', 'living_rain', 'living_breeze', 'bedroom_sunny', 'bedroom_rain', 'bedroom_breeze', 'sunroom_sunny', 'sunroom_rain', 'sunroom_breeze'];
      ok(rb.fatal === '' && combos.length === 9 && rb.unique && rb.unique.badInfo === 0 && rb.unique.keys === 9 && rb.unique.labels === 9 && rb.unique.titles === 9 && needKeys.every((k) => combos.some((c) => c.theme === k && c.label && c.track)), 'living / bedroom / sunroom each pick their own BGM for sunny / rain / breeze with nine distinct labels and tracks');
      const st = rb.study || {};
      ok(st.sunny && st.sunny.theme === 'sunny' && st.sunny.label === '晴日拾光' && st.rain && st.rain.theme === 'rain' && st.rain.label === '雨落玻璃' && st.breeze && st.breeze.theme === 'breeze' && st.breeze.label === '风过叶梢', 'study keeps the long-standing weather CC0 tracks (晴日拾光 / 雨落玻璃 / 风过叶梢)');
      ok(rb.inBottle && rb.inBottle.theme === 'in' && rb.inBottle.label === '天竺莲谣' && rb.inBottle2 && rb.inBottle2.theme === 'in' && rb.backHome && rb.backHome.theme === 'bedroom_rain' && rb.backHome.label === rb.bedroomRainLabel && rb.livingRainLabel === '客厅 · 雨夜炉火', 'country bottle BGM still overrides room music and returning home restores the current room+weather track');
      const meta = rb.tracksMeta || [];
      ok(meta.length === 9 && meta.every((m) => m.mp3 && m.dur >= 100 && m.bytes > 200000 && m.label), 'all nine room weather tracks are long MP3s (>=100s) ready for seamless room-to-room crossfades');
    }
    {
      const r31 = report.r31 || {};
      const w31 = r31.windows || {};
      ok(r31.fatal === '' && w31.study && w31.living && w31.bedroom && w31.sunroom && ['study', 'living', 'bedroom', 'sunroom'].every((r) => w31[r].hitPoint && w31[r].opened.open && w31[r].opened.room === r && w31[r].opened.title === '窗外' && /窗外/.test(w31[r].opened.sub0) && /身后/.test(w31[r].opened.subPi) && w31[r].opened.frameErrs === '' && w31[r].opened.pix && !w31[r].opened.pix.err), 'all four rooms open their own full-screen window panorama from a window click (day/night/rain, yaw 0 to pi, shared chrome)');
      const ar = ['study', 'living', 'bedroom', 'sunroom'].map((r) => w31[r].opened.aria);
      const subs = ['study', 'living', 'bedroom', 'sunroom'].map((r) => w31[r].opened.sub0);
      const pix = ['study', 'living', 'bedroom', 'sunroom'].map((r) => w31[r].opened.pix);
      const dist = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
      ok(ar.join('|') === '窗外的青山与小溪|客厅窗外的湖畔牧场|卧室窗外的花园与狐狸|阳光房窗外的野花草甸' && new Set(ar).size === 4 && new Set(subs).size === 4 && /湖畔牧场/.test(subs[1]) && /花园与玫瑰拱门/.test(subs[2]) && /野花草甸/.test(subs[3]) && dist(pix[1], pix[2]) > 12 && dist(pix[2], pix[3]) > 12 && dist(pix[0], pix[1]) > 12 && w31.living.tip.includes('湖畔牧场') && w31.bedroom.tip.includes('花园') && w31.sunroom.tip.includes('野花草甸') && w31.living.cursor === 'pointer', 'each room has a distinct window scene, aria label, facing subtitle, hover tip and average colour (lake farm / fox garden / wildflower meadow)');
      const c31 = r31.cats || {};
      ok(['study', 'living', 'bedroom', 'sunroom'].every((r) => c31[r] && c31[r].names && c31[r].names.join(',') === '小橘猫,奶牛猫,三花猫' && c31[r].k.length === 3 && c31[r].k.every((k) => k >= 0.72) && c31[r].k[0] >= 0.85 && c31[r].layoutNodes.every((n) => n >= 2)), 'every room houses three named cats (小橘猫 / 奶牛猫 / 三花猫) with bigger models and two perches each');
      ok(['study', 'living', 'bedroom', 'sunroom'].every((r) => c31[r] && c31[r].roam && c31[r].roam.bounds && c31[r].roam.modes.every((m) => /walk/.test(m) && /sit/.test(m) && /jump/.test(m)) && c31[r].roam.jump.every((j) => j > 12)), 'all three cats in every room wander, sit, sleep and hop between spots without leaving the stage');
      ok(['study', 'living', 'bedroom', 'sunroom'].every((r) => c31[r] && c31[r].hits.length === 3 && c31[r].hits.every((h, i) => h && h.id === 'cat' && h.idx === i && h.label.includes(['小橘猫', '奶牛猫', '三花猫'][i])) && c31[r].pet && c31[r].pet.length === 3), 'each cat has its own hit target and petting label, and tapping all three works');
      ok(['study', 'living', 'bedroom', 'sunroom'].every((r) => c31[r] && c31[r].pet && c31[r].pet.length === 3 && c31[r].pet.every((p, i) => p.idx === i && p.meow && p.size >= 10 && p.size <= 13 && p.life <= 2.0 && p.room === r)), 'petting any of the three cats answers with a whisper-sized meow line (10-13px, <=2s) in the current room');
      const s31 = r31.specials || {};
      ok(s31.chime && s31.chime.ok && s31.chime.after && s31.herb && s31.herb.ok && s31.herb.after && s31.chime.fxRoom === 'study' && s31.herb.fxRoom === 'study', 'study window chime and shelf succulent answer clicks with room-tagged fx');
      ok(s31.radio && s31.radio.ok && s31.radio.after && s31.blanket && s31.blanket.ok && s31.blanket.after && s31.fire && s31.fire.ok && s31.fire.after && s31.lamp && s31.lamp.ok && s31.lamp.after && s31.radio.fxRoom === 'living' && s31.blanket.fxRoom === 'living', 'living sideboard radio and sofa blanket toggle alongside the fireplace and floor lamp');
      ok(s31.musicBox && s31.musicBox.ok && s31.musicBox.after && s31.dream && s31.dream.ok && s31.dream.after && s31.mobile && s31.mobile.ok && s31.mobile.after && s31.bedLamp && s31.bedLamp.ok && s31.bedLamp.after && s31.musicBox.fxRoom === 'bedroom', 'bedroom music box, dreamcatcher and cloud mobile respond to clicks beside the night lamp');
      ok(s31.pinwheel && s31.pinwheel.ok && s31.pinwheel.after && s31.sunChime && s31.sunChime.ok && s31.sunChime.after && s31.seed && s31.seed.ok && s31.seed.after && s31.mist && s31.mist.ok && s31.mist.after && s31.pinwheel.fxRoom === 'sunroom' && s31.seed.fxRoom === 'sunroom', 'sunroom pinwheels, glass wind chime and seedling tray respond alongside the watering can');
      ok(['chime', 'herb', 'radio', 'blanket', 'fire', 'lamp', 'musicBox', 'dream', 'mobile', 'bedLamp', 'pinwheel', 'sunChime', 'seed', 'mist'].every((k) => s31[k] && !s31[k].open && s31[k].kind && s31[k].after), 'no room interaction steals the window overlay or misfires');
      ok(r31.renErrOff === '', 'all four rooms render cleanly day/night/rain with every toggleable prop switched off');
      const hi5 = report.grad && report.grad.helpInfo ? report.grad.helpInfo.text : '';
      ok(['小橘猫', '奶牛猫', '三花猫', '湖畔牧场', '小狐狸', '野花草甸', '收音机', '八音盒', '捕梦网', '小风车'].every((t) => hi5.includes(t)), 'in-game help introduces the three cats, the new outside views with their animals and the new room interactions');
    }
    {
      const c3 = report.cats3d || {};
      ok(c3.fatal === '' && c3.total === 33 && c3.ready === 33 && c3.broken === 0 && c3.breeds.join(',') === 'orange,tuxedo,calico' && ['orange', 'tuxedo', 'calico'].every((b) => c3.frames && c3.frames[b] && c3.frames[b].sit === 3 && c3.frames[b].sleep === true && c3.frames[b].walk === 4 && c3.frames[b].jump === 3) && c3.alpha && c3.alpha.opaque > 8000 && c3.alpha.transparent > 20000 && c3.alpha.maxA === 255 && c3.alpha.minA < 20 && c3.draws >= 3, 'Blender-rendered 3D cat sprites decode (33 RGBA frames: 3 sit expressions, sleep, 4-frame walk, 3-frame jump per breed) and are drawn by the game');
      const hi6 = report.grad && report.grad.helpInfo ? report.grad.helpInfo.text : '';
      ok(hi6.includes('Blender 4.5 3D 建模渲染'), 'in-game help mentions the cats are rendered from Blender 3D models');
    }
    ok(report.touch.shiftHit === 'clover' && report.touch.shiftMiss === false, 'main-bottle plant hit-testing follows the shifted flora layer when the panorama is turned');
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
    const r16 = report.round16Inside;
    ok(report.audio.node && report.audio.count === 9 && report.audio.keys === 'breeze,cn,fr,in,jp,mx,nl,rain,sunny' && report.audio.allValid && report.audio.sources === 9 && report.audio.bytesSum > 3000000, 'ttBgm embeds 9 valid CC0 MP3 tracks (3 weather + 6 country) from HoliznaCC0');
    ok(report.audio.def.enabled && report.audio.def.theme === 'sunny' && report.audio.def.label === '晴日拾光' && report.audio.def.track === 'Bubbles (Lofi, Bright, Relaxed)' && report.audio.def.artist === 'HoliznaCC0' && report.audio.def.source === 'https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/bubbles-lofi-bright-relaxed/' && report.audio.def.license === 'CC0' && report.audio.def.place === 'default', 'default sunny theme reports new HoliznaCC0 CC0 track metadata');
    ok(report.audio.weather.rain.theme === 'rain' && report.audio.weather.rain.label === '雨落玻璃' && report.audio.weather.rain.track === 'Drifting Piano' && report.audio.weather.rain.artist === 'HoliznaCC0' && report.audio.weather.rain.license === 'CC0' && report.audio.weather.breeze.theme === 'breeze' && report.audio.weather.breeze.label === '风过叶梢' && report.audio.weather.breeze.track === 'Birds (LoFi, Chill)' && report.audio.weather.breeze.license === 'CC0' && report.audio.weather.sunny.theme === 'sunny' && report.audio.weather.sunny.label === '晴日拾光', 'weather themes switch to distinct rain / breeze / sunny CC0 tracks');
    ok(report.audio.lotus.theme === 'in' && report.audio.lotus.label === '天竺莲谣' && report.audio.lotus.track === 'Lucid (Lofi, Dreamy, Chill)' && report.audio.lotus.artist === 'HoliznaCC0' && report.audio.lotus.source === 'https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/lucid-lofi-dreamy-chill/' && report.audio.lotus.license === 'CC0' && report.audio.lotus.place === 'in' && report.audio.lotus.weatherTheme === 'sunny', 'lotus inside scene uses its sunny-day country theme (天竺莲谣)');
    ok(report.audio.lotusRain.theme === 'in' && report.audio.lotusRain.label === '天竺莲谣' && report.audio.lotusRain.track === 'Lucid (Lofi, Dreamy, Chill)' && report.audio.lotusRain.place === 'in' && report.audio.lotusRain.weatherTheme === 'rain', 'exotic bottle keeps its own country theme even in rain while place theme stays in');
    ok(report.audio.back.theme === 'sunny' && report.audio.back.label === '晴日拾光' && report.audio.back.place === 'default', 'closing the bottle restores sunny weather theme on desktop');
    ok(report.audio.rainSfx.theme === 'rain' && report.audio.rainSfx.label === '雨落玻璃' && report.audio.rainSfx.noise >= 2 && report.audio.rainSfx.tones >= 1 && report.audio.rainSfx.pop, 'rain weather plays noise-based rain SFX, switches to rain music and describes it in weather popover');
    ok(report.audio.weatherRand.initial === 'sunny,rain,breeze' && report.audio.weatherRand.rolls === 'breeze,rain,breeze' && report.audio.weatherRand.changedEveryTime && Math.abs(report.audio.weatherRand.timer - 41.78) < 0.02, 'weighted random weather rolls all three and never repeats the same weather twice in a row');
    ok(r16.pals.kinds === 'ant,bee,bird,butterfly,deer,firefly,frog,hedgehog,ladybug,snail,spider,squirrel' && r16.pals.drawKinds === r16.pals.kinds && r16.pals.tapLines === 12 && r16.pals.perBottle === '6,4,4,4,5,4,5,4,5,5' && r16.pals.inBounds, 'all 12 companion kinds render across 10 bottles with tap lines');
    ok(r16.pals.uninvitedEmpty === 0 && r16.pals.firstDelay >= 9.5 && r16.pals.firstDelay <= 22.5 && r16.pals.guestAuto.len === 1 && r16.pals.guestAuto.kind === 'firefly' && r16.pals.guestAuto.owned === false && r16.pals.guestAuto.guest === true && r16.pals.guestAuto.stay === 12 && r16.pals.guestMid.len === 1 && r16.pals.guestMid.fade === 1 && r16.pals.guestAfter.len === 0 && r16.pals.guestAfter.kind === null && r16.pals.guestAfter.last === 'firefly' && r16.pals.guestAfter.gap === 28, 'uninvited companions stay hidden, visit occasionally for a short stay, then leave with a gap');
    ok(r16.pals.ownedVisible.kinds === 'firefly,butterfly,ant,bird' && r16.pals.ownedVisible.allOwned === true && r16.pals.ownedVisible.fallbackKinds === 'ant,bird' && r16.pals.allOwned.len === 12 && r16.pals.allOwned.inBounds, 'only invited companions stay visible, including any unlisted ones via spare slots');
    ok(r16.pals.unowned.label === '萤火虫来串门 · 伙伴页可邀请' && r16.pals.unowned.pulses === 1 && r16.pals.unowned.palFx === 1 && r16.pals.unowned.bits >= 5 && r16.pals.unowned.tapDelta === 1 && r16.pals.unowned.fxErr === '' && r16.pals.unowned.drawErr === '', 'tapping a visiting uninvited companion gives visit label, pulse, pal fx and bits');
    ok(r16.pals.owned.label === '微光 · 在你掌心亮了亮' && r16.pals.owned.label === r16.pals.owned.expected && r16.pals.owned.pulses === 1 && r16.pals.owned.palFx === 1 && r16.pals.owned.bits >= 5 && r16.pals.owned.tapDelta === 1, 'tapping an invited companion gives its dedicated line and pulse');
    ok(r16.sky.day.night === 0 && r16.sky.day.type === 'sky' && r16.sky.day.sky === 'sun' && r16.sky.day.label === '日光暖融融 ✦' && r16.sky.day.bits >= 6 && r16.sky.day.fxErr === '', 'tapping daytime sun adds sky fx, sun label and star bits');
    ok(r16.sky.night.night === 1 && r16.sky.night.type === 'sky' && r16.sky.night.sky === 'moon' && r16.sky.night.label === '月色正好 ✦' && r16.sky.night.bits >= 6 && r16.sky.night.fxErr === '', 'tapping nighttime moon adds sky fx, moon label and star bits');
    ok(r16.wind.synth.timer && r16.wind.synth.windFx === 0, 'synthetic pointerdown without buttons or pointer type does not arm hold-to-wind');
    ok(r16.wind.after.armed.timer && r16.wind.after.armed.at && r16.wind.after.cleared && r16.wind.after.windFx === 1 && r16.wind.after.label === '轻风拂过 ✦' && r16.wind.after.bits >= 4 && r16.wind.after.fxErr === '', 'holding 520ms starts wind fx with label and particles, then clears hold');
    ok(r16.wind.drag.armed && r16.wind.drag.cleared && r16.wind.drag.noWind, 'moving more than 16px cancels hold-to-wind before it fires');
    const mini = report.round16;
    ok(mini.sort.start.mode === 'order' && mini.sort.start.drops === 4 && mini.sort.start.remain === '74,60,47,36' && mini.sort.start.wrap && mini.sort.start.row && mini.sort.start.charges === 2 && mini.sort.start.hasExtra, 'sortDew deals 4 drops (largest first), spends 1 charge and shows extra board');
    ok(mini.sort.wrong.collected === 0 && mini.sort.wrong.remain === '74,60,47,36' && mini.sort.wrong.coolT > 0 && mini.sort.wrong.badClass && mini.sort.wrong.gain === 0 && mini.sort.coolCleared === 0, 'wrong sort pick gives no reward and short cooldown that clears');
    ok(mini.sort.done.currentNull && mini.sort.done.hidden && mini.sort.done.gainsOk && mini.sort.done.gamesDone === 1 && mini.sort.done.targets === 4 && mini.sort.done.toast.includes('完成了「露珠排序」') && mini.sort.done.toast.includes('额外 +'), 'completing 4 sorted rounds pays round rewards + bonus and finishes');
    ok(mini.hold.start.mode === 'charge' && mini.hold.start.wrap && mini.hold.start.zone && mini.hold.start.water && mini.hold.start.pad && mini.hold.start.charges === 2, 'holdDew shows charge tube, zone, water and hold pad');
    ok(mini.hold.overflow.holding === false && mini.hold.overflow.fill === 0 && mini.hold.overflow.coolT > 0 && mini.hold.overflow.collected === 0 && mini.hold.overflow.gain === 0, 'holding until overflow fails with cooldown and no reward');
    ok(mini.hold.wrong.holding === false && mini.hold.wrong.fill === 0 && mini.hold.wrong.coolT > 0 && mini.hold.wrong.collected === 0 && mini.hold.wrong.gain === 0, 'releasing outside the lit zone fails with no reward');
    ok(mini.hold.done.currentNull && mini.hold.done.hidden && mini.hold.done.gainsOk && mini.hold.done.gamesDone === 2 && mini.hold.done.targets === 8 && mini.hold.done.toast.includes('完成了「屏息蓄露」') && mini.hold.done.toast.includes('额外 +'), '4 charged drops complete holdDew with rewards and bonus');
    ok(mini.cup.start.mode === 'catch' && mini.cup.start.field && mini.cup.start.cup && parseFloat(mini.cup.start.left0) === 50 && mini.cup.start.charges === 2, 'cupDew shows cup field, cup and count');
    ok(mini.cup.keyRight.cup === 0.58 && mini.cup.keyRight.aria === '58' && parseFloat(mini.cup.keyRight.left) === 58 && mini.cup.keyLeft.cup === 0.5, 'arrow keys move cup and update aria/position');
    ok(mini.cup.drag.cup === 0.25 && mini.cup.drag.pointer === 77 && mini.cup.dragEnd.pointer === null, 'pointer drag moves cup during drag and clears on pointerup');
    ok(mini.cup.miss.collected === 0 && mini.cup.miss.gain === 0, 'drop outside the cup gives no reward');
    ok(mini.cup.done.currentNull && mini.cup.done.hidden && mini.cup.done.gainsOk && mini.cup.done.gamesDone === 3 && mini.cup.done.targets === 13 && mini.cup.done.toast.includes('完成了「引露入盏」') && mini.cup.done.toast.includes('额外 +'), 'catching 5 drops completes cupDew with rewards and bonus');
    for (const [key, id, label] of [['sort', '露珠排序', '轮'], ['hold', '屏息蓄露', '滴'], ['cup', '引露入盏', '滴']]){
      const e = mini.early[key];
      ok(e.currentNull && e.hidden && e.gainOnFinish === 0 && e.gameDelta === 0 && e.toast.includes(`先收下了 1 ${label}`) && e.toast.includes('已得露珠保留') && e.toast.includes(id), `${key} minigame early finish keeps earned dew and reports unit ${label}`);
    }
    for (const [key, expected] of [['sort', '「露珠排序」时间到了 · 排好了 0 轮'], ['hold', '「屏息蓄露」时间到了 · 蓄住了 0 滴'], ['cup', '「引露入盏」时间到了 · 接住了 0 滴']]){
      const t = mini.timeouts[key];
      ok(t.currentNull && t.hidden && t.toast === expected && t.gain === 0 && t.gameDelta === 0 && t.targetDelta === 0, `${key} minigame timeout toast: ${expected}`);
    }
    ok(report.grad.grad0.status.ready === false && report.grad.grad0.host && report.grad.grad0.items === 3 && report.grad.grad0.doneItems === 0 && report.grad.grad0.btnDisabled && !report.grad.grad0.seal, 'graduation progress card starts incomplete and disabled');
    ok(report.grad.grad0.firstInWishes && report.grad.grad0.wishesBeforeCodex, 'collection page order: graduation card -> wishes -> postcards/codex');
    ok(report.grad.grad1.status.bottlesOwned === 5 && report.grad.grad1.status.worldsPlanted === 2 && report.grad.grad1.status.postcardsOwned === 1 && !report.grad.grad1.status.ready && report.grad.grad1.btnDisabled && !report.grad.grad1.seal, 'partial graduation progress tracks 5/9 bottles, 2/6 plants, 1/4 postcards');
    ok(report.grad.gradReady.status.ready && report.grad.gradReady.readyClass && report.grad.gradReady.seal && !report.grad.gradReady.btnDisabled && report.grad.gradReady.btnText.includes('翻开毕业纪念页') && report.grad.gradReady.doneItems === 3, 'full collection unlocks graduation card, seal and button');
    ok(report.grad.gradModal.open && report.grad.gradModal.label === '花园毕业纪念页' && report.grad.gradModal.title === '四季集齐 · 毕业纪念' && report.grad.gradModal.poster && report.grad.gradModal.posterLen > 5000 && report.grad.gradModal.saveBtn && report.grad.gradModal.shareBtn, 'graduation modal shows poster image + save/share buttons');
    ok(report.grad.gradUrlLen > 5000 && report.grad.gradShare.includes('毕业啦') && report.grad.gradShare.includes('一捧春山') && report.grad.gradShare.includes('A HANDFUL OF SPRING') && report.grad.gradShare.includes('github.io/rain/tiny-terrarium') && report.grad.gradCopied.includes('毕业啦') && report.grad.gradShareToast.includes('已复制'), 'graduation share text copies with game name, stats and URL');
    ok(report.grad.gradSaved.length === 1 && report.grad.gradSaved[0].href.startsWith('data:image/png;base64,') && report.grad.gradSaved[0].name.includes('一捧春山') && report.grad.gradSaved[0].name.includes('毕业纪念') && report.grad.gradSaved[0].name.endsWith('.png') && report.grad.gradSaveToast.includes('已保存'), 'graduation poster downloads as PNG with brand/season filename');
    ok(report.grad.pcModal.open && report.grad.pcModal.saveBtn && report.grad.pcModal.shareBtn && report.grad.pcUrlLen > 2000 && report.grad.pcShare.includes('一捧春山') && report.grad.pcShare.includes('A HANDFUL OF SPRING') && report.grad.pcShare.includes('春 · 樱信') && report.grad.pcShare.includes('tiny-terrarium'), 'postcard modal offers save image + branded share text');
    ok(report.grad.pcSaved.length === 1 && report.grad.pcSaved[0].href.startsWith('data:image/png;base64,') && report.grad.pcSaved[0].name.includes('一捧春山') && report.grad.pcSaved[0].name.includes('明信片') && report.grad.pcSaved[0].name.includes('春-樱信') && report.grad.pcSaveToast.includes('已保存') && report.grad.pcCopied.includes('春 · 樱信') && report.grad.pcShareToast.includes('已复制'), 'postcard saves PNG and copies unified share copy');
    ok(report.grad.insideShare.exists && report.grad.insideShare.copied === report.grad.insideShare.expected && report.grad.insideShare.copied.includes('一捧春山') && report.grad.insideShare.copied.includes('A HANDFUL OF SPRING') && report.grad.insideShare.copied.includes('樱庭瓶') && report.grad.insideShare.copied.includes('tiny-terrarium') && report.grad.insideShare.toast.includes('已复制'), 'inside view share button copies branded bottle text with URL');
    ok(report.grad.welcomeInfo.pCount === 3 && report.grad.welcomeInfo.len < 190 && report.grad.helpInfo.open && report.grad.helpInfo.items === 7 && report.grad.helpInfo.notes === 3 && report.grad.helpInfo.hasRange, 'welcome trimmed to 3 lines; help split into 7 short items + 3 notes with volume sliders');
    ok(['露珠排序', '屏息蓄露', '引露入盏', 'CC0', '伙伴', '起一阵轻风', '聚露盘', '小沙漏', '许愿铃', '雨落玻璃', '风过叶梢', '晴日拾光', '20–42', '2 分钟', '窗外的青山', '360°', '小传', '小屋'].every((t) => report.grad.helpInfo.text.includes(t)) && !['流星雨', '接雨滴', '追蒲公英'].some((t) => report.grad.helpInfo.text.includes(t)), 'in-game help lists new minigames, companions, wind gesture, weather music/sounds and new tools without retired games');
    ok(report.grad.coachDuringGrace === false && report.grad.coachAfterGrace.on && report.grad.coachAfterGrace.tools && report.grad.coachAfterGrace.text.includes('器具页'), 'coach tips wait out grace period after welcome then fire when actionable');
    ok(report.save.roundtrip && report.save.badRejected, 'save code export/decode roundtrip');
    const T = report.tools;
    ok(T.data.count === 8 && T.data.keys === 'watering,miststone,jar,lamp,trowel,dewbowl,hourglass,wishbell' && T.data.icons === 47 && T.data.allIcons && T.data.newIcons, '8 tools with 47 icons including dewbowl / hourglass / wishbell');
    ok(T.data.oldNorm.watering === 2 && T.data.oldNorm.trowel === 1 && T.data.oldNorm.dewbowl === 3 && T.data.oldNorm.hourglass === 6 && T.data.oldNorm.wishbell === 0, 'old saves migrate new tools to 0 and clamp them by max level');
    ok(T.buyDewbowl.lv === 1 && T.buyDewbowl.spent === T.buyDewbowl.cost && T.buyDewbowl.toast.includes('聚露盘') && T.buyDewbowl.toast.includes('Lv.1'), 'buying 聚露盘 spends 360 dew, levels up and toasts');
    ok(T.dewbowl.garden === T.dewbowl.expectedGarden && T.dewbowl.ant === T.dewbowl.expectedAnt && T.dewbowl.gardenG === T.dewbowl.expectedGarden && T.dewbowl.antG === T.dewbowl.expectedAnt && T.dewbowl.garden < 4 && T.dewbowl.ant < 2.5, '聚露盘 shortens natural and collector gather intervals at Lv.5');
    ok(T.hourglass.base === 120 && T.hourglass.fast === 80 && T.hourglass.charges === 3 && T.hourglass.chargeT === 0 && T.hourglass.waitText.length > 0, 'garden table recharges every 2 minutes and 小沙漏 speeds it up (120s to 80s at Lv.5)');
    ok(T.wishbell.boosted === T.wishbell.expected && T.wishbell.postBoosted === T.wishbell.postExpected && T.wishbell.boosted > T.wishbell.base && T.wishbell.postBoosted > T.wishbell.postBase && T.wishbell.text.includes('奖励 +'), '许愿铃 boosts wish and postcard rewards and updates wish card text');
    ok(T.palBuy.owned && T.palBuy.discovered && T.palBuy.spent === 3000 && T.palBuy.hasSound && T.palBuy.osc >= 6 && T.palBuy.toast.includes('小蚂蚁') && T.palBuy.toast.includes('住进了花园'), 'buying a companion plays dedicated pal sound (6 tones) with toast and discovery');
    ok(T.palSilent === 0, 'pal sound stays silent when sound is disabled');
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
