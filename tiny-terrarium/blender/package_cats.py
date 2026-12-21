import os, sys, json, base64, io
from PIL import Image

src = sys.argv[1]            # frames dir (512)
out_dir = sys.argv[2]        # package dir
os.makedirs(out_dir, exist_ok=True)
out256 = os.path.join(out_dir, '256')
os.makedirs(out256, exist_ok=True)

ORDER = ['sit_open', 'sit_blink', 'sit_happy', 'sleep', 'walk0', 'walk1', 'walk2', 'walk3', 'jump0', 'jump1', 'jump2']
BREEDS = ['orange', 'tuxedo', 'calico']
SIZE = 256

breeds = {}
report = []
for b in BREEDS:
    breeds[b] = {'sit': {}, 'sleep': None, 'walk': [], 'jump': []}
    for key in ORDER:
        im = Image.open(os.path.join(src, f'{b}_{key}.png')).convert('RGBA')
        assert im.size == (512, 512), (key, im.size)
        im256 = im.resize((SIZE, SIZE), Image.LANCZOS)
        # 保证边缘完全透明（抗锯齿溢出清理）
        px = im256.load()
        for x in range(SIZE):
            px[x, 0] = (0, 0, 0, 0); px[x, SIZE - 1] = (0, 0, 0, 0)
        for y in range(SIZE):
            px[0, y] = (0, 0, 0, 0); px[SIZE - 1, y] = (0, 0, 0, 0)
        bbox = im256.getbbox()
        corners = [im256.getpixel((0, 0))[3], im256.getpixel((SIZE - 1, 0))[3], im256.getpixel((0, SIZE - 1))[3], im256.getpixel((SIZE - 1, SIZE - 1))[3]]
        if bbox is None:
            raise RuntimeError('empty frame ' + b + key)
        if bbox[0] <= 0 or bbox[1] <= 0 or bbox[2] >= SIZE or bbox[3] >= SIZE:
            print('WARN clipped?', b, key, bbox)
        buf = io.BytesIO()
        im256.save(buf, format='PNG', optimize=True)
        raw = buf.getvalue()
        im256.save(os.path.join(out256, f'{b}_{key}.png'), optimize=True)
        url = 'data:image/png;base64,' + base64.b64encode(raw).decode('ascii')
        if key == 'sit_open': breeds[b]['sit']['open'] = url
        elif key == 'sit_blink': breeds[b]['sit']['blink'] = url
        elif key == 'sit_happy': breeds[b]['sit']['happy'] = url
        elif key == 'sleep': breeds[b]['sleep'] = url
        elif key.startswith('walk'): breeds[b]['walk'].append(url)
        elif key.startswith('jump'): breeds[b]['jump'].append(url)
        report.append((b, key, len(raw), bbox))

data = {'version': 1, 'size': SIZE, 'anchor': [0.5, 0.9], 'engine': 'Blender 4.5 LTS / EEVEE + Freestyle', 'breeds': breeds}
js = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
with open(os.path.join(out_dir, 'cat_sprites.json'), 'w', encoding='utf-8') as f:
    f.write(js)
print('frames:', len(report), 'json bytes:', len(js.encode('utf-8')))
for b, key, sz, bbox in report:
    print(f'  {b:7s} {key:9s} {sz:6d}  bbox={bbox}')
print('total png bytes:', sum(r[2] for r in report))
