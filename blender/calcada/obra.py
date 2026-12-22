"""Construção de cenário: caixas, tubos e placas com textura, cor por vértice e sombra nos cantos.

Tudo em metros e nos eixos do jogo: +Y para cima, +Z para a frente. Cada `Obra` vira um nó do GLB, com uma malha por
material; o jogo repete, tinge e junta essas malhas.
"""
import json
import struct
import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).parents[1] / "personagens"))
from malha import cor, misturar, rampa, ruido  # noqa: E402

PARA_BLENDER = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)
CARTAZES = {}  # nome -> (u0, v0, u1, v1), preenchido por cartazes.py


def giro(x=0, y=0, z=0):
    """Matriz de giro em graus, na ordem X, Y, Z."""
    a, b, c = np.radians([x, y, z])
    rx = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    ry = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
    rz = np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]])
    return rz @ ry @ rx


def tinta(c):
    return cor(c) if isinstance(c, str) else np.asarray(c, float)


def cruz(a, b):
    """Produto vetorial de dois vetores; o do numpy é lento para um de cada vez."""
    return np.array([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]])


class Obra:
    def __init__(self, nome, chao=True):
        self.nome, self.chao, self.faces = nome, chao, []
        self.desvio, self.eixo = np.zeros(3), np.eye(3)

    def em(self, x=0, y=0, z=0, vira=0):
        """Muda a origem e o giro (graus, em Y) do que vem depois."""
        self.desvio, self.eixo = np.array([x, y, z], float), giro(y=vira)
        return self

    def face(self, pts, c, mat="liso", uv=None, escala=1.0, normais=None):
        pts = np.asarray(pts, float) @ self.eixo.T + self.desvio
        n = cruz(pts[1] - pts[0], pts[2] - pts[0])
        if len(pts) == 4:
            n = n + cruz(pts[2] - pts[0], pts[3] - pts[0])
        n = n / max((n @ n) ** .5, 1e-9)
        if uv is None:  # projeção em caixa, em metros
            k = int(np.argmax(np.abs(n)))
            uv = pts[:, {0: [2, 1], 1: [0, 2], 2: [0, 1]}[k]] * escala
        nn = np.tile(n, (len(pts), 1)) if normais is None else np.asarray(normais) @ self.eixo.T
        c = np.broadcast_to(tinta(c), (len(pts), 3))
        self.faces.append((mat, pts, np.asarray(uv, float), c, nn))

    # ------------------------------------------------------------ formas

    def caixa(self, centro, meia, c, mat="liso", g=None, sem="", escala=1.0, topo=None, afina=(1, 1)):
        """`sem`: faces que não aparecem, entre x X y Y z Z (maiúscula é o lado positivo). `afina`: escala do topo."""
        centro, (hx, hy, hz) = np.asarray(centro, float), meia
        r = np.eye(3) if g is None else g
        lados = {"X": [(1, -1, 1), (1, -1, -1), (1, 1, -1), (1, 1, 1)], "x": [(-1, -1, -1), (-1, -1, 1), (-1, 1, 1), (-1, 1, -1)],
                 "Y": [(-1, 1, 1), (1, 1, 1), (1, 1, -1), (-1, 1, -1)], "y": [(-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1)],
                 "Z": [(-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)], "z": [(1, -1, -1), (-1, -1, -1), (-1, 1, -1), (1, 1, -1)]}
        for lado, cs in lados.items():
            if lado in sem:
                continue
            p = np.array(cs, float) * [hx, hy, hz]
            alto = p[:, 1] > 0
            p[alto, 0] *= afina[0]
            p[alto, 2] *= afina[1]
            self.face(p @ r.T + centro, topo if topo is not None and lado == "Y" else c, mat, escala=escala)

    def grade(self, linhas, c, mat="liso", uv=None, fechada=True, liso=True, avesso=False):
        """Pele entre linhas de pontos de mesmo tamanho. `uv(i, j)` de 0 a 1. `c`: uma cor, uma por linha ou uma por ponto."""
        p = np.asarray(linhas, float)
        nl, nc = p.shape[:2]
        ult = nc if fechada else nc - 1
        ns = np.zeros_like(p)
        for i in range(nl - 1):
            for j in range(ult):
                k = (j + 1) % nc
                n = cruz(p[i, k] - p[i, j], p[i + 1, j] - p[i, j]) + cruz(p[i + 1, j] - p[i + 1, k], p[i, k] - p[i + 1, k])
                for a, b in ((i, j), (i, k), (i + 1, j), (i + 1, k)):
                    ns[a, b] += n
        ns /= np.maximum(np.linalg.norm(ns, axis=-1, keepdims=True), 1e-9)
        cs = np.broadcast_to(tinta(c), (nl, 3)) if np.ndim(tinta(c)) == 1 else np.asarray(c)
        for i in range(nl - 1):
            for j in range(ult):
                k = (j + 1) % nc
                q = [(i, j), (i, k), (i + 1, k), (i + 1, j)]
                u = [uv(a, (j if b == j else j + 1)) for a, b in q] if uv else None
                if avesso:
                    q, u = q[::-1], u and u[::-1]
                pts = [p[a] for a in q]
                self.face(pts, [cs[a] if cs.ndim == 3 else cs[a[0]] for a in q], mat, u, normais=[ns[a] * (-1 if avesso else 1) for a in q] if liso else None)

    def torno(self, perfil, centro, c, mat="liso", n=12, g=None, uv=None, liso=True, tampas=False):
        """`perfil`: (raio, altura) de baixo para cima."""
        a = np.arange(n) * 2 * np.pi / n
        r = np.eye(3) if g is None else g
        linhas = [np.stack([rr * np.sin(a), np.full(n, y), rr * np.cos(a)], 1) @ r.T + centro for rr, y in perfil]
        self.grade(linhas, c, mat, uv, liso=liso)
        cs = np.broadcast_to(tinta(c), (len(perfil), 3)) if np.ndim(tinta(c)) == 1 else np.asarray(c)
        if tampas:
            self.face(linhas[-1], cs[-1], mat)
            self.face(linhas[0][::-1], cs[0], mat)

    def cano(self, pontos, raio, c, mat="liso", n=6, uv=None):
        pontos = np.asarray(pontos, float)
        raios = np.broadcast_to(raio, len(pontos))
        linhas, a = [], np.arange(n) * 2 * np.pi / n
        d0 = pontos[1] - pontos[0]
        lado = cruz(d0, [0, 1, 0] if abs(d0[1]) < .9 * np.linalg.norm(d0) else [0, 0, 1])
        for i, p in enumerate(pontos):
            d = pontos[min(i + 1, len(pontos) - 1)] - pontos[max(i - 1, 0)]
            d = d / np.linalg.norm(d)
            lado = lado - d * (lado @ d)
            lado = lado / np.linalg.norm(lado)
            b = cruz(d, lado)
            linhas.append(p + raios[i] * (np.cos(a)[:, None] * lado + np.sin(a)[:, None] * b))
        self.grade(linhas, c, mat, uv)

    def placa(self, centro, larg, alt, nome, frente=(1, 0, 0), mat="cartaz", c="#ffffff", cima=(0, 1, 0)):
        """Retângulo com um pedaço da folha de cartazes, virado para `frente`."""
        f, u = np.asarray(frente, float), np.asarray(cima, float)
        f = f / np.linalg.norm(f)
        d = cruz(u, f)
        u0, v0, u1, v1 = CARTAZES[nome]
        ce = np.asarray(centro, float)
        self.face([ce - d * larg / 2 - u * alt / 2, ce + d * larg / 2 - u * alt / 2, ce + d * larg / 2 + u * alt / 2, ce - d * larg / 2 + u * alt / 2],
                  c, mat, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])

    # ------------------------------------------------------------ saída

    def sombrear(self, raios=24, alcance=.9, forca=.62, fora=("luz", "cartaz_luz", "vidro", "folha", "chao")):
        """Escurece a cor onde outra peça ou o chão tapam o céu."""
        v, f = [], []
        for mat, p, *_ in self.faces:
            if mat in ("vidro", "folha"):
                continue
            f.append(list(range(len(v), len(v) + len(p))))
            v += [Vector(x) for x in p]
        if not f:
            return
        arv = BVHTree.FromPolygons(v, f)
        rnd = np.random.default_rng(1)
        d = rnd.normal(size=(raios, 3))
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        feito = {}
        for k, (mat, p, uv, c, n) in enumerate(self.faces):
            if mat in fora:
                continue
            centro, luz = p.mean(0), []
            for x, nx in zip(p, n):
                chave = (*np.round(x, 3), *np.round(nx, 1))
                if chave not in feito:
                    # Sai um pouco da quina, para não medir a parede vizinha encostada.
                    o = Vector(x + (centro - x) * .06 + nx * .006)
                    pesos = d @ nx
                    dd, pesos = (d * np.where(pesos < 0, -1, 1)[:, None]).tolist(), np.abs(pesos).tolist()
                    soma = peso = 0.0
                    for q, w in zip(dd, pesos):
                        h = arv.ray_cast(o, Vector(q), alcance)
                        longe = h[3] if h[0] is not None else alcance
                        if self.chao and q[1] < 0 and o.y >= 0:
                            longe = min(longe, o.y / -q[1])
                        soma += w * min(longe / alcance, 1) ** .6
                        peso += w
                    feito[chave] = 1 - forca * (1 - soma / peso)
                luz.append(feito[chave])
            self.faces[k] = (mat, p, uv, c * np.array(luz)[:, None], n)

    def subdividir(self, lado=1.6, mats=None):
        """Parte retângulos grandes, para a sombra por vértice ter onde cair."""
        novas = []
        for mat, p, uv, c, n in self.faces:
            if len(p) != 4 or (mats and mat not in mats):
                novas.append((mat, p, uv, c, n))
                continue
            nu = max(1, int(np.ceil(np.linalg.norm(p[1] - p[0]) / lado)))
            nv = max(1, int(np.ceil(np.linalg.norm(p[3] - p[0]) / lado)))
            if nu * nv == 1:
                novas.append((mat, p, uv, c, n))
                continue

            def bi(q, s, t):
                return (q[0] * (1 - s) + q[1] * s) * (1 - t) + (q[3] * (1 - s) + q[2] * s) * t
            for i in range(nu):
                for j in range(nv):
                    cs = [(i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)]
                    novas.append((mat, *(np.array([bi(q, *s) for s in cs]) for q in (p, uv, c, n))))
        self.faces = novas

    def triangulos(self):
        return sum(len(p) - 2 for _, p, *_ in self.faces)

    def objeto(self, materiais):
        """Cria o nó no Blender: um filho por material."""
        pai = bpy.data.objects.new(self.nome, None)
        bpy.context.scene.collection.objects.link(pai)
        for mat in sorted({f[0] for f in self.faces}):
            fs = [f for f in self.faces if f[0] == mat]
            k = np.cumsum([0] + [len(f[1]) for f in fs])
            cantos = np.concatenate([np.concatenate([f[i] for f in fs]) for i in (1, 2, 3, 4)], 1)
            # Cantos iguais em tudo viram um vértice só.
            _, prim, qual = np.unique(np.round(cantos, 4), axis=0, return_index=True, return_inverse=True)
            qual = qual.ravel()
            v, c, n = cantos[prim, :3], np.clip(cantos[prim, 5:8], 0, 1), cantos[prim, 8:]
            faces = [qual[a:b].tolist() for a, b in zip(k, k[1:])]
            inteira = [len(set(f)) == len(f) for f in faces]
            uv = np.concatenate([f[2] for f, ok in zip(fs, inteira) if ok])
            me = bpy.data.meshes.new(f"{self.nome}_{mat}")
            me.from_pydata((v @ PARA_BLENDER.T).tolist(), [], [f for f, ok in zip(faces, inteira) if ok])
            me.uv_layers.new(name="uv").uv.foreach_set("vector", uv.astype("f4").ravel())
            me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
            me.normals_split_custom_set_from_vertices((n @ PARA_BLENDER.T).tolist())
            # O glTF guarda a cor em luz linear; aqui ela é a que se vê na tela.
            c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
            me.color_attributes.new("cor", "FLOAT_COLOR", "POINT").data.foreach_set("color", np.concatenate([c, np.ones((len(c), 1))], 1).astype("f4").ravel())
            me.materials.append(materiais[mat])
            ob = bpy.data.objects.new(me.name, me)
            bpy.context.scene.collection.objects.link(ob)
            ob.parent = pai


# ---------------------------------------------------------------- materiais e texturas

def imagem(nome, img):
    alt, larg = img.shape[:2]
    px = np.ones((alt, larg, 4), "f4")
    px[..., :img.shape[2]] = np.clip(img, 0, 1)
    i = bpy.data.images.new(nome, larg, alt, alpha=img.shape[2] == 4)
    i.pixels.foreach_set(px.ravel())
    if img.shape[2] == 4:
        i.pack()
        return i
    # Imagem criada na memória sai do exportador em PNG; lida de um JPEG, continua JPEG.
    with tempfile.TemporaryDirectory() as pasta:
        i.filepath_raw, i.file_format = str(Path(pasta) / f"{nome}.jpg"), "JPEG"
        i.save(quality=86)
        j = bpy.data.images.load(i.filepath_raw)
        j.pack()
    j.name = nome
    return j


def material(nome, img=None, aspereza=.8, metal=0.0, dupla=False, alfa=None):
    mat = bpy.data.materials.new(nome)
    mat.use_backface_culling = not dupla
    nos, liga = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nos if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = aspereza
    bsdf.inputs["Metallic"].default_value = metal
    if img is not None:
        tex = nos.new("ShaderNodeTexImage")
        tex.image = imagem(nome, img) if isinstance(img, np.ndarray) else img
        liga.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if isinstance(img, np.ndarray) and img.shape[2] == 4:
            corte = nos.new("ShaderNodeMath")
            corte.operation = "GREATER_THAN"
            corte.inputs[1].default_value = .5
            liga.new(tex.outputs["Alpha"], corte.inputs[0])
            liga.new(corte.outputs[0], bsdf.inputs["Alpha"])
    if alfa is not None:
        bsdf.inputs["Alpha"].default_value = alfa
        mat.surface_render_method = "BLENDED"
    return mat


def malha_uv(larg, alt):
    """u e v de cada ponto da textura, com v para cima (a linha 0 é a de baixo)."""
    return np.meshgrid((np.arange(larg) + .5) / larg, (np.arange(alt) + .5) / alt)


def ruido2(u, v, escala, semente=0):
    """Ruído que se repete sem emenda em u e v de 0 a 1."""
    a, b = u * 2 * np.pi, v * 2 * np.pi
    r = escala / (2 * np.pi)
    p = np.stack([np.cos(a) * r + np.cos(b) * r * .73, np.sin(a) * r + 7, np.sin(b) * r + np.cos(b) * r * .68], -1)
    return ruido(p, 1, semente)


def enxugar(arquivo):
    """Guarda normal, UV e cor em inteiros (KHR_mesh_quantization), que o Three.js lê sem decodificador."""
    bruto = Path(arquivo).read_bytes()
    n = struct.unpack("<I", bruto[12:16])[0]
    g, bin_ = json.loads(bruto[20:20 + n]), bruto[28 + n:]
    novo, vistas = bytearray(), []

    def guardar(dados, **extra):
        while len(novo) % 4:
            novo.append(0)
        vistas.append({"buffer": 0, "byteOffset": len(novo), "byteLength": len(dados), **extra})
        novo.extend(dados)
        return len(vistas) - 1

    def ler(a):
        v = g["bufferViews"][a["bufferView"]]
        tipo = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]]
        k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]]
        x = np.frombuffer(bin_, tipo, a["count"] * k, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(a["count"], k)
        return x / np.iinfo(tipo).max if a.get("normalized") else x

    papel = {}
    for malha in g["meshes"]:
        for p in malha["primitives"]:
            papel.update({i: nome for nome, i in p["attributes"].items()})
    for i, a in enumerate(g["accessors"]):
        x, nome = ler(a), papel.get(i, "")
        a.pop("byteOffset", None)
        if nome == "NORMAL":
            y = np.zeros((len(x), 4), "i1")
            y[:, :3] = np.round(x * 127)
            a.update(componentType=5120, normalized=True, bufferView=guardar(y.tobytes(), byteStride=4, target=34962))
        elif nome == "TEXCOORD_0" and x.min() >= 0 and x.max() <= 1:
            a.update(componentType=5123, normalized=True, bufferView=guardar(np.round(x * 65535).astype("<u2").tobytes(), target=34962))
        elif nome == "COLOR_0":
            y = np.ones((len(x), 4))
            y[:, :x.shape[1]] = x
            a.update(componentType=5123, normalized=True, type="VEC4", bufferView=guardar(np.round(y * 65535).astype("<u2").tobytes(), target=34962))
        else:
            v = g["bufferViews"][a["bufferView"]]
            a["bufferView"] = guardar(x.tobytes(), **({"target": v["target"]} if "target" in v else {}))
        if nome != "POSITION":
            a.pop("min", None), a.pop("max", None)
    for im in g.get("images", []):
        v = g["bufferViews"][im["bufferView"]]
        im["bufferView"] = guardar(bin_[v["byteOffset"]:v["byteOffset"] + v["byteLength"]])
    g["bufferViews"], g["buffers"] = vistas, [{"byteLength": len(novo)}]
    for k in ("extensionsUsed", "extensionsRequired"):
        g[k] = [*g.get(k, []), "KHR_mesh_quantization"]
    j = json.dumps(g, separators=(",", ":"), ensure_ascii=False).encode()
    j += b" " * (-len(j) % 4)
    novo.extend(b"\0" * (-len(novo) % 4))
    Path(arquivo).write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(j) + len(novo)) + struct.pack("<I4s", len(j), b"JSON") + j
                              + struct.pack("<I4s", len(novo), b"BIN\0") + novo)


def exportar(obras, materiais, saida):
    for o in obras:
        o.objeto(materiais)
    Path(saida).parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(saida), export_format="GLB", export_animations=False, export_yup=True, export_image_format="AUTO",
                              export_jpeg_quality=84, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_tangents=False,
                              export_skins=False, export_morph=False)
    enxugar(saida)
    for o in obras:
        print(f"{o.nome}: {o.triangulos()}", end="  ")
    print(f"\n{Path(saida).name}: {Path(saida).stat().st_size / 1e6:.2f} MB, {sum(o.triangulos() for o in obras)} triângulos")
