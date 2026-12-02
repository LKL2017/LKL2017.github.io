# 冒险岛 079 怀旧复刻 — WZ 资源补全（P0/P1/P2）与“零突兀感”打磨执行计划

> **文档用途**：作为下一阶段资源抓取、引擎渲染升级与体验打磨的统一执行清单。每一项均明确「**为什么做**」「**如何做**（精确 WZ 路径与代码落点）」「**如何验收**（自动化校验 + 交互目视标准）」，可直接对照勾选执行。  
> **前置基线**：已完成 5 大主城 + 视差背景、3 肤色 17 动作、11 品类外观、统一 `WeaponFramework`（含 6 套原版 `Afterimage` 刀光残影）、24 椅子、10 怪物（4 动作 GIF）、24 NPC、7 首 BGM + 8 个基础 SFX（离线包 4,521 文件，校验 0 错误）。

---

## 第一部分：WZ 离线资源分阶段补全计划（P0 / P1 / P2）

### 阶段总览与体积预算

| 优先级 | 模块主题 | 预估新增体积 | 核心收益 |
| :--- | :--- | :---: | :--- |
| **P0** | 战斗音效包 + 原版伤害数字/受击火花/升级光柱 + 动态蓝门 + 原版旋转金币/掉落物/投射物 | ~0.6 MB | 消除所有“手绘几何替代”和“挥空静音”，上手即真 079 味 |
| **P1** | 五职业原版像素技能动画 + 趴下(`prone`/`proneStab`) + 盾牌(`Shield`) + 武器大类补齐 | ~1.8 MB | 放技能与换装的像素统一感拉满，全武器框架均有代表单品 |
| **P2** | 原版小手光标 + 像素聊天气泡/名片框 + 原版大地图底图 + 经典跟随宠物 + 野外练级图 | ~3.5 MB | 怀旧氛围与仪式感封顶（按需选做） |

---

### P0 — 核心必做（消除手绘替代感与打击静音）

#### P0-1：✅ 已完成 · 原版战斗音效包（`Sound.wz`：`Weapon / Mob / Skill / Game`）
- **为什么做**：
  - 当前离线包仅有 8 个通用音效（UI 点击、跳跃、传送、拾取、掉落、开奖、通用命中）。
  - 挥剑/拉弓/扔镖时**挥空完全静音**；打不同怪物都是同一个声音；放技能没有施法音——打击感缺少一半灵魂。
  - 前置条件已就绪：12 把武器的 `meta.json` 均已写入原版 `sfx` 字段（`swordL` / `swordS` / `mace` / `bow` / `tGlove`）。
- **如何做**：
  1. **WZ 抓取路径**（扩展 `scripts/fetch-assets.mjs` 的 `fetchExtraAudio()`，复用现有 `decodeWzAudio()` 82 字节 WZ 音频头剥离器）：
     - 武器挥舞音：`Sound/Weapon.img/{swordL,swordS,mace,bow,tGlove}/Attack`（保存至 `public/assets/audio/sfx/weapon_*.mp3`）
     - 怪物音效：`Sound/Mob.img/{0100100,0100101,0210100,1210100,1210101,1210102,2110200,2230101,6130101,1110100}/{Damage,Die}`（保存至 `public/assets/audio/sfx/mob_{id}_hit.mp3` / `mob_{id}_die.mp3`，若某怪无独立音则映射同族音效）
     - 职业技能音：`Sound/Skill.img` 下提取二段跳（`4111006/Use`）、瞬移（`2101002/Use`）、龙咆哮（`1311006/Use`）、暴风箭雨（`3121004/Use`）、冰爆（`2211002/Use`）、蜗牛投掷（`0001000/Use`）
     - 升级/表情音：`Sound/Game.img/LevelUp`
  2. **引擎接入**：
     - `src/engine/AudioManager.ts` 支持按 key 并发播放并增加同音效 40ms 防重叠限流（避免 AoE 一次打 6 只怪爆音）。
     - `src/engine/PaperDollRenderer.ts` / `MapScene.ts` 在 `playAttack` 出招帧触发 `weapon_{meta.sfx}` 音效；技能触发对应 `skill_{job}`；`MobSpawnerSystem.ts` 受击与死亡按 `mobId` 播放专属 `Damage`/`Die` 音效。
- **如何验收**：
  - [ ] `node scripts/verify-assets.mjs` 全部新增 MP3/WAV 通过帧头校验且零孤立文件。
  - [ ] 分别装备剑、法杖、弓、拳套、橘色玩具锤空挥，能清晰听到对应材质挥舞/拉弓/扔镖音效。
  - [ ] 召唤绿蜗牛、花蘑菇、蘑菇王击打至死，受击与死亡播放对应怪物原版叫声，且群攻时不破音。

#### P0-2：✅ 已完成 · 原版伤害数字贴图、受击火花与升级光柱（`Effect.wz/BasicEff.img`）
- **为什么做**：
  - 目前 [MobSpawnerSystem.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/MobSpawnerSystem.ts#L248-L270) 使用系统字体 `Impact` 渲染伤害数字，与 1x 像素场景画风割裂，缺少 079 标志性的橙黄/红暴击艺术数字与受击星花。
- **如何做**：
  1. **WZ 抓取路径**（`scripts/fetch-assets.mjs` 新增 `fetchEffects()`）：
     - 普通伤害数字：`Effect/BasicEff.img/NoRed0/{0..9}`（大号首字）与 `NoRed1/{0..9}`（后续位）
     - 暴击伤害数字：`Effect/BasicEff.img/NoCri0/{0..9}`、`NoCri1/{0..9}` 及暴击星标 `NoCri0/effect`
     - 受击火花：`Effect/BasicEff.img/Hit/{0..n}`（或武器命中特效）
     - 升级光柱：`Effect/BasicEff.img/LevelUp/{0..n}`（带每帧 `origin` 与 `delay`）
     - 统一输出至 `public/assets/effects/basic/` 与 `public/assets/effects/basic.json`，并在 `manifest.json` 登记 `effects`。
  2. **引擎接入**：
     - 新增 `src/engine/DamageNumberRenderer.ts`：将整数拆位拼装为像素 `Sprite` 容器（首位略大、数字微错位波浪排版、暴击叠星标、上浮 + 末段淡出）。
     - 多段攻击（如 2~3 hits）按 `85ms` 错峰依次弹出（而非同帧重叠），命中瞬间在怪物中心播一帧原版受击火花。
- **如何验收**：
  - [ ] `verify-assets.mjs` 校验 `effects/basic.json` 与全部数字/特效 PNG 合法。
  - [ ] 普攻与技能命中怪物时，弹出原版橙红/暴击像素数字，多段伤害纵向错峰不重叠、清晰锐利（`scaleMode: 'nearest'`）。

#### P0-3：✅ 已完成 · 原版动态旋转传送门（`Map.wz/MapHelper.img/portal`）
- **为什么做**：
  - 当前 [MapScene.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/MapScene.ts#L459-L466) 用两个静态蓝色椭圆 `Graphics` 代表传送门，视觉静态且缺少 079 主城传送门旋转流光的辨识度。
- **如何做**：
  1. **WZ 抓取路径**：抓取 `Map/MapHelper.img/portal/game/pv/{0..n}`（含 `origin` 与 `delay`），落盘 `public/assets/maps/portal/pv.json` 与 `frames/*.png`。
  2. **引擎接入**：
     - `MapScene.ts` 的 `buildTownPortals()` 替换为循环播放的原版 `Sprite` 帧动画（按 `origin` 精准贴地），并在玩家靠近传送门（距离 `< 60px`）时于门上方淡入目的主城名称提示（如 `↑ 前往 魔法密林`）。
- **如何验收**：
  - [ ] 五大主城内所有有效传送门均呈现流畅旋转发光的原版蓝门，底部与地面 Foothold 严丝合缝。
  - [ ] 走到门前出现目的地提示，按 `↑` 顺畅传送且无残留旧门对象。

#### P0-4：✅ 已完成 · 原版旋转金币、经典战利品与基础投射物（`Item.wz`）
- **为什么做**：
  - 当前 [MobSpawnerSystem.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/MobSpawnerSystem.ts#L275-L289) 的金币与枫叶是 `Graphics` 画的黄圆/多边形，[SkillEffectSystem.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/SkillEffectSystem.ts#L72-L112) 的基础箭矢与飞镖也是代码绘制的几何线条。
- **如何做**：
  1. **WZ 抓取路径**：
     - 4 档旋转金币动画：`Item/Special/0900.img/09000000` ~ `09000003`（铜币、金币、纸币、钱袋的 `iconRaw/{0..3}` 旋转帧）
     - 经典掉落战利品图标：`Item/Etc/0400.img`（绿蜗牛壳 `04000019`、蓝蜗牛壳 `04000000`、绿水灵珠 `04000004`、蝴蝶结 `04000002`、橙蘑菇盖 `04000001`、刺蘑菇盖 `04000015`、僵尸蘑菇盖 `04000012`、枫叶 `04001126`）
     - 基础投射物原版贴图：`Item/Consume/0206.img/02060000`（弓箭）、`02061000`（弩箭）、`Item/Consume/0207.img/02070000`（海星镖）与 `02070006`（齿轮镖 `bullet` 帧）
  2. **引擎接入**：
     - 怪物死亡按 `mobId` 掉落对应原版战利品 + 旋转金币（抛物线弹跳落地 + 轻微上下浮动）；按 `Z` 吸取时带弧线飞入角色胸口。
     - 弓/拳套普攻在 `onStrike` 发射原版像素箭矢/旋转齿轮镖贴图。
- **如何验收**：
  - [ ] 击杀绿蜗牛掉绿蜗牛壳+旋转金币，击杀花蘑菇掉蘑菇盖+枫叶+旋转金币，落地后无穿地、按 `Z` 拾取丝滑。
  - [ ] 装备枫叶弓/枫叶拳套普攻时，射出清晰的原版像素箭矢与高速自转飞镖。

---

### P1 — 高情怀升级（五职业原版技能 + 经典动作/装备补全）

#### P1-1：五职业招牌技能原版像素动画（`Skill.wz`）
- **为什么做**：
  - 当前 [SkillEffectSystem.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/SkillEffectSystem.ts) 全部 5 个职业技能 + 飞侠二段跳 + 法师瞬移都是 Pixi `Graphics` 粒子，与高还原度的像素纸娃娃角色对比显得“塑料感强”。
- **如何做**：
  1. **WZ 抓取路径**（提取每个技能的 `effect` / `hit` / `ball` / `tile` 帧，保留 `origin`、`delay`、`z`）：
     - 新手 · 蜗牛投掷：`Skill/000.img/skill/0001000/{effect,ball,hit}`
     - 飞侠 · 草上飞二段跳：`Skill/411.img/skill/4111006/effect`；飞镖连射（双飞斩/三飞闪）：`Skill/400.img/skill/4001344/{effect,hit}` 或 `412.img/skill/4121007`
     - 法师 · 瞬间移动：`Skill/210.img/skill/2101002/{effect,effect0}`（起点消失 + 终点出现双特效）；冰咆哮/圣光：`Skill/221.img/skill/2211002/{effect,hit}`
     - 弓手 · 暴风箭雨：`Skill/312.img/skill/3121004/{effect,hit}`（或箭雨 `3111003`）
     - 战士 · 龙咆哮：`Skill/131.img/skill/1311006/{effect,hit}`
  2. **引擎接入**：
     - 升级 `SkillEffectSystem.ts` 支持原版帧序列播放器（自动按角色朝向镜像翻转 `scale.x`、按 `origin` 对齐角色脚底/怪物中心、按 `delay` 精确播完销毁）。
     - 施法时绑定对应职业动作（法系优先 `swingO2/swingO3` 挥杖、弓手 `shoot1`、战士双手/单手强击）与 `Sound/Skill.img` 音效。
- **如何验收**：
  - [x] 依次切换 5 个职业按 `W`/`Shift`、`Q`（法师）、空中二段跳（飞侠），均播放原版像素技能帧（`effects/skills.json`：`flashJump` / `teleport` / 5 职业 `effect`、`ball`、`hit`），朝向左右对称无偏移，帧率稳定 60fps。

#### P1-2：角色趴下动作（`prone` / `proneStab`）
- **为什么做**：
  - 按 `↓` 趴下和 `↓ + 攻击` 趴刺是冒险岛 079 极具代表性的交互习惯（聊天整活、拍照、下蹲躲怪）。
- **如何做**：
  1. 扩展 `scripts/gms83-skin-geometry.json` 与 `fetch-assets.mjs`，增抓 `prone`（1 帧）和 `proneStab`（2 帧）的皮肤骨骼、全部服装/武器帧及 `Afterimage/*/proneStab`。
  2. `FootholdPhysics.ts` / `MapScene.ts`：在地面且不在梯子/坐椅状态时，按住 `↓` 进入 `prone`（锁定水平位移，配合跳跃仍可触发下跳）；趴下期间按攻击触发 `proneStab` 单次播放并附带原版趴刺残影。
- **如何验收**：
  - [x] 平地按住 `↓` 角色平稳趴下，上衣/裤子/套服/头发/帽子/武器全部精准贴合无错位；`↓ + X` 可清晰看到趴刺出招与残影；`↓ + Space` 仍可正常穿透下跳。

#### P1-3：盾牌部位（`Character/Shield`）与缺失武器大类补齐
- **为什么做**：
  - 经典 079 穿搭里锅盖（`1092008`）、枫叶盾（`1092030`）、木盾是标志性单品；同时现有 12 把武器中缺少双手剑、枪/矛、短刀、弩，补齐后可完整验证并展示 `WeaponFramework` 全部分支。
- **如何做**：
  1. `fetch-assets.mjs` 新增 `shield` 品类（抓取 5~6 面经典盾牌：`1092000` 木盾、`1092008` 锅盖、`1092030` 枫叶盾、`1092018` 银盾等）；`AvatarEquips` 与 `CashShopModal` 增加“盾牌”页签，并与双手武器（`stand2` / 弓 / 弩 / 拳套）自动视觉互斥隐藏。
  2. 在 `weapon` 品类中补充：双手剑（如 `1402014` 体温计大剑 / `1402000` 双手大剑）、枪/矛（如 `1432000` 长枪 / `1442024` 枫叶天蝎戟）、短刀（如 `1332025` 枫叶短刀）、弩（`1462019` 枫叶弩），并补抓 `swingP1`、`stabT1` 与 `shoot2`（5 帧）及对应残影。
- **如何验收**：
  - [x] 商城可自由试穿盾牌与所有大类武器；装备双手武器时盾牌自动隐藏，切回单手剑/法杖时自动恢复显示；所有武器均完整播完对应框架攻击动作与刀光。

---

### P2 — 锦上添花（已完成）

#### P2-1：原版像素鼠标指针与聊天气泡/名片框（`UI.wz`）
- **为什么做**：将当前 [PaperDollRenderer.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/PaperDollRenderer.ts) 中 `Graphics` 手绘的圆角名牌和聊天气泡替换为 079 原版像素风九宫格，并换上原版小手鼠标（悬停可点 NPC/按钮时切按压态）。
- **如何做**：抓取 `UI/Basic.img/Cursor/{0,1,12}`、`UI/ChatBalloon.img/0`、`UI/NameTag.img/3` 至 `public/assets/ui/ui.json`，通过 [PixelUiFactory.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/PixelUiFactory.ts) 九宫格/三段式渲染气泡与名牌，并在 [classic079.css](file:///Users/kunlin/workspace-art/maplestory/src/styles/classic079.css) 与 [MapScene.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/MapScene.ts) 挂载小手指针。
- **如何验收**：
  - [x] 站街发消息、路人对话及悬停 NPC 时均为锐利原版像素样式，长文本自动撑开九宫格不变形。

#### P2-2：原版世界地图底图（`Map.wz/WorldMap`）
- **为什么做**：将快捷传送面板升级为 079 经典金银岛 + 天空/玩具城插画地图，点图标瞬移更有沉浸感。
- **如何做**：抓取 `Map/WorldMap/{WorldMap010,WorldMap020,WorldMap030}.img` 底图与 `spot` 坐标至 `public/assets/maps/worldmap/worldmap.json`，实现 [WorldMapModal.tsx](file:///Users/kunlin/workspace-art/maplestory/src/components/WorldMapModal.tsx) 与 `M` 快捷键/`ESC` 关闭。
- **如何验收**：
  - [x] 七张地图点位与三大洲底图地标对齐，点击即可直达对应主城或练级图。

#### P2-3：经典跟随宠物（`Item/Pet`）与 2 张野外练级图
- **为什么做**：迷你蜗牛/小棕猫/小棕狗/哈士奇跟跑 + 射手村训练场 I/猪的海岸刷怪，补足“轻度刷怪怀旧”。
- **如何做**：抓取 `Item/Pet/{5000054,5000000,5000001,5000006}` 的 `stand0/move/jump/hang` 帧，实现 [PetFollowerSystem.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/PetFollowerSystem.ts) 与商城「宠物」页签；沿用 `fetchMaps()` 加挂 `104040000`（射手村训练场 I）与 `104010001`（猪的海岸）及对应生态自动刷怪。
- **如何验收**：
  - [x] 宠物平滑跟随跨越斜坡、同步上梯挂靠并自动拾取金币/掉落；新地图 Foothold/梯绳/BGM 校验通过且生态刷怪正常。

---

## 第二部分：“零突兀感”体验打磨专项审计与修复方案

基于对当前引擎代码（`FootholdPhysics.ts`、`MapScene.ts`、`PaperDollRenderer.ts`、`MobSpawnerSystem.ts`、`PreviewScene.ts`、`useGameStore.ts`）的逐行排查，以下按你的四个重点体验维度列出**所有会导致“突兀感”的具体代码断点与修复方案**：

### 1. 人物走路与基础操作（消除漂移、频闪、生硬切帧）

| # | 当前突兀现象 | 代码根因定位 | 修复方案 | 验收标准 |
| :---: | :--- | :--- | :--- | :--- |
| **A1** | ✅ 已完成 · **地面攻击时“太空步漂移”**（摆着弓步挥剑却在地上全速滑行） | [MapScene.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/MapScene.ts)：攻击期间未抑制地面水平输入 | 地面执行 `isAttackPlaying()` 时，传给 `stepBody` 的 `left/right = false` 并施加高阻尼刹停（空中攻击保持原版空中惯性不锁移动），出招瞬间可按输入微调朝向但不滑步 | 地面挥剑/射箭稳稳站桩出招；跳劈/跳射保留空中抛物线 |
| **A2** | ✅ 已完成 · **起步/停步过硬，缺少 079 轻微惯性** | [FootholdPhysics.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/FootholdPhysics.ts)：地面 `vx` 直接在 `0` 与 `±165` 之间阶跃跳变 | 地面改为高加速度起步（`accel = 1600 px/s²`，约 0.1s 满速）与干脆摩擦减速（`decel = 1900 px/s²`，约 0.08s 停稳），转身瞬间无粘滞 | 短按方向键微调顺手，松手停步自然不僵硬 |
| **A3** | ✅ 已完成 · **攻击结束后“咔”一下秒回立正，缺呼吸过渡** | 已抓取全部 `alert`（3 帧战斗戒备呼吸姿态），但 [MapScene.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/MapScene.ts) 从未使用 | 攻击/施法完成后启动 `alertUntilMs = nowMs + 3500`；站立不动时播放 `alert` 呼吸戒备帧，3.5 秒后平滑切回 `stand1/stand2` | 收剑后角色保持握持戒备呼吸 3.5 秒再自然垂手立正 |
| **A4** | ✅ 已完成 · **走下小台阶/斜坡衔接处偶发闪一下“跳跃举手帧”** | [FootholdPhysics.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/FootholdPhysics.ts)：离地 1 帧就切 `pose = 'jump'` | 引入 `airborneMs` 计时：主动跳跃立即切 `jump`，非跳跃自然走离台阶需离地 `> 85ms`（或下落速度 `vy > 140`）才切 `jump` 帧 | 走过所有高低微断层台阶与斜坡时角色腿脚连贯，绝不闪现举手帧 |
| **A5** | ✅ 已完成 · **爬梯子瞬间横向瞬移** | [FootholdPhysics.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/FootholdPhysics.ts)：`body.x = ladder.x` 单帧硬吸 | 梯子吸附在 65ms 内将渲染 X 从偏移平滑插值到 `ladder.x`，同时立刻切换背面姿态 | 上下梯/绳自然居中，无瞬间闪现偏移感 |

---

### 2. 与场景交互（消除黑屏闪断、纸片怪物、静态传送门）

| # | 当前突兀现象 | 代码根因定位 | 修复方案 | 验收标准 |
| :---: | :--- | :--- | :--- | :--- |
| **B1** | ✅ 已完成 · **怪物站着也在原地踏步、挨打只变半透明、死了直接往上飘淡出** | [MobSpawnerSystem.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/MobSpawnerSystem.ts)：**本地已抓取 10 怪的 `stand / move / hit1 / die1` 4 套 GIF，但代码只加载并播放了 `move.gif`！** | 为每只怪按状态（`stand` / `move` / `hit1` / `die1`）切换对应已缓存的 `GifSprite`：静止停步播 `stand.gif`、巡逻播 `move.gif`、受击击退播 `hit1.gif`、HP 归零完整播一遍 `die1.gif` 再销毁 | 绿蜗牛/花蘑菇/蘑菇王站、走、痛呼受击、倒地消散 4 态完整还原 |
| **B2** | ✅ 已完成 · **切图/进门瞬间闪底色、无过渡转场** | [MapScene.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/MapScene.ts)：切图直接 `removeChildren()` 暴露深蓝底色 | 在 `app.stage` 顶层叠加全屏黑幕遮罩，切图执行 `170ms 淡黑 → 加载新图并定位相机 → 220ms 淡出`；同图双传送门也执行柔和淡入淡出 | 进传送门与瞬移石切换五城如原生客户端般丝滑，绝不露底色 |
| **B3** | ✅ 已完成 · **传送门静止椭圆 + 不知通往何处** | [MapScene.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/MapScene.ts) | 已接入 P0-3 原版 `pv` 动态蓝门动画 + 靠近 `< 68px` 时门上方柔和淡入目的地胶囊提示 | 靠近任意传送门有明确视觉交互反馈 |
| **B4** | ✅ 已完成 · **主城 NPC 交互单薄（鼠标悬停无反馈、仅发喇叭）** | [MapScene.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/MapScene.ts) | 已给 NPC 补充悬停微亮高亮（`tint` + 微放大）与原版九宫格小气泡对话（头顶弹出短句），功能 NPC 同步弹出对应窗口 | 点击/悬停 NPC 响应自然，不再只有顶部广播 |

---

### 3. 放技能与战斗反馈（消除画风割裂与判定脱节）

| # | 当前突兀现象 | 代码根因定位 | 修复方案 | 验收标准 |
| :---: | :--- | :--- | :--- | :--- |
| **C1** | ✅ 已完成 · **多段技能跳字同帧叠成一团** | [MobSpawnerSystem.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/MobSpawnerSystem.ts)：`for (let h = 0; h < hits; h++)` 同帧一次性生成全部伤害数字 | 改为延迟队列（第 `h` 段延迟 `h * 85ms` 弹出、Y 轴递增 `24px` 错开、配合弹性缩放 `1.32/1.18 → 1.0`） | 飞侠/弓手 3 段伤害呈经典“阶梯式节奏连跳” |
| **C2** | ✅ 已完成 · **普攻与技能缺少受击顿帧/微反馈** | 命中怪物时仅淡闪透明度，角色与怪物无受击火花 | 在怪物受击中心叠加原版 `Character/Afterimage/hit.img` 像素火花（P0-2），大招（龙咆哮）保留适度震屏 | 挥砍/射箭/放技能每一击都有清晰的视觉落点与音效闭环 |
| **C3** | ✅ 已完成 · **技能几何特效与像素人物脱节** | [SkillEffectSystem.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/SkillEffectSystem.ts) 全矢量 `Graphics` | 已按 P1-1 替换为 `Skill.wz` / `BasicEff.img` 原版像素帧动画（保留矢量兜底），法师瞬移拆分起点/终点 `Teleport` 光效，命中怪物叠加五职业专属 `_hit` 火花 | 技能释放与人物像素风格 100% 统一 |

---

### 4. 换时装与纸娃娃还原感（消除穿模、误秃头、误光腿、预览裁切）

| # | 当前突兀现象 | 代码根因定位 | 修复方案 | 验收标准 |
| :---: | :--- | :--- | :--- | :--- |
| **D1** | ✅ 已完成 · **戴发夹/发带/小饰品帽时，头顶头发被误隐藏（“秃顶”）** | [PaperDollRenderer.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/PaperDollRenderer.ts)：`hideHairOverHead` 判断了 `vslotStr.includes('Cp')`，而**几乎所有帽子（含小发饰）都带有 `Cp`**！ | 严格按 GMS v83 规则仅当 `vslot` 含 `H1` 或 `H2`（非仅 `Cp`）时隐藏 `hairOverHead` | 戴全包帽不穿发、戴发带/小发饰/透明帽完整保留头顶蓬松头发 |
| **D2** | ✅ 已完成 · **从“套服”切回“上衣”时，角色瞬间变“光着腿”** | [useGameStore.ts](file:///Users/kunlin/workspace-art/maplestory/src/store/useGameStore.ts)：穿套服时删除了 `coat` 和 `pants`，随后单点上衣只删 `longcoat` 导致 `pants` 为空 | 在 store 中记录 `lastCoatId` / `lastPantsId`（默认 `1040002` / `1060002`）；从套服切到 `coat` 时若 `pants` 为空则自动恢复上次下装，切到 `pants` 时自动恢复上次上衣 | 商城里在套服、上衣、下装之间任意来回点击试穿，永不出现“没穿裤子/没穿上衣”的尴尬画面 |
| **D3** | ✅ 已完成 · **商城预览框点击“攻击”时，长武器/大刀光左半边被裁切** | [PreviewScene.ts](file:///Users/kunlin/workspace-art/maplestory/src/engine/PreviewScene.ts)：画布固定 `220×220`、角色居中 `x=110`、`scale=1.65`；挥剑残影向左侧延伸 `~110px`，乘以 `1.65` 达 `181px` 超出左边界 | 攻击预览态自适应调整缩放与偏移（`scale = 1.32`，`x = 132` 当面朝左 / `88` 当面朝右，与坐高椅逻辑一致） | 在商城/沙龙点击“攻击”试看枫叶剑、枫叶法杖、橘色玩具锤，完整呈现全部刀光弧线不被裁切 |
| **D4** | ✅ 已完成 · **主场景换装/切预设缺少即时过渡反馈** | 关掉商城/切穿搭预设后，角色外形硬切换 | 换装成功时在角色身上播一圈极轻的 260ms 星光闪烁粒子，提升试衣愉悦感 | 切换穿搭方案或穿脱装备有自然反馈、无生硬感 |
| **D5** | **部分带发饰的发型染色时发带一并变色** | [PaperDollRenderer.ts#L25-L52](file:///Users/kunlin/workspace-art/maplestory/src/engine/PaperDollRenderer.ts#L25-L52)：滤镜对整张发型精灵着色 | 保留当前 8 色滤镜兜底以保证 100% 覆盖率，同时对最热门的 6~8 款经典 079 发型在 `fetch-assets.mjs` 中补抓原版 8 色号（`+0..+7`），引擎已内置优先命中原版色号逻辑 | 热门经典发型 8 色切换完全还原原版像素配色与发饰原色 |

---

## 第三部分：建议执行节奏（可直接逐批推进）

1. ✅ **第一批（零新抓包、纯代码立即见效）**：已完成 **A1~A5（移动惯性 + 攻击站桩 + 战后 `alert` 姿态 + 小台阶防频闪 + 梯子平滑吸附）** + **B1（启用已抓好的怪物 4 态 GIF）** + **B2（黑幕切图转场）** + **C1（多段错峰跳字）** + **D1~D4（修帽子 `Cp` 误秃头 + 套服切上衣防光腿 + 预览框攻击防裁切 + 换装星光）**。
2. ✅ **第二批（P0 离线资源 + 引擎接入）**：已完成 **P0-1 战斗音效（武器/技能/10 怪受击与死亡音）+ P0-2 原版伤害数字与受击火花（C2）+ P0-3 动态蓝门与近门目的地提示（B3）+ P0-4 原版旋转金币/8 种经典战利品/箭矢飞镖贴图**。
3. ✅ **第三批（P1 离线资源 + 引擎接入）**：已完成 **P1-1 五职业原版像素技能 + C3 技能命中火花 + P1-2 趴下/趴刺（皮肤/服装/武器/残影 + 物理操控）+ P1-3 盾牌槽位（锅盖/枫叶盾等 6 面盾牌，双手武器自动隐藏）与短刀/双手剑/枪/矛/弩全武器大类（含 `swingP1`/`stabT1`/`shoot2`）**。
4. ✅ **第四批（P2 离线资源 + 引擎接入）**：已完成 **P2-1（原版小手光标 + 九宫格聊天气泡 + 三段式名牌 + B4 NPC 悬停高亮与头顶对话气泡）+ P2-2（三大洲 `WorldMap` 底图与点击瞬移弹窗 + `M`/`ESC` 快捷键）+ P2-3（4 只经典跟随宠物与自动拾取 + 射手村训练场 I / 猪的海岸野外练级图）**。
