"""Peças que os três modelos do mar usam: esqueleto, objeto com textura pintada e gravação do GLB.

Eixos do glTF em todo o código: metros, Y para cima, frente em +Z, esquerda em +X. As contas de malha
e pintura são as mesmas dos personagens.
"""
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix

AQUI = Path(__file__).parent
sys.path.insert(0, str(AQUI.parent / "personagens"))
from malha import normais  # noqa: E402

SAIDA = AQUI.parents[1] / "public" / "modelos" / "mar"
PARA_BLENDER = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)


def limpar():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def armadura(ossos):
    """`ossos`: lista de (nome, pai, posição). Todos repousam com rotação zero."""
    dados = bpy.data.armatures.new("esqueleto")
    ob = bpy.data.objects.new("esqueleto", dados)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    for nome, pai, pos in ossos:
        b = dados.edit_bones.new(nome)
        b.head, b.tail = (0, 0, 0), (0, 0.06, 0)
        m = Matrix(PARA_BLENDER).to_4x4()
        m.translation = PARA_BLENDER @ np.asarray(pos, float)
        b.matrix = m
        if pai:
            b.parent = dados.edit_bones[pai]
    bpy.ops.object.mode_set(mode="OBJECT")
    return ob


def objeto(peca, nome, arm, ossos):
    """`peca.w` tem uma coluna por osso, na ordem de `ossos` (nomes)."""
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
    for k, osso in enumerate(ossos):
        if k >= peca.w.shape[1] or not (peca.w[:, k] > 0).any():
            continue
        g = ob.vertex_groups.new(name=osso)
        for i in np.nonzero(peca.w[:, k] > 0)[0]:
            g.add([int(i)], float(peca.w[i, k]), "REPLACE")
    ob.parent = arm
    ob.modifiers.new("esqueleto", "ARMATURE").object = arm
    return ob


def gravar(nome, ossos, pecas):
    limpar()
    arm = armadura(ossos)
    nomes = [o[0] for o in ossos]
    for p in pecas:
        objeto(p, nome, arm, nomes)
    print(nome, {p.nome: p.triangulos for p in pecas}, "total", sum(p.triangulos for p in pecas))
    SAIDA.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(SAIDA / f"{nome}.glb"), export_format="GLB", export_animations=False, export_yup=True,
        export_image_format="JPEG", export_jpeg_quality=88, export_def_bones=False, export_rest_position_armature=True,
        export_skins=True, export_morph=False, export_apply=False, export_tangents=False)


def juntar(nome, pecas, imagem, **opcoes):
    """Une peças que dividem a mesma textura."""
    from malha import Peca
    v, faces, uv, w, n, k = [], [], [], [], [], 0
    for p in pecas:
        v.append(p.v)
        faces += [[int(i) + k for i in f] for f in p.faces]
        uv.append(np.asarray(p.uv, float).reshape(-1, 2))
        w.append(p.w)
        n.append(p.n if p.n is not None else normais(p.v, p.faces))
        k += len(p.v)
    r = Peca(nome, np.concatenate(v), faces, np.concatenate(uv), np.concatenate(w), n=np.concatenate(n), **opcoes)
    r.imagem = imagem
    return r


def coordenadas(larg, alt):
    """U e V do centro de cada ponto da textura, com V para cima."""
    return np.meshgrid((np.arange(larg) + .5) / larg, (np.arange(alt) + .5) / alt)
