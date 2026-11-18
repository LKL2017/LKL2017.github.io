# 技术方案

更新：2026-11-18。当前架构为 **TypeScript + Vite + PixiJS v8 / WebGL + GSAP / ScrollTrigger + 语义 DOM**。首幕视觉已获用户接受，当前范围见 [实施计划](implementation-plan.md)。

## 范围

六幕顺序逐幕实现；当前仅启用首幕 starfield。首幕采用固定斜俯视的 Galaxy 与连续蓝紫程序星云，没有拖拽镜头、缩放手势或可见文案。后续场景与转场按单独交付展开。静态文件部署至 GitHub Pages，运行依赖打包本地化。

## 渲染与调度

```text
原生滚动 → 一个 ScrollTrigger → manifest 区间映射 → 当前幕 q / 转场 e
                                                        ↓
GSAP ticker → 统一环境时间 t → Scene.sample / render → Pixi WebGLRenderer
                                                        ↓
                                     单场景直接绘制；转场使用两个 RenderTexture
```

- Renderer 在初始化前显式注册 mesh/graphics 绘制模块，避免生产分块把注册延迟到场景载入后导致黑屏。Renderer 是唯一 WebGLRenderer，负责主 Canvas、RenderTexture、纹理、DPR、resize、context lost 与清理。不创建 Pixi Application / ticker；仅由现有 GSAP 帧驱动提交。
- LatestFrame 保留最多一个进行中的提交与一个待替换帧；渲染错误进入可恢复出口。
- Scene 的 view 为 Pixi Container；sample 消费 q/t/seed/viewport/quality，render 更新当前状态。场景不读取全局滚动、不创建 Canvas、RAF 或 ScrollTrigger。
- SceneManager 管理最多两幕、异步取消、重试及资源作用域。GPU 资源以 acquire 顺序注册，释放时逆序清理消费者与纹理；dispose 幂等，取消后的注册立即释放并拒绝。
- Shader 仅限明确用途的星云与批量星点，不实现通用引擎、物理或粒子框架。使用 WebGL 后端；未增加 WebGPU/WGSL 路径。

## 时间与可逆性

q 表达叙事姿态，t 表达停留时的环境运动。首幕不消费 q 改变构图；滚动预留给后续幕间衔接。所有首幕姿态由绝对 t 采样，没有反馈缓冲；暂停、页面隐藏冻结环境时间。恢复时限制 dt，reduced motion 默认暂停并缩短轨道。

每幕固定 seed；首幕使用局部 PRNG，生成结果不受访问顺序、视口和其他幕影响。盘面星云与旋臂星点使用相同的星系平面、倾斜投影和旋转相位；远景薄雾与背景星位置固定，不参与盘面旋转。调速时补偿相位保持连续，重播回到 t=0；固定 t/seed 可复现。

## manifest 与资源窗口

顺序、权重、checkpoint、加载入口和相邻边仅在 manifest 中配置。编译“场景 → 转场 → 场景”各段，起终点由累计权重/总权重计算；左闭右开，最后段包含终点。导航、滚动长度、调试定位从同一配置派生。

只加载当前幕和至多一个相邻幕；快速跳转取消无关准备，旧异步结果不得覆盖当前目标。相邻幕通过公共契约和未来的转场模块协作，不互相导入内部实现。

## 合成与公共契约

Scene.prepare(context, signal)、resize、sample、render、reset、dispose 生命周期保留；view 是 Pixi Container。context 提供固定 seed、托管纹理创建/加载、own 与 invalidate。

单幕直接绘制其 Container，不生成全屏 CPU 材质。转场在同一 GPU 上下文渲染两幅完整画面到 RenderTexture，A 不透明，B 按 e 覆盖，得到 `(1-e)A + eB`；禁止把两幅画面均按互补透明度 source-over，避免中点变暗。转场结束立即释放两张共享纹理。

## 首幕实现

- 双对数旋臂、横向散布、中央暖星与盘面散星；dust/star/bright 分层，局部 HII 粉色区。
- 一次生成 28k 星点的静态几何，顶点 shader 计算旋转、倾斜投影与闪烁，片元 shader 绘制亮芯和彩色柔晕。手机按固定 rank 显示约 55%，节能档进一步减少；几何仍为完整 28k，不能把可见比例当成顶点工作量减少。
- 96×96 双通道纹理记录旋臂密度与局部 HII 区域，背景星和 bulge 不参与气体密度。低频质量、柔和明暗与细云缘叠加到连续宽旋臂，蓝紫为主色，少量粉色由 HII 区域决定。shader 对屏幕坐标做固定倾斜盘面的逆投影，与恒星顶点的正向投影匹配；仅光点中心被投影，光晕保持圆形。乘法暗尘遮罩已移除，避免形成孤立黑色块。云气、固定远景薄雾及简化暖核在同一 pass 生成。
- 仅有简化中央暗核/暖光环；没有移植原演示的独立黑洞 raymarch 或交互控制面板。正式页面仅保留图标控制；开发调参按需显示。
- 桌面和手机分别设定取景尺度与中心，保留倾斜旋臂的识别度；屏内旋转固定为 0，所有尺寸的椭圆长轴均水平，默认半径按倾斜盘面反算视口最远角，再预留外围淡出余量，采用铺满取景并允许外围旋臂出画。远景星使用独立铺开尺度。使用统一盘面投影而非整幅 Canvas 压扁。

## 性能预算

初始目标：桌面 60fps，手机稳定 30fps 起步；是否达标以实际设备测量为准。DPR 上限 1.5，节能档 1。主画布与所有纹理的像素预算桌面 12M、手机 4M；存在转场时预留三张全尺寸表面。GPU 几何约 6.9 MB 的数组数据单独说明，不包含在 backing pixels 中；浏览器与驱动还有额外开销，像素预算不是总显存保证。

首幕无全屏纹理缓存池；程序星云直接按主表面分辨率运行，实际细节受 GPU 采样成本影响。首先控制噪声采样、过绘制和动态频率，再考虑分辨率。节能档降低 DPR、细噪声层与可见星点比例，固定质量以免频繁重建。

后台不绘制。preserveDrawingBuffer 保留暂停帧供截图/导出；有运行开销，后续真机测量若显示瓶颈再评估。CPU 提交耗时不等于 GPU 完成耗时；当前采样只报告浏览器绘制间隔。

## 体验、故障与部署

语义内容由 HTML 提供，Canvas 对辅助技术隐藏。触摸使用原生页面滚动，不由相机截获。JavaScript 关闭、WebGL 不可用或资源失败时保留 CSS 简化星点和屏幕阅读器说明；模块错误刷新当前 URL，准备错误局部重试。context lost 释放旧场景和 renderer，用户可重新载入。

入口保留首页、#scene=starfield、?mode=solo&scene=starfield；不使用需服务端 fallback 的 history 路径。素材路径使用 Vite / BASE_URL；构建检查 Pages 子路径。发布工作流仍需明确授权，不在首幕迁移时上线。

官方依据：[Pixi 渲染器](https://pixijs.com/8.x/guides/components/renderers)、[Mesh](https://pixijs.com/8.x/guides/components/scene-objects/mesh)、[shader](https://pixijs.com/8.x/guides/components/filters)。来源分析见 [GCanvas 研究](references/gcanvas-galaxy-design-study.md)，当前首幕见 [首幕基线](starfield.md)，验证与限制见 [验证记录](validation.md)。
