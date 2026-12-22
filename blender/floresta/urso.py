"""Urso com esqueleto e motosserra, feitos de formas simples fundidas numa malha só.

    blender --background --factory-startup --python blender/floresta/urso.py [-- urso motosserra]

Eixos do glTF: metros, +Y para cima, frente em +Z, esquerda em +X. Todo osso repousa sem giro.
"""
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

AQUI = Path(__file__).parent
sys.path.insert(0, str(AQUI.parent / "personagens"))
import malha as m  # noqa: E402
from malha import Peca, cor, misturar, rampa, ruido  # noqa: E402

SAIDA = AQUI.parents[1] / "public" / "modelos" / "floresta"
PARA_BLENDER = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)

OSSOS = {
    "quadril": (None, (0, .92, -.58)), "coluna": ("quadril", (0, .95, -.20)), "peito": ("coluna", (0, .98, .22)),
    "pescoco": ("peito", (0, 1.03, .56)), "cabeca": ("pescoco", (0, 1.09, .90)), "mandibula": ("cabeca", (0, 1.015, 1.07)),
}
for _l, _s in (("E", 1), ("D", -1)):
    OSSOS |= {
        f"braco_{_l}": ("peito", (_s * .23, .92, .36)), f"antebraco_{_l}": (f"braco_{_l}", (_s * .27, .54, .26)),
        f"pata_{_l}": (f"antebraco_{_l}", (_s * .255, .13, .36)),
        f"coxa_{_l}": ("quadril", (_s * .21, .84, -.60)), f"canela_{_l}": (f"coxa_{_l}", (_s * .27, .48, -.44)),
        f"pe_{_l}": (f"canela_{_l}", (_s * .25, .13, -.70)),
    }
NOMES = list(OSSOS)
IND = {n: i for i, n in enumerate(NOMES)}


def formas():
    """(osso, ponta a, raio a, ponta b, raio b, achatar) de cada pedaço de carne."""
    f = [
        ("quadril", (0, .89, -.68), .31, (0, .90, -.42), .355, (1, 1.02, 1)),
        ("coluna", (0, .895, -.38), .375, (0, .905, .08), .385, (.96, 1.02, 1)),
        ("peito", (0, .90, .10), .37, (0, .92, .44), .33, (.98, 1.05, 1)),
        ("peito", (0, 1.13, .12), .20, (0, 1.18, .40), .19, (.9, 1, 1)),
        ("pescoco", (0, 1.00, .50), .29, (0, 1.07, .88), .215, (1, 1.02, 1)),
        ("cabeca", (0, 1.12, .98), .195, (0, 1.13, 1.09), .165, (1.06, 1, 1)),
        ("cabeca", (0, 1.095, 1.12), .118, (0, 1.065, 1.375), .074, (1, .92, 1)),
        ("cabeca", (0, 1.075, 1.40), .052, (0, 1.075, 1.425), .046, (1.1, .9, 1)),
        ("quadril", (0, 1.00, -1.00), .075, (0, .95, -1.07), .055, (1, 1, 1)),
    ]
    for l, s in (("E", 1), ("D", -1)):
        f += [
            ("cabeca", (s * .10, 1.055, 1.00), .125, (s * .085, 1.045, 1.10), .095, (1, 1, 1)),
            ("cabeca", (s * .068, 1.195, 1.11), .055, (s * .055, 1.185, 1.17), .045, (1, 1, 1)),
            ("cabeca", (s * .155, 1.27, .96), .062, (s * .175, 1.315, .95), .050, (1, 1, .62)),
            (f"braco_{l}", (s * .22, .96, .34), .205, (s * .265, .56, .27), .125, (.9, 1, 1.1)),
            (f"antebraco_{l}", (s * .27, .54, .27), .125, (s * .255, .17, .355), .088, (1, 1, 1)),
            (f"pata_{l}", (s * .255, .085, .36), .088, (s * .255, .062, .50), .072, (1.22, .9, 1)),
            (f"coxa_{l}", (s * .19, .86, -.62), .27, (s * .265, .50, -.46), .155, (.86, 1, 1.05)),
            (f"canela_{l}", (s * .27, .48, -.46), .140, (s * .25, .17, -.70), .082, (1, 1, 1)),
            (f"pe_{l}", (s * .25, .085, -.74), .080, (s * .25, .060, -.53), .070, (1.18, .9, 1)),
        ]
    return f


def capsula(a, ra, b, rb, achatar):
    a, b, k = np.array(a, float), np.array(b, float), np.array(achatar, float)
    d = b - a
    comp = np.linalg.norm(d)
    d = d / comp
    e1 = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0])
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(d, e1)
    v = []
    for t in np.concatenate([np.linspace(-np.pi / 2, 0, 9), np.linspace(0, np.pi / 2, 9)]):
        fim = len(v) >= 9 * 28
        c, r = (b, rb) if fim else (a, ra)
        for g in np.linspace(0, 2 * np.pi, 28, endpoint=False):
            v.append((e1 * np.cos(g) + e2 * np.sin(g)) * np.cos(t) * r + d * np.sin(t) * r + c)
    meio = (a + b) / 2
    v = (np.array(v) - meio) * k + meio
    f, _ = m.grade(18, 28)
    return v, f


def distancia(p, a, ra, b, rb, achatar):
    a, b, k = np.array(a, float), np.array(b, float), np.array(achatar, float)
    meio = (a + b) / 2
    q = (p - meio) / k + meio
    d = b - a
    t = np.clip((q - a) @ d / (d @ d), 0, 1)
    return np.linalg.norm(q - a - t[:, None] * d, axis=1) - (ra + (rb - ra) * t)


def fundir(lista, voxel, alisar, faces_alvo):
    vs, fs, n = [], [], 0
    for v, f in lista:
        vs.append(v)
        fs += [[i + n for i in q] for q in f]
        n += len(v)
    me = bpy.data.meshes.new("massa")
    me.from_pydata((np.concatenate(vs)).tolist(), [], fs)
    ob = bpy.data.objects.new("massa", me)
    bpy.context.scene.collection.objects.link(ob)
    r = ob.modifiers.new("voxel", "REMESH")
    r.mode, r.voxel_size = "VOXEL", voxel
    s = ob.modifiers.new("liso", "SMOOTH")
    s.factor, s.iterations = 0.5, alisar
    d = ob.modifiers.new("menos", "DECIMATE")
    bpy.context.view_layer.update()
    antes = len(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.polygons)
    d.ratio = min(1, faces_alvo / (antes * 2)) if d.type == "DECIMATE" else 1
    d.use_symmetry, d.symmetry_axis = True, "X"
    pronto = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    v = np.zeros(len(pronto.vertices) * 3)
    pronto.vertices.foreach_get("co", v)
    # A redução às vezes repete uma face: fica só uma.
    f = list({tuple(sorted(p.vertices)): list(p.vertices) for p in pronto.polygons}.values())
    bpy.data.objects.remove(ob)
    return v.reshape(-1, 3), f


def desdobrar(v, f):
    me = bpy.data.meshes.new("uv")
    me.from_pydata(v.tolist(), [], f)
    ob = bpy.data.objects.new("uv", me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = np.zeros(len(me.loops) * 2)
    me.uv_layers[0].uv.foreach_get("vector", uv)
    bpy.data.objects.remove(ob)
    return uv.reshape(-1, 2)


def pesos(v, f):
    w = np.zeros((len(v), len(NOMES)))
    for osso, *forma in formas():
        w[:, IND[osso]] += np.exp(-np.clip(distancia(v, *forma), -0.05, 1) * 26)
    # A perna de um lado não puxa a do outro.
    for l, s in (("E", 1), ("D", -1)):
        for n in NOMES:
            if n.endswith(f"_{l}"):
                w[:, IND[n]] *= rampa(v[:, 0] * s, -0.03, 0.05)
    w /= w.sum(1, keepdims=True)
    return m.limitar(m.suavizar(w, m.vizinhos(len(v), f), 5))


def fios(p, fluxo, fino, comprido, semente):
    """Ruído esticado na direção do pelo."""
    d = np.array(fluxo, float) / np.linalg.norm(fluxo)
    longo = (p @ d)[..., None] * d
    q = p - longo + longo * (comprido / fino)
    return ruido(q, fino, semente)


def pelagem(p, n, ao, pernas):
    torto = p + 0.03 * (ruido(p, 7, 3) - 0.5)[..., None]
    corpo = fios(torto, (0, -.55, -1), 170, 17, 1) * .55 + fios(torto, (0, -.55, -1), 70, 9, 2) * .45
    perna = fios(torto, (0, -1, -.1), 170, 17, 4) * .55 + fios(torto, (0, -1, -.1), 70, 9, 5) * .45
    fio = corpo * (1 - pernas) + perna * pernas
    x, y, z = np.moveaxis(p, -1, 0)
    img = np.ones(p.shape) * cor("#7d5a2c")
    img = misturar(img, cor("#a47d42"), rampa(ruido(p, 3.2, 8), 0.42, 0.75) * 0.6)
    img = misturar(img, cor("#5a3d1f"), rampa(y, .72, 1.18) * rampa(z, .8, .5) * 0.45)
    img = misturar(img, cor("#3b2614"), rampa(y, .52, .16) * 0.85)
    cabeca = rampa(z, .78, .98)
    img = misturar(img, cor("#8d6a3a"), cabeca * 0.7)
    img = misturar(img, cor("#b8986a"), rampa(z, 1.13, 1.25) * 0.75)
    for s in (1, -1):
        olho = np.hypot(np.hypot(x - s * .083, y - 1.152), z - 1.20)
        img = misturar(img, cor("#24170d"), rampa(olho, .055, .026) * 0.8)
    img = misturar(img, img * 0.42, rampa(fio, .50, .24))
    img = misturar(img, np.minimum(img * 1.55 + 0.03, 1), rampa(fio, .54, .80) * 0.75)
    nariz = np.hypot(np.hypot(x / 1.15, (y - 1.085) * 1.1), z - 1.462)
    img = misturar(img, cor("#15110f"), rampa(nariz, .058, .046))
    boca = rampa(np.abs(y - 1.018 - .03 * rampa(np.abs(x), .03, .08)), .010, .004) * rampa(z, 1.14, 1.2)
    img = misturar(img, cor("#1d120c"), boca * .9)
    return img * (0.35 + 0.65 * np.clip(ao, 0, 1))[..., None]


def urso():
    fs = formas()
    v, f = fundir([capsula(*x[1:]) for x in fs], 0.026, 7, 8200)
    # O corpo gera lombadas do pelo na silhueta.
    n = m.normais(v, f)
    v = v + n * ((ruido(v * [1, .5, .6], 16, 6) - .5) * .030)[:, None] * rampa(v[:, 2], 1.2, .9)[:, None] * rampa(v[:, 1], .1, .3)[:, None]
    p = Peca("pelo", v, f, desdobrar(v, f), pesos(v, f), aspereza=0.85)
    p.n = m.normais(v, f)
    # A redução pode deixar um vértice sem face com área.
    p.n[np.linalg.norm(p.n, axis=1) < 0.5] = [0, 1, 0]
    ao = m.oclusao(v, p.n, m.arvore(v, f), 28, 0.35)
    pernas = sum(p.w[:, IND[n]] for n in NOMES if n[-2] == "_")
    mapa, cheio = m.rasterizar(p, (1024, 1024), ao=ao, pernas=pernas)
    p.imagem = m.sangrar(np.clip(pelagem(mapa["p"], mapa["n"], mapa["ao"], mapa["pernas"]), 0, 1), cheio)

    # Queixo solto, com a boca escura e os dentes.
    qv, qf = fundir([capsula((0, 1.005, 1.08), .085, (0, .985, 1.33), .046, (1, .72, 1))], 0.012, 3, 700)
    queixo = Peca("queixo", qv, qf, desdobrar(qv, qf), np.zeros((len(qv), len(NOMES))), aspereza=0.8)
    queixo.w[:, IND["mandibula"]] = 1
    queixo.n = m.normais(qv, qf)
    mq, cq = m.rasterizar(queixo, (256, 256))
    img = pelagem(mq["p"], mq["n"], np.full(mq["p"].shape[:2], .8), np.zeros(mq["p"].shape[:2]))
    img = misturar(img, cor("#5a1f1c"), rampa(mq["n"][..., 1], .30, .55) * rampa(np.abs(mq["p"][..., 0]), .052, .040))
    queixo.imagem = m.sangrar(np.clip(img, 0, 1), cq)

    duros, osso, tons = [], [], []

    def cone(de, ate, raio, qual, tom):
        a, b = np.array(de, float), np.array(ate, float)
        d = (b - a) / np.linalg.norm(b - a)
        e1 = np.cross(d, [1, 0, 0] if abs(d[0]) < .9 else [0, 1, 0])
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(d, e1)
        vv = [a + (e1 * np.cos(g) + e2 * np.sin(g)) * raio * k + (b - a) * t for t, k in ((0, 1), (.5, .72), (1, .06))
              for g in np.linspace(0, 2 * np.pi, 7, endpoint=False)]
        ff, uu = m.grade(3, 7)
        duros.append((np.array(vv), ff, uu))
        osso.append(qual)
        tons.append(tom)
    for l, s in (("E", 1), ("D", -1)):
        for z0, qual in ((.555, f"pata_{l}"), (-.478, f"pe_{l}")):
            for k in range(5):
                x = s * .254 + (k - 2) * .036
                recua = abs(k - 2) * .014
                cone((x, .062, z0 - .02 - recua), (x * 1.0, .018, z0 + .050 - recua), .0125, qual, .18)
        for z, alto in ((1.395, .050), (1.33, .022), (1.28, .022)):
            x = s * (.036 if z > 1.35 else .050)
            cone((x, 1.040, z), (x, 1.040 - alto, z - .004), .0115, "cabeca", .9)
            cone((x * .84, 1.000, z - .035), (x * .84, 1.000 + alto, z - .03), .0105, "mandibula", .9)
    casca = m.arvore(v, f)
    for l, s in (("E", 1), ("D", -1)):
        # Meio olho para fora da cara, onde ela estiver.
        d = np.array([s * .42, .12, 1])
        d /= np.linalg.norm(d)
        h = casca.ray_cast(Vector(np.array([s * .078, 1.150, 1.10]) + d * .4), Vector(-d), .6)[0]
        cx, cy, cz = np.array(h) - d * .006
        ee = []
        for i in range(8):
            for g in range(12):
                b, a = np.pi * i / 7, 2 * np.pi * g / 12
                ee.append((cx + .020 * np.sin(b) * np.cos(a), cy + .020 * np.cos(b), cz - .020 * np.sin(b) * np.sin(a)))
        ff, uu = m.grade(8, 12)
        duros.append((np.array(ee), ff, uu))
        osso.append("cabeca")
        tons.append(.03)
    vv, ff, uu, ww, tt, n = [], [], [], [], [], 0
    for (a, b, c), qual, tom in zip(duros, osso, tons):
        vv.append(a)
        ff += [[i + n for i in q] for q in b]
        uu += [(0.02 + 0.96 * tom, 0.5)] * len(c)
        w = np.zeros((len(a), len(NOMES)))
        w[:, IND[qual]] = 1
        ww.append(w)
        n += len(a)
    unha = Peca("dentes", np.concatenate(vv), ff, uu, np.concatenate(ww), aspereza=0.25)
    g = np.linspace(0, 1, 64)[None, :, None]
    unha.imagem = np.repeat(np.clip(g * np.array([1, .93, .78]), 0, 1), 8, 0)
    return [p, queixo, unha]


def armadura():
    dados = bpy.data.armatures.new("esqueleto")
    ob = bpy.data.objects.new("esqueleto", dados)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    for n, (pai, pos) in OSSOS.items():
        b = dados.edit_bones.new(n)
        b.head, b.tail = (0, 0, 0), (0, 0.06, 0)
        mat = Matrix(PARA_BLENDER).to_4x4()
        mat.translation = PARA_BLENDER @ np.array(pos, float)
        b.matrix = mat
        if pai:
            b.parent = dados.edit_bones[pai]
    bpy.ops.object.mode_set(mode="OBJECT")
    return ob


def objeto(peca, arm):
    if peca.n is None:
        peca.n = m.normais(peca.v, peca.faces)
    me = bpy.data.meshes.new(peca.nome)
    me.from_pydata((peca.v @ PARA_BLENDER.T).tolist(), [], [list(map(int, f)) for f in peca.faces])
    me.uv_layers.new(name="uv").uv.foreach_set("vector", np.asarray(peca.uv, "f4").ravel())
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.normals_split_custom_set_from_vertices((peca.n @ PARA_BLENDER.T).tolist())
    alt, larg = peca.imagem.shape[:2]
    img = bpy.data.images.new(peca.nome, larg, alt)
    px = np.ones((alt, larg, 4), "f4")
    px[..., :3] = np.clip(peca.imagem, 0, 1)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    mat = bpy.data.materials.new(peca.nome)
    mat.use_backface_culling = True
    nos = mat.node_tree.nodes
    bsdf = next(x for x in nos if x.type == "BSDF_PRINCIPLED")
    tex = nos.new("ShaderNodeTexImage")
    tex.image = img
    mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = peca.aspereza
    bsdf.inputs["Metallic"].default_value = 0
    me.materials.append(mat)
    ob = bpy.data.objects.new(peca.nome, me)
    bpy.context.scene.collection.objects.link(ob)
    for n in NOMES:
        g = ob.vertex_groups.new(name=n)
        for i in np.nonzero(peca.w[:, IND[n]] > 0)[0]:
            g.add([int(i)], float(peca.w[i, IND[n]]), "REPLACE")
    ob.parent = arm
    ob.modifiers.new("esqueleto", "ARMATURE").object = arm


# ---------------------------------------------------------------- motosserra

def motosserra():
    """Origem no punho de trás; sabre para +Z, punho da frente em (0, 0.13, 0.25)."""
    tons = {"verde": ("#6fc21a", .35, 0), "preto": ("#17181a", .55, 0), "sabre": ("#e6e9ea", .25, .3), "corrente": ("#54585c", .4, .6)}
    mats = {}
    for nome, (c, aspero, metal) in tons.items():
        mat = bpy.data.materials.new(nome)
        b = next(x for x in mat.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
        rgb = cor(c)
        b.inputs["Base Color"].default_value = (*np.where(rgb < .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4), 1)
        b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value = aspero, metal
        mats[nome] = mat

    def por(me, nome, chanfro=0.0):
        ob = bpy.data.objects.new(nome, me)
        bpy.context.scene.collection.objects.link(ob)
        me.materials.append(mats[nome])
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        if chanfro:
            x = ob.modifiers.new("chanfro", "BEVEL")
            x.width, x.segments = chanfro, 3
            ob.modifiers.new("normais", "WEIGHTED_NORMAL")
        return ob

    def perfil(pontos, x0, x1, nome, chanfro):
        """Contorno (z, y) puxado em x."""
        n = len(pontos)
        v = [(x, y, z) for x in (x0, x1) for z, y in pontos]
        f = [list(range(n))[::-1], list(range(n, 2 * n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
        me = bpy.data.meshes.new(nome)
        me.from_pydata((np.array(v) @ PARA_BLENDER.T).tolist(), [], f)
        me.validate()
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        return por(me, nome, chanfro)

    def tubo(pontos, raio, nome):
        c = bpy.data.curves.new(nome, "CURVE")
        c.dimensions, c.bevel_depth, c.bevel_resolution, c.resolution_u = "3D", raio, 3, 6
        s = c.splines.new("NURBS")
        s.points.add(len(pontos) - 1)
        for q, x in zip(s.points, pontos):
            q.co = (*(PARA_BLENDER @ np.array(x, float)), 1)
        s.use_endpoint_u, s.order_u = True, 3
        ob = bpy.data.objects.new(nome, c)
        bpy.context.scene.collection.objects.link(ob)
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(ob)
        por(me, nome)
    perfil([(.085, -.075), (.40, -.075), (.415, -.02), (.39, .045), (.30, .085), (.14, .085), (.095, .03)], -.075, .062, "verde", .014)
    perfil([(.17, .08), (.29, .08), (.275, .115), (.185, .115)], -.05, .04, "verde", .012)
    perfil([(.15, -.055), (.40, -.055), (.40, .02), (.30, .05), (.16, .04)], .060, .092, "preto", .010)
    perfil([(.12, -.05), (.24, -.05), (.24, .05), (.12, .05)], -.094, -.072, "preto", .012)
    tubo([(0, -.055, .11), (0, -.062, .02), (0, -.045, -.055), (0, .01, -.062), (0, .035, 0), (0, .04, .11)], .0165, "preto")
    tubo([(-.092, -.05, .25), (-.10, .07, .25), (-.075, .135, .25), (0, .142, .25), (.06, .135, .25), (.085, .07, .25), (.085, -.02, .25)], .0125, "preto")
    perfil([(.355, .06), (.375, .06), (.395, .165), (.375, .17)], -.06, .07, "preto", .006)
    fim = .90
    bico = [(fim - .042 + .042 * np.cos(a), -.01 + .042 * np.sin(a)) for a in np.linspace(-np.pi / 2, np.pi / 2, 9)]
    perfil([(.36, -.052), *bico, (.36, .032)], .070, .078, "sabre", 0)
    # Dentes em volta do sabre.
    volta = [(z, -.056) for z in np.arange(.42, fim - .04, .032)] + [(fim - .042 + .049 * np.cos(a), -.01 + .049 * np.sin(a)) for a in np.linspace(-1.3, 1.3, 5)] \
        + [(z, .036) for z in np.arange(fim - .05, .42, -.032)]
    for i, (z, y) in enumerate(volta):
        z2, y2 = volta[min(i + 1, len(volta) - 1)]
        d = np.array([z2 - z, y2 - y]) if i < len(volta) - 1 else np.array([-1., 0])
        d = d / max(np.linalg.norm(d), 1e-6) * .022
        fora = np.array([d[1], -d[0]]) * .55
        perfil([(z, y), (z + d[0], y + d[1]), (z + d[0] + fora[0], y + d[1] + fora[1])], .067, .081, "corrente", 0)
    # Uma malha por material.
    for nome in mats:
        obs = [o for o in bpy.data.objects if o.name.split(".")[0] == nome]
        bpy.ops.object.select_all(action="DESELECT")
        for o in obs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        bpy.ops.object.convert(target="MESH")
        bpy.ops.object.join()


if __name__ == "__main__":
    for x in (sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["urso", "motosserra"]):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        if x == "urso":
            pecas = urso()
            arm = armadura()
            for p in pecas:
                objeto(p, arm)
            print({p.nome: p.triangulos for p in pecas})
        else:
            motosserra()
        bpy.ops.export_scene.gltf(
            filepath=str(SAIDA / f"{x}.glb"), export_format="GLB", export_animations=False, export_yup=True,
            export_image_format="JPEG", export_jpeg_quality=86, export_def_bones=False, export_rest_position_armature=True,
            export_skins=True, export_morph=False, export_apply=True if x == "motosserra" else False, export_tangents=False)
