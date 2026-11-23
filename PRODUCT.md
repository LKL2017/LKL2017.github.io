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
- 首幕、第二幕及 1→2 接续已实现。首屏含固定冷色星点、米字星芒和循环星点箭头。第二幕延续单只化蝶和振翅设计，支持错峰、自主游飞和独立观看补生。其余四幕按分镜逐幕展开。
- TypeScript + Vite + PixiJS v8 / WebGL + GSAP / ScrollTrigger，输出纯静态文件。
- 保留原生滚动、独立观看、环境暂停/重播、减少动态和简化错误/无脚本出口。
- 两幕固定银河主镜头。故事模式由原生滚动推进星核、旋臂与化蝶，环境时间维持待机动作。独立观看以计时推进入场、化蝶和补生。

## Brand Commitments

首幕使用纯黑背景、冷色星点和固定斜俯视构图。暖色星核在滚动后形成，两条横向旋臂向外延伸，远景保持稳定。画面以星点箭头提示滚动。 [视觉规则](DESIGN.md) · [首幕](docs/starfield.md) · [第二幕](docs/butterfly.md)

## Evidence on Hand

已接受状态和下一步范围见 docs/implementation-plan.md；验证与截图见 docs/validation.md。个人署名、简介、社交链接、线上仓库地址与域名尚未提供，不代造。

## Accessibility & Inclusion

保持语义 DOM、键盘可达图标、44px 触摸目标、原生触摸滚动、环境动画暂停与 reduced motion。Canvas 仅承载艺术视觉，失败时仍保留可访问说明和恢复入口。
