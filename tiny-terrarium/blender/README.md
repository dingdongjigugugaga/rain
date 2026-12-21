# Blender 3D 猫模型（《一捧春山》第三十二轮）

游戏里的三只猫——**小橘猫 / 奶牛猫 / 三花猫**——现在来自本目录的 Blender 程序化建模脚本：

- `build_cats.py` —— 在 Blender 4.5 LTS 里用 Python 从零搭出 Q 版 3D 小猫（圆身、大头、猫耳、大眼、胡须、斑纹/条纹、四只小爪和弯尾巴），用 EEVEE + Freestyle 轮廓线渲染成 512×512 透明底 PNG。
  - 每只猫 11 帧：`sit_open / sit_blink / sit_happy`（坐姿·睁眼/眨眼/被摸开心）、`sleep`（蜷成一团睡觉）、`walk0–3`（侧视 4 帧对角步态）、`jump0–2`（侧视起跳/腾空/下落）。
  - 正交水平机位（front：坐/睡；side：走/跳），世界原点 `(0,0,0)` 固定在画面 `(0.5, 0.9)` 处，33 帧共享同一脚底锚点，游戏里直接镜像即可转向。
  - 材质颜色与 `index.html` 里 `CAT_BREEDS` 配色一致（sRGB → 线性，View Transform = Standard）；Freestyle 只描 `Outline` 集合里的主体轮廓（深棕 `#3B2820`），斑纹、眼睛高光、腮红和胡须都在 `Detail` 集合里不描边。
- `package_cats.py` —— 把 `renders/frames/*.png` 用 Pillow 缩到 256×256、清透明边、PNG 优化，生成 `cat_sprites.json`（33 帧 base64 PNG data URL，按 breed / pose 分组）。

## 重新生成

```powershell
# Blender 4.5 LTS（本机装在 D:\AI\Blender\blender-4.5.10-windows-x64\blender.exe）
& 'D:\AI\Blender\blender-4.5.10-windows-x64\blender.exe' --background `
  --python .\blender\build_cats.py -- .\blender\renders EEVEE

python .\blender\package_cats.py .\blender\renders\frames .\blender\out
# 然后需要把 out\cat_sprites.json 写回 index.html 的 <script id="ttCatSprites">
```

`build_cats.py` 支持第三个参数按花色过滤（如 `orange` / `tuxedo,calico`），第二个参数可换 `CYCLES` 引擎（无 EEVEE 环境时兜底）。

## 运行时

- `index.html` 底部内嵌 `<script type="application/json" id="ttCatSprites">`（约 1.7 MB），启动时解码成 33 张 `Image`（`catSpriteTotal / catSpriteReady` 可在控制台查看）。
- `drawHouseCat()` 先调 `drawCatSprite()` 用 3D 精灵；坐姿眨眼/被摸开心自动切帧，走姿按 `gait` 切 4 帧并随 `dir` 左右翻转，跳姿按 `jumpU` 切 3 帧，夜里用 canvas filter 稍微压暗降饱和；睡觉时仍会飘出小呼噜 `z`。
- 图片还没加载完或精灵数据缺失时，会退回原来手绘的矢量猫（`drawCatSleeping/Sitting/Walking/Jumping` 都保留）。

## 来源与授权

全部模型与代码为本项目原创、由脚本程序化生成（Blender 4.5.10 LTS，2026-12-21），未使用外部贴图、模型或第三方素材，随项目一同发布。
