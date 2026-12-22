"""Prévias para olhar, fora do repositório.

    blender --background --factory-startup --python blender/carro/ver.py -- <pasta> conversivel|transito
"""
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
import gerar  # noqa: E402
import malha as m  # noqa: E402

pasta, nome, *vistas = sys.argv[sys.argv.index("--") + 1:]
obs = gerar.gerar(nome)
cena = bpy.context.scene


def copia(ob, x, y, z, giro=0.0, nome=None):
    c = ob.copy()
    cena.collection.objects.link(c)
    c.location = m.para_blender([[x, y, z]])[0]
    c.rotation_euler[2] = giro
    return c


if nome == "conversivel":
    import conversivel as cv
    corpo, roda, volante = obs
    for z, bitola in zip((cv.EIXO, -cv.EIXO), cv.BITOLA):
        copia(roda, bitola / 2, cv.RAIO, z)
        copia(roda, -bitola / 2, cv.RAIO, z, 3.14159265)
    roda.hide_render = True
    volante.location = m.para_blender([[.38, .912, .09]])[0]
    volante.rotation_euler[0] = .49
    alvo, longe = (0, .6, 0), 1.0
    VISTAS = {
        "tras": ((-1.0, 2.1, -5.6), (0, .75, 0)), "frente": ((-1.6, 1.5, 5.4), (0, .6, .3)), "lado": ((6.4, 1.0, 0), (0, .6, 0)),
        "alto": ((0.3, 5.6, 3.6), (0, .5, 0)), "dentro": ((-.9, 1.9, -1.9), (.15, .7, .2)), "rosto": ((.1, 1.35, 2.4), (.3, 1.05, -.3)),
        "baixo": ((1.8, -1.5, -4.2), (0, .4, 0)), "perto": ((-1.1, 1.0, -3.6), (-.3, .6, -2.0)),
    }
else:
    passo = 3.0
    grupos = {}
    for o in obs:
        grupos.setdefault(o.name.rsplit("_", 1)[0], []).append(o)
    for i, g in enumerate(grupos.values()):
        for o in g:
            o.location.x += (i - (len(grupos) - 1) / 2) * -passo
    meio = len(grupos) * passo / 2
    VISTAS = {"tras": ((0, 9, -meio * 1.5), (0, .4, 0)), "frente": ((0, 7, meio * 1.5), (0, .4, 0)), "lado": ((meio * 1.5, 5, 6), (0, .6, 0)), "perto": ((meio * .5, 3, -8), (0, .6, 0))}

chao = bpy.data.meshes.new("chao")
chao.from_pydata([(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [], [(0, 1, 2, 3)])
chao.materials.append(m.material("asfalto", (.36, .36, .38), .9))
piso = bpy.data.objects.new("chao", chao)
cena.collection.objects.link(piso)
sol = bpy.data.objects.new("sol", bpy.data.lights.new("sol", "SUN"))
sol.data.energy, sol.data.angle = 3.4, .01
sol.rotation_euler = (.75, .25, .6)
cena.collection.objects.link(sol)
mundo = bpy.data.worlds.new("mundo")
fundo = next(n for n in mundo.node_tree.nodes if n.type == "BACKGROUND")
fundo.inputs[0].default_value, fundo.inputs[1].default_value = (.30, .36, .85, 1), .7
cena.world = mundo
camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
camera.data.lens, camera.data.clip_start = 40, .05
cena.collection.objects.link(camera)
cena.camera = camera
cena.render.engine = "BLENDER_EEVEE"
cena.eevee.taa_render_samples = 16
cena.render.resolution_x, cena.render.resolution_y = 960, 600
cena.view_settings.view_transform = "Standard"
for v in vistas or VISTAS:
    de, para = (Vector(m.para_blender([p])[0]) for p in VISTAS[v])
    camera.location = de
    camera.rotation_euler = (para - de).to_track_quat("-Z", "Y").to_euler()
    piso.hide_render = v == "baixo"
    cena.render.filepath = str(Path(pasta) / f"{nome}_{v}.png")
    bpy.ops.render.render(write_still=True)
