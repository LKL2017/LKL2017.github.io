# 验证记录

更新于 2026-11-24。故事首页从冷色星点开始，原生滚动贯穿六幕，星伞分雨后接续停雨、收伞、深海与小鹿看星辰。各幕可独立观看。

## 当前自动检查

| 命令 | 结果 |
| --- | --- |
| `npm run check` | 类型检查、30 个 Node 测试、生产构建通过 |
| `npm run test:e2e -- --retries=1` | 最终运行的 39 个 Chrome 浏览器测试全部通过 |
| `npm run test:pages` | 5 个 `/phase-one/` 生产子路径测试通过 |
| `git diff --check` | 通过 |

自动检查覆盖时间轴与资源生命周期、原生滚轮与模拟触摸、双向滚动限额、日食复光、星体变形及开伞间距。也检查首幕加载接管、米字星芒与箭头重绘、独立观看与补生、暂停和后台、减少动态效果、故障恢复及 Pages 深链接。

## 深海退场与草坡星空

Chrome 158.0.8127.37，平衡画质，实际 DPR 1.5。桌面 1440×900，手机触控模拟 390×844。第五幕种子 `20261125`，第六幕种子 `20261126`。环境时间 4 秒检查第五幕 .42 的青蓝顶光和深蓝水层、转场 .33 的退水和摩拉星下沉、.53 的全黑、.76 的星空和第六幕 .64 的草坡与小鹿。减少动态效果的手机截图采样静态终帧。 [桌面深海](evidence/sea-to-night/desktop-sea.png) · [退潮](evidence/sea-to-night/desktop-drain.png) · [黑场](evidence/sea-to-night/desktop-black.png) · [星空](evidence/sea-to-night/desktop-stars.png) · [桌面终帧](evidence/sea-to-night/desktop-deer.png) · [手机深海](evidence/sea-to-night/mobile-sea.png) · [手机终帧](evidence/sea-to-night/mobile-deer.png) · [减少动态效果](evidence/sea-to-night/reduced-deer.png)

浏览器断言验证转场 .48 和 .55 的画布像素全黑，摩拉星在 .48 的可见度为零。桌面和手机触控模拟的 .53 截图逐像素确认全黑。黑场保留键盘聚焦时的可见控制。固定在 .76，把环境时间从 4 秒改为 7 秒，星点在草坡出现前独立变化。终幕反向定位到星空、黑场和深海后，固定时间复现原帧。桌面滚轮正反各跨越一遍退潮、黑场和星空，两个方向均按顺序采样。桌面与手机只使用一个绘制表面。`npm run check`、39 个浏览器测试和 5 个 Pages 子路径测试通过。手机真机观感与性能待测。

## 第五、第六幕历史验证

以下记录保留早期版本的截帧和验收结果。当前 5→6 转场见上方的深海退场与草坡星空。

### 第五幕柔和照明

Chrome 158.0.8127.37，种子 `20261125`，平衡画质。1440×900 桌面与 390×844 手机触控模拟均在第五幕 .42、4 秒、DPR 1.5 截帧。固定滚动位置，将环境时间从 3.25 秒起以 24 fps 采样 6 秒。检查到两片斜光缓慢横移、扩散，深层散光随时间变化。另检查 5→6 的 .36，水色从上向下淡去。`npm run check`、3 项深海浏览器测试和 5 项 Pages 子路径测试通过，覆盖固定进度下的光照变化、反向定位、入口与出口接点及减少动态效果。 [动态样片](evidence/deep-sea/soft-light-motion.mp4) · [桌面](evidence/deep-sea/soft-light-desktop.png) · [手机模拟](evidence/deep-sea/soft-light-mobile.png)

### 第五幕星点鲸群

Chrome 158.0.8127.37，种子 `20261125`，平衡画质。桌面 1440×900、手机触控模拟 390×844 的截帧均采样第五幕 .42、环境时间 4 秒、DPR 1.5。动态样片固定在同一滚动位置，1280×800、DPR 1，环境时间从 3.25 秒开始逐帧采样，24 fps，共 144 帧。检查到上层波纹和斜光随时间移动、下半部光斑扫过，以及鲸尾与鱼群在弯道中的姿态变化。 [动态样片](evidence/deep-sea/star-outline-motion.mp4) · [桌面](evidence/deep-sea/star-outline-desktop.png) · [手机模拟](evidence/deep-sea/star-outline-mobile.png)

浏览器测试在同一滚动位置改变环境时间，抽样比较画面下部避开鲸和摩拉星的区域，验证水光随时间发生可见变化。入口和出口接点仍可在固定时间下复现，减少动态效果显示稳定构图。真机帧率和暗部辨识度待测。

### 第五、第六幕初版接续

Chrome 158.0.8127.37，桌面 1440×900、手机触控模拟 390×844，DPR 1.5，平衡画质，环境时间固定为 4 秒。第五、第六幕种子分别为 `20261125`、`20261126`。4→5 的 .14 和 .43 检查余滴、合伞，第五幕 .42 检查整屏水层、鲸与三群鱼。 [余滴](evidence/deep-sea/desktop-drain.png) · [合伞](evidence/deep-sea/desktop-fold.png) · [桌面深海](evidence/deep-sea/desktop-sea.png) · [手机深海](evidence/deep-sea/mobile-sea.png)

5→6 的 .36 和 .82 检查水线退落与摩拉星上升，第六幕 .64 检查小鹿仰望。桌面和手机均检查了终帧构图。手机为浏览器模拟，真机暗部辨识度、长停留帧率和电量待实测。 [水线](evidence/deep-sea/desktop-tide.png) · [升星](evidence/deep-sea/desktop-rise.png) · [桌面终帧](evidence/deep-sea/desktop-deer.png) · [手机终帧](evidence/deep-sea/mobile-deer.png)

固定时间对比 4→5 起点与第四幕尾部，以及 5→6 的 .559 与 .561，交接前后像素一致。第五幕原位停留时将环境时间从 4 秒调到 7 秒，鲸移动且尾叶姿态改变。跳到终幕再反向定位回第五幕，固定时间下复现原帧。新幕的 Pages 深链接、独立入口、减少动态效果和一张主绘制表面通过自动检查。全景、鲸、鱼、草坡和鹿为原创程序绘制。 [分镜](storyboard.md) · [早期终帧概念图](references/deer-stargazing-keyframe.png)

## 微倾的平面星伞

Chrome 158.0.8127.37，桌面 1440×900、手机触控模拟 390×844，DPR 1.5，平衡画质，第四幕种子 `20261124`。环境时间 9.30 秒，局部进度 .69、.76、.848、.96 的截帧依次展示抬柄、两侧错峰撑开、伞缘绷展、完全定型。手机截帧的最后一格是减少动态效果，按固定环境时间 0 秒呈现撑伞姿态。 [桌面截帧](evidence/eclipse-and-umbrella/star-silk-desktop.png) · [手机模拟截帧](evidence/eclipse-and-umbrella/star-silk-mobile.png)

固定环境时间反向定位到半开，画布像素一致。浏览器检查伞柄先于伞面出现、右侧先展开、回弹归零以及常驻态间歇滴落。手机模拟定型后两端相差约 13 CSS 像素，柄底与所采样的最高星尖相隔约 13.5 CSS 像素。桌面与手机继续使用同一个 WebGL 绘制表面。伞面和星雨由程序绘制，手机真机的观感和帧率待验证。

## 摩拉维亚星发光材质

Chrome 157.0.8103.80，桌面 1440×900、手机触控模拟 390×844，DPR 1.5，平衡画质，第四幕种子 `20261124`。以环境时间 6.4 秒截取 .12、.27、.40、.61，依次检查点线太阳、收缩时的蓝紫过渡、成形中的深蓝和尖端提亮间隔中的持续内光。再以 .61 / 8.08 秒和 .96 / 9.30 秒检查光流及开伞画面。两个视口均使用一个 WebGL 绘制表面。 [桌面截帧](evidence/eclipse-and-umbrella/emissive-moravian-desktop.png) · [手机模拟截帧](evidence/eclipse-and-umbrella/emissive-moravian-mobile.png)

浏览器检查 .205 时切面已开始冷却，主辅尖尚未伸出。像素采样确认 .30 时球心两侧已由暖转蓝，.61 时两次尖端亮峰之间中心和邻近切面仍有亮度，远处星空保持暗底。固定时间反向定位复现原画面。独立播放、暂停与减少动态通过检查。素材由程序绘制，手机真机亮度与帧率待验证。

## 第四幕的历史验证

截图和进度对应各自采样时的版本。

### 深蓝摩拉维亚星

Chrome 157.0.8103.80，桌面 1440×900、手机触控模拟 390×844，DPR 1.5，平衡画质，第四幕种子 `20261124`。在环境时间 6.4 秒采样第四幕 .12、.35 和 .50，检查太阳暖晕、星尖伸出和换色中段。在 .61 分别采样 6.63、8.08 秒，对照连续两次星尖闪光。在 .96 和 9.30 秒检查开伞后闪光。两个视口均使用一个 WebGL 绘制表面。 [桌面截帧](evidence/eclipse-and-umbrella/deep-blue-star-desktop.png) · [手机模拟截帧](evidence/eclipse-and-umbrella/deep-blue-star-mobile.png)

浏览器像素检查确认日弧露光侧较亮、成形后星体两侧暗底恢复、星体中心由红分量占优转为蓝分量占优、星尖闪光位置出现明亮的冰蓝色。固定环境时间反向定位可逐帧复现。独立入口的暂停和重播通过检查，减少动态模式呈现固定深蓝星体。素材均由程序绘制。手机真机的深蓝层次与闪光亮度待验证。

### 十四尖摩拉维亚星

Chrome 157.0.8103.80，桌面 1440×900、手机模拟 390×844，DPR 1.5，平衡画质。环境时间固定为 6.4 秒，使用第四幕种子 `20261124`。分镜取 3→4 的 .87 及第四幕的 .12、.325、.465、.61、.96，分别检查日食复光、点线太阳、星尖伸出、棱线亮起、独立展示和星伞分雨。 [桌面截帧](evidence/eclipse-and-umbrella/moravian-star-desktop.png) · [手机模拟截帧](evidence/eclipse-and-umbrella/moravian-star-mobile.png)

浏览器测试在手机模拟视口复核完整点线太阳、主辅尖错峰、无雨展示、自转、反向定位、减少动态定格和最终分雨。伞半开和全开时以不同环境时间采样，两处最高尖与柄钩的垂直间距均超过 5 CSS 像素。按最高尖的旋转包络和柄钩最低位置计算，390 像素短边下的几何余量至少约 7.8 CSS 像素。星体复用主绘制表面。手机真机观感待验证。

### 点线太阳回退

恢复 172 个固定种子球面点和近邻连线。用 Chrome 157.0.8103.80、平衡画质和 DPR 1.5，重采桌面 1440×900 和手机模拟 390×844。采样进度与环境时间沿用点线太阳基线，两张新截图与存档图的 SHA-256 均一致。类型检查、30 个单元测试、生产构建和 7 个日食浏览器测试通过。 [桌面基线](evidence/eclipse-and-umbrella/solar-network-desktop.png) · [手机模拟基线](evidence/eclipse-and-umbrella/solar-network-mobile.png)

### 日珥弧线

Chrome 157.0.8103.80，桌面 1440×900、手机模拟 390×844，DPR 1.5，平衡画质。截帧环境时间为 6.4 秒，使用第四幕种子 `20261124`。取样 3→4 的 .56、.735、.78、.95，以及第四幕的 .0612 和 .88。对照检查全食与露光、球面两条主弧和一条副弧、完整日面与星伞。手机模拟中仍可分辨主副弧，并看到星伞展开后的常驻辉光。 [桌面截帧](evidence/eclipse-and-umbrella/solar-prominences-desktop.png) · [手机模拟截帧](evidence/eclipse-and-umbrella/solar-prominences-mobile.png)

浏览器回归覆盖快速双向滚动、反向定位复现、辉光峰值和常驻亮度、独立播放及减少动态效果。弧线与节点通过同一局部 Mesh 绘制，月缘遮挡从故事进度采样。手机真机观感待验证。

### 点线太阳

Chrome 157.0.8103.80，桌面 1440×900、手机模拟 390×844，DPR 1.5，平衡画质。环境时间固定为 6.4 秒，使用第四幕种子 `20261124`。依次截取 3→4 的 .56、.735、.78、.95，以及第四幕的 .0612 和 .88。桌面和手机模拟均可辨认月缘后的点线、完整球面和星伞下的暖色外晕。 [桌面截帧](evidence/eclipse-and-umbrella/solar-network-desktop.png) · [手机模拟截帧](evidence/eclipse-and-umbrella/solar-network-mobile.png)

浏览器检查覆盖全食定格、快速正反滚动、独立播放、减少动态效果和同一进度的反向复现。辉光回归测试在距球心 1.75 倍半径处采样，核对露光侧强度、展示峰值及完整显现后的常驻辉光。点、线和辉光由同一 WebGLRenderer 绘制，手机真机观感待验证。

### 太阳辉光与展示动画

Chrome 157.0.8103.80，桌面 1440×900、手机模拟 390×844，DPR 1.5，平衡画质。截帧环境时间为 6.4 秒，银河与星雨种子分别为 `20261116`、`20261124`。依次取样 3→4 的 .56、.735、.78、.95，以及第四幕的 .0612 和 .88。全食保留较宽的冷白日冕，日弧露出时右侧出现暖色辉光，日面完整时暖光铺至周围，星伞撑开后仍可见。 [桌面截帧](evidence/eclipse-and-umbrella/solar-halo-desktop.png) · [手机模拟截帧](evidence/eclipse-and-umbrella/solar-halo-mobile.png)

浏览器测试对比距太阳中心 1.75 倍半径处的像素，确认半遮挡时露光侧更亮、完整展示达到峰值后仍有稳定辉光。固定环境时间反向定位可重现峰值画面。两个视口均使用一个 WebGL 绘制表面，画布分别为 2.92M 和 0.74M 像素。已检查独立播放、减少动态效果与 Pages 子路径，手机真机观感待验证。

### 日食复光与滚动限额

Chrome 157.0.8103.80，桌面 1440×900、手机模拟 390×844，DPR 1.5，平衡画质。环境时间固定为 6.4 秒，银河与星雨种子分别为 `20261116`、`20261124`。分镜裁取太阳周围，依次展示 3→4 的 .56、.714、.735、.777、.86 和 1。复光沿同一月缘轮廓由首束光、贝利珠进到亮弧和完整日面。两个视口均使用一个绘制表面。 [桌面截帧](evidence/eclipse-and-umbrella/relight-desktop.png) · [手机模拟截帧](evidence/eclipse-and-umbrella/relight-mobile.png)

从 3→4 的 .64 施加 ±750 CSS 像素滚轮输入，两方向均依次经过复光的中间帧并到达原生滚动目标。手机快速触摸划动模拟产生约 1340 CSS 像素的原生滚动，同样经过亮点和日弧。单元测试确认任意连续 200 毫秒内的双向累计位移受限，并覆盖快速换向、直接定位和空闲后恢复。浏览器测试另核对日冕停留、正反定位、独立入口和减少动态效果。手机真机滚动手感待验证。

### 离场节奏与日全食修订

Chrome 157.0.8103.80，桌面 1440×900、竖屏模拟 390×844，DPR 1.5，平衡画质。银河、蝴蝶、噬星、星雨的种子分别为 `20261116`、`20261120`、`20261123` 和 `20261124`。截帧环境时间为 6.4 秒，依次取样 2→3 的 .56、第三幕的 .43、3→4 的 .50、.738、.85，以及第四幕的 .88。 [桌面截帧](evidence/eclipse-and-umbrella/revision-desktop.png) · [竖屏模拟截帧](evidence/eclipse-and-umbrella/revision-mobile.png)

从 2→3 的 2.5% 处分别滚动 750 CSS 像素和模拟约 750 CSS 像素的快速触摸划动。旧版落点的可见蝶数为 0 和 0，调整后为 4 和 1。桌面单次滚轮从 2.5% 直接到达 54.3%，仍可从落点继续观看尾流离场。

固定噬星进度拍摄 6.4 秒与 7.22 秒，星尘沿圆缘的位置和亮度持续变化。全食 38% 与 64% 在同一环境时间得到相同画面，时间变化时日冕发生变化。另检查了减少动态偏好下的静止画面、反向定位和独立播放。两段接续均使用一个绘制表面，手机真机观感待测。 [日食和太阳视觉依据](references/eclipse-sun-rendering-study.md)

### 第三、第四幕早期画面

初版取样按画面顺序为 2→3 的 .26，第三幕的 .43，3→4 的 0、.38、.60，以及第四幕的 .16、.46、.88。 [桌面截帧](evidence/eclipse-and-umbrella/desktop.png) · [竖屏截帧](evidence/eclipse-and-umbrella/mobile.png) · [竖屏撑伞原图](evidence/eclipse-and-umbrella/mobile-shelter.png)

第三幕暗核改为正圆后，在同一 Chrome、视口、DPR、画质和种子下重采第三幕 .43，另核对竖屏减少动态姿态 .47。暗核和亮弧均按圆形绘制，星尘临近时向圆缘收拢。`npm run check` 和 `npm run test:e2e -- tests/browser/eclipse.spec.ts` 通过。 [正圆暗核截帧](evidence/eclipse-and-umbrella/circular-nucleus.png)

自动检查确认星流离场和第三幕入口的星核图像一致，反向定位可复现出画和钻石环帧。手机视口依次出现单点亮环、局部日面、完整太阳、开伞与星雨分流。独立入口会自动推进、暂停和重播，减少动态时保持完整撑伞关键帧。真机观感仍待验证。 [分镜](storyboard.md#3-噬星的幻灭--star-devouring--已实现) · [参考图像](references/star-devouring-sun-umbrella.md)

## 米字星芒与 S 形引导

Chrome 157 采集桌面 1440×900、手机模拟 390×844 和减少动态效果模式。画布 DPR 为 1.5，银河 seed 为 `20261116`。手机分镜依次为星芒峰值、箭头绘制中、箭头完成、上滚返回后再次完成。首屏局部滚动进度为 `0`。前三张 CSS 动画取样时间为 `0.756/3.05/3.77` 秒，第四张在原生滚动返回顶部后以重绘的 `1.60` 秒采样。 [手机分镜](evidence/star-rays-and-cue/mobile.png) · [桌面箭头](evidence/star-rays-and-cue/desktop.png) · [米字星芒放大](evidence/star-rays-and-cue/rays.png) · [减少动态效果](evidence/star-rays-and-cue/reduced.png)

浏览器检查在一个 8.8 秒周期内四颗高光星各出现一次米字星芒，星芒峰值与星点最亮处吻合。27 颗箭头星点完成一轮后淡去，随后进入下一轮。真实滚轮验证离开顶部淡出、反向回到顶部重绘。延迟首幕模块时，冷色星点持续呈现，加载文字区保持隐藏。

## 滚动与化蝶

在相同环境时间从正反方向定位到转场中点，截图一致。化蝶中点在环境时间 `3/9/300` 秒采样，源星与化形进度保持一致，成形蝶继续振翅。转场起点前后逐像素一致。主画面使用一个 WebGL 绘制表面。早期整段滚动分镜和后续首屏调整见下方历史证据。

## 第二幕亮度试用

分层提亮与开发微光档的桌面和手机同帧对照采自滚动改造之前。银河 seed 为 `20261116`，蝴蝶 seed 为 `20261120`，旧时间轴的整站进度约为 `.76271`，环境时间为 `9` 秒。图中从左至右是原版、分层提亮、分层提亮加局部微光。 [手机原尺寸对照](evidence/butterfly-light/mobile-comparison.png) · [桌面局部放大](evidence/butterfly-light/desktop-detail.png)

## 历史证据

| 画面基线 | 保留资料 |
| --- | --- |
| 冷色星尘开场 | 星尘、冷白星核、暖色星核与旋臂展开，对应当时首幕局部进度 `0/.13/.29/.54`、环境时间 `t=3` 秒。 [桌面](evidence/cold-opening/desktop.png) · [手机](evidence/cold-opening/mobile.png) |
| 首版星点呼吸 | 首版箭头、中央星点亮起与冷白星核。 [手机](evidence/star-breath/mobile.png) |
| 首版手动滚动 | 星核、旋臂展开与化蝶中点、群蝶出口，固定环境时间 `t=6.4` 秒。 [桌面](evidence/scroll-story/desktop.png) · [手机](evidence/scroll-story/mobile.png) |
| 首幕独立观看与亮芯配色 | 2.9 秒入场、三组亮芯配色、视口参数和固定帧哈希。 [截图目录](evidence/starfield/) · [采样状态](evidence/starfield/state.json) |
| 第二幕计时化蝶 | 原星、出生错峰、游移和补生。桌面和手机各有 15 秒常速录像。 [截图目录](evidence/butterfly-flight/) · [桌面录像](evidence/butterfly-flight/desktop-motion.mp4) · [手机录像](evidence/butterfly-flight/mobile-motion.mp4) · [采样状态](evidence/butterfly-flight/state.json) |

采样脚本会写入各自的证据目录。复现计时化蝶基线时，在提交 `372dec4` 的独立检出中运行对应脚本。该版本的 `--confirm` 比较 21 幅固定时间截图的 SHA-256。 [首幕采集脚本](../scripts/capture-galaxy.mjs) · [计时化蝶采集脚本](../scripts/capture-butterfly-flight.mjs)

## 性能与未验证项

早期 Chrome 157 无头采样中，首幕和第二幕的绘制间隔 p95 约为 16.7–16.8 毫秒。按 DPR 上限 1.5 计算，1440×900 桌面的画布约为 2,916,000 像素，390×844 手机模拟约为 740,610 像素，低于 12M 和 4M 预算。绘制间隔记录浏览器提交节奏，纹理像素预算与几何及驱动显存分开计算。 [技术预算](technical-plan.md#性能预算)

手机结果来自浏览器模拟。iOS Safari、Android Chrome 真机的观感和滚动手感、长期显存及电量仍待验证。
