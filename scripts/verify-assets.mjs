import { readdir, readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const root = new URL('../public/assets/', import.meta.url);
const maps = new Map([
  [100000000, 'henesys'], [101000000, 'ellinia'], [104000000, 'lith_harbor'],
  [200000000, 'orbis'], [220000000, 'ludibrium'],
  [104040000, 'henesys_hg1'], [104010001, 'pig_beach'],
]);
const itemMinimums = {
  hair: 20, face: 14, cap: 12, longcoat: 12, coat: 6, pants: 6,
  cape: 10, shoes: 8, glove: 4, accessory: 8, weapon: 15, shield: 5,
};
const requiredItems = {
  cap: [1002186], coat: [1040002], pants: [1060002], cape: [1102039],
  shoes: [1072153], glove: [1082102], accessory: [1022048, 1032024],
  weapon: [1332025, 1402014, 1432000, 1442024, 1462019],
  shield: [1092008, 1092030],
};
const attackActions = [
  'swingO1', 'swingO2', 'swingO3', 'stabO1', 'swingT1', 'swingT2', 'swingT3',
  'swingP1', 'stabT1', 'shoot1', 'shoot2', 'proneStab',
];
const bodyActions = [
  'stand1', 'stand2', 'walk1', 'walk2', 'jump', 'ladder', 'rope', 'sit', 'prone', ...attackActions, 'alert',
];
const expressions = [
  'default', 'blink', 'smile', 'cry', 'angry', 'stunned', 'wink', 'cheers',
  'chu', 'bewildered', 'glitter', 'hum', 'troubled',
];
const sfxKeys = [
  'bt_click', 'tab_switch', 'jump', 'portal', 'pick_up', 'drop_item', 'gacha_open', 'hit_mob',
];
const audioExtensions = ['.mp3', '.wav', '.ogg'];
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  for (let bit = 0; bit < 8; bit++) {
    byte = (byte >>> 1) ^ ((byte & 1) ? 0xedb88320 : 0);
  }
  return byte;
});
const files = new Map();
const references = new Set(['manifest.json']);
const errors = [];
const stats = new Map();
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim().length > 0;
const isPoint = (value) => Number.isFinite(value?.x) && Number.isFinite(value?.y);

function check(condition, message) {
  if (!condition) errors.push(message);
  return Boolean(condition);
}

function pngDimensions(bytes) {
  if (!bytes.subarray(0, 8).equals(pngSignature)) return null;
  let dimensions;
  let imageData = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    const end = offset + length + 12;
    if (end > bytes.length) return null;
    let crc = 0xffffffff;
    for (let index = offset + 4; index < end - 4; index++) {
      crc = crcTable[(crc ^ bytes[index]) & 255] ^ (crc >>> 8);
    }
    if (((crc ^ 0xffffffff) >>> 0) !== bytes.readUInt32BE(end - 4)) return null;
    if (offset === 8) {
      if (type !== 'IHDR' || length !== 13) return null;
      dimensions = { width: bytes.readUInt32BE(offset + 8), height: bytes.readUInt32BE(offset + 12) };
      if (!dimensions.width || !dimensions.height) return null;
    } else if (type === 'IHDR') {
      return null;
    }
    if (type === 'IDAT' && length > 0) imageData = true;
    if (type === 'IEND') return imageData && length === 0 && end === bytes.length ? dimensions : null;
    offset = end;
  }
  return null;
}

function webpValid(bytes) {
  if (bytes.length < 16) return false;
  if (bytes.toString('ascii', 0, 4) !== 'RIFF') return false;
  if (bytes.toString('ascii', 8, 12) !== 'WEBP') return false;
  const riffEnd = bytes.readUInt32LE(4) + 8;
  return riffEnd === bytes.length;
}

function gifValid(bytes) {
  if (bytes.length < 14 || !/^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) return false;
  if (!bytes.readUInt16LE(6) || !bytes.readUInt16LE(8)) return false;
  const tableSize = (flags) => flags & 0x80 ? 3 * (2 << (flags & 7)) : 0;
  let offset = 13 + tableSize(bytes[10]);
  let frame = false;
  while (offset < bytes.length) {
    const type = bytes[offset++];
    if (type === 0x3b) return frame && offset === bytes.length;
    if (type === 0x2c && offset + 9 <= bytes.length) {
      if (!bytes.readUInt16LE(offset + 4) || !bytes.readUInt16LE(offset + 6)) return false;
      offset += 9 + tableSize(bytes[offset + 8]);
      if (offset + 1 >= bytes.length || bytes[offset] < 2 || bytes[offset] > 8 || !bytes[offset + 1]) return false;
      offset += 1;
      frame = true;
    } else if (type === 0x21) {
      offset++;
    } else {
      return false;
    }
    while (offset < bytes.length && bytes[offset]) offset += 1 + bytes[offset];
    offset++;
  }
  return false;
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

function mp3Valid(bytes) {
  let offset = 0;
  if (bytes.toString('ascii', 0, 3) === 'ID3') {
    const tagSize = bytes.subarray(6, 10);
    if (tagSize.some((byte) => byte > 127)) return false;
    offset = 10 + tagSize.reduce((size, byte) => size * 128 + byte, 0);
    if (bytes[3] === 4 && bytes[5] & 0x10) offset += 10;
  }
  let frames = 0;
  while (offset < bytes.length) {
    const length = mp3FrameLength(bytes, offset);
    if (!length) {
      if (bytes.length - offset === 128 && bytes.toString('ascii', offset, offset + 3) === 'TAG') break;
      if (bytes.subarray(offset).every((byte) => byte === 0)) break;
      return false;
    }
    offset += length;
    frames++;
  }
  return frames >= 2 && offset <= bytes.length;
}

function wavValid(bytes) {
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') return false;
  const end = bytes.readUInt32LE(4) + 8;
  if (end !== bytes.length) return false;
  let format = false;
  let audio = false;
  for (let offset = 12; offset < end;) {
    if (offset + 8 > end) return false;
    const type = bytes.toString('ascii', offset, offset + 4);
    const length = bytes.readUInt32LE(offset + 4);
    offset += 8 + length + (length % 2);
    if (offset > end) return false;
    if (type === 'fmt ' && length >= 16) format = true;
    if (type === 'data' && length > 0) audio = true;
  }
  return format && audio;
}

function oggValid(bytes) {
  let flags = 0;
  for (let offset = 0; offset < bytes.length;) {
    if (offset + 27 > bytes.length || bytes.toString('ascii', offset, offset + 4) !== 'OggS') return false;
    if (bytes[offset + 4] !== 0) return false;
    flags = bytes[offset + 5];
    const tableEnd = offset + 27 + bytes[offset + 26];
    if (tableEnd > bytes.length) return false;
    if (offset === 0) {
      const codec = bytes.toString('latin1', tableEnd, tableEnd + 8);
      if (!(flags & 2) || (codec !== 'OpusHead' && !codec.startsWith('\x01vorbis'))) return false;
    }
    offset = tableEnd + bytes.subarray(offset + 27, tableEnd).reduce((sum, length) => sum + length, 0);
    if (offset > bytes.length) return false;
  }
  return Boolean(flags & 4);
}

async function scan(directory = root, prefix = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = prefix + entry.name;
    const url = new URL(encodeURIComponent(entry.name), directory);
    if (entry.isDirectory()) {
      await scan(new URL(url.href + '/'), path + '/');
      continue;
    }
    if (!check(entry.isFile(), path + ' 不是常规文件')) continue;
    const bytes = await readFile(url);
    const group = stats.get(path.split('/')[0]) ?? { count: 0, size: 0 };
    group.count++;
    group.size += bytes.length;
    stats.set(path.split('/')[0], group);
    const file = {};
    files.set(path, file);
    if (!check(bytes.length > 0, path + ' 为空')) continue;
    switch (extname(path)) {
      case '.json':
        try {
          file.json = JSON.parse(bytes.toString('utf8'));
        } catch {
          errors.push(path + ' 无法解析为 JSON');
        }
        break;
      case '.png':
        file.dimensions = pngDimensions(bytes);
        check(file.dimensions, path + ' 的 PNG 结构无效');
        break;
      case '.webp':
        check(webpValid(bytes), path + ' 的 WEBP 结构无效');
        break;
      case '.gif':
        check(gifValid(bytes), path + ' 的 GIF 结构无效');
        break;
      case '.mp3':
      case '.wav':
      case '.ogg': {
        const validate = { '.mp3': mp3Valid, '.wav': wavValid, '.ogg': oggValid }[extname(path)];
        const minBytes = path.startsWith('audio/sfx/') ? 256 : 1024;
        check(bytes.length > minBytes && validate(bytes), path + ' 的音频结构无效或体积过小');
        break;
      }
      default:
        errors.push(path + ' 的文件格式不在离线包规范中');
    }
  }
}

function reference(path, context, { exact, folder, extensions } = {}) {
  const valid = typeof path === 'string' && !/[:\\?#%\u0000-\u001f]/.test(path)
    && path.split('/').every((part) => part && part !== '..' && part !== '.');
  if (!check(valid, context + ' 缺少合法的资源相对路径')) return {};
  if (exact) check(path === exact, context + ' 应指向 ' + exact);
  if (folder) check(path.startsWith(folder + '/'), context + ' 应位于 ' + folder);
  if (extensions) check(extensions.includes(extname(path)), context + ' 的路径扩展名无效');
  references.add(path);
  check(files.has(path), context + ' 引用的文件缺失（' + path + '）');
  return files.get(path) ?? {};
}

function entries(list, minimum, context) {
  if (!check(Array.isArray(list), context + ' 应为数组')) return new Map();
  const byId = new Map();
  for (const entry of list) {
    if (!check(Number.isSafeInteger(entry?.id) && entry.id > 0, context + ' 包含无效 ID')) continue;
    if (check(!byId.has(entry.id), context + ' 包含重复 ID ' + entry.id)) byId.set(entry.id, entry);
  }
  check(byId.size >= minimum, context + ' 只有 ' + byId.size + ' 项，至少需要 ' + minimum + ' 项');
  return byId;
}

function readMeta(path, expected, id, versionFields = []) {
  const { json } = reference(path, expected, { exact: expected });
  if (!check(isObject(json), expected + ' 缺少元数据对象')) return {};
  check(json.id === id, expected + ' 的 ID 与清单不一致');
  for (const key of versionFields) check(key in json, expected + ' 缺少字段 ' + key);
  return json;
}

function inspectFrames(value, folder, inspect) {
  let count = 0;
  function visit(node) {
    if (Array.isArray(node)) {
      for (const child of node) visit(child);
    } else if (isObject(node) && ('file' in node || 'origin' in node)) {
      const file = reference(node.file, folder, { folder, extensions: ['.png'] });
      check(isPoint(node.origin), String(node.file) + ' 的 origin 无效');
      inspect(node);
      if (file.dimensions) count++;
    } else if (isObject(node)) {
      for (const child of Object.values(node)) visit(child);
    }
  }
  visit(value);
  return count;
}

function inspectSkin(entry, layers) {
  const folder = 'character/skins/' + entry.id;
  const skin = readMeta(entry.dataPath, folder + '/skin.json', entry.id);
  for (const [group, actions] of [['body', bodyActions], ['head', ['front', 'back']]]) {
    for (const action of actions) {
      const context = folder + '/' + group + '/' + action;
      const frames = skin[group]?.[action];
      if (!check(Array.isArray(frames) && frames.length > 0, context + ' 缺少动作帧')) continue;
      const climbing = action === 'ladder' || action === 'rope';
      if (climbing || action === 'walk1') {
        check(frames.length === (climbing ? 2 : 4), context + ' 动作帧数不完整');
        for (const { parts } of frames) {
          check(parts?.body?.z === (climbing ? 'backBody' : 'body'), context + ' 身体朝向错误');
          check(isPoint(parts?.body?.map?.navel) && isPoint(parts?.body?.map?.neck),
            context + ' 身体缺少衣服或头部锚点');
          const hand = climbing ? parts?.body?.map?.hand : parts?.arm?.map?.hand;
          check(isPoint(hand), context + ' 缺少手部锚点');
        }
      }
      for (const frame of frames) {
        if (group === 'body') check(Number.isFinite(frame?.delay), context + ' 缺少帧时长');
        const anchors = new Set();
        const count = inspectFrames(frame?.parts, folder + '/frames', (part) => {
          check(layers.has(part.z), String(part.file) + ' 缺少 zmap 图层');
          if (!check(isObject(part.map), String(part.file) + ' 缺少锚点对象')) return;
          for (const [key, point] of Object.entries(part.map)) {
            if (check(isPoint(point), String(part.file) + ' 的锚点无效（' + key + '）')) anchors.add(key);
          }
        });
        const required = group === 'body' ? ['navel', 'neck'] : action === 'front' ? ['neck', 'brow'] : ['neck'];
        check(count > 0 && required.every((key) => anchors.has(key)), context + ' 缺少有效部件或关键锚点');
      }
    }
  }
}

function inspectManifest(manifest) {
  if (!check(isObject(manifest), 'manifest.json 缺失或根节点格式无效')) return;
  check(manifest.version === 'GMS-83-079-nostalgia', 'manifest.json 的版本无效');
  check(isText(manifest.generatedAt) && Number.isFinite(Date.parse(manifest.generatedAt)), '生成时间无效');
  const { json: zmap } = reference(manifest.zmap, 'zmap', { exact: 'zmap.json' });
  const layers = new Set(Array.isArray(zmap) ? zmap : []);
  check(Array.isArray(zmap) && layers.size > 0 && layers.size === zmap.length
    && zmap.every(isText), 'zmap.json 应为非空且不重复的图层名称数组');

  if (manifest.afterimages) {
    const { json: afterimages } = reference(manifest.afterimages, 'afterimages', {
      exact: 'character/afterimages/afterimages.json',
    });
    if (check(isObject(afterimages?.types), 'afterimages.json 缺少 types 对象')) {
      for (const [typeName, actions] of Object.entries(afterimages.types)) {
        if (!check(isObject(actions) && Object.keys(actions).length > 0, `afterimages/${typeName} 缺少动作定义`)) {
          continue;
        }
        for (const [actName, spec] of Object.entries(actions)) {
          const ctx = `afterimages/${typeName}/${actName}`;
          check(attackActions.includes(actName), ctx + ' 不在受支持的攻击动作列表中');
          check(Number.isInteger(spec?.strikeFrame) && spec.strikeFrame >= 0, ctx + ' 缺少有效的 strikeFrame');
          check(Array.isArray(spec?.frames) && spec.frames.length > 0, ctx + ' 缺少残影帧');
          inspectFrames(spec?.frames, 'character/afterimages/' + typeName, (frame) => {
            check(Number.isFinite(frame.delay) && frame.delay > 0, String(frame.file) + ' 缺少有效 delay');
          });
        }
      }
    }
  }

  if (manifest.effects) {
    const { json: effects } = reference(manifest.effects, 'effects', {
      exact: 'effects/basic.json',
    });
    if (check(isObject(effects?.digits), 'effects/basic.json 缺少 digits')) {
      for (const key of ['noRed0', 'noRed1', 'noCri0', 'noCri1']) {
        const arr = effects.digits[key];
        check(Array.isArray(arr) && arr.length === 10, `effects/digits/${key} 应包含 0~9 共 10 个数字`);
        inspectFrames(arr, 'effects/basic', () => {});
      }
    }
    if (effects?.critBadge) {
      inspectFrames(effects.critBadge, 'effects/basic', () => {});
    }
    if (isObject(effects?.hitSparks)) {
      inspectFrames(effects.hitSparks, 'effects/basic', () => {});
    }
  }

  if (manifest.portal) {
    const { json: portal } = reference(manifest.portal, 'portal', {
      exact: 'maps/portal/pv.json',
    });
    check(Array.isArray(portal?.frames) && portal.frames.length > 0, 'maps/portal/pv.json 缺少传送门帧');
    inspectFrames(portal?.frames, 'maps/portal', () => {});
  }

  if (manifest.combatItems) {
    const { json: combat } = reference(manifest.combatItems, 'combatItems', {
      exact: 'effects/combat_items.json',
    });
    check(Array.isArray(combat?.mesos) && combat.mesos.length > 0, 'combat_items.json 缺少 mesos');
    inspectFrames(combat?.mesos, 'effects/combat_items', () => {});
    check(isObject(combat?.drops) && Object.keys(combat.drops).length > 0, 'combat_items.json 缺少 drops');
    inspectFrames(combat?.drops, 'effects/combat_items', () => {});
    check(isObject(combat?.projectiles) && Object.keys(combat.projectiles).length > 0, 'combat_items.json 缺少 projectiles');
    inspectFrames(combat?.projectiles, 'effects/combat_items', () => {});
  }

  if (manifest.skills) {
    const { json: skills } = reference(manifest.skills, 'skills', {
      exact: 'effects/skills.json',
    });
    check(
      isObject(skills?.animations) && Object.keys(skills.animations).length >= 10,
      'effects/skills.json 缺少技能动画 animations',
    );
    if (isObject(skills?.animations)) {
      for (const [animKey, frames] of Object.entries(skills.animations)) {
        check(Array.isArray(frames) && frames.length > 0, `effects/skills/${animKey} 缺少技能动画帧`);
        inspectFrames(frames, 'effects/skills', (frame) => {
          check(Number.isFinite(frame.delay) && frame.delay > 0, String(frame.file) + ' 缺少有效 delay');
        });
      }
    }
  }

  if (manifest.ui) {
    const { json: ui } = reference(manifest.ui, 'ui', { exact: 'ui/ui.json' });
    check(isObject(ui?.cursors), 'ui/ui.json 缺少 cursors');
    for (const k of ['idle', 'hover', 'active']) {
      check(inspectFrames(ui?.cursors?.[k], 'ui', () => {}) === 1, `ui/cursors/${k} 缺失`);
    }
    check(isObject(ui?.chatBalloon), 'ui/ui.json 缺少 chatBalloon');
    for (const k of ['nw', 'n', 'ne', 'w', 'c', 'e', 'sw', 's', 'se', 'arrow']) {
      check(inspectFrames(ui?.chatBalloon?.[k], 'ui', () => {}) === 1, `ui/chatBalloon/${k} 缺失`);
    }
    check(isObject(ui?.nameTag), 'ui/ui.json 缺少 nameTag');
    for (const k of ['w', 'c', 'e']) {
      check(inspectFrames(ui?.nameTag?.[k], 'ui', () => {}) === 1, `ui/nameTag/${k} 缺失`);
    }
  }

  if (manifest.worldMaps) {
    const { json: wm } = reference(manifest.worldMaps, 'worldMaps', {
      exact: 'maps/worldmap/worldmap.json',
    });
    check(Array.isArray(wm?.regions) && wm.regions.length >= 3, 'worldmap.json 缺少大区底图 regions');
    for (const region of wm?.regions ?? []) {
      const img = reference(region?.imagePath, 'maps/worldmap', {
        folder: 'maps/worldmap',
        extensions: ['.png'],
      }).dimensions;
      check(Boolean(img) && Array.isArray(region?.spots) && region.spots.length > 0, `worldmap/${region?.key} 底图或点位无效`);
    }
  }

  const mapEntries = entries(manifest.maps, maps.size, '地图');
  check(mapEntries.size === maps.size, '地图清单应包含五座指定主城');
  const bgm = new Set();
  for (const [id, key] of maps) {
    const entry = mapEntries.get(id);
    if (!check(entry?.key === key, '缺少指定主城 ' + id + '（' + key + '）')) continue;
    const folder = 'maps/' + id;
    const data = readMeta(entry.dataPath, folder + '/data.json', id);
    const image = reference(entry.imagePath, folder, { exact: folder + '/map.png' }).dimensions;
    if (entry.tilesPath) {
      const { json: tilesMeta } = reference(entry.tilesPath, folder, {
        exact: folder + '/tiles/tiles.json',
      });
      check(
        isObject(tilesMeta) &&
          Number.isFinite(tilesMeta.tileSize) &&
          image &&
          tilesMeta.width === image.width &&
          tilesMeta.height === image.height &&
          Array.isArray(tilesMeta.tiles) &&
          tilesMeta.tiles.length > 0,
        folder + ' 的 tiles.json 元数据与主图尺寸不一致',
      );
      if (Array.isArray(tilesMeta?.tiles)) {
        for (const tile of tilesMeta.tiles) {
          reference(tile?.file, folder + '/tiles', {
            folder: folder + '/tiles',
            extensions: ['.webp'],
          });
        }
      }
    }
    const minimap = reference(entry.minimapPath, folder, { exact: folder + '/minimap.png' }).dimensions;
    reference(entry.bgmPath, key, { folder: 'audio/bgm', extensions: ['.mp3'] });
    if (isText(entry.bgmPath)) bgm.add(entry.bgmPath);
    check(isText(data.backgroundMusic) && isText(data.name) && isText(data.zhName), folder + ' 缺少地图名称或曲目');
    check(Array.isArray(data.footholds) && data.footholds.length > 0, folder + ' 缺少 footholds');
    check(Array.isArray(data.backgrounds) && data.backgrounds.length > 0, folder + ' 缺少背景图层 backgrounds');
    if (Array.isArray(data.backgrounds)) {
      for (const bg of data.backgrounds) {
        const bgImg = reference(bg?.file, folder + '/backgrounds', { folder: 'maps/backs', extensions: ['.png'] }).dimensions;
        check(isPoint(bg?.origin), String(bg?.file) + ' 的 origin 无效');
        check(bgImg && bg.width === bgImg.width && bg.height === bgImg.height, String(bg?.file) + ' 的背景尺寸与 PNG 不一致');
        check(
          Number.isFinite(bg?.x) && Number.isFinite(bg?.y) &&
          Number.isFinite(bg?.rx) && Number.isFinite(bg?.ry) &&
          Number.isFinite(bg?.type),
          folder + ' 背景图层参数无效',
        );
      }
    }
    for (const key of ['ladderRopes', 'portals', 'npcs']) {
      check(Array.isArray(data[key]), folder + ' 缺少地图数组 ' + key);
    }
    check(image && (data.bounds?.imgW ?? data.bounds?.width) === image.width
      && (data.bounds?.imgH ?? data.bounds?.height) === image.height
      && Number.isFinite(data.bounds?.originX) && Number.isFinite(data.bounds?.originY),
    folder + ' 的地图尺寸或坐标偏移无效');
    check(minimap && Number.isFinite(data.miniMapMeta?.centerX) && Number.isFinite(data.miniMapMeta?.centerY)
      && data.miniMapMeta.width === minimap.width && data.miniMapMeta.height === minimap.height,
    folder + ' 的小地图尺寸或中心点无效');
    check(!data.miniMap && !data.miniMapMeta?.canvas, folder + ' 仍含内嵌小地图数据');
  }
  const bgmEntries = manifest.audio?.bgm;
  for (const key of ['cashshop', 'title']) {
    reference(bgmEntries?.[key], key, { exact: 'audio/bgm/' + key + '.mp3' });
    if (isText(bgmEntries?.[key])) bgm.add(bgmEntries[key]);
  }
  if (isObject(bgmEntries)) {
    for (const [key, path] of Object.entries(bgmEntries)) {
      if (!['cashshop', 'title'].includes(key)) reference(path, key, { folder: 'audio/bgm', extensions: ['.mp3'] });
    }
  }
  check(bgm.size === 9, '七张地图及商城、登录页面需要 9 个独立 BGM 文件');
  const sfx = isObject(manifest.audio?.sfx) ? Object.entries(manifest.audio.sfx) : [];
  const coreSounds = new Set(sfx.filter(([key]) => sfxKeys.includes(key)).map(([, path]) => path));
  check(coreSounds.size >= 5, '核心音效至少需要 5 个独立文件');
  for (const [key, path] of sfx) reference(path, key, { folder: 'audio/sfx', extensions: audioExtensions });

  for (const entry of entries(manifest.skins, 2, '肤色').values()) {
    check([2000, 2001, 2002, 2003, 2004, 2005, 2009, 2010, 2011].includes(entry.id), '肤色 ID 不在计划范围内（' + entry.id + '）');
    inspectSkin(entry, layers);
  }
  for (const [category, minimum] of Object.entries(itemMinimums)) {
    const items = entries(manifest.items?.[category], minimum, category);
    for (const id of requiredItems[category] ?? []) check(items.has(id), category + ' 缺少指定物品 ' + id);
    for (const entry of items.values()) {
      const folder = 'items/' + category + '/' + entry.id;
      const meta = readMeta(entry.metaPath, folder + '/meta.json', entry.id, [
        'name', 'zhName', 'category', 'subCategory', 'isCash', 'vslots', 'islots', 'frames',
      ]);
      reference(entry.iconPath, folder, { exact: folder + '/icon.png' });
      check((meta.icon ?? meta.iconPath) === entry.iconPath, folder + ' 的图标路径与清单不一致');
      const actions = category === 'face' ? expressions : [...bodyActions, 'default', 'backDefault'];
      const frames = isObject(meta.frames) ? Object.entries(meta.frames) : [];
      if (['coat', 'longcoat', 'pants'].includes(category)) {
        for (const [pose, length] of [['walk1', 4], ['ladder', 2], ['rope', 2]]) {
          const clip = meta.frames?.[pose];
          const layer = category === 'pants' ? 'pants' : 'mail';
          check(clip?.length === length && clip.every(f => isPoint(f.parts?.[layer]?.mapOffset?.navel)),
            folder + '/' + pose + ' 服装缺少匹配身体的逐帧贴图或锚点');
        }
      }
      for (const [action] of frames) check(actions.includes(action), folder + ' 包含计划以外的动作 ' + action);
      let validActions = 0;
      for (const [, value] of frames) {
        const count = inspectFrames(value, folder + '/frames', (part) => {
          check(typeof part.z === 'string' || Number.isFinite(part.z), String(part.file) + ' 缺少图层');
          const anchors = part.mapOffset ?? part.map;
          check(isObject(anchors) && Object.values(anchors).every(isPoint), String(part.file) + ' 的锚点格式无效');
        });
        if (count > 0) validActions++;
      }
      if (category === 'weapon') {
        check(Number.isFinite(meta.weaponType), folder + ' 缺少 weaponType 武器框架类型');
        const hasAttackPose = attackActions.some(
          (act) => Array.isArray(meta.frames?.[act]) && meta.frames[act].length > 0,
        );
        check(hasAttackPose, folder + ' 缺少任何可用攻击姿态帧');
      }
      if (category === 'face') check(validActions >= 2, folder + ' 缺少多表情帧');
      else check(validActions > 0, folder + ' 缺少可渲染的动作');
    }
  }
  for (const entry of entries(manifest.chairs, 18, '椅子').values()) {
    const folder = 'chairs/' + entry.id;
    const meta = readMeta(entry.metaPath, folder + '/meta.json', entry.id, ['name', 'zhName', 'description', 'z', 'frames']);
    reference(entry.iconPath, folder, { exact: folder + '/icon.png' });
    if (meta.bodyRelMove !== undefined) check(isPoint(meta.bodyRelMove), folder + ' 的坐姿偏移无效');
    const count = inspectFrames(meta.frames, folder + '/frames', (frame) => {
      check(Number.isFinite(frame.delay) && frame.delay >= 0, String(frame.file) + ' 的时长无效');
    });
    check(Array.isArray(meta.frames) && count > 0 && count === meta.frames.length, folder + ' 缺少有效坐姿帧');
  }
  const mobs = entries(manifest.mobs, 8, '怪物');
  for (const id of [100100, 210100, 1210100, 1210102]) {
    check(mobs.has(id), '缺少指定怪物 ' + id);
  }
  for (const entry of mobs.values()) {
    const folder = 'mobs/' + entry.id;
    const meta = readMeta(entry.metaPath, folder + '/meta.json', entry.id, ['name', 'zhName']);
    for (const action of ['stand', 'move', 'hit1', 'die1']) {
      const path = folder + '/' + action + '.gif';
      if (action !== 'stand' && meta.fallbackActions?.[action] === 'stand') continue;
      reference(path, folder, { exact: path });
    }
  }
  for (const entry of entries(manifest.npcs, 20, 'NPC').values()) {
    const folder = 'npcs/' + entry.id;
    readMeta(entry.metaPath, folder + '/meta.json', entry.id, ['name', 'zhName']);
    reference(folder + '/stand.gif', folder);
  }
  if (manifest.pets) {
    for (const entry of entries(manifest.pets, 4, '宠物').values()) {
      const folder = 'pets/' + entry.id;
      const meta = readMeta(entry.metaPath, folder + '/meta.json', entry.id, [
        'name', 'zhName', 'iconPath', 'actions',
      ]);
      reference(entry.iconPath, folder, { exact: folder + '/icon.png' });
      for (const act of ['stand0', 'move', 'jump', 'hang']) {
        const frames = meta.actions?.[act];
        check(Array.isArray(frames) && frames.length > 0, `${folder}/${act} 缺少宠物动作帧`);
        inspectFrames(frames, folder + '/frames', (frame) => {
          check(Number.isFinite(frame.delay) && frame.delay > 0, String(frame.file) + ' 缺少有效 delay');
        });
      }
    }
  }
}

try {
  await scan();
  inspectManifest(files.get('manifest.json')?.json);
  for (const path of files.keys()) check(references.has(path), '清单未索引资源 ' + path);
} catch (error) {
  if (error.code === 'ENOENT' && files.size === 0) errors.push('public/assets/ 缺失或无法读取');
  else errors.push(error.message);
}

let totalBytes = 0;
for (const [group, { count, size }] of stats) {
  console.log(group + '  ' + count + ' 个文件  ' + size + ' 字节');
  totalBytes += size;
}
console.log('总计  ' + files.size + ' 个文件  ' + totalBytes + ' 字节');
for (const error of errors) console.error('错误  ' + error);
console.log(errors.length ? '验收失败，共 ' + errors.length + ' 项错误' : '验收通过');
process.exitCode = errors.length ? 1 : 0;
