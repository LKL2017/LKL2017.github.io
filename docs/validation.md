# 当前基线验证

更新：2026-11-19。当前首幕采用 2.9 秒入场与蓝紫/青绿/紫粉三组亮芯流动彩带。黑底、银心、细星尘和绘制密度保持原策略；默认蓝紫预览，最终审美方向待确认。下列证据不代表真机、长期性能或发布已经通过。

## 自动检查

文档清理与本地提交前，对当前 2.9 秒版本重新执行下列完整检查；三尺寸与 reduced motion 截图已按当前时长采集。内部 Markdown 链接与 `git diff --check` 均通过。

类型检查与构建、20 个 Node 行为测试、19 个浏览器测试和 2 个 Pages 子路径测试通过。浏览器使用本地 Chrome，手机为模拟。故障注入用例的预期日志不属于正常观看错误。

| 命令 | 覆盖 |
| --- | --- |
| npm run check | 类型、入场速度连续性、reduced motion、进度/边界、资源生命周期、固定 seed 与构建 |
| npm run test:e2e | 入场初/中/完成态、色段向外移动、三组配色、链接复现、暂停/重播/后台、触摸、DPR、错误恢复和基础转场 |
| npm run test:pages | /phase-one/ 生产构建、独立入口、正式界面无实验面板、reduced motion 与无脚本出口 |
| STUDY_URL=http://127.0.0.1:4173/ node scripts/capture-galaxy.mjs | 三尺寸入场/稳定态、三组配色、reduced motion 与稳定态各 5 秒采样 |

入场单元验证覆盖显现半径单调增加、2.9 秒结束、两侧速度导数连续并恢复 1×、固定时间倒退重建，以及 reduced motion 直接完成显现。浏览器验证 t=0/1.4/3.2 的内外区域像素变化、正反 q 定位不重播、重播重新归零与暂停保持姿态。

WebGL2 transform feedback 直接读取生产 STAR_VERTEX 的位置、透明度、目标颜色与染色掩码，确认：星点半径向外增加且保持对数螺旋 pitch；循环边界透明度趋零；入场前沿外的星点隐藏；色段在同一轨道不同位置取不同颜色；平均星流与色段同速前进时颜色保持连续，固定位置会经过新颜色；细星尘染色掩码为 0，核球和远景位置不变。

配色交互验证暂停时调色即重绘、三组方向实际像素不同、银心中心像素不变、色速变化不跳当前姿态、分享链接重播后可复现画布、单色切回默认方向后链接仍正确。手机模拟/reduced motion 检查键盘、非法色值、收起/恢复、面板无横向溢出，并确认点击重播仍保持减少动态的暂停偏好。没有修改 measureViewport、DPR 上限、粒子数量或稳定流速。

## 视觉证据

当前证据位于 [evidence/starfield](evidence/starfield/)，固定 seed=20261116，t 单位为秒。主体截图由 scripts/capture-galaxy.mjs 生成，面板交互截图由 tests/browser/color-lab.spec.ts 生成。

| 文件 | 视口 / 状态 |
| --- | --- |
| [desktop-intro-start.png](evidence/starfield/desktop-intro-start.png) | 桌面 1440×900，q=.5/t=0，银心与远景 |
| [desktop-intro-middle.png](evidence/starfield/desktop-intro-middle.png) | 桌面 q=.5/t=1.4，旋臂展开中 |
| [desktop-middle.png](evidence/starfield/desktop-middle.png) | 桌面 q=.5/t=3，完整稳定态 |
| [mobile-intro-middle.png](evidence/starfield/mobile-intro-middle.png) | 手机模拟 390×844，q=.5/t=1.4 |
| [mobile-middle.png](evidence/starfield/mobile-middle.png) | 手机模拟 q=.5/t=3 |
| [compact-middle.png](evidence/starfield/compact-middle.png) | 紧凑视口 618×691，q=.5/t=3 |
| 各尺寸的 intro-start / intro-middle / motion.png | 入场 t=0/1.4，稳定运动 t=9 |
| [reduced-motion.png](evidence/starfield/reduced-motion.png) | 默认冻结，完整星系，无入场展开 |
| [palette-blue-violet.png](evidence/starfield/palette-blue-violet.png) | 蓝紫方向，桌面 t=3，80%/宽度 1×/色速 1× |
| [palette-green-flow.png](evidence/starfield/palette-green-flow.png) | 同一姿态的青绿方向 |
| [palette-rose-tide.png](evidence/starfield/palette-rose-tide.png) | 同一姿态的紫粉方向 |
| [color-lab-desktop.png](evidence/starfield/color-lab-desktop.png) | 桌面面板与蓝紫预览 |
| [color-lab-mobile.png](evidence/starfield/color-lab-mobile.png) | 手机面板，reduced motion，青绿预览 |
| [state.json](evidence/starfield/state.json) | 视口、DPR、参数、q/t、哈希、资源像素与短时采样 |

固定 t=3 时 q=0/.5/1 的 PNG 哈希一致，仅保存一份主图，入口/出口保留在 state.json；入场和稳定态分别取证，不再用 t=0 代表完整画面。截图按 CSS 像素输出，实际 backing size 在状态中。当前未创作第二幕，因此没有新增转场；原基础转场夹具仍通过。

## 性能与未验证项

Chrome 157 headless 每尺寸稳定态 5 秒采样（先等待入场完成），三尺寸绘制间隔 p95 约 16.7–16.8ms，具体数字见 state.json。三尺寸绘制密度仍为 1.5，reduced motion 样本为 1；主画布低于桌面 12M / 手机 4M 像素预算。无新纹理、离屏缓冲、反馈缓冲或顶点数组，保留 28k 几何与原约 6.9 MB 顶点数据。新增入场及色段运算仅在既有 CPU 采样/vertex shader 中执行，亮芯颜色经 varying 送入原片元 shader；细星尘跳过色段插值。

测量仅覆盖该设备和时段，不能保证稳定 60fps 或长期性能；CPU 提交耗时不等于 GPU 完成耗时，顶点 buffer 和驱动开销不包含在 backing pixels 中。iOS Safari/Android Chrome 真机、长期显存、电量仍待测。当前无新增外部素材缺口，也未发布；线上仍需真实子路径和独立链接验证。
