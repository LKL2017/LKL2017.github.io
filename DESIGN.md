---
name: 星空
description: 无字的程序星系，以横向倾斜旋臂、连续蓝紫云气和疏密星辰建立尺度。
colors:
  void: "#040710"
  quiet-cloud: "#14223b"
  interface-ice: "#d7e7ff"
  icon-quiet: "#d7e7ffb3"
  icon-hover: "#f3f6ff"
  control-wash: "#04071038"
  control-hover: "#14223b9e"
rounded:
  control: "50%"
spacing:
  control-gap: "4px"
  control-padding: "12px"
components:
  icon-control:
    backgroundColor: "{colors.control-wash}"
    textColor: "{colors.icon-quiet}"
    rounded: "{rounded.control}"
    padding: "{spacing.control-padding}"
    size: "44px"
  control-icon:
    size: "20px"
---

# 星空视觉规则

用户于 2026-11-18 接受当前版本。它是固定斜俯视、横向长轴的 Galaxy，连续蓝紫云带与星点承担叙事；界面退到右下角。当前 demo 无可见标题、诗句、署名、技术文字或背景影像。

## 构图

- 盘面相对正俯视倾斜，屏内摆正，长轴始终水平，手机不切换为纵向斜盘。
- 取景铺满浏览器，允许外围旋臂出画，保持盘面比例，不用拉伸或上下留边容纳完整轮廓。
- 旋臂、中央星群和远景保持不同尺度；主云带连续，允许自然暗区，避免孤立不透明黑块。
- 恒星仅投影中心位置，光点和光晕保持圆形。远景星独立铺开。

## 光色

蓝紫为云气主色，粉色集中在局部 HII 区域，暖金限于中心。低频变化组织大色域，细噪声只补充明暗与边缘；不进行全色谱循环，不恢复大片青橙杂色或吸收暗尘块。

云气提供大尺度形态，星点提供颗粒与疏密，少量亮星提供焦点；避免同时提亮成满屏白光。

## 运动

盘面低速旋转，云纹局部缓变，远景位置固定。环境时间独立于滚动进度；首幕固定 t 时 q=0/.5/1 同画面。保留暂停/重播、后台冻结和 reduced motion，避免重新引入整屏快速旋涡感。

## 界面与降级

艺术舞台为一个视口。控制使用右下角 44px 圆形触摸区域、20px 细线 SVG，避让安全区；键盘焦点清楚。悬停仅提高对比度，不添加跳动、缩放或玻璃模糊。

标题、说明和状态继续存在于语义 DOM；Canvas 对辅助技术隐藏。无脚本或 WebGL 失败时使用 CSS 简化天空和可访问恢复入口。它是降级体验，不能替代完整星系的视觉验证。

开发面板仅在开发入口显示，不属于正式视觉语言。具体参数以 src/scenes/starfield/settings.ts 为准；构图与验证入口见 docs/starfield.md 和 docs/validation.md。其余五幕的视觉仍为待展开草案。
