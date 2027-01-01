// カスタムビンゴ ウェブ版の共通処理（画面に触らない部分）。
//
// 参加用リンクの形式: play/#<形式><データ>
//   中身は JSON 配列 [リスト名, マスのサイズ, フリーマス(1/0), [単語, ...]] の UTF-8
//   形式 1 = そのまま / 2 = deflate-raw で圧縮。どちらも base64url にする
// # より後ろはサーバーに送信されない。アプリからリンクを作るときもこの形式に合わせる。

export const SIZES = [3, 4, 5, 6];

export const neededWords = (size, free) => size * size - (free ? 1 : 0);

// アプリの共有テキスト（lib/services/share_service.dart の encode）を読む
export function parseShareText(text) {
  if (!text.includes('[BingoList]')) return null;
  let name = '';
  let free = true;
  let pastHeader = false;
  const words = [];
  for (const line of text.split(/\r?\n/)) {
    if (pastHeader || (!line.trim() && name)) {
      pastHeader = true;
      words.push(...line.split(',').map((w) => unescapeWord(w.trim())).filter(Boolean));
    } else if (line.startsWith('name:')) {
      name = line.slice(5).trim();
    } else if (line.startsWith('freeSpace:')) {
      free = line.includes('yes');
    }
  }
  return name && words.length ? { name, free, words } : null;
}

const unescapeWord = (w) => w.replace(/\\([n\\])/g, (_, c) => (c === 'n' ? '\n' : '\\'));

function toBase64Url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

async function pipe(bytes, transform) {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encodeGame({ name, size, free, words }) {
  const raw = new TextEncoder().encode(JSON.stringify([name, size, free ? 1 : 0, words]));
  const plain = '1' + toBase64Url(raw);
  if (typeof CompressionStream === 'undefined') return plain;
  try {
    const packed = '2' + toBase64Url(await pipe(raw, new CompressionStream('deflate-raw')));
    return packed.length < plain.length ? packed : plain;
  } catch {
    return plain;
  }
}

// 壊れたリンクなら null。圧縮に対応していない古いブラウザでは 'unsupported' を投げる
export async function decodeGame(payload) {
  const kind = payload[0];
  if (kind !== '1' && kind !== '2') return null;
  let inflate;
  if (kind === '2') {
    try {
      inflate = new DecompressionStream('deflate-raw');
    } catch {
      throw new Error('unsupported');
    }
  }
  try {
    let bytes = fromBase64Url(payload.slice(1));
    if (inflate) bytes = await pipe(bytes, inflate);
    const [name, size, free, words] = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (typeof name !== 'string' || !SIZES.includes(size) || !Array.isArray(words)) return null;
    if (!words.every((w) => typeof w === 'string' && w)) return null;
    if (words.length < neededWords(size, !!free)) return null;
    return { name, size, free: !!free, words };
  } catch {
    return null;
  }
}

function randomInt(max) {
  const buf = new Uint32Array(1);
  const limit = Math.floor(2 ** 32 / max) * max;
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % max;
}

// フリーマスの位置はアプリと同じ（偶数サイズでは中央の右下）
export function newCard({ size, free, words }) {
  const pool = [...words];
  const cells = [];
  const center = Math.floor(size / 2) * size + Math.floor(size / 2);
  for (let i = 0; i < size * size; i++) {
    if (free && i === center) {
      cells.push({ word: 'FREE', free: true, marked: true });
    } else {
      const [word] = pool.splice(randomInt(pool.length), 1);
      cells.push({ word, free: false, marked: false });
    }
  }
  return { size, cells };
}

// そろった列ごとのマス番号
export function bingoLines({ size, cells }) {
  const n = [...Array(size).keys()];
  const lines = [
    ...n.map((r) => n.map((c) => r * size + c)),
    ...n.map((c) => n.map((r) => r * size + c)),
    n.map((i) => i * size + i),
    n.map((i) => i * size + size - 1 - i),
  ];
  return lines.filter((line) => line.every((i) => cells[i].marked));
}
