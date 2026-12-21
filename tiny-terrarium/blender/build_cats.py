"""
《一捧春山》三只小猫的 Blender 程序化 3D 模型与精灵渲染脚本（v2 · 高精度版）
==========================================================================
用 Blender 4.5 LTS 无头运行，生成小橘猫 / 奶牛猫 / 三花猫的写实绘本风 3D 小猫，
分别渲染坐（睁眼 / 眨眼 / 被摸眯眼）、睡、走（4 帧侧视步态）、跳（3 帧）共 11 帧：
    blender --background --python build_cats.py -- <out_dir> [EEVEE|CYCLES] [breed_filter] [key_filter]

输出：<out_dir>/frames/{breed}_{frame}.png（640×640 透明底 RGBA）
相机为正交水平机位（front：坐/睡；side：走/跳），世界原点 (0,0,0) 投影在
画面 (0.5, 0.90) 处，所有帧共享同一脚底锚点，运行时可无缝翻转/替换。

v2 相比第一版的提升：
  - 写实比例：头身比从 Q 版 2:1 改为接近真猫的 1:3，拉长躯干、胸肩、后腿与
    小腿关节，前爪有脚趾分瓣；走路用两段骨骼 IK 摆腿，步态为猫的侧对步。
  - 全顶点色手绘毛色：虎斑条纹、白围兜、三花斑块、白袜子、尾环都按真实
    解剖位置画在网格上（带噪声毛边），不再用贴片球。
  - 真实毛发质感：Principled 绒面（Sheen）+ 双尺度噪声凹凸，另加真实几何
    毛簇（腮毛、胸毛、耳内毛、尾尖毛、腿后毛）做轮廓绒毛。
  - 杏仁眼：竖瞳、虹膜径向渐变、双高光、上下眼睑与睫毛线；没有夸张的
    大圆眼、腮红和吐舌，气质更沉静。
  - 耳朵是带厚度的凹面三角耳（粉色内耳 + 耳内绒毛），鼻子是圆角三角
    鼻镜 + 鼻孔 + 人中，胡须为锥形弯曲线。
  - 细描边（Freestyle 深棕 3px@640）+ 柔和三点棚拍光，输出 320px 精灵。
模型完全由脚本生成，无外部素材，可在任意装好 Blender 4.5 的机器复现。
"""
import bpy
import math
import os
import sys
import time
import bmesh
from mathutils import Vector, Matrix, Euler, Quaternion, noise

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT_DIR = argv[0] if argv else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'renders')
ENGINE = (argv[1] if len(argv) > 1 else 'EEVEE').upper()
FILTER = [s for s in (argv[2].split(',') if len(argv) > 2 else []) if s]
KEY_FILTER = [s for s in (argv[3].split(',') if len(argv) > 3 else []) if s]
FRAMES_DIR = os.path.join(OUT_DIR, 'frames')
os.makedirs(FRAMES_DIR, exist_ok=True)

RES = 640
ORTHO = 3.60
CAM_Z = 0.40 * ORTHO          # world z=0 -> normalized y = 0.5 + 0.4 = 0.90
TAU = math.tau

# --------------------------------------------------------------------------
# 配色（自然低饱和，与游戏里的暖色绘本气质一致）
# --------------------------------------------------------------------------
def s2l(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hx(h):
    h = h.lstrip('#')
    return (s2l(int(h[0:2], 16)), s2l(int(h[2:4], 16)), s2l(int(h[4:6], 16)))


def mixc(a, b, t):
    t = 0.0 if t < 0 else (1.0 if t > 1 else t)
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def mulc(a, k):
    return (min(1.0, a[0] * k), min(1.0, a[1] * k), min(1.0, a[2] * k))


def smoothstep(e0, e1, x):
    if e0 == e1:
        return 1.0 if x >= e1 else 0.0
    t = (x - e0) / (e1 - e0)
    t = 0.0 if t < 0 else (1.0 if t > 1 else t)
    return t * t * (3 - 2 * t)


PAL = {
    'orange': dict(
        main=hx('#C98C58'), dark=hx('#8C5730'), stripe=hx('#87502A'),
        cream=hx('#EFE2CC'), chest=hx('#F1E6D2'), paw=hx('#F0E4D0'),
        earIn=hx('#D49B8C'), nose=hx('#B0746A'), tail=hx('#C0804F'), tailTip=hx('#E8D4B6'),
        patchA=None, patchB=None, eyeIn=hx('#D9B45A'), eyeOut=hx('#7F8A3C'), eyeRim=hx('#3E3A1F'),
    ),
    'tuxedo': dict(
        main=hx('#363740'), dark=hx('#25262D'), stripe=None,
        cream=hx('#EFEBE1'), chest=hx('#F3F0E8'), paw=hx('#F1EEE5'),
        earIn=hx('#C9948C'), nose=hx('#8E6B68'), tail=hx('#30313A'), tailTip=hx('#EFEBE1'),
        patchA=hx('#EFEBE1'), patchB=None, eyeIn=hx('#EFC55A'), eyeOut=hx('#B0812C'), eyeRim=hx('#4A371A'),
    ),
    'calico': dict(
        main=hx('#EFE5D5'), dark=hx('#D4C2A9'), stripe=None,
        cream=hx('#F8F2E8'), chest=hx('#F7F1E6'), paw=hx('#F4EDE0'),
        earIn=hx('#D8A196'), nose=hx('#BE8078'), tail=hx('#C48655'), tailTip=hx('#3B3532'),
        patchA=hx('#C9824D'), patchB=hx('#3D3734'), eyeIn=hx('#E0B25A'), eyeOut=hx('#947734'), eyeRim=hx('#40331B'),
    ),
}
BREEDS = [b for b in ('orange', 'tuxedo', 'calico') if not FILTER or b in FILTER]
DARK_LINE = hx('#2B1F19')


# --------------------------------------------------------------------------
# 场景初始化
# --------------------------------------------------------------------------
scene = bpy.context.scene
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for col in list(bpy.data.collections):
    bpy.data.collections.remove(col)

body_col = bpy.data.collections.new('Outline')
detail_col = bpy.data.collections.new('Detail')
scene.collection.children.link(body_col)
scene.collection.children.link(detail_col)

scene.render.resolution_x = RES
scene.render.resolution_y = RES
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '8'
scene.render.image_settings.compression = 90
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'None'
scene.view_settings.exposure = -0.16
scene.view_settings.gamma = 1.0

if ENGINE == 'CYCLES':
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.cycles.transparent_max_bounces = 4
else:
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    try:
        scene.eevee.taa_render_samples = 48
    except Exception:
        pass
    for attr, val in (('use_gtao', True), ('use_shadows', True), ('use_raytracing', False)):
        if hasattr(scene.eevee, attr):
            try:
                setattr(scene.eevee, attr, val)
            except Exception:
                pass

# 透明底 + 柔和棚拍光（暖主光 / 冷补光 / 暖轮廓光）
world = bpy.data.worlds.new('WarmWorld')
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get('Background')
bg.inputs[0].default_value = (*hx('#F4EBDD'), 1.0)
bg.inputs[1].default_value = 0.46


def add_area(name, loc, target, size, energy, color, shadow=True):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.energy = energy
    ld.size = size
    ld.color = color
    if hasattr(ld, 'use_shadow'):
        ld.use_shadow = shadow
    ob = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return ob


add_area('Key', (3.2, -4.6, 5.0), (0, 0, 1.2), 3.6, 470, (1.0, 0.94, 0.86))
add_area('Fill', (-4.0, -3.2, 2.6), (0, 0, 1.1), 5.0, 160, (0.84, 0.90, 1.0))
add_area('Rim', (-1.3, 4.4, 4.4), (0, 0, 1.4), 3.0, 480, (1.0, 0.86, 0.68))
add_area('EyeLight', (0.0, -5.0, 2.2), (0, 0, 1.7), 2.2, 70, (1.0, 0.97, 0.92), shadow=False)


def set_cam_view(view):
    if view == 'front':
        cam.location = (0.62, -6.0, CAM_Z)
    else:
        cam.location = (-6.0, -1.05, CAM_Z)
    cam.rotation_euler = (Vector((0, 0, CAM_Z)) - Vector(cam.location)).to_track_quat('-Z', 'Y').to_euler()


cam_data = bpy.data.cameras.new('Cam')
cam_data.type = 'ORTHO'
cam_data.ortho_scale = ORTHO
cam = bpy.data.objects.new('Cam', cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
set_cam_view('front')

# Freestyle：只描 Outline 集合里的主体轮廓，细深棕线
scene.render.use_freestyle = True
scene.render.line_thickness_mode = 'ABSOLUTE'
scene.render.line_thickness = 1.0
vl = bpy.context.view_layer
vl.use_freestyle = True
fs = vl.freestyle_settings
fs.crease_angle = math.radians(132)
while len(fs.linesets):
    fs.linesets.remove(fs.linesets[0])
ls = fs.linesets.new('Ink')
ls.select_by_visibility = True
ls.visibility = 'VISIBLE'
ls.select_by_edge_types = True
ls.select_silhouette = True
ls.select_border = True
ls.select_crease = False
ls.select_external_contour = True
ls.select_by_collection = True
ls.collection = body_col
ls.linestyle.color = (0.035, 0.022, 0.015)
ls.linestyle.thickness = 2.9
ls.linestyle.alpha = 1.0


# --------------------------------------------------------------------------
# 材质：顶点色 + 毛发绒面 / 眼睛高光 / 鼻镜软皮 / 胡须 / 墨线
# --------------------------------------------------------------------------
MATS = {}


def new_mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    out = nt.nodes.get('Material Output')
    attr = nt.nodes.new('ShaderNodeAttribute')
    attr.attribute_type = 'GEOMETRY'
    attr.attribute_name = 'Col'
    attr.location = (-700, 200)
    return m, nt, bsdf, out, attr


def make_fur_mat(breed):
    m, nt, bsdf, out, attr = new_mat(f'{breed}_fur')
    # 毛色微差：低频噪声让毛色有深浅变化
    tex = nt.nodes.new('ShaderNodeTexCoord')
    tex.location = (-1100, -120)
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.location = (-920, -120)
    mp.inputs['Scale'].default_value = (2.6, 2.6, 2.6)
    nt.links.new(tex.outputs['Object'], mp.inputs['Vector'])
    n1 = nt.nodes.new('ShaderNodeTexNoise')
    n1.location = (-720, -120)
    n1.inputs['Scale'].default_value = 3.2
    n1.inputs['Detail'].default_value = 3.0
    n1.inputs['Roughness'].default_value = 0.55
    nt.links.new(mp.outputs['Vector'], n1.inputs['Vector'])
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.location = (-520, -120)
    mr.inputs['From Min'].default_value = 0.25
    mr.inputs['From Max'].default_value = 0.75
    mr.inputs['To Min'].default_value = 0.84
    mr.inputs['To Max'].default_value = 1.10
    nt.links.new(n1.outputs['Fac'], mr.inputs['Value'])
    mul = nt.nodes.new('ShaderNodeMixRGB')
    mul.blend_type = 'MULTIPLY'
    mul.inputs['Fac'].default_value = 1.0
    mul.location = (-300, 160)
    nt.links.new(attr.outputs['Color'], mul.inputs['Color1'])
    nt.links.new(mr.outputs['Result'], mul.inputs['Color2'])
    nt.links.new(mul.outputs['Color'], bsdf.inputs['Base Color'])

    # 双尺度毛发凹凸
    n2 = nt.nodes.new('ShaderNodeTexNoise')
    n2.location = (-720, -420)
    n2.inputs['Scale'].default_value = 95.0
    n2.inputs['Detail'].default_value = 5.0
    n2.inputs['Roughness'].default_value = 0.7
    nt.links.new(tex.outputs['Object'], n2.inputs['Vector'])
    b1 = nt.nodes.new('ShaderNodeBump')
    b1.location = (-480, -420)
    b1.inputs['Strength'].default_value = 0.22
    b1.inputs['Distance'].default_value = 0.008
    nt.links.new(n2.outputs['Fac'], b1.inputs['Height'])
    n3 = nt.nodes.new('ShaderNodeTexNoise')
    n3.location = (-720, -700)
    n3.inputs['Scale'].default_value = 26.0
    n3.inputs['Detail'].default_value = 4.0
    n3.inputs['Roughness'].default_value = 0.6
    nt.links.new(tex.outputs['Object'], n3.inputs['Vector'])
    b2 = nt.nodes.new('ShaderNodeBump')
    b2.location = (-260, -560)
    b2.inputs['Strength'].default_value = 0.38
    b2.inputs['Distance'].default_value = 0.022
    nt.links.new(n3.outputs['Fac'], b2.inputs['Height'])
    nt.links.new(b1.outputs['Normal'], b2.inputs['Normal'])
    nt.links.new(b2.outputs['Normal'], bsdf.inputs['Normal'])

    bsdf.inputs['Roughness'].default_value = 0.88
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.22
    if 'Sheen Weight' in bsdf.inputs:
        bsdf.inputs['Sheen Weight'].default_value = 0.75
        bsdf.inputs['Sheen Roughness'].default_value = 0.42
        bsdf.inputs['Sheen Tint'].default_value = (*hx('#FFF1DE'), 1.0)
    return m


def make_soft_mat(name, rough=0.42, spec=0.42, sheen=0.15, emit=0.0):
    m, nt, bsdf, out, attr = new_mat(name)
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = spec
    if 'Sheen Weight' in bsdf.inputs:
        bsdf.inputs['Sheen Weight'].default_value = sheen
    if emit > 0:
        nt.links.new(attr.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = emit
    return m


def make_eye_mat():
    m, nt, bsdf, out, attr = new_mat('eye_gloss')
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.07
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.65
    if 'Coat Weight' in bsdf.inputs:
        bsdf.inputs['Coat Weight'].default_value = 0.7
        bsdf.inputs['Coat Roughness'].default_value = 0.03
    return m


def make_glint_mat():
    m, nt, bsdf, out, attr = new_mat('glint')
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 1.6
    bsdf.inputs['Roughness'].default_value = 0.15
    return m


FUR = {b: make_fur_mat(b) for b in ('orange', 'tuxedo', 'calico')}
M_SOFT = make_soft_mat('soft', rough=0.44, spec=0.40, sheen=0.25)
M_EYE = make_eye_mat()
M_GLINT = make_glint_mat()
M_LINE = make_soft_mat('ink', rough=0.85, spec=0.15, sheen=0.0)
M_WHISKER = make_soft_mat('whisker', rough=0.6, spec=0.3, sheen=0.5, emit=0.12)


# --------------------------------------------------------------------------
# 几何小工具
# --------------------------------------------------------------------------
def TRS(t=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    return (Matrix.Translation(Vector(t)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
            @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0)))


class Space:
    def __init__(self, M=None):
        self.M = M.copy() if M is not None else Matrix.Identity(4)

    def trs(self, t=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
        return Space(self.M @ TRS(t, rot, scale))

    def pt(self, v):
        return self.M @ Vector(v)

    def dir(self, v):
        return self.M.to_3x3() @ Vector(v)

    def inv(self):
        return Space(self.M.inverted())


def move_to(ob, col):
    for c in list(ob.users_collection):
        c.objects.unlink(ob)
    col.objects.link(ob)


def finish_mesh(name, verts, faces, mat, col, smooth=True, colors=None, recalc=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    if recalc:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    me.materials.append(mat)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    if colors is not None:
        attr = me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
        for i, c in enumerate(colors):
            attr.data[i].color = (c[0], c[1], c[2], 1.0)
    return ob


def _sphere_data(segs, rings):
    verts = [(0.0, 0.0, 1.0)]
    for r in range(1, rings):
        th = math.pi * r / rings
        z = math.cos(th)
        s = math.sin(th)
        for i in range(segs):
            ph = TAU * i / segs
            verts.append((s * math.cos(ph), s * math.sin(ph), z))
    verts.append((0.0, 0.0, -1.0))
    faces = []
    for i in range(segs):
        faces.append((0, 1 + i, 1 + (i + 1) % segs))
    for r in range(rings - 2):
        a = 1 + r * segs
        b = a + segs
        for i in range(segs):
            j = (i + 1) % segs
            faces.append((a + i, b + i, b + j, a + j))
    last = len(verts) - 1
    a = 1 + (rings - 2) * segs
    for i in range(segs):
        faces.append((last, a + (i + 1) % segs, a + i))
    return verts, faces


def add_ell(name, M, mat, col, segs=40, rings=24, paint=None, deform=None):
    """单位球经 M 变换成世界坐标椭球；paint(world_pos, unit_local) 返回线性 RGB。"""
    verts, faces = _sphere_data(segs, rings)
    wverts = []
    for v in verts:
        p = Vector(v)
        if deform is not None:
            p = deform(p)
        wverts.append(M @ p)
    colors = None
    if paint is not None:
        colors = [paint(w, Vector(v)) for w, v in zip(wverts, verts)]
    return finish_mesh(name, wverts, faces, mat, col, colors=colors)


def catmull(ctrl, n_per=8):
    pts = [Vector(p) for p in ctrl]
    if len(pts) == 2:
        return [pts[0].lerp(pts[1], i / n_per) for i in range(n_per + 1)]
    ext = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    out = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
        for j in range(n_per):
            t = j / n_per
            t2 = t * t
            t3 = t2 * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(pts[-1])
    return out


def resample_radii(radii, n):
    if len(radii) == 1:
        return [radii[0]] * n
    out = []
    m = len(radii) - 1
    for i in range(n):
        u = i / (n - 1) * m
        j = min(m - 1, int(math.floor(u)))
        f = u - j
        out.append(radii[j] * (1 - f) + radii[j + 1] * f)
    return out


def frames_along(points):
    n = len(points)
    tangents = []
    for i in range(n):
        if i == 0:
            t = points[1] - points[0]
        elif i == n - 1:
            t = points[-1] - points[-2]
        else:
            t = points[i + 1] - points[i - 1]
        tangents.append(t.normalized())
    t0 = tangents[0]
    ref = Vector((0, 0, 1)) if abs(t0.z) < 0.9 else Vector((1, 0, 0))
    nn = (ref - t0 * ref.dot(t0)).normalized()
    bb = t0.cross(nn).normalized()
    fr = [(nn, bb)]
    for i in range(1, n):
        tp = tangents[i - 1]
        t = tangents[i]
        axis = tp.cross(t)
        if axis.length > 1e-7:
            ang = tp.angle(t)
            q = Quaternion(axis.normalized(), ang)
            nn = (q @ nn).normalized()
        nn = (nn - t * nn.dot(t)).normalized()
        bb = t.cross(nn).normalized()
        fr.append((nn, bb))
    return tangents, fr


def make_tube(name, ctrl, radii, mat, col, sides=14, n_per=8, paint=None, cap=True):
    """沿 Catmull-Rom 曲线的锥形管；paint(t, pos) 返回线性 RGB。"""
    pts = catmull(ctrl, n_per)
    rr = resample_radii(radii, len(pts))
    tangents, fr = frames_along(pts)
    verts = []
    colors = []
    faces = []
    for i, (p, (nn, bb)) in enumerate(zip(pts, fr)):
        t = i / (len(pts) - 1)
        r = rr[i]
        for k in range(sides):
            a = TAU * k / sides
            v = p + (nn * math.cos(a) + bb * math.sin(a)) * r
            verts.append(v)
            if paint is not None:
                colors.append(paint(t, v))
    for i in range(len(pts) - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            faces.append((i * sides + k, i * sides + k2, (i + 1) * sides + k2, (i + 1) * sides + k))
    if cap:
        c0 = len(verts)
        verts.append(pts[0].copy())
        c1 = len(verts)
        verts.append(pts[-1].copy())
        if paint is not None:
            colors.append(paint(0.0, pts[0]))
            colors.append(paint(1.0, pts[-1]))
        for k in range(sides):
            k2 = (k + 1) % sides
            faces.append((c0, k2, k))
            base = (len(pts) - 1) * sides
            faces.append((c1, base + k, base + k2))
    return finish_mesh(name, verts, faces, mat, col, colors=colors if paint is not None else None)


def make_strands(name, strands, mat, col, sides=3, segs=4):
    """一束锥形弯毛：strands = [(p0, p1, p2, r0, r1, col0, col1), ...]"""
    verts = []
    colors = []
    faces = []
    for p0, p1, p2, r0, r1, c0, c1 in strands:
        p0, p1, p2 = Vector(p0), Vector(p1), Vector(p2)
        pts = []
        for j in range(segs + 1):
            t = j / segs
            pts.append(p0 * (1 - t) ** 2 + p1 * 2 * (1 - t) * t + p2 * t * t)
        tangents, fr = frames_along(pts)
        base = len(verts)
        for j, (p, (nn, bb)) in enumerate(zip(pts, fr)):
            t = j / segs
            r = r0 * (1 - t) + r1 * t
            c = mixc(c0, c1, t)
            for k in range(sides):
                a = TAU * k / sides
                verts.append(p + (nn * math.cos(a) + bb * math.sin(a)) * r)
                colors.append(c)
        for j in range(segs):
            for k in range(sides):
                k2 = (k + 1) % sides
                a = base + j * sides + k
                b = base + j * sides + k2
                c = base + (j + 1) * sides + k2
                d = base + (j + 1) * sides + k
                faces.append((a, b, c, d))
    return finish_mesh(name, verts, faces, mat, col, colors=colors, recalc=False)


def ell_surface(space, center, radii, az_deg, el_deg, spin=0.0):
    az = math.radians(az_deg)
    el = math.radians(el_deg)
    d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    p = Vector((center[0] + d.x * radii[0], center[1] + d.y * radii[1], center[2] + d.z * radii[2]))
    q = d.to_track_quat('Z', 'Y')
    return Space(space.M @ Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Rotation(spin, 4, 'Z'))


def fbm(p, scale=1.0, seed=0.0, octaves=3):
    v = Vector((p.x * scale + seed, p.y * scale + seed * 1.7 + 3.3, p.z * scale + seed * 0.3 + 7.1))
    return noise.fractal(v, 1.0, 2.0, octaves)


# --------------------------------------------------------------------------
# 毛色绘制（顶点色，全部按解剖位置 + 噪声毛边）
# --------------------------------------------------------------------------
def head_color(p_local, breed, hr):
    hx_, hy_, hz_ = hr
    x, y, z = p_local.x / hx_, p_local.y / hy_, p_local.z / hz_
    C = PAL[breed]
    n = fbm(p_local, 2.4, 3.1, 3)
    col = C['main']
    if breed == 'orange':
        col = mixc(col, C['dark'], smoothstep(0.10, 0.95, z) * 0.26)
        s = math.sin(x * 7.2 + fbm(p_local, 3.4, 1.3, 2) * 1.8 + 0.4)
        fh = smoothstep(0.08, 0.36, z) * smoothstep(0.20, -0.15, y) * (1 - smoothstep(0.52, 0.86, abs(x)))
        col = mixc(col, C['stripe'], smoothstep(0.10, 0.50, s) * fh * 1.0)
        sc = math.sin(z * 10.5 + fbm(p_local, 4.0, 2.2, 2) * 2.2)
        ck = smoothstep(0.52, 0.78, abs(x)) * smoothstep(0.55, 0.10, abs(z + 0.12)) * smoothstep(0.35, -0.25, y)
        col = mixc(col, C['stripe'], smoothstep(0.16, 0.58, sc) * ck * 0.90)
        sb = math.sin(z * 7.5 + fbm(p_local, 3.6, 4.0, 2) * 2.2)
        bk = smoothstep(0.05, 0.45, y) * smoothstep(-0.50, 0.10, z)
        col = mixc(col, C['stripe'], smoothstep(0.22, 0.62, sb) * bk * 0.80)
    elif breed == 'tuxedo':
        front = smoothstep(0.12, -0.18, y)
        wb = 0.14 + 0.16 * smoothstep(0.35, -0.55, z)
        blaze = (1 - smoothstep(wb - 0.05, wb + 0.07, abs(x))) * front * smoothstep(0.85, 0.55, z) * smoothstep(-1.0, -0.75, z)
        col = mixc(col, C['cream'], blaze)
    elif breed == 'calico':
        n2 = fbm(p_local, 2.9, 11.3, 3)
        dA = math.sqrt(((x + 0.55) / 0.62) ** 2 + ((y + 0.10) / 0.62) ** 2 + ((z - 0.55) / 0.58) ** 2)
        dB = math.sqrt(((x - 0.58) / 0.58) ** 2 + ((y + 0.15) / 0.62) ** 2 + ((z - 0.50) / 0.55) ** 2)
        dC = math.sqrt(((x + 0.75) / 0.45) ** 2 + ((y - 0.10) / 0.55) ** 2 + ((z + 0.55) / 0.50) ** 2)
        col = mixc(col, C['patchA'], 1 - smoothstep(0.82, 1.06, dA + 0.24 * n))
        col = mixc(col, C['patchB'], 1 - smoothstep(0.82, 1.06, dB + 0.24 * n2))
        col = mixc(col, C['patchB'], (1 - smoothstep(0.82, 1.06, dC + 0.22 * n)) * 0.85)
    mzd = math.sqrt((x / 0.54) ** 2 + ((y + 0.76) / 0.42) ** 2 + ((z + 0.40) / 0.38) ** 2)
    mz = 1 - smoothstep(0.80, 1.08, mzd + 0.15 * n)
    col = mixc(col, C['cream'], mz * 0.90)
    col = mulc(col, 0.95 + 0.09 * n)
    return col


def cream_paint(C):
    def fn(world, unit=None):
        n = fbm(world, 5.0, 2.0, 2)
        return mulc(C['cream'], 0.97 + 0.06 * n)
    return fn


def torso_paint_fn(breed, Torso, radii, spine='z'):
    C = PAL[breed]
    inv = Torso.inv()
    rx, ry, rz = radii

    def fn(world, unit=None):
        p = inv.pt(world)
        nx, ny, nz = p.x / rx, p.y / ry, p.z / rz
        n = fbm(p, 2.2, 5.3, 3)
        col = C['main']
        if breed == 'orange':
            if spine == 'z':
                back = smoothstep(-0.05, 0.55, ny)
                side_mask = 1 - smoothstep(-0.25, -0.72, ny)
                sc = p.z
            else:
                back = smoothstep(-0.25, 0.45, nz)
                side_mask = 1 - smoothstep(-0.25, -0.72, nz)
                sc = p.y
            col = mixc(col, C['dark'], back * 0.24)
            s = math.sin(sc * 13.0 + fbm(p, 3.6, 2.1, 2) * 2.2 + nx * 1.2)
            stripe = smoothstep(0.02, 0.44, s) * side_mask * (0.58 + 0.42 * back)
            col = mixc(col, C['stripe'], stripe * 1.0)
            if spine == 'z':
                dorsal = (1 - smoothstep(0.10, 0.26, abs(nx))) * smoothstep(0.35, 0.80, ny)
            else:
                dorsal = (1 - smoothstep(0.10, 0.26, abs(nx))) * smoothstep(0.35, 0.80, nz)
            col = mixc(col, C['dark'], dorsal * 0.55)
        elif breed == 'tuxedo':
            d = math.sqrt((nx / 0.66) ** 2 + ((ny + 0.78) / 0.48) ** 2 + ((nz - 0.02) / 0.82) ** 2)
            bib = 1 - smoothstep(0.72, 1.02, d + 0.16 * n)
            col = mixc(col, C['cream'], bib * 0.97)
            if spine == 'z':
                belly = smoothstep(-0.25, -0.75, nz) * smoothstep(0.25, -0.30, ny)
            else:
                belly = smoothstep(-0.20, -0.65, nz)
            col = mixc(col, C['cream'], belly * 0.85)
        elif breed == 'calico':
            n2 = fbm(p, 2.6, 17.3, 3)
            if spine == 'z':
                dA = math.sqrt(((nx + 0.62) / 0.72) ** 2 + ((ny - 0.15) / 0.62) ** 2 + ((nz - 0.35) / 0.62) ** 2)
                dB = math.sqrt(((nx - 0.62) / 0.66) ** 2 + ((ny - 0.10) / 0.66) ** 2 + ((nz - 0.25) / 0.60) ** 2)
                dC = math.sqrt(((nx + 0.45) / 0.42) ** 2 + ((ny + 0.55) / 0.50) ** 2 + ((nz + 0.25) / 0.45) ** 2)
            else:
                dA = math.sqrt(((nx + 0.60) / 0.75) ** 2 + ((ny + 0.42) / 0.62) ** 2 + ((nz - 0.15) / 0.65) ** 2)
                dB = math.sqrt(((nx - 0.60) / 0.68) ** 2 + ((ny - 0.45) / 0.62) ** 2 + ((nz - 0.10) / 0.62) ** 2)
                dC = math.sqrt(((nx + 0.55) / 0.45) ** 2 + ((ny - 0.45) / 0.50) ** 2 + ((nz + 0.25) / 0.45) ** 2)
            col = mixc(col, C['patchA'], 1 - smoothstep(0.80, 1.04, dA + 0.24 * n))
            col = mixc(col, C['patchB'], 1 - smoothstep(0.80, 1.04, dB + 0.24 * n2))
            col = mixc(col, C['patchA'], (1 - smoothstep(0.82, 1.06, dC + 0.22 * n2)) * 0.90)
        if breed in ('orange', 'calico'):
            if spine == 'z':
                d = math.sqrt((nx / 0.55) ** 2 + ((ny + 0.80) / 0.42) ** 2 + ((nz - 0.10) / 0.62) ** 2)
                bib = 1 - smoothstep(0.78, 1.06, d + 0.16 * n)
                belly = smoothstep(-0.35, -0.80, nz) * smoothstep(0.20, -0.20, ny)
            else:
                d = math.sqrt((nx / 0.58) ** 2 + ((ny + 0.80) / 0.42) ** 2 + ((nz - 0.12) / 0.62) ** 2)
                bib = 1 - smoothstep(0.78, 1.06, d + 0.16 * n)
                belly = smoothstep(-0.35, -0.80, nz)
            col = mixc(col, C['chest'], bib * (0.82 if breed == 'orange' else 0.55))
            col = mixc(col, C['cream'], belly * 0.55)
        col = mulc(col, 0.95 + 0.09 * n)
        return col
    return fn


def limb_paint(breed, sock_from=None, sock_col=None, stripe_rings=False, seed=0.0, main_col=None):
    C = PAL[breed]
    base = main_col or C['main']
    sock = sock_col or C['paw']

    def fn(t, pos):
        n = noise.noise(Vector((pos.x * 5 + seed, pos.y * 5, pos.z * 5)))
        col = base
        if breed == 'calico' and main_col is None:
            n1 = noise.noise(Vector((pos.x * 3.0 + seed, pos.y * 3.0, pos.z * 3.0)))
            col = mixc(col, C['patchA'], smoothstep(0.18, 0.45, n1) * 0.75)
        if stripe_rings and breed == 'orange':
            s = math.sin(t * 30.0 + 0.8 + 0.4 * n)
            col = mixc(col, C['stripe'], smoothstep(0.35, 0.72, s) * 0.60 * smoothstep(0.90, 0.55, t))
        if sock_from is not None:
            sockm = smoothstep(sock_from - 0.07, sock_from + 0.07, t + 0.06 * n)
            col = mixc(col, sock, sockm)
        return mulc(col, 0.94 + 0.10 * n)
    return fn


def paw_paint(breed):
    C = PAL[breed]
    base = C['paw']

    def fn(world, unit=None):
        n = fbm(world, 8.0, 1.2, 2)
        return mulc(base, 0.95 + 0.08 * n)
    return fn


def tail_paint(breed, seed=0.0):
    C = PAL[breed]

    def fn(t, pos):
        n = noise.noise(Vector((pos.x * 4 + seed, pos.y * 4, pos.z * 4)))
        col = C['tail']
        if breed == 'orange':
            ring = math.sin(t * TAU * 4.3 + 0.6 + 0.5 * n)
            col = mixc(col, C['stripe'], smoothstep(0.10, 0.50, ring) * 0.88 * smoothstep(0.82, 0.60, t))
            col = mixc(col, C['tailTip'], smoothstep(0.80, 0.88, t))
        elif breed == 'tuxedo':
            col = mixc(col, C['tailTip'], smoothstep(0.76, 0.84, t))
        else:
            n1 = noise.noise(Vector((pos.x * 3.5 + seed, pos.y * 3.5, pos.z * 3.5)))
            col = mixc(col, C['patchB'], smoothstep(0.28, 0.45, n1) * smoothstep(0.75, 0.45, t) * 0.75)
            col = mixc(col, C['tailTip'], smoothstep(0.78, 0.86, t))
        return mulc(col, 0.93 + 0.12 * n)
    return fn


# --------------------------------------------------------------------------
# 耳朵 / 眼睛 / 口鼻
# --------------------------------------------------------------------------
def make_ear(Head, breed, side, ecol, hx, hy, hz, ear_tufts):
    C = PAL[breed]
    base = Head.pt((side * hx * 0.50, hy * 0.02, hz * 0.73))
    R = Head.M.to_3x3() @ Euler((-0.08, side * 0.38, side * 0.30), 'XYZ').to_matrix()
    w = hx * 0.56
    h = hx * 1.02
    depth = w * 0.50
    nv, ns = 18, 22

    def ring(v):
        hw = w * ((1 - v) ** 0.62) * (1 - 0.12 * v) * (0.92 + 0.08 * math.sin(math.pi * v))
        hd = depth * ((1 - v) ** 0.70) * (1 - 0.10 * v)
        cx = -side * 0.05 * w * v * v
        cy = 0.03 * w * v
        return cx, cy, hw, hd

    verts = []
    cols = []
    faces = []
    for iv in range(nv + 1):
        v = iv / nv
        cx, cy, hw, hd = ring(v)
        for k in range(ns):
            a = TAU * k / ns
            sa = math.sin(a)
            x = cx + hw * math.cos(a)
            y = cy + hd * sa * (1.0 if sa > 0 else 0.74)
            z = v * h
            verts.append(base + R @ Vector((x, y, z)))
            n = noise.noise(Vector((x * 3 + side, y * 3, z * 3)))
            c = mixc(ecol, C['dark'], smoothstep(0.45, 1.0, v) * 0.32)
            c = mixc(c, C['cream'], smoothstep(0.15, 0.55, sa) * 0.10 * (1 - v))
            cols.append(mulc(c, 0.95 + 0.08 * n))
    for iv in range(nv):
        for k in range(ns):
            k2 = (k + 1) % ns
            a = iv * ns + k
            b = iv * ns + k2
            c = (iv + 1) * ns + k2
            d = (iv + 1) * ns + k
            faces.append((a, b, c, d))
    cidx = len(verts)
    verts.append(base + R @ Vector((0, 0, -0.012)))
    cols.append(mulc(ecol, 0.78))
    for k in range(ns):
        faces.append((cidx, (k + 1) % ns, k))
    tipidx = len(verts)
    verts.append(base + R @ Vector((-side * 0.05 * w, 0.03 * w, h + 0.006)))
    cols.append(mixc(ecol, C['dark'], 0.35))
    base_i = nv * ns
    for k in range(ns):
        faces.append((tipidx, base_i + k, base_i + (k + 1) % ns))
    finish_mesh('ear', verts, faces, FUR[breed], body_col, colors=cols)

    # 粉色内耳（贴在耳朵前侧凹面）
    verts = []
    cols = []
    faces = []
    nui, nvi = 12, 10
    for iv in range(nvi + 1):
        v = 0.10 + (0.84 - 0.10) * (iv / nvi)
        cx, cy, hw, hd = ring(v)
        for iu in range(nui + 1):
            u = -0.58 + 1.16 * (iu / nui)
            x = cx + u * hw
            y = cy - 0.74 * hd * math.sqrt(max(0.0, 1 - u * u)) - 0.006 + 0.045 * w * (1 - u * u) * math.sin(math.pi * v)
            z = v * h
            verts.append(base + R @ Vector((x, y, z)))
            pink = mixc(C['earIn'], C['cream'], smoothstep(0.55, 0.15, abs(u)) * smoothstep(0.9, 0.3, v) * 0.28)
            pink = mulc(pink, 0.94 + 0.08 * noise.noise(Vector((u * 3, v * 3, 2.7))))
            cols.append(pink)
    for iv in range(nvi):
        for iu in range(nui):
            a = iv * (nui + 1) + iu
            b = a + 1
            c = a + (nui + 1)
            d = c + 1
            faces.append((a, b, d, c))
    finish_mesh('ear_in', verts, faces, M_SOFT, detail_col, colors=cols, recalc=False)

    for uu, vv, ln, spread in ((-0.30, 0.16, 0.16, -0.35), (0.0, 0.14, 0.19, 0.0), (0.30, 0.18, 0.15, 0.35)):
        cx, cy, hw, hd = ring(vv)
        pl = Vector((cx + uu * hw, cy - 0.74 * hd * 0.85 - 0.02, vv * h))
        p0 = base + R @ pl
        d = R @ Vector((spread, -0.22, 1.0))
        p1 = p0 + d.normalized() * ln * 0.55 + Vector((0, 0, 0.015))
        p2 = p0 + d.normalized() * ln + R @ Vector((spread * 0.15, -0.05, 0.0))
        c0 = mixc(C['cream'], C['earIn'], 0.25)
        ear_tufts.append((p0, p1, p2, 0.012, 0.002, c0, mixc(C['cream'], (1, 1, 1), 0.35)))


def iris_color(C, ux, uy):
    r = math.sqrt(ux * ux + uy * uy)
    if r > 0.99:
        return C['eyeRim']
    pw = 0.21 * (1 - 0.42 * uy * uy)
    if abs(ux) < pw and abs(uy) < 0.86:
        return (0.010, 0.008, 0.007)
    t = smoothstep(0.15, 0.92, r)
    col = mixc(C['eyeIn'], C['eyeOut'], t)
    ang = math.atan2(uy, ux)
    streak = 0.5 + 0.5 * math.sin(ang * 17 + 2.5 * r)
    col = mulc(col, 0.88 + 0.20 * streak)
    col = mixc(col, C['eyeRim'], smoothstep(0.72, 0.97, r) * 0.90)
    col = mulc(col, 1 - smoothstep(0.20, 0.95, uy) * 0.34)
    return col


def add_eye(Head, breed, side, hr, style):
    hx, hy, hz = hr
    C = PAL[breed]
    mat_fur = FUR[breed]
    es = ell_surface(Head, (0, 0, 0), hr, side * 21.5, 7.5)
    es = Space(es.M @ Matrix.Translation((0, 0, -0.030)))
    ew = hx * 0.205
    eh = hz * 0.165
    ed = ew * 0.60
    k = hx / 0.47

    def fur_eye_paint(world, unit=None):
        return head_color(Head.inv().pt(world), breed, hr)

    if style == 'open':
        def rim_paint(world, unit=None):
            return mixc(C['eyeRim'], DARK_LINE, 0.35)
        add_ell('eye_rim', es.trs((0, 0, 0.002), (0, 0, 0), (ew * 1.24, eh * 1.30, 0.028 * k)).M,
                M_LINE, detail_col, 32, 18, paint=rim_paint)

        def eye_paint(world, unit):
            if unit.z < -0.02:
                return C['eyeRim']
            return iris_color(C, unit.x, unit.y)
        add_ell('eyeball', es.trs((0, 0, 0.024 * k), (0, 0, 0), (ew, eh, ed)).M,
                M_EYE, detail_col, 40, 26, paint=eye_paint)

        def on_eye(x, y):
            r2 = (x / ew) ** 2 + (y / eh) ** 2
            z = 0.024 * k + ed * math.sqrt(max(0.0, 1 - min(0.96, r2))) + 0.006 * k
            return (x, y, z)

        hx1, hy1, hz1 = on_eye(-ew * 0.32, eh * 0.30)
        add_ell('glint1', es.trs((hx1, hy1, hz1), (0, 0, 0), (ew * 0.20, eh * 0.22, 0.008 * k)).M,
                M_GLINT, detail_col, 16, 10, paint=lambda w, u=None: (1, 1, 1))
        hx2, hy2, hz2 = on_eye(ew * 0.28, -eh * 0.22)
        add_ell('glint2', es.trs((hx2, hy2, hz2), (0, 0, 0), (ew * 0.09, eh * 0.09, 0.006 * k)).M,
                M_GLINT, detail_col, 12, 8, paint=lambda w, u=None: (1, 1, 1))
        for lid in ('upper', 'lower'):
            pts = []
            for i in range(11):
                u = -1 + 2 * i / 10
                x = u * ew * 1.02
                if lid == 'upper':
                    y = eh * (0.10 + 0.80 * (1 - u * u) + 0.12 * u)
                else:
                    y = eh * (-0.12 - 0.66 * (1 - u * u) + 0.04 * u)
                r2 = min(0.95, (x / ew) ** 2 + (y / eh) ** 2)
                z = 0.024 * k + ed * math.sqrt(max(0.0, 1 - r2)) + 0.007 * k
                pts.append(es.pt((x, y, z)))
            rad = [0.008 * k, 0.013 * k, 0.013 * k, 0.008 * k] if lid == 'upper' else [0.0035 * k, 0.005 * k, 0.0035 * k]
            make_tube('lash_' + lid, pts, rad, M_LINE, detail_col, sides=6, n_per=2,
                      paint=lambda t, pos: DARK_LINE)
    else:
        happy = (style == 'happy')
        add_ell('eyelid', es.trs((0, 0.01 * (1 if happy else -0.4), 0.026 * k), (0, 0, 0),
                                 (ew * 1.14, eh * 1.04, 0.050 * k)).M,
                mat_fur, body_col, 32, 18, paint=fur_eye_paint)
        pts = []
        for i in range(11):
            u = -1 + 2 * i / 10
            x = u * ew * 1.04
            if happy:
                y = eh * (0.02 + 0.72 * (1 - u * u) + 0.12 * u)
            else:
                y = eh * (-0.06 - 0.42 * (1 - u * u) + 0.08 * u)
            z = 0.050 * k + 0.018 * k * math.sqrt(max(0.0, 1 - u * u))
            pts.append(es.pt((x, y, z)))
        make_tube('lash_closed', pts, [0.006 * k, 0.012 * k, 0.012 * k, 0.006 * k], M_LINE, detail_col,
                  sides=6, n_per=2, paint=lambda t, pos: DARK_LINE)


def build_head(breed, Head, hr, style='open', ear_cols=None):
    hx, hy, hz = hr
    C = PAL[breed]
    mat_fur = FUR[breed]
    inv = Head.inv()

    def hpaint(world, unit=None):
        return head_color(inv.pt(world), breed, hr)

    add_ell('head', Head.trs((0, 0, 0), (0, 0, 0), (hx, hy, hz)).M, mat_fur, body_col, 56, 34, paint=hpaint)
    for s in (-1, 1):
        add_ell('cheek', Head.trs((s * hx * 0.60, -hy * 0.12, -hz * 0.20), (0, 0, s * 0.10),
                                  (hx * 0.40, hy * 0.44, hz * 0.40)).M,
                mat_fur, body_col, 36, 22, paint=hpaint)
    add_ell('crown', Head.trs((0, hy * 0.05, hz * 0.42), (0, 0, 0), (hx * 0.72, hy * 0.76, hz * 0.58)).M,
            mat_fur, body_col, 40, 24, paint=hpaint)

    if ear_cols is None:
        ear_cols = (C['patchA'], C['patchB']) if breed == 'calico' else (C['main'], C['main'])
    tufts = []
    for s, ecol in ((-1, ear_cols[0]), (1, ear_cols[1])):
        make_ear(Head, breed, s, ecol, hx, hy, hz, tufts)

    crm = cream_paint(C)
    for s in (-1, 1):
        add_ell('muzzle_pad', Head.trs((s * hx * 0.165, -hy * 0.90, -hz * 0.29), (0, 0, s * 0.12),
                                       (hx * 0.22, hy * 0.24, hz * 0.185)).M,
                mat_fur, body_col, 32, 20, paint=lambda w, u=None: crm(w))
    add_ell('chin', Head.trs((0, -hy * 0.82, -hz * 0.47), (0.1, 0, 0), (hx * 0.19, hy * 0.19, hz * 0.13)).M,
            mat_fur, body_col, 28, 16, paint=lambda w, u=None: crm(w))
    add_ell('nose_bridge', Head.trs((0, -hy * 0.93, -hz * 0.02), (0, 0, 0), (hx * 0.14, hy * 0.14, hz * 0.20)).M,
            mat_fur, body_col, 28, 16, paint=lambda w, u=None: crm(w))

    def nose_deform(p):
        z = p.z
        x = p.x * (1.0 + 0.24 * z) * (1.0 - 0.16 * max(0.0, -z))
        return Vector((x, p.y * 0.72, z))

    def nose_paint(world, unit):
        base = C['nose']
        nx = abs(unit.x)
        nz = unit.z
        nostril = smoothstep(0.42, 0.20, math.sqrt((nx - 0.42) ** 2 / 0.16 + (nz + 0.18) ** 2 / 0.10))
        col = mixc(base, mulc(base, 0.30), nostril * 0.85)
        col = mixc(col, C['cream'], smoothstep(0.0, 0.85, -nz) * 0.35)
        return mulc(col, 0.95 + 0.08 * noise.noise(world * 6.0))

    add_ell('nose', Head.trs((0, -hy * 1.17, -hz * 0.085), (0, 0, 0), (hx * 0.13, hy * 0.085, hz * 0.105)).M,
            M_SOFT, detail_col, 32, 20, paint=nose_paint, deform=nose_deform)

    k = hx / 0.47
    p_nose = Head.pt((0, -hy * 1.21, -hz * 0.175))
    p_mid = Head.pt((0, -hy * 1.20, -hz * 0.25))
    make_tube('philtrum', [p_nose, p_mid], [0.0065 * k, 0.0072 * k], M_LINE, detail_col, sides=6, n_per=3,
              paint=lambda t, pos: DARK_LINE)
    for s in (-1, 1):
        lift = 0.045 if style == 'happy' else 0.0
        pts = [Head.pt((0, -hy * 1.20, -hz * 0.25)),
               Head.pt((s * hx * 0.05, -hy * 1.18, -hz * 0.295)),
               Head.pt((s * hx * 0.135, -hy * 1.11, -hz * (0.29 - lift))),
               Head.pt((s * hx * 0.19, -hy * 1.05, -hz * (0.24 - lift)))]
        make_tube('mouth', pts, [0.0072 * k, 0.0068 * k, 0.005 * k], M_LINE, detail_col, sides=6, n_per=3,
                  paint=lambda t, pos: DARK_LINE)

    for s in (-1, 1):
        add_eye(Head, breed, s, hr, style)

    wc = mixc(C['cream'], (1, 1, 1), 0.45)
    for s in (-1, 1):
        for dz, spread, droop, ln in ((0.02, 0.58, 0.16, 0.56), (-0.06, 0.62, 0.26, 0.60), (0.10, 0.50, 0.06, 0.52)):
            p0 = Head.pt((s * hx * 0.24, -hy * 1.04, -hz * (0.30 - dz * 0.3)))
            d = Head.dir((s * spread, -0.26, dz - droop))
            p1 = p0 + d.normalized() * ln * 0.5 * k + Head.dir((0, 0, 0.025))
            p2 = p0 + d.normalized() * ln * k + Head.dir((s * 0.08, 0.02, -0.12 * droop))
            make_tube('whisker', [p0, p1, p2], [0.006 * k, 0.0032 * k, 0.0015 * k], M_WHISKER, detail_col,
                      sides=4, n_per=4, paint=lambda t, pos: wc)
        for i, (dz, spread) in enumerate(((0.10, 0.35), (0.16, 0.22))):
            p0 = Head.pt((s * hx * 0.24, -hy * 0.72, hz * (0.36 + i * 0.04)))
            d = Head.dir((s * spread, -0.25, 0.8 + dz))
            p1 = p0 + d.normalized() * 0.09 * k
            p2 = p0 + d.normalized() * 0.18 * k + Head.dir((s * 0.04, 0, 0.02))
            make_tube('brow_whisker', [p0, p1, p2], [0.0045 * k, 0.0024 * k, 0.0012 * k], M_WHISKER, detail_col,
                      sides=4, n_per=4, paint=lambda t, pos: wc)

    ruff = []
    for s in (-1, 1):
        for layer, (ext, dz, ln, tilt) in enumerate(((0.94, -0.12, 0.21, 0.30), (0.88, 0.06, 0.19, 0.15), (1.00, -0.30, 0.23, 0.42))):
            for j in range(3):
                off = (j - 1) * 0.16
                p0 = Head.pt((s * hx * (0.66 + 0.05 * layer), -hy * (0.06 + 0.04 * j), -hz * (0.10 + off - dz)))
                d = Head.dir((s * ext, -0.22, -0.30 + tilt + off * 0.6))
                p1 = p0 + d.normalized() * ln * 0.55 * k
                p2 = p0 + d.normalized() * ln * k + Head.dir((s * 0.04, 0.0, -0.07))
                c0 = mixc(head_color(inv.pt(p0), breed, hr), C['cream'], 0.30)
                c1 = mixc(c0, C['cream'], 0.45)
                ruff.append((p0, p1, p2, 0.018 * k, 0.0025, c0, c1))
    ruff += tufts
    make_strands('head_fur', ruff, mat_fur, detail_col)


def add_chest_ruff(breed, Torso, radii, spine='z'):
    C = PAL[breed]
    rx, ry, rz = radii
    tp = torso_paint_fn(breed, Torso, radii, spine)
    strands = []
    n = 9
    for i in range(n):
        u = (i / (n - 1) - 0.5) * 2
        if spine == 'z':
            nz = 0.35 - 0.45 * abs(u) - 0.10 * (i % 2)
            p_local = Vector((u * rx * 0.50, -ry * 0.80, nz * rz))
        else:
            p_local = Vector((u * rx * 0.55, -ry * 0.72 + abs(u) * ry * 0.25, (0.15 - 0.15 * abs(u)) * rz))
        p0 = Torso.pt(p_local)
        d = Torso.dir((u * 0.35, -0.55, -0.65))
        ln = 0.15 + 0.06 * ((i * 7) % 3) / 2
        p1 = p0 + d.normalized() * ln * 0.55
        p2 = p0 + d.normalized() * ln + Torso.dir((0, 0, -0.06))
        base = mixc(tp(p0), C['cream'], 0.45)
        strands.append((p0, p1, p2, 0.022, 0.003, base, mixc(base, C['cream'], 0.5)))
    make_strands('chest_fur', strands, FUR[breed], detail_col)


def add_paw(name, pos, yaw, pitch, size, paint, mat, col, toes=True):
    M = Space(Matrix.Translation(Vector(pos)) @ Euler((pitch, 0, yaw), 'XYZ').to_matrix().to_4x4())
    add_ell(name, M.trs((0, 0, 0), (0, 0, 0), (size * 1.02, size * 1.32, size * 0.80)).M, mat, col, 28, 18, paint=paint)
    if toes:
        for tx in (-0.62, 0.0, 0.62):
            add_ell(name + '_toe', M.trs((tx * size * 0.58, -size * 0.94, -size * 0.10), (0.14, 0, tx * 0.12),
                                        (size * 0.40, size * 0.52, size * 0.46)).M, mat, col, 20, 14, paint=paint)
        for tx in (-0.31, 0.31):
            p0 = M.pt((tx * size, -size * 0.96, size * 0.40))
            p1 = M.pt((tx * size * 1.06, -size * 1.34, size * 0.24))
            make_tube('toe_line', [p0, p1], [0.007, 0.004], M_LINE, detail_col, sides=5, n_per=2,
                      paint=lambda t, pos: DARK_LINE)
    return M


def add_tail(breed, ctrl, radii, tuft=True):
    make_tube('tail', ctrl, radii, FUR[breed], body_col, sides=16, n_per=8, paint=tail_paint(breed))
    if tuft:
        C = PAL[breed]
        pts = catmull(ctrl, 8)
        tip = pts[-1]
        prev = pts[-5]
        d = (tip - prev).normalized()
        side = Vector((0, 0, 1)).cross(d)
        if side.length < 1e-4:
            side = Vector((1, 0, 0))
        side.normalize()
        up = d.cross(side).normalized()
        strands = []
        for i in range(6):
            a = TAU * i / 6
            off = side * math.cos(a) * 0.05 + up * math.sin(a) * 0.05
            p0 = tip - d * 0.05 + off * 0.5
            p1 = tip + off * 1.1 + d * 0.04
            p2 = tip + off * 1.8 + d * 0.11
            c0 = mixc(tail_paint(breed)(0.94, p0), C['cream'], 0.25)
            strands.append((p0, p1, p2, 0.016, 0.002, c0, mixc(c0, C['cream'], 0.4)))
        make_strands('tail_fur', strands, FUR[breed], detail_col)


# --------------------------------------------------------------------------
# 姿态：坐 / 睡 / 走（4 帧侧视 IK 步态）/ 跳（3 帧侧视）
# --------------------------------------------------------------------------
def clear_frame():
    for col in (body_col, detail_col):
        for ob in list(col.objects):
            bpy.data.objects.remove(ob, do_unlink=True)


def ik2(S, W, l1, l2, bend):
    S = Vector(S)
    W = Vector(W)
    d = W - S
    dist = d.length
    dist = max(min(dist, l1 + l2 - 0.008), abs(l1 - l2) + 0.02)
    dirv = d.normalized()
    W2 = S + dirv * dist
    a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    h = math.sqrt(max(0.0, l1 * l1 - a * a))
    perp = bend - dirv * bend.dot(dirv)
    if perp.length < 1e-5:
        perp = Vector((0, 0, 1)).cross(dirv)
    perp.normalize()
    return S + dirv * a + perp * h, W2


def build_sit(breed, style):
    C = PAL[breed]
    fur = FUR[breed]
    body_c = (0, 0.20, 0.86)
    body_r = (0.56, 0.56, 0.72)
    Torso = Space(TRS(body_c, (0.06, 0, 0)))
    tp = torso_paint_fn(breed, Torso, body_r, 'z')
    add_ell('body', Torso.trs((0, 0, 0), (0, 0, 0), body_r).M, fur, body_col, 56, 34, paint=tp)
    add_ell('rump', TRS((0, 0.34, 0.46), (0.05, 0, 0), (0.62, 0.58, 0.46)), fur, body_col, 56, 30, paint=tp)
    for s in (-1, 1):
        add_ell('thigh', TRS((s * 0.36, 0.28, 0.44), (0.10, 0, s * 0.12), (0.34, 0.46, 0.42)),
                fur, body_col, 44, 26, paint=tp)
    add_ell('chest', TRS((0, -0.10, 1.22), (-0.08, 0, 0), (0.40, 0.40, 0.46)), fur, body_col, 48, 28, paint=tp)
    add_ell('neck', TRS((0, -0.18, 1.58), (0.12, 0, 0), (0.29, 0.30, 0.30)), fur, body_col, 40, 24, paint=tp)
    for s in (-1, 1):
        add_ell('shoulder', TRS((s * 0.24, -0.14, 1.32), (0, 0, 0), (0.20, 0.22, 0.24)),
                fur, body_col, 32, 20, paint=tp)
        sock = 0.55 if breed == 'tuxedo' else (0.62 if breed == 'calico' else None)
        lp = limb_paint(breed, sock_from=sock, sock_col=C['paw'], stripe_rings=(breed == 'orange'), seed=s * 3.7)
        make_tube('front_leg', [(s * 0.21, -0.20, 1.32), (s * 0.23, -0.28, 0.92), (s * 0.22, -0.42, 0.22)],
                  [0.145, 0.115, 0.095], fur, body_col, sides=16, n_per=8, paint=lp)
        add_paw('front_paw', (s * 0.22, -0.55, 0.105), yaw=s * -0.06, pitch=0.0, size=0.115,
                paint=paw_paint(breed), mat=fur, col=body_col)
        add_paw('hind_paw', (s * 0.58, -0.18, 0.10), yaw=s * 0.12, pitch=0.0, size=0.11,
                paint=paw_paint(breed), mat=fur, col=body_col)

    Head = Space(TRS((0, -0.28, 1.92), (0.05, 0, 0)))
    hr = (0.47, 0.43, 0.41)
    build_head(breed, Head, hr, style=style)

    tail_ctrl = [(0.46, 0.50, 0.32), (0.86, 0.42, 0.22), (1.08, 0.02, 0.14), (0.98, -0.42, 0.11),
                 (0.62, -0.70, 0.10), (0.20, -0.76, 0.11), (-0.08, -0.74, 0.12)]
    add_tail(breed, tail_ctrl, [0.115, 0.112, 0.105, 0.10, 0.092, 0.08, 0.055])
    add_chest_ruff(breed, Torso, body_r, 'z')


def build_sleep(breed):
    C = PAL[breed]
    fur = FUR[breed]
    body_c = (0, 0.06, 0.44)
    body_r = (0.84, 0.62, 0.44)
    Torso = Space(TRS(body_c, (0.02, 0, 0.04)))
    tp = torso_paint_fn(breed, Torso, body_r, 'y')
    add_ell('body', Torso.trs((0, 0, 0), (0, 0, 0), body_r).M, fur, body_col, 56, 32, paint=tp)
    add_ell('haunch', TRS((-0.38, 0.18, 0.40), (0.05, 0.2, -0.1), (0.46, 0.50, 0.40)), fur, body_col, 44, 26, paint=tp)
    add_ell('chest', TRS((0.32, -0.22, 0.40), (0.06, -0.1, 0.15), (0.40, 0.40, 0.37)), fur, body_col, 44, 26, paint=tp)
    add_paw('paw_l', (0.10, -0.64, 0.095), yaw=0.10, pitch=0.0, size=0.10, paint=paw_paint(breed), mat=fur, col=body_col)
    add_paw('paw_r', (0.44, -0.58, 0.095), yaw=-0.12, pitch=0.0, size=0.10, paint=paw_paint(breed), mat=fur, col=body_col)
    Head = Space(TRS((0.34, -0.42, 0.60), (0.22, 0.06, 0.20)))
    hr = (0.375, 0.345, 0.33)
    build_head(breed, Head, hr, style='blink')
    tail_ctrl = [(-0.72, 0.30, 0.24), (-0.94, 0.02, 0.15), (-0.82, -0.40, 0.11), (-0.46, -0.68, 0.10),
                 (-0.08, -0.78, 0.10), (0.12, -0.80, 0.11)]
    add_tail(breed, tail_ctrl, [0.105, 0.105, 0.10, 0.094, 0.082, 0.058])
    add_chest_ruff(breed, Torso, body_r, 'y')


def add_side_body(breed, body_c, body_rot, body_r, head_c, head_rot, hr, style='open'):
    fur = FUR[breed]
    Torso = Space(TRS(body_c, body_rot))
    tp = torso_paint_fn(breed, Torso, body_r, 'y')
    add_ell('body', Torso.trs((0, 0, 0), (0, 0, 0), body_r).M, fur, body_col, 56, 32, paint=tp)
    add_ell('chest', TRS((0, -body_r[1] * 0.72, body_c[2] + 0.02), (-0.05, 0, 0),
                         (body_r[0] * 0.93, body_r[1] * 0.55, body_r[2] * 0.93)), fur, body_col, 44, 26, paint=tp)
    add_ell('rump', TRS((0, body_r[1] * 0.72, body_c[2] + 0.02), (0.04, 0, 0),
                        (body_r[0] * 0.97, body_r[1] * 0.62, body_r[2] * 1.0)), fur, body_col, 44, 26, paint=tp)
    add_ell('neck', TRS((0, -body_r[1] * 1.02, body_c[2] + 0.28), (0.30, 0, 0), (0.25, 0.29, 0.28)),
            fur, body_col, 36, 22, paint=tp)
    Head = Space(TRS(head_c, head_rot))
    build_head(breed, Head, hr, style=style)
    return Torso, tp, Head


def side_front_leg(breed, x, S, W, paw_pos, pitch=0.0, seed=0.0, paw_size=0.11):
    C = PAL[breed]
    fur = FUR[breed]
    E, W2 = ik2(S, W, 0.42, 0.44, Vector((0, 1, 0)))
    sock = 0.60 if breed == 'tuxedo' else (0.66 if breed == 'calico' else None)
    lp = limb_paint(breed, sock_from=sock, sock_col=C['paw'], stripe_rings=(breed == 'orange'), seed=seed)
    make_tube('front_leg', [S, E, W2], [0.135, 0.105, 0.088], fur, body_col, sides=14, n_per=8, paint=lp)
    add_paw('front_paw', paw_pos, yaw=0.0, pitch=pitch, size=paw_size, paint=paw_paint(breed), mat=fur, col=body_col)


def side_hind_leg(breed, x, H, Ht, P, paw_pos, pitch=0.0, seed=0.0, paw_size=0.11, add_thigh=True, tp=None):
    C = PAL[breed]
    fur = FUR[breed]
    K, Hk = ik2(H, Ht, 0.42, 0.40, Vector((0, -1, 0)))
    if add_thigh and tp is not None:
        add_ell('thigh', TRS((x, H[1] - 0.02, H[2] - 0.04), (0, 0, 0), (0.24, 0.30, 0.32)),
                fur, body_col, 36, 22, paint=tp)
    sock = 0.74 if breed == 'tuxedo' else (0.80 if breed == 'calico' else None)
    lp = limb_paint(breed, sock_from=sock, sock_col=C['paw'], stripe_rings=(breed == 'orange'), seed=seed)
    make_tube('hind_leg', [H, K, Hk], [0.19, 0.125, 0.09], fur, body_col, sides=14, n_per=8, paint=lp)
    fp = limb_paint(breed, sock_from=(-1.0 if breed in ('tuxedo', 'calico') else None), sock_col=C['paw'])
    make_tube('hind_foot', [Hk, P], [0.09, 0.085], fur, body_col, sides=12, n_per=4, paint=fp)
    add_paw('hind_paw', paw_pos, yaw=0.0, pitch=pitch, size=paw_size, paint=paw_paint(breed), mat=fur, col=body_col)


def build_walk(breed, frame):
    phase = frame * TAU / 4
    bob = 0.030 * math.cos(2 * phase)
    body_c = (0, 0.02, 0.96 + bob)
    body_r = (0.38, 0.70, 0.40)
    head_c = (0, -0.98, 1.40 + bob * 1.1 + 0.012 * math.sin(2 * phase))
    head_rot = (0.06 + 0.02 * math.sin(2 * phase), 0, 0)
    hr = (0.375, 0.35, 0.335)
    Torso, tp, Head = add_side_body(breed, body_c, (-0.015, 0, 0), body_r, head_c, head_rot, hr)
    legs = [('hind', -1, 0.0, -0.26, 0.50, 0.16), ('front', -1, 0.25, -0.24, -0.44, 0.19),
            ('hind', 1, 0.5, 0.26, 0.50, 0.16), ('front', 1, 0.75, 0.24, -0.44, 0.19)]
    for kind, side, ph, x, y0, amp in legs:
        u = (frame / 4.0 + ph) % 1.0
        paw_y = y0 + amp * math.cos(TAU * u)
        lift = 0.14 * max(0.0, math.sin(TAU * u)) ** 0.85
        if kind == 'front':
            S = Vector((x, -0.40, 0.93 + bob))
            W = Vector((x, paw_y, 0.17 + lift))
            side_front_leg(breed, x, S, W, (x, paw_y - 0.05, 0.085 + lift * 0.72),
                           pitch=-0.35 * lift, seed=side * 2.3)
        else:
            H = Vector((x, 0.50, 0.92 + bob))
            Ht = Vector((x, paw_y + 0.10, 0.25 + lift))
            P = Vector((x, paw_y, 0.085 + lift * 0.72))
            side_hind_leg(breed, x, H, Ht, P, (x, paw_y - 0.03, 0.085 + lift * 0.72),
                          pitch=-0.30 * lift, seed=side * 4.1, tp=tp)
    sway = math.sin(phase) * 0.06
    tail_ctrl = [(0, 0.80, 1.04 + bob), (0, 1.06, 1.18 + bob), (0, 1.24 + sway, 1.48 + bob),
                 (0, 1.20 + sway * 0.8, 1.78 + bob), (0, 1.05 + sway * 0.5, 1.94 + bob)]
    add_tail(breed, tail_ctrl, [0.11, 0.108, 0.10, 0.09, 0.065])
    add_chest_ruff(breed, Torso, body_r, 'y')


def build_jump(breed, frame):
    if frame == 0:      # 起跳：前爪前伸、后腿蹬地
        body_c = (0, 0.0, 0.98)
        body_rot = (-0.20, 0, 0)
        head_c = (0, -0.88, 1.44)
        head_rot = (-0.08, 0, 0)
        front = dict(S=(0, -0.42, 1.02), W=(0, -0.78, 0.66), paw=(0, -0.86, 0.60), pitch=-0.50)
        hind = dict(H=(0, 0.48, 0.88), Ht=(0, 0.72, 0.28), P=(0, 0.86, 0.085), paw=(0, 0.83, 0.085), pitch=0.15)
        tail_ctrl = [(0, 0.72, 0.94), (0, 1.10, 0.82), (0, 1.44, 0.78), (0, 1.66, 0.86)]
        tail_r = [0.11, 0.105, 0.095, 0.08, 0.06]
    elif frame == 1:    # 腾空：身体舒展，前爪前探、后腿后蹬
        body_c = (0, 0.02, 1.16)
        body_rot = (-0.02, 0, 0)
        head_c = (0, -0.94, 1.58)
        head_rot = (0.0, 0, 0)
        front = dict(S=(0, -0.42, 1.12), W=(0, -1.14, 0.92), paw=(0, -1.22, 0.88), pitch=-0.45)
        hind = dict(H=(0, 0.50, 1.08), Ht=(0, 0.94, 0.80), P=(0, 1.22, 0.68), paw=(0, 1.24, 0.66), pitch=-0.40)
        tail_ctrl = [(0, 0.74, 1.16), (0, 1.06, 1.24), (0, 1.32, 1.20), (0, 1.48, 1.10)]
        tail_r = [0.11, 0.105, 0.095, 0.08, 0.06]
    else:               # 下落：前爪探向地面，后腿收起
        body_c = (0, 0.0, 0.95)
        body_rot = (0.16, 0, 0)
        head_c = (0, -0.94, 1.28)
        head_rot = (0.08, 0, 0)
        front = dict(S=(0, -0.40, 0.93), W=(0, -0.66, 0.16), paw=(0, -0.70, 0.09), pitch=0.15)
        hind = dict(H=(0, 0.48, 0.88), Ht=(0, 0.70, 0.50), P=(0, 0.90, 0.42), paw=(0, 0.90, 0.40), pitch=-0.30)
        tail_ctrl = [(0, 0.72, 1.02), (0, 1.04, 1.32), (0, 1.04, 1.62), (0, 0.94, 1.82)]
        tail_r = [0.11, 0.105, 0.095, 0.08, 0.06]
    body_r = (0.38, 0.70, 0.40)
    hr = (0.375, 0.35, 0.335)
    Torso, tp, Head = add_side_body(breed, body_c, body_rot, body_r, head_c, head_rot, hr)
    for side in (-1, 1):
        x = side * 0.24
        S = Vector((x, front['S'][1], front['S'][2]))
        W = Vector((x, front['W'][1], front['W'][2]))
        side_front_leg(breed, x, S, W, (x, front['paw'][1], front['paw'][2]),
                       pitch=front['pitch'], seed=side * 2.9)
        xh = side * 0.26
        H = Vector((xh, hind['H'][1], hind['H'][2]))
        Ht = Vector((xh, hind['Ht'][1], hind['Ht'][2]))
        P = Vector((xh, hind['P'][1], hind['P'][2]))
        side_hind_leg(breed, xh, H, Ht, P, (xh, hind['paw'][1], hind['paw'][2]),
                      pitch=hind['pitch'], seed=side * 5.3, tp=tp)
    add_tail(breed, tail_ctrl, tail_r)
    add_chest_ruff(breed, Torso, body_r, 'y')


# --------------------------------------------------------------------------
# 渲染
# --------------------------------------------------------------------------
RENDER_JOBS = []
for breed in BREEDS:
    RENDER_JOBS += [
        (breed, 'sit_open', 'front', lambda b=breed: build_sit(b, 'open')),
        (breed, 'sit_blink', 'front', lambda b=breed: build_sit(b, 'blink')),
        (breed, 'sit_happy', 'front', lambda b=breed: build_sit(b, 'happy')),
        (breed, 'sleep', 'front', lambda b=breed: build_sleep(b)),
    ]
    for i in range(4):
        RENDER_JOBS.append((breed, f'walk{i}', 'side', lambda b=breed, i=i: build_walk(b, i)))
    for i in range(3):
        RENDER_JOBS.append((breed, f'jump{i}', 'side', lambda b=breed, i=i: build_jump(b, i)))
if KEY_FILTER:
    RENDER_JOBS = [j for j in RENDER_JOBS if j[1] in KEY_FILTER]

t0 = time.time()
for idx, (breed, key, view, builder) in enumerate(RENDER_JOBS):
    clear_frame()
    set_cam_view(view)
    builder()
    scene.render.filepath = os.path.join(FRAMES_DIR, f'{breed}_{key}.png')
    bpy.ops.render.render(write_still=True)
    print(f'[cats] {idx + 1}/{len(RENDER_JOBS)} {breed}_{key}  ({time.time() - t0:.1f}s)', flush=True)

from bpy_extras.object_utils import world_to_camera_view
ndc = world_to_camera_view(scene, cam, Vector((0, 0, 0)))
print(f'[cats] anchor_ndc = ({ndc.x:.4f}, {ndc.y:.4f})  engine={ENGINE}  frames={len(RENDER_JOBS)}')
print('[cats] done')
