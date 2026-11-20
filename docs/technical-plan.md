# 技术方案

更新：2026-11-20。当前架构为 **TypeScript + Vite + PixiJS v8 / WebGL + GSAP / ScrollTrigger + 语义 DOM**。首幕向外星流与黑底星点已获认可，保留 2.9 秒首幕入场与亮芯流动彩带；第二幕通过 [共享星河接续](butterfly.md) 连入，当前范围见 [实施计划](implementation-plan.md)。

## 范围

六幕顺序逐幕实现；当前启用 starfield 与 stardust-butterfly。两幕保留固定斜俯视的 Galaxy、纯黑背景和清晰星点，第二幕只将少量原星辰化为随旋臂流动的蝶；没有拖拽镜头、缩放手势或可见文案。其余四幕不在本轮范围。静态文件面向 GitHub Pages，运行依赖打包本地化，尚未发布。

## 渲染与调度

```text
原生滚动 → 一个 ScrollTrigger → manifest 区间映射 → 当前幕 q / 转场 e
                                                        ↓
GSAP ticker → 统一环境时间 t → Scene.sample / render → Pixi WebGLRenderer
                                                        ↓
                      单幕/共享银河边直接绘制；普通交叉淡化才使用两个 RenderTexture
```

- Renderer 在初始化前显式注册 mesh/graphics 绘制模块，避免生产分块把注册延迟到场景载入后导致黑屏。Renderer 是唯一 WebGLRenderer，负责主 Canvas、RenderTexture、纹理、DPR、resize、context lost 与清理。不创建 Pixi Application / ticker；仅由现有 GSAP 帧驱动提交。
- LatestFrame 保留最多一个进行中的提交与一个待替换帧；渲染错误进入可恢复出口。
- Scene 的 view 为 Pixi Container；sample 消费 q/t/seed/viewport/quality/reducedMotion、可选 reveal 和首次呈现时间 activationTime，render 更新当前状态。reveal 是相邻边传入的局部共享元素进度；场景不读取全局滚动、不创建 Canvas、RAF 或 ScrollTrigger。
- SceneManager 管理最多两幕、异步取消、重试及资源作用域。GPU 资源以 acquire 顺序注册，释放时逆序清理消费者与纹理；dispose 幂等，取消后的注册立即释放并拒绝。
- Shader 仅限明确用途的银心与批量星点，不实现通用引擎、物理或粒子框架。使用 WebGL 后端；未增加 WebGPU/WGSL 路径。

## 时间与可逆性

q 表达叙事姿态，t 表达停留时的环境运动。首幕不消费 q 改变构图；滚动通过manifest推进相邻幕交接。入场与所有首幕姿态由绝对 t 采样，没有反馈缓冲；暂停、页面隐藏冻结环境时间。恢复时限制 dt，reduced motion 直接完成首幕展开，第二幕展示完整静态蝶形，默认暂停环境动态。

每幕固定 seed；首幕使用局部 PRNG，生成结果不受访问顺序、视口和其他幕影响。流动星点使用固定对数旋臂和倾斜投影，无整体旋转相位。星流按 `fract(initialPhase + flowPhase × speedFactor)` 采样，半径单调增加，角度沿对数螺旋推进，横向散布随半径自然展开；循环边界先淡出再淡入。中央与背景星位置固定。调速补偿流动/色场/闪烁的相位，重播清零偏移并回到 t=0；固定 t/seed 可复现。

## manifest 与资源窗口

顺序、权重、checkpoint、加载入口和相邻边仅在 manifest 中配置。编译“场景 → 转场 → 场景”各段，起终点由累计权重/总权重计算；左闭右开，最后段包含终点。导航、滚动长度、调试定位从同一配置派生。

只加载当前幕和至多一个相邻幕；快速跳转取消无关准备，旧异步结果不得覆盖当前目标。相邻幕通过公共契约及转场模块协作，不互相导入内部实现。当前共享银河底景提取到 src/visuals/galaxy/，两个场景入口均依赖该组件。

## 合成与公共契约

Scene.prepare(context, signal)、resize、sample、render、reset、dispose 生命周期保留；view 是 Pixi Container。context 提供固定 seed、托管纹理创建/加载、own 与 invalidate。

单幕直接绘制其 Container，不生成全屏 CPU 材质。转场在同一 GPU 上下文渲染两幅完整画面到 RenderTexture，A 不透明，B 按 e 覆盖，得到 `(1-e)A + eB`；禁止把两幅画面均按互补透明度 source-over，避免中点变暗。转场结束立即释放两张共享纹理。

上段适用于 crossfade。star-to-butterflies 边从开始就只采样/绘制第二幕，传入 reveal=e，由它绘制同一星河和局部星辰转化；首幕仅维持准备以支持反向滚动。固定 t 时 e=0 与原首幕像素一致，不经过双银河叠加。当前 manifest 没有 crossfade，因此主画布只预留/使用一个表面；未来启用 crossfade 时仍恢复三表面预算。

两幕使用共同 Galaxy seed=20261116，蝴蝶错峰、飞行路径与局部尘点使用第二幕 seed=20261120。CPU 的轨迹采样复用相同半径、pitch、lane、初相及速度因子，源星通过 gl_VertexID/4 与当前及已消耗源星隐藏权重交接（容量384，两对ID/权重打包为一个vec4，共192向量，实际条数驱动循环）。原首幕仍使用未添加源星循环的 STAR_VERTEX；只有第二幕使用扩展的 MORPH_STAR_VERTEX。

相同 GL program 可被多个 Shader 实例缓存复用，单幕清理时只销毁自己的 Shader 实例，程序最终由 Renderer 释放全局资源。避免退出首幕时销毁仍被第二幕核球使用的程序。

## 首幕实现

- 双对数旋臂、横向散布、中央暖星与盘面散星；dust/star/bright 分层，局部 HII 粉色区。
- 一次生成 28k 星点的静态几何，arm 星点复用 aStar.xy 储存初相与横向散布，标量 aPopulation 编码双臂/核球/远景。顶点 shader 计算向外轨迹、循环淡入淡出、倾斜投影与闪烁；核球/远景保留半径和角度。沿用原顶点缓冲约 6.9 MB，无新纹理/反馈缓冲/全屏 pass；片元 shader 绘制清楚的圆形亮芯与微弱短光晕。手机按固定 rank 显示约 55%，节能档进一步减少；几何仍为完整 28k，不能把可见比例当成顶点工作量减少。
- 背景为纯黑，移除星云噪声、远景薄雾、密度纹理与对应调参项；运行时不再生成 96×96 纹理。星点片元以 CSS 像素定义最小亮芯半径 .48，并使用 fwidth 平滑边缘，强化核心亮度、收小光晕。星点 shader 显式声明 GLSL ES 3.0。
- 入场显现半径和前沿亮度由 GSAP 缓动采样，2.9 秒完成。短时速度提升使用解析积分，结束后导数为 1，保证稳定态流速与此前一致。main 在资源可见首帧后推进环境时间，q/resize 不触发入场；SceneFrame 的可选 reducedMotion 明确要求直接完成显现，重播保持该偏好。
- 只染普通/亮星的亮芯，掩码跳过细星尘、银心与远景。四个 RGB palette uniform 在 vertex shader 根据 `(phase - ribbonPhase) / width` 插值，结果经 varying 送入片元；色段随流动相位向外移动，两臂错开 .125 个周期。宽度 .5–2、色速 0–3，默认蓝紫/80%/1×。单色对照仍可使用 coreTint。DEV 面板与 URL 解析不进入生产构建；运行默认配色随 shader 部署。调色只更新 uniform，无几何重建、纹理、新全屏 pass 或独立循环。
- 银心为独立的简单全屏 pass，以三重径向衰减形成暖白核心、淡金核球和琥珀外晕，周围底色为黑。投影比盘面更饱满，中心星点连续；无噪声、黑孔、圆环、raymarch 或反馈缓冲。正式页面仅保留图标控制；开发调参按需显示。
- 桌面和手机分别设定取景尺度与中心，保留倾斜旋臂的识别度；屏内旋转固定为 0，所有尺寸的椭圆长轴均水平，默认半径按倾斜盘面反算视口最远角，再预留外围淡出余量，采用铺满取景并允许外围旋臂出画。远景星使用独立铺开尺度。使用统一盘面投影而非整幅 Canvas 压扁。

## 性能预算

初始目标：桌面 60fps，手机稳定 30fps 起步；是否达标以实际设备测量为准。DPR 上限 1.5，节能档 1。主画布与所有纹理的像素预算桌面 12M、手机 4M；普通 crossfade 存在时预留三张全尺寸表面，当前共享银河边只使用一张。单份星河 GPU 几何约 6.9 MB 的数组数据单独说明；相邻两幕准备时暂持两份，第二幕另有有界的小型翼面与星点数组。它们不包含在 backing pixels 中；浏览器与驱动还有额外开销，像素预算不是总显存保证。

首幕无全屏纹理缓存池与噪声采样，重点控制星点过绘制与动态频率。节能档沿用原 DPR 和可见星点比例策略，避免频繁重建；沿用 measureViewport 与自动画质逻辑。绘制密度仍由用户另行决定。

后台不绘制。preserveDrawingBuffer 保留暂停帧供截图/导出；有运行开销，后续真机测量若显示瓶颈再评估。CPU 提交耗时不等于 GPU 完成耗时；当前采样只报告浏览器绘制间隔。

第二幕每臂 5 个名额的事件边界使用绝对环境秒数；首次真正呈现后启动错峰队列，预载不启动。main按场景ID保留activationTime，普通seek/反向/资源重载不重置，显式重播才归零。源星锚点随原星流，蝶身在其附近作固定seed短弧游移；星流速度为0时仍可自主飞行。出生、离场与补生不依赖中间渲染帧。完整蝶身/翼拍范围持续离屏.25秒后，等待.15–.45秒补生；已消耗源星保留隐藏至本次循环结束。历史缓存按名额有上限，超出缓存的倒退从固定起点重建。翼面使用有限的标准 Mesh 顶点更新，星尘使用一个有界点 Mesh；没有通用物理、独立时钟、反馈纹理或额外全屏后处理。

## 体验、故障与部署

语义内容由 HTML 提供，Canvas 对辅助技术隐藏。触摸使用原生页面滚动，不由相机截获。JavaScript 关闭、WebGL 不可用或资源失败时保留 CSS 简化星点和屏幕阅读器说明；模块错误刷新当前 URL，准备错误局部重试。context lost 释放旧场景和 renderer，用户可重新载入。

入口保留首页、#scene=starfield、#scene=stardust-butterfly 及对应 ?mode=solo&scene=…；不使用需服务端 fallback 的 history 路径。图标式上一幕/下一幕和语义说明从 manifest 内容派生，reduced motion 中也能定位另一幕。素材路径使用 Vite / BASE_URL；构建检查 Pages 子路径。发布工作流仍需明确授权，当前未上线。

官方依据：[Pixi 渲染器](https://pixijs.com/8.x/guides/components/renderers)、[Mesh](https://pixijs.com/8.x/guides/components/scene-objects/mesh)、[shader](https://pixijs.com/8.x/guides/components/filters)。来源分析见 [GCanvas 来源](references/gcanvas-galaxy-design-study.md)，当前首幕见 [首幕基线](starfield.md)，验证与限制见 [验证记录](validation.md)。
