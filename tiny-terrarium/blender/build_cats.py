"""
《一捧春山》三只小猫的 Blender 程序化 3D 模型与精灵渲染脚本
================================================================
用 Blender 4.5 LTS 无头运行，生成小橘猫 / 奶牛猫 / 三花猫的 Q 版 3D 模型，
分别渲染坐（睁眼 / 眨眼 / 开心）、睡、走（4 帧）、跳（3 帧）共 11 帧：
    blender --background --python build_cats.py -- <out_dir> [EEVEE|CYCLES] [breed_filter]

输出：<out_dir>/frames/{breed}_{frame}.png（512×512 透明底 RGBA）
相机为正交水平机位（front：坐/睡；side：走/跳），世界原点 (0,0,0) 投影在
画面 (0.5, 0.90) 处，因此所有帧共享同一脚底锚点，运行时可无缝翻转/替换。
颜色按 sRGB 输入并转线性，View Transform 用 Standard，保持和游戏里的
暖色绘本风一致；Freestyle 只给主体轮廓描深棕线，斑纹/眼睛/胡须不描边。
模型完全由脚本生成，无外部素材，可在任意装好 Blender 4.5 的机器复现。
"""
import bpy
import math
import os
import sys
import time
from mathutils import Vector, Matrix, Euler

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT_DIR = argv[0] if argv else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'renders')
ENGINE = (argv[1] if len(argv) > 1 else 'EEVEE').upper()
FILTER = [s for s in (argv[2].split(',') if len(argv) > 2 else []) if s]
FRAMES_DIR = os.path.join(OUT_DIR, 'frames')
os.makedirs(FRAMES_DIR, exist_ok=True)

RES = 512
ORTHO = 3.30
CAM_Z = 0.40 * ORTHO          # world z=0 -> normalized y = 0.5 + 0.4 = 0.90
TAU = math.tau

# --------------------------------------------------------------------------
# 配色（与 index.html 里 CAT_BREEDS 一致）
# --------------------------------------------------------------------------
COATS = {
    'orange': dict(
        main='#DB9A5E', dark='#BC7C46', stripe='#B4713C', belly='#FAECD6', chest='#FCF1DF',
        paw='#FCEEDA', earIn='#F0B4A6', nose='#DE938E', tail='#CB874F', tailTip='#F9E8D0',
        eye='#6D7C45', patchA=None, patchB=None,
    ),
    'tuxedo': dict(
        main='#474852', dark='#30313A', stripe=None, belly='#F8F4EB', chest='#FBF8F1',
        paw='#FCF9F3', earIn='#DDA9A4', nose='#E7A9A2', tail='#3B3C45', tailTip='#F8F4EB',
        eye='#D8B84A', patchA='#F8F4EB', patchB=None,
    ),
    'calico': dict(
        main='#F5EDDF', dark='#DFD1BC', stripe=None, belly='#FFFCF6', chest='#FFFDF8',
        paw='#FFFDF8', earIn='#F2B8AE', nose='#E39C96', tail='#E2A064', tailTip='#4A403B',
        eye='#C6913F', patchA='#DD9958', patchB='#4D433F',
    ),
}
BREEDS = [b for b in ('orange', 'tuxedo', 'calico') if not FILTER or b in FILTER]


def s2l(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h, a=1.0):
    h = h.lstrip('#')
    return (s2l(int(h[0:2], 16)), s2l(int(h[2:4], 16)), s2l(int(h[4:6], 16)), a)


MAT_CACHE = {}


def get_mat(name, hexv, rough=0.95, emit=0.0, alpha=1.0):
    key = (name, hexv, rough, emit, alpha)
    if key in MAT_CACHE:
        return MAT_CACHE[key]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = hex_rgba(hexv)
    bsdf.inputs['Roughness'].default_value = rough
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.22
    if 'Sheen Weight' in bsdf.inputs:
        bsdf.inputs['Sheen Weight'].default_value = 0.25
    if emit > 0:
        bsdf.inputs['Emission Color'].default_value = hex_rgba(hexv)
        bsdf.inputs['Emission Strength'].default_value = emit
    if alpha < 1.0:
        bsdf.inputs['Alpha'].default_value = alpha
        if hasattr(m, 'surface_render_method'):
            m.surface_render_method = 'DITHERED'
    MAT_CACHE[key] = m
    return m


def breed_mats(breed):
    coat = COATS[breed]
    mats = {}
    for k in ('main', 'dark', 'stripe', 'belly', 'chest', 'paw', 'earIn', 'nose', 'tail', 'tailTip', 'eye', 'patchA', 'patchB'):
        if coat.get(k):
            mats[k] = get_mat(f'{breed}_{k}', coat[k])
    mats['outline'] = get_mat('outline', '#3B2820', rough=1.0)
    mats['pupil'] = get_mat('pupil', '#231B18', rough=0.55)
    mats['highlight'] = get_mat('highlight', '#FFFFFF', rough=0.5, emit=0.75)
    mats['mouth'] = get_mat('mouth', '#6B4038', rough=1.0)
    mats['whisker'] = get_mat('whisker', '#FFF9EE', rough=0.9, emit=0.12)
    mats['blush'] = get_mat('blush', '#F08E86', rough=1.0, alpha=0.55)
    mats['tongue'] = get_mat('tongue', '#E58C8E', rough=0.9)
    return mats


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
scene.view_settings.exposure = -0.12
scene.view_settings.gamma = 1.0

if ENGINE == 'CYCLES':
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 40
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.cycles.transparent_max_bounces = 4
else:
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    try:
        scene.eevee.taa_render_samples = 32
    except Exception:
        pass
    for attr, val in (('use_gtao', True), ('use_shadows', True), ('use_raytracing', False)):
        if hasattr(scene.eevee, attr):
            try:
                setattr(scene.eevee, attr, val)
            except Exception:
                pass

# 透明底 + 柔和棚拍灯
world = bpy.data.worlds.new('WarmWorld')
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get('Background')
bg.inputs[0].default_value = hex_rgba('#FFF6E9')
bg.inputs[1].default_value = 0.56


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


LIGHT_RIG = [
    add_area('Key', (3.4, -4.4, 5.2), (0, 0, 1.2), 4.2, 560, (1.0, 0.94, 0.86)),
    add_area('Fill', (-4.2, -3.2, 2.6), (0, 0, 1.1), 5.0, 210, (0.86, 0.92, 1.0)),
    add_area('Rim', (-1.4, 4.6, 4.4), (0, 0, 1.4), 3.0, 460, (1.0, 0.88, 0.72)),
]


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

# Freestyle：只描 Outline 集合里的主体轮廓，线条深棕、粗细随 512→256 缩放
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
ls.linestyle.color = (0.045, 0.028, 0.018)
ls.linestyle.thickness = 4.0
ls.linestyle.alpha = 1.0


# --------------------------------------------------------------------------
# 建模小工具
# --------------------------------------------------------------------------
def TRS(t=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    return (Matrix.Translation(Vector(t)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
            @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0)))


def move_to(ob, col):
    for c in list(ob.users_collection):
        c.objects.unlink(ob)
    col.objects.link(ob)


class Space:
    def __init__(self, M=None):
        self.M = M.copy() if M is not None else Matrix.Identity(4)

    def sub(self, t=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
        return Space(self.M @ TRS(t, rot, scale))

    def pt(self, v):
        return self.M @ Vector(v)

    def ell(self, name, material, t=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), col=None, segs=36, rings=22):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0)
        ob = bpy.context.object
        ob.name = name
        for p in ob.data.polygons:
            p.use_smooth = True
        ob.data.materials.append(material)
        move_to(ob, col or detail_col)
        ob.matrix_world = self.M @ TRS(t, rot, scale)
        return ob


ROOT = Space()


def ell_surface(space, center, radii, az_deg, el_deg, spin=0.0):
    """在椭球表面取一点，返回局部 Z 沿外法线的坐标架。az=0 朝前(-Y)，+az 朝 +X。"""
    az = math.radians(az_deg)
    el = math.radians(el_deg)
    d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    p = Vector((center[0] + d.x * radii[0], center[1] + d.y * radii[1], center[2] + d.z * radii[2]))
    q = d.to_track_quat('Z', 'Y')
    return Space(space.M @ Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Rotation(spin, 4, 'Z'))


def patch(name, surf, w, h, thick, material, inset=0.62, col=None):
    return surf.ell(name, material, (0, 0, -thick * inset), (w, h, thick), col=col or detail_col, segs=28, rings=16)


def tube_mesh(name, pts, radius, material, col=None, taper=None, bevel_res=5, resolution=14):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.resolution_u = resolution
    cu.bevel_depth = radius
    cu.bevel_resolution = bevel_res
    cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(pts) - 1)
    for i, (bp, p) in enumerate(zip(sp.bezier_points, pts)):
        bp.co = Vector(p)
        bp.handle_left_type = 'AUTO'
        bp.handle_right_type = 'AUTO'
        bp.radius = taper[i] if taper else 1.0
    cu.materials.append(material)
    ob = bpy.data.objects.new(name, cu)
    scene.collection.objects.link(ob)
    move_to(ob, col or body_col)
    bpy.context.view_layer.objects.active = ob
    for o in list(bpy.context.selected_objects):
        o.select_set(False)
    ob.select_set(True)
    bpy.ops.object.convert(target='MESH')
    ob = bpy.context.object
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def add_ring(pos, tangent, major, minor, material):
    q = Vector(tangent).normalized().to_track_quat('Z', 'Y')
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=28, minor_segments=8)
    ob = bpy.context.object
    ob.name = 'tail_ring'
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.materials.append(material)
    move_to(ob, detail_col)
    ob.matrix_world = Matrix.Translation(Vector(pos)) @ q.to_matrix().to_4x4()
    return ob


_unit_cone = None


def unit_cone(name, material, col):
    global _unit_cone
    bpy.ops.mesh.primitive_cone_add(vertices=36, radius1=1.0, radius2=0.055, depth=1.0)
    ob = bpy.context.object
    ob.name = name
    for v in ob.data.vertices:
        v.co.z += 0.5
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.materials.append(material)
    move_to(ob, col)
    return ob


def clear_frame():
    for col in (body_col, detail_col):
        for ob in list(col.objects):
            bpy.data.objects.remove(ob, do_unlink=True)


def add_ear(head, radii, mats, side, outer_mat, ear_len=0.60, ear_w=0.50, tilt_out=0.42, tilt_back=-0.10):
    """耳朵：本地 +Z 朝上变尖，外侧用主色/斑块色，内侧粉色朝前(-Y)。"""
    rx = radii[0]
    base = (side * 0.52 * rx, 0.05 * radii[1], 0.50 * radii[2] + 0.08 * rx)
    rot = (tilt_back, side * tilt_out, 0.0)
    h = ear_len * rx * 0.95
    w = ear_w * rx
    outer = unit_cone('ear', outer_mat, body_col)
    outer.matrix_world = head.M @ TRS(base, rot, (w, w * 0.46, h))
    inner = unit_cone('ear_in', mats['earIn'], detail_col)
    inner_off = (side * 0.52 * rx - side * 0.015 * rx, 0.05 * radii[1] - w * 0.28, 0.50 * radii[2] + 0.11 * rx)
    inner.matrix_world = head.M @ TRS(inner_off, rot, (w * 0.58, w * 0.24, h * 0.70))


def add_open_eye(es, mats, k):
    ew, eh = 0.158 * k, 0.200 * k
    es.ell('eye_rim', mats['outline'], (0, 0, 0.004), (ew * 1.15, eh * 1.11, 0.045 * k), col=detail_col, segs=32, rings=18)
    es.ell('iris', mats['eye'], (0, 0, 0.026 * k), (ew, eh, 0.052 * k), col=detail_col, segs=32, rings=18)
    es.ell('pupil', mats['pupil'], (0, 0.005 * k, 0.052 * k), (ew * 0.52, eh * 0.80, 0.040 * k), col=detail_col, segs=28, rings=16)
    es.ell('hl_big', mats['highlight'], (-ew * 0.36, eh * 0.36, 0.083 * k), (ew * 0.34, eh * 0.29, 0.026 * k), col=detail_col, segs=20, rings=12)
    es.ell('hl_small', mats['highlight'], (ew * 0.36, -eh * 0.42, 0.081 * k), (ew * 0.16, eh * 0.15, 0.020 * k), col=detail_col, segs=16, rings=10)


def add_closed_eye(es, mats, k, happy=False):
    w = 0.175 * k
    pts = []
    n = 9
    for i in range(n):
        u = -1 + 2 * i / (n - 1)
        x = u * w
        if happy:
            y = (0.085 * (1 - u * u) - 0.012) * k
        else:
            y = (-0.055 * (1 - u * u) - 0.004) * k
        pts.append(es.pt((x, y, 0.072 * k)))
    tube_mesh('eyelid', pts, 0.026 * k if happy else 0.023 * k, mats['outline'], detail_col, bevel_res=3, resolution=10)


def add_muzzle(head, radii, mats, k, tongue=False):
    rx, ry, rz = radii
    chest = mats['chest']
    head.ell('muzzle', chest, (0, -ry * 0.88, -rz * 0.20), (rx * 0.44, ry * 0.30, rz * 0.27), col=detail_col, segs=32, rings=18)
    for side in (-1, 1):
        head.ell('muzzle_puff', chest, (side * rx * 0.19, -ry * 0.97, -rz * 0.24), (rx * 0.27, ry * 0.20, rz * 0.19), col=detail_col, segs=28, rings=16)
    # 小粉鼻
    head.ell('nose', mats['nose'], (0, -ry * 1.02, -rz * 0.07), (rx * 0.095, ry * 0.06, rz * 0.07), col=detail_col, segs=24, rings=14)
    # w 形嘴
    p0 = head.pt((0, -ry * 1.04, -rz * 0.17))
    for side in (-1, 1):
        p1 = head.pt((side * rx * 0.035, -ry * 1.05, -rz * 0.27))
        p2 = head.pt((side * rx * 0.14, -ry * 0.975, -rz * 0.24))
        tube_mesh('mouth', [p0, p1, p2], 0.019 * k, mats['mouth'], detail_col, bevel_res=3, resolution=10)
    if tongue:
        head.ell('tongue', mats['tongue'], (0, -ry * 1.00, -rz * 0.35), (rx * 0.075, ry * 0.05, rz * 0.075), col=detail_col, segs=20, rings=12)
    # 胡须（每边三根，从腮边向外散开，细细的白色）
    for side in (-1, 1):
        for i, zf in enumerate((-0.12, -0.24, -0.36)):
            a = head.pt((side * rx * 0.48, -ry * 0.72, rz * zf))
            b = head.pt((side * rx * 0.80, -ry * 0.65, rz * (zf + 0.05 + (1 - i) * 0.06)))
            c = head.pt((side * rx * 1.06, -ry * 0.50, rz * (zf + 0.11 + (1 - i) * 0.12)))
            tube_mesh('whisker', [a, b, c], 0.0046 * max(0.85, k), mats['whisker'], detail_col, bevel_res=2, resolution=8)
    # 脸颊腮红
    for side in (-1, 1):
        bs = ell_surface(head, (0, 0, 0), radii, side * 43, -7)
        patch('blush', bs, rx * 0.17, rz * 0.095, 0.03, mats['blush'], col=detail_col)


def add_head(head, radii, mats, coat, breed, style='open', ear_cols=None, tongue=False, whisker_scale=1.0):
    rx, ry, rz = radii
    k = rx / 0.90
    head.ell('head', mats['main'], (0, 0, 0), radii, col=body_col, segs=48, rings=28)
    # 脸颊绒毛（同色，让脸圆乎乎）
    for side in (-1, 1):
        head.ell('cheek_fluff', mats['main'], (side * rx * 0.80, -ry * 0.14, -rz * 0.22),
                 (rx * 0.28, ry * 0.27, rz * 0.24), col=body_col, rot=(0, 0, side * 0.25), segs=28, rings=16)
    # 耳朵
    if ear_cols is None:
        if breed == 'calico':
            ear_cols = (mats['patchA'], mats['patchB'])
        else:
            ear_cols = (mats['main'], mats['main'])
    add_ear(head, radii, mats, -1, ear_cols[0])
    add_ear(head, radii, mats, 1, ear_cols[1])
    # 花色斑纹 / 条纹
    if breed == 'orange':
        for az in (-17, 0, 17):
            patch('forehead_stripe', ell_surface(head, (0, 0, 0), radii, az, 53), rx * 0.050, rz * 0.155, 0.05, mats['stripe'])
        for side in (-1, 1):
            patch('cheek_stripe1', ell_surface(head, (0, 0, 0), radii, side * 46, 12, spin=side * 0.42), rx * 0.115, rz * 0.035, 0.04, mats['stripe'])
            patch('cheek_stripe2', ell_surface(head, (0, 0, 0), radii, side * 52, -1, spin=side * 0.55), rx * 0.100, rz * 0.032, 0.04, mats['stripe'])
    elif breed == 'tuxedo':
        patch('blaze', ell_surface(head, (0, 0, 0), radii, 0, 38), rx * 0.13, rz * 0.30, 0.055, mats['chest'])
        patch('brow_l', ell_surface(head, (0, 0, 0), radii, -30, 44), rx * 0.10, rz * 0.14, 0.04, mats['main'])
    elif breed == 'calico':
        patch('patch_ear_l', ell_surface(head, (0, 0, 0), radii, -42, 34), rx * 0.33, rz * 0.30, 0.06, mats['patchA'])
        patch('patch_ear_r', ell_surface(head, (0, 0, 0), radii, 44, 36), rx * 0.30, rz * 0.27, 0.06, mats['patchB'])
        patch('patch_top', ell_surface(head, (0, 0, 0), radii, 12, 60), rx * 0.15, rz * 0.12, 0.05, mats['patchA'])
        patch('patch_cheek', ell_surface(head, (0, 0, 0), radii, 34, -26), rx * 0.14, rz * 0.11, 0.045, mats['patchA'])
    # 眼睛
    for side in (-1, 1):
        es = ell_surface(head, (0, 0, 0), radii, side * 21.5, 7.0)
        if style == 'open':
            add_open_eye(es, mats, k)
        elif style == 'happy':
            add_closed_eye(es, mats, k, happy=True)
        else:
            add_closed_eye(es, mats, k, happy=False)
    add_muzzle(head, radii, mats, k, tongue=tongue)
    # 额头小绒毛（两撮）
    for side in (-1, 1):
        head.ell('head_tuft', mats['main'], (side * rx * 0.14, -ry * 0.32, rz * 0.86), (rx * 0.10, ry * 0.10, rz * 0.12),
                 col=body_col, rot=(0, 0, side * 0.4), segs=20, rings=12)


# --------------------------------------------------------------------------
# 腿、尾巴
# --------------------------------------------------------------------------
def add_leg(hip, paw, radius, mats, col_upper=None, col_paw=None, hind=False):
    hip = Vector(hip)
    paw = Vector(paw)
    mid = hip.lerp(paw, 0.56)
    cu = col_upper or mats['main']
    cp = col_paw or mats['paw']
    r_u = radius * (1.12 if hind else 1.0)
    tube_mesh('leg_upper', [hip, hip.lerp(mid, 0.55), mid], r_u, cu, body_col, taper=[1.0, 0.92, 0.82], bevel_res=6)
    tube_mesh('leg_lower', [mid, paw], radius * 0.80, cp, body_col, taper=[0.95, 1.0], bevel_res=6)
    d = (paw - mid).normalized()
    M = (Matrix.Translation(paw + d * radius * 0.35) @ d.to_track_quat('Y', 'Z').to_matrix().to_4x4()
         @ Matrix.Diagonal((radius * 1.22, radius * 1.45, radius * 1.02, 1.0)))
    surf = Space(M)
    surf.ell('paw', cp, (0, 0, 0), (1, 1, 1), col=body_col, segs=28, rings=16)
    # 小脚趾分缝
    for off in (-0.45, 0.45):
        p0 = surf.pt((off * radius * 0.45, radius * 0.95, radius * 0.90))
        p1 = surf.pt((off * radius * 0.50, radius * 1.38, radius * 0.74))
        tube_mesh('toe', [p0, p1], 0.010 * max(0.8, radius / 0.15), mats['mouth'], detail_col, bevel_res=2, resolution=6)


def add_tail(pts, radius, mats, taper, tip_from=0.68, rings_at=None, stripe_mat=None, col=body_col):
    tube_mesh('tail', pts, radius, mats['tail'], col, taper=taper, bevel_res=7, resolution=20)
    n = len(pts)
    cut = max(1, int(round(n * tip_from)))
    tip_pts = pts[cut - 1:]
    tip_t = [taper[i] if taper else 1.0 for i in range(cut - 1, n)]
    # 让尾尖叠在主尾巴外面一点点，颜色干净
    tube_mesh('tail_tip', tip_pts, radius * 0.96, mats['tailTip'], col, taper=tip_t, bevel_res=7, resolution=18)
    if rings_at and stripe_mat:
        for u, tangent in rings_at:
            # 线性插值取尾巴上的位置（够用）
            f = u * (n - 1)
            i0 = int(min(n - 2, math.floor(f)))
            k = f - i0
            pos = Vector(pts[i0]).lerp(Vector(pts[i0 + 1]), k)
            r_here = radius * 0.90
            add_ring(pos, tangent, r_here, 0.024, stripe_mat)


# --------------------------------------------------------------------------
# 坐姿（正面 3/4）
# --------------------------------------------------------------------------
def build_sit(breed, style):
    mats = breed_mats(breed)
    coat = COATS[breed]
    root = ROOT

    body_c = (0, 0.20, 0.70)
    body_r = (0.80, 0.70, 0.82)
    root.ell('body', mats['main'], body_c, body_r, col=body_col, segs=48, rings=30)
    root.ell('rump', mats['main'], (0, 0.30, 0.38), (0.92, 0.78, 0.46), col=body_col, segs=48, rings=26)
    # 身体花色
    if breed == 'orange':
        for side in (-1, 1):
            for az, el, h in ((58, 16, 0.17), (78, 20, 0.21), (100, 14, 0.18)):
                patch('stripe', ell_surface(root, body_c, body_r, side * az, el, spin=side * 0.06), 0.058, h, 0.065, mats['stripe'])
    elif breed == 'calico':
        patch('patch_body_l', ell_surface(root, body_c, body_r, -74, 26, spin=-0.15), 0.34, 0.40, 0.075, mats['patchA'])
        patch('patch_body_r', ell_surface(root, body_c, body_r, 76, 18, spin=0.15), 0.30, 0.36, 0.075, mats['patchB'])
        patch('patch_body_s', ell_surface(root, body_c, body_r, 64, 52), 0.18, 0.16, 0.06, mats['patchA'])
    # 白胸口 / 围兜
    patch('bib', ell_surface(root, body_c, body_r, 0, 4), 0.36, 0.50, 0.11, mats['chest'])
    # 后脚
    for side in (-1, 1):
        root.ell('hind_paw', mats['paw'], (side * 0.52, -0.44, 0.14), (0.22, 0.34, 0.14), col=body_col,
                 rot=(0, 0, side * -0.12), segs=32, rings=18)
    # 前腿与并拢的小爪
    for side in (-1, 1):
        root.ell('front_leg', mats['main'], (side * 0.22, -0.45, 0.46), (0.17, 0.20, 0.38), col=body_col,
                 rot=(-0.12, 0, 0), segs=32, rings=18)
        root.ell('front_paw', mats['paw'], (side * 0.22, -0.66, 0.145), (0.185, 0.27, 0.145), col=body_col,
                 rot=(0.05, 0, side * 0.06), segs=32, rings=18)
        for off in (-0.045, 0.045):
            p0 = root.pt((side * 0.22 + off, -0.88, 0.18))
            p1 = root.pt((side * 0.22 + off * 1.05, -0.80, 0.155))
            tube_mesh('toe', [p0, p1], 0.010, mats['mouth'], detail_col, bevel_res=2, resolution=6)

    # 头
    head = Space(TRS((0, -0.36, 1.58), (0.03, 0, 0)))
    add_head(head, (0.90, 0.78, 0.76), mats, coat, breed, style=style, tongue=(style == 'happy'))

    # 尾巴：从身后绕到右前侧
    tail_pts = [(0.40, 0.62, 0.38), (0.82, 0.58, 0.26), (1.00, 0.16, 0.16), (0.94, -0.32, 0.12), (0.64, -0.58, 0.11), (0.36, -0.62, 0.15)]
    add_tail(tail_pts, 0.135, mats, taper=[0.9, 1.0, 1.0, 0.94, 0.82, 0.60], tip_from=0.80,
             rings_at=[(0.26, (0.35, -0.1, -0.85)), (0.44, (0.05, -0.35, -0.9)), (0.62, (-0.2, -0.3, -0.9))] if breed == 'orange' else None,
             stripe_mat=mats.get('stripe'))


# --------------------------------------------------------------------------
# 睡姿（正面 3/4，团成一小团）
# --------------------------------------------------------------------------
def build_sleep(breed):
    mats = breed_mats(breed)
    coat = COATS[breed]
    root = ROOT

    body_c = (0, 0.06, 0.50)
    body_r = (1.04, 0.82, 0.52)
    root.ell('body', mats['main'], body_c, body_r, col=body_col, segs=48, rings=30)
    root.ell('chest_ball', mats['chest'], (0.24, -0.44, 0.30), (0.42, 0.36, 0.28), col=detail_col, segs=32, rings=18)
    if breed == 'orange':
        for az, el, h in ((-92, 26, 0.22), (-116, 18, 0.23), (-140, 12, 0.20)):
            patch('stripe', ell_surface(root, body_c, body_r, az, el, spin=-0.08), 0.06, h, 0.065, mats['stripe'])
        for az, el, h in ((92, 26, 0.22), (116, 18, 0.23), (140, 12, 0.20)):
            patch('stripe', ell_surface(root, body_c, body_r, az, el, spin=0.08), 0.06, h, 0.065, mats['stripe'])
        patch('stripe_top', ell_surface(root, body_c, body_r, 176, 62), 0.06, 0.20, 0.065, mats['stripe'])
    elif breed == 'calico':
        patch('patch1', ell_surface(root, body_c, body_r, -108, 36), 0.42, 0.40, 0.085, mats['patchA'])
        patch('patch2', ell_surface(root, body_c, body_r, 112, 24), 0.38, 0.36, 0.085, mats['patchB'])
        patch('patch3', ell_surface(root, body_c, body_r, 156, 58), 0.24, 0.24, 0.07, mats['patchA'])

    # 小爪垫在下巴下
    root.ell('paw_a', mats['paw'], (0.32, -0.74, 0.145), (0.21, 0.27, 0.145), col=body_col, rot=(0, 0, -0.08), segs=32, rings=18)
    root.ell('paw_b', mats['paw'], (0.62, -0.70, 0.145), (0.21, 0.27, 0.145), col=body_col, rot=(0, 0, 0.10), segs=32, rings=18)
    for bx, sz in ((0.32, 1), (0.62, -1)):
        for off in (-0.045, 0.045):
            p0 = root.pt((bx + off, -0.96, 0.18))
            p1 = root.pt((bx + off, -0.88, 0.155))
            tube_mesh('toe', [p0, p1], 0.010, mats['mouth'], detail_col, bevel_res=2, resolution=6)

    # 头枕在爪上，稍微歪一点
    head = Space(TRS((0.47, -0.40, 0.70), (0.20, 0.10, 0.16)))
    add_head(head, (0.68, 0.60, 0.58), mats, coat, breed, style='sleep')

    # 尾巴从身后绕到左前
    tail_pts = [(-0.78, 0.44, 0.26), (-1.02, 0.06, 0.17), (-0.88, -0.42, 0.13), (-0.50, -0.68, 0.12), (-0.12, -0.76, 0.15)]
    add_tail(tail_pts, 0.145, mats, taper=[0.92, 1.0, 1.0, 0.9, 0.66], tip_from=0.78,
             rings_at=[(0.28, (0.2, -0.5, -0.7)), (0.46, (0.1, -0.65, -0.6)), (0.62, (0.2, -0.5, -0.65))] if breed == 'orange' else None,
             stripe_mat=mats.get('stripe'))


# --------------------------------------------------------------------------
# 走姿（侧面，4 帧循环）
# --------------------------------------------------------------------------
def build_walk(breed, frame):
    mats = breed_mats(breed)
    coat = COATS[breed]
    root = ROOT
    phase = frame * (TAU / 4.0)
    bob = 0.045 * abs(math.sin(phase)) - 0.015

    body_c = (0, 0.02, 0.98 + bob)
    body_r = (0.48, 0.76, 0.46)
    root.ell('body', mats['main'], body_c, body_r, col=body_col, rot=(-0.03, 0, 0), segs=48, rings=28)
    root.ell('chest', mats['chest'], (0, -0.52, 0.94 + bob), (0.37, 0.26, 0.38), col=detail_col, segs=32, rings=18)
    if breed == 'orange':
        for az, el, h in ((-48, 12, 0.17), (-68, 14, 0.21), (-90, 12, 0.22), (-112, 10, 0.19)):
            patch('stripe', ell_surface(root, body_c, body_r, az, el, spin=0.05), 0.058, h, 0.065, mats['stripe'])
            patch('stripe', ell_surface(root, body_c, body_r, -az, el, spin=-0.05), 0.058, h, 0.065, mats['stripe'])
    elif breed == 'calico':
        patch('patch1', ell_surface(root, body_c, body_r, -86, 24), 0.32, 0.36, 0.085, mats['patchA'])
        patch('patch2', ell_surface(root, body_c, body_r, -100, -22), 0.28, 0.28, 0.085, mats['patchB'])
        patch('patch3', ell_surface(root, body_c, body_r, 84, 30), 0.26, 0.30, 0.08, mats['patchA'])
        patch('patch4', ell_surface(root, body_c, body_r, -44, 62), 0.22, 0.20, 0.07, mats['patchB'])
    elif breed == 'tuxedo':
        patch('belly_side', ell_surface(root, body_c, body_r, -92, -38), 0.30, 0.20, 0.07, mats['chest'])

    # 四条腿：对角步态
    hip_z = 0.86 + bob * 0.35
    L = 0.66
    amp = 0.55
    ang_a = amp * math.sin(phase)
    ang_b = -amp * math.sin(phase)
    legs = [
        (-0.245, -0.46, ang_a, 0.125, False),
        (0.245, -0.46, ang_b, 0.125, False),
        (-0.265, 0.46, ang_b, 0.140, True),
        (0.265, 0.46, ang_a, 0.140, True),
    ]
    for lx, ly, ang, rad, hind in legs:
        hip = (lx, ly, hip_z)
        paw = (lx, ly + math.sin(ang) * L, hip_z - math.cos(ang) * L)
        add_leg(hip, paw, rad, mats, hind=hind)

    # 头
    head = Space(TRS((0, -0.84, 1.36 + bob * 0.7), (0.02 + 0.015 * math.sin(phase * 2), 0, 0)))
    add_head(head, (0.64, 0.62, 0.58), mats, coat, breed, style='open')

    # 尾巴：高高翘起
    sway = math.sin(phase) * 0.05
    tail_pts = [(0, 0.74, 1.02 + bob), (0, 1.12, 1.20 + bob), (0, 1.36 + sway, 1.58 + bob),
                (0, 1.34 + sway, 1.92 + bob), (0, 1.14 + sway, 2.04 + bob)]
    add_tail(tail_pts, 0.125, mats, taper=[0.95, 1.0, 1.0, 0.9, 0.68], tip_from=0.78,
             rings_at=[(0.32, (0, 0.35, 0.55)), (0.52, (0, 0.05, 0.75)), (0.68, (0, -0.1, 0.7))] if breed == 'orange' else None,
             stripe_mat=mats.get('stripe'))


# --------------------------------------------------------------------------
# 跳姿（侧面，3 帧）
# --------------------------------------------------------------------------
def build_jump(breed, frame):
    mats = breed_mats(breed)
    coat = COATS[breed]
    root = ROOT
    if frame == 0:  # 起跳：抬头，前爪前伸，后腿蹬地
        body_c = (0, -0.02, 0.96)
        body_rot = (-0.20, 0, 0)
        head_c = (0, -0.84, 1.38)
        head_rot = (-0.18, 0, 0)
        legs = [(-0.245, -0.42, 1.05, -1.00, 0.84, 0.125, False), (0.245, -0.42, 1.05, -1.00, 0.84, 0.125, False),
                (-0.265, 0.40, 0.86, 0.92, 0.15, 0.140, True), (0.265, 0.40, 0.86, 0.92, 0.15, 0.140, True)]
        tail_pts = [(0, 0.72, 0.93), (0, 1.20, 0.78), (0, 1.56, 0.84)]
        tail_tip = 0.66
        tail_tan = [(0.35, (0, 0.45, -0.2)), (0.55, (0, 0.4, 0.05))]
    elif frame == 1:  # 腾空：身体拉长，前爪前伸、后腿后蹬
        body_c = (0, 0.0, 1.02)
        body_rot = (0.0, 0, 0)
        head_c = (0, -0.84, 1.36)
        head_rot = (0.0, 0, 0)
        legs = [(-0.245, -0.48, 1.02, -1.12, 0.96, 0.125, False), (0.245, -0.48, 1.02, -1.12, 0.96, 0.125, False),
                (-0.265, 0.46, 0.98, 1.14, 0.80, 0.140, True), (0.265, 0.46, 0.98, 1.14, 0.80, 0.140, True)]
        tail_pts = [(0, 0.72, 1.02), (0, 1.22, 1.16), (0, 1.60, 1.06)]
        tail_tip = 0.70
        tail_tan = [(0.35, (0, 0.5, 0.18)), (0.58, (0, 0.4, -0.05))]
    else:  # 下落：身体微俯，前爪探向地面
        body_c = (0, 0.0, 0.94)
        body_rot = (0.16, 0, 0)
        head_c = (0, -0.86, 1.18)
        head_rot = (0.12, 0, 0)
        legs = [(-0.245, -0.42, 0.92, -0.86, 0.15, 0.125, False), (0.245, -0.42, 0.92, -0.86, 0.15, 0.125, False),
                (-0.265, 0.42, 0.86, 0.68, 0.25, 0.140, True), (0.265, 0.42, 0.86, 0.68, 0.25, 0.140, True)]
        tail_pts = [(0, 0.72, 0.98), (0, 1.06, 1.32), (0, 1.02, 1.66)]
        tail_tip = 0.68
        tail_tan = [(0.32, (0, 0.35, 0.4)), (0.55, (0, 0.08, 0.35))]

    body_r = (0.48, 0.80, 0.46)
    root.ell('body', mats['main'], body_c, body_r, col=body_col, rot=body_rot, segs=48, rings=28)
    root.ell('chest', mats['chest'], (0, body_c[1] - 0.54, body_c[2] - 0.02), (0.37, 0.25, 0.38), col=detail_col, rot=body_rot, segs=32, rings=18)
    if breed == 'orange':
        for az, el, h in ((-48, 12, 0.17), (-68, 14, 0.21), (-90, 12, 0.22), (-112, 10, 0.19)):
            patch('stripe', ell_surface(root, body_c, body_r, az, el, spin=0.05), 0.058, h, 0.065, mats['stripe'])
            patch('stripe', ell_surface(root, body_c, body_r, -az, el, spin=-0.05), 0.058, h, 0.065, mats['stripe'])
    elif breed == 'calico':
        patch('patch1', ell_surface(root, body_c, body_r, -86, 24), 0.32, 0.36, 0.085, mats['patchA'])
        patch('patch2', ell_surface(root, body_c, body_r, -100, -22), 0.27, 0.27, 0.085, mats['patchB'])
        patch('patch3', ell_surface(root, body_c, body_r, 84, 30), 0.26, 0.30, 0.08, mats['patchA'])
    elif breed == 'tuxedo':
        patch('belly_side', ell_surface(root, body_c, body_r, -92, -38), 0.30, 0.20, 0.07, mats['chest'])

    for lx, ly, hz, py, pz, rad, hind in legs:
        add_leg((lx, ly, hz), (lx, py, pz), rad, mats, hind=hind)

    head = Space(TRS(head_c, head_rot))
    add_head(head, (0.64, 0.62, 0.58), mats, coat, breed, style='open')

    add_tail(tail_pts, 0.125, mats, taper=[0.95, 1.0, 0.86], tip_from=tail_tip,
             rings_at=[(u, t) for u, t in tail_tan] if breed == 'orange' else None,
             stripe_mat=mats.get('stripe'))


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

t0 = time.time()
lights = LIGHT_RIG
for _, _, view, _ in RENDER_JOBS:
    set_cam_view('front')
    break

for idx, (breed, key, view, builder) in enumerate(RENDER_JOBS):
    clear_frame()
    set_cam_view(view)
    builder()
    scene.render.filepath = os.path.join(FRAMES_DIR, f'{breed}_{key}.png')
    bpy.ops.render.render(write_still=True)
    print(f'[cats] {idx + 1}/{len(RENDER_JOBS)} {breed}_{key}  ({time.time() - t0:.1f}s)', flush=True)

# 记录锚点（世界原点投影到归一化画面坐标）供检查
from bpy_extras.object_utils import world_to_camera_view
ndc = world_to_camera_view(scene, cam, Vector((0, 0, 0)))
print(f'[cats] anchor_ndc = ({ndc.x:.4f}, {ndc.y:.4f})  engine={ENGINE}  frames={len(RENDER_JOBS)}')
print('[cats] done')
