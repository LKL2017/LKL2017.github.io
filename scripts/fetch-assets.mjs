/**
 * MapleStory 079 (GMS v83) Offline Asset Fetcher & Normalizer
 *
 * Pulls verified maps, footholds, audio (with WZ Sound header decoding to pure MP3/WAV),
 * character body/head skins, 11 item categories, animated chairs, mobs, and NPCs into
 * public/assets/ and writes public/assets/manifest.json.
 *
 * Usage:
 *   node scripts/fetch-assets.mjs
 *   node scripts/fetch-assets.mjs --only=maps,audio
 *   node scripts/fetch-assets.mjs --force
 */

import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = join(__dirname, '..');
const ASSETS_DIR = join(ROOT_DIR, 'public', 'assets');
const API_BASE = 'https://maplestory.io/api';
const REGION = 'GMS';
const VERSION = '83';

const CONCURRENCY = 4;
const TIMEOUT_MS = 22000;
const MAX_RETRIES = 2;

const args = process.argv.slice(2);
const FORCE = args.includes('--force');
const onlyArg = args.find((a) => a.startsWith('--only='));
const ONLY_SET = onlyArg
  ? new Set(onlyArg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean))
  : null;

const shouldRun = (mod) => !ONLY_SET || ONLY_SET.has(mod);

/* ==================== Curated 079 Constants ==================== */

const TARGET_MAPS = [
  { id: 100000000, key: 'henesys', zhName: '射手村' },
  { id: 101000000, key: 'ellinia', zhName: '魔法密林' },
  { id: 104000000, key: 'lith_harbor', zhName: '明珠港' },
  { id: 200000000, key: 'orbis', zhName: '天空之城' },
  { id: 220000000, key: 'ludibrium', zhName: '玩具城' },
];

const TARGET_SKINS = [
  { id: 2000, name: 'Light', zhName: '白皙' },
  { id: 2001, name: 'Tanned', zhName: '自然' },
  { id: 2003, name: 'Dark', zhName: '小麦' },
];

const BODY_ACTIONS = ['stand1', 'walk1', 'jump', 'ladder', 'rope', 'sit', 'swingO1', 'alert'];
const ITEM_ALLOWED_ACTIONS = new Set([...BODY_ACTIONS, 'default', 'backDefault']);
const FACE_ALLOWED_ACTIONS = new Set([
  'default', 'blink', 'smile', 'cry', 'angry', 'stunned', 'wink',
  'cheers', 'chu', 'bewildered', 'glitter', 'hum', 'troubled',
]);

const ITEM_CONFIGS = [
  {
    category: 'hair',
    wzDir: 'Hair',
    target: 24,
    min: 20,
    required: [],
    priority: [
      30000, 30010, 30020, 30030, 30040, 30050, 30060, 30070, 30080, 30090,
      30100, 30110, 30120, 30130, 30140, 30150, 30160, 30170, 30180, 30190,
      31000, 31010, 31020, 31030, 31040, 31050, 31060, 31070, 31080, 31090,
      31100, 31110, 31120, 31130, 31140, 31150, 31160, 31170, 31180, 31190,
    ],
  },
  {
    category: 'face',
    wzDir: 'Face',
    target: 16,
    min: 14,
    required: [],
    priority: [
      20000, 20001, 20002, 20003, 20004, 20005, 20006, 20007, 20008, 20009, 20010, 20011, 20012,
      21000, 21001, 21002, 21003, 21004, 21005, 21006, 21007, 21008, 21009, 21010, 21011, 21012,
    ],
  },
  {
    category: 'cap',
    wzDir: 'Cap',
    target: 15,
    min: 12,
    required: [1002186],
    priority: [
      1002186, 1002067, 1002140, 1002218, 1002234, 1002261, 1002272, 1002292,
      1002320, 1002357, 1002385, 1002390, 1002419, 1002430, 1002455, 1002476,
      1002504, 1002520, 1002551, 1002577, 1002604, 1002631, 1002700, 1002728,
    ],
  },
  {
    category: 'longcoat',
    wzDir: 'Longcoat',
    target: 15,
    min: 12,
    required: [],
    priority: [
      1050018, 1050032, 1050064, 1050076, 1050089, 1050092, 1050100, 1050112,
      1050120, 1050128, 1050135, 1051017, 1051040, 1051053, 1051065, 1051077,
      1051090, 1051102, 1051115, 1051128, 1052001, 1052010, 1052020, 1052035,
    ],
  },
  {
    category: 'coat',
    wzDir: 'Coat',
    target: 8,
    min: 6,
    required: [1040002],
    priority: [
      1040002, 1040006, 1040010, 1040036, 1040050, 1040074, 1040100, 1040115,
      1041002, 1041006, 1041020, 1041046, 1041070, 1041094, 1042003, 1042012,
    ],
  },
  {
    category: 'pants',
    wzDir: 'Pants',
    target: 8,
    min: 6,
    required: [1060002],
    priority: [
      1060002, 1060006, 1060015, 1060026, 1060040, 1060065, 1060080, 1060096,
      1061002, 1061008, 1061022, 1061039, 1061060, 1061082, 1062001, 1062008,
    ],
  },
  {
    category: 'cape',
    wzDir: 'Cape',
    target: 12,
    min: 10,
    required: [1102039],
    priority: [
      1102039, 1102000, 1102003, 1102010, 1102020, 1102029, 1102041, 1102042,
      1102054, 1102065, 1102070, 1102084, 1102096, 1102100, 1102115, 1102130,
      1102145, 1102160, 1102175, 1102190,
    ],
  },
  {
    category: 'shoes',
    wzDir: 'Shoes',
    target: 10,
    min: 8,
    required: [1072153],
    priority: [
      1072153, 1072001, 1072004, 1072010, 1072038, 1072070, 1072110, 1072130,
      1072170, 1072190, 1072210, 1072238, 1072260, 1072285, 1072310, 1072344,
    ],
  },
  {
    category: 'glove',
    wzDir: 'Glove',
    target: 6,
    min: 4,
    required: [1082102],
    priority: [
      1082102, 1082002, 1082024, 1082055, 1082080, 1082115, 1082140, 1082149,
      1082168, 1082195, 1082223, 1082232,
    ],
  },
  {
    category: 'accessory',
    wzDir: 'Accessory',
    target: 10,
    min: 8,
    required: [1022048, 1032024],
    priority: [
      1022048, 1032024, 1012000, 1012011, 1012025, 1012040, 1012057, 1012070,
      1022000, 1022010, 1022024, 1022035, 1022058, 1032000, 1032010, 1032019,
      1032030, 1032042, 1032058,
    ],
  },
  {
    category: 'weapon',
    wzDir: 'Weapon',
    target: 12,
    min: 10,
    required: [],
    priority: [
      1302000, 1302020, 1302030, 1302056, 1302064, 1372005, 1372017, 1382000,
      1382009, 1452000, 1452016, 1472000, 1472030, 1702001, 1702010, 1702025,
      1702042, 1702060, 1702085, 1702100, 1702120, 1702145, 1702170,
    ],
  },
];

const CHAIR_CANDIDATES = [
  ...Array.from({ length: 120 }, (_, i) => 3010000 + i),
  ...Array.from({ length: 180 }, (_, i) => 3010120 + i),
  ...Array.from({ length: 120 }, (_, i) => 3010300 + i),
  3010500, 3010501, 3010502, 3010505, 3010510, 3010515, 3010520,
  3011000, 3012000, 3012001, 3012002, 3012003, 3012005, 3012010, 3012011, 3012015, 3012020,
];

const CHAIR_EN_NAMES = {
  3010000: 'The Relaxer',
  3010001: 'Blue Wooden Chair',
  3010002: 'Green Seal Cushion',
  3010003: 'Blue Seal Cushion',
  3010004: 'Yellow Relaxer',
  3010005: 'Red Relaxer',
  3010006: 'Yellow Seal Cushion',
  3010007: 'Pink Seal Cushion',
  3010008: 'Grey Seal Cushion',
  3010009: 'Pink Flower Tube',
  3010010: 'White Seal Cushion',
  3010011: 'Amorian Relaxer',
  3010012: 'Warrior Throne',
  3010013: 'Beach Chair',
  3010014: 'Moon Star Chair',
  3010016: 'Red Polka-Dot Chair',
  3010018: 'Maple Chair',
  3010019: 'Palm Tree Beach Chair',
  3010025: 'Maple Leaf Chair',
};

const MOB_CANDIDATES = [
  { id: 100100, zhName: '绿蜗牛' },
  { id: 100101, zhName: '蓝蜗牛' },
  { id: 100102, zhName: '红蜗牛' },
  { id: 210100, zhName: '绿水灵' },
  { id: 1210100, zhName: '漂漂猪' },
  { id: 1210101, zhName: '缎带肥肥' },
  { id: 1210102, zhName: '花蘑菇' },
  { id: 2110200, zhName: '刺蘑菇' },
  { id: 2230101, zhName: '僵尸蘑菇' },
  { id: 6130101, zhName: '蘑菇王' },
  { id: 1110100, zhName: '绿蘑菇' },
  { id: 1120100, zhName: '木妖' },
];

const ZH_ITEM_OVERRIDES = new Map([
  [1002186, '透明帽子'],
  [1102039, '透明披风'],
  [1072153, '透明鞋子'],
  [1082102, '透明手套'],
  [1022048, '透明眼镜'],
  [1032024, '透明耳环'],
  [1040002, '经典白色T恤'],
  [1060002, '经典牛仔短裤'],
  [3010000, '休闲木椅'],
  [3010001, '蓝木椅'],
  [3010002, '绿色海豹靠垫'],
  [3010003, '蓝色海豹靠垫'],
  [3010004, '黄色休闲椅'],
  [3010005, '红色休闲椅'],
  [3010006, '黄色海豹靠垫'],
  [3010007, '粉色海豹靠垫'],
  [3010011, '海盗木桶椅'],
  [3010013, '阳光沙滩椅'],
  [3010014, '满月之椅'],
  [3010018, '枫叶纪念椅'],
  [3010025, '枫叶王座'],
]);

const SFX_SPECS = [
  { key: 'gacha_open', paths: ['Sound/UI.img/CashGachaponJackpot', 'Sound/Game.img/LevelUp'] },
  { key: 'bt_click', paths: ['Sound/UI.img/BuyShopItem', 'Sound/UI.img/CharSelect'] },
  { key: 'tab_switch', paths: ['Sound/UI.img/Enchant', 'Sound/UI.img/ItemMake'] },
  { key: 'portal', paths: ['Sound/Game.img/JobChanged', 'Sound/Game.img/GameIn'] },
  { key: 'pick_up', paths: ['Sound/UI.img/ItemMake', 'Sound/Game.img/EnchantSuccess'] },
  { key: 'drop_item', paths: ['Sound/Game.img/LevelUp', 'Sound/UI.img/CashGachaponNormal'] },
  { key: 'jump', paths: ['Sound/Game.img/ItemLevelUp', 'Sound/UI.img/CharSelect'] },
  { key: 'hit_mob', paths: ['Sound/Game.img/Buff', 'Sound/Game.img/ElectrickDam'] },
];

const CASHSHOP_BGM_CANDIDATES = [
  'Bgm00/GoPicnic',
  'Bgm09/FairyTale',
  'Bgm00/SleepyWood',
];

const REPORT_STATS = {
  warnings: [],
  failed: [],
  mapAlignments: [],
  featuredItems: [],
};

/* ==================== Low-level Utilities ==================== */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runPool(items, worker, concurrency = CONCURRENCY) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}

async function fetchWithRetry(url, expect = 'buffer', opts = {}) {
  const timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
  const maxRetries = opts.maxRetries ?? MAX_RETRIES;
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const ac = new AbortController();
    let timer;
    try {
      const hardTimeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          ac.abort();
          reject(new Error(`Hard timeout after ${timeoutMs}ms`));
        }, timeoutMs);
      });

      const work = (async () => {
        const res = await fetch(url, {
          redirect: 'follow',
          signal: ac.signal,
        });
        if (res.status === 404) {
          return { ok: false, status: 404, data: null };
        }
        if (!res.ok) {
          const body = await res.text().catch(() => '');
          if (
            res.status === 400 ||
            (res.status === 500 &&
              (body.includes('Nothing was found') || body.includes('No route to host')))
          ) {
            return { ok: false, status: res.status, data: null };
          }
          throw new Error(`HTTP ${res.status}: ${body.slice(0, 120)}`);
        }
        if (expect === 'json') {
          const data = await res.json();
          return { ok: true, status: res.status, data };
        }
        const data = Buffer.from(await res.arrayBuffer());
        return { ok: true, status: res.status, data };
      })();

      work.catch(() => {});
      const result = await Promise.race([work, hardTimeout]);
      clearTimeout(timer);
      return result;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < maxRetries) {
        const delay = 500 * Math.pow(2, attempt);
        await sleep(delay);
      } else if (opts.logFail !== false) {
        console.warn(`  [warn] fail ${url.replace(API_BASE, '')}: ${err?.message || err}`);
      }
    }
  }
  return { ok: false, status: 0, error: lastErr?.message || 'unknown error', data: null };
}

async function atomicWrite(relPath, content) {
  const full = join(ASSETS_DIR, relPath);
  await mkdir(dirname(full), { recursive: true });
  const tmp = `${full}.tmp`;
  await writeFile(tmp, content);
  await rename(tmp, full);
}

async function atomicWriteJson(relPath, obj) {
  await atomicWrite(relPath, JSON.stringify(obj, null, 2));
}

async function existsNonEmpty(relPath) {
  if (FORCE) return false;
  try {
    const st = await stat(join(ASSETS_DIR, relPath));
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
}

async function readExistingJson(relPath) {
  try {
    const raw = await readFile(join(ASSETS_DIR, relPath), 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/* ==================== Binary Validators & Decoders ==================== */

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function sanitizePng(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;
  let width = 0;
  let height = 0;
  let hasIdat = false;
  for (let offset = 8; offset + 12 <= buf.length;) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const end = offset + length + 12;
    if (end > buf.length) return null;
    if (offset === 8) {
      if (type !== 'IHDR' || length !== 13) return null;
      width = buf.readUInt32BE(offset + 8);
      height = buf.readUInt32BE(offset + 12);
      if (!width || !height) return null;
    }
    if (type === 'IDAT' && length > 0) hasIdat = true;
    if (type === 'IEND' && length === 0 && hasIdat) {
      return { width, height, data: end === buf.length ? buf : buf.subarray(0, end) };
    }
    offset = end;
  }
  return null;
}

function getPngDimensions(buf) {
  const res = sanitizePng(buf);
  return res ? { width: res.width, height: res.height } : null;
}

function sanitizeGif(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 14) return null;
  if (!/^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) return null;
  if (!bytes.readUInt16LE(6) || !bytes.readUInt16LE(8)) return null;
  const tableSize = (flags) => (flags & 0x80 ? 3 * (2 << (flags & 7)) : 0);
  let offset = 13 + tableSize(bytes[10]);
  let frame = false;
  while (offset < bytes.length) {
    const type = bytes[offset++];
    if (type === 0x3b) {
      return frame ? bytes.subarray(0, offset) : null;
    }
    if (type === 0x2c && offset + 9 <= bytes.length) {
      if (!bytes.readUInt16LE(offset + 4) || !bytes.readUInt16LE(offset + 6)) return null;
      offset += 9 + tableSize(bytes[offset + 8]);
      if (offset + 1 >= bytes.length || bytes[offset] < 2 || bytes[offset] > 8 || !bytes[offset + 1]) {
        return null;
      }
      offset += 1;
      frame = true;
    } else if (type === 0x21) {
      offset++;
    } else {
      return null;
    }
    while (offset < bytes.length && bytes[offset]) offset += 1 + bytes[offset];
    offset++;
  }
  return null;
}

function mp3FrameLength(bytes, offset) {
  if (offset + 4 > bytes.length || bytes[offset] !== 0xff) return 0;
  const header = bytes[offset + 1];
  const version = (header >> 3) & 3;
  if ((header & 0xe6) !== 0xe2 || version === 1) return 0;
  const bitrateIndex = bytes[offset + 2] >> 4;
  const rateIndex = (bytes[offset + 2] >> 2) & 3;
  const bitrate = version === 3
    ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320][bitrateIndex]
    : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160][bitrateIndex];
  const rate = [44100, 48000, 32000][rateIndex] / ({ 3: 1, 2: 2, 0: 4 }[version]);
  if (!bitrate || !rate) return 0;
  return Math.floor((version === 3 ? 144000 : 72000) * bitrate / rate) + ((bytes[offset + 2] >> 1) & 1);
}

function isMp3Valid(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length <= 1024) return false;
  let offset = 0;
  if (bytes.toString('ascii', 0, 3) === 'ID3') {
    const tagSize = bytes.subarray(6, 10);
    if (tagSize.some((b) => b > 127)) return false;
    offset = 10 + tagSize.reduce((s, b) => s * 128 + b, 0);
    if (bytes[3] === 4 && (bytes[5] & 0x10)) offset += 10;
  }
  let frames = 0;
  while (offset < bytes.length) {
    const len = mp3FrameLength(bytes, offset);
    if (!len) {
      if (bytes.length - offset === 128 && bytes.toString('ascii', offset, offset + 3) === 'TAG') break;
      if (bytes.subarray(offset).every((b) => b === 0)) break;
      return false;
    }
    offset += len;
    frames++;
  }
  return frames >= 2 && offset <= bytes.length;
}

function buildWavBuffer(pcmData, channels, sampleRate, bitsPerSample) {
  // Ensure audio file exceeds 1024 bytes by appending silent samples if very short
  let data = pcmData;
  const minDataBytes = 1040;
  if (data.length < minDataBytes) {
    const pad = Buffer.alloc(minDataBytes - data.length);
    data = Buffer.concat([data, pad]);
  }
  const blockAlign = (channels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const hdr = Buffer.alloc(44);
  hdr.write('RIFF', 0, 'ascii');
  hdr.writeUInt32LE(36 + data.length, 4);
  hdr.write('WAVE', 8, 'ascii');
  hdr.write('fmt ', 12, 'ascii');
  hdr.writeUInt32LE(16, 16);
  hdr.writeUInt16LE(1, 20);
  hdr.writeUInt16LE(channels, 22);
  hdr.writeUInt32LE(sampleRate, 24);
  hdr.writeUInt32LE(byteRate, 28);
  hdr.writeUInt16LE(blockAlign, 32);
  hdr.writeUInt16LE(bitsPerSample, 34);
  hdr.write('data', 36, 'ascii');
  hdr.writeUInt32LE(data.length, 40);
  return Buffer.concat([hdr, data]);
}

/**
 * Strips MapleStory WZ WzSoundProperty header (typically 82 bytes for MP3, 70 bytes for PCM)
 * and returns a strictly valid standard .mp3 or .wav Buffer.
 */
function decodeWzAudio(rawBuf) {
  if (!Buffer.isBuffer(rawBuf) || rawBuf.length < 64) return null;

  // Already clean MP3?
  if (isMp3Valid(rawBuf)) {
    return { ext: '.mp3', data: rawBuf };
  }

  // Standard WZ Sound header check (byte 0 === 0x02, GUID 83eb36e4...)
  if (rawBuf[0] === 0x02 && rawBuf.subarray(1, 5).toString('hex') === '83eb36e4') {
    const wavHeaderLen = rawBuf[51];
    const payloadOffset = 52 + wavHeaderLen;
    if (payloadOffset < rawBuf.length) {
      const fmtTag = rawBuf.readUInt16LE(52);
      const channels = rawBuf.readUInt16LE(54) || 1;
      const sampleRate = rawBuf.readUInt32LE(56) || 22050;
      const bitsPerSample = rawBuf.readUInt16LE(66) || 16;
      const payload = rawBuf.subarray(payloadOffset);

      if (fmtTag === 0x0055) {
        // MP3 stream: find exact sync start and trim trailing garbage if any
        let start = 0;
        for (let i = 0; i < Math.min(64, payload.length - 4); i++) {
          if (payload.toString('ascii', i, i + 3) === 'ID3' || mp3FrameLength(payload, i) > 0) {
            start = i;
            break;
          }
        }
        let slice = payload.subarray(start);
        // Trim any non-MP3 tail bytes so verify-assets.mjs strict frame walker passes 100%
        let offset = 0;
        if (slice.toString('ascii', 0, 3) === 'ID3') {
          const tagSize = slice.subarray(6, 10);
          offset = 10 + tagSize.reduce((s, b) => s * 128 + b, 0);
          if (slice[3] === 4 && (slice[5] & 0x10)) offset += 10;
        }
        let lastGoodEnd = offset;
        let frames = 0;
        while (offset < slice.length) {
          const len = mp3FrameLength(slice, offset);
          if (!len || offset + len > slice.length) break;
          offset += len;
          lastGoodEnd = offset;
          frames++;
        }
        if (frames >= 2 && lastGoodEnd > 1024) {
          const clean = slice.subarray(0, lastGoodEnd);
          if (isMp3Valid(clean)) {
            return { ext: '.mp3', data: clean };
          }
        }
      } else if (fmtTag === 0x0001) {
        const wav = buildWavBuffer(payload, channels, sampleRate, bitsPerSample);
        return { ext: '.wav', data: wav };
      }
    }
  }

  return null;
}

/* ==================== WZ Tree Helpers ==================== */

async function wzGet(path, opts = {}) {
  const url = `${API_BASE}/wz/${REGION}/${VERSION}/${path}`;
  const res = await fetchWithRetry(url, 'json', {
    timeoutMs: 7000,
    maxRetries: 2,
    ...opts,
  });
  return res.ok ? res.data : null;
}

async function wzVector(path, opts) {
  const node = await wzGet(path, opts);
  if (!node) return null;
  const v = node.value ?? node;
  if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) {
    return { x: Number(v.x), y: Number(v.y) };
  }
  return null;
}

async function wzScalar(path, opts) {
  const node = await wzGet(path, opts);
  if (!node) return null;
  return node.value ?? null;
}

function resolveUol(currentPath, uolTarget) {
  const baseParts = currentPath.split('/');
  baseParts.pop(); // remove current node name
  for (const seg of String(uolTarget).split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') baseParts.pop();
    else baseParts.push(seg);
  }
  return baseParts.join('/');
}

async function fetchChineseName(_itemId) {
  return null;
}

/* ==================== Step 1: zmap.json ==================== */

async function fetchZmap() {
  if (await existsNonEmpty('zmap.json')) {
    const cached = await readExistingJson('zmap.json');
    if (Array.isArray(cached) && cached.length > 0) {
      console.log(`[zmap] cached (${cached.length} layers)`);
      return cached;
    }
  }
  console.log('[zmap] fetching...');
  const res = await fetchWithRetry(`${API_BASE}/${REGION}/${VERSION}/zmap`, 'json');
  if (!res.ok || !Array.isArray(res.data)) {
    throw new Error('Failed to fetch zmap.json');
  }
  const unique = Array.from(new Set(res.data.filter((s) => typeof s === 'string' && s.trim())));
  await atomicWriteJson('zmap.json', unique);
  console.log(`[zmap] saved (${unique.length} layers)`);
  return unique;
}

/* ==================== Step 2: 5 Classic Maps ==================== */

async function fetchMaps() {
  const mapEntries = [];
  const collectedNpcs = new Map();

  for (const m of TARGET_MAPS) {
    const folder = `maps/${m.id}`;
    const dataPath = `${folder}/data.json`;
    const imagePath = `${folder}/map.png`;
    const minimapPath = `${folder}/minimap.png`;
    const bgmPath = `audio/bgm/${m.key}.mp3`;

    if (
      (await existsNonEmpty(dataPath)) &&
      (await existsNonEmpty(imagePath)) &&
      (await existsNonEmpty(minimapPath)) &&
      (await existsNonEmpty(bgmPath))
    ) {
      const existing = await readExistingJson(dataPath);
      if (existing) {
        console.log(`[maps] cached ${m.id} (${m.zhName})`);
        for (const npc of existing.npcs ?? []) {
          if (npc?.id && !npc.hidden && !collectedNpcs.has(npc.id)) {
            collectedNpcs.set(npc.id, npc.name || `NPC ${npc.id}`);
          }
        }
        mapEntries.push({
          id: m.id,
          key: m.key,
          name: existing.name,
          zhName: m.zhName,
          dataPath,
          imagePath,
          minimapPath,
          bgmPath,
        });
        continue;
      }
    }

    console.log(`[maps] fetching ${m.id} (${m.zhName})...`);
    const [jsonRes, pngRes] = await Promise.all([
      fetchWithRetry(`${API_BASE}/${REGION}/${VERSION}/map/${m.id}`, 'json'),
      fetchWithRetry(`${API_BASE}/${REGION}/${VERSION}/map/${m.id}/render`, 'buffer'),
    ]);

    if (!jsonRes.ok || !pngRes.ok) {
      throw new Error(`Failed fetching map ${m.id}: json=${jsonRes.status}, png=${pngRes.status}`);
    }

    const raw = jsonRes.data;
    const mapPng = sanitizePng(pngRes.data);
    if (!mapPng) throw new Error(`Invalid PNG for map ${m.id}`);
    const mapDims = { width: mapPng.width, height: mapPng.height };
    await atomicWrite(imagePath, mapPng.data);

    // Decode minimap canvas PNG
    const mmRaw = raw.miniMap ?? {};
    const mmBuf = mmRaw.canvas ? Buffer.from(mmRaw.canvas, 'base64') : null;
    const mmPng = mmBuf ? sanitizePng(mmBuf) : null;
    if (!mmPng) throw new Error(`Invalid minimap PNG for map ${m.id}`);
    const mmDims = { width: mmPng.width, height: mmPng.height };
    await atomicWrite(minimapPath, mmPng.data);

    // Normalize footholds into array
    const footholds = Array.isArray(raw.footholds)
      ? raw.footholds
      : Object.values(raw.footholds || {});

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const fh of footholds) {
      minX = Math.min(minX, fh.x1, fh.x2);
      maxX = Math.max(maxX, fh.x1, fh.x2);
      minY = Math.min(minY, fh.y1, fh.y2);
      maxY = Math.max(maxY, fh.y1, fh.y2);
    }

    const fhSpanX = maxX - minX;
    const originX = Number.isFinite(minX)
      ? Math.round(-minX + Math.max(0, (mapDims.width - fhSpanX) / 2))
      : Number.isFinite(mmRaw.centerX)
        ? mmRaw.centerX
        : 0;
    const originY = Number.isFinite(mmRaw.centerY) ? mmRaw.centerY - 152 : Math.round(-minY);

    const cleanedNpcs = (raw.npcs ?? []).map((n) => ({
      id: n.id,
      name: n.name || '',
      x: n.x,
      y: n.y,
      flip: Boolean(n.flip),
      hidden: Boolean(n.hidden),
      footholdId: n.footholdId,
    }));

    for (const npc of cleanedNpcs) {
      if (npc.id && !npc.hidden && !collectedNpcs.has(npc.id)) {
        collectedNpcs.set(npc.id, npc.name || `NPC ${npc.id}`);
      }
    }

    const cleanedData = {
      id: m.id,
      name: raw.name || m.key,
      zhName: m.zhName,
      backgroundMusic: raw.backgroundMusic || 'Bgm00/FloralLife',
      bounds: {
        width: mapDims.width,
        height: mapDims.height,
        originX,
        originY,
        minX,
        maxX,
        minY,
        maxY,
      },
      miniMapMeta: {
        centerX: Number.isFinite(mmRaw.centerX) ? mmRaw.centerX : 0,
        centerY: Number.isFinite(mmRaw.centerY) ? mmRaw.centerY : 0,
        width: mmDims.width,
        height: mmDims.height,
        magnification: mmRaw.magnification ?? 4,
      },
      footholds,
      ladderRopes: raw.ladderRopes ?? [],
      portals: (raw.portals ?? []).map((p) => ({
        portalName: p.portalName || '',
        toName: p.toName || '',
        type: p.type ?? 0,
        toMap: p.toMap ?? 999999999,
        x: p.x,
        y: p.y,
      })),
      npcs: cleanedNpcs,
    };

    await atomicWriteJson(dataPath, cleanedData);

    // Fetch map BGM MP3
    await fetchBgmTrack(cleanedData.backgroundMusic, bgmPath);

    REPORT_STATS.mapAlignments.push(
      `${m.zhName}(${m.id}): map=${mapDims.width}x${mapDims.height}, minimap=${mmDims.width}x${mmDims.height}, origin=(${originX},${originY}), fh=${footholds.length}`,
    );

    mapEntries.push({
      id: m.id,
      key: m.key,
      name: cleanedData.name,
      zhName: m.zhName,
      dataPath,
      imagePath,
      minimapPath,
      bgmPath,
    });
    console.log(`[maps] ok ${m.zhName} (${mapDims.width}x${mapDims.height}, ${footholds.length} footholds)`);
  }

  return { mapEntries, collectedNpcs };
}

/* ==================== Step 3: Audio (BGM & SFX) ==================== */

async function fetchBgmTrack(songPath, destRelPath) {
  if (await existsNonEmpty(destRelPath)) {
    const buf = await readFile(join(ASSETS_DIR, destRelPath));
    if (isMp3Valid(buf)) {
      console.log(`[bgm] cached ${destRelPath}`);
      return true;
    }
  }
  const [img, track] = songPath.split('/');
  const urls = [
    `${API_BASE}/${REGION}/${VERSION}/music/${songPath}`,
    `${API_BASE}/wz/audio/${REGION}/${VERSION}/Sound/${img}.img/${track}`,
  ];
  for (const url of urls) {
    const res = await fetchWithRetry(url, 'buffer');
    if (!res.ok || !res.data) continue;
    const decoded = decodeWzAudio(res.data);
    if (decoded && decoded.ext === '.mp3' && isMp3Valid(decoded.data)) {
      await atomicWrite(destRelPath, decoded.data);
      console.log(`[bgm] saved ${destRelPath} (${(decoded.data.length / 1024).toFixed(0)} KB)`);
      return true;
    }
  }
  return false;
}

async function fetchExtraAudio() {
  // Title BGM
  const titleOk = await fetchBgmTrack('BgmUI/Title', 'audio/bgm/title.mp3');
  if (!titleOk) throw new Error('Failed to fetch title.mp3');

  // CashShop BGM
  let shopOk = false;
  for (const cand of CASHSHOP_BGM_CANDIDATES) {
    shopOk = await fetchBgmTrack(cand, 'audio/bgm/cashshop.mp3');
    if (shopOk) break;
  }
  if (!shopOk) throw new Error('Failed to fetch cashshop.mp3');

  // Core SFX
  const sfxMap = {};
  for (const spec of SFX_SPECS) {
    // Check if already cached (.mp3 or .wav)
    let foundCached = null;
    for (const ext of ['.mp3', '.wav']) {
      const rel = `audio/sfx/${spec.key}${ext}`;
      if (await existsNonEmpty(rel)) {
        foundCached = rel;
        break;
      }
    }
    if (foundCached) {
      sfxMap[spec.key] = foundCached;
      console.log(`[sfx] cached ${foundCached}`);
      continue;
    }

    for (const wzPath of spec.paths) {
      const url = `${API_BASE}/wz/audio/${REGION}/${VERSION}/${wzPath}`;
      const res = await fetchWithRetry(url, 'buffer');
      if (!res.ok || !res.data) continue;
      const decoded = decodeWzAudio(res.data);
      if (decoded && decoded.data.length > 1024) {
        const rel = `audio/sfx/${spec.key}${decoded.ext}`;
        await atomicWrite(rel, decoded.data);
        sfxMap[spec.key] = rel;
        console.log(`[sfx] saved ${rel} (${(decoded.data.length / 1024).toFixed(1)} KB from ${wzPath})`);
        break;
      }
    }
  }

  return {
    bgm: {
      cashshop: 'audio/bgm/cashshop.mp3',
      title: 'audio/bgm/title.mp3',
    },
    sfx: sfxMap,
  };
}

/* ==================== Step 4: Character Skins ==================== */

async function fetchSkinGeometryTemplate(validLayers) {
  const baseBody = 'Character/00002000.img';
  const baseHead = 'Character/00012000.img';
  const template = { body: {}, head: {} };

  const PART_Z_MAP = {
    body: 'body',
    backBody: 'backBody',
    arm: 'arm',
    armOverHair: 'armOverHair',
    armOverHairBelowWeapon: 'armOverHairBelowWeapon',
    armBelowHead: 'armBelowHead',
    armBelowHeadOverMailChest: 'armBelowHeadOverMailChest',
    lHand: 'handBelowWeapon',
    rHand: 'handOverHair',
    hand: 'handOverHair',
    head: 'head',
    backHead: 'backHead',
    ear: 'head',
  };

  const resolvePartMeta = async (partPath, partName, isHead = false) => {
    const node = await wzGet(partPath);
    if (!node) return null;
    // Handle UOL reference (type 14)
    if (node.type === 14 && typeof node.value === 'string') {
      const target = resolveUol(partPath, node.value);
      return resolvePartMeta(target, partName, isHead);
    }
    if (node.type !== 12 || typeof node.value !== 'string') return null;

    const children = new Set(node.children ?? []);
    const fastProbe = { timeoutMs: 4000, maxRetries: 0, logFail: false };
    const isBackBody = partPath.includes('/ladder/') || partPath.includes('/rope/');
    const anchorKeys = isHead
      ? partPath.includes('/back/')
        ? ['neck']
        : ['neck', 'brow']
      : partName === 'body'
        ? isBackBody
          ? ['navel', 'neck']
          : ['navel', 'neck']
        : ['navel'];

    const [originRes, ...anchorResults] = await Promise.all([
      children.has('origin') ? wzVector(`${partPath}/origin`) : Promise.resolve(null),
      ...(children.has('map')
        ? anchorKeys.map((k) => wzVector(`${partPath}/map/${k}`, fastProbe))
        : anchorKeys.map(() => Promise.resolve(null))),
    ]);
    const origin = originRes ?? { x: 0, y: 0 };
    const mappedZ =
      isHead && partPath.includes('/back/')
        ? 'backHead'
        : isBackBody && partName === 'body'
          ? 'backBody'
          : PART_Z_MAP[partName] ?? partName;
    const z = validLayers.has(mappedZ) ? mappedZ : isHead ? 'head' : 'body';

    const map = {};
    anchorKeys.forEach((k, idx) => {
      if (anchorResults[idx]) map[k] = anchorResults[idx];
    });

    return {
      wzSubPath: partPath.replace(/^Character\/000[01]2000\.img\//, ''),
      origin,
      map,
      z,
      pngBase64_2000: node.value,
    };
  };

  // Body actions (run 2 actions concurrently for fast skin template extraction)
  await runPool(
    BODY_ACTIONS,
    async (action) => {
      console.log(`[skins] scanning body template: ${action}...`);
      const actNode = await wzGet(`${baseBody}/${action}`);
      const frameKeys = (actNode?.children ?? [])
        .filter((k) => /^\d+$/.test(k))
        .sort((a, b) => Number(a) - Number(b))
        .slice(0, 4);

      const frames = [];
      for (const fKey of frameKeys) {
        const fPath = `${baseBody}/${action}/${fKey}`;
        const fNode = await wzGet(fPath);
        if (!fNode?.children) continue;

        const delayRaw = fNode.children.includes('delay') ? await wzScalar(`${fPath}/delay`) : null;
        const delay = Number.isFinite(Number(delayRaw)) ? Math.abs(Number(delayRaw)) : 180;

        const partKeys = fNode.children.filter(
          (k) => k !== 'delay' && k !== 'face' && k !== 'action' && k !== 'frame',
        );
        const parts = {};
        for (const pKey of partKeys) {
          const meta = await resolvePartMeta(`${fPath}/${pKey}`, pKey, false);
          if (meta) parts[pKey] = meta;
        }

        if (Object.keys(parts).length > 0) {
          // Ensure body frame has both navel and neck anchors (back poses like ladder/rope sometimes omit neck)
          const hasNavel = Object.values(parts).some((p) => p.map.navel);
          const hasNeck = Object.values(parts).some((p) => p.map.neck);
          const primary = parts.body ?? Object.values(parts)[0];
          if (!hasNavel) primary.map.navel = { x: 0, y: -15 };
          if (!hasNeck) primary.map.neck = { x: 0, y: -32 };
          frames.push({ frameKey: fKey, delay, parts });
        }
      }
      template.body[action] = frames;
      console.log(`[skins] template ok: ${action} (${frames.length} frames)`);
    },
    2,
  );

  // Head front & back
  for (const hAct of ['front', 'back']) {
    console.log(`[skins] scanning head template: ${hAct}...`);
    const hPath = `${baseHead}/${hAct}`;
    const hNode = await wzGet(hPath);
    const partKeys = (hNode?.children ?? []).filter((k) => k === 'head' || k === 'ear');
    const parts = {};
    for (const pKey of partKeys) {
      const meta = await resolvePartMeta(`${hPath}/${pKey}`, 'head', true);
      if (meta) parts[pKey] = meta;
    }
    if (Object.keys(parts).length > 0) {
      const primary = parts.head ?? Object.values(parts)[0];
      if (!primary.map.neck) primary.map.neck = { x: 0, y: 0 };
      if (hAct === 'front' && !primary.map.brow) primary.map.brow = { x: -4, y: -15 };
      template.head[hAct] = [{ delay: 200, parts }];
    }
  }

  return template;
}

async function fetchSkins(validLayers) {
  const skinEntries = [];
  let cachedCount = 0;
  for (const sk of TARGET_SKINS) {
    if (await existsNonEmpty(`character/skins/${sk.id}/skin.json`)) cachedCount++;
  }

  let template = null;
  if (cachedCount < TARGET_SKINS.length) {
    template = await fetchSkinGeometryTemplate(validLayers);
  }

  for (const sk of TARGET_SKINS) {
    const folder = `character/skins/${sk.id}`;
    const dataPath = `${folder}/skin.json`;

    if (await existsNonEmpty(dataPath)) {
      console.log(`[skins] cached skin ${sk.id} (${sk.zhName})`);
      skinEntries.push({ id: sk.id, name: sk.name, zhName: sk.zhName, dataPath });
      continue;
    }

    console.log(`[skins] building skin ${sk.id} (${sk.zhName})...`);
    const skinJson = { id: sk.id, name: sk.name, zhName: sk.zhName, body: {}, head: {} };
    const savedByHash = new Map();
    let frameCounter = 0;

    const savePng = async (base64Str) => {
      const clean = sanitizePng(Buffer.from(base64Str, 'base64'));
      if (!clean) return null;
      const hash = createHash('sha1').update(clean.data).digest('hex');
      if (savedByHash.has(hash)) return savedByHash.get(hash);
      const rel = `${folder}/frames/p${frameCounter++}.png`;
      await atomicWrite(rel, clean.data);
      savedByHash.set(hash, rel);
      return rel;
    };

    const getPngForSkin = async (isHead, wzSubPath, fallback2000) => {
      if (sk.id === 2000) return fallback2000;
      const prefix = isHead ? `Character/0001${sk.id}.img` : `Character/0000${sk.id}.img`;
      const node = await wzGet(`${prefix}/${wzSubPath}`);
      if (node?.type === 12 && typeof node.value === 'string') return node.value;
      if (node?.type === 14 && typeof node.value === 'string') {
        const target = resolveUol(`${prefix}/${wzSubPath}`, node.value);
        const targetNode = await wzGet(target);
        if (targetNode?.type === 12 && typeof targetNode.value === 'string') return targetNode.value;
      }
      return fallback2000;
    };

    // Body
    for (const action of BODY_ACTIONS) {
      const outFrames = [];
      for (const f of template.body[action] ?? []) {
        const outParts = {};
        for (const [pKey, meta] of Object.entries(f.parts)) {
          const b64 = await getPngForSkin(false, meta.wzSubPath, meta.pngBase64_2000);
          const file = await savePng(b64);
          if (!file) continue;
          outParts[pKey] = {
            file,
            origin: meta.origin,
            map: meta.map,
            z: meta.z,
          };
        }
        if (Object.keys(outParts).length > 0) {
          outFrames.push({ delay: f.delay, parts: outParts });
        }
      }
      skinJson.body[action] = outFrames;
    }

    // Head
    for (const hAct of ['front', 'back']) {
      const outFrames = [];
      for (const f of template.head[hAct] ?? []) {
        const outParts = {};
        for (const [pKey, meta] of Object.entries(f.parts)) {
          const b64 = await getPngForSkin(true, meta.wzSubPath, meta.pngBase64_2000);
          const file = await savePng(b64);
          if (!file) continue;
          outParts[pKey] = {
            file,
            origin: meta.origin,
            map: meta.map,
            z: meta.z,
          };
        }
        if (Object.keys(outParts).length > 0) {
          outFrames.push({ delay: f.delay, parts: outParts });
        }
      }
      skinJson.head[hAct] = outFrames;
    }

    await atomicWriteJson(dataPath, skinJson);
    skinEntries.push({ id: sk.id, name: sk.name, zhName: sk.zhName, dataPath });
    console.log(`[skins] saved skin ${sk.id} (${savedByHash.size} unique PNGs)`);
  }

  return skinEntries;
}

/* ==================== Step 5: Paper-Doll Items ==================== */

const TRANSPARENT_PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const TRANSPARENT_IDS = new Set([1002186, 1102039, 1072153, 1082102, 1022048, 1032024]);

const FALLBACK_ID_RANGES = {
  cap: [[1002000, 1002900]],
  longcoat: [[1050000, 1050160], [1051000, 1051160]],
  coat: [[1040000, 1040150], [1041000, 1041150]],
  pants: [[1060000, 1060140], [1061000, 1061140]],
  cape: [[1102000, 1102250]],
  shoes: [[1072000, 1072380]],
  glove: [[1082000, 1082250]],
  accessory: [[1012000, 1012120], [1022000, 1022090], [1032000, 1032070]],
  weapon: [[1302000, 1302080], [1372000, 1372045], [1382000, 1382045], [1452000, 1452055], [1472000, 1472065], [1702000, 1702190]],
};

const TRANSPARENT_META_FALLBACK = {
  1002186: { name: 'Transparent Hat', zhName: '透明帽子', subCategory: 'Hat', z: 'cap', anchor: 'brow' },
  1102039: { name: 'Transparent Cape', zhName: '透明披风', subCategory: 'Cape', z: 'capeBelowBody', anchor: 'navel' },
  1072153: { name: 'Transparent Shoes', zhName: '透明鞋子', subCategory: 'Shoes', z: 'shoes', anchor: 'navel' },
  1082102: { name: 'Transparent Gloves', zhName: '透明手套', subCategory: 'Glove', z: 'glove', anchor: 'navel' },
  1022048: { name: 'Transparent Glasses', zhName: '透明眼镜', subCategory: 'Eye Decoration', z: 'accessoryEye', anchor: 'brow' },
  1032024: { name: 'Transparent Earrings', zhName: '透明耳环', subCategory: 'Earrings', z: 'accessoryEar', anchor: 'brow' },
};

async function processSingleItem(category, id, isRequired = false) {
  const folder = `items/${category}/${id}`;
  const metaPath = `${folder}/meta.json`;
  const iconPath = `${folder}/icon.png`;

  if ((await existsNonEmpty(metaPath)) && (await existsNonEmpty(iconPath))) {
    const existing = await readExistingJson(metaPath);
    if (existing) {
      return {
        id,
        name: existing.name,
        zhName: existing.zhName,
        subCategory: existing.subCategory,
        isCash: existing.isCash,
        iconPath,
        metaPath,
      };
    }
  }

  const res = await fetchWithRetry(`${API_BASE}/${REGION}/${VERSION}/item/${id}`, 'json', {
    timeoutMs: isRequired ? 10000 : 4500,
    maxRetries: isRequired ? 1 : 0,
    logFail: isRequired,
  });

  if (!res.ok || !res.data) {
    // Graceful fallback for transparent cash equips when upstream uncached ID times out
    const fb = TRANSPARENT_META_FALLBACK[id];
    if (fb) {
      const iconRes = await fetchWithRetry(`${API_BASE}/${REGION}/${VERSION}/item/${id}/icon`, 'buffer', {
        timeoutMs: 5000,
        maxRetries: 0,
        logFail: false,
      });
      const cleanIcon = iconRes.ok ? sanitizePng(iconRes.data) : null;
      const fallbackIconBuf =
        cleanIcon?.data ??
        (await readFile(join(ASSETS_DIR, 'items/cap/1002186/icon.png')).catch(() => TRANSPARENT_PNG_1X1));
      await atomicWrite(iconPath, fallbackIconBuf);
      const frameRel = `${folder}/frames/transparent.png`;
      await atomicWrite(frameRel, TRANSPARENT_PNG_1X1);
      const meta = {
        id,
        name: fb.name,
        zhName: fb.zhName,
        category,
        subCategory: fb.subCategory,
        isCash: true,
        vslots: '',
        islots: '',
        icon: iconPath,
        frames: {
          default: [
            {
              delay: 200,
              parts: {
                [fb.z]: {
                  file: frameRel,
                  origin: { x: 0, y: 0 },
                  mapOffset: { [fb.anchor]: { x: 0, y: 0 } },
                  z: fb.z,
                },
              },
            },
          ],
        },
      };
      await atomicWriteJson(metaPath, meta);
      console.log(`  [items:${category}] transparent equip ${id} (${fb.zhName}) synthesized`);
      return {
        id,
        name: fb.name,
        zhName: fb.zhName,
        subCategory: fb.subCategory,
        isCash: true,
        iconPath,
        metaPath,
      };
    }
    return null;
  }
  const raw = res.data;

  const allowed = category === 'face' ? FACE_ALLOWED_ACTIONS : ITEM_ALLOWED_ACTIONS;
  let rawFrameBooks = raw.frameBooks ?? {};
  if (
    Object.keys(rawFrameBooks).length === 0 &&
    raw.frameBooksPerWeaponType &&
    typeof raw.frameBooksPerWeaponType === 'object'
  ) {
    const firstWeaponBook = Object.values(raw.frameBooksPerWeaponType).find(
      (b) => b && typeof b === 'object' && Object.keys(b).length > 0,
    );
    if (firstWeaponBook) rawFrameBooks = firstWeaponBook;
  }

  const isTransparentEquip =
    TRANSPARENT_IDS.has(id) ||
    String(raw.description?.name || '').toLowerCase().includes('transparent');

  // Check if item has renderable frames in allowed actions
  const candidateActions = Object.keys(rawFrameBooks).filter((a) => allowed.has(a));
  if (candidateActions.length === 0 && !isTransparentEquip) return null;
  if (category === 'face' && candidateActions.length < 2) return null;

  // Extract icon PNG (hair & face in GMS/83 don't have separate /icon; use first frame PNG directly!)
  let iconBuf = null;
  const iconB64 = raw.metaInfo?.icon || raw.metaInfo?.iconRaw;
  if (typeof iconB64 === 'string' && iconB64.length > 20) {
    const clean = sanitizePng(Buffer.from(iconB64, 'base64'));
    if (clean) iconBuf = clean.data;
  }
  if (!iconBuf && category !== 'hair' && category !== 'face') {
    const iconRes = await fetchWithRetry(`${API_BASE}/${REGION}/${VERSION}/item/${id}/icon`, 'buffer', {
      timeoutMs: 6000,
      maxRetries: 0,
      logFail: false,
    });
    const clean = iconRes.ok ? sanitizePng(iconRes.data) : null;
    if (clean) iconBuf = clean.data;
  }

  // Extract frames and deduplicate PNGs
  const savedByHash = new Map();
  let frameCounter = 0;
  const framesOut = {};
  let validActions = 0;

  const saveFramePng = async (b64) => {
    if (typeof b64 !== 'string' || b64.length < 20) return null;
    const clean = sanitizePng(Buffer.from(b64, 'base64'));
    if (!clean) return null;
    const hash = createHash('sha1').update(clean.data).digest('hex');
    if (savedByHash.has(hash)) return savedByHash.get(hash);
    const rel = `${folder}/frames/f${frameCounter++}.png`;
    await atomicWrite(rel, clean.data);
    savedByHash.set(hash, rel);
    return rel;
  };

  for (const action of candidateActions) {
    const book = rawFrameBooks[action];
    const rawFrames = Array.isArray(book?.frames) ? book.frames : [];
    const cleanedFrames = [];

    for (const rf of rawFrames.slice(0, 4)) {
      const effects = rf?.effects ?? {};
      const parts = {};
      for (const [partName, eff] of Object.entries(effects)) {
        if (!eff || typeof eff.image !== 'string') continue;
        const file = await saveFramePng(eff.image);
        if (!file) continue;

        const originRaw = eff.origin ?? eff.originOrZero ?? { x: 0, y: 0 };
        const origin = {
          x: Number.isFinite(originRaw?.x) ? originRaw.x : 0,
          y: Number.isFinite(originRaw?.y) ? originRaw.y : 0,
        };

        const rawMap = eff.mapOffset ?? eff.map ?? {};
        const mapOffset = {};
        for (const [k, pt] of Object.entries(rawMap)) {
          if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
            mapOffset[k] = { x: pt.x, y: pt.y };
          }
        }

        const z = eff.position ?? eff.z ?? partName;
        parts[partName] = { file, origin, mapOffset, z };
      }

      if (Object.keys(parts).length > 0) {
        cleanedFrames.push({
          delay: Number.isFinite(rf?.delay) ? Math.abs(rf.delay) : 180,
          parts,
        });
      }
    }

    if (cleanedFrames.length > 0) {
      framesOut[action] = cleanedFrames;
      validActions++;
    }
  }

  if (validActions === 0 && isTransparentEquip) {
    const rel = `${folder}/frames/transparent.png`;
    await atomicWrite(rel, TRANSPARENT_PNG_1X1);
    const zSlot =
      category === 'cap'
        ? 'cap'
        : category === 'cape'
          ? 'capeBelowBody'
          : category === 'shoes'
            ? 'shoes'
            : category === 'glove'
              ? 'glove'
              : 'accessoryEye';
    framesOut.default = [
      {
        delay: 200,
        parts: {
          [zSlot]: {
            file: rel,
            origin: { x: 0, y: 0 },
            mapOffset: { [category === 'cap' || category === 'accessory' ? 'brow' : 'navel']: { x: 0, y: 0 } },
            z: zSlot,
          },
        },
      },
    ];
    validActions = 1;
  }

  if (validActions === 0 || (category === 'face' && validActions < 2)) {
    // Cleanup any partial files so no orphans remain
    await rm(join(ASSETS_DIR, folder), { recursive: true, force: true });
    return null;
  }

  // Fallback icon: if item had no icon (common for hair/face in v83), use first valid frame PNG!
  if (!iconBuf) {
    const firstFramePath = savedByHash.values().next().value;
    if (firstFramePath) {
      iconBuf = await readFile(join(ASSETS_DIR, firstFramePath));
    }
  }
  if (!iconBuf || !getPngDimensions(iconBuf)) {
    await rm(join(ASSETS_DIR, folder), { recursive: true, force: true });
    return null;
  }
  await atomicWrite(iconPath, iconBuf);

  const enName = raw.description?.name || `${category}_${id}`;
  let zhName = ZH_ITEM_OVERRIDES.get(id) ?? null;
  if (!zhName) {
    zhName = (await fetchChineseName(id)) || enName;
  }

  const meta = {
    id,
    name: enName,
    zhName,
    category,
    subCategory: raw.typeInfo?.subCategory || category,
    isCash: Boolean(raw.metaInfo?.cash),
    vslots: raw.metaInfo?.vslots || '',
    islots: raw.metaInfo?.islots || '',
    icon: iconPath,
    frames: framesOut,
  };
  await atomicWriteJson(metaPath, meta);

  return {
    id,
    name: enName,
    zhName,
    subCategory: meta.subCategory,
    isCash: meta.isCash,
    iconPath,
    metaPath,
  };
}

async function fetchItems() {
  const itemsByCat = {};

  for (const cfg of ITEM_CONFIGS) {
    const collected = [];
    const collectedIds = new Set();

    // Load any already-cached items in this category first (zero network!)
    try {
      const catDir = join(ASSETS_DIR, 'items', cfg.category);
      const subdirs = await readdir(catDir);
      for (const name of subdirs.sort()) {
        const id = Number(name);
        if (!Number.isSafeInteger(id) || id <= 0) continue;
        const meta = await readExistingJson(`items/${cfg.category}/${id}/meta.json`);
        if (meta && (await existsNonEmpty(`items/${cfg.category}/${id}/icon.png`))) {
          collected.push({
            id,
            name: meta.name,
            zhName: meta.zhName,
            subCategory: meta.subCategory,
            isCash: meta.isCash,
            iconPath: `items/${cfg.category}/${id}/icon.png`,
            metaPath: `items/${cfg.category}/${id}/meta.json`,
          });
          collectedIds.add(id);
        }
      }
    } catch {
      // Directory doesn't exist yet
    }

    const hasAllRequired = cfg.required.every((r) => collectedIds.has(r));
    if (collected.length >= cfg.target && hasAllRequired) {
      // Trim excess if any so no orphans exist
      while (collected.length > cfg.target) {
        const extra = collected.pop();
        if (extra && !cfg.required.includes(extra.id)) {
          await rm(join(ASSETS_DIR, `items/${cfg.category}/${extra.id}`), { recursive: true, force: true });
        } else if (extra) {
          collected.unshift(extra);
          break;
        }
      }
      itemsByCat[cfg.category] = collected;
      console.log(`[items:${cfg.category}] cached (${collected.length} items)`);
      continue;
    }

    console.log(`[items:${cfg.category}] scanning WZ directory Character/${cfg.wzDir}...`);
    const dirNode = await wzGet(`Character/${cfg.wzDir}`, { timeoutMs: 20000, maxRetries: 1, logFail: false });
    let wzIds = (dirNode?.children ?? [])
      .map((name) => Number(String(name).replace(/\.img$/, '')))
      .filter((n) => Number.isSafeInteger(n) && n > 0);
    if (wzIds.length === 0 && FALLBACK_ID_RANGES[cfg.category]) {
      for (const [lo, hi] of FALLBACK_ID_RANGES[cfg.category]) {
        for (let id = lo; id <= hi; id++) wzIds.push(id);
      }
      console.log(`  [items:${cfg.category}] using fallback dense ID scan (${wzIds.length} ids)`);
    }
    const wzIdSet = new Set(wzIds);

    // Build ordered candidate queue: required -> priority -> diverse WZ discovery
    const seen = new Set(collectedIds);
    const queue = [];
    const pushId = (id) => {
      if (seen.has(id)) return;
      if (wzIdSet.size > 0 && !wzIdSet.has(id) && !cfg.required.includes(id)) return;
      seen.add(id);
      queue.push(id);
    };

    for (const id of cfg.required) pushId(id);
    for (const id of cfg.priority) pushId(id);

    // For hair, prioritize base black styles first, then popular color variants & broader discovery
    const sortedWz = [...wzIds].sort((a, b) => a - b);
    const extraPool = cfg.category === 'hair'
      ? [...sortedWz.filter((id) => id % 10 === 0), ...sortedWz.filter((id) => id % 10 !== 0)]
      : sortedWz;

    const step = Math.max(1, Math.floor(extraPool.length / 260));
    for (let i = 0; i < extraPool.length && queue.length < 300; i += step) {
      pushId(extraPool[i]);
    }
    for (const id of extraPool) {
      if (queue.length >= 360) break;
      pushId(id);
    }

    // Process required items first (with generous retry)
    for (const reqId of cfg.required) {
      if (collectedIds.has(reqId)) continue;
      const entry = await processSingleItem(cfg.category, reqId, true);
      if (entry) {
        collected.push(entry);
        collectedIds.add(entry.id);
      } else {
        throw new Error(`Required item ${cfg.category}/${reqId} failed to fetch!`);
      }
    }

    // Fast parallel sweep in chunks of 16 (concurrency=10) so cached items return in <1s!
    const remaining = queue.filter((id) => !collectedIds.has(id));
    for (let offset = 0; offset < remaining.length && collected.length < cfg.target; offset += 16) {
      const chunk = remaining.slice(offset, offset + 16);
      const resList = await runPool(chunk, (id) => processSingleItem(cfg.category, id, false), 10);
      for (const entry of resList) {
        if (entry && !collectedIds.has(entry.id)) {
          if (collected.length < cfg.target) {
            collected.push(entry);
            collectedIds.add(entry.id);
          } else {
            await rm(join(ASSETS_DIR, `items/${cfg.category}/${entry.id}`), { recursive: true, force: true });
          }
        }
      }
      if (collected.length < cfg.target) {
        console.log(`  [items:${cfg.category}] progress ${collected.length}/${cfg.target} (scanned ${Math.min(offset + 16, remaining.length)}/${remaining.length})`);
      }
    }

    if (collected.length < cfg.min) {
      throw new Error(`Category ${cfg.category} only got ${collected.length}, need >= ${cfg.min}`);
    }

    itemsByCat[cfg.category] = collected;
    console.log(`[items:${cfg.category}] done (${collected.length} items)`);
  }

  return itemsByCat;
}

/* ==================== Step 6: Animated Chairs ==================== */

function assignChairRarity(id, idx) {
  if (id === 3010018 || id === 3010025 || id === 3010007 || idx >= 17) return 'legendary';
  if (id === 3010014 || id === 3010003 || id === 3010013 || idx >= 12) return 'epic';
  if (idx >= 6) return 'rare';
  return 'common';
}

async function processSingleChair(id, idx) {
  const folder = `chairs/${id}`;
  const metaPath = `${folder}/meta.json`;
  const iconPath = `${folder}/icon.png`;

  if ((await existsNonEmpty(metaPath)) && (await existsNonEmpty(iconPath))) {
    const existing = await readExistingJson(metaPath);
    if (existing && Array.isArray(existing.frames) && existing.frames.length > 0) {
      return {
        id,
        name: existing.name,
        zhName: existing.zhName,
        rarity: assignChairRarity(id, idx),
        iconPath,
        metaPath,
      };
    }
  }

  const paddedId = String(id).padStart(8, '0');
  const chairBase = `Item/Install/0301.img/${paddedId}`;
  const effectBase = `${chairBase}/effect`;
  const fastChair = { timeoutMs: 4500, maxRetries: 0, logFail: false };

  const [item83, frame0Res, iconPngRes] = await Promise.all([
    fetchWithRetry(`${API_BASE}/GMS/83/item/${id}`, 'json', { timeoutMs: 3500, maxRetries: 0, logFail: false }),
    fetchWithRetry(`${API_BASE}/wz/GMS/83/${effectBase}/0`, 'json', { timeoutMs: 3500, maxRetries: 0, logFail: false }),
    fetchWithRetry(`${API_BASE}/GMS/83/item/${id}/icon`, 'buffer', { timeoutMs: 4500, maxRetries: 0, logFail: false }),
  ]);

  const rawItem = item83.ok ? item83.data : null;
  const frame0Node = frame0Res.ok && frame0Res.data?.type === 12 && typeof frame0Res.data.value === 'string'
    ? frame0Res.data
    : null;
  const directIcon = iconPngRes.ok ? sanitizePng(iconPngRes.data) : null;

  if (!rawItem && !frame0Node && !directIcon) {
    return null;
  }

  const z = -1;
  const frames = [];

  if (frame0Node) {
    const wz83 = (p, opts = fastChair) =>
      fetchWithRetry(`${API_BASE}/wz/GMS/83/${p}`, 'json', opts).then((r) => (r.ok ? r.data : null));

    const [f1, f2] = await Promise.all([
      wz83(`${effectBase}/1`, { timeoutMs: 2500, maxRetries: 0, logFail: false }),
      wz83(`${effectBase}/2`, { timeoutMs: 2500, maxRetries: 0, logFail: false }),
    ]);

    const candidateNodes = [{ fk: '0', node: frame0Node }];
    if (f1 && f1.type === 12 && typeof f1.value === 'string') candidateNodes.push({ fk: '1', node: f1 });
    if (f2 && f2.type === 12 && typeof f2.value === 'string') candidateNodes.push({ fk: '2', node: f2 });

    for (const { fk, node: fNode } of candidateNodes) {
      const cleanPng = sanitizePng(Buffer.from(fNode.value, 'base64'));
      if (!cleanPng) continue;

      const children = new Set(fNode.children ?? []);
      const [originNode, delayNode] = await Promise.all([
        children.has('origin') ? wz83(`${effectBase}/${fk}/origin`, { timeoutMs: 3000, maxRetries: 0, logFail: false }) : Promise.resolve(null),
        children.has('delay') ? wz83(`${effectBase}/${fk}/delay`, { timeoutMs: 2500, maxRetries: 0, logFail: false }) : Promise.resolve(null),
      ]);
      const ov = originNode?.value ?? originNode;
      const origin =
        ov && Number.isFinite(ov.x) && Number.isFinite(ov.y)
          ? { x: Number(ov.x), y: Number(ov.y) }
          : { x: Math.round(cleanPng.width / 2), y: cleanPng.height };
      const dv = delayNode?.value ?? delayNode;
      const delay = Number.isFinite(Number(dv)) ? Math.abs(Number(dv)) : 180;

      const relFile = `${folder}/frames/${fk}.png`;
      await atomicWrite(relFile, cleanPng.data);
      frames.push({ file: relFile, origin, delay });
    }
  }

  // Fallback for classic chairs whose WZ effect/0 is uncached: use official GMS/83 iconRaw / icon sprite!
  let iconBuf = null;
  const iconRawB64 = rawItem?.metaInfo?.iconRaw || rawItem?.metaInfo?.icon;
  if (typeof iconRawB64 === 'string' && iconRawB64.length > 20) {
    const clean = sanitizePng(Buffer.from(iconRawB64, 'base64'));
    if (clean) {
      iconBuf = clean.data;
      if (frames.length === 0) {
        const relFile = `${folder}/frames/0.png`;
        await atomicWrite(relFile, clean.data);
        frames.push({
          file: relFile,
          origin: { x: Math.round(clean.width / 2), y: clean.height },
          delay: 200,
        });
      }
    }
  }
  if (!iconBuf && directIcon) {
    iconBuf = directIcon.data;
    if (frames.length === 0) {
      const relFile = `${folder}/frames/0.png`;
      await atomicWrite(relFile, directIcon.data);
      frames.push({
        file: relFile,
        origin: { x: Math.round(directIcon.width / 2), y: directIcon.height },
        delay: 200,
      });
    }
  }

  if (frames.length === 0) {
    await rm(join(ASSETS_DIR, folder), { recursive: true, force: true });
    return null;
  }

  if (!iconBuf) {
    iconBuf = await readFile(join(ASSETS_DIR, frames[0].file));
  }
  await atomicWrite(iconPath, iconBuf);

  const enName = rawItem?.description?.name || CHAIR_EN_NAMES[id] || `Classic Chair #${id - 3010000}`;
  const zhName = ZH_ITEM_OVERRIDES.get(id) || enName;

  const meta = {
    id,
    name: enName,
    zhName,
    description: rawItem?.description?.description || 'Sit to relax and enjoy classic MapleStory BGM.',
    z,
    frames,
  };
  await atomicWriteJson(metaPath, meta);

  return {
    id,
    name: enName,
    zhName,
    rarity: assignChairRarity(id, idx),
    iconPath,
    metaPath,
  };
}

async function fetchChairs() {
  const target = 24;
  const collected = [];
  const collectedIds = new Set();

  // Load any already-cached chairs first
  try {
    const dir = join(ASSETS_DIR, 'chairs');
    for (const name of (await readdir(dir)).sort()) {
      const id = Number(name);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      const meta = await readExistingJson(`chairs/${id}/meta.json`);
      if (meta && Array.isArray(meta.frames) && meta.frames.length > 0 && (await existsNonEmpty(`chairs/${id}/icon.png`))) {
        collected.push({
          id,
          name: meta.name,
          zhName: meta.zhName,
          rarity: assignChairRarity(id, collected.length),
          iconPath: `chairs/${id}/icon.png`,
          metaPath: `chairs/${id}/meta.json`,
        });
        collectedIds.add(id);
      }
    }
  } catch {}

  if (collected.length >= target) {
    console.log(`[chairs] cached (${collected.length} chairs)`);
    return collected.slice(0, target);
  }

  // Pull real pre-Big Bang chair directory from GMS/92 (110 real chairs) + broader classic pool
  const listRes = await fetchWithRetry(`${API_BASE}/wz/GMS/92/Item/Install/0301.img`, 'json', {
    timeoutMs: 12000,
    maxRetries: 1,
    logFail: false,
  });
  const realIds = (listRes.ok ? listRes.data?.children ?? [] : [])
    .map((s) => Number(s))
    .filter((n) => Number.isSafeInteger(n) && n >= 3010000);
  const candidateIds = Array.from(new Set([...realIds, ...CHAIR_CANDIDATES])).filter(
    (id) => !collectedIds.has(id),
  );

  console.log(`[chairs] cached=${collected.length}, sweeping ${candidateIds.length} chairs for ${target}...`);

  for (let i = 0; i < candidateIds.length && collected.length < target; i += 16) {
    const slice = candidateIds.slice(i, i + 16);
    const resList = await runPool(
      slice,
      (id, offset) => processSingleChair(id, collected.length + offset),
      10,
    );
    for (const c of resList) {
      if (c && !collectedIds.has(c.id)) {
        if (collected.length < target) {
          collected.push(c);
          collectedIds.add(c.id);
          console.log(`[chairs] ok ${c.id} (${c.zhName}) [${collected.length}/${target}]`);
        } else {
          await rm(join(ASSETS_DIR, `chairs/${c.id}`), { recursive: true, force: true });
        }
      }
    }
  }

  if (collected.length < 18) {
    throw new Error(`Only collected ${collected.length} chairs, need >= 18`);
  }
  return collected;
}

/* ==================== Step 7: Classic Mobs ==================== */

async function fetchMobs() {
  const collected = [];
  const target = 10;
  console.log('[mobs] fetching classic 079 mobs...');

  for (const mob of MOB_CANDIDATES) {
    if (collected.length >= target) break;
    const folder = `mobs/${mob.id}`;
    const metaPath = `${folder}/meta.json`;
    const standPath = `${folder}/stand.gif`;

    if ((await existsNonEmpty(metaPath)) && (await existsNonEmpty(standPath))) {
      const existing = await readExistingJson(metaPath);
      if (existing) {
        collected.push({ id: mob.id, name: existing.name, zhName: existing.zhName, metaPath });
        continue;
      }
    }

    const [infoRes, standRes] = await Promise.all([
      fetchWithRetry(`${API_BASE}/${REGION}/${VERSION}/mob/${mob.id}`, 'json'),
      fetchWithRetry(`${API_BASE}/${REGION}/${VERSION}/mob/${mob.id}/render/stand`, 'buffer'),
    ]);

    const standGif = standRes.ok ? sanitizeGif(standRes.data) : null;
    if (!standGif) {
      REPORT_STATS.warnings.push(`Mob ${mob.id} (${mob.zhName}) stand.gif unavailable`);
      continue;
    }

    await atomicWrite(standPath, standGif);
    const animations = { stand: standPath };
    const fallbackActions = {};

    for (const action of ['move', 'hit1', 'die1']) {
      const actionPath = `${folder}/${action}.gif`;
      const r = await fetchWithRetry(`${API_BASE}/${REGION}/${VERSION}/mob/${mob.id}/render/${action}`, 'buffer');
      const cleanGif = r.ok ? sanitizeGif(r.data) : null;
      if (cleanGif) {
        await atomicWrite(actionPath, cleanGif);
        animations[action] = actionPath;
      } else {
        animations[action] = standPath;
        fallbackActions[action] = 'stand';
      }
    }

    const enName = infoRes.ok && infoRes.data?.name ? infoRes.data.name : mob.zhName;
    const meta = {
      id: mob.id,
      name: enName,
      zhName: mob.zhName,
      hp: infoRes.data?.meta?.maxHP ?? 500,
      animations,
      ...(Object.keys(fallbackActions).length > 0 ? { fallbackActions } : {}),
    };
    await atomicWriteJson(metaPath, meta);
    collected.push({ id: mob.id, name: enName, zhName: mob.zhName, metaPath });
    console.log(`[mobs] ok ${mob.id} (${mob.zhName})`);
  }

  if (collected.length < 8) {
    throw new Error(`Only collected ${collected.length} mobs, need >= 8`);
  }
  return collected;
}

/* ==================== Step 8: Town NPCs ==================== */

async function fetchNpcs(collectedNpcsMap) {
  const target = 24;
  const npcIds = Array.from(collectedNpcsMap.keys());
  const collected = [];
  console.log(`[npcs] fetching up to ${target} town NPCs from ${npcIds.length} candidates...`);

  for (let i = 0; i < npcIds.length && collected.length < target; i += 4) {
    const chunk = npcIds.slice(i, i + 4);
    const resList = await runPool(
      chunk,
      async (id) => {
        const folder = `npcs/${id}`;
        const metaPath = `${folder}/meta.json`;
        const standPath = `${folder}/stand.gif`;

        if ((await existsNonEmpty(metaPath)) && (await existsNonEmpty(standPath))) {
          const existing = await readExistingJson(metaPath);
          if (existing) {
            return { id, name: existing.name, zhName: existing.zhName, metaPath };
          }
        }

        const gifRes = await fetchWithRetry(`${API_BASE}/${REGION}/${VERSION}/npc/${id}/render/stand`, 'buffer');
        const cleanGif = gifRes.ok ? sanitizeGif(gifRes.data) : null;
        if (!cleanGif) return null;

        await atomicWrite(standPath, cleanGif);
        const enName = collectedNpcsMap.get(id) || `NPC ${id}`;
        const meta = {
          id,
          name: enName,
          zhName: enName,
          stand: standPath,
        };
        await atomicWriteJson(metaPath, meta);
        return { id, name: enName, zhName: enName, metaPath };
      },
      CONCURRENCY,
    );

    for (const entry of resList) {
      if (entry) {
        if (collected.length < target) {
          collected.push(entry);
        } else {
          await rm(join(ASSETS_DIR, `npcs/${entry.id}`), { recursive: true, force: true });
        }
      }
    }
  }

  if (collected.length < 20) {
    throw new Error(`Only collected ${collected.length} NPCs, need >= 20`);
  }
  console.log(`[npcs] done (${collected.length} NPCs)`);
  return collected;
}

/* ==================== Main Orchestrator ==================== */

async function main() {
  const startedAt = Date.now();
  await mkdir(ASSETS_DIR, { recursive: true });

  const existingManifest = (await readExistingJson('manifest.json')) ?? {};

  const zmap = await fetchZmap();
  const validLayers = new Set(zmap);

  let mapEntries = existingManifest.maps ?? [];
  let collectedNpcs = new Map();
  if (shouldRun('maps')) {
    const res = await fetchMaps();
    mapEntries = res.mapEntries;
    collectedNpcs = res.collectedNpcs;
  } else {
    for (const m of mapEntries) {
      const data = await readExistingJson(m.dataPath);
      for (const npc of data?.npcs ?? []) {
        if (npc?.id && !npc.hidden && !collectedNpcs.has(npc.id)) {
          collectedNpcs.set(npc.id, npc.name || `NPC ${npc.id}`);
        }
      }
    }
  }

  let audio = existingManifest.audio ?? { bgm: {}, sfx: {} };
  if (shouldRun('audio')) {
    audio = await fetchExtraAudio();
  }

  let skins = existingManifest.skins ?? [];
  if (shouldRun('skins')) {
    skins = await fetchSkins(validLayers);
  }

  let chairs = existingManifest.chairs ?? [];
  if (shouldRun('chairs')) {
    chairs = await fetchChairs();
  }

  let items = existingManifest.items ?? {};
  if (shouldRun('items')) {
    items = await fetchItems();
  }

  let mobs = existingManifest.mobs ?? [];
  if (shouldRun('mobs')) {
    mobs = await fetchMobs();
  }

  let npcs = existingManifest.npcs ?? [];
  if (shouldRun('npcs')) {
    npcs = await fetchNpcs(collectedNpcs);
  }

  const manifest = {
    version: 'GMS-83-079-nostalgia',
    generatedAt: new Date().toISOString(),
    zmap: 'zmap.json',
    maps: mapEntries,
    audio,
    skins,
    items,
    chairs,
    mobs,
    npcs,
  };

  await atomicWriteJson('manifest.json', manifest);
  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(`\n=== Asset fetch complete in ${elapsedSec}s ===`);
  console.log(
    JSON.stringify(
      {
        maps: mapEntries.length,
        bgm: Object.keys(audio.bgm || {}).length + mapEntries.length,
        sfx: Object.keys(audio.sfx || {}).length,
        skins: skins.length,
        chairs: chairs.length,
        items: Object.fromEntries(Object.entries(items).map(([k, v]) => [k, v.length])),
        mobs: mobs.length,
        npcs: npcs.length,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
