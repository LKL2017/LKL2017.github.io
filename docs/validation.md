# 当前基线验证

更新：2026-11-18。用户已接受首幕视觉。该接受只确认当前艺术效果，不代表真机、长期性能或线上发布已经通过。

## 自动检查

2026-11-18 工作区整理后复验：类型检查与构建通过，19 个 Node 行为测试、13 个浏览器测试和 2 个 Pages 子路径测试通过。截图脚本语法检查与文档本地链接检查通过；截图重录覆盖三个视口及 reduced motion，控制台无警告或错误，固定 t 的入口/主画面/出口哈希一致。

| 命令 | 覆盖 |
| --- | --- |
| npm run check | 类型、进度/权重/边界、帧调度、资源取消与逆序释放、固定 seed 与密度分离、正式构建 |
| npm run test:e2e | 固定 q/t、慢速运动、局部云纹与稳定远景、暂停/重播/后台、原生触摸、横竖屏、DPR/预算、错误恢复、基础转场 |
| npm run test:pages | /phase-one/ 生产构建、资源和独立入口、历史导航、reduced motion 与无脚本出口 |

浏览器测试使用本地 Chrome；故障注入场景预期产生错误日志，不能将这些日志当作正常观看时的运行错误。当前没有执行手机真机验证。

## 视觉证据

唯一有效证据目录为 [evidence/starfield](evidence/starfield/)，由 scripts/capture-galaxy.mjs 生成。固定 seed=20261116，环境时间 t 以秒计：

| 文件 | 视口 / 状态 |
| --- | --- |
| [desktop-middle.png](evidence/starfield/desktop-middle.png) | 桌面 1440×900，q=.5/t=0 |
| [mobile-middle.png](evidence/starfield/mobile-middle.png) | 手机模拟 390×844，q=.5/t=0 |
| [compact-middle.png](evidence/starfield/compact-middle.png) | 紧凑视口 618×691，q=.5/t=0 |
| 各尺寸的 motion.png | q=.5/t=6 |
| [reduced-motion.png](evidence/starfield/reduced-motion.png) | 默认冻结环境 |
| [state.json](evidence/starfield/state.json) | 浏览器、DPR、q/t、截图哈希、资源像素和短时采样 |

首幕固定 t 时 q=0/.5/1 画面相同，脚本核对三个 PNG 哈希，仅保存一份主图；入口/出口记录保留在 state.json，不保存重复图片。截图以 CSS 像素输出，实际画布 DPR 和 backing size 在状态记录中。

## 性能与未验证项

本轮 Chrome headless、每尺寸 5 秒采样，绘制间隔 p95：桌面 33.4ms，手机模拟与紧凑视口均约 16.8ms。桌面样本存在跳帧，不能据此认定稳定 60fps。主画布加纹理像素低于桌面 12M / 手机 4M 预算。它们只覆盖该设备与时段；CPU 提交耗时不等于 GPU 完成耗时，GPU buffer 和驱动开销不包含在 backing pixels 中。

iOS Safari、Android Chrome 真机、长时间显存趋势和电量仍待测。基础转场使用夹具验证中点与资源释放，不代表已创作第二幕。当前没有远程仓库或线上部署；发布前需检查真实站点子路径和独立链接。
