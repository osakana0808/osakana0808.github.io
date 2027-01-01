import { encodeGame, neededWords, parseShareText } from './core.js';
import { makeQr } from './qr.js';
import { t } from './i18n.js';

const DENSE_VERSION = 20; // これより大きい型番は、離れた画面から読み取りにくい
const $ = (id) => document.getElementById(id);

let latest = 0;

function drawQr(url) {
  const canvas = $('qr');
  const qr = makeQr(url);
  canvas.classList.toggle('hidden', !qr);
  $('qr-note').textContent = !qr ? t.qrTooLong : qr.version > DENSE_VERSION ? t.qrDense : '';
  if (!qr) return;
  const margin = 4;
  const count = qr.modules.length + margin * 2;
  const scale = Math.max(4, Math.ceil(1000 / count));
  canvas.width = canvas.height = count * scale;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  qr.modules.forEach((row, y) => row.forEach((on, x) => {
    if (on) ctx.fillRect((x + margin) * scale, (y + margin) * scale, scale, scale);
  }));
}

async function update() {
  const turn = ++latest;
  const text = $('source').value;
  const info = $('list-info');
  const list = parseShareText(text);
  const size = Number(document.querySelector('[name=size]:checked').value);
  const free = $('free').checked;
  const need = neededWords(size, free);
  const ready = !!list && list.words.length >= need;

  info.classList.toggle('error', !!text.trim() && !ready);
  if (!text.trim()) info.textContent = '';
  else if (!list) info.textContent = t.badSource;
  else if (!ready) info.textContent = t.tooFew(list.name, list.words.length, need);
  else info.textContent = t.listInfo(list.name, list.words.length);

  if (!ready) return $('result').classList.add('hidden');
  const payload = await encodeGame({ name: list.name, size, free, words: list.words });
  if (turn !== latest) return; // 待っている間に入力が変わった
  const url = new URL('./', location.href);
  url.search = '';
  url.hash = payload;
  $('url').value = url.href;
  $('open').href = url.href;
  drawQr(url.href);
  $('result').classList.remove('hidden');
}

$('source').addEventListener('input', () => {
  const list = parseShareText($('source').value);
  if (list) $('free').checked = list.free;
  update();
});
for (const el of document.querySelectorAll('[name=size], #free')) el.addEventListener('change', update);

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('url').value);
  } catch {
    $('url').select();
    if (!document.execCommand('copy')) return;
  }
  $('copy').textContent = t.copied;
  setTimeout(() => { $('copy').textContent = t.copy; }, 2000);
});

$('qr').setAttribute('aria-label', t.qrAlt);
update();
