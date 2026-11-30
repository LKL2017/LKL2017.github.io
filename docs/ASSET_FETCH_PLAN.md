# 冒险岛 079 怀旧版 — 离线资源抓取与打包执行计划

> **文档定位**：本计划为外派 Agent 的可执行任务说明书。完成后将由主架构师（验收方）按第 6 节标准进行自动化与人工验收。  
> **核心目标**：从 `maplestory.io` 的 `GMS/83`（与国服 079 大巨变前版本美术与地图完全等价）批量抓取、裁剪、标准化离线游戏素材，固化到本地 `public/assets/` 目录，使后续 Web 游戏 **100% 离线可运行、零外网依赖**。

---

## 1. 交付物清单

执行方 Agent 需在项目根目录 `/Users/kunlin/workspace-art/maplestory` 下完成并交付以下内容：

1. **`scripts/fetch-assets.mjs`**：主抓取与标准化脚本（Node.js 18+ 原生 ESM，使用内置 `fetch`，零重量级外部依赖；支持 `--only=maps,audio,skins,items,chairs,mobs,npcs` 分模块执行与断点续传）。
2. **`scripts/verify-assets.mjs`**：资源完整性自动验收脚本（校验所有文件非空、PNG/GIF/MP3/JSON 格式合法、骨骼锚点完整、`manifest.json` 与磁盘文件 100% 一致，并输出体积与数量统计报告；全通过退出码 `0`，否则非 `0`）。
3. **`public/assets/`**：已实际执行抓取并通过 `verify-assets.mjs` 验收的**完整本地离线资源包**。
4. **`public/assets/manifest.json`**：面向前端引擎的统一资源索引清单。
5. **`docs/ASSET_FETCH_REPORT.md`**：抓取完成后的简要交付报告（各模块抓取数量、总磁盘大小、失败/跳过清单、已发现的特色 079 物品 ID 列表）。

---

## 2. 接口规范与实测避坑红线（务必严格遵守）

所有资源基准版本统一为 **`GMS/83`**（Base URL: `https://maplestory.io/api`）。

### 2.1 禁止调用的不可靠接口（实测会超时或报错）
- ❌ `GET /api/character/...` 或 `/api/{region}/{version}/Character/...`（服务端拼人接口，高概率超时）
- ❌ `GET /api/GMS/83/item/list`（上游 `maple-store.internal.senpai.house` 报 `No route to host`）
- ❌ `GET /api/wz/export/...`（大子树导出超时）

### 2.2 已实测验证可用的接口清单

| 用途 | 接口路径 | 返回内容与处理要点 |
| :--- | :--- | :--- |
| **图层 Z 序表** | `GET /api/GMS/83/zmap` | JSON 数组，纸娃娃图层渲染先后顺序 |
| **地图元数据** | `GET /api/GMS/83/map/{mapId}` | JSON，含 `footholds`, `ladderRopes`, `portals`, `npcs`, `miniMap`(含 Base64 PNG 与中心点), `backgroundMusic` |
| **地图高清整图** | `GET /api/GMS/83/map/{mapId}/render` | RGBA PNG 整张地图（约 2.4MB~4.8MB/张） |
| **地图 BGM** | `GET /api/GMS/83/map/{mapId}/bgm` | 301 重定向到 `/api/GMS/83/music/{songPath}`，必须跟随重定向保存 MP3 |
| **指定 BGM 音乐** | `GET /api/GMS/83/music/{songPath}` | `audio/mpeg` MP3（例：`Bgm00/FloralLife`） |
| **WZ 目录/节点遍历** | `GET /api/wz/GMS/83/{wzPath}` | 目录返回 `{ children: [...], type }`；Canvas 节点(`type: 12`) 直接返回 `{ children, type: 12, value: "<base64 PNG>" }`；数值/向量节点返回 `{ value }` |
| **WZ 原始音频** | `GET /api/wz/audio/GMS/83/{wzPath}` | 提取 `Sound.wz` 下的音效（UI/Item/Field 等） |
| **单品完整帧包** | `GET /api/GMS/83/item/{itemId}` | JSON，含 `description`, `metaInfo`(含 `icon` Base64 PNG, `cash`, `vslots`, `islots`), `typeInfo`, `frameBooks`（内嵌所有动作帧 Base64 PNG + `origin` + `mapOffset` + `position`） |
| **单品图标** | `GET /api/GMS/83/item/{itemId}/icon` | PNG 图标 |
| **怪物数据与动画** | `GET /api/GMS/83/mob/{mobId}`<br>`GET /api/GMS/83/mob/{mobId}/render/{action}` | 元数据 JSON + 动画 GIF（`stand`, `move`, `hit1`, `die1`） |
| **NPC 数据与动画** | `GET /api/GMS/83/npc/{npcId}`<br>`GET /api/GMS/83/npc/{npcId}/render/stand` | 元数据 JSON + 站立动画 GIF |
| **中文名补全（可选）** | `GET /api/CMS/148/item/{itemId}/name` | 仅做 Best-effort 获取官方中文名，失败/404 直接回退英文名或内置中文映射表，**不得阻塞主流程** |

### 2.3 网络稳定性工程要求（必须内置到 `fetch-assets.mjs`）
实测 `maplestory.io` 未命中 Cloudflare 缓存的请求单次可能耗时 5~25 秒，并发过高容易超时：
- **最大并发数**：严格限制为 `2` 或 `3`（不要无节制 `Promise.all`）。
- **超时控制**：单次请求超时设为 `40000ms`（40 秒）。
- **自动重试**：针对超时、HTTP 429/5xx、网络异常，执行最多 `4` 次指数退避重试（`1.5s -> 3s -> 6s -> 12s`）。
- **断点续传**：下载前检查目标文件是否已存在且非空合法，若合法则跳过；支持 `--force` 强制重拉。
- **原子写入**：先写 `.tmp` 临时文件，校验成功后再 `rename` 到目标路径，防止中断产生半截损坏文件。

---

## 3. 抓取内容与数量指标（079 换装逛街核心包）

### 3.1 五大经典主城地图（必须 5/5 全部成功）
| Map ID | 中文名 | 英文名 | 说明 |
| :--- | :--- | :--- | :--- |
| `100000000` | 射手村 | Henesys | 核心主城、逛街/扭蛋/美发大本营 |
| `101000000` | 魔法密林 | Ellinia | 垂直巨树、爬藤蔓体验 |
| `104000000` | 明珠港 | Lith Harbor | 海港甲板、新手起点 |
| `200000000` | 天空之城 | Orbis | 云端石阶、唯美拍照地 |
| `220000000` | 玩具城 | Ludibrium | 积木城堡、钟楼童话风 |

**每张地图输出**：
- `public/assets/maps/{mapId}/map.png`（原版整图 PNG）
- `public/assets/maps/{mapId}/minimap.png`（从 `miniMap.canvas` Base64 解码出的独立 PNG）
- `public/assets/maps/{mapId}/data.json`（清洗后的结构化 JSON，**剔除巨大的 `miniMap.canvas` Base64 字符串**，保留 `id`, `name`, `zhName`, `backgroundMusic`, `bounds`（由 `map.png` 宽高与 `miniMap.centerX/centerY` 或 `footholds` 外包框计算得出，供前端对齐坐标！）, `footholds`, `ladderRopes`, `portals`, `npcs`, `miniMapMeta`）

> **重要坐标对齐说明**：`map.png` 的像素 `(0, 0)` 与 MapleStory 世界坐标系 `(x, y)` 存在偏移！请务必检查并保存 `miniMap` 中的 `centerX`, `centerY`, `width`, `height` 以及 `footholds` 最小/最大坐标，同时调研确认（可抽样校验 `map.png` 尺寸与 `miniMap` / `footholds` 的关系）把世界坐标到 `map.png` 像素坐标的精确转换参数记录在 `data.json` 中（若 `maplestory.io` 渲染图边界与 `vrBounds` / `miniMap` 存在微小差值，请在交付报告中注明实际验证值）。

---

### 3.2 原版 BGM 与核心音效
1. **必抓 BGM（7 首 MP3）**：
   - 5 张地图各自的 `backgroundMusic`（直接从 5 张地图 JSON 中读取字段自动下载，保存至 `public/assets/audio/bgm/{safeName}.mp3`）。
   - **现金商城 BGM**：通过遍历 `/api/wz/GMS/83/Sound` 下的 `Bgm*.img` 定位经典商城曲目（如 `BgmUI/CashShop` 或对应路径），下载保存为 `public/assets/audio/bgm/cashshop.mp3`。
   - **登录界面主题曲**：定位经典 `BgmUI/Title`（若路径不同请查 `Sound/BgmUI.img`），保存为 `public/assets/audio/bgm/title.mp3`。
2. **核心音效 SFX（目标 6~10 个音频文件，保存至 `public/assets/audio/sfx/`）**：
   - 遍历 `/api/wz/GMS/83/Sound/UI.img`、`Item.img`、`Field.img`、`Game.img`，优先提取以下常用音效（转存或直接保存为浏览器可播格式如 `.mp3` / `.wav`）：
     - `bt_click`（按钮点击）
     - `tab_switch`（页签切换）
     - `jump`（跳跃）
     - `portal`（传送门切换地图）
     - `pick_up`（拾取金币/物品“叮”声）
     - `drop_item`（物品掉落）
     - `gacha_open`（开奖/升级/宝箱叮当音效）
     - `hit_mob`（攻击命中音效）

---

### 3.3 角色素体与头部皮肤（核心关键！用于前端本地纸娃娃拼装）
通过 `/api/wz/GMS/83/Character/` 抓取 **3 种经典肤色**：
- `2000`（白皙/经典默认）：身体 `00002000.img` + 头部 `00012000.img`
- `2001`（自然偏暖）：身体 `00002001.img` + 头部 `00012001.img`
- `2003`（小麦健康）：身体 `00002003.img` + 头部 `00012003.img`

**只需抓取本游戏核心使用的 8 个动作（大幅减少请求量）**：
- 身体 (`0000200x.img`)：`stand1`, `walk1`, `jump`, `ladder`, `rope`, `sit`, `swingO1`, `alert`
- 头部 (`0001200x.img`)：`front`, `back`（含每帧 `head` / `ear` 图像与 `origin` / `map.neck` / `map.brow` / `z`）

**每个身体动作帧必须完整提取**：
- `delay`（帧时长 ms）
- 每个子部件（如 `body`, `arm`, `lHand`, `rHand`, `armBelowHead`, `armOverHair` 等）：
  - 解码保存为独立 PNG（`public/assets/character/skins/{skinId}/frames/{action}_{frameIdx}_{part}.png`）
  - 精确元数据：`origin: {x, y}`、`map: { navel?, neck?, hand?, brow?, ... }`、`z`（图层名）

> **注意 WZ 中的 `_outlink` / `_inlink` / UOL 引用**：若某帧节点是 UOL 引用（如 `stand1/2/body` 指向 `stand1/0/body`），脚本需识别并在 JSON 中直接指向同一张复用图片路径，确保渲染时无缺帧。

---

### 3.4 079 纸娃娃外观库（发型 / 脸型 / 点装）
**抓取原则**：
- 使用 `/api/GMS/83/item/{itemId}` 拉取单品完整帧包。
- **必须先通过 `/api/wz/GMS/83/Character/{Category}` 探测 v83 真实存在的 ID**，结合下面的经典 079 优先种子 ID 抓取，避免因个别 ID 不存在导致浪费重试。
- **帧包裁剪与标准化（重要！）**：原始 item JSON 包含几十个攻击姿态导致单文件 200~500KB；脚本应将其解包并**只保留核心姿态**：
  - 衣服/帽子/披风/鞋/手套/饰品/武器：保留 `stand1`, `walk1`, `jump`, `ladder`, `rope`, `sit`, `swingO1`, `alert`, `default`, `backDefault`
  - 发型：保留 `default`, `backDefault`, `stand1`, `walk1`, `jump`, `ladder`, `rope`, `sit`, `swingO1`, `alert`（注：MapleStory 发型帧常用 `default` 通用正面帧 + `backDefault` 背面爬梯帧）
  - 脸型：保留 `default`, `blink`, `smile`, `cry`, `angry`, `stunned`, `wink`, `cheers`, `chu`, `bewildered`, `glitter`, `hum`, `troubled`（支撑 `F1~F7` 表情系统！）
- 将每件物品的 Base64 图片解出保存为独立 PNG（或紧凑结构），生成轻量 `meta.json`（含 `id`, `name`, `zhName`, `category`, `subCategory`, `isCash`, `vslots`, `islots`, `icon`, `frames`）。

**各品类抓取目标与 079 经典优先清单**：

| 品类 | WZ 目录 | 最低达标数 | 建议抓取数 | 079 经典优先种子 / 挑选规则 |
| :--- | :--- | :---: | :---: | :--- |
| **发型 Hair** | `Character/Hair` | 20 | 30（男15+女15） | 覆盖 `30000`~(男) 与 `31000`~(女) 经典款（注意：MapleStory 发型 ID 末尾 `0` 通常为黑色基础款，`+1~+7` 为红/橙/黄/绿/蓝/紫/棕 8 种原版染发色！**请每个款式至少抓基础黑色款，且额外挑选 3~5 个最热门经典发型抓齐 0~7 完整 8 色，或确认前端是否用原版色 ID 染发**——建议优先抓基础色 + 精选 5 款全 8 色，或在报告说明） |
| **脸型 Face** | `Character/Face` | 14 | 20（男10+女10） | 覆盖 `20000`~(男) 与 `21000`~(女)，优先挑选含完整 `blink/smile/cry/angry` 等多表情帧的经典款 |
| **帽子 Cap** | `Character/Cap` | 12 | 18 | **必抓透明帽 `1002186`**；其余优先抓 `metaInfo.cash === true` 的 079 热门点装帽（发箍、猫耳、蝴蝶结、棒球帽、礼帽、皇冠等） |
| **套服 Longcoat** | `Character/Longcoat` | 12 | 18 | 优先抓 `cash === true` 的经典点装套服（水手服、校服、连衣裙、西装、动物连体睡衣、死神长袍等） |
| **上衣 Coat** | `Character/Coat` | 6 | 10 | 含新手白T `1040002` 及热门休闲点装上衣 |
| **下装 Pants** | `Character/Pants` | 6 | 10 | 含新手短裤 `1060002` 及热门点装裤/短裙 |
| **披风 Cape** | `Character/Cape` | 10 | 15 | **必抓透明披风 `1102039`**；优先抓翅膀类（天使翼/恶魔翼/黑龙翼）、围巾类、发光披风 |
| **鞋子 Shoes** | `Character/Shoes` | 8 | 12 | **必抓透明鞋 `1072153`**；其余优先点装鞋/运动鞋/靴子 |
| **手套 Glove** | `Character/Glove` | 4 | 6 | **必抓透明手套 `1082102`** + 经典点装手套 |
| **脸饰/眼饰/耳环** | `Character/Accessory` | 8 | 12 | **必抓透明眼饰 `1022048`、透明耳环 `1032024`**；其余抓腮红、墨镜、创可贴、耳环等点装 |
| **武器 Weapon** | `Character/Weapon` | 10 | 15 | **必抓透明武器（若 v83 存在）**；涵盖经典单手剑/法杖/弓/拳套 + 搞笑/发光点装武器（如棒棒糖、吉他、死神镰刀、枫叶武器等，优先 `cash === true` 与经典枫叶武器） |

---

### 3.5 经典椅子库（核心亮点！目标 18~25 张）
通过 `/api/wz/GMS/83/Item/Install/0301.img` 获取 v83 全部真实椅子 ID：
- **优先抓取经典 079 椅子**（如存在）：`3010000`（休闲椅）、`3010001`（蓝木椅）、`3010002`/`3010003`（绿/蓝海豹靠垫）、`3010004`/`3010005`（黄/红休闲椅）、`3010006`/`3010007`（黄/粉海豹靠垫）、`3010011`（海盗椅）、`3010013`（沙滩椅）、`3010014`（满月椅）、`3010018`（枫叶椅）、`3010025`（枫叶王座）等，并自动从列表补充至 **18~25 张**有效椅子。
- **每张椅子必须验证并提取**：
  - `icon.png`（来自 `item/{id}` 或 `info/icon`）
  - `frames/0.png, 1.png, ...`（来自 `Item/Install/0301.img/0{id}/effect` 下的全部动画帧，支持静态单帧椅与动态多帧发光椅！）
  - `meta.json`：包含 `id`, `name`, `zhName`, `description`, `bodyRelMove: {x, y}`（角色坐姿偏移，若有）, `tamingMob`（若有）, `z`（椅子相对角色的前后层级）, `frames: [{ file, origin: {x, y}, delay }]`

---

### 3.6 经典怪物与五大主城 NPC
1. **经典怪物（目标 8~10 种，供「怪物召唤袋」使用）**：
   - 优先列表：`100100` 绿蜗牛、`100101` 蓝蜗牛、`100102` 红蜗牛、`210100` 绿水灵、`1210100` 漂漂猪、`1210101` 缎带肥肥、`1210102` 花蘑菇、`2110200` 刺蘑菇、`2230101` 僵尸蘑菇、`6130101` 蘑菇王（如某个 ID 在 v83 有偏差，请查证对应真实 ID 并标注）。
   - 每种怪物保存 `meta.json`（含名称、HP 展示值、尺寸参考）以及 `stand.gif`, `move.gif`, `hit1.gif`, `die1.gif`（若某动作不存在则优雅降级复用 `stand.gif` 并在 `meta.json` 标记）。
2. **五大主城 NPC（每城精选 6~10 个代表性 NPC，去重后约 30~40 个）**：
   - 从 5 张地图 `data.json` 的 `npcs` 字段直接提取真实 NPC ID（**优先保留**每城最知名的 NPC，例如射手村的长老斯坦、美发店/整容店 NPC、扭蛋机 NPC、仓库/杂货店 NPC 等）。
   - 保存 `public/assets/npcs/{npcId}/meta.json` 与 `stand.gif`。

---

## 4. 目录结构与 `manifest.json` 规范

```text
public/assets/
├── manifest.json                 # 前端唯一入口索引
├── zmap.json                     # 官方图层 Z 序数组
├── maps/
│   └── {mapId}/
│       ├── map.png               # 整张地图高清 PNG
│       ├── minimap.png           # 小地图 PNG
│       └── data.json             # 清洗后地图结构（footholds, portals, ladders, npcs, bgm, bounds）
├── audio/
│   ├── bgm/
│   │   ├── henesys.mp3           # 或按原曲名命名，由 manifest 统一映射
│   │   ├── ellinia.mp3
│   │   ├── lith_harbor.mp3
│   │   ├── orbis.mp3
│   │   ├── ludibrium.mp3
│   │   ├── cashshop.mp3
│   │   └── title.mp3
│   └── sfx/
│       └── {sfxName}.mp3         # 或 .wav/.ogg
├── character/
│   └── skins/
│       └── {skinId}/
│           ├── skin.json         # 身体+头部各动作帧锚点与图片路径索引
│           └── frames/*.png
├── items/
│   └── {category}/               # hair | face | cap | longcoat | coat | pants | cape | shoes | glove | accessory | weapon
│       └── {itemId}/
│           ├── meta.json         # 裁剪标准化后的帧数据 + origin + mapOffset + z + iconPath
│           ├── icon.png
│           └── frames/*.png
├── chairs/
│   └── {chairId}/
│       ├── meta.json             # 椅子帧、origin、bodyRelMove、delay、z
│       ├── icon.png
│       └── frames/*.png
├── mobs/
│   └── {mobId}/
│       ├── meta.json
│       └── {stand|move|hit1|die1}.gif
└── npcs/
    └── {npcId}/
        ├── meta.json
        └── stand.gif
```

### `public/assets/manifest.json` 顶层结构约定
```json
{
  "version": "GMS-83-079-nostalgia",
  "generatedAt": "ISO-8601 timestamp",
  "zmap": "zmap.json",
  "maps": [
    {
      "id": 100000000,
      "key": "henesys",
      "name": "Henesys",
      "zhName": "射手村",
      "dataPath": "maps/100000000/data.json",
      "imagePath": "maps/100000000/map.png",
      "minimapPath": "maps/100000000/minimap.png",
      "bgmPath": "audio/bgm/henesys.mp3"
    }
  ],
  "audio": {
    "bgm": { "cashshop": "audio/bgm/cashshop.mp3", "title": "audio/bgm/title.mp3" },
    "sfx": { "jump": "audio/sfx/jump.mp3", "...": "..." }
  },
  "skins": [
    { "id": 2000, "name": "Light", "zhName": "白皙", "dataPath": "character/skins/2000/skin.json" }
  ],
  "items": {
    "hair": [ { "id": 30000, "name": "...", "zhName": "...", "gender": "male|female|unisex", "isCash": true, "iconPath": "...", "metaPath": "..." } ],
    "face": [],
    "cap": [],
    "longcoat": [],
    "coat": [],
    "pants": [],
    "cape": [],
    "shoes": [],
    "glove": [],
    "accessory": [],
    "weapon": []
  },
  "chairs": [
    { "id": 3010000, "name": "...", "zhName": "...", "rarity": "common|rare|epic|legendary", "iconPath": "...", "metaPath": "..." }
  ],
  "mobs": [
    { "id": 100100, "name": "Snail", "zhName": "绿蜗牛", "metaPath": "mobs/100100/meta.json" }
  ],
  "npcs": [
    { "id": 1012000, "name": "...", "zhName": "...", "metaPath": "npcs/1012000/meta.json" }
  ]
}
```
*(说明：路径一律使用相对于 `public/assets/` 的相对路径，方便前端任意 base URL 加载。)*

---

## 5. 执行步骤建议（给执行 Agent 的工作流）

1. **Step 1 — 脚手架与小样本冒烟**：先写出 `scripts/fetch-assets.mjs`（含限速队列、重试、缓存、PNG/JSON 校验工具）和 `scripts/verify-assets.mjs`，先用 `--only=maps` 或单物品模式跑通射手村 + 1 个素体 + 1 个发型 + 1 张椅子，确认所有字段结构 100% 符合预期。
2. **Step 2 — WZ 目录扫描与精选清单生成**：遍历 `Character/*` 与 `Item/Install/0301.img`、`Sound/*.img`，自动筛选出目标数量且确定存在于 `GMS/83` 的高质量点装、发型、脸型、椅子与音效清单，固化到 `scripts/asset-catalog.json`（方便后续随时增补单品）。
3. **Step 3 — 分模块全量抓取**：依次抓取 `maps` → `audio` → `skins` → `chairs` → `items` → `mobs` → `npcs`，最后生成 `public/assets/manifest.json`。
4. **Step 4 — 自检与交付**：运行 `node scripts/verify-assets.mjs` 确保零错误通过，并撰写 `docs/ASSET_FETCH_REPORT.md` 提交验收。

---

## 6. 验收标准（主架构师验收 Checklist）

执行方提交后，将按以下 8 条硬指标逐项验收：

1. **自动验收脚本零报错**：`node scripts/verify-assets.mjs` 返回退出码 `0`。
2. **零损坏与零空文件**：`public/assets/` 下不存在 `0 byte` 文件；所有 `.png` 具有合法 PNG 文件头（`\x89PNG`）；所有 `.gif` 具有 `GIF8` 文件头；所有 `.json` 可正常 `JSON.parse`；所有音频文件大于 `1KB` 且格式合法。
3. **五大主城完整达标**：5 张地图（`100000000`, `101000000`, `104000000`, `200000000`, `220000000`）的 `map.png`、`minimap.png`、`data.json` 与对应 5 首 BGM 全部就位，且 `data.json` 中 `footholds` 数量均 > 0。
4. **音频完备**：至少 7 首 BGM（5 主城 + 现金商城 + 登录曲）及 ≥ 5 个核心 SFX 全部离线落盘。
5. **角色素体可拼装**：至少 2 种（目标 3 种）肤色的身体 8 动作 + 头部 `front/back` 帧齐备，每帧均包含 `origin` 与骨骼锚点 `map`（`navel`/`neck`/`brow` 等）以及 `z` 属性，`zmap.json` 完整存在。
6. **外观与椅子数量达标**：
   - 发型 ≥ 20、脸型 ≥ 14（含多表情帧）、帽子 ≥ 12（含透明帽）、套服 ≥ 12、上衣 ≥ 6、下装 ≥ 6、披风 ≥ 10（含透明披风）、鞋 ≥ 8（含透明鞋）、手套 ≥ 4、饰品 ≥ 8、武器 ≥ 10；
   - 椅子 ≥ 18 张，且每张椅子均包含真实可渲染的 `frames/*.png`（**不能只有 `icon.png` 而没有坐姿椅子精灵图！**）。
7. **怪物与 NPC 达标**：经典怪物 ≥ 8 种（含绿蜗牛/绿水灵/花蘑菇/漂漂猪等），代表性 NPC ≥ 20 个。
8. **清单一致性**：`public/assets/manifest.json` 中引用的每一条相对路径在磁盘上 100% 存在，总包体积合理（建议控制在 **35MB ~ 120MB** 之间，避免未裁剪原始巨型 JSON 导致臃肿）。
