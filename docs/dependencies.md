# 当前依赖与许可

PixiJS 8.23.0（MIT）已在 npm 注册表核验并精确锁定。完整依赖树见 package-lock.json；Node 24.x。

运行依赖为 PixiJS 8.23.0 与 GSAP 3.15.1；Vite、TypeScript、Playwright 等开发工具沿用 package.json 中的精确版本。

- PixiJS：MIT，包内 LICENSE 随构建保存在 public/licenses/pixi.txt。
- GSAP：包内标准免费许可说明与官方链接保存在 public/licenses/gsap.txt。
- GCanvas：固定参考提交 5c55f9dc56436243827f7f1974b29bf379ecf39b；package.json 声明作者 guinetik、许可 ISC。对数旋臂布局参考其实现；曾复用的噪声辅助函数已于 2026-11-19 随背景云团移除。来源、改动与 ISC 声明继续保存在 public/licenses/gcanvas.txt。上游未发现独立 LICENSE 文件，许可依据为该提交 package.json 的 ISC 字段。
- 志莽行书（Zhi Mang Xing）：SIL Open Font License 1.1，来源 Google Fonts（`google/fonts/ofl/zhimangxing`），按九幕主标题实际字符本地子集化为 `public/fonts/zhi-mang-xing.woff2`（约 11 KB），许可保存在 `public/licenses/zhi-mang-xing.txt`。
- 霞鹜文楷 Light（LXGW WenKai Light）：SIL Open Font License 1.1，来源 `lxgw/LxgwWenKai` v1.530，按九幕副标题、序数与终幕落款字符本地子集化为 `public/fonts/lxgw-wenkai-light.woff2`（约 31 KB），许可保存在 `public/licenses/lxgw-wenkai.txt`。

星系生成、固定种子、颜色、平面投影、星点 shader、图标和降级背景由本项目实现。运行依赖与素材全部本地部署。旋臂布局、横向散布、多尺度颗粒和局部粉色区域参考 GCanvas 的生成器。 [GCanvas 固定版本](https://github.com/guinetik/gcanvas/commit/5c55f9dc56436243827f7f1974b29bf379ecf39b) · [上游星系生成器](https://github.com/guinetik/gcanvas/blob/5c55f9dc56436243827f7f1974b29bf379ecf39b/demos/js/galaxy/galaxy.generator.js) · [项目许可声明](../public/licenses/gcanvas.txt)

第二幕的蝶翼轮廓、有限网格、星尘及空间姿态均由本项目程序生成。飞行动作借鉴文献中的翼拍结构。 [第二幕动作参考](butterfly.md#化蝶与姿态规则)

## 视觉参考

以下资料用于绘制程序画面，部署素材由本项目生成。

- 噬星参考 ESO 的星轨和潮汐瓦解插画，署名 A. Duro/ESO 及 ESO/M. Kornmesser。 [星轨](https://www.eso.org/public/images/starstax/) · [潮汐瓦解](https://www.eso.org/public/images/eso2018a/) · [ESO 图像条款](https://www.eso.org/public/copyright/)
- 日冕、月缘复光和日面参考 NASA 与 NSO 的观测和模拟，十四尖星体参考摩拉维亚大学的几何资料。 [NASA 日冕](https://science.nasa.gov/image-article/centers-and-facilities/goddard/2024-total-solar-eclipse-prediction-vs-reality/) · [NASA 月缘和贝利珠](https://science.nasa.gov/solar-system/skywatching/eclipses/solar-eclipses/2024-solar-eclipse/total-solar-eclipse-2024-the-moons-moment-in-the-sun/) · [NASA 全日面](https://svs.gsfc.nasa.gov/3696/) · [NSO 光球近景](https://nso.edu/telescopes/dkist/first-light-cropped-image/) · [摩拉维亚星](https://news.moravian.edu/2024/12/18/history-moravian-star/)
- 星雨和撑伞姿态参考 ESA 的流星影像与大都会艺术博物馆馆藏，画作作者为铃木春信和歌川广重。 [ESA 流星](https://www.esa.int/ESA_Multimedia/Images/2007/08/The_2007_Perseid_meteor_shower) · [铃木春信](https://www.metmuseum.org/art/collection/search/45067) · [歌川广重](https://www.metmuseum.org/art/collection/search/55433)
- 深海鲸形参考 NOAA 的座头鲸资料。 [NOAA 座头鲸](https://www.fisheries.noaa.gov/species/humpback-whale)
