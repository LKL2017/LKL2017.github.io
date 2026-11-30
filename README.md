# 冒险岛 079 怀旧漫步版 · MapleStory 079 Nostalgia

> 基于 `GMS v83`（等价国服 079 大巨变前时代）**100% 离线原版素材包**构建的 Web 端怀旧沙盒。  
> 核心体验：听原版 BGM 逛五大主城、现金商城零氪换装、皇家美发整形与 8 色染发、经典椅子挂机、百宝箱扭蛋、AI 怀旧挂机路人、轻度职业位移特效与主城「怪物召唤袋」。

---

## 1. 快速上手（Quick Start）

### 环境要求
- Node.js **18+**（当前验证环境：Node v24）
- 现代浏览器（支持 WebGL，macOS / Windows 均可）

### 常用命令
```bash
# 安装依赖
npm install

# 启动本地开发服务器（默认 http://localhost:5173，100% 离线零外网请求）
npm run dev

# TypeScript 严格类型检查
npm run typecheck

# 生产构建（输出到 dist/）
npm run build

# 校验 public/assets/ 离线资源包完整性（PNG CRC32 / GIF / MP3 / 锚点 / 清单双向一致）
npm run assets:verify

# （可选）按模块增量更新/重抓离线素材（支持断点续传）
npm run assets:fetch -- --only=maps,audio
npm run assets:fetch -- --only=skins
npm run assets:fetch -- --only=items
npm run assets:fetch -- --only=chairs
```

---

## 2. 当前已实现功能清单

| 模块 | 当前状态 | 关键入口文件 |
| :--- | :---: | :--- |
| **五大主城高清漫游 & 079 物理手感**（射手村、魔法密林、明珠港、天空之城、玩具城；斜坡 Footholds、跳台、下跳、爬梯/爬绳、传送门、瞬移石） | ✅ 已完成 | `src/engine/MapScene.ts`<br>`src/engine/FootholdPhysics.ts` |
| **本地 60fps 纸娃娃骨骼渲染**（3 套肤色 + 11 品类 136 件点装/发型/多表情脸型 + 透明装防遮挡 + 8 色染发 + F1~F7 表情与自动眨眼） | ✅ 已完成 | `src/engine/PaperDollRenderer.ts`<br>`src/engine/AssetLoader.ts` |
| **现金商城 + 实时试衣间 + 8 槽位穿搭衣柜**（进商城自动 Crossfade 切换商城 BGM，全零氪试穿，一键透明套，`localStorage` 持久化） | ✅ 已完成 | `src/components/CashShopModal.tsx`<br>`src/engine/PreviewScene.ts` |
| **美发整形沙龙**（自选发型/脸型 + 皇家随机盲盒券 + 8 色染发 + 3 肤色 + 已解锁图鉴） | ✅ 已完成 | `src/components/SalonModal.tsx` |
| **经典椅子挂机（24 张）**（休闲木椅、蓝木椅、绿/蓝/黄/粉/灰/白海豹靠垫、枫叶纪念椅、巨型品克缤靠垫、粉色海滩遮阳伞等） | ✅ 已完成 | `src/engine/PaperDollRenderer.ts`<br>`public/assets/chairs/` |
| **百宝箱扭蛋机 & 复古全服祝贺喇叭**（单抽/十连抽、稀有度分级、史诗/传说触发顶部蓝/红/金全服喇叭广播） | ✅ 已完成 | `src/components/GachaModal.tsx`<br>`src/components/MegaphoneBanner.tsx` |
| **AI 怀旧路人系统（人气模式）**（每城 5 名随机 079 穿搭路人，60% 坐椅子挂机 + 40% 漫步跳台 + 怀旧聊天气泡 + 玩家换装/坐下趣味互动，可一键开关） | ✅ 已完成 | `src/engine/NostalgiaBotSystem.ts` |
| **主城「怪物召唤袋」& 5 职业轻度特效**（召唤 10 种经典怪与蘑菇王、击退与复古暴击伤害飘字、掉金币/枫叶 `Z` 键拾取、飞侠二段跳/法师瞬移/职业观赏特效） | ✅ 已完成 | `src/engine/MobSpawnerSystem.ts`<br>`src/engine/SkillEffectSystem.ts` |
| **老玩家键位 + macOS 专项兼容**（物理 `e.code` 识别、`Space/Alt` 跳、`X/Ctrl` 攻、`1~7/F1~F7` 表情、`H` 拍照隐藏 HUD、`\` 显示 Foothold 调试线） | ✅ 已完成 | `src/engine/InputManager.ts` |
| **可点击原版动画 NPC（24 个）**（点击 Gachapon 打开扭蛋、点击 Cody/Nana 打开美发屋、点击 Spinel/Cassandra 打开商城） | ✅ 已完成 | `src/engine/MapScene.ts` |
| **离线资源抓取与全自动验收管线**（2,457 文件 / 33.26 MB，0 错误通过） | ✅ 已完成 | `scripts/fetch-assets.mjs`<br>`scripts/verify-assets.mjs` |

---

## 3. 代码目录与架构导览

```text
maplestory/
├── docs/
│   ├── TECH_DESIGN.md            # 完整技术设计文档
│   ├── ASSET_FETCH_PLAN.md       # 离线资源抓取规范与验收标准
│   └── ASSET_FETCH_REPORT.md     # 离线资源实测落盘与坐标报告
├── scripts/
│   ├── fetch-assets.mjs          # GMS/83 离线抓取、音频解码、PNG/GIF 裁剪与清单生成
│   └── verify-assets.mjs         # 严格二进制/结构/锚点/清单双向验收脚本
├── public/assets/                # 100% 离线资源包（2,457 文件，约 33.3 MB）
│   ├── manifest.json             # 前端唯一总索引
│   ├── zmap.json                 # 官方 151 层纸娃娃 Z 序表（底→顶递增）
│   ├── maps/{mapId}/             # map.png + minimap.png + data.json
│   ├── audio/{bgm,sfx}/          # 7 首标准 MP3 BGM + 8 个核心 MP3 SFX
│   ├── character/skins/{id}/     # 3 套素体（2000/2001/2003）骨骼帧与 PNG
│   ├── items/{category}/{id}/    # 11 品类 136 件外观（icon.png + frames/ + meta.json）
│   ├── chairs/{id}/              # 24 张椅子（icon.png + frames/ + meta.json）
│   ├── mobs/{id}/                # 10 种经典怪物动画 GIF
│   └── npcs/{id}/                # 24 个主城 NPC 动画 GIF
└── src/
    ├── types/
    │   ├── assets.ts             # 离线资源 JSON 类型定义
    │   └── game.ts               # 角色穿搭、衣柜预设、职业、染发、表情常量
    ├── store/
    │   └── useGameStore.ts       # Zustand 状态 + localStorage 持久化（唯一状态源）
    ├── engine/                   # 纯 PixiJS v8 渲染与仿真层（与 React 解耦）
    │   ├── AssetLoader.ts        # manifest/zmap 加载、Texture/GifSource 缓存
    │   ├── AudioManager.ts       # BGM 淡入淡出 Crossfade + SFX 播放
    │   ├── InputManager.ts       # 物理键码输入管理 + macOS 适配
    │   ├── FootholdPhysics.ts    # Foothold 斜坡链表物理、跳跃、下跳、爬梯绳
    │   ├── PaperDollRenderer.ts  # WZ 骨骼锚点合成、zmap 排序、8 色染发、椅子、表情
    │   ├── NostalgiaBotSystem.ts # AI 怀旧路人状态机与聊天气泡
    │   ├── MobSpawnerSystem.ts   # 主城怪物召唤袋、受击/伤害飘字/掉落与 Z 拾取
    │   ├── SkillEffectSystem.ts  # 5 职业轻量位移与观赏粒子特效
    │   ├── MapScene.ts           # 主画布总控（相机/地图/NPC/玩家/Bot/怪/调试线）
    │   └── PreviewScene.ts       # 商城与美发沙龙专用独立迷你试衣画布
    ├── components/               # 079 复古像素风 React UI 浮层
    │   ├── AvatarPreviewBox.tsx  # 试衣间控制条（站立/走/跳/坐/攻/转身/表情）
    │   ├── ClassicHud.tsx        # 底部复古 HUD（改名/切职业/功能入口/表情条）
    │   ├── MiniMap.tsx           # 左上角小地图 + 五城一键瞬移 + 右上角功能/音量条
    │   ├── CashShopModal.tsx     # 现金商城 + 透明套 + 8 槽衣柜预设
    │   ├── SalonModal.tsx        # 美发整形屋 + 皇家盲盒 + 8 色染发 + 肤色
    │   ├── GachaModal.tsx        # 百宝箱扭蛋机 + 收集进度
    │   └── MegaphoneBanner.tsx   # 顶部复古全服祝贺喇叭横幅
    ├── styles/classic079.css     # 079 经典蓝橙斜角窗体样式
    ├── App.tsx                   # 应用入口：加载 manifest -> 挂载 MapScene -> 渲染 UI
    └── main.tsx
```

### 架构数据流
- **React UI → Store → Engine**：UI 弹窗（商城/美发屋/扭蛋机/HUD）只调用 `useGameStore` 的 action；`MapScene` 通过 `useGameStore.subscribe` 监听状态变化并即时驱动 PixiJS 场景，避免 60fps 帧循环触发 React 重渲染。
- **单渲染器多处复用**：玩家本体、AI 路人、商城/美发沙龙动态试衣间全部共用 `PaperDollRenderer` 与 `AssetLoader` 共享纹理缓存。

---

## 4. 常见开发与修改指南（交接速查）

### 4.1 增补更多点装 / 发型 / 脸型 / 椅子
1. 打开 `scripts/fetch-assets.mjs`：
   - 服装/发型/脸型：在 `ITEM_CONFIGS` 中调大对应品类的 `target` 数量，或在 `priority` 数组前加入想要的 `GMS/83` 物品 ID；如需中文名，在 `ZH_ITEM_OVERRIDES` 中补映射。
   - 椅子：在 `CHAIR_CANDIDATES` / `CHAIR_EN_NAMES` / `ZH_ITEM_OVERRIDES` 中增补，并调大 `fetchChairs` 中的 `target`。
2. 运行增量抓取（已存在文件会自动跳过）：
   ```bash
   npm run assets:fetch -- --only=items
   # 或
   npm run assets:fetch -- --only=chairs
   ```
3. 务必执行校验确保无损坏或孤立文件：
   ```bash
   npm run assets:verify
   ```

### 4.2 校准某张地图的地面/平台对齐
1. 运行 `npm run dev`，进入目标主城后按键盘 **`\`**（反斜杠）开启 **Foothold 调试线框**（绿线 = 平台碰撞面，黄线 = 梯子/绳索）。
2. 如果发现人物脚底相对背景草地/石板偏上或偏下，直接微调 `public/assets/maps/{mapId}/data.json` 中的 `bounds.originX` / `bounds.originY`（`originY` 变小 = 角色与平台整体上移；变大 = 下移），刷新即可生效。
3. 同步更新 `scripts/fetch-assets.mjs` 以便下次重抓保持一致。

### 4.3 调整纸娃娃某部件的层级或锚点
- **图层先后顺序**：在 `src/engine/AssetLoader.ts` 中读取 `public/assets/zmap.json` 并按 **`idx + 1` 正向递增**（值越大越靠上层）。
- **骨骼级联挂载**：在 `src/engine/PaperDollRenderer.ts` 的 `rebuildSprites()` 中修改 `equipAnchorBySlot` 或 `pushPart()` 的偏移计算。
- **8 色染发色盘**：修改 `src/engine/PaperDollRenderer.ts` 顶部的 `HAIR_DYE_TINTS` 与 `src/types/game.ts` 中的 `HAIR_COLORS`。

### 4.4 自定义 AI 怀旧路人（数量、台词、昵称）
- 全部集中在 `src/engine/NostalgiaBotSystem.ts`：
  - `RETRO_BOT_NAMES`：路人复古网名池
  - `AMBIENT_LINES` / `REACTIVE_SIT_LINES` / `REACTIVE_OUTFIT_LINES`：随机聊天气泡与玩家互动台词
  - `spawnForMap()` 中的 `count = 5` 与 `archetype` 比例（默认 3 个坐椅挂机 + 2 个漫步逛街）。

### 4.5 修改键位或扩展职业技能
- **键位**：编辑 `src/engine/InputManager.ts`（统一使用物理键码 `e.code`，兼容 macOS）。
- **职业与技能**：编辑 `src/types/game.ts` 中的 `JOB_META`、特效渲染 `src/engine/SkillEffectSystem.ts` 与触发逻辑 `src/engine/MapScene.ts`（`onTick`）。

---

## 5. 关键踩坑记录（请务必阅读）

1. **`zmap.json` 是底→顶正向排序，切勿反转！**  
   `maplestory.io` 导出的 `zmap.json` 中 `backHair(61) < body(74) < mailChest(84) < head(105) < face(108) < hair(116) < hairOverHead(120)`。若反转会导致脸型、前发、衣服全部被头和身体遮挡。
2. **`PreviewScene.destroy()` 禁止传 `releaseGlobalResources: true`**  
   商城/美发屋弹窗关闭时会销毁 `PreviewScene`；如果传了 `releaseGlobalResources: true` 或 `texture: true`，会把主场景 `MapScene` 正在复用的共享纹理一并清掉导致主画面黑块。当前实现已安全隔离。
3. **`maplestory.io` 上游接口已知坑点（均已在 `fetch-assets.mjs` 中绕过）**  
   - 严禁调用 `/api/character/...`、`/item/list`、`/wz/export/...` 及任意 WZ `/z`、`/map` 目录节点（上游超时或报 `maple-store` 500）。
   - `/map/{id}/render` 与 `/mob|npc/{id}/render/...` 返回的 PNG / GIF 尾部会被上游拼接 JSON 元数据，必须走 `sanitizePng()` / `sanitizeGif()` 裁剪至 `IEND` / `0x3B`，否则过不了严格校验。
   - `/api/wz/audio/...` 返回带 82 字节 `WzSoundProperty` 专有头的音频流，必须走 `decodeWzAudio()` 剥离头并裁剪帧尾才成为浏览器与校验器认可的标准 MP3。
   - Node `fetch`（`undici`）在已收到响应头但 chunked 流卡死时 `AbortSignal.timeout` 可能失效，因此 `fetchWithRetry` 统一使用了 `Promise.race` 硬墙钟超时 + `AbortController`。
4. **6 件透明点装的原版 `frameBooks` 为空**  
   `1002186 / 1102039 / 1072153 / 1082102 / 1022048 / 1032024` 原版无绘制帧，抓取脚本自动写入 1×1 透明 PNG 帧以保留图标并通过 `verify-assets.mjs`。
5. **地图 `originY` 相对 `miniMap.centerY` 存在 152px 裁切偏移**  
   `maplestory.io` 渲染整图时会裁掉 `minimap` 顶部约 152px 留白，五城 `data.json` 已统一校准为 `centerY - 152`。

---

## 6. 已知可优化项（供后续接力参考）

- **单品中文名补全**：目前精选核心点装、五城、怪物与 24 张椅子已内置中文名，其余从 `GMS/83` 拉取的服装/武器暂保留英文原名，后续可在 `ZH_ITEM_OVERRIDES` 或离线词典中继续汉化。
- **部分经典椅子高清坐姿图**：24 张椅子中 9 张使用原版高分辨率 WZ `effect` 精灵图（含多帧动画），其余 15 张（因上游 WZ `effect/0` 未缓存）暂使用原版 `GMS/83` `iconRaw` 精灵图；若后续拿到本地 `.wz` 客户端，可通过 `WzComparerR2` 替换为全套多帧 `effect` 图。
- **进一步打磨方向**：
  - 商城/沙龙增加按关键词搜索、性别筛选与「一键脱光/重置默认」；
  - 扩充武器持握姿态（如 `stand2` / `walk2` 适配双手武器与法杖）及个别装备锚点微调；
  - 增加自发头顶聊天气泡输入框、BGM 点歌台与截图导出 PNG 按钮。
