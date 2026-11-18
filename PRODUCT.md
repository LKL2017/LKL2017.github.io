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
- 当前仅实现首幕，用户于 2026-11-18 接受当前视觉。后续各幕仍需逐幕展开与授权。
- TypeScript + Vite + PixiJS v8 / WebGL + GSAP / ScrollTrigger，输出纯静态文件。
- 保留原生滚动、独立观看、环境暂停/重播、减少动态和简化错误/无脚本出口。
- 首幕固定镜头，滚动不驱动镜头推进；后续幕间衔接尚未实现。

## Brand Commitments

当前首幕是铺满视口的横向椭圆 Galaxy：固定斜俯视、蓝紫连续云带、局部粉色与暖色中心，远景稳定。画面无可见文案；背景由程序生成。视觉规则见 DESIGN.md，当前场景契约见 docs/starfield.md。

## Evidence on Hand

已接受状态和下一步范围见 docs/implementation-plan.md；验证与截图见 docs/validation.md。个人署名、简介、社交链接、线上仓库地址与域名尚未提供，不代造。

## Accessibility & Inclusion

保持语义 DOM、键盘可达图标、44px 触摸目标、原生触摸滚动、环境动画暂停与 reduced motion。Canvas 仅承载艺术视觉，失败时仍保留可访问说明和恢复入口。
