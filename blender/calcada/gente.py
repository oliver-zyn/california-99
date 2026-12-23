"""Quem anda na calçada e no estúdio: uma pessoa por GLB, um material só, em public/modelos/calcada/gente/.

    blender --background --factory-startup --python blender/calcada/gente.py [-- agente1 turista ...]
"""
import sys
import time
from pathlib import Path

import bpy
import numpy as np

AQUI = Path(__file__).parent
sys.path[:0] = [str(AQUI), str(AQUI.parent / "personagens")]
import corpo as co  # noqa: E402
import gerar  # noqa: E402
import malha as m  # noqa: E402
import pecas as pc  # noqa: E402
from esqueleto import INDICE, NOMES, rx, rz  # noqa: E402
from malha import cor, misturar, rampa, ruido  # noqa: E402
from pecas import BAIXO, CABELO, CIMA, FIXO  # noqa: E402

SAIDA = AQUI.parents[1] / "public" / "modelos" / "calcada" / "gente"
TODO = np.ones


# ---------------------------------------------------------------- montagem

def encaixar(tamanhos, lado):
    """Canto de cada retângulo (altura, largura), sempre no ponto mais baixo da silhueta; None se não couber."""
    topo, cantos = np.zeros(lado, int), []
    for a, l in tamanhos:
        xs = range(0, lado - l + 1, 16)
        x = min(xs, key=lambda x: (topo[x:x + l].max(), x))
        y = int(topo[x:x + l].max())
        if y + a > lado:
            return None
        topo[x:x + l] = y + a
        cantos.append((x, y))
    return cantos


def atlas(pecas, lado=1024):
    """Encaixa a imagem de cada peça numa textura só."""
    pecas = sorted(pecas, key=lambda p: (-p.imagem.shape[0], -p.imagem.shape[1]))
    while (cantos := encaixar([p.imagem.shape[:2] for p in pecas], lado)) is None:
        for p in pecas:  # encolhe um pouco o que é grande
            a, l = p.imagem.shape[:2]
            if a >= 128:
                na, nl = int(a * .92) // 16 * 16, int(l * .92) // 16 * 16
                p.imagem = p.imagem[((np.arange(na) + .5) * a / na).astype(int)][:, ((np.arange(nl) + .5) * l / nl).astype(int)]
    img, usado = np.zeros((lado, lado, 3)), 0
    for p, (x, y) in zip(pecas, cantos):
        a, l = p.imagem.shape[:2]
        img[y:y + a, x:x + l] = np.clip(p.imagem, 0, 1)
        # Meio pixel de folga para a cor do vizinho não vazar.
        p.uv = (np.clip(np.asarray(p.uv, float), 0, 1) * [l - 2, a - 2] + [x + 1, y + 1]) / lado
        usado = max(usado, y + a)
    return (img[:512], 2) if usado <= 512 else (img, 1)


def montar(nome, pecas):
    arm = gerar.armadura()
    for p in pecas:
        if p.n is None:
            p.n = m.normais(p.v, p.faces)
    img, dobra = atlas(pecas)
    alt, larg = img.shape[:2]
    imagem = bpy.data.images.new(nome, larg, alt)
    px = np.ones((alt, larg, 4), "f4")
    px[..., :3] = img
    imagem.pixels.foreach_set(px.ravel())
    imagem.pack()
    for brilha in (False, True):
        grupo = [p for p in pecas if p.brilha == brilha]
        if not grupo:
            continue
        v = np.concatenate([p.v for p in grupo])
        n = np.concatenate([p.n for p in grupo])
        w = np.concatenate([p.w for p in grupo])
        cores = np.concatenate([np.tile([*p.marca, 1], (len(p.v), 1)) for p in grupo])
        soma = np.cumsum([0] + [len(p.v) for p in grupo])
        faces = [[int(i + s) for i in f] for p, s in zip(grupo, soma) for f in p.faces]
        uv = np.concatenate([p.uv for p in grupo]) * [1, dobra]
        me = bpy.data.meshes.new(nome)
        me.from_pydata((v @ gerar.PARA_BLENDER.T).tolist(), [], faces)
        me.uv_layers.new(name="uv").uv.foreach_set("vector", uv.astype("f4").ravel())
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.normals_split_custom_set_from_vertices((n @ gerar.PARA_BLENDER.T).tolist())
        me.color_attributes.new("marca", "FLOAT_COLOR", "POINT").data.foreach_set("color", cores.astype("f4").ravel())
        mat = bpy.data.materials.new("brilho" if brilha else "gente")
        mat.use_backface_culling = False
        nos = mat.node_tree.nodes
        bsdf = next(x for x in nos if x.type == "BSDF_PRINCIPLED")
        tex = nos.new("ShaderNodeTexImage")
        tex.image = imagem
        mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = .18 if brilha else .62
        bsdf.inputs["Metallic"].default_value = .9 if brilha else 0
        me.materials.append(mat)
        ob = bpy.data.objects.new(mat.name, me)
        bpy.context.scene.collection.objects.link(ob)
        for osso in NOMES[:w.shape[1]]:
            k = INDICE[osso]
            g = ob.vertex_groups.new(name=osso)
            for i in np.nonzero(w[:, k] > 0)[0]:
                g.add([int(i)], float(w[i, k]), "REPLACE")
        ob.parent = arm
        ob.modifiers.new("esqueleto", "ARMATURE").object = arm


def gerar_pessoa(nome):
    gerar.limpar()
    pecas = []
    for p in PESSOAS[nome]():
        pecas += p if isinstance(p, list) else [p]
    montar(nome, pecas)
    SAIDA.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(SAIDA / f"{nome}.glb"), export_format="GLB", export_animations=False, export_yup=True,
        export_image_format="JPEG", export_jpeg_quality=86, export_def_bones=False, export_rest_position_armature=True,
        export_skins=True, export_morph=False, export_apply=False, export_tangents=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False)
    print(nome, sum(p.triangulos for p in pecas), "triângulos", round((SAIDA / f"{nome}.glb").stat().st_size / 1024), "kB")


# ---------------------------------------------------------------- moldes comuns

HOMEM = {"universal-male-young-maxmuscle-minweight": .25, "universal-male-young-averagemuscle-minweight": .45,
         "universal-male-young-averagemuscle-averageweight": .30, "torso-vshape-incr": 0, "stomach-tone-incr": .1}


def homem(**mais):
    return co.Corpo(HOMEM | {k.replace("_", "-"): v for k, v in mais.items()})


def moca(busto=1.0, **mais):
    return pc.mulher(co.Corpo(HOMEM | {"head-oval": .9, "head-fat-decr": .1} | {k.replace("_", "-"): v for k, v in mais.items()}), busto)


def quadril(c):
    return c.jt["l-upper-leg"][1]


def reta(larg_coxa=.098, larg_barra=.088):
    return lambda y: np.interp(y, [.05, .5, .85], [larg_barra, (larg_barra + larg_coxa) / 2, larg_coxa])


def pano_claro(c, mp):
    return pc.tecido(mp)


def branca(c, mp):
    """Camisa social: branca, com a carreira de botões e o bolso."""
    img = pc.tecido(mp, .05, "#f4f3f0")
    p, n = mp["p"], mp["n"]
    x, y = p[..., 0], p[..., 1]
    frente = n[..., 2] > .2
    img = misturar(img, cor("#b9b8bd"), rampa(np.abs(np.abs(x) - .016), .0022, .0008) * frente * .7)
    peito = c.jt["l-shoulder"][1] - .13
    bolso = np.maximum(np.abs(x - .085) - .038, np.abs(y - peito) - .044)
    img = misturar(img, cor("#a9a8ae"), rampa(np.abs(bolso), .0026, .001) * frente * .7)
    return img


def social(c, mp, ci, ba):
    return pc.tecido(mp, .06, "#211f28")


def agente(tom, cabelo_tipo, tom_cabelo, sobrancelha, corpo, barba=.1, raspado=.0, bigode=False):
    c = corpo

    def pelo(img, c, p, frente):
        x, y = np.abs(p[..., 0]), p[..., 1] - c.olho[1]
        return misturar(img, cor(sobrancelha), rampa(np.abs(y + .0555 + x * .12), .0075, .0045) * (x < .030) * frente * .9)
    rosto = pc.rosto(tom, sobrancelha, barba, raspado, tom_cabelo, extras=[pelo] if bigode else [])
    q = quadril(c)
    lista = [pc.pele(c, pc.mostra(c, 1.88), rosto), pc.olhos(c, "#4a4a52"),
             pc.casca(c, "camisa", pc.tronco(c, 1.94, q + .05, -.02), pc.por_dentro(c, q + .075, .017), branca, marca=FIXO, dobra=.011),
             pc.gola(c), pc.gravata(c), pc.calca(c, q + .085, .040, reta(.090, .080), .012, marca=FIXO, pintar=social, dobra=.010),
             pc.cinto(c, q + .075), pc.calcados(c, "#121115", liso=True)]
    if cabelo_tipo:
        lista.append(pc.cabelo(c, cabelo_tipo, FIXO, tom_cabelo))
    return lista


# ---------------------------------------------------------------- quem é quem

def agente1():
    return agente("#c08e72", "curto", "#1c1613", "#17110e", homem(head_square=.8), .25, bigode=True)


def agente2():
    return agente("#cf9f86", None, "#8d8178", "#6e5f52", homem(head_rectangular=.9, head_fat_decr=.3), .12, .25)


def agente3():
    return agente("#9c6a4c", "raspado", "#15100e", "#120d0b", pc.gordo(homem(head_square=.5), .45), .3)


def turista():
    c = pc.gordo(homem(head_oval=.6), 1.0)
    q = quadril(c)

    def florida(c, mp):
        img = pc.tecido(mp, .06)
        p = mp["p"] * 1.0
        # Flores claras espalhadas: cinco pétalas por célula, sem costura entre as faces.
        g = ruido(p, 26, 5)
        petala = rampa(np.abs(ruido(p, 17, 7) - .5), .07, .03) * rampa(g, .45, .6)
        img = misturar(img, [1, 1, .94], petala * .95)
        return misturar(img, [.25, .3, .28], rampa(ruido(p, 21, 11), .72, .80) * .7)
    faixa = pc.cano([pc.no_corpo(c, s * .085, c.jt["l-shoulder"][1] + .04 - k * .11, folga=.035) * [1 - k * .28, 1, 1] for s, k in ((1, 0), (1, 1), (1, 2), (-1, 2), (-1, 1), (-1, 0))], .005, 5)
    y = c.jt["l-shoulder"][1] - .21
    maq = pc.no_corpo(c, 0, y, folga=.05)
    pano = pc.calca(c, q + .06, .44, lambda y: np.interp(y, [.4, .85], [.112, .112]), .020, dobra=.010)
    return [pc.pele(c, pc.mostra(c, .72, perna=.47), pc.rosto("#d99a7a", "#5a4632", .08, .2, "#5a4632")), pc.olhos(c, "#4d6a7a"),
            pc.solta_no_corpo(c, pano, "camisa", pc.tronco(c, .82, 0, .02, (.07, .05)), q - .10, .022, florida, dobra=.012, liso=14, abre=.02),
            pano,
            pc.calcados(c, "#e9e6dc", faixa="#8f979f"), pc.cabelo(c, "careca"),
            pc.solta("alca", [faixa], pc.pesos_da_pele(c), "#1a1a1e"),
            pc.solta("maquina", [pc.bloco(maq, (.055, .036, .024)), pc.torno([(.022, 0), (.026, .004), (.026, .034), (.019, .036), (.017, .026)], 14, maq + [0, 0, .022], giro=rx(90))],
                     "peito", "#1d1e24", metal=True), pc.oculos(c)]


def rapaz():
    c = homem(head_oval=.4, head_rectangular=.4)
    q = quadril(c)

    def estampa(c, mp):
        img = pc.tecido(mp, .06)
        x, y = mp["p"][..., 0], mp["p"][..., 1] - c.jt["l-shoulder"][1] + .15
        frente = mp["n"][..., 2] > .15
        faixa = rampa(np.abs(y), .030, .027)
        img = misturar(img, [1, 1, 1], faixa * frente * (np.abs(x) < .15) * .9)
        return misturar(img, [.12, .12, .14], rampa(np.abs(np.abs(y) - .036), .004, .002) * .7)
    pano = pc.calca(c, q + .06, .036, lambda y: np.interp(y, [.03, .5, .85], [.096, .088, .096]), .014, dobra=.012)
    return [pc.pele(c, pc.mostra(c, .55), pc.rosto("#bf8a66", "#2b1d14", .12, .3)), pc.olhos(c, "#4a3322"),
            pc.solta_no_corpo(c, pano, "camiseta", pc.tronco(c, .66, 0, .015), q - .075, .017, estampa, dobra=.010),
            pano,
            pc.calcados(c, "#c8c4ba", faixa="#a3282c"), pc.cabelo(c, "topete")]


def skatista():
    c = homem(head_triangular=.6, head_fat_decr=.4, universal_male_young_averagemuscle_averageweight=0, universal_male_young_averagemuscle_minweight=.75)
    q = quadril(c)

    def moletom(c, mp):
        img = pc.tecido(mp, .08)
        p, frente = mp["p"], mp["n"][..., 2] > .1
        y = p[..., 1] - q - .09
        bolso = np.maximum(np.abs(p[..., 0]) - .105 - np.clip(-y, -.05, .05) * .5, np.abs(y) - .055)
        img = misturar(img, [.35, .35, .38], rampa(np.abs(bolso), .004, .0015) * frente)
        return misturar(img, [.62, .62, .66], rampa(p[..., 1], q - .035, q - .045) * .6)
    y = c.olho[1] + .040
    r = [np.interp(-y, -(k := co._perfil(c, a))[:, 1], k[:, 0]) + .012 for a in (0, 90, 180)]
    zc = c.centro[2] + (r[0] - r[2]) / 2
    gorro = pc.torno([(.97, -.016), (1.03, -.018), (1.05, .0), (1.04, .028), (1.0, .030), (.99, .06), (.88, .098), (.55, .122), (.02, .130)], 24, (0, y, zc), (r[1], (r[0] + r[2]) / 2))
    pano = pc.calca(c, q + .03, .38, lambda y: np.interp(y, [.35, .85], [.128, .118]), .024, dobra=.014, queda=.05)
    return [pc.pele(c, pc.mostra(c, 1.80, perna=.42), pc.rosto("#d2a07e", "#5b3a20", .1, .2)), pc.olhos(c, "#5b7f8c"),
            pc.solta_no_corpo(c, pano, "moletom", pc.tronco(c, 1.9, 0, -.005), q - .06, .027, moletom, dobra=.016, liso=16, abre=-.01),
            pano,
            pc.calcados(c, "#23242a", faixa="#e8e4da"), pc.solta("gorro", [gorro], "cabeca", np.clip(np.ones((32, 64, 3)) * (.78 + .22 * (np.arange(64) % 4 < 2))[None, :, None], 0, 1), CABELO, aspereza=.9),
            pc.cabelo(c, "curto", FIXO, "#4a3018")]


def executivo():
    c = homem(head_square=.4, head_rectangular=.5)
    q = quadril(c)
    ombro = c.jt["l-shoulder"][1]

    def paleto(c, mp):
        img = pc.tecido(mp, .05, "#e2e2e6")
        x, y, frente = np.abs(mp["p"][..., 0]), mp["p"][..., 1], mp["n"][..., 2] > .1
        # Lapela: uma faixa mais clara que segue o decote.
        borda = x - np.clip((y - (ombro - .24)) / .24, 0, 1) * .085
        img = misturar(img, [1, 1, 1], rampa(borda, .050, .046) * (y > ombro - .25) * frente * .55)
        img = misturar(img, [.3, .3, .33], rampa(np.abs(borda - .048), .0035, .0015) * (y > ombro - .25) * frente)
        img = misturar(img, [.3, .3, .33], rampa(x, .004, .0015) * (y < ombro - .24) * frente)
        for by in (ombro - .27, ombro - .37):
            img = misturar(img, [.12, .12, .14], rampa(np.hypot(mp["p"][..., 0] - .018, y - by), .010, .008) * frente)
        return img
    pano = pc.calca(c, q + .05, .040, reta(.092, .082), .013, dobra=.008)
    return [pc.pele(c, pc.mostra(c, 1.94), pc.rosto("#c8957a", "#3a2a20", .1, .3)), pc.olhos(c, "#4a4a42"),
            pc.casca(c, "camisa", pc.tronco(c, -1, q + .1, -.02), .012, branca, 256, marca=FIXO, finura=.12), pc.gola(c), pc.gravata(c, "#9c1f2a", .016),
            pc.solta_no_corpo(c, pano, "paleto", pc.tronco(c, 2.0, 0, .02, (.245, .095)), q - .13, .024, paleto, dobra=.008, liso=16, abre=.03),
            pano, pc.calcados(c, "#2a1812", liso=True), pc.cabelo(c, "curto"),
            pc.solta("pasta", [pc.bloco(c.jt["r-hand"] + [-.03, -.36, .02], (.045, .15, .21), macio=.2), pc.cano([c.jt["r-hand"] + x for x in ([-.03, -.21, -.05], [-.03, -.16, -.04], [-.03, -.16, .08], [-.03, -.21, .09])], .009, 6)],
                     "mao_D", "#3b2114", aspereza=.35)]


def senhor():
    c = pc.gordo(homem(head_oval=.7), .55)
    q = quadril(c)

    def colete(c, mp):
        img = pc.tecido(mp, .16)
        x, y = mp["p"][..., 0], mp["p"][..., 1]
        losango = (np.abs(((x / .075) + (y / .11)) % 1 - .5) < .055) | (np.abs(((x / .075) - (y / .11)) % 1 - .5) < .055)
        return misturar(img, [1, .96, .86], losango * (mp["n"][..., 2] > .1) * .7)
    y = c.olho[1] + .056
    r = [np.interp(-y, -(k := co._perfil(c, a))[:, 1], k[:, 0]) + .014 for a in (0, 90, 180)]
    zc = c.centro[2] + (r[0] - r[2]) / 2
    boina = pc.torno([(.96, -.004), (1.0, .0), (1.13, .018), (1.16, .034), (1.0, .056), (.5, .070), (.02, .073)], 22, (0, y, zc + .008), (r[1], (r[0] + r[2]) / 2), rx(6))
    return [pc.pele(c, pc.mostra(c, 1.86), pc.rosto("#d3a488", "#b9b3aa", .05, .15, "#b9b3aa")), pc.olhos(c, "#5b6f7c"),
            pc.casca(c, "camisa", pc.tronco(c, 1.93, q + .05, -.02), pc.por_dentro(c, q + .08, .014), lambda c, mp: pc.tecido(mp, .05, "#dfe4ea"), 384, marca=FIXO), pc.gola(c, "#dfe4ea"),
            pc.casca(c, "colete", pc.tronco(c, -1, q + .03, .02, (.14, .07)), .026, colete, 384, dobra=.008, liso=14),
            pc.calca(c, q + .09, .042, reta(.098, .086), .015, dobra=.010), pc.calcados(c, "#4a2f1c", liso=True), pc.cabelo(c, "careca", FIXO, "#cfcac2"),
            pc.solta("boina", [boina], "cabeca", "#5a5348", aspereza=.9), pc.oculos(c, "#2a2622", False)]


BOCA, SOMBRA = "#b3262e", "#6a5a7c"


def moca_vestido():
    c = moca(1.0)
    q = quadril(c)
    return [pc.pele(c, pc.mostra(c, .0, .11, perna=q - .22), pc.rosto("#dcaa8c", "#5a3a22", 0, 0, boca=BOCA, sombra=SOMBRA)), pc.olhos(c, "#4a7f8c"),
            pc.casca(c, "corpete", pc.tronco(c, -1, q + .06, .05, (.13, .11)), .008, pano_claro, 384, dobra=.003, liso=5),
            pc.saia(c, q + .13, q - .24, (.215, .185), lambda c, mp: pc.tecido(mp, .06), marca=CIMA, dobra=.008),
            pc.calcados(c, "#121115", liso=True, cano=.088), pc.cabelo(c, "longo")]


def moca_jeans():
    c = moca(.9, head_oval=.4)
    q = quadril(c)

    def listra(c, mp):
        img = pc.tecido(mp, .06)
        y = mp["p"][..., 1]
        return misturar(img, [1, 1, 1], rampa(np.abs((y / .062) % 1 - .5), .20, .17) * .82)
    y = c.olho[1]
    rabo = pc.cano([(0, y + .040, c.centro[2] - .098), (0, y + .042, c.centro[2] - .135), (.0, y - .02, c.centro[2] - .158), (0, y - .10, c.centro[2] - .150), (0, y - .17, c.centro[2] - .135)],
                   [.018, .030, .034, .026, .006], 10)
    return [pc.pele(c, pc.mostra(c, .30, .02), pc.rosto("#b57d5c", "#1f1510", 0, 0, boca="#a0424a", sombra="#5a3a3a")), pc.olhos(c, "#3a2618"),
            pc.casca(c, "blusa", pc.tronco(c, .40, q + .03, .03), .010, listra, 384, dobra=.005, liso=6),
            pc.calca(c, q + .075, .040, lambda y: np.interp(y, [.03, .30, .5, .85], [.104, .074, .072, .088]), .008, dobra=.006, queda=.0),
            pc.calcados(c, "#e8e2d8", faixa="#d05a8a"), pc.cabelo(c, "preso"), pc.solta("rabo", [rabo], "cabeca", "#d2d2d6", CABELO)]


def moca_mochila():
    c = moca(.9, head_triangular=.3)
    q = quadril(c)
    y = c.olho[1] + .085
    coques = [pc.bola(.034, (s * .060, y, c.centro[2] - .028), 12, 8) for s in (1, -1)]
    ombro = c.jt["l-shoulder"][1]
    cost = pc.no_corpo(c, 0, ombro - .16, False, .085)
    alcas = [pc.cano([pc.no_corpo(c, s * .085, ombro - .22, folga=.034), pc.no_corpo(c, s * .090, ombro - .14, folga=.036), pc.no_corpo(c, s * .090, ombro - .05, folga=.030), (s * .095, ombro + .064, -.02), pc.no_corpo(c, s * .085, ombro - .04, False, .03)], .014, 6) for s in (1, -1)]
    return [pc.pele(c, pc.mostra(c, 1.86), pc.rosto("#e0b090", "#5a3a22", 0, 0, boca="#c2505a", sombra="#5a4a6a")), pc.olhos(c, "#5a7a4a"),
            pc.casca(c, "blusa", pc.tronco(c, 1.93, q + .05, -.02), .009, pano_claro, 384, dobra=.005, liso=6),
            pc.calca(c, q + .085, .040, lambda y: np.interp(y, [.03, .25, .5, .85], [.118, .086, .078, .092]), .010, dobra=.007, queda=.0),
            pc.calcados(c, "#e2b21c", "#e2b21c", cano=.10), pc.cabelo(c, "preso"), pc.solta("coques", coques, "cabeca", "#d2d2d6", CABELO),
            pc.solta("mochila", [pc.bloco(cost, (.145, .19, .075), macio=.55), pc.bloco(cost + [0, -.075, -.075], (.105, .085, .028), macio=.5)], "peito", "#24329c", aspereza=.6),
            pc.solta("alcas", alcas, pc.pesos_da_pele(c), "#1c2670")]


def moca_saia():
    c = moca(.9, head_square=.2)
    q = quadril(c)

    def xadrez(c, mp):
        img = pc.tecido(mp, .08)
        a = np.arctan2(mp["p"][..., 0], mp["p"][..., 2]) * 5.5
        y = mp["p"][..., 1] / .055
        for k in (a, y):
            img = misturar(img, [.45, .45, .48], (np.abs(k % 1 - .5) < .17) * .55)
            img = misturar(img, [1, 1, 1], (np.abs(k % 1 - .08) < .03) * .7)
        return img
    return [pc.pele(c, pc.mostra(c, 1.80, .02, perna=q - .27), pc.rosto("#8a5a40", "#17100d", 0, 0, boca="#8a2f38", sombra="#4a2f3a")), pc.olhos(c, "#2a1a10"),
            pc.casca(c, "blusa", pc.tronco(c, -1, q + .06, .03), .008, lambda c, mp: pc.tecido(mp, .05, "#efece4"), 256, marca=FIXO, liso=6),
            pc.casca(c, "jaqueta", pc.tronco(c, 1.9, q + .07, .01, (.42, .085)), .022, lambda c, mp: pc.tecido(mp, .07), 512, dobra=.010, liso=8),
            pc.saia(c, q + .12, q - .30, (.25, .22), xadrez, pregas=1), pc.calcados(c, "#2a1712", bota=True), pc.cabelo(c, "chanel")]


def rainha():
    c = moca(1.0, head_oval=.6)
    q, ombro = quadril(c), c.jt["l-shoulder"][1]
    preto, ouro = cor("#121014"), cor("#b98f35")

    def brocado(mp):
        img = pc.ro.pano(mp, preto, cor("#34303a"), .08)
        g = ouro * (.72 + .55 * ruido(mp["p"], 150, 3))[..., None]
        return img, g

    def corpete(c, mp):
        img, g = brocado(mp)
        x, y = np.abs(mp["p"][..., 0]), mp["p"][..., 1]
        cruz = (x < .030) | (np.abs(y - ombro + .07) < .030) | (np.abs(y - q - .11) < .018)
        return misturar(img, g, cruz * (c.osso("quadril").max() > 0))

    def vestido(c, mp):
        img, g = brocado(mp)
        a = np.degrees(np.arctan2(mp["p"][..., 0], mp["p"][..., 2]))
        larg = 5 + 6 * rampa(mp["p"][..., 1], q, .1)
        faixa = np.minimum.reduce([np.abs(np.abs(a) - k) for k in (28, 90, 152)]) < larg
        return misturar(misturar(img, g, faixa), g, mp["p"][..., 1] < .13)

    def pintura(img, c, p, frente):
        x, y = np.abs(p[..., 0]), p[..., 1] - c.olho[1]
        return misturar(img, cor("#c2262a"), rampa(np.hypot(x - .046, y + .040), .012, .009) * frente * .8)
    y = c.olho[1] + .05
    touca = pc.torno([(.108, -.21), (.112, -.12), (.108, -.03), (.112, .04), (.100, .10), (.070, .16), (.030, .20), (.001, .21)], 24, (0, y, c.centro[2] - .022))
    chifres = [pc.cano([(s * .070, y + .07, c.centro[2]), (s * .125, y + .13, c.centro[2] + .01), (s * .150, y + .22, c.centro[2] + .03), (s * .110, y + .29, c.centro[2] + .07), (s * .055, y + .28, c.centro[2] + .11)],
                       [.040, .036, .028, .018, .004], 10) for s in (1, -1)]
    aro = pc.torno([(.116, -.012), (.124, 0), (.116, .012)], 24, (0, y + .035, c.centro[2] - .016))
    ruf = pc.torno([(.075, .0), (.20, .030), (.215, .038), (.20, .042), (.08, .030)], 28, (0, ombro + .045, c.jt["neck"][2]))
    # A touca abre na frente, para o rosto.
    v, f, uv = touca
    fica = [k for k, q4 in enumerate(f) if not (v[q4][:, 2].mean() > c.centro[2] + .045 and v[q4][:, 1].mean() < y + .03)]
    touca = (v, [f[k] for k in fica], [uv[k * 4 + i] for k in fica for i in range(4)])
    return [pc.pele(c, pc.mostra(c, 1.9), pc.rosto("#e2c8b4", "#1a1210", 0, 0, boca="#a81c22", sombra="#2a1f33", extras=[pintura])), pc.olhos(c, "#2a1a10"),
            pc.casca(c, "corpete", pc.tronco(c, 1.95, q + .08, .0), lambda v: .012 + .03 * rampa(np.abs(pc.posicao_no_braco(c, v) - 1.75), .3, .0), corpete, marca=FIXO, dobra=.004, liso=6),
            pc.saia(c, q + .15, .035, (.43, .40), vestido, marca=FIXO, folga=.026, dura=True, presa=.62, linhas=12, pregas=.6),
            pc.solta("touca", [touca], "cabeca", "#141216", aspereza=.6), pc.solta("chifres", [*chifres, aro], "cabeca", "#c9a24a", metal=True, aspereza=.3),
            pc.solta("gola", [ruf], "peito", "#a88434", aspereza=.5), pc.calcados(c, "#121115", liso=True)]


def rosquinha():
    c = homem(head_oval=.8)
    q = quadril(c)
    rosa = lambda c, mp, *_: pc.tecido(mp, .06, "#ff9ac4")
    n, k = 40, 18
    y0 = q + .16
    a, b = np.meshgrid(np.arange(n) * 2 * np.pi / n, np.arange(k) * 2 * np.pi / k)
    rr, rt = .44, .235
    onda = 1 + .012 * np.sin(a * 5) * np.cos(b)
    v = np.stack([(rr + rt * np.cos(b) * onda) * np.sin(a), y0 + rt * .86 * np.sin(b) * onda, (rr + rt * np.cos(b) * onda) * np.cos(a)], -1).reshape(-1, 3)
    f, uv = [], []
    for j in range(k):
        for i in range(n):
            f.append([j * n + i, j * n + (i + 1) % n, ((j + 1) % k) * n + (i + 1) % n, ((j + 1) % k) * n + i])
            uv += [(i / n, j / k), ((i + 1) / n, j / k), ((i + 1) / n, (j + 1) / k), (i / n, (j + 1) / k)]
    alt, larg = 256, 512
    gx, gy = np.meshgrid((np.arange(larg) + .5) / larg, (np.arange(alt) + .5) / alt)
    volta = np.stack([np.cos(gx * 6.283), np.sin(gx * 6.283), gy * 2], -1)
    massa = np.ones((alt, larg, 3)) * cor("#c98a45") * (.85 + .3 * ruido(volta, 12, 2))[..., None]
    beira = .035 * np.sin(gx * 6.283 * 9) + .03 * np.sin(gx * 6.283 * 5 + 1)
    cobre = (gy > .015 + beira * .6 - .06) & (gy < .53 + beira)
    img = misturar(massa, cor("#f2589c"), cobre)
    rnd = np.random.default_rng(3)
    for _ in range(210):  # granulado
        cx, cy, g = rnd.random(), rnd.uniform(.05, .46), rnd.uniform(0, np.pi)
        tinta = cor(rnd.choice(["#ffe14a", "#5ad0ff", "#ffffff", "#8ee06a", "#ff7a2a"]))
        dx, dy = (np.abs(gx - cx) if cx < 2 else 0) * 3.4, (gy - cy) * 1.45
        dx = np.where(gx < cx, -dx, dx)
        u, w = dx * np.cos(g) + dy * np.sin(g), -dx * np.sin(g) + dy * np.cos(g)
        img = misturar(img, tinta, (np.abs(u) < .040) & (np.abs(w) < .013))
    y = c.olho[1] + .115
    chapeu = []
    for j, (r, h) in enumerate([(.045, .0), (.075, .034), (.105, .040), (.130, .020), (.135, -.004), (.110, -.022), (.07, -.02), (.045, .0)]):
        chapeu.append((r, h))
    return [pc.pele(c, pc.mostra(c, 1.86), pc.rosto("#d8a486", "#5a3a22", 0, .3)), pc.olhos(c, "#4a7f8c"), pc.cabelo(c, "curto", FIXO, "#8c5a2c"),
            pc.casca(c, "malha", pc.tronco(c, 1.92, q - .04, .0), .010, rosa, 256, marca=FIXO, finura=.14), pc.calca(c, q + .09, .05, reta(.088, .074), .010, marca=FIXO, pintar=rosa, res=256),
            pc.calcados(c, "#f4f0e6", faixa="#f2589c"), pc.solta("rosca", [(v, f, uv)], "coluna", img, aspereza=.35),
            pc.solta("chapeu", [pc.torno(chapeu, 20, (0, y, c.centro[2]))], "cabeca", img[:128:1, ::2], aspereza=.35)]


def astronauta():
    c = homem()
    q, ombro = quadril(c), c.jt["l-shoulder"][1]

    def traje(c, mp):
        img = pc.tecido(mp, .05, "#e6e8ec")
        t = pc.posicao_no_braco(c, mp["p"].reshape(-1, 3)).reshape(mp["p"].shape[:2])
        for k in (.55, 1.0, 1.45):
            img = misturar(img, cor("#8e939c"), rampa(np.abs(t - k), .05, .03) * .8)
        img = misturar(img, cor("#d0342a"), rampa(np.abs(t - .3), .06, .05))
        return misturar(img, cor("#2a4a9c"), rampa(np.abs(mp["p"][..., 1] - q - .10), .018, .014))
    y = c.olho[1] + .012
    casco = pc.bola(.175, (0, y, c.centro[2] + .012), 22, 14)
    v, f, uv = casco
    # O visor é a parte da frente do casco, um pouco para fora.
    vis = [k for k, a in enumerate(f) if v[a][:, 2].mean() > c.centro[2] + .085 and abs(v[a][:, 1].mean() - y - .005) < .095]
    visor = ((v - [0, y, c.centro[2]]) * 1.022 + [0, y, c.centro[2]], [f[k] for k in vis], [uv[k * 4 + i] for k in vis for i in range(4)])
    colar = pc.torno([(.13, -.03), (.165, -.02), (.170, .01), (.15, .03)], 24, (0, ombro + .055, c.jt["neck"][2]))
    cost = pc.no_corpo(c, 0, ombro - .15, False, .15)
    frente = pc.no_corpo(c, 0, ombro - .20, folga=.075)
    luzes = [pc.bola(.012, frente + [x, .02, .032], 8, 5) for x in (-.05, -.015)]
    return [pc.pele(c, pc.mostra(c, None) & (c.v[:, 1] > c.olho[1] - .12), pc.rosto("#c8957a", "#2b1d14", 0, .5), 256), pc.olhos(c, "#4a3322"),
            pc.casca(c, "traje", pc.tronco(c, 2.0, q + .0, -.02), .045, traje, marca=FIXO, dobra=.022, liso=24),
            pc.casca(c, "luvas", c._soma("mao") > .5, .014, lambda c, mp: pc.tecido(mp, .05, "#c9ccd2"), 128, marca=FIXO, finura=.12, liso=3),
            pc.calca(c, q + .07, .06, lambda y: np.interp(y, [.05, .3, .5, .85], [.105, .125, .118, .130]), .034, marca=FIXO, dobra=.020, pintar=lambda c, mp, ci, ba: pc.tecido(mp, .05, "#e6e8ec")),
            pc.calcados(c, "#c9ccd2", "#5a5e66", bota=True), pc.solta("casco", [casco, colar], "cabeca", "#eef0f4", aspereza=.3),
            pc.solta("visor", [visor], "cabeca", "#c98f1e", metal=True, aspereza=.1),
            pc.solta("mochila", [pc.bloco(cost, (.20, .27, .11), macio=.35)], "peito", "#d6d9df", aspereza=.5), pc.solta("painel", [pc.bloco(frente, (.10, .07, .035))], "peito", "#9aa0aa", aspereza=.5),
            pc.solta("luzes", luzes, "peito", "#ff3a20")]


def seguranca():
    c = pc.gordo(homem(head_square=.9), .2)
    q, ombro = quadril(c), c.jt["l-shoulder"][1]
    azul = cor("#171b2c")

    def farda(c, mp):
        img = pc.ro.pano(mp, azul, cor("#35405f"), .06)
        x, y, frente = mp["p"][..., 0], mp["p"][..., 1], mp["n"][..., 2] > .15
        for s in (1, -1):
            bolso = np.maximum(np.abs(x - s * .085) - .042, np.abs(y - ombro + .14) - .050)
            img = misturar(img, azul * .35, rampa(np.abs(bolso), .0030, .0012) * frente)
        img = misturar(img, azul * .35, rampa(np.abs(np.abs(x) - .018), .0022, .001) * frente)
        t = pc.posicao_no_braco(c, mp["p"].reshape(-1, 3)).reshape(x.shape)
        return misturar(img, cor("#c9a53a"), rampa(np.abs(t - .26), .07, .06) * (mp["n"][..., 0] * np.sign(x) > .55))
    peito = pc.no_corpo(c, .085, ombro - .075, folga=.030)
    lado = [pc.bloco((s * .19, q + .02, .02), (.026, .055, .035)) for s in (1, -1)]
    cassetete = pc.cano([(.205, q + .04, -.05), (.215, q - .32, -.07)], .015, 8)
    return [pc.pele(c, pc.mostra(c, 1.88), pc.rosto("#b98468", "#1a1210", .22, .3)), pc.olhos(c, "#2a1a10"),
            pc.casca(c, "farda", pc.tronco(c, 1.94, q + .04, -.02), pc.por_dentro(c, q + .075, .018), farda, marca=FIXO, dobra=.010), pc.gola(c, "#171b2c"), pc.gravata(c, "#0c0d14"),
            pc.calca(c, q + .085, .040, reta(.092, .084), .013, marca=FIXO, pintar=lambda c, mp, ci, ba: pc.tecido(mp, .06, "#1c2136")),
            pc.cinto(c, q + .070, "#0d0c0f", "#d0d3da", .026, .027), pc.solta("coldre", [*lado, cassetete], "quadril", "#0f0e12", aspereza=.35), pc.calcados(c, "#0f0e12", liso=True),
            pc.cabelo(c, "raspado", FIXO, "#1a1410"), pc.bone(c, "#171b2c", .062, emblema="#e0bd4a", alto=.085, copa=1.14), pc.oculos(c),
            pc.solta("distintivo", [pc.bola(.026, peito, 6, 5, (1, 1.25, .3))], pc.pesos_da_pele(c), "#e0bd4a", metal=True, aspereza=.2)]


def tecnico():
    c = homem(head_rectangular=.4, head_fat_decr=.2)
    q, ombro = quadril(c), c.jt["l-shoulder"][1]

    def equipe(c, mp):
        img = pc.tecido(mp, .06)
        x, y = np.abs(mp["p"][..., 0]), mp["p"][..., 1] - ombro + .10
        letras = (np.abs(y) < .024) & (x < .085) & ((mp["p"][..., 0] / .034) % 1 > .18)
        return misturar(img, [1, 1, .9], letras * (mp["n"][..., 2] < -.3) * .9)
    y = c.olho[1]
    fone = [pc.torno([(.012, -.012), (.034, -.010), (.036, .010), (.012, .014)], 14, (s * .088, y - .012, c.centro[2] - .012), giro=rz(90)) for s in (1, -1)]
    fone.append(pc.cano([(np.cos(a) * .096, y - .01 + np.sin(a) * .148, c.centro[2] - .012) for a in np.linspace(.1, np.pi - .1, 11)], .008, 6))
    fone.append(pc.cano([(.088, y - .02, c.centro[2]), (.080, y - .058, c.centro[2] + .055), (.045, y - .074, c.centro[2] + .100)], .004, 5))
    pano = pc.calca(c, q + .065, .038, lambda y: np.interp(y, [.03, .5, .85], [.094, .088, .096]), .014, dobra=.012)
    return [pc.pele(c, pc.mostra(c, .60), pc.rosto("#cf9c7c", "#3a2618", .25, .3)), pc.olhos(c, "#4d6a7a"),
            pc.solta_no_corpo(c, pano, "camiseta", pc.tronco(c, .70, 0, .015), q - .07, .017, equipe, dobra=.010),
            pano, pc.calcados(c, "#8a7a5a", faixa="#d8d0b8"), pc.cabelo(c, "curto"),
            pc.solta("fone", fone, "cabeca", "#15151a", aspereza=.4), pc.solta("radio", [pc.bloco((.17, q + .03, -.06), (.022, .055, .018)), pc.cano([(.17, q + .08, -.06), (.17, q + .16, -.06)], .004, 5)], "quadril", "#101014")]


def cozinheiro():
    c = pc.gordo(homem(head_oval=.5), .9)
    q, ombro = quadril(c), c.jt["l-shoulder"][1]

    def dolma(c, mp):
        img = pc.tecido(mp, .05, "#f3f2ee")
        x, y, frente = mp["p"][..., 0], mp["p"][..., 1], mp["n"][..., 2] > .1
        img = misturar(img, cor("#b0b0b6"), rampa(np.abs(x + .07), .003, .0012) * frente)
        for bx in (-.045, .045):
            for by in np.arange(ombro - .32, ombro - .02, .075):
                img = misturar(img, cor("#23232a"), rampa(np.hypot(x - bx, y - by), .0085, .007) * frente)
        return img

    def xadrez(c, mp, ci, ba):
        img = pc.tecido(mp, .05, "#e6e6ea")
        a, y = np.arctan2(mp["n"][..., 0], mp["n"][..., 2]) * 4, mp["p"][..., 1] / .045
        return misturar(img, cor("#24242c"), ((np.floor(a) + np.floor(y)) % 2 == 0) * .85)
    y = c.olho[1] + .055
    toque = pc.torno([(.098, -.005), (.106, 0), (.106, .075), (.112, .085), (.155, .125), (.165, .165), (.140, .205), (.08, .222), (.002, .226)], 26, (0, y, c.centro[2]))
    v = toque[0]
    v[:, [0, 2]] *= (1 + .035 * np.sin(np.arctan2(v[:, 0], v[:, 2]) * 13) * rampa(v[:, 1], y + .08, y + .13))[:, None]

    def bigode(img, c, p, frente):
        x, yy = np.abs(p[..., 0]), p[..., 1] - c.olho[1]
        return misturar(img, cor("#241510"), rampa(np.abs(yy + .054 - x * .10), .0095 * 1, .006) * (x < .042) * frente)
    pano = pc.calca(c, q + .06, .042, reta(.108, .102), .018, marca=FIXO, pintar=xadrez)
    return [pc.pele(c, pc.mostra(c, 1.80), pc.rosto("#d9a284", "#241510", .06, .3, extras=[bigode])), pc.olhos(c, "#3a2618"),
            pc.solta_no_corpo(c, pano, "dolma", pc.tronco(c, 1.88, 0, -.005), q - .12, .024, dolma, marca=FIXO, dobra=.011, liso=14), pano,
            pc.calcados(c, "#17161a", liso=True), pc.cabelo(c, "raspado", FIXO, "#241510"), pc.solta("toque", [toque], "cabeca", "#f6f5f1", aspereza=.9),
            pc.saia(c, q + .10, q - .34, (.26, .25), lambda c, mp: pc.tecido(mp, .05, "#ecebe6"), marca=FIXO, folga=.03, res=(256, 128), calca=pano),
            pc.solta("lenco", [pc.torno([(.066, -.02), (.088, -.012), (.090, .012), (.070, .022)], 18, (0, ombro + .062, c.jt["neck"][2] + .006))], "pescoco", "#c2262a", aspereza=.8)]


def cavaleiro():
    c = homem(torso_vshape_incr=.4)
    q, ombro = quadril(c), c.jt["l-shoulder"][1]
    aco = cor("#8d95a3")

    def placa(c, mp, *_):
        p, n = mp["p"], mp["n"]
        img = np.ones(p.shape) * aco * (.75 + .5 * ruido(p * [1, .3, 1], 14, 3))[..., None]
        img = misturar(img, [1, 1, 1], rampa(n[..., 1], .1, .8) * .35)
        img = misturar(img, aco * .28, rampa(mp["ao"], .75, .3) * .8)
        linhas = np.minimum(np.abs((p[..., 1] / .072) % 1 - .5) * .072, np.abs(p[..., 0]) + .0008)
        braco = pc.posicao_no_braco(c, p.reshape(-1, 3)).reshape(p.shape[:2])
        linhas = np.where(braco > .05, np.abs((braco / .22) % 1 - .5) * .055, linhas)
        img = misturar(img, aco * .22, rampa(linhas, .0045, .0018) * .9)
        return misturar(img, cor("#c9a24a"), rampa(np.abs(p[..., 1] - ombro + .02 + np.abs(p[..., 0]) * .2), .010, .007) * (braco < 0) * .9)
    y = c.olho[1]
    z = c.centro[2]
    elmo = pc.torno([(.085, -.19), (.112, -.15), (.120, -.05), (.122, .03), (.112, .09), (.075, .145), (.02, .172), (.001, .174)], 22, (0, y, z))
    bico = pc.torno([(.001, .115), (.045, .055), (.105, .0), (.124, -.02)][::-1], 14, (0, y - .005, z + .055), (.80, .62), rx(90))
    fendas = [pc.bloco((s * .040, y + .022, z + .118), (.026, .0045, .012), macio=.1) for s in (1, -1)]
    pluma = pc.cano([(0, y + .165, z), (0, y + .235, z - .03), (0, y + .255, z - .10), (0, y + .20, z - .17), (0, y + .09, z - .20)], [.012, .030, .042, .040, .010], 9)
    ombreiras = [pc.bola(.088, c.jt[f"{l}-shoulder"] + [s * .012, .022, 0], 14, 9, (1.05, .85, 1.1)) for l, s in (("l", 1), ("r", -1))]
    lista = [pc.casca(c, "couraca", pc.tronco(c, 2.0, q + .04, -.02), .024, placa, marca=FIXO, dobra=.0, liso=14), pc.casca(c, "manoplas", c._soma("mao") > .5, .010, placa, 128, marca=FIXO, finura=.12, liso=2, dobra=0),
             pc.calca(c, q + .08, .05, lambda y: np.interp(y, [.05, .12, .3, .48, .52, .85], [.090, .064, .078, .090, .094, .106]), .018, marca=FIXO, pintar=placa, dobra=.0),
             pc.calcados(c, "#8d95a3", "#5a606c", liso=True), pc.saia(c, q + .10, q - .15, (.25, .23), placa, marca=FIXO, folga=.03, res=(256, 128)),
             pc.solta("elmo", [elmo, bico], "cabeca", "#9aa2b0", metal=True, aspereza=.25), pc.solta("fendas", fendas, "cabeca", "#050507"), pc.solta("pluma", [pluma], "cabeca", "#b31c22", aspereza=.9)]
    for s, l in ((0, "E"), (1, "D")):
        lista.append(pc.solta(f"ombreira_{l}", [ombreiras[s]], f"braco_{l}", "#9aa2b0", metal=True, aspereza=.25))
    for p in lista[:5]:
        p.brilha = True
    return lista


PESSOAS = {f.__name__: f for f in (agente1, agente2, agente3, turista, rapaz, skatista, executivo, senhor, moca_vestido, moca_jeans, moca_mochila,
                                   moca_saia, rainha, rosquinha, astronauta, seguranca, tecnico, cozinheiro, cavaleiro)}

if __name__ == "__main__":
    pedidos = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for x in pedidos or PESSOAS:
        t = time.time()
        gerar_pessoa(x)
        print(f"{x}: {time.time() - t:.1f}s", flush=True)
