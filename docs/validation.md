# 当前基线验证

更新：2026-11-20。当前启用首幕、第二幕及 1→2 接续。首幕保留2.9秒入场、黑底/银心/密度与亮芯彩带；第二幕已实现错峰化蝶、空间振翅、自主掠飞与出屏补生。以下区分自动检查、实际画面和真机验证，不将浏览器模拟或短时采样视为最终视觉接受与长期性能保证。

## 第二幕亮度试用

2026-11-23 在 Chrome 157 对照原版、分层提亮和局部微光。两条旋臂沿用银河 seed `20261116` 和蝴蝶 seed `20261120`。手机视口 390×844，桌面 1440×900，两者实际绘制 DPR 都为 1.5。对照图从左到右为原版、分层提亮、分层提亮加微光，整站进度 `q≈.76271`，环境时间 `t=9` 秒，蝴蝶激活时间为 3 秒。 [手机原尺寸对照](evidence/butterfly-light/mobile-comparison.png) · [桌面局部放大对照](evidence/butterfly-light/desktop-detail.png)

桌面和手机分别检查两档的入幕（`q≈.76271, t=3`）、转场中点（`q≈.44915, t=9`）、主画面和出口（`q=1, t=10.5`）。正反定位到同一转场中点得到相同截图。转场起点（`q≈.37288, t=3`）的桌面和手机截图与原版逐像素一致。微光档直达预览在减少动态效果模式下展示完整静态蝶形（`t=0`）。 [手机入幕、转场中点、出口](evidence/butterfly-light/mobile-sequence.png) · [减少动态效果](evidence/butterfly-light/mobile-glow-reduced.png)

`npm run check` 通过类型检查、28 个 Node 测试和生产构建。`npm run test:e2e` 通过 26 个 Chrome 浏览器测试。`npm run test:pages` 通过 3 个 `/phase-one/` 生产子路径测试，包含第二幕的故事和独立入口。两档对照采集均使用一个绘制表面，桌面为 2,916,000 backing pixels，手机为 740,610，采集期间无页面错误或 WebGL 警告。手机数据来自浏览器模拟，真机和长期性能待测。

## 2026-11-20 基线自动检查

提交前执行以下检查；结果对应当前两幕实现，故障注入产生的预期错误不属于正常观看错误。

| 命令 | 结果与覆盖 |
| --- | --- |
| `npm run check` | 类型检查、28个Node行为测试、生产构建通过 |
| `npm run test:e2e` | 26个本地Chrome浏览器测试通过 |
| `npm run test:pages` | 3个`/phase-one/`生产子路径测试通过 |
| 本地Markdown链接、证据文件及截图哈希检查 | 路径有效，当前第二幕21幅固定时间截图与state.json一致 |
| `git diff --check` | 差异格式检查通过 |

行为测试覆盖时间线权重/边界、取消与资源释放、固定seed、首幕入场速度连续性、真实源星轨迹、出生间隔与1.6秒转化、局部曲线接点速度连续、停流后的自主飞行、尺寸、离场补位、resize以及倒退/大步定位。

浏览器检查覆盖首幕入场与调色、两幕入口/主态/出口、转场中点正反定位、独立入口、重播、手机横竖屏、原生触摸滚动、暂停/后台、reduced motion、模块/WebGL故障恢复和预算。首幕测试从manifest派生本幕范围，不将整站末尾误作首幕。生产检查覆盖两幕独立/故事链接、上一幕导航、资源子路径、无开发面板与无脚本出口。

WebGL2 transform feedback读取生产使用的MORPH_STAR_VERTEX，检查原轨迹向外推进、循环淡出、色场和染色掩码，以及源星隐藏权重.5/1、vec4中第二对权重和奇数条目边界；原始STAR_VERTEX仍用于首幕。固定t时，首幕与转场e=0像素一致；在相同activationTime/t/reveal/seed下正反定位可复现。

## 第二幕：当前画面与常速录像

证据位于 [butterfly-flight](evidence/butterfly-flight/)，由开发服务器上的 [采集脚本](../scripts/capture-butterfly-flight.mjs) 生成。银河seed=20261116，第二幕seed=20261120；首轮可观察起点为环境t=3秒。q为整站进度，区间来自manifest，完整输入、视口、DPR、源星身份/代次和姿态记录在 [state.json](evidence/butterfly-flight/state.json)。

| 证据 | 状态 |
| --- | --- |
| [原星](evidence/butterfly-flight/desktop-sky.png) / [入幕](evidence/butterfly-flight/desktop-start.png) / [错峰](evidence/butterfly-flight/desktop-stagger.png) | 桌面1440×900，t=3/3/5；队列由实际呈现启动 |
| [转场中点](evidence/butterfly-flight/desktop-transition.png) / [主态](evidence/butterfly-flight/desktop-main.png) / [游移](evidence/butterfly-flight/desktop-flight.png) / [出口](evidence/butterfly-flight/desktop-exit.png) | t=9/9/10.5/10.5，主镜头固定 |
| [手机主态](evidence/butterfly-flight/mobile-main.png) / [手机错峰](evidence/butterfly-flight/mobile-stagger.png) / [横屏主态](evidence/butterfly-flight/landscape-main.png) | 390×844与844×390，浏览器模拟，DPR上限1.5 |
| [reduced motion](evidence/butterfly-flight/reduced-motion.png) | 静态完整蝶形，默认暂停 |
| [桌面录像](evidence/butterfly-flight/desktop-motion.mp4) / [手机录像](evidence/butterfly-flight/mobile-motion.mp4) | 各15秒、1×环境时间，实际PixiJS画布；原始WebM保存在同目录 |
| [桌面联系帧](evidence/butterfly-flight/desktop-motion-frames.png) / [手机联系帧](evidence/butterfly-flight/mobile-motion-frames.png) | 从录像提取局部，检查翼根、转弯和身体相对星流游移，不代表实际主体尺度 |

当前错峰间隔.70–1.10秒、另一臂偏移.35秒；化蝶沿用1.6秒。蝶身沿星流附近短弧游移/浮升，朝向随真实路径变化；桌面几何相对初版放大1.30×，手机1.25×。完整翼拍范围持续离屏.25秒后，等待.15–.45秒再化生新蝶；旧源星保持消耗，避免突然亮回。

常速全幅和局部联系帧已检查，能辨认蝶身相对星流的游移，翼根保持附着。当前采集未出现页面脚本错误或WebGL警告。参数打包前后使用`--confirm`比较21幅固定时间截图，SHA-256全部一致。采集脚本仅操作开发时间接口，没有给场景添加独立循环；MP4与联系帧使用FFmpeg从WebM导出。

## 首幕：保留的视觉基线

[首幕证据](evidence/starfield/) 保留2026-11-19的固定seed=20261116、2.9秒入场与三组配色基线；配色面板截图由当前浏览器测试刷新。首幕共享代码提取后仍使用原始星点shader与相同默认值。截图中的q是独立模式的本幕进度，不是当前整站百分比。

| 证据 | 状态 |
| --- | --- |
| [入场开始](evidence/starfield/desktop-intro-start.png) / [入场中段](evidence/starfield/desktop-intro-middle.png) / [完整主态](evidence/starfield/desktop-middle.png) | 桌面1440×900，t=0/1.4/3 |
| [手机中段](evidence/starfield/mobile-intro-middle.png) / [手机主态](evidence/starfield/mobile-middle.png) / [紧凑主态](evidence/starfield/compact-middle.png) | 手机390×844、紧凑618×691 |
| [蓝紫](evidence/starfield/palette-blue-violet.png) / [青绿](evidence/starfield/palette-green-flow.png) / [紫粉](evidence/starfield/palette-rose-tide.png) | 桌面t=3，亮芯强度80%、宽度1×、色速1× |
| [桌面面板](evidence/starfield/color-lab-desktop.png) / [手机面板](evidence/starfield/color-lab-mobile.png) | 开发配色入口与小屏交互 |
| [reduced motion](evidence/starfield/reduced-motion.png) / [状态](evidence/starfield/state.json) | 默认冻结、完整星河；时间/视口/参数与采样记录 |

固定t=3时首幕q=0/.5/1的哈希相同，入口/出口共用主图。生成入口为 [capture-galaxy.mjs](../scripts/capture-galaxy.mjs)，使用首幕独立模式。首幕参数和当前认可边界见 [首幕说明](starfield.md)。

## 性能与交付边界

本地Chrome157无头下，第二幕三尺寸各5秒成熟群体采样，绘制间隔p95约16.7ms。主表面均1个，backing pixels为桌面2,916,000、手机/横屏740,610，低于12M/4M预算；没有新图像、场景纹理或全屏处理。首幕既有三尺寸采样p95约16.7–16.8ms。第二幕源星权重最多占192个顶点uniform向量，循环按实际条数退出。

绘制间隔不是GPU完成时间；像素统计不含几何与驱动显存，相邻两幕准备时会暂持两份银河几何和有界蝶形数组。当前均为本地浏览器或设备模拟，iOS Safari/Android Chrome真机、长期显存/电量及完整蝶形观感的最终接受仍待验证。

本次文档整理合并了动作参考与当前实现说明，删除废弃方案、过期执行计划、旧轮次验证记录及其示意证据；没有修改运行时视觉、依赖或增加素材。当前无新增外部素材缺口，成果仅本地提交，未发布。下一步只按这两幕的观看反馈与真机结果微调，不自动展开第三幕。
