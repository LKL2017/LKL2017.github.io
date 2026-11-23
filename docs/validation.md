# 验证记录

更新于 2026-11-23。故事首页从冷色星点开始，原生滚动推进星核、旋臂和化蝶。独立观看使用计时入场与化蝶。

## 当前自动检查

| 命令 | 结果 |
| --- | --- |
| `npm run check` | 类型检查、28 个 Node 测试、生产构建通过 |
| `npm run test:e2e` | 28 个 Chrome 浏览器测试通过 |
| `npm run test:pages` | 3 个 `/phase-one/` 生产子路径测试通过 |
| `git diff --check` | 通过 |

自动检查覆盖时间轴与资源生命周期、首幕加载接管、米字星芒与箭头重绘、原生滚轮与模拟触摸、化蝶正反定位、独立观看与补生、暂停和后台、减少动态效果、故障恢复与 Pages 深链接。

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
