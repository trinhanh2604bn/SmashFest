"""Copy the original Smash Fest assets this project uses out of the APK ingredients ZIP.

Usage (from xuong-asset): python scripts/extract-original.py ../../smash-fest-547-apkpure-9774a5_Ingredients.zip

Meshes and textures go to scripts/original/ for create-original.mjs. The backdrop sprites are
written as WebP straight into lo-gom/src/backdrop/ (needs ffmpeg on PATH).
"""
import pathlib, subprocess, sys, zipfile

root = pathlib.Path(__file__).resolve().parent
archive = zipfile.ZipFile(sys.argv[1] if len(sys.argv) > 1 else root / '../../../smash-fest-547-apkpure-9774a5_Ingredients.zip')
unity = 'Ingredients/output/unity/'
meshes = [
    'CannonBody', 'CannonBottom',
    'TableTop', 'TableFront', 'TableBack', 'TableLeft', 'TableRight',
    'TableCornerLeftFront', 'TableCornerRightFront', 'TableCornerLeftBack', 'TableCornerRightBack',
    'TablePole', 'TableBottom',
    # Life ring, star plaque, shell plaque and the sand mound under the pedestal.
    'polySurface3', 'polySurface5', 'polySurface4', 'polySurface2_0',
]
textures = ['Cannon.png', 'Table.png', 'TableBottomTexture.png', 'table_matcap.png', 'Table_mask.png']
# Sprites used by the gameplay scene: backdrop, sky, the sand ring under the cannon, and clouds.
sprites = {
    'sprites/AllBackground.png': 'all-background.webp',
    'sprites/Sky.png': 'sky.webp',
    'sprites/CannonPlatformSand.png': 'cannon-platform-sand.webp',
}
# Cloud1..Cloud5 prefabs (spawned by CloudsController) draw the sprites 01, 03, 12, 17 and 10.
clouds = {f'{unity}sprites/{name}.png': f'cloud-{i}.webp' for i, name in enumerate(['01', '03', '12', '17', '10'], 1)}

out = root / 'original'
out.mkdir(exist_ok=True)
for name in meshes:
    (out / f'{name}.obj').write_bytes(archive.read(unity + f'meshes/{name}.obj'))
for name in textures:
    (out / name).write_bytes(archive.read(unity + f'textures/{name}'))

backdrop = root / '../../lo-gom/src/backdrop'
backdrop.mkdir(exist_ok=True)
for source, target in [*((unity + k, v) for k, v in sprites.items()), *clouds.items()]:
    temp = out / pathlib.Path(source).name
    temp.write_bytes(archive.read(source))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(temp), '-c:v', 'libwebp', '-quality', '88',
                    '-pix_fmt', 'yuva420p', str(backdrop / target)], check=True)
    temp.unlink()
print('meshes', len(meshes), 'textures', len(textures), 'sprites', len(sprites) + len(clouds))
