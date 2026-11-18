# GCanvas Galaxy Playground：设计意图与当前实现对照

研究日期：2026-11-17。范围：用户指定的入口源码与 2026-02-25 设计记录，并追踪分布生成器、配置、粒子／星云／黑洞渲染器及 shader。仅做静态代码研究；没有运行外部 demo，也没有测得帧率或验证设备表现。

版本固定为 [master 本次读取时的提交 5c55f9d](https://github.com/guinetik/gcanvas/commit/5c55f9dc56436243827f7f1974b29bf379ecf39b)，提交时间 2026-09-12。下列十个文件均重新按完整 commit SHA 读取并核对 blob hash，避免把移动分支误当成 2 月版本。设计文档中的 Approved 是方案状态，不代表当前代码与方案逐项相同。

## 核心判断

这个作品的主体是从外部观察的、可以倾斜和放大的程序化星系。画面由“结构化分布的点状恒星 + 连续的发光气体 + 中央黑洞焦点”共同形成。真实感的关键是多尺度与明暗密度的配合：小颗粒连接成带，普通星建立纹理，少量亮星打破均匀，云气填补点与点之间的空隙。这是对源码机制的视觉解释，不是实机观感结论。[生成器](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L23-L104)、[合成顺序](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L289-L305)

2 月记录针对旧版“大圆点、三四千颗、颜色平”的问题，提出 GPU 光点、三层粒子、HII 粉色分段和旋臂云气。当前代码保留了这个方向，但已增加 GPU 程序化星云和局部黑洞光线步进，不能只按该设计记录理解当前版本。[设计记录](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/docs/plans/2026-02-25-galaxy-visual-overhaul-design.md#L6-L20)、[当前渲染器初始化](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L146-L166)

## 1. 先生成形态，再增加随机细节

默认 Spiral (SAb) 是双臂、半径 350、臂宽 40、pitch 参数 0.25、旋臂内半径 30、field 比例 0.15、bulge 半径 35，配置目标数量为 30000。还提供紧旋、开放旋臂、絮状、棒旋、透镜、椭圆、不规则等预设。[预设配置](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.config.js#L17-L185)

螺旋臂使用对数螺线：`r = spiralStart * exp(spiralTightness * theta)`，各臂按均匀角度偏移。横向散布由两个均匀随机数之和产生，中间更密；再加小幅径向扰动，形成有厚度的星带。y 是窄范围随机高度，向外逐渐减薄，所以倾斜后可见盘面厚度。生成过程不是把星点均匀撒满屏幕。[旋臂生成](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L198-L269)

旋臂外再补中央 bulge 和均匀盘面 field stars；field 的半径用 `sqrt(random)` 采样，对应圆盘面积分布。所有形态最后删除靠近中心的星点，为黑洞留出空间。注意 bulge 的注释称 concentrated，但其具体随机半径是 `random^0.3 * bulgeRadius`；不能把注释当作真实天文学密度模型。[bulge 与 field](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L282-L317)、[中心留空](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L164-L189)、[field 采样](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L665-L687)

## 2. 三层粒子制造不同尺度

按生成时的概率分配，dust 65%、普通 star 32%、bright 3%。三类复用同一粒子数据格式与 GPU 批次，layer 影响大小、亮度、透明度、色彩和闪烁。[比例](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.config.js#L269-L289)、[层属性](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L23-L59)

| 层 | 当前生成 size | 当前生成 alpha | 视觉职责 |
| --- | --- | --- | --- |
| dust | 0.8–2.3 | 0.12–0.32 | 细碎、较稳的蓝紫色颗粒 |
| star | 1.5–4.5 | 0.4–0.8 | 主体恒星纹理 |
| bright | 4–10 | 0.56–0.8 | 少量突出光点 |

这些 size 不是最终显示尺寸：GPU 路径再乘透视 scale、zoom 和 1.8，并设置至少 1.5px；dust 的基础 alpha 至少 0.3，最终所有点 alpha 至少 0.15。因此当前 dust 比方案中的“亚像素、alpha 0.05–0.2”更明显，不能直接套用文档参数描述当前画面。[最终尺寸与透明度](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L420-L442)、[方案表格](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/docs/plans/2026-02-25-galaxy-visual-overhaul-design.md#L24-L30)

## 3. 颜色随位置和区域变化

普通恒星使用红、橙、黄、黄白、蓝白、蓝六组加权色相，按径向位置插值权重：内区偏老龄暖色，外区更容易抽到年轻蓝色。dust 通常抽取 240–280 的蓝紫色；field stars 直接抽取 10–30 的红橙色，覆盖其 layer 的通常配色。[恒星色相权重](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L61-L104)、[field 特例](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L665-L687)

每条旋臂划成 10 段，每段有 15% 概率标为 HII 区；在命中的段内再以 40% 概率给粒子粉红／品红色（320–340）。这让粉色出现为局部区域，不是逐颗完全独立的彩虹点。实现没有强制 HII 只作用于 dust 与 bright，普通 star 也可能着粉色；配置中的 hiiClusterSize 并未参与本生成器的位置计算。[区域选择与赋色](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L207-L252)、[pickHue](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L82-L104)

## 4. 恒星不是硬边圆点：亮芯、彩色柔晕、加色叠加

CPU 把圆柱坐标转为三维位置，经 Camera3D 投影、按深度排序，再提交屏幕坐标、大小、颜色。GPU 使用 GL_POINTS，单次 drawArrays 绘制该批恒星；point sprite 内用半径函数形成小亮芯和指数衰减光晕，中心向白色混合，外围保留恒星色。预乘 alpha 配合加色混合，重叠区域自然更亮。[投影与排序](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L409-L458)、[点精灵 shader](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/shaders/point-sprite-shaders.js#L72-L107)、[批绘制](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/webgl-particle-renderer.js#L332-L375)

这里没有每颗星单独执行全画布 blur，也没有整个星系的真实光传输。其辉光主要来自点精灵局部亮度分布与叠加。[glow shader](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/shaders/point-sprite-shaders.js#L72-L107)、[加色设置](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/webgl-particle-renderer.js#L111-L124)

## 5. 星云当前已是独立 GPU 云气层

主路径先把真实初始星点的 x/z 位置栅格化到 64×64 密度图，做三轮 5×5 box blur，归一化后上传纹理。shader 以这张图约束气体出现的位置；因此不同星系形态可以共用同一个云气 shader。[密度图初始化](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/webgl-nebula-renderer.js#L30-L33)、[生成密度图](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/webgl-nebula-renderer.js#L273-L340)

每个屏幕像素逆向求回星系平面的坐标，使云气跟随相机倾斜、Y 旋转和缩放。然后组合 spiral noise、不同频率 FBM 细节与缓慢变化的时间切片，再乘径向遮罩和星点密度。中心与外沿淡出，避免整张屏幕被同样浓的雾填满。[噪声](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/shaders/nebula-shaders.js#L132-L173)、[逆投影与遮罩](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/shaders/nebula-shaders.js#L204-L284)

云气的颜色独立使用 H-alpha、OIII、SII、H-beta 启发的红、青绿、红橙、蓝色混合；alpha 由 density × intensity 决定（当前 intensity=0.4），以 lighter 合成到主 Canvas。它与 HII 粒子区域并非同一套空间标签，不应说成粉色星云一定逐段对应 HII 星点。[发射色](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/shaders/nebula-shaders.js#L177-L198)、[最终输出](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/shaders/nebula-shaders.js#L283-L300)、[主画布合成](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L331-L364)

文档计划的“每臂约 20 个径向渐变采样点”仍存在，但当前只在 WebGL 星云不可用时执行；实际采样还受随机 layer===star 和半径裁切影响，不能保证每臂正好 20 点。此降级分支对无旋臂形态没有 _armPoints，因此不会生成同等的气体云层。[降级绘制](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L361-L407)、[采样条件](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L269-L281)、[无臂元数据](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L537-L537)

dust 在这里主要是发光颗粒和发光气体的视觉语汇。代码没有以尘埃光学厚度衰减背景恒星的遮挡／消光过程；设计记录中提到 dust lanes，不等于实现了真正的暗尘埃带。[加色粒子](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L146-L153)、[云气最终输出](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/shaders/nebula-shaders.js#L283-L300)

## 6. 中央黑洞是局部强化的构图焦点

实际合成顺序是：黑底 → 低透明径向 haze → 星云 → 恒星 → 黑洞 → UI。黑洞最后以 source-over 贴到中心，能够覆盖背后亮点；中心留白也避免视觉拥挤。[顺序](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L289-L305)、[黑洞合成](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L513-L546)

当前黑洞在小离屏 WebGL 画布中光线步进（最多 420 步）：用简化引力弯曲光线，穿过薄吸积盘时累积颜色，并用 FBM、环状纹理、类 Doppler 明暗差、光子环、暖色边缘与黑色阴影形成体积。画布尺寸随 zoom 变化，盘外半径与本星系核心尺度关联，避免远景时黑洞过大。[黑洞 shader](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/shaders/blackhole-shaders.js#L31-L193)、[尺度约束](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L513-L541)

这是视觉近似，不是广义相对论精确模拟；它也不采样已经绘好的整片星空，因此不会真正把远处所有背景恒星图像一起扭曲。函数 _drawJets 存在，但调用被注释，当前 shader 主体也没有实际喷流绘制分支。[局部 shader 输入](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/shaders/blackhole-shaders.js#L26-L29)、[黑洞调用与 jets 注释](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L504-L510)

## 7. 运动来自几个互相独立的慢变量

恒星保留半径和高度，只更新 angle，速度是 `0.033 / (max(r,20)/20)^0.35`，内快外慢；这是受轨道启发的差速动画，没有 N-body 力求解，指数也并非严格 Kepler 角速度。普通星和亮星以 `0.7+0.3*sin(time*2.5+phase)` 闪烁，dust 不闪烁。云气则统一以 0.02 rad/s 转动，噪声时间轴速度为 0.008。[更新](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L265-L286)、[速度函数](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L689-L696)、[闪烁](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L431-L437)、[星云时间](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/shaders/nebula-shaders.js#L264-L272)

相机支持拖动倾斜与惯性，缩放向 targetZoom 插值；点击暂停星系时间、双击复位相机及缩放。暂停判断在 camera.update 之后，因此暂停后仍可以查看不同角度。它是交互式观测器的运动方式，没有滚动驱动叙事。[相机](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L88-L104)、[手势](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L122-L140)、[暂停](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L265-L286)

## 8. 设计记录与 master 的主要差异

| 2 月方案 | 当前 master |
| --- | --- |
| 目标约 10k–18k | 预设 20k–36k，默认 30k；实际数量另受生成筛除／补充影响 |
| dust 0.5–1.5px、很低 alpha | 生成和最终显示都增强，具有尺寸与 alpha 下限 |
| 按区域简单取色 | 普通恒星使用谱型启发的径向权重混色 |
| 旋臂 2D 渐变作气体 | 64×64 星点密度图 + 全屏 GPU 程序化气体；2D 作降级 |
| 增强 2D 吸积盘与光环 | 独立局部 WebGL 光线步进黑洞 |
| 可选喷流 | 调用关闭，当前不是画面默认组成 |

来源：[方案全篇](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/docs/plans/2026-02-25-galaxy-visual-overhaul-design.md#L6-L79)、[当前配置](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.config.js#L17-L185)、[渲染路径](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L146-L180)、[glow shader](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/shaders/point-sprite-shaders.js#L72-L107)

## 9. 需要保留的限制

- 预设 starCount 是生成预算／UI 标签，未必等于最终屏幕数量：半径外样本被跳过，bulge 可能额外添加，中心点被删除。GPU 容量固定 30000，updateParticles 又取 min；某些预设超过容量时可能被截断，不能把 preset 数字当成实际绘制统计。[生成路径](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L198-L317)、[容量](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L146-L153)、[裁切](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/webgl-particle-renderer.js#L271-L278)
- 密度图只在初始化／regenerate 重建，随统一 galaxyRotation 旋转；恒星按半径差速转。因此气体初始跟随恒星的密度结构，但长期不能保证持续贴合实时旋臂。这是基于更新代码作出的推论。[重建入口](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L169-L182)、[不同时间轴](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L279-L285)、[密度采样](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/shaders/nebula-shaders.js#L273-L280)
- 大量位置、颜色、layer 和 _nebulaSeed 使用 Math.random，没有将固定 seed 贯穿生成器；相同参数 regenerate 后不能确定性复现。[随机生成](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L217-L269)、[seed 更新](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L155-L172)
- 三个 WebGL 离屏渲染器各拥有上下文，最终贴回主 2D Canvas。CPU 每帧仍做全部投影、颜色转换、对象数组生成与排序；“单次 draw call”只适用于恒星批次，并非整个画面只有一个绘制调用，也不等于性能已经验证。[CPU 循环](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy-playground.js#L409-L458)、[密度 quad](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/webgl-nebula-renderer.js#L145-L149)、[黑洞 quad](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/webgl-blackhole-renderer.js#L119-L120)

## 与当前项目的关系

这份笔记研究的是上游固定提交，并非当前本地实现说明。当前项目已使用 PixiJS / WebGL；取景、色彩和性能边界以 [首幕基线](../starfield.md) 与 [技术方案](../technical-plan.md) 为准。

本地复用并注明来源的是 noise.ts 中的噪声辅助函数；分布生成、固定 seed、横向倾斜投影、局部 HII 配色、光点与资源生命周期由本项目组织。没有整体复制 GCanvas 框架、交互相机或 raymarch 黑洞。上游 package.json 声明 ISC，出处与声明保存在 public/licenses/gcanvas.txt。
