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
- 当前已实现首幕、第二幕及 1→2 接续。首幕向外星流与黑底星点已获认可；第二幕保留已认可的单只化蝶与振翅，新增错峰生成、自主掠飞和尺寸优化，完整效果待观看反馈。其余四幕逐幕展开。
- TypeScript + Vite + PixiJS v8 / WebGL + GSAP / ScrollTrigger，输出纯静态文件。
- 保留原生滚动、独立观看、环境暂停/重播、减少动态和简化错误/无脚本出口。
- 两幕固定银河主镜头，原生滚动驱动星辰到蝶形的叙事交接，独立环境时间驱动出生、飞行与补生。

## Brand Commitments

当前首幕是铺满视口的横向椭圆 Galaxy：固定斜俯视、纯黑背景、清晰的冷色星点与暖色中心，星点沿固定旋臂向外流动，远景稳定。画面无可见文案；新的背景设计待用户另行提供。视觉规则见 DESIGN.md，当前场景契约见 docs/starfield.md 与 docs/butterfly.md。

## Evidence on Hand

已接受状态和下一步范围见 docs/implementation-plan.md；验证与截图见 docs/validation.md。个人署名、简介、社交链接、线上仓库地址与域名尚未提供，不代造。

## Accessibility & Inclusion

保持语义 DOM、键盘可达图标、44px 触摸目标、原生触摸滚动、环境动画暂停与 reduced motion。Canvas 仅承载艺术视觉，失败时仍保留可访问说明和恢复入口。
