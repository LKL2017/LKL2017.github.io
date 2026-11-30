# 冒险岛 079 怀旧漫步版 — 技术设计文档（TDD）

> **版本定位**：基于 `GMS v83`（等价国服 079 大巨变前时代）100% 离线资源包的 Web 端怀旧沙盒。  
> **核心体验**：五大经典主城听原版 BGM 逛街 + 现金商城零氪纸娃娃换装 + 皇家美发整形与 8 色染发 + 经典椅子挂机 + 百宝箱扭蛋 + AI 怀旧路人氛围 + 轻量级职业切换与主城「怪物召唤袋」。  
> **配套资源规范**：见 [docs/ASSET_FETCH_PLAN.md](./ASSET_FETCH_PLAN.md)

---

## 1. 总体技术架构

### 1.1 技术栈
| 层级 | 选型 | 选型理由 |
| :--- | :--- | :--- |
| **构建与框架** | `Vite + React 19 + TypeScript` | 开发调试极快，UI 组件化清晰，适合还原 079 复杂多弹窗复古界面 |
| **2D 游戏渲染** | `PixiJS v8`（WebGL） | 高性能渲染 7000px+ 整图卷轴、多层纸娃娃骨骼、粒子光效、实时染发滤镜 |
| **状态与存档** | `Zustand` + `localStorage` | 轻量响应式状态管理，天然支持游戏引擎订阅与自动持久化 |
| **音频引擎** | 原生 `HTMLAudioElement` / `Web Audio API` | 零依赖实现 BGM 切图/进商城平滑淡入淡出（Crossfade）与多通道 SFX 并发 |

### 1.2 核心架构分层（引擎与 UI 解耦）
- **渲染与仿真层 (`src/engine/`)**：纯 TypeScript + PixiJS，持有固定步长物理循环与场景图，不直接依赖 React 渲染周期，避免 60fps 下的 React 重渲染卡顿。
- **状态桥接层 (`src/store/useGameStore.ts`)**：作为唯一真相来源（Single Source of Truth），UI 修改穿搭/发型/椅子/地图/人气模式后，引擎通过 Zustand `subscribe` 瞬时同步画面。
- **复古 UI 层 (`src/components/`)**：覆盖在 Canvas 之上的 079 经典像素风浮层（底部 HUD、小地图、现金商城、美发沙龙、扭蛋机、全服喇叭滚动条）。

---

## 2. 资源加载与坐标系统设计

### 2.1 离线资源加载器 (`AssetLoader.ts`)
- 启动时仅加载 `public/assets/manifest.json` 与 `public/assets/zmap.json`（极轻量，毫秒级进入主界面）。
- **按需懒加载 + 内存缓存 (`TextureCache` / `JsonCache`)**：
  - 切地图时仅加载当前地图的 `map.png`、`data.json` 与对应 BGM；
  - 换装/生成 AI 路人时按 `itemId` 加载对应 `meta.json` 与帧纹理，并全局缓存复用（同一件衣服被玩家和 3 个 AI 路人同时穿戴时只占一份显存）。
- **容错降级**：若个别资源缺失或某姿态缺帧，自动回退到 `default` / `stand1` 帧，绝不白屏或抛未捕获异常。

### 2.2 地图世界坐标 ↔ 画布像素坐标对齐
每张主城的 `data.json` 提供 `miniMapMeta`（`centerX`, `centerY`, `width`, `height`）以及 `map.png` 实际宽高 `(imgW, imgH)` 和 `footholds` 坐标范围：
- 世界坐标 `(wx, wy)` 转地图贴图像素坐标 `(px, py)` 统一由 `MapCoordTransform` 封装：
  - 基于 `data.json` 校准后的偏移量 `(originX, originY)`：`px = wx + originX`，`py = wy + originY`；
  - 开发期内置一个可开关的 **Debug 线框图层**（快捷键 `\` 切换），可直接把 `footholds` 绿线、`ladderRopes` 黄线、`portals` 蓝点叠加画在 `map.png` 上，1 秒目视校验五张地图 100% 像素级对齐。

---

## 3. 核心游戏子系统设计

### 3.1 079 经典物理与地图交互 (`FootholdPhysics.ts` + `MapScene.ts`)
- **Foothold 斜坡行走算法**：
  - 过滤掉垂直墙面（`x1 === x2`），为水平/斜坡线段建立按 `x` 排序的空间索引；
  - 角色着地时沿当前 `footholdId` 的 `prev / next` 链表平滑跨段，根据线性插值 `y(x) = y1 + (y2 - y1) * (x - x1) / (x2 - x1)` 实时贴合斜坡；
  - 走到断崖（无 `next/prev`）自动转入下落态；空中下落时做线段穿越检测（`prevY <= fhY && nextY >= fhY`），实现经典“穿透上跳、落地站稳”。
- **下跳机制**：按住 `↓` + 跳跃键时，若下方存在更低层 `foothold`，临时忽略当前平台 `180ms` 实现顺滑下跳。
- **爬梯子 / 爬绳索**：角色处于 `ladderRopes` 横向 ±16px 范围内按 `↑`（或上方边缘按 `↓`）时吸附至 `ladder.x`，锁定水平位移并切换 `ladder` / `rope` 背面姿态；按跳跃 + 方向键即可跳离梯子。
- **相机系统**：平滑插值跟随角色，四周钳制在地图边界 `[0, imgW] × [0, imgH]` 内，绝不露出黑边。
- **切图与传送门**：支持在蓝色传送门按 `↑` 触发渐变转场切图，同时支持底部/右上角「瞬移石」一键直达五大主城（射手村、魔法密林、明珠港、天空之城、玩具城）。

---

### 3.2 本地 60fps 纸娃娃骨骼渲染引擎 (`PaperDollRenderer.ts`)
全项目最核心视觉模块，同时驱动 **玩家本体、商城/沙龙预览窗口、AI 怀旧路人**。

#### 3.2.1 纸娃娃状态模型 (`AvatarAppearance`)
```ts
export interface AvatarAppearance {
  skinId: number;            // 2000 | 2001 | 2003
  hairId: number;
  hairColor: HairColorKey;   // 'black' | 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'brown'
  faceId: number;
  equips: {
    cap?: number;
    longcoat?: number;       // 穿套服时视觉上互斥隐藏 coat/pants
    coat?: number;
    pants?: number;
    cape?: number;
    shoes?: number;
    glove?: number;
    faceAcc?: number;
    eyeAcc?: number;
    earring?: number;
    weapon?: number;
  };
  chairId?: number;          // 当前装备的默认椅子 ID
}
```

#### 3.2.2 WZ 级联骨骼锚点计算
每一帧在统一局部坐标系（原点为角色脚底着地点 `(0, 0)`）中拼装：
1. **Body（身体基准）**：按 `skin.json` 当前动作帧放置 `body`，定位核心关节 `navel`（肚脐）与 `neck`（脖子）的局部坐标。
2. **Head（头部）**：根据 `headPos = body.neck - head.neck` 对齐，并计算 `brow`（眉心）的局部坐标。
3. **Face & Hair（脸型与发型）**：
   - `face` 按 `head.brow - face.brow` 挂载（背面姿态 `ladder/rope` 自动隐藏脸型）；
   - `hair` 按 `head.brow - hair.brow` 挂载（背面姿态优先使用 `backDefault` 帧）。
4. **Equipments（装备部件）**：
   - 帽子 / 眼饰 / 脸饰 / 耳环：优先按 `brow` 锚点挂载；
   - 套服 / 上衣 / 下装 / 披风 / 鞋子：按 `navel` 锚点挂载；
   - 手套 / 武器：按当前帧 `hand`（或 `navel` 回退）锚点挂载。
5. **官方 `zmap` 层级排序与遮挡**：
   - 读取 `zmap.json` 建立 `zName -> rank` 查表，对所有可见部件按层级排序（`zmap` 越靠后渲染在越上层）；
   - 处理 `vslots` 遮挡：若所戴帽子非透明帽且声明覆盖 `H1/H2`，隐藏 `hairOverHead` 防止头发穿出帽顶；若戴透明帽 (`1002186`) 则保留全部头发图层。

#### 3.2.3 8 色染发机制
- **优先原版色号**：若本地资产包已包含该发型的目标色号 ID（`Math.floor(hairId / 10) * 10 + colorIndex`），直接切换原版像素色。
- **滤镜无缝兜底**：若仅抓取了黑色基础款，则仅对 `hair*` 子精灵应用预设的 PixiJS `ColorMatrixFilter` 8 色染发矩阵（保留高光与明暗层次），保证**所有发型 100% 支持 8 色染发**。

#### 3.2.4 坐椅子与 F1~F7 表情
- **坐椅子 (`C` 键)**：角色切换 `sit` 帧并锁定移动（按左右方向键或再按 `C` 起身）；按椅子 `meta.json` 播放 `frames/*.png`（支持多帧发光动画），应用 `bodyRelMove` 微调角色屁股落点，并根据椅子 `z` 值决定椅子渲染在角色身后或身前。
- **表情 (`F1~F7` / `1~7`)**：临时覆盖 `face` 的动作名为对应表情（`smile`, `cry`, `angry`, `stunned`, `wink`, `cheers`, `chu`），3.5 秒后自动回切 `default`；待机状态下每 3~6 秒触发一次自然的 `blink` 眨眼动画。

---

### 3.3 输入系统与 macOS 专项兼容 (`InputManager.ts`)
严格遵循老玩家肌肉记忆，同时针对 **macOS 系统快捷键拦截与 MacBook 顶栏功能键** 做专门适配：

| 功能 | 老玩家经典键 | Mac 友好兼容键 | 兼容说明 |
| :--- | :--- | :--- | :--- |
| **左右移动 / 爬梯 / 进门** | `←` `→` `↑` `↓` | `←` `→` `↑` `↓` | 基于 `e.code` 识别，游戏聚焦时 `preventDefault()` 防页面滚动 |
| **跳跃 / 空中二段跳** | `Alt` (`Option`) | **`Space`**（推荐） | 解决 macOS 按 `Option` 误触特殊字符输入的问题，双键同时生效 |
| **下跳（穿透下层平台）** | `↓ + Alt` | **`↓ + Space`** | 同上 |
| **普通攻击** | `Ctrl` | **`X`**（推荐） | **避开 macOS 系统默认把 `Ctrl + ←/→` 劫持为切换桌面空间的大坑！** |
| **拾取掉落物** | `Z` | `Z` | 按住支持连续吸附拾取 |
| **坐下 / 起身（椅子）** | `C` | `C` | 也可点底部快捷栏椅子图标 |
| **职业位移 / 招牌特效** | `Shift` / `Q` / `W` | `Shift` / `Q` / `W` | 飞侠二段跳同时支持空中再按一次跳跃键；法师瞬移 `Q` + 方向 |
| **经典面部表情** | `F1` ~ `F7` | **`1` ~ `7`** + 鼠标点选 | **解决 MacBook 顶栏默认亮度/音量键需按 `Fn` 的痛点** |
| **拍照/隐藏 UI（彩蛋）** | `H` | `H` | 一键隐藏所有 HUD 方便截纯享穿搭壁纸 |

*(当玩家在商城搜索框或改名框打字时，自动暂停游戏快捷键监听。)*

---

### 3.4 AI 怀旧机器人系统 (`NostalgiaBotSystem.ts`)
打造 2009 年射手村 1 线“满街时尚达人坐椅子聊天”的活人气，支持右上角一键切换 **「人气模式 / 清净独享」**：

- **生成规则**：进入任意主城时，自动在地图合理范围内（优先选主城中心平坦 `footholds` 与标志性地标旁）生成 **4~6 个 AI 机器人**。
- **视觉复用**：每个机器人都是完整的 `PaperDollRenderer` 实例，从离线资源库自动随机搭配 079 风格套装（肤色 + 随机发型与染发 + 脸型 + 套服/上下装 + 披风/帽子/武器），头顶挂经典 079 复古网名（如 `灬枫叶未落灬`、`丶射手村小霸王`、`☆草莓泡泡糖☆`、`冰雷老法师`、`收齿轮镖找我`）。
- **行为状态机（轻量不抢戏）**：
  - **挂机椅子党（~60%）**：停在广场/屋顶/台阶上，随机掏出一张经典椅子（海豹靠垫、枫叶椅、满月椅、蓝椅等）坐下挂机，每隔几秒随机做个表情或微微晃动。
  - **漫步逛街党（~40%）**：沿 `footholds` 慢速散步，偶尔跳跃、转身发呆 3~8 秒，遇到平台尽头自动折返，绝不乱掉出地图。
- **怀旧聊天气泡（ChatBubble）**：
  - 每隔 8~18 秒随机一名路人头顶冒出 079 经典圆角白底黑边聊天气泡（持续 4.5 秒）：
    - 通用怀旧语录：`"1线自由市场收齿轮镖+++"`、`"求大佬带废弃都市组队任务！"`、`"射手村的歌听十年都不腻"`、`"刚扭蛋歪出一个海豹靠垫哈哈"`、`"有人一起去天空之城坐船吗"`、`"卖透明帽子，带价M"`；
    - **趣味情境互动**：当玩家在机器人附近坐下椅子、刚换完新穿搭、或刚抽到传说扭蛋时，旁边机器人有概率冒出专属互动台词（如 `"哇你这身点装好绝！"`、`"大佬带带我~"`、`"恭喜出货！吸一口欧气"`）。

---

### 3.5 现金商城、美发沙龙、扭蛋机与轻度打怪

1. **现金商城 (`CashShopModal.tsx`)**：
   - 进商城 BGM 自动 Crossfade 切换为 `cashshop.mp3`，退出无缝淡回当前主城 BGM；
   - 左侧分类页签（帽子 / 套服 / 上衣 / 下装 / 披风 / 鞋 / 手套 / 饰品 / 武器 / 椅子）+ 筛选（全部 / 仅透明 / 仅已拥有），所有商品 0 门槛点击即试穿；
   - 右侧嵌入独立 `PreviewScene`（复用 `PaperDollRenderer`），提供 `站立 / 走路 / 跳跃 / 坐下 / 表情` 姿态预览按钮、**「一键装备全套透明装」**、以及 **8 槽位「我的衣柜预设」**（支持保存/加载/删除穿搭）。
2. **美发整形沙龙 (`SalonModal.tsx`)**：
   - 支持 **3 种肤色切换**、**自选理发/整形**、**8 色染发剂**；
   - 保留 079 灵魂玩法 **「皇家随机美发 / 皇家随机整形」**（带转盘/闪光开盲盒动效），每次抽到的款式自动点亮「沙龙图鉴」，随时可无痛切回已解锁款式。
3. **百宝箱扭蛋机 (`GachaModal.tsx` + `MegaphoneBanner.tsx`)**：
   - 既可在射手村走到实体扭蛋机旁按 `↑` / 点击打开，也可从底部快捷栏随时打开；
   - 支持单抽 / 十连抽 + 稀有度动效（普通 / 稀有 / 史诗 / 传说，奖池覆盖稀有椅子、炫酷披风、绝版武器与特色点装）；
   - 抽中史诗/传说时，顶部触发经典复古蓝/红 **「全服祝贺喇叭横幅」**，并同步更新扭蛋图鉴收集率。
4. **轻量职业切换 & 主城「怪物召唤袋」**：
   - **4 经典冒险家身份切换**（新手 / 飞侠 / 法师 / 弓手 / 战士）：主打招牌位移（飞侠二段跳、法师瞬移）与 1 个观赏型光效技能（飞镖散射 / 冰霜风暴 / 箭雨 / 龙咆哮震屏），不设蓝耗与练级负担；
   - **「怪物召唤袋」按钮**：点击在当前视角平台刷出 6~10 只离线经典怪（蜗牛/绿水灵/花蘑菇/漂漂猪/僵尸蘑菇等，另配「召唤蘑菇王」趣味按钮）；受击击退冒复古暴击伤害数字，击败爆出金币与枫叶，按 `Z` 键吸附狂捡配清脆拾取音效；也可一键「清空怪物」回归纯逛街模式。

---

## 4. 代码目录结构规划

```text
maplestory/
├── docs/
│   ├── ASSET_FETCH_PLAN.md       # 离线资源抓取与验收计划
│   ├── ASSET_FETCH_REPORT.md     # （待外派 Agent 交付）抓取报告
│   └── TECH_DESIGN.md            # 本文档：技术设计定稿
├── scripts/
│   ├── fetch-assets.mjs          # （待外派 Agent 交付）离线抓取脚本
│   └── verify-assets.mjs         # （待外派 Agent 交付）自动化验收脚本
├── public/
│   └── assets/                   # 100% 离线素材包
├── src/
│   ├── types/
│   │   ├── assets.ts             # manifest / map / skin / item / chair / mob 类型
│   │   └── game.ts               # 角色穿搭、衣柜预设、职业、Bot、扭蛋类型
│   ├── store/
│   │   └── useGameStore.ts       # Zustand 全局状态 + localStorage 持久化
│   ├── engine/
│   │   ├── AssetLoader.ts        # 离线资源按需加载与纹理/JSON 缓存
│   │   ├── AudioManager.ts       # BGM Crossfade + SFX 播放控制
│   │   ├── InputManager.ts       # 老玩家键位 + macOS 专项兼容输入管理
│   │   ├── FootholdPhysics.ts    # 斜坡、跳台、下跳、爬梯绳物理求解器
│   │   ├── PaperDollRenderer.ts  # WZ 骨骼锚点 + zmap 排序 + 染发 + 椅子 + 表情
│   │   ├── NostalgiaBotSystem.ts # AI 怀旧路人（坐椅子/逛街/复古聊天气泡）
│   │   ├── MobSpawnerSystem.ts   # 主城怪物召唤袋、简单受击/掉落/Z 键拾取
│   │   ├── SkillEffectSystem.ts  # 轻量 4 职业位移与招牌观赏特效
│   │   ├── MapScene.ts           # 主城主画布总控（相机/地图/NPC/玩家/Bot/怪）
│   │   └── PreviewScene.ts       # 商城/沙龙独立迷你动态试衣画布
│   ├── components/
│   │   ├── ClassicHud.tsx        # 079 底部复古状态栏、职业切换、快捷键与表情条
│   │   ├── MiniMap.tsx           # 复古小地图浮窗 + 快捷瞬移石 + 人气/召唤开关
│   │   ├── CashShopModal.tsx     # 现金商城 + 实时试衣间 + 8 槽衣柜
│   │   ├── SalonModal.tsx        # 美发整形沙龙（自选 + 皇家随机 + 8 色染发）
│   │   ├── GachaModal.tsx        # 百宝箱扭蛋机（单抽/十连 + 收集图鉴）
│   │   └── MegaphoneBanner.tsx   # 顶部复古全服祝贺喇叭横幅
│   ├── App.tsx
│   └── main.tsx
├── index.html
├── package.json
└── tsconfig.json
```

---

## 5. 分阶段开发里程碑与当前状态

1. **Milestone 0 — 资源验收**：✅ 已完成（2,457 个离线文件 / 33.26 MB，`npm run assets:verify` 0 错误通过，详见 [ASSET_FETCH_REPORT.md](./ASSET_FETCH_REPORT.md)）。
2. **Milestone 1 — 能走能听（核心骨架）**：✅ 已完成（Vite + React 19 + TypeScript + PixiJS v8 + Zustand、离线加载器、BGM Crossfade、五大主城渲染 + Foothold 物理 + 坐标 `originY` 校准 + Mac 兼容键位）。
3. **Milestone 2 — 灵魂核心（纸娃娃 + 商城 + 美发 + 椅子）**：✅ 已完成（`PaperDollRenderer` 全骨骼拼装与 `zmap` 正向底→顶排序修复、8 色染发、`F1~F7`/`1~7` 表情与自动眨眼、24 张椅子坐姿、现金商城动态试衣间、一键透明套、8 槽衣柜持久化、皇家美发整形沙龙）。
4. **Milestone 3 — 怀旧氛围拉满（AI 路人 + 扭蛋机 + 轻度打怪）**：✅ 已完成（`NostalgiaBotSystem` 挂机坐椅/逛街路人与互动聊天气泡、百宝箱单抽/十连与全服祝贺喇叭、24 个可点击动画 NPC、5 职业轻量位移特效与主城「怪物召唤袋」/蘑菇王）。

> 交接开发、二次修改与避坑速查请直接阅读根目录 [README.md](../README.md)。
