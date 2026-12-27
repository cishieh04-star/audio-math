// ===== 注音 → 拼音（含聲調數字）=====
const ZY_INITIAL = {'ㄅ':'b','ㄆ':'p','ㄇ':'m','ㄈ':'f','ㄉ':'d','ㄊ':'t','ㄋ':'n','ㄌ':'l','ㄍ':'g','ㄎ':'k','ㄏ':'h','ㄐ':'j','ㄑ':'q','ㄒ':'x','ㄓ':'zh','ㄔ':'ch','ㄕ':'sh','ㄖ':'r','ㄗ':'z','ㄘ':'c','ㄙ':'s'};
const ZY_FINAL = {
  '':'', 'ㄚ':'a','ㄛ':'o','ㄜ':'e','ㄝ':'e','ㄞ':'ai','ㄟ':'ei','ㄠ':'ao','ㄡ':'ou','ㄢ':'an','ㄣ':'en','ㄤ':'ang','ㄥ':'eng','ㄦ':'er',
  'ㄧ':'i','ㄧㄚ':'ia','ㄧㄛ':'io','ㄧㄝ':'ie','ㄧㄞ':'iai','ㄧㄠ':'iao','ㄧㄡ':'iu','ㄧㄢ':'ian','ㄧㄣ':'in','ㄧㄤ':'iang','ㄧㄥ':'ing',
  'ㄨ':'u','ㄨㄚ':'ua','ㄨㄛ':'uo','ㄨㄞ':'uai','ㄨㄟ':'ui','ㄨㄢ':'uan','ㄨㄣ':'un','ㄨㄤ':'uang','ㄨㄥ':'ong',
  'ㄩ':'ü','ㄩㄝ':'üe','ㄩㄢ':'üan','ㄩㄣ':'ün','ㄩㄥ':'iong'
};
const ZY_ALONE = {
  'ㄧ':'yi','ㄧㄚ':'ya','ㄧㄛ':'yo','ㄧㄝ':'ye','ㄧㄞ':'yai','ㄧㄠ':'yao','ㄧㄡ':'you','ㄧㄢ':'yan','ㄧㄣ':'yin','ㄧㄤ':'yang','ㄧㄥ':'ying',
  'ㄨ':'wu','ㄨㄚ':'wa','ㄨㄛ':'wo','ㄨㄞ':'wai','ㄨㄟ':'wei','ㄨㄢ':'wan','ㄨㄣ':'wen','ㄨㄤ':'wang','ㄨㄥ':'weng',
  'ㄩ':'yu','ㄩㄝ':'yue','ㄩㄢ':'yuan','ㄩㄣ':'yun','ㄩㄥ':'yong'
};
const ZY_TONE = {'ˊ':'2','ˇ':'3','ˋ':'4','˙':'5'};

function zhuyinToPinyin(zy) {
  zy = zy.trim();
  let tone = '1';
  let s = '';
  for (const c of zy) {
    if (ZY_TONE[c]) tone = ZY_TONE[c];
    else if (c !== 'ˉ') s += c;
  }
  let ini = '';
  if (ZY_INITIAL[s[0]]) { ini = ZY_INITIAL[s[0]]; s = s.slice(1); }
  let fin;
  if (!ini) {
    fin = ZY_ALONE[s] !== undefined ? ZY_ALONE[s] : ZY_FINAL[s];
  } else if (s === '') {
    fin = ['zh','ch','sh','r','z','c','s'].includes(ini) ? 'i' : '';
  } else {
    fin = ZY_FINAL[s];
    if (fin && 'jqx'.includes(ini)) fin = fin.replace('ü', 'u');
  }
  if (fin === undefined) return null;
  return ini + fin + tone;
}

function isZhuyin(s) { return /[ㄅ-ㄯ]/.test(s); }
function toPinyin(reading) { return isZhuyin(reading) ? zhuyinToPinyin(reading) : reading.trim(); }

// ===== 內建破音字規則（注音）=====
// re 比對到的範圍內，所有的 ch 都標成 zy 的讀音
const BUILTIN_RULES = [
  { ch:'量', zy:'ㄌㄧㄤˊ', hz:'良', re:/量(長度|面積|身高|體重|角度|高度|寬度|周長|看看|一量|量看|出)|測量|量角器/g, note:'量長度、量面積（測量的意思）' },
  { ch:'數', zy:'ㄕㄨˋ', hz:'樹', re:/數線|任何數|格數/g, note:'數線、任何數、格數' },
  { ch:'數', zy:'ㄕㄨˇ', hz:'鼠', re:/([0-9０-９一二三四五六七八九十百]+)個\1個數|數一數|數數看|數看看|數到|數一下/g, note:'5個5個數、數一數（數數的意思）' },
  { ch:'發', zy:'ㄈㄚ', re:/發/g, note:'發' },
  { ch:'得', zy:'ㄉㄜˊ', hz:'德', re:/切得越多|覺得|得安息/g, note:'切得越多、覺得、得安息' },
  { ch:'長', zy:'ㄔㄤˊ', hz:'常', re:/長度|長方|邊長|周長|一樣長|的長|多長|很長|比較長|較長|長短|全長/g, note:'一樣長、腳的長、長度' },
  { ch:'被', zy:'ㄅㄟˋ', hz:'倍', re:/被/g, note:'被' },
  { ch:'當', zy:'ㄉㄤ', hz:'噹', re:/當作/g, note:'當作、當作單位' },
  { ch:'假', zy:'ㄐㄧㄚˇ', hz:'甲', re:/假分數/g, note:'假分數' },
  { ch:'和', zy:'ㄏㄜˊ', hz:'合', re:/內角和|外角和/g, note:'內角和' },
  { ch:'髮', zy:'ㄈㄚˇ', hz:'法', re:/髮/g, note:'髮髻、頭髮' },
  { ch:'髒', zy:'ㄗㄤ', hz:'贓', re:/髒/g, note:'髒' },
  { ch:'處', zy:'ㄔㄨˋ', hz:'觸', re:/(來|深|好|到|住|遠|近|高|低|此|何|之|壞|用|益)處/g, note:'來處、深處' },
  { ch:'柵', zy:'ㄓㄚˋ', hz:'榨', re:/柵/g, note:'柵' },
];

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// 自訂規則：每行「詞語 字 讀音」，讀音可用注音或拼音（例：量長度 量 ㄌㄧㄤˊ）
function parseCustomRules(text) {
  const rules = [], errors = [];
  text.split('\n').forEach((line, i) => {
    const t = line.trim();
    if (!t || t.startsWith('#')) return;
    const parts = t.split(/\s+/);
    let word, ch, reading;
    let hzc = '';
    if (parts.length >= 3) [word, ch, reading, hzc] = parts;
    else if (parts.length === 2 && [...parts[0]].length === 1) { word = parts[0]; ch = parts[0]; reading = parts[1]; }
    else { errors.push(`第 ${i+1} 行格式不對：「${t}」`); return; }
    if (!word.includes(ch)) { errors.push(`第 ${i+1} 行：「${word}」裡面沒有「${ch}」`); return; }
    const py = toPinyin(reading);
    if (!py) { errors.push(`第 ${i+1} 行：看不懂讀音「${reading}」`); return; }
    rules.push({ ch, zy: reading, py, hz: hzc ? [...hzc][0] : '', re: new RegExp(escapeRe(word), 'g') });
  });
  return { rules, errors };
}

// 回傳每個字的讀音標記陣列（null 表示不處理）
function annotate(text, rules) {
  const chars = [...text];
  // 建立 UTF-16 index → 字元 index 對照
  const map = []; let u = 0;
  chars.forEach((c, i) => { map[u] = i; u += c.length; });
  const ann = new Array(chars.length).fill(null);
  for (const r of rules) {
    r.re.lastIndex = 0;
    let m;
    while ((m = r.re.exec(text)) !== null) {
      if (m[0].length === 0) { r.re.lastIndex++; continue; }
      const start = map[m.index];
      const len = [...m[0]].length;
      for (let k = start; k < start + len; k++) {
        if (chars[k] === r.ch && ann[k] === null) ann[k] = { zy: r.zy, py: r.py || zhuyinToPinyin(r.zy), hz: r.hz || '' };
      }
    }
  }
  return { chars, ann };
}

function xmlEscape(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
}

// 要「連在一起唸」的詞：整個詞包成一個 phoneme，避免 Google 把它拆開、中間斷掉
const WORD_RULES = [
  { w: '除以', py: 'chu2 yi3' },
  { w: '個位數', py: 'ge4 wei4 shu4' },
  { w: '個位', py: 'ge4 wei4' },
  { w: '倍數', py: 'bei4 shu4' },
];

// 要「停一下」的地方：｜前後都符合時，在｜的位置停頓（避免「千、百、十、一開始」被唸成「一開始」）
const BREAK_RULES = ['十、一｜開始'];

// 有算式的句子（含「等於」），逗號、頓號後面停一下，免得式子連在一起聽不清楚
const PAUSE = { '，': '450ms', '；': '450ms', '、': '300ms', '：': '300ms' };
function buildSSML(text, rules) {
  const EQ = text.includes('等於');
  const { chars, ann } = annotate(text, rules);
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    for (const b of BREAK_RULES) { const [a, z] = b.split('｜').map(x => [...x]);
      if (i >= a.length && chars.slice(i - a.length, i).join('') === a.join('') && chars.slice(i, i + z.length).join('') === z.join('')) out += '<break time="300ms"/>'; }
    const wr = WORD_RULES.find(r => chars.slice(i, i + [...r.w].length).join('') === r.w);
    if (wr) { out += `<phoneme alphabet="pinyin" ph="${wr.py}">${xmlEscape(wr.w)}</phoneme>`; i += [...wr.w].length - 1; continue; }
    const c = chars[i];
    out += ann[i] ? `<phoneme alphabet="pinyin" ph="${ann[i].py}">${xmlEscape(c)}</phoneme>` : xmlEscape(c);
    if (EQ && PAUSE[c]) out += `<break time="${PAUSE[c]}"/>`;
  }
  return `<speak>${out}</speak>`;
}

// Gemini 語音不能指定讀音：把破音字換成同音字（只用在送出的文字）
function buildGeminiText(text, rules) {
  const { chars, ann } = annotate(text, rules);
  return chars.map((c, i) => (ann[i] && ann[i].hz) ? ann[i].hz : c).join('');
}

if (typeof module !== 'undefined') module.exports = { zhuyinToPinyin, toPinyin, BUILTIN_RULES, parseCustomRules, annotate, buildSSML, buildGeminiText };
