# 星空首幕：已接受基线

2026-11-18 用户接受当前状态。场景 id 为 starfield；正式时间轴只启用此幕，后续幕与衔接尚未实现。

## 画面与交互

固定斜俯视的双旋臂 Galaxy，屏内长轴水平。按视口四角反算覆盖半径并为外围淡出留余量，允许外围旋臂出画，以铺满浏览器而非完整缩入窗口；手机也保持水平摆放。星点与盘面星云共享投影，光点自身保持圆形。

云气采用连续宽包络与低频质量，蓝紫为主色，粉色来自局部 HII 区域，暖金留给中心。乘法暗尘遮罩已去掉；保留自然暗区，避免孤立黑色块或循环杂色。中央暗核是简化光环，没有独立 raymarch。

盘面缓慢旋转，云纹独立演变，远景薄雾和背景星的位置固定。首幕不随 q 推进镜头；固定 t 下 q=0/.5/1 同画面。暂停与后台冻结环境时间，重播归零；reduced motion 默认静止。

正式 demo 无可见文案或影像铺底，DOM 保留语义说明。右下角图标提供暂停、独立观看、重播与返回；触摸上滑保留原生滚动。

## 参数与源码

开发入口：`/?mode=solo&scene=starfield&debug=1`，参数即时生效，调速时补偿相位。正式构建不加载调试模块。

| 文件 | 负责内容 |
| --- | --- |
| src/scenes/starfield/settings.ts | 当前默认值、范围和参数订阅，数值唯一来源 |
| src/scenes/starfield/index.ts | 桌面/手机取景、GPU 资源与采样 |
| src/scenes/starfield/galaxy.ts | 固定 seed、arm/bulge/field 与密度/HII 分布 |
| src/scenes/starfield/shaders.ts | 共享正逆投影、云带、光色与光点 |
| src/scenes/starfield/noise.ts | 带来源说明的噪声辅助函数 |

关键控制：inclinationDegrees 调节盘面倾斜（屏内旋转始终为 0）；galaxyScale 调节覆盖取景；rotationSpeed 与 nebulaSpeed 分别控制盘面和云纹；其余控制恒星亮度与闪烁。

96×96 纹理只记录旋臂密度 R 与局部 HII G，不是云纹显示分辨率；field/bulge 不参与云带密度。28k 星点为固定几何，手机和节能档按 rank 减少可见点，GPU 仍处理完整几何。预算与调度见 [技术方案](technical-plan.md)。

## 验证边界

当前视觉已接受，浏览器行为与截图见 [验证记录](validation.md)。手机是浏览器模拟，真机和长期电量/显存仍待测。没有新外部素材缺口；后续修改先保持当前构图与运动基线，再围绕具体反馈展开。
