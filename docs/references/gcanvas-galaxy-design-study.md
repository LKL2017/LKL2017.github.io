# GCanvas Galaxy：来源与采用范围

2026-11-19 整理。参考版本固定为 [提交 5c55f9dc56436243827f7f1974b29bf379ecf39b](https://github.com/guinetik/gcanvas/commit/5c55f9dc56436243827f7f1974b29bf379ecf39b)。原研究为静态源码分析，没有运行上游 demo 或测得其设备性能。

## 保留的参考

- 对数旋臂与横向散布、中央星群及盘面散星的组织方式，参考 [galaxy.generator.js](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L198-L317)。本地实现位于 src/scenes/starfield/galaxy.ts。
- dust / star / bright 的多尺度颗粒与局部粉色区域思路，参考 [生成器](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L23-L104) 与 [区域取色](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js#L207-L252)。当前亮芯彩带和星点参数以本地源码为准。
- 曾改编 [nebula-shaders.js](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/src/webgl/shaders/nebula-shaders.js) 的噪声辅助函数；随背景云团移除，本地 noise.ts 已于 2026-11-19 删除。

## 当前项目的边界

本项目使用 PixiJS 单一 WebGLRenderer、固定 seed、固定斜俯视投影与绝对时间向外星流。背景为纯黑，中心是暖色恒星核球。上游的交互相机、多 WebGL 上下文合成、星云密度图、差速旋转与 raymarch 黑洞不属于本地实现要求。

上游 package.json 声明作者 guinetik、许可 ISC；来源与许可文本继续保存在 [gcanvas.txt](../../public/licenses/gcanvas.txt)。当前有效实现见 [首幕说明](../starfield.md)、[技术方案](../technical-plan.md) 与 [验证记录](../validation.md)。
