# 在画面之间 · Galaxy

面向 GitHub Pages 的六幕个人艺术网站。当前首幕「星空」的向外星流已获用户认可：横向长轴、固定斜俯视的 Galaxy 铺满浏览器。纯黑背景、清晰星点与暖色银心已获认可；首幕包含 2.9 秒从银心展开的入场，以及蓝紫/青绿/紫粉三组亮芯彩带供试调，绘制密度暂不改变。

第二幕「几粒星辰的蝴蝶」及 1→2 接续已实现：每臂 5 个名额逐只化蝶，在星流附近自主掠飞、振翅与出屏补生。其余四幕尚未实现。

技术栈：TypeScript、Vite、PixiJS v8 / WebGL、GSAP / ScrollTrigger。运行依赖和素材均本地部署，无照片、视频或 CDN 背景。

## 本地运行

使用 Node 24（见 .nvmrc）：

```sh
npm ci
npm run dev
```

打开 Vite 输出的地址。入口：

- 故事：首页或 `/#scene=starfield`。
- 第二幕故事：`/#scene=stardust-butterfly`，也可从首幕向下滚动。
- 独立观看：`/?mode=solo&scene=starfield` 或 `/?mode=solo&scene=stardust-butterfly`。
- 开发调参：`/?mode=solo&scene=starfield&debug=1`。调试模块不进入正式构建。
- 旋臂配色实验：`/?mode=solo&scene=starfield&tint=1`，也可点击开发页面右下角调色盘图标；选择三组动态色带或单色对照，调节强度/色段宽度/颜色流速，重播入场并复制链接；默认蓝紫预览，星尘保留原色。

右下角提供图标操作：暂停/继续动态、独立观看及上一幕/下一幕；独立模式另有重播和返回。两幕固定银河主镜头，原生滚动控制星辰与蝶形的叙事交接，环境时间控制错峰出生、振翅和自主飞行。系统减少动态默认冻结画面；JavaScript / WebGL 不可用时显示简化 CSS 星空与可访问说明。

## 工作入口

| 文档 | 内容 |
| --- | --- |
| [实施计划](docs/implementation-plan.md) | 当前状态、后续阶段与交付边界 |
| [技术方案](docs/technical-plan.md) | 渲染、时钟、生命周期与预算 |
| [分镜](docs/storyboard.md) | 六幕叙事与相邻转场草案 |
| [首幕说明](docs/starfield.md) | 已接受构图、运动及参数入口 |
| [第二幕说明](docs/butterfly.md) | 错峰化蝶、自主飞行、动作参考和补生 |
| [验证记录](docs/validation.md) | 当前检查与截图、实测边界 |
| [依赖与许可](docs/dependencies.md) | 第三方代码来源与声明 |

[PRODUCT.md](PRODUCT.md) 记录产品边界，[DESIGN.md](DESIGN.md) 记录当前视觉规则。默认每次只实现一个阶段或一幕及相邻衔接，具体约束见 [AGENTS.md](AGENTS.md)。

## 检查与截图

```sh
npm run check
npm run test:e2e
npm run test:pages
```

`check` 执行类型检查、行为测试和构建。浏览器测试本地使用 Chrome；CI 使用 Playwright Chromium。没有 Chrome 时可先安装 Chromium，再运行 `CI=1 npm run test:e2e`。

`test:pages` 在 dist-pages 中构建并检查 `/phase-one/` 子路径；正常构建使用 dist。

预览运行时，可记录桌面、手机、紧凑视口和 reduced motion：

```sh
STUDY_URL=http://127.0.0.1:5173/ node scripts/capture-galaxy.mjs
STUDY_URL=http://127.0.0.1:5173/ node scripts/capture-butterfly-flight.mjs
```

当前证据分别位于 docs/evidence/starfield 和 docs/evidence/butterfly-flight。截图的 seed、时间、进度、视口和短时采样记录在各自 state.json；第二幕另有桌面/手机各 15 秒 WebM 录像，已保存的 MP4 与联系帧由 FFmpeg 从录像导出。`--confirm` 可对照上一轮固定时间截图哈希。采集需要开发服务器与调试接口，手机为浏览器模拟。

## 目录

- src/story：manifest、进度映射与原生滚动。
- src/engine：单一 WebGLRenderer、资源窗口、合成和帧预算。
- src/scenes/starfield：首幕入口。
- src/scenes/stardust-butterfly：第二幕生命周期、飞行、翼部姿态与绘制。
- src/visuals/galaxy：两幕共用的银河、取景、源星采样与 shader。
- src/transitions：相邻幕共享画面接续。
- src/ui：仅开发模式加载的调试面板。
- tests：进度、生命周期、确定性和浏览器行为验证。
- public/licenses：随构建发布的第三方许可。

## GitHub Pages

当前未发布，也未配置远程仓库。发布工作流仅由 workflow_dispatch 手动触发，不随 push 自动上线。

正式发布前设置 Pages 来源为 GitHub Actions，并指定 base_path：用户站点/自定义域名用 `/`，项目站点用 `/实际仓库名/`。不根据本地目录名推断线上路径。

```sh
PAGES_BASE_PATH=/实际仓库名/ npm run build
npm run preview
```

构建产物、依赖、本地环境文件与调试缓存不纳入版本控制。
