#!/usr/bin/env python3
"""MakeHuman cilt dokularını (CC0) uygulama için JPEG'e çevirir.

Kullanım:
  python3 tools/convert_skins.py <skins_klasoru> app/src/main/assets/www/skins

Her alt klasörün diffuse PNG'si en çok 1024 px olacak şekilde küçültülüp <klasör_adı>.jpg olarak yazılır.
"""
import sys, os, glob
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
for d in sorted(glob.glob(os.path.join(src, '*'))):
    if not os.path.isdir(d): continue
    key = os.path.basename(d)
    png = sorted(glob.glob(os.path.join(d, '*diffuse*.png')))[0]
    im = Image.open(png).convert('RGB')
    im.thumbnail((1024, 1024), Image.LANCZOS)
    im.save(os.path.join(out, key + '.jpg'), quality=85, optimize=True)
    print(key, im.size)
