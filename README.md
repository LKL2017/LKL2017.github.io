# 在画面之间 · Galaxy

面向 GitHub Pages 的六幕个人艺术网站。首幕「星空」从冷色星点的呼吸和米字星芒开始。停留时，星点描出 S 形向下箭头。下滚点亮星核并逐步展开横向双旋臂。

继续下滚进入第二幕「几粒星辰的蝴蝶」，同一片银河中的星点逐只化蝶。往回滚可沿原过程还原。独立观看采用计时入场，第二幕在独立模式下支持出屏补生。其余四幕仍在分镜阶段。

技术栈：TypeScript、Vite、PixiJS v8 / WebGL、GSAP / ScrollTrigger。运行依赖和素材均本地部署，无照片、视频或 CDN 背景。

## 本地运行

使用 Node 24（见 .nvmrc）：

```sh
npm ci
npm run dev
```

打开 Vite 输出的地址。

- 故事首页使用 `/`，从冷色星点开场。
- 两幕定位入口为 `/#scene=starfield` 和 `/#scene=stardust-butterfly`。
- 独立观看：`/?mode=solo&scene=starfield` 或 `/?mode=solo&scene=stardust-butterfly`。
- 开发调参：`/?mode=solo&scene=starfield&debug=1`。调试模块不进入正式构建。
- 旋臂配色实验：`/?mode=solo&scene=starfield&tint=1`，也可点击开发页面右下角调色盘图标；选择三组动态色带或单色对照，调节强度/色段宽度/颜色流速，重播入场并复制链接；默认蓝紫预览，星尘保留原色。
- 蝶翼微光的开发对照使用 `/?mode=solo&scene=stardust-butterfly&butterfly=glow`。

右下角提供暂停动态、独立观看和幕间跳转。独立模式另有重播和返回。故事模式由原生滚动控制星核、旋臂和化蝶进度，环境时间控制星点呼吸、星流、振翅和游飞。减少动态效果模式默认呈现静态分镜。HTML/CSS 星点在加载期间先呈现，JavaScript 或 WebGL 不可用时也可保留画面与可访问说明。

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

当前首屏、滚动化蝶、亮度对照和早期计时录像的采样条件与复现方式见 [验证记录](docs/validation.md)。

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
