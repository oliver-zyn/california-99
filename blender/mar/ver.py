"""Prévia de um modelo pronto, de vários lados. Nada disto vai para o repositório.

    blender --background --factory-startup --python blender/mar/ver.py -- <saída.png> <modelo> [osso=graus,graus,graus ...]
"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Vector

args = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(Path(__file__).parents[2] / "public" / "modelos" / "mar" / f"{args[1]}.glb"))
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
for a in args[2:]:
    osso, graus = a.split("=")
    x, y, z = (math.radians(float(g)) for g in graus.split(","))
    b = arm.pose.bones[osso]
    b.rotation_mode = "QUATERNION"
    # Os ossos repousam alinhados ao mundo do glTF: o giro vale nos eixos dele.
    b.rotation_quaternion = Euler((x, y, z)).to_quaternion()
bpy.context.view_layer.update()
malhas = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm]
dg = bpy.context.evaluated_depsgraph_get()
pts = [o.matrix_world @ v.co for o in malhas for v in o.evaluated_get(dg).to_mesh().vertices]
centro = sum(pts, Vector()) / len(pts)
menor = Vector([min(p[i] for p in pts) for i in range(3)])
maior = Vector([max(p[i] for p in pts) for i in range(3)])
centro, raio = (menor + maior) / 2, (maior - menor).length / 2

sc = bpy.context.scene
sc.world = bpy.data.worlds.new("w")
next(n for n in sc.world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (.12, .20, .38, 1)
luz = bpy.data.lights.new("sol", "SUN")
luz.energy = 4
o = bpy.data.objects.new("sol", luz)
o.rotation_euler = (math.radians(40), 0, math.radians(-30))
sc.collection.objects.link(o)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.lens = 60
sc.collection.objects.link(cam)
sc.camera = cam
sc.render.resolution_x, sc.render.resolution_y = 640, 480
sc.view_settings.view_transform = "Standard"
sc.eevee.taa_render_samples = 12
saida = Path(args[0])
partes = []
# azimute (0 é de frente), elevação, distância em raios, altura do alvo
for k, (az, el, d, sobe) in enumerate([(0, -4, 3.6, 0), (35, 8, 3.6, 0), (90, 0, 3.6, 0), (180, 15, 3.6, 0), (25, -14, 1.75, .45), (60, 10, 1.75, .45)]):
    a, e = math.radians(az), math.radians(el)
    alvo = centro.copy()
    if sobe:
        alvo = Vector((0, menor.y * .62, centro.z)) if maior.z - menor.z < maior.y - menor.y else Vector((0, centro.y, menor.z + (maior.z - menor.z) * .84))
    d *= raio
    cam.location = alvo + Vector((math.sin(a) * math.cos(e) * d, -math.cos(a) * math.cos(e) * d, math.sin(e) * d))
    cam.rotation_euler = (alvo - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = str(saida.with_name(f"{saida.stem}_{k}.png"))
    bpy.ops.render.render(write_still=True)
