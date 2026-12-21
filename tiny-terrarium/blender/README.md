# Blender 3D 猫模型（《一捧春山》第三十二轮 / 第三十三轮 v2 高精度版）

游戏里的三只猫——**小橘猫 / 奶牛猫 / 三花猫**——来自本目录的 Blender 程序化建模脚本：

- `build_cats.py` —— 在 Blender 4.5 LTS 里用 Python 从零搭出**写实绘本风**的 3D 猫，用 EEVEE + Freestyle 轮廓线渲染成 640×640 透明底 PNG。
  - **写实比例**：头身比接近真猫（头宽约为臀宽的 0.72），拉长躯干、胸肩、后腿与小腿关节；走路 / 跳跃用两段骨骼 IK 摆腿，步态为猫的侧对步。
  - **逐顶点手绘毛色**：颜色用网格顶点色（Color Attribute `Col`）按解剖位置 + 噪声毛边程序化绘制，不再用贴片球——橘猫的额头 M 纹 / 脸颊条纹 / 体侧虎斑 / 腿环 / 尾环，奶牛猫的白围兜 / 白鼻梁 / 白袜 / 白尾尖，三花猫的大块橙黑斑与白底，以及所有猫的浅色口鼻、下巴与胸口。
  - **毛发质感**：Principled 绒面（Sheen）+ 双尺度噪声凹凸；另加真实几何毛簇（腮毛、胸毛、耳内毛、尾尖毛）做轮廓绒毛，每边 3 根锥形胡须 + 2 根眉须。
  - **五官**：杏仁形眼睛（竖瞳、径向虹膜纹理、双高光、上下眼睑与睫毛线），被摸开心时是眯眼微笑、眨眼时眼睑合拢；耳朵是带厚度的凹面三角耳（粉色内耳 + 耳簇毛）；圆角三角鼻镜带鼻孔与人中，独立的胡须垫与下巴；爪子有脚趾分瓣与趾缝线。
  - **没有** Q 版大头、大圆眼、腮红和吐舌，气质更沉静，接近一册旧绘本里的猫。
  - 每只猫 11 帧：`sit_open / sit_blink / sit_happy`（坐姿·睁眼/眨眼/被摸开心）、`sleep`（蜷成一团睡觉）、`walk0–3`（侧视 4 帧对角步态）、`jump0–2`（侧视起跳/腾空/下落）。
  - 正交水平机位（front：坐/睡；side：走/跳），世界原点 `(0,0,0)` 固定在画面 `(0.5, 0.9)` 处，33 帧共享同一脚底锚点，游戏里直接镜像即可转向。
  - Freestyle 只描 `Outline` 集合里的主体轮廓（细深棕线，640px 下 2.9px），眼睛、胡须、耳内、毛簇在 `Detail` 集合里不描边；输出 640×640，`build_cats.py` 末尾会打印 `anchor_ndc = (0.5000, 0.1000)` 供校验。
- `package_cats.py` —— 把 `renders/frames/*.png` 用 Pillow（LANCZOS）缩到 **320×320**、清透明边、PNG optimize，生成 `cat_sprites.json`（33 帧 base64 PNG data URL，`version: 2, size: 320, anchor: [0.5, 0.9]`，按 breed / pose 分组，约 2.2 MB）。

## 重新生成

```powershell
# Blender 4.5 LTS（本机装在 D:\AI\Blender\blender-4.5.10-windows-x64\blender.exe）
& 'D:\AI\Blender\blender-4.5.10-windows-x64\blender.exe' --background `
  --python .\blender\build_cats.py -- .\blender\renders EEVEE

python .\blender\package_cats.py .\blender\renders\frames .\blender\out
# 然后需要把 out\cat_sprites.json 写回 index.html 的 <script id="ttCatSprites">
```

`build_cats.py` 支持第三个参数按花色过滤（如 `orange` / `tuxedo,calico`），第四个参数按帧过滤（如 `sit_open,walk0`）方便预览，第二个参数可换 `CYCLES` 引擎（无 EEVEE 环境时兜底）。本机 EEVEE 渲染 33 帧约 32 秒。

## 运行时

- `index.html` 底部内嵌 `<script type="application/json" id="ttCatSprites">`（约 2.2 MB），启动时解码成 33 张 `Image`（`catSpriteTotal / catSpriteReady` 可在控制台查看）。
- `drawHouseCat()` 先调 `drawCatSprite()` 用 3D 精灵；坐姿眨眼/被摸开心自动切帧，走姿按 `gait` 切 4 帧并随 `dir` 左右翻转，跳姿按 `jumpU` 切 3 帧，夜里用 canvas filter 稍微压暗降饱和；睡觉时仍会飘出小呼噜 `z`。
- 被摸时猫身边浮起的是几点克制的暖色光尘（`drawSillCatHearts`），不再是粉色爱心。
- 图片还没加载完或精灵数据缺失时，会退回原来手绘的矢量猫（`drawCatSleeping/Sitting/Walking/Jumping` 都保留）。

## 来源与授权

全部模型与代码为本项目原创、由脚本程序化生成（Blender 4.5.10 LTS，2026-12-21），未使用外部贴图、模型或第三方素材，随项目一同发布。
