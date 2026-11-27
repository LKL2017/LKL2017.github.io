# 在画面之间 · Galaxy

面向 GitHub Pages 的九幕个人艺术网站。首幕「星空」从冷色星点的呼吸和米字星芒开始。停留时，星点描出 S 形向下箭头。切向第二幕「银河」时，暖色星核点亮，横向双旋臂逐步展开。

完整银河可以停留。下一次输入让同一片银河中的星点逐只化蝶。切到第四幕时，最后一段星流带蝶出画，星尘卷入正圆暗核，留下一颗琥珀星。余星接入钻石环与日全食，月缘复光后露出点线太阳。太阳原位收成一颗缓慢自转的十四尖摩拉维亚星，星伞随后张开，把星雨引向星体两侧。

雨停后，星伞合拢，鲸和鱼群游入深蓝水层。退潮的水层下露出夜空，摩拉维亚星向右上方升起，收成小鹿望向的主星。远丘、草坡和抬头的小鹿依次出现。 [九幕分镜](docs/storyboard.md)

技术栈：TypeScript、Vite、PixiJS v8 / WebGL、GSAP。运行依赖和素材均本地部署，无照片、视频或 CDN 背景。

## 本地运行

使用 Node 24（见 .nvmrc）：

```sh
npm ci
npm run dev
```

打开 Vite 输出的地址。

- 故事首页使用 `/`，从冷色星点开场。
- 故事定位使用 `/#scene=场景标识`，可选 `starfield`、`galaxy`、`stardust-butterfly`、`star-devouring`、`total-eclipse`、`sun`、`sun-umbrella`、`deep-sea-of-time` 和 `deer-stargazing`。
- 独立观看使用 `/?mode=solo&scene=幕名`。第七幕入口 `/?mode=solo&scene=sun-umbrella` 从琥珀余星起播，约 9.2 秒后进入星伞下的持续自转与轻雨。
- 开发调参：`/?mode=solo&scene=starfield&debug=1`。调试模块不进入正式构建。
- 旋臂配色实验：`/?mode=solo&scene=starfield&tint=1`，也可点击开发页面右下角调色盘图标；选择三组动态色带或单色对照，调节强度/色段宽度/颜色流速，重播入场并复制链接；默认蓝紫预览，星尘保留原色。
- 蝶翼微光的开发对照使用 `/?mode=solo&scene=stardust-butterfly&butterfly=glow`。

右下角提供暂停动态、独立观看和幕间跳转。独立模式支持重播和返回，第三幕另有出屏补生，后两幕直接呈现各自的完整构图。滚轮、触摸上下滑、方向键、PageUp、PageDown、空格或幕间按钮每次切换一幕。动画结束后，滚轮静默 200 毫秒才能再次切幕。切幕完成后可用地址栏的 `#scene=` 链接回到该幕。停留时，振翅、星体自转、水光和终幕星点等环境运动继续播放。减少动态效果模式直接切到相邻静态分镜。HTML/CSS 星点在加载期间先呈现，JavaScript 或 WebGL 不可用时可看到简化星空，并滚动阅读分幕说明。

## 工作入口

| 文档 | 内容 |
| --- | --- |
| [实施计划](docs/implementation-plan.md) | 当前状态、后续阶段与交付边界 |
| [技术方案](docs/technical-plan.md) | 渲染、时钟、生命周期与预算 |
| [分镜](docs/storyboard.md) | 九幕构图、相邻转场与独立观看 |
| [首幕说明](docs/starfield.md) | 已接受构图、运动及参数入口 |
| [第三幕说明](docs/butterfly.md) | 错峰化蝶、自主飞行、动作参考和补生 |
| [验证指南](docs/validation.md) | 检查命令、分镜验收点与真机验证范围 |
| [依赖与许可](docs/dependencies.md) | 第三方代码来源与声明 |

[PRODUCT.md](PRODUCT.md) 记录产品边界，[DESIGN.md](DESIGN.md) 记录当前视觉规则。默认每次只实现一个阶段或一幕及相邻衔接，具体约束见 [AGENTS.md](AGENTS.md)。

## 检查

```sh
npm run check
npm run test:e2e
npm run test:pages
```

`check` 执行类型检查、行为测试和构建。浏览器测试本地使用 Chrome；CI 使用 Playwright Chromium。没有 Chrome 时可先安装 Chromium，再运行 `CI=1 npm run test:e2e`。

`test:pages` 在 dist-pages 中构建并检查 `/phase-one/` 子路径；正常构建使用 dist。

浏览器检查涵盖九幕，包括深海退场、主星交接和小鹿仰望。 [验证指南](docs/validation.md)

## 目录

- src/story：manifest、进度映射、切幕控制与输入锁。
- src/engine：单一 WebGLRenderer、资源窗口、合成和帧预算。
- src/scenes/starfield：首幕入口。
- src/scenes/stardust-butterfly：第三幕生命周期、飞行、翼部姿态与绘制。
- src/scenes/star-devouring 与 src/scenes/sun-umbrella：噬星和太阳雨伞。
- src/scenes/deep-sea-of-time 与 src/scenes/deer-stargazing：水层、鱼鲸、独立星空、草坡和小鹿。
- src/visuals：共享银河投影、星点与钻石环绘制。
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
