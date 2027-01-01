import { bingoLines, decodeGame, neededWords, newCard } from './core.js';
import { isJa, t } from './i18n.js';

const PREFIX = 'custombingo-card:';
const MAX_SAVED = 20;
const $ = (id) => document.getElementById(id);
const cardEl = $('card');

let game;
let card;
let storageKey;

if (/iPhone|iPad|iPod/.test(navigator.userAgent) || !isJa) {
  $('promo-link').href = `https://apps.apple.com/${isJa ? 'jp/' : ''}app/id6811016993`;
}

function showMessage(text) {
  $('message-text').textContent = text;
  $('message').classList.remove('hidden');
}

// リンクごとに別のカードとして保存するためのキー
function hash(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    const ok = saved.size === game.size && saved.cells.length === game.size ** 2
      && saved.cells.filter((c) => !c.free).length === neededWords(game.size, game.free);
    return ok ? { size: saved.size, cells: saved.cells } : null;
  } catch {
    return null;
  }
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ ...card, savedAt: Date.now() }));
  } catch {
    $('no-storage').classList.remove('hidden');
  }
}

// 古いカードを残しすぎない
function prune() {
  try {
    const savedAt = (key) => JSON.parse(localStorage.getItem(key)).savedAt || 0;
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX))
      .sort((a, b) => savedAt(b) - savedAt(a))
      .slice(MAX_SAVED).forEach((k) => localStorage.removeItem(k));
  } catch { /* 消せなくても遊ぶのに支障はない */ }
}

function build() {
  cardEl.style.setProperty('--size', card.size);
  cardEl.replaceChildren(...card.cells.map((cell, i) => {
    const button = document.createElement('button');
    const label = document.createElement('span');
    label.textContent = cell.word;
    button.className = cell.free ? 'cell free' : 'cell';
    button.disabled = cell.free;
    button.append(label);
    button.addEventListener('click', () => {
      cell.marked = !cell.marked;
      save();
      update();
    });
    button.dataset.index = i;
    return button;
  }));
  fit();
  update();
}

// 単語がマスに収まる大きさまで文字を縮める。
// 英単語はなるべく途中で折り返さず、小さくなりすぎるときだけ折り返しを許す
function fit() {
  for (const button of cardEl.children) {
    const label = button.firstChild;
    const box = button.clientWidth - 6;
    const shrink = (wrap, min) => {
      label.style.overflowWrap = wrap;
      for (let px = Math.min(28, Math.floor(box * 0.45)); px >= min; px--) {
        label.style.fontSize = `${px}px`;
        if (label.scrollWidth <= box + 1 && label.offsetHeight <= box + 1) return true;
      }
      return false;
    };
    if (!shrink('normal', 9)) shrink('anywhere', 6);
  }
}

function update() {
  const lines = bingoLines(card);
  const winning = new Set(lines.flat());
  [...cardEl.children].forEach((button, i) => {
    button.classList.toggle('marked', card.cells[i].marked);
    button.classList.toggle('winning', winning.has(i));
    if (!card.cells[i].free) button.setAttribute('aria-pressed', card.cells[i].marked);
  });
  $('bingo').textContent = lines.length ? t.bingo : '';
}

function deal() {
  card = newCard(game);
  save();
  build();
}

$('clear').addEventListener('click', () => {
  if (!card.cells.some((c) => c.marked && !c.free) || !confirm(t.confirmClear)) return;
  card.cells.forEach((c) => { c.marked = c.free; });
  save();
  update();
});
$('redraw').addEventListener('click', () => { if (confirm(t.confirmRedraw)) deal(); });
window.addEventListener('hashchange', () => location.reload());

async function start() {
  const payload = location.hash.slice(1);
  if (!payload) return showMessage(t.noLink);
  try {
    game = await decodeGame(payload);
  } catch {
    return showMessage(t.unsupported);
  }
  if (!game) return showMessage(t.badLink);

  storageKey = PREFIX + hash(payload);
  document.title = t.cardTitle(game.name);
  $('list-name').textContent = game.name;
  $('game').classList.remove('hidden');
  card = load();
  if (card) build();
  else deal();
  prune();

  let width = cardEl.clientWidth;
  window.addEventListener('resize', () => {
    if (cardEl.clientWidth === width) return;
    width = cardEl.clientWidth;
    fit();
  });
}

start();
