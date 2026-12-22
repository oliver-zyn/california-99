"""Prévias a partir dos GLB prontos, para conferir no olho. Nada disto vai para o repositório.

    blender --background --factory-startup --python blender/personagens/ver.py -- <pasta de saída> elenco
    blender --background --factory-startup --python blender/personagens/ver.py -- <pasta de saída> rostos
    blender --background --factory-startup --python blender/personagens/ver.py -- <pasta de saída> tiras <personagem> [animação ...]
"""
import json
import math
import struct
import sys
from pathlib import Path

import bpy
import numpy as np

AQUI = Path(__file__).parent
sys.path.insert(0, str(AQUI))
from esqueleto import matriz, slerp  # noqa: E402

MODELOS = AQUI.parents[1] / "public" / "modelos" / "personagens"
TIPOS = {5122: "<i2", 5121: "<u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
TAM = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


class Glb:
    def __init__(self, caminho):
        b = open(caminho, "rb").read()
        n = struct.unpack("<I", b[12:16])[0]
        self.j, self.bin = json.loads(b[20:20 + n]), b[28 + n:]
        self.nos = self.j["nodes"]
        self.pai = {f: i for i, x in enumerate(self.nos) for f in x.get("children", [])}
        self.nome = {x["name"]: i for i, x in enumerate(self.nos)}

    def ler(self, i):
        a = self.j["accessors"][i]
        bv = self.j["bufferViews"][a["bufferView"]]
        t, k = np.dtype(TIPOS[a["componentType"]]), TAM[a["type"]]
        x = np.frombuffer(self.bin, t, a["count"] * k, bv.get("byteOffset", 0) + a.get("byteOffset", 0))
        x = x.reshape(a["count"], k)
        return x / np.iinfo(t).max if a.get("normalized") else x

    def animacao(self, nome):
        a = next(x for x in self.j["animations"] if x["name"] == nome)
        c = {}
        for ch in a["channels"]:
            s = a["samplers"][ch["sampler"]]
            c[self.nos[ch["target"]["node"]]["name"], ch["target"]["path"]] = (
                self.ler(s["input"])[:, 0], self.ler(s["output"]).astype(float))
        return c, max(t[-1] for t, _ in c.values()), a.get("extras", {})


def amostra(canal, t):
    tt, x = canal
    i = int(np.clip(np.searchsorted(tt, t, "right") - 1, 0, max(len(tt) - 2, 0)))
    if len(tt) == 1:
        return x[0]
    k = float(np.clip((t - tt[i]) / (tt[i + 1] - tt[i]), 0, 1))
    return slerp(x[i], x[i + 1], k) if x.shape[1] == 4 else x[i] * (1 - k) + x[i + 1] * k


def mundos(g, canais=None, t=0.0):
    cache = {}

    def no(i):
        if i not in cache:
            n = g.nos[i]
            q, p = n.get("rotation", [0, 0, 0, 1]), n.get("translation", [0, 0, 0])
            if canais:
                q = amostra(canais[n["name"], "rotation"], t) if (n["name"], "rotation") in canais else q
                p = amostra(canais[n["name"], "translation"], t) if (n["name"], "translation") in canais else p
            m = np.eye(4)
            m[:3, :3], m[:3, 3] = matriz(q), p
            cache[i] = no(g.pai[i]) @ m if i in g.pai else m
        return cache[i]
    return no


class Boneco:
    """Malhas de um personagem, com a pele calculada aqui para poder repetir o corpo em várias poses."""

    def __init__(self, nome):
        self.g = g = Glb(MODELOS / f"{nome}.glb")
        self.partes = []
        for no in g.nos:
            if "mesh" not in no:
                continue
            for pr in g.j["meshes"][no["mesh"]]["primitives"]:
                a = pr["attributes"]
                pele = g.j["skins"][no["skin"]]
                mat = g.j["materials"][pr["material"]]
                pbr = mat["pbrMetallicRoughness"]
                fonte = g.j["images"][g.j["textures"][pbr["baseColorTexture"]["index"]]["source"]]
                bv = g.j["bufferViews"][fonte["bufferView"]]
                arq = Path(bpy.app.tempdir) / f"{nome}_{mat['name']}.jpg"
                arq.write_bytes(g.bin[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]])
                m = bpy.data.materials.new(f"{nome}_{mat['name']}")
                m.use_nodes = True
                b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
                tex = m.node_tree.nodes.new("ShaderNodeTexImage")
                tex.image = bpy.data.images.load(str(arq))
                m.node_tree.links.new(tex.outputs["Color"], b.inputs["Base Color"])
                b.inputs["Roughness"].default_value = pbr.get("roughnessFactor", 1)
                m.use_backface_culling = not mat.get("doubleSided", False)
                ibm = g.ler(pele["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
                self.partes.append(dict(
                    v=g.ler(a["POSITION"]).astype(float), n=g.ler(a["NORMAL"]).astype(float),
                    uv=g.ler(a["TEXCOORD_0"]), j=g.ler(a["JOINTS_0"]).astype(int), w=g.ler(a["WEIGHTS_0"]).astype(float),
                    f=g.ler(pr["indices"]).reshape(-1, 3).astype(int), mat=m, ibm=ibm, ossos=pele["joints"]))

    def posar(self, onde, giro=0.0, canais=None, t=0.0, escala=1.0):
        no = mundos(self.g, canais, t)
        c, s = math.cos(giro), math.sin(giro)
        r = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]) * escala
        for p in self.partes:
            mm = np.array([no(i) for i in p["ossos"]]) @ p["ibm"]
            mv = np.einsum("nk,nkij->nij", p["w"], mm[p["j"]])
            v = np.einsum("nij,nj->ni", mv[:, :3, :3], p["v"]) + mv[:, :3, 3]
            n = np.einsum("nij,nj->ni", mv[:, :3, :3], p["n"])
            v, n = v @ r.T + onde, n @ r.T
            n /= np.linalg.norm(n, axis=1, keepdims=True)
            me = bpy.data.meshes.new("m")
            me.vertices.add(len(v))
            me.vertices.foreach_set("co", np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).ravel())
            me.loops.add(p["f"].size)
            me.loops.foreach_set("vertex_index", p["f"].ravel())
            me.polygons.add(len(p["f"]))
            me.polygons.foreach_set("loop_start", np.arange(0, p["f"].size, 3))
            uv = p["uv"][p["f"].ravel()]
            me.update(calc_edges=True)
            me.uv_layers.new(name="uv").uv.foreach_set("vector", np.stack([uv[:, 0], 1 - uv[:, 1]], 1).astype("f4").ravel())
            me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
            me.normals_split_custom_set_from_vertices(np.stack([n[:, 0], -n[:, 2], n[:, 1]], 1).tolist())
            me.materials.append(p["mat"])
            bpy.context.scene.collection.objects.link(bpy.data.objects.new("m", me))
        return no


def material(nome, cor):
    m = bpy.data.materials.new(nome)
    m.use_nodes = True
    next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (*cor, 1)
    return m


def caixa(centro, tam, mat):
    """Caixa alinhada aos eixos, em coordenadas do glTF."""
    c, t = np.array(centro), np.array(tam) / 2
    v = [c + t * [x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me = bpy.data.meshes.new("c")
    me.from_pydata([(p[0], -p[2], p[1]) for p in v], [], f)
    me.materials.append(mat)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new("c", me))


def cena(centro, largura, res, fundo=(0.10, 0.12, 0.30), sol=(52, -38), cima=0.0):
    sc = bpy.context.scene
    w = sc.world or bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    next(n for n in w.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (*fundo, 1)
    luz = bpy.data.lights.new("sol", "SUN")
    luz.energy, luz.angle = 4.2, 0.02
    o = bpy.data.objects.new("sol", luz)
    o.rotation_euler = (math.radians(sol[0]), 0, math.radians(sol[1]))
    sc.collection.objects.link(o)
    cam = bpy.data.cameras.new("cam")
    cam.type, cam.ortho_scale = "ORTHO", largura
    o = bpy.data.objects.new("cam", cam)
    a = math.radians(cima)
    o.location = (centro[0], -centro[2] - 20 * math.cos(a), centro[1] + 20 * math.sin(a))
    o.rotation_euler = (math.pi / 2 - a, 0, 0)
    sc.collection.objects.link(o)
    sc.camera = o
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.view_settings.view_transform = "Standard"
    sc.eevee.taa_render_samples = 16


def salvar(arq):
    bpy.context.scene.render.filepath = str(arq)
    bpy.ops.render.render(write_still=True)


def elenco(saida):
    for i, n in enumerate(("ray", "dutch", "milo", "buck")):
        b = Boneco(n)
        for k, g in enumerate((180, 0, 90)):
            b.posar([i * 1.25 + (0 if k < 2 else 0), -k * 2.0, 0], math.radians(g))
    cena((1.875, -1.08, 0), 6.15, (1640, 1960))
    salvar(saida / "elenco.png")


def rostos(saida):
    for i, n in enumerate(("ray", "dutch", "milo", "buck")):
        b = Boneco(n)
        for k, g in enumerate((0, 35, 180, 90)):
            b.posar([i * 1.6, -k * 3, 0], math.radians(g))
    imgs = []
    cena((0, 0, 0), 0.42, (420, 400))
    cam = bpy.context.scene.camera
    for k in range(4):
        for i in range(4):
            cam.location = (i * 1.6, -20, 1.675 - k * 3)
            salvar(saida / f"_r{k}{i}.png")
            imgs.append(saida / f"_r{k}{i}.png")
    juntar(imgs, 4, saida / "rostos.png")


def juntar(arqs, colunas, destino):
    pxs = []
    for a in arqs:
        im = bpy.data.images.load(str(a))
        x = np.zeros(len(im.pixels), "f4")
        im.pixels.foreach_get(x)
        pxs.append(x.reshape(im.size[1], im.size[0], 4)[::-1])
        a.unlink()
    linhas = [np.concatenate(pxs[i:i + colunas], 1) for i in range(0, len(pxs), colunas)]
    x = np.concatenate(linhas, 0)[::-1]
    im = bpy.data.images.new("j", x.shape[1], x.shape[0])
    im.pixels.foreach_set(x.ravel())
    im.filepath_raw, im.file_format = str(destino), "PNG"
    im.save()


def tiras(saida, quem, nomes, arquivo=None, quadros=8):
    """Uma folha por animação: oito momentos, de frente, de lado e de costas, com o chão marcado."""
    g = Glb(arquivo or MODELOS / "animacoes.glb")
    todas = [a["name"] for a in g.j["animations"]]
    for nome in nomes or todas:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        b = Boneco(quem)
        canais, fim, extras = g.animacao(nome)
        passo, alt = 1.55, 2.45
        cinza, risco = material("chao", (0.10, 0.11, 0.16)), material("prancha", (0.75, 0.62, 0.03))
        for lin, giro in enumerate((0, 90, 180)):
            y = -lin * alt
            for k in range(quadros):
                t = fim * k / (quadros if extras.get("repete") else quadros - 1)
                no = b.posar([k * passo, y, 0], math.radians(giro), canais, t)
                if nome.startswith("prancha") or nome == "surfar":
                    m = no(b.g.nome["encaixe_pes"])
                    c, s_ = math.cos(math.radians(giro)), math.sin(math.radians(giro))
                    r = np.array([[c, 0, s_], [0, 1, 0], [-s_, 0, c]])
                    cantos = np.array([[x, h, z] for x in (-.14, .14) for h in (-.03, 0) for z in (-.78, .78)])
                    v = (cantos @ m[:3, :3].T + m[:3, 3]) @ r.T + [k * passo, y, 0]
                    me = bpy.data.meshes.new("p")
                    me.from_pydata([(q[0], -q[2], q[1]) for q in v], [],
                                   [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
                    me.materials.append(risco)
                    bpy.context.scene.collection.objects.link(bpy.data.objects.new("p", me))
            caixa((passo * (quadros - 1) / 2, y - 0.01, 0), (passo * quadros, 0.02, 0.9), cinza)
        larg = passo * quadros
        cena((passo * (quadros - 1) / 2, -alt + 0.98, 0), larg, (1640, int(1640 * alt * 3 / larg)), cima=6)
        salvar(saida / f"{nome}.png")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]
    pasta = Path(args[0])
    pasta.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if args[1] == "elenco":
        elenco(pasta)
    elif args[1] == "rostos":
        rostos(pasta)
    elif args[1] == "tiras":
        tiras(pasta, args[2], args[3:])
