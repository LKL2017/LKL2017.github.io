# 仓库协作约束

## 开始任务

- 本项目是面向 GitHub Pages 的六幕个人艺术网站。先读 [实施计划](docs/implementation-plan.md) 的当前状态；涉及架构、依赖、滚动、渲染或部署时读 [技术方案](docs/technical-plan.md)；实现某一幕前读 [分镜草案](docs/storyboard.md) 中对应条目。
- 修改已获确认的首幕前，读 [设计规则](DESIGN.md) 与 [首幕基线](docs/starfield.md)。运行验证前读 [验证指南](docs/validation.md)。
- 用户本轮明确的范围优先。默认每次只完成一个基础设施阶段或一幕及其与前一幕的衔接；严禁在一次实现中铺开六幕。
- 每次实现先写清交付范围和验收点。完成后在实施计划更新当前状态与未解决问题。

## 技术边界

- 采用 TypeScript、Vite、PixiJS v8 / WebGL、GSAP / ScrollTrigger，输出纯静态文件。依赖精确锁定。首幕为横向斜俯视、铺满视口的程序 Galaxy。
- 创作基于库的绘图、噪声、曲线、图像和缓存能力；复用素材与小型视觉组件。不要自研渲染引擎、物理引擎、通用场景编辑器或完整粒子框架。
- 主画布与场景合成共用一个 PixiJS WebGLRenderer。允许明确用途的星云、星点 shader；离屏使用受预算管理的 RenderTexture。新增全屏处理须核对像素与采样成本。
- 六幕共用一个 Renderer 和一个权威渲染调度；场景不得自行创建主 Canvas、requestAnimationFrame 循环或 ScrollTrigger。底层 Canvas API 如确有必要，只能集中在有明确用途的渲染适配器中。
- 原生滚动是故事模式的唯一进度来源。GSAP 负责进度编排和参数动画；场景消费局部进度，不读取全局滚动位置。
- 分镜顺序、权重、转场和加载入口集中在一个 manifest 中；基础设施阶段创建它。导航、滚动长度、调试定位均从该配置派生。
- 叙事姿态由进度采样；环境运动由独立时间参数控制。场景必须支持倒退、跨幕跳转、重复进入和资源释放。
- 场景仅依赖公共契约；相邻场景共享元素由转场模块传递，避免互相导入场景内部实现。
- 抽象在出现实际复用需求时提取。单幕特有的视觉逻辑和参数留在该幕目录。

## 体验与性能

- 桌面与手机分别设计构图；触摸上滑必须保留原生页面滚动。主体和必要信息不依赖 hover、设备倾斜或精确拖拽。
- 标题、说明、导航、个人信息使用语义化 DOM。Canvas 失效或 JavaScript 关闭时仍能阅读内容；尊重 reduced motion，并提供暂停环境动画的方式。
- 同时最多绘制当前幕和一个相邻幕；后台页面停止环境绘制。画质、粒子密度、DPR 和离屏缓冲遵守技术方案的预算，以实测调整。
- 随机生成使用固定 seed，并与加载顺序隔离。seek 或倒退时按已声明策略清理光迹和反馈缓冲。
- 运行依赖及正式素材随构建部署，避免把首屏绑定到第三方 CDN。素材记录来源与许可。

## 验证与交付

- 执行仓库实际提供的类型检查、构建及与改动相关的测试；尚无脚本时明确说明，不声称已经验证运行效果。
- 版本库保留工程文件、必要文档和测试源码。临时截图、录像及测试输出存放在被 Git 忽略的目录或系统临时目录。
- 时间轴、权重映射、边界和资源生命周期使用有行为价值的测试；视觉调参通过截图与浏览器验证，避免逐行复刻实现的测试。
- 每幕验证入口、主画面、出口；转场验证中点及正反滚动、直接定位。至少检查一个桌面尺寸、一个手机尺寸和 reduced motion。
- 浏览器设备模拟与手机实测分别记录。发布前核对 GitHub Pages 子路径、直接打开独立幕链接和资源失败时的表现。
- 交付说明包含本次范围、验证结果、素材缺口和下一步；发布操作按用户授权执行。

## Global Compression Preference

- When creating zip archives, use the local `zip-clean` command instead of raw `zip` so macOS metadata such as `.DS_Store` and `__MACOSX` is excluded.
- For curated delivery packages, stage only the intended files in a clean temporary directory first, then run `zip-clean <staged-folder> <output.zip>` to avoid accidentally including `.git`, secrets, local config, or unrelated files.
