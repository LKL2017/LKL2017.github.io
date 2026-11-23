# 当前依赖与许可

PixiJS 8.23.0（MIT）已在 npm 注册表核验并精确锁定。完整依赖树见 package-lock.json；Node 24.x。

运行依赖为 PixiJS 8.23.0 与 GSAP 3.15.1；Vite、TypeScript、Playwright 等开发工具沿用 package.json 中的精确版本。

- PixiJS：MIT，包内 LICENSE 随构建保存在 public/licenses/pixi.txt。
- GSAP：包内标准免费许可说明与官方链接保存在 public/licenses/gsap.txt。
- GCanvas：固定参考提交 5c55f9dc56436243827f7f1974b29bf379ecf39b；package.json 声明作者 guinetik、许可 ISC。对数旋臂布局参考其实现；曾复用的噪声辅助函数已于 2026-11-19 随背景云团移除。来源、改动与 ISC 声明继续保存在 public/licenses/gcanvas.txt。上游未发现独立 LICENSE 文件，许可依据为该提交 package.json 的 ISC 字段。

其余星系生成、固定 seed、颜色、平面投影、星点 shader、图标和降级背景由本项目实现。没有外部图像、字体、CDN 或运行时纹理请求；当前不生成密度纹理。来源与采用范围见 [GCanvas 记录](references/gcanvas-galaxy-design-study.md)。

2026-11-20 第二幕的蝶翼轮廓、有限网格、星尘及空间姿态均为本项目程序生成，无新增 npm 依赖或外部素材。飞行动作参考文献在 [第二幕动作参考](butterfly.md#化蝶与姿态规则) 中注明，仅借鉴动作结构，未转载论文图片或视频。开发证据目录中的截图/录像来自本地运行，不进入网站素材加载。

第三、第四幕沿用相同依赖。星尘、月缘地形、日冕、点线太阳、十四尖星体、星伞和星雨均由代码生成。NASA 与 NSO 资料用于日食视觉研究，摩拉维亚大学资料用于确定星体基形。 [图像参考与署名](references/star-devouring-sun-umbrella.md) · [日食和光球资料](references/eclipse-sun-rendering-study.md) · [摩拉维亚星几何参考](https://news.moravian.edu/2024/12/18/history-moravian-star/)

主画布使用 WebGL；不支持或失去上下文时展示简化 CSS 出口，Canvas2D 不提供同效果的 GPU fallback。依赖源码没有额外补丁。

WebGLRenderer 未启用 Pixi Application/ticker；场景合成与 GPU 资源使用同一个上下文。依赖及 shader 随 Vite 输出本地部署。当前检查结果见 [验证记录](validation.md)。
