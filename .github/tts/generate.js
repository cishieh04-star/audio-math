// 讀「題目.txt」「破音字規則.txt」「設定.txt」，用 Google Cloud Text-to-Speech 產生 mp3，
// 並產生試聽頁 index.html。只重做有變動的句子。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { BUILTIN_RULES, parseCustomRules, annotate, buildSSML } = require('./core.js');

const ROOT = path.resolve(__dirname, '..', '..');
const AUDIO_DIR = path.join(ROOT, 'audio');
const MANIFEST = path.join(AUDIO_DIR, 'manifest.json');
const KEY = process.env.GOOGLE_TTS_KEY;

function readText(name) {
  const p = path.join(ROOT, name);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').replace(/^﻿/, '') : '';
}

function fail(msg) {
  console.error('❌ ' + msg);
  process.exit(1);
}

// ---- 設定 ----
const settings = { '聲音': 'cmn-TW-Wavenet-A', '語速': '0.9' };
readText('設定.txt').split('\n').forEach(line => {
  const t = line.trim();
  if (!t || t.startsWith('#')) return;
  const m = t.match(/^(.+?)\s*[=＝:：]\s*(.+)$/);
  if (m) settings[m[1].trim()] = m[2].trim();
});
const voice = settings['聲音'];
const rate = parseFloat(settings['語速']);
if (!/^[a-z]{2,3}-[A-Z]{2}-/.test(voice)) fail(`設定.txt 的「聲音」看不懂：${voice}`);
if (!(rate >= 0.25 && rate <= 2)) fail(`設定.txt 的「語速」要介於 0.25 到 2 之間，現在是：${settings['語速']}`);

// ---- 規則 ----
const custom = parseCustomRules(readText('破音字規則.txt'));
if (custom.errors.length) fail('破音字規則.txt 有錯：\n' + custom.errors.join('\n'));
const rules = [...custom.rules, ...BUILTIN_RULES];

// ---- 題目 ----
// 1) 題目.txt：一行「檔名|文字」，沒寫檔名就自動編號 q001…
// 2) 題目/<資料夾>.txt：整課的句子放這裡，音檔存到 audio/<資料夾>/。
//    沒寫檔名時，用跟遊戲一樣的方式（GV.key）從文字算出檔名，遊戲就能直接找到。
function gameKey(s) {
  let x = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; }
  return ('0000000' + x.toString(16)).slice(-8);
}
const items = [];
const seen = new Set();
const errors = [];
const NAME_RE = /^[\w\-\u4e00-\u9fff]+(\/[\w\-\u4e00-\u9fff]+)*$/;
function readLines(fileLabel, content, folder) {
  let auto = 0;
  content.split('\n').forEach((line, i) => {
    const raw = line.replace(/\r$/, '');
    if (!raw.trim() || raw.trim().startsWith('#')) return;
    let name, text;
    const bar = raw.search(/[|｜]/);
    if (bar > 0 && !folder) { // 題目/ 資料夾裡一行就是一句（句子裡可能有 ｜），不拆檔名
      name = raw.slice(0, bar).trim();
      text = raw.slice(bar + 1).trim();
    } else if (folder) {
      text = raw.trim();
      name = gameKey(text);
    } else {
      auto++;
      text = raw.trim();
      name = 'q' + String(auto).padStart(3, '0');
    }
    name = name.replace(/\.mp3$/i, '').replace(/\\/g, '/');
    if (folder) name = folder + '/' + name;
    if (!NAME_RE.test(name)) { errors.push(`${fileLabel} 第 ${i + 1} 行的檔名「${name}」只能用英文、數字、中文、- 和 _（資料夾用 / 分隔）`); return; }
    if (!text) { errors.push(`${fileLabel} 第 ${i + 1} 行「${name}」沒有文字`); return; }
    if (seen.has(name)) return; // 同一句出現兩次，只錄一次
    seen.add(name);
    items.push({ name, text, folder: folder || '', ssml: buildSSML(text, rules), ann: annotate(text, rules) });
  });
}
readLines('題目.txt', readText('題目.txt'), '');
const QDIR = path.join(ROOT, '題目');
if (fs.existsSync(QDIR)) {
  fs.readdirSync(QDIR).filter(f => f.endsWith('.txt')).sort().forEach(f => {
    const folder = f.replace(/\.txt$/, '');
    if (!NAME_RE.test(folder)) { errors.push(`題目資料夾裡的檔名「${f}」只能用英文、數字、中文、- 和 _`); return; }
    readLines('題目/' + f, fs.readFileSync(path.join(QDIR, f), 'utf8').replace(/^\uFEFF/, ''), folder);
  });
}
if (errors.length) fail('題目.txt 有錯：\n' + errors.join('\n'));

// ---- 產生音檔 ----
async function synth(ssml) {
  const body = {
    input: { ssml },
    voice: { languageCode: voice.split('-').slice(0, 2).join('-'), name: voice },
    audioConfig: { audioEncoding: 'MP3', speakingRate: rate },
  };
  for (let attempt = 1; attempt <= 6; attempt++) {
    const res = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize?key=' + encodeURIComponent(KEY), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return Buffer.from(data.audioContent, 'base64');
    const msg = (data.error && data.error.message) || res.statusText;
    if (res.status === 429 || res.status >= 500) { await new Promise(r => setTimeout(r, 5000 * attempt)); continue; }
    throw new Error(`Google 回覆錯誤（${res.status}）：${msg}`);
  }
  throw new Error('Google 一直忙線，請稍後再按一次重新執行。');
}

// 過關遊戲片段：用 ffmpeg 去掉前後的靜音，轉成 32kbps（沒有 ffmpeg 就用原檔）
function shrink(buf) {
  try {
    const { spawnSync } = require('child_process');
    const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-af',
      'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse',
      '-ac', '1', '-ar', '24000', '-b:a', '32k', '-f', 'mp3', 'pipe:1'], { input: buf, maxBuffer: 64 * 1024 * 1024 });
    if (r.status === 0 && r.stdout && r.stdout.length > 500) return r.stdout;
  } catch (e) {}
  return buf;
}

function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

function buildIndex(list) {
  const rows = list.map(it => {
    const txt = it.ann.chars.map((c, k) => it.ann.ann[k]
      ? `<ruby class="m">${esc(c)}<rt>${esc(it.ann.ann[k].zy)}</rt></ruby>` : esc(c)).join('');
    const url = 'audio/' + it.name.split('/').map(encodeURIComponent).join('/') + '.mp3';
    return `<tr><td class="n">${esc(it.name)}</td><td><div class="t">${txt}</div><audio controls preload="none" src="${url}"></audio></td></tr>`;
  }).join('\n');
  return `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>數學名師教室語音 試聽頁</title>
<style>
body{margin:0;font-family:"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;background:#fffaf0;color:#2b2b2b;font-size:18px}
header{background:#e07a2f;color:#fff;padding:16px 20px}h1{margin:0;font-size:24px}header p{margin:4px 0 0;font-size:15px;opacity:.9}
main{max-width:900px;margin:0 auto;padding:12px}
.bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:10px 0}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:12px;overflow:hidden}
td{border-bottom:1px solid #ead9c4;padding:10px 8px;vertical-align:top}
.n{font-family:monospace;font-size:14px;color:#666;width:110px;word-break:break-all}
.t{font-size:22px;line-height:2.1}.m{color:#c0392b;font-weight:700}rt{font-size:12px;color:#c0392b}
audio{width:100%;max-width:420px;margin-top:4px}
</style></head><body>
<header><h1>數學名師教室語音 試聽頁</h1><p>共 ${list.length} 句。紅色字是有指定讀音的破音字，上面是注音。聲音：${esc(voice)}，語速：${rate}</p></header>
<main>
<div class="bar"><label>播放速度：<select id="spd"><option>0.6</option><option>0.75</option><option selected>1</option><option>1.25</option></select></label></div>
<table>
${rows}
</table>
</main>
<script>
document.getElementById('spd').onchange=function(){var v=parseFloat(this.value);document.querySelectorAll('audio').forEach(function(a){a.playbackRate=v;a.defaultPlaybackRate=v;});};
document.addEventListener('play',function(e){document.querySelectorAll('audio').forEach(function(a){if(a!==e.target)a.pause();});e.target.playbackRate=parseFloat(document.getElementById('spd').value);},true);
</script>
</body></html>
`;
}

(async () => {
  if (!items.length) { console.log('題目.txt 是空的，沒有要產生的音檔。'); }
  if (items.length && !KEY) fail('找不到金鑰：請到 repo 的 Settings → Secrets and variables → Actions，新增名為 GOOGLE_TTS_KEY 的 secret。');

  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  let manifest = {};
  try { manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')); } catch (e) {}

  let made = 0, kept = 0, stopAll = false;
  const failures = [];
  const todo = [];
  for (const it of items) {
    const hash = crypto.createHash('sha1').update(JSON.stringify([voice, rate, it.ssml])).digest('hex').slice(0, 12);
    const file = path.join(AUDIO_DIR, it.name + '.mp3');
    if (manifest[it.name] && manifest[it.name].hash === hash && fs.existsSync(file)) {
      if (it.folder === 'lv' && !manifest[it.name].small) { // 舊的片段檔：補做縮小
        const b = shrink(fs.readFileSync(file)); if (b.length < fs.statSync(file).size) fs.writeFileSync(file, b);
        manifest[it.name].small = 1;
      }
      kept++; continue;
    }
    todo.push({ it, hash, file });
  }
  console.log(`要錄 ${todo.length} 句，沿用 ${kept} 句。`);
  let next = 0;
  async function worker() {
    while (!stopAll && next < todo.length) {
      const { it, hash, file } = todo[next++];
      try {
        let buf = await synth(it.ssml);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        if (it.folder === 'lv') buf = shrink(buf); // 過關遊戲的片段：去掉前後空白、檔案變小
        fs.writeFileSync(file, buf);
        manifest[it.name] = { hash, text: it.text };
        if (it.folder === 'lv') manifest[it.name].small = 1;
        made++;
        if (made % 100 === 0) console.log(`…已錄 ${made} / ${todo.length}`);
      } catch (e) {
        failures.push(`${it.name}：${e.message}`);
        console.error(`✗ ${it.name}：${e.message}`);
        if (/（40[03]）/.test(e.message)) stopAll = true; // 金鑰或權限問題，後面也會失敗
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));

  // 題目.txt 裡已經刪掉的句子，從清單移除（mp3 檔保留，避免遊戲還在用）
  const removed = Object.keys(manifest).filter(n => !seen.has(n));
  removed.forEach(n => delete manifest[n]);

  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + '\n');

  // 每個資料夾一份 manifest.json（遊戲用來知道哪些句子有錄好的聲音）
  const folders = {};
  items.forEach(it => {
    if (!it.folder || !manifest[it.name]) return;
    (folders[it.folder] = folders[it.folder] || []).push(it.name.slice(it.folder.length + 1));
  });
  Object.entries(folders).forEach(([f, keys]) => {
    fs.mkdirSync(path.join(AUDIO_DIR, f), { recursive: true });
    fs.writeFileSync(path.join(AUDIO_DIR, f, 'manifest.json'), JSON.stringify({ voice, rate, keys }) + '\n');
  });
  fs.writeFileSync(path.join(ROOT, 'index.html'), buildIndex(items.filter(it => it.folder !== 'lv')));

  console.log(`\n新產生 ${made} 個，沒變動沿用 ${kept} 個。`);
  if (removed.length) console.log(`題目.txt 已刪除、但保留 mp3 的：${removed.join('、')}`);
  if (failures.length) fail(`有 ${failures.length} 句失敗：\n` + failures.join('\n'));
})();
