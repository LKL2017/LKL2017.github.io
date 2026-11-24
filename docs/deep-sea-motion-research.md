# 「时间的深海」水光与游动调研

2026-11-24

建议下一轮先做三个可单独切换的对照。水光试多方向、局部消隐的弱光纹。鲸试有推进、有滑行的尾摆，并让尾叶随尾柄运动。鱼群试游过一段路再转弯，让转向从前鱼传到后鱼。三种方案都可以在现有 PixiJS 场景里按环境时间直接采样，沿用星点动物和单 Renderer。 [分镜](storyboard.md#5-时间的深海--deep-sea-of-time--已实现) · [技术方案](technical-plan.md#性能预算)

## 水光

截图中连续的浅蓝波带位于画面上沿。源码把纵向波、两项横向扰动合成一个相位，再用 `smoothstep` 提取亮带。它们共用同一套纵向间距和深度衰减，容易读成整排平移的装饰。主画面下半部的水波权重 `exp(-17y)` 在 `y = .5` 只剩顶部的约 0.02%，那里主要能看到缓慢横移的漫光。退潮还有一条单独的正弦边界，会随转场扫过底部。如果反馈指的是主画面底部，先测试深层漫光的局部变化。如果指的是临近退场时从底部扫过的波纹，单独比较退潮边界。 [水层着色器](../src/scenes/deep-sea-of-time/water.ts#L32-L58)

| 原始资料 | 做法和与本幕的关系 |
| --- | --- |
| GPU Gems · Mark Finch 的实时水体方案 | §1.2–1.2.1 将多个波分配不同的方向、波长、速度和振幅，缓慢替换波以降低重复感。适合借来做弱光纹的骨架。可以在现有 Mesh 片元内试 2–3 个独立斜向波，再让亮度在横向和深度上局部消隐。原文有公式和示意图。 [原文](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models) |
| PixiJS v8 · Fish Pond | 官方循序教程用平铺水纹加位移滤镜给池塘制造变化。位移滤镜用另一张纹理的红绿通道偏移目标像素，并涉及离屏渲染。适合对照轻微折射如何改变观感。现有背景直接由片元着色器生成，在原有采样里扰动坐标容易先看到效果。 [教程与代码](https://pixijs.com/8.x/tutorials/fish-pond) · [滤镜文档](https://pixijs.com/8.x/guides/components/filters#displacementfilter) |
| Three.js Demos · Underwater Scene | 页面可分别检查焦散、光束和浑浊度。作者用随时间变化的 Voronoi 图样近似焦散，并加在朝上的地形和珊瑚上。说明写到叠加两层，公开代码片段演示一层。可借局部光斑的断续感，本幕下半部没有明确的海床承接面，密集网纹会改变空间的读法。 [演示、说明和片段](https://threejsdemos.com/demos/architecture/underwater) |
| Evan Wallace · WebGL Water | 通过光线折射的汇聚在池底、墙和球体上生成焦散，源码把焦散与水面模拟分开处理。适合看光斑如何出现、拉开和重组。全套效果依赖接收表面及额外渲染过程，当前场景的弱散光可先用同一遍背景绘制近似。 [演示](https://madebyevan.com/webgl-water/) · [作者解说](https://medium.com/@evanwallace/rendering-realtime-caustics-in-webgl-2a99a29a0b2c) · [渲染源码](https://github.com/evanw/webgl-water/blob/master/renderer.js) |

水光对照先保持平均亮度接近，便于判断自然感是否来自运动本身。保留顶部光源，比较多方向、短段亮纹。再单开一版，只把下半部现有漫光拆成少量低对比度、淡入淡出的局部光斑。若能复现退潮边界问题，固定转场进度比较边缘的局部宽度和弧度变化。 [水层着色器](../src/scenes/deep-sea-of-time/water.ts#L34-L58)

## 鲸

当前鲸已经有从后躯传向尾柄的波形。横移以 43 秒的等速循环为主，尾摆以约 4.3 秒为周期持续运行，胸鳍也由相同的基础相位驱动。尾叶分支覆盖先前的纵向形变，尾柄和尾叶根部的位移分别计算。俯仰由独立表达式给出，和曲线路径的切线没有显式约束。这几个点值得优先对照，尤其是尾柄接起来是否自然，以及尾摆之后有没有看得出的滑行。 [鲸姿态源码](../src/scenes/deep-sea-of-time/whale.ts#L84-L128)

- **Three.js 骨架游动演示。** Parametric Fishes 可以切换虎鲸、蓝鲸和多种鱼。源码用一条随头尾坐标和时间变化的中心线形成行波，鳍的拖曳还可以读取对应部位的运动速度。它适合作为形变参考。我们可以让尾柄和尾叶继承同一中心线的位置和切线，再把尾叶投影压缩作为局部动作。该演示逐帧累积相位，本幕更适合从同一个环境时间直接求姿态。 [可调演示](https://fishes.exe.xyz/) · [游动源码](https://github.com/anselm/parametric-fishes/blob/main/src/rig/swim.js#L49-L84) · [预设与实现说明](https://github.com/anselm/parametric-fishes)
- **鲸的推进、滑行和姿态。** Gough 等用标记数据分析了包括座头鲸在内的须鲸常规游动，记录了推进时的背腹向摆动。Aoki 等从标记的座头鲸数据中识别出无划尾的滑行时段，分析排除了冲刺捕食。Iwata 等则记录了休息中的座头鲸近水平漂游的姿态。Segre 等的补充视频记录了冲刺捕食时强烈的胸鳍划动，可作为更激烈动作的对照。每次摆尾与滑行的时长留给本幕原型试验。 [推进运动学](https://pmc.ncbi.nlm.nih.gov/articles/PMC8317509/) · [滑行数据](https://pmc.ncbi.nlm.nih.gov/articles/PMC6042725/) · [休息行为论文与图 1](https://research-repository.st-andrews.ac.uk/bitstream/handle/10023/21642/Iwata_2021_BP_omnidirectional_video_logger_CC.pdf?sequence=1) · [胸鳍研究与补充视频](https://www.sciencedirect.com/science/article/pii/S0960982217306292)

先对照两版节奏。第一版让一两次较清晰的尾摆之后接一段幅度更低的滑行，给摆尾后的横移一点迟到的加速与缓慢衰减。第二版维持连续但变化较大的尾摆，单看共享尾柄和路径切线能改善多少。两版都给头部较小的位移，让胸鳍在进入弧线和余势修正时才更明显。检查尾根星点是否连贯、滑行时是否仍有前进感、手机上是否能读出长胸鳍和双叶尾。

## 鱼群

当前三群鱼有固定中心、不同椭圆和个人相位，尾巴也有个人摆动。头朝向取基础弧线切向，鱼的最终位置还会叠加横向、纵向偏移和漂移，这些项没有完整进入朝向计算。持续在固定范围转圈，可能让队形更像在原地循环。现有沿弧段错峰采样已有传递转向的雏形，可以先放大这件事在画面上的可读性。 [鱼群源码](../src/scenes/deep-sea-of-time/fish.ts#L54-L94)

| 原始资料 | 做法和与本幕的关系 |
| --- | --- |
| Three.js Demos · Underwater Scene | 五群鱼随各自缓慢游移的中心运动，鱼按各自的偏移和速度朝向。适合对照移动群中心能否削弱固定轨道感。作者说明描述了鱼群；页面代码片段专攻水光。 [演示与作者说明](https://threejsdemos.com/demos/architecture/underwater#how-it-works) |
| WebGL Aquarium | 源码按个体生成速度和路径半径，分别算当前位置、朝向目标与尾摆相位。可对照如何让行进和摆尾分开控制，也能看到仅有个体差异的固定轨迹是什么效果。 [演示](https://webglsamples.org/aquarium/aquarium.html) · [鱼群渲染源码](https://github.com/WebGLSamples/WebGLSamples.github.io/blob/master/aquarium/aquarium.js#L1317-L1353) |
| Thanh Tran · Fish Boids | 作者用低成本鱼片加摆尾，群运动来自 Boids。适合看相邻个体对齐、分隔和聚合如何让队形重组。实时模拟会引入上一帧状态，若以后需要群体对外界作反应，仍需解决随机访问、回放和手机性能。 [演示](https://labs.int3ractive.com/javascript/canvas/fish-boids/) · [作者解说](https://int3ractive.com/blog/2012/fish-boids-threejs-demo/) · [源码目录](https://github.com/trongthanh/labs.int3ractive.com/tree/gh-pages/javascript/canvas/fish-boids) · [Reynolds 原始说明](https://www.red3d.com/cwr/boids/) |
| Lecheval 等 · 鱼群集体掉头实验 | 实验中的一类小鱼往往由前方个体先掉头，后鱼依次接上，转弯前还出现群体减速。图 1 和图 3 能对照个体路径与时间差。本幕只需要复用转向传递的观感，具体时长可按视口和鱼群速度调。 [作者存档全文](https://vlecheval.eu/papers/lecheval2018_postprint.pdf) |

先从近处一群做对照。给群体一条有直行段和弯道的缓慢路径，后鱼按距离错峰通过同一段弯道。让纵向队列在转弯前稍收拢、出弯再拉开。方向以个体最终位置的相邻时间采样差估算，横向漂移和尾点摆动继续提供每条鱼的差异。若对照显示仅改变群中心和朝向就够清楚，可以保留更简单的版本。

## 下一轮对照与验收

| 对照 | 比较时看什么 |
| --- | --- |
| 水光 | 看同一亮度下波带是否仍整屏同步横移，深处光斑是否能缓慢出现和消退，暗水层和中央星体是否仍清楚。单独检查退潮边缘。 |
| 鲸 | 看一段完整划尾与滑行，尾根连接、脸和胸鳍是否稳定，鲸是否像先有推进再通过水体。看手机完整尾叶和离场。 |
| 鱼群 | 跟踪近处一群的领头、群中和末尾三条鱼，查看它们是否先后过同一个弯。对照实际游向和朝向，检查小屏是否还能读出近远层次。 |

同一画质和环境时间分别录当前版与单项新版，桌面 1440×900、手机模拟 390×844。第五幕 `.42` 停留观察，另外检查 4→5 `.14`、`.43` 和入水完成，5→6 `.33` 退潮、`.53` 黑场。固定环境时间，核对正反滚动、直接定位、独立观看、暂停及减少动态效果。水光优先在现有背景绘制内验证，新增全屏采样再测像素和帧耗时。 [验证指南](validation.md#深海退场与草坡星空) · [性能预算](technical-plan.md#性能预算)

本机 Chrome 采到了 WebGL Water 和 Fish Boids 的不同动画帧。WebGL Water 的水面、池底和池壁各自呈现出随时间变化的纹理与亮斑。Fish Boids 的队形发生变化，但不少鱼片在本机呈黑色矩形，单鱼姿态以作者说明与源码为准。PixiJS 的官方教程正文可读，内嵌画布在本轮未绘制。Three.js Demos 和 Parametric Fishes 的演示在 Chrome 加载超时，已查阅公开说明或源码。WebGL Aquarium 查阅了源码。

对场景的成因判断来自现有源码和用户截图，对照方案的视觉效果待原型确认。现有基线通过 `npm run check`（类型检查、30 项单元测试和生产构建）及 `npm run test:e2e -- tests/browser/deep-sea.spec.ts`（开发服务器上的 3 项 Chrome 用例，含桌面和手机模拟的减少动态效果）。手机真机表现待测。参考演示和研究资料用于观摩，原型可以沿用项目现有的程序素材。
