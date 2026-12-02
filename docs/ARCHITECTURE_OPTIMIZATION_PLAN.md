# 冒险岛 079 怀旧版 — 架构稳固、自动化护栏与性能优化执行计划

> **文档用途**：将三项核心架构优化建议（状态与存档分离、自动化测试与实测驱动资源治理、纯 TS 固定步长模拟与战斗解耦）整理为**低风险、可分阶段独立交付**的实施蓝图。每一阶段均明确「**目标与背景**」「**具体落点与实现要点**」「**关键避坑点**」「**验收标准**」。  
> **当前基线**：离线素材包约 `5,805` 文件 / `49.25 MB`（7 张地图含 5 主城 + 2 练级图，7 张 `map.png` 解码后合计约 `237 MB` GPU RGBA 显存）；状态管理为单 Store `zustand@5.0.8` + `persist`；物理与攻击时序运行在可变步长渲染循环中；尚无 Vitest / Playwright 自动化测试。  
> **配套文档**：[技术设计](./TECH_DESIGN.md) · [手工测试用例](./UI_INTERACTION_TEST_CASES.md) · [WZ 资源补全计划](./WZ_ASSET_AND_POLISH_PLAN.md) · [性能与显存实测基线](./PERF_BASELINE.md)

---

## 总览：推荐实施顺序与阶段依赖

遵循 **「先止血（最高 ROI）→ 再建护栏与数据基线 → 再动核心循环与资源管道 → 最后按业务演进决定深重构」** 的原则，拆分为四个阶段：

```mermaid
flowchart LR
    P1["阶段一 · P0\n实时状态与存档拆分\n(半天 / 零破坏)"] --> P2["阶段二 · P0~P1\nVitest 护栏 + Playwright 冒烟\n+ 性能/显存基线采集"]
    P2 --> P3A["阶段三 A · P1\n60Hz 固定步长物理\n+ 模拟时钟 + 渲染插值"]
    P2 --> P3B["阶段三 B · P1\n实测驱动资源治理\n(显存卸载 + 预热瘦身 + 按需图集)"]
    P3A --> P4["阶段四 · P2 (按需触发)\n纯 TS 攻击时间轴\n与战斗模拟解耦"]
```

| 阶段 | 优先级 | 核心交付物 | 预计成本 | 风险等级 | 核心收益 |
| :--- | :---: | :--- | :---: | :---: | :--- |
| **阶段一** | **P0** | 拆分 `useGameStore`（持久化）与 `useRuntimeStore`（高频运行态），隔离小地图黄点重渲染 | 小（~10 个文件） | 极低 | 彻底消除 10Hz 同步 `localStorage` 序列化写盘与无谓 React 重渲染 |
| **阶段二** | **P0~P1** | 接入 Vitest + Playwright，固化物理/规则回归基线与冷启动/切图/显存实测指标 | 中 | 极低 | 为后续重构建立自动化安全网，用真实数据替代盲目优化 |
| **阶段三 A** | **P1** | `MapScene` 60Hz 固定步长累加器 + 模拟时钟 + 边沿输入缓冲 + 高刷屏渲染插值 | 小~中 | 低~中 | 兑现 TDD 设计承诺，消除 60Hz/120Hz/卡顿帧下的下跳与斜坡漂移 |
| **阶段三 B** | **P1** | 切图纹理卸载、削减 AI 路人/技能过度预热、并发加载 NPC；视实测数据再评估局部图集 | 中 | 中 | 解决连续切图显存暴涨（~237MB）与冷启动小图请求风暴 |
| **阶段四** | **P2** | 抽离纯 TS 攻击时间轴（4A），按练级玩法深度决定是否拆分怪物模拟层（4B） | 中~大 | 中 | 解除战斗逻辑与 `PaperDollRenderer`/PixiJS 的耦合，实现战斗时序纯单测 |

---

## 阶段一（P0）：实时状态与持久化存档拆分

### 为什么优先做
经核查已锁定的 `zustand@5.0.8` 源码（`node_modules/zustand/esm/middleware.mjs`），`persist` 中间件包装的 `set()` 会在**每一次状态更新时无条件执行** `partialize() → JSON.stringify() → localStorage.setItem()`，即使更新字段已被 `partialize` 排除。

当前 [MapScene.ts](../src/engine/MapScene.ts) 以 10Hz（且无位移守卫）调用 `setPlayerWorldPos`，[MegaphoneBanner.tsx](../src/components/MegaphoneBanner.tsx) 每 1.5s 调用 `pruneMegaphones`，导致即使玩家挂机静止，主线程仍在每秒同步写盘 10 次，同时触发整个 [MiniMap.tsx](../src/components/MiniMap.tsx)（含按钮栏与音量条）10Hz 重渲染。

### 实施方案

1. **拆分为两个职责清晰的 Store**（保持 `localStorage` key `maplestory-079-nostalgia-v1` 及数据结构 100% 不变，老存档零迁移成本）：
   - **持久化存档 Store（保留 `src/store/useGameStore.ts` + `persist`）**：
     - 仅保留需要落盘的字段与动作：`playerName`、`job`、`appearance`、`lastCoatId`、`lastPantsId`、`presets`、`unlockedHairs`、`unlockedFaces`、`unlockedChairs`、`unlockedItems`、`gachaPullCount`、`currentMapId`、`botsEnabled`、`bgmVolume`、`sfxVolume`、`muted`。
   - **纯内存运行态 Store（新增 `src/store/useRuntimeStore.ts`，无 `persist`）**：
     - 承接所有高频/临时/UI 状态：`manifest`、`assetsReady`、`assetsError`、`currentMapBounds`、`playerWorldPos`、`isSitting`、`sitToggleSignal`、`expression`、`expressionUntil`、`activeModal`、`hudHidden`、`debugFootholds`、`mobSpawnSignal`、`bossSpawnSignal`、`mobClearSignal`、`activeMobCount`、`megaphones`。
2. **处理两处跨 Store 联动**：
   - `useGameStore` 中的 `equipItem` 与 `applyTransparentSet` 需要读取 `manifest` 做兜底校验：改为读取 `useRuntimeStore.getState().manifest`（或通过入参传入）。
   - `setCurrentMapId` 原逻辑会同时重置 `isSitting: false`：拆分后在 `setCurrentMapId` 内同步调用 `useRuntimeStore.getState().setSitting(false)`（或在 `MapScene.loadMap` 入口兜底重置），确保切图自动起身行为不变。
3. **顺手落地的两项低成本高收益增强**：
   - **位移变化守卫**：[MapScene.ts](../src/engine/MapScene.ts) 同步 `playerWorldPos` 前比较上一次同步值（`|dx| > 0.5 || |dy| > 0.5`），角色静止/坐椅子时 0 次写入。
   - **隔离小地图黄点组件**：在 [MiniMap.tsx](../src/components/MiniMap.tsx) 中将黄点拆为独立 `<MiniMapDot />`，仅该组件订阅 `playerWorldPos`，避免切城按钮和右上角工具栏随移动高频重渲染。
   - **拆分引擎订阅**：[MapScene.ts](../src/engine/MapScene.ts) 分别订阅两个 Store（或引入 `subscribeWithSelector`），避免 `playerWorldPos` 10Hz 更新唤醒地图/外观/音量检查逻辑。

### 涉及文件清单
- `src/store/useGameStore.ts`、`src/store/useRuntimeStore.ts`（新增）
- `src/engine/MapScene.ts`、`src/App.tsx`
- `src/components/{MiniMap,ClassicHud,CashShopModal,SalonModal,GachaModal,MegaphoneBanner,WorldMapModal}.tsx`

### 验收标准
- [x] `npm run typecheck` 与 `npm run build` 通过。
- [x] 拦截 `Storage.prototype.setItem` 验证：角色行走、跳跃、挂机 10 秒、弹窗开关、发全服喇叭期间，`localStorage.setItem` 调用次数为 **0**。
- [x] 执行换装、保存预设、解锁发型/椅子、切地图、改音量时，`localStorage.setItem` 仅触发对应次数，刷新页面后恢复完全一致。
- [x] 旧存档（已存在的 `maplestory-079-nostalgia-v1`）无需清空即可正常加载。

---

## 阶段二（P0~P1）：补齐自动化测试与实测性能基线

### 为什么在重构物理和资源前做
1. **为阶段三 A 建立行为回归基线**：先用现有 60fps 下的物理表现固定单元测试用例，后续改固定步长时可以精确对比是否有手感偏移。
2. **为阶段三 B 建立量化决策依据**：拿到真实的冷启动请求数、切图耗时、连续切图后纹理数和内存占用，再决定治理优先级，避免盲目打包 5,800 个文件做吃力不讨好的图集改造。

### 实施方案

#### 2A. Vitest 单元测试（纯 TypeScript 逻辑，零 Pixi Mock）
- 安装 `vitest`，在 `package.json` 增加 `test:unit` 脚本。
- 首期覆盖三块已经纯 TS 化的核心模块：
  1. **物理与碰撞（[FootholdPhysics.ts](../src/engine/FootholdPhysics.ts)）**：
     - 平地加速/减速与边界钳制；
     - 斜坡行走跨 `prev/next` 接缝贴地与断崖下落；
     - 空中上升穿透上层平台、下落命中上表面落地；
     - `↓ + 跳` 下跳（下方有平台时触发 `dropThroughUntil`，最底层不穿透）；
     - 梯子/绳索吸附、上下爬行、登顶落台、爬底脱离、方向+跳脱离及 `ladderCooldownUntil`；
     - 飞侠二段跳单次滞空限 1 次、落地重置；掉出地图边界安全保底。
     - **回归基线快照**：记录标准 60Hz 输入脚本下的关键位置与状态，留作阶段三 A 对照。
  2. **武器框架（[WeaponFramework.ts](../src/engine/WeaponFramework.ts)）**：
     - 各类 `weaponType` / `subCategory` / 帧结构回退推断；`stand1/stand2` 与 `walk1/walk2` 兼容回退；`getStrikeFrameIndex`、`canShowShield`、`attackSpeedToScale`。
  3. **存档与状态规则（`useGameStore.ts` + `useRuntimeStore.ts`）**：
     - 套服（`longcoat`）与上下装（`coat`/`pants`）互斥及恢复上次穿搭；一键透明装；8 槽位衣柜上限与空名防重名；解锁去重；原版色号发型与染发色键同步；
     - **持久化隔离断言**：修改 `useRuntimeStore` 任意字段不触发 `localStorage.setItem`。

#### 2B. Playwright E2E 冒烟 + 性能/内存基线脚本
- 安装 `@playwright/test`，在 `package.json` 增加 `test:e2e` 与 `test:perf` 脚本。
- Playwright 配置启用 `vite preview`（生产构建产物，指标贴近真实发布）与无头 Chromium WebGL 软渲染参数（`--use-gl=angle --use-angle=swiftshader`）。
- **P0 冒烟套件**（直接自动化 [UI_INTERACTION_TEST_CASES.md](./UI_INTERACTION_TEST_CASES.md) 的「首轮路线」）：
  1. **冷启动进城（HUD-01）**：页面加载完成、Canvas 存在、无 `pageerror` / `console.error` / HTTP 404，射手村 HUD 与小地图就绪。
  2. **商城换装与按键隔离（SHOP-02 + HUD-04）**：打开商城切换装备/透明装/保存衣柜预设，弹窗开启期间按方向键与快捷键不穿透触发角色移动或 HUD 隐藏，关闭后恢复正常。
  3. **多城切图与竞态保护（MAP-01 + MAP-02）**：依次切换地图及快速连点多座主城，校验最终停留目标地图、坐姿重置、无报错。
  4. **刷新恢复存档（SAVE-01）**：改名/换装/切城/调音量后执行 `page.reload()`，校验所有持久化状态完整恢复。
- **自动化性能基线采集脚本（输出基线报告至 `docs/PERF_BASELINE.md` 或终端 JSON）**：
  - **冷启动指标**：首次进射手村的总 HTTP 请求数、传输总字节数、按目录（`maps`/`items`/`character`/`effects`/`npcs`/`audio`）拆分的请求数、首图可交互耗时。
  - **切图指标**：依次遍历 7 张地图的冷切图耗时 vs 二次热切图耗时。
  - **内存与纹理指标**：连续切完 7 张图 + 打开商城/沙龙后的 JS 堆内存（CDP `JSHeapUsedSize`）、`AssetLoader` 缓存条目数（`textureCache`/`gifCache`/`jsonCache`）及估算 GPU RGBA 显存占用（可提供仅开发/测试模式可读的只读诊断统计方法）。

### 验收标准
- [x] `npm run test:unit` 全量通过，物理/武器/Store 核心规则覆盖完整。
- [x] `npm run test:e2e` 在无头 Chromium 下稳定通过（连续跑 3 次 0 flake）。
- [x] 产出阶段二基线数据表，明确冷启动请求数、切图耗时、连续切图后纹理/内存数字（见 [PERF_BASELINE.md](./PERF_BASELINE.md)）。

---

## 阶段三 A（P1）：物理 60 Hz 固定步长与模拟时钟

### 目标与边界
先把**移动与物理层**彻底切换到确定性 60Hz 固定步长，兑现 TDD 设计并解决不同刷新率（30Hz / 60Hz / 120Hz ProMotion / 144Hz）的物理一致性；**暂不在此步重写纸娃娃和怪物渲染层**，保持变更可控。

### 实施方案

1. **模拟时钟替代墙钟 `performance.now()`**：
   - 在 `MapScene` 维护单调递增的模拟时钟 `simTimeMs`（每个固定物理步累加 `FIXED_DT_MS = 1000 / 60`）。
   - `FootholdWorld.stepBody(body, input, FIXED_DT_SEC, simTimeMs)` 全部基于 `simTimeMs` 计算 `dropThroughUntil`、`ladderCooldownUntil`，消除页面切后台/卡顿导致的冷却时钟漂移。
2. **固定步长累加器（Fixed Timestep Accumulator）**：
   - `frameMs = Math.min(50, ticker.deltaMS)` 累加至 `physicsAccumulatorMs`。
   - 设置单帧最大追帧上限 `MAX_SUBSTEPS = 4`，防止极端掉帧时的死亡螺旋。
   - 将玩家、AI 路人、怪物及掉落物的物理步进统一放入固定步循环。
3. **高刷屏两大关键避坑实现**：
   - **边沿输入缓冲**：`InputManager` 捕获的瞬时按键（`jumpJustPressed`、`attackJustPressed`、`skillJustPressed`、`teleportJustPressed`、`portalJustPressed`、`sitJustPressed`）挂起在待消费队列中，**只在真正执行至少 1 个固定物理步时，在第 1 个子步消费并清空**；确保 120Hz/144Hz 下的 0-substep 渲染帧绝不吞键，多子步追帧绝不重复触发。
   - **渲染插值（Interpolation）**：每个固定步开始前记录 `prevBodyPos = { x, y }`，渲染玩家位置时按 `alpha = physicsAccumulatorMs / FIXED_DT_MS` 线性插值 `lerp(prev, curr, alpha)`；发生切图、同图传送门、法师瞬移时同步重置 `prev = curr` 避免飞屏拖影。
4. **帧率无关的阻尼系数**：
   - 顺手将相机跟随与梯子横向吸附平滑公式从 `dt * k` 改为 `1 - Math.exp(-k * dt)`，保证 60Hz 与 120Hz 镜头手感一致。

### 验收标准
- [x] 阶段二 Vitest 物理基线用例全部通过。
- [x] 新增**跨刷新率一致性单测**：将完全相同的按键序列分别以 `30Hz`、`60Hz`、`120Hz`、`144Hz` 的帧间隔喂给固定步进器，断言下跳落地、斜坡行走、跳跃最高点与最终坐标完全一致（误差为 0）。
- [x] 120Hz 屏幕（或浏览器模拟）实测行走/跳跃无 60Hz 锯齿抖动感，瞬移/进门无拉丝残影（通过 `FixedStepController` 渲染插值与 `prevPlayerPos` 重置保障）。

---

## 阶段三 B（P1）：实测驱动的资源治理（先卸载与瘦身，再定图集）

### 指导原则
**严格以阶段二 B 的实测基线为依据**，按「改动小、收益大」的顺序推进，避免在没有证据时盲目把 4,800+ 件装备散图全部重构成图集。

### 实施方案（按优先级阶梯推进）

#### 3B-1. 切图纹理卸载与单源缓存管理（最高显存收益）
- **现状问题**：[AssetLoader.ts](../src/engine/AssetLoader.ts) 维护独立 `textureCache` / `gifCache`，且与 PixiJS `Assets` 内置缓存双写但永不释放；7 张 `map.png` 合计占约 **237 MB GPU RGBA 显存**。
- **落点改造**：
  - 梳理 `AssetLoader` 的纹理生命周期归属，引入按资产分组（如 `map:<mapId>` 对应的 `map.png` 与 `maps/backs/*`）的引用计数或最近使用（LRU，保留当前图 + 可选 1 张上一张图）淘汰机制。
  - 卸载时统一走 `Assets.unload(url)` 并同步从 `AssetLoader.textureCache` 移除（绝不同步出现「Pixi 已销毁但自定义 Map 仍缓存悬空纹理」）。
  - 利用 `mapLoadVersion` 竞态守卫，仅在新地图渲染就绪且版本号未过时后释放旧图专属纹理；保留跨图共享的背景块（通过引用计数避免误卸）。

#### 3B-2. 削减冷启动请求风暴（最高首屏收益）
- **现状问题**：进图瞬间 5 个 AI 路人各自调用 [PaperDollRenderer.ts](../src/engine/PaperDollRenderer.ts) 的 `prewarmCorePoseTextures()`，把路人永远不用的 12 种攻击姿态、趴刺、爬梯帧和刀光残影全部预热；[SkillEffectSystem.ts](../src/engine/SkillEffectSystem.ts) 启动即预热全 5 职业约 92 张技能 PNG；[MapScene.ts](../src/engine/MapScene.ts) 的 `buildTownNpcs` 串行 `for ... await` 加载 NPC。
- **落点改造**：
  - `PaperDollRenderer` 增加 `prewarmProfile: 'player' | 'bot' | 'preview'`：
    - `'bot'` 仅预热 `stand1`/`walk1`/`jump`/`sit`（及当前所坐椅子），彻底砍掉路人攻击/爬梯/残影预热请求；
    - `'preview'` 按需加载当前选中姿态。
  - `SkillEffectSystem` 改为仅预热**当前职业**的技能帧（或切职业时按需预热 / `requestIdleCallback` 空闲预热）。
  - `MapScene.buildTownNpcs` 改为受控并发加载（如并发度 4~6），显著缩短城镇 NPC 全部现身耗时。

#### 3B-3. 局部纹理图集（条件触发项 — 仅当实测仍存在瓶颈时启动）
- **触发门槛**（完成 3B-1 与 3B-2 后重跑 `test:perf` 判定）：
  - 若冷启动请求数仍超过目标阈值（例如 > 150 个小文件请求）或在弱网/远端静态托管场景下小图 RTT 成为明显瓶颈，再启动图集化。
- **范围约束**：
  - **优先小而高复用、结构自洽的集合**：`effects/basic`（伤害数字 40+ 张 + 受击火花）、`effects/skills`（技能帧）、`character/skins`（3 套皮肤基础帧）。
  - **暂不打包 `items/*`（4,800+ 文件）**：装扮强按需访问、单次只穿 10 件左右，打包整库收益低且会大面积牵动 `fetch-assets.mjs`、`verify-assets.mjs` 与换装逻辑。

### 验收标准
- [x] 重跑 `npm run test:perf`，记录优化前后对比数据（冷启动请求数、首图耗时、连续切 7 张图后的活跃纹理数与显存估算，见 [PERF_BASELINE.md](./PERF_BASELINE.md)）。
- [x] 连续往返切完 7 张图 2 轮，活跃地图级大纹理数量稳定在 `<= 2` 张，无 WebGL 上下文丢失或黑块（对应 `SHOP-07` 与切图稳定性）。
- [x] `npm run assets:verify` 与 `npm run test:e2e` 全量通过。

---

## 阶段四（P2 · 按玩法演进触发）：纯 TS 攻击时间轴与战斗模拟解耦

### 触发条件
当项目确定继续扩展**野外练级地图、多职业连招/冷却/Buff 或更复杂的怪物战斗 AI** 时启动；若仅保持轻度主城召唤袋体验，停在阶段三已足够干净。

### 实施方案（分两步渐进拆离）

#### 4A. 抽离纯 TS `AttackTimeline`（推荐优先）
- 新建 `src/engine/sim/AttackTimeline.ts`（零 PixiJS 导入）：
  - 输入：`ResolvedWeaponProfile` + 当前 `skinData.body[pose]` 各帧 `delay` 配置（保留现有动画数据作为唯一配置源，不手写两份时长表）。
  - 驱动：挂入阶段三 A 的 60Hz 固定步长循环，按 `simTimeMs` / `FIXED_DT_MS` 推进帧索引。
  - 输出：发出结构化事件流 `{ type: 'attackStart' | 'strike' | 'attackEnd', pose, profile, isSkill, job }`。
- `MapScene` 消费 `strike` 事件触发伤害判定、投射物、音效与技能特效；`PaperDollRenderer` 退化为纯视觉播放器（商城/沙龙预览的 `previewAttackCycle` 保持独立不受影响）。

#### 4B. 按需拆分 `MobSimulation` 与 `MobRenderer`
- 若后续需要给怪物加巡逻范围、仇恨、受击无敌帧、经验/掉落表等规则：
  - 将 `MobSpawnerSystem` 拆为纯 TS `MobSimulation`（管理实体位置、HP、击退、掉落物物理与拾取判定）和 Pixi 视图层 `MobRenderer`；
  - 将 `die1` 动画时长固化进怪物 `meta.json`（由 `verify-assets.mjs` 校验），解除对 Pixi `GifSource.duration` 的反向依赖。

### 验收标准
- [x] `AttackTimeline`（4A）可在 Vitest 中零 Mock 直接运行（4B `MobSimulation` 按触发条件暂缓）。
- [x] 新增跨刷新率攻击时序测试：30Hz/60Hz/120Hz 下普攻、趴刺、职业技能的出招帧（`strikeFrame`）与冷却触发时刻完全一致。
- [x] 商城/沙龙试衣间攻击预览、主城及练级图打怪表现与音效零回归。

---

## 执行 Checklist（按顺序勾选）

- [x] **阶段一（P0）**：拆分 `useGameStore` / `useRuntimeStore` + 位移守卫 + `<MiniMapDot />`
- [x] **阶段二（P0~P1）**：接入 Vitest 单元回归基线 + Playwright P0 冒烟 + 性能/显存基线采集（[PERF_BASELINE.md](./PERF_BASELINE.md)）
- [x] **阶段三 A（P1）**：60Hz 固定步长物理循环 + 模拟时钟 + 边沿输入缓冲 + 高刷屏渲染插值
- [x] **阶段三 B（P1）**：地图纹理卸载 + 削减 Bot/技能冷启动预热 + NPC 并发加载（实测已大幅降压，3B-3 局部图集按阈值记录决策暂不启用）
- [x] **阶段四（P2 · 按需）**：纯 TS 攻击时间轴 `AttackTimeline`（4A 已落地；4B `MobSimulation` 按业务演进按需触发）
