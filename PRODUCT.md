# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

通过桌面或手机访问个人艺术网站、以原生滚动观看作品的访客。

## Product Purpose

以六幕连续的艺术场景表达个人风格，各幕亦可独立观看。

## Capabilities and Constraints

- 顺序：星空、几粒星辰的蝴蝶、噬星的幻灭、给太阳撑一把雨伞、时间的深海、小鹿看星辰。
- 前四幕及三段相邻转场可观看。首屏使用冷色星点、米字星芒和循环星点箭头。第二幕支持错峰化蝶、自主游飞和独立观看补生。第三幕在尾流带蝶出画后持续吞入星尘。第四幕经过钻石环、日全食和月缘复光，点线太阳化作缓慢自转的十四尖摩拉维亚星，星伞随后把星雨引至两侧。第五、第六幕处于分镜阶段。
- TypeScript + Vite + PixiJS v8 / WebGL + GSAP / ScrollTrigger，输出纯静态文件。
- 保留原生滚动、独立观看、环境暂停/重播、减少动态和简化错误/无脚本出口。
- 前两幕固定银河主镜头，第三幕保留原星核位置。故事模式由原生滚动推进叙事，画面进度按双向共用的时间窗口限额追踪滚动位置。环境时间维持停留时的动作。独立观看自动推进各幕的入场和环境运动。

## Brand Commitments

首幕使用纯黑背景、冷色星点和固定斜俯视构图。暖色星核在滚动后形成，两条横向旋臂向外延伸，远景保持稳定。画面以星点箭头提示滚动。 [视觉规则](DESIGN.md) · [首幕](docs/starfield.md) · [第二幕](docs/butterfly.md)

## Evidence on Hand

已接受状态和下一步范围见 docs/implementation-plan.md；验证与截图见 docs/validation.md。个人署名、简介、社交链接、线上仓库地址与域名尚未提供，不代造。

## Accessibility & Inclusion

保持语义 DOM、键盘可达图标、44px 触摸目标、原生触摸滚动、环境动画暂停与 reduced motion。Canvas 仅承载艺术视觉，失败时仍保留可访问说明和恢复入口。
