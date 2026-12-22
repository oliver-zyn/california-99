"""Gera tudo: os quatro personagens e as animações, em public/modelos/personagens/.

    blender --background --factory-startup --python blender/personagens/gerar.py [-- ray dutch milo buck animacoes]
"""
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix

AQUI = Path(__file__).parent
sys.path.insert(0, str(AQUI))
import corpo  # noqa: E402
from esqueleto import INDICE, NOMES, PAI  # noqa: E402
from malha import normais  # noqa: E402

SAIDA = AQUI.parents[1] / "public" / "modelos" / "personagens"
# glTF (x, y, z) para o Blender (x, -z, y)
PARA_BLENDER = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)


def limpar():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def armadura():
    pos = corpo.esqueleto()
    dados = bpy.data.armatures.new("esqueleto")
    ob = bpy.data.objects.new("esqueleto", dados)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    for n in NOMES:
        b = dados.edit_bones.new(n)
        # Osso apontando para cima e sem giro vira rotação identidade no glTF.
        eixos = pos.get("_eixos_" + n[8:], np.eye(3)) if n.startswith("encaixe_mao") else np.eye(3)
        r = PARA_BLENDER @ eixos @ PARA_BLENDER.T
        b.head, b.tail = (0, 0, 0), (0, 0.06, 0)
        m = Matrix(r @ PARA_BLENDER).to_4x4()
        m.translation = PARA_BLENDER @ pos[n]
        b.matrix = m
        if PAI[n]:
            b.parent = dados.edit_bones[PAI[n]]
        b.use_deform = not n.startswith("encaixe")
    bpy.ops.object.mode_set(mode="OBJECT")
    return ob


def objeto(peca, nome, arm):
    if peca.n is None:
        peca.n = normais(peca.v, peca.faces)
    me = bpy.data.meshes.new(peca.nome)
    me.from_pydata((peca.v @ PARA_BLENDER.T).tolist(), [], [list(map(int, f)) for f in peca.faces])
    me.uv_layers.new(name="uv").uv.foreach_set("vector", np.asarray(peca.uv, "f4").ravel())
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.normals_split_custom_set_from_vertices((peca.n @ PARA_BLENDER.T).tolist())
    alt, larg = peca.imagem.shape[:2]
    img = bpy.data.images.new(f"{nome}_{peca.nome}", larg, alt)
    px = np.ones((alt, larg, 4), "f4")
    px[..., :3] = np.clip(peca.imagem, 0, 1)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    mat = bpy.data.materials.new(peca.nome)
    mat.use_nodes = True
    mat.use_backface_culling = not peca.dupla
    nos = mat.node_tree.nodes
    bsdf = next(n for n in nos if n.type == "BSDF_PRINCIPLED")
    tex = nos.new("ShaderNodeTexImage")
    tex.image = img
    mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = peca.aspereza
    bsdf.inputs["Metallic"].default_value = peca.metal
    me.materials.append(mat)
    ob = bpy.data.objects.new(peca.nome, me)
    bpy.context.scene.collection.objects.link(ob)
    for n in NOMES[:peca.w.shape[1]]:
        g = ob.vertex_groups.new(name=n)
        for i in np.nonzero(peca.w[:, INDICE[n]] > 0)[0]:
            g.add([int(i)], float(peca.w[i, INDICE[n]]), "REPLACE")
    ob.parent = arm
    ob.modifiers.new("esqueleto", "ARMATURE").object = arm
    return ob


def personagem(nome):
    from elenco import ELENCO
    limpar()
    pecas = ELENCO[nome]()
    arm = armadura()
    for p in pecas:
        objeto(p, nome, arm)
    print(nome, {p.nome: p.triangulos for p in pecas}, "total", sum(p.triangulos for p in pecas))
    SAIDA.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(SAIDA / f"{nome}.glb"), export_format="GLB", export_animations=False, export_yup=True,
        export_image_format="JPEG", export_jpeg_quality=88, export_def_bones=False, export_rest_position_armature=True,
        export_skins=True, export_morph=False, export_apply=False, export_tangents=False)


if __name__ == "__main__":
    pedidos = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for x in pedidos or ["ray", "dutch", "milo", "buck", "animacoes"]:
        t = time.time()
        if x == "animacoes":
            import animacoes
            animacoes.gravar(SAIDA / "animacoes.glb")
        else:
            personagem(x)
        print(f"{x}: {time.time() - t:.1f}s")
