"""Kit do estúdio: galpões, portaria, equipamento de filmagem e os quatro cenários, em public/modelos/estudio/kit.glb.

    blender --background --factory-startup --python blender/estudio/kit.py

Origem no chão. O que encosta numa parede (galpão, bancada, fogão, geladeira, prateleira) olha para +X; equipamento,
armário, baú e armadura, para +Z; cavaletes, busto e painel, para -Z, de onde o jogador vem. Os materiais liso, brilho,
metal, janela, tijolo e reboco saem sem textura: o jogo usa os do kit da rua.
"""
import sys
from pathlib import Path

import bpy
import numpy as np

AQUI = Path(__file__).parent
sys.path[:0] = [str(AQUI), str(AQUI.parent / "calcada"), str(AQUI.parent / "personagens")]
import texturas  # noqa: E402
from obra import Obra, cor, exportar, giro, material, misturar, ruido  # noqa: E402

SAIDA = AQUI.parents[1] / "public" / "modelos" / "estudio" / "kit.glb"
OBRAS = []
PRETO, GRAFITE, CROMO, BRANCO = "#17171b", "#2c2d33", "#c4c8d2", "#e8e7ea"
CARVALHO, ESCURO, LARANJA = "#9a6236", "#4a3222", "#c06a24"
LUZ, VERMELHO, VERDE = "#fff3d6", "#ff2412", "#46ff86"
DEITADO, DE_LADO = giro(x=90), giro(z=-90)


class Peca(Obra):
    """A folha de placas daqui é outra: o material tem nome próprio, para não se confundir com o da rua."""

    def placa(self, centro, larg, alt, nome, frente=(1, 0, 0), mat="placa", c="#ffffff", cima=(0, 1, 0)):
        super().placa(centro, larg, alt, nome, frente, mat, c, cima)


def obra(nome, chao=True):
    o = Peca(nome, chao)
    OBRAS.append(o)
    return o


def parafuso(o, x, y, z, tom=CROMO, r=.02):
    o.torno([(r, 0), (r * .8, r * .6), (.001, r * .7)], (x, y, z), tom, "metal", n=6)


# ---------------------------------------------------------------- equipamento

def tripe(o, alto, r=.42, tom=PRETO, mat="metal", x=0, z=0, grosso=.022, vira=0):
    o.torno([(grosso * 1.5, alto * .45), (grosso * 1.5, alto), (.06, alto), (.06, alto + .04)], (x, 0, z), tom, mat, n=8)
    for k in range(3):
        a = np.radians(vira + k * 120)
        s, c = np.sin(a), np.cos(a)
        o.cano([(x + s * .04, alto * .93, z + c * .04), (x + s * r * .55, alto * .46, z + c * r * .55), (x + s * r, .03, z + c * r)], [grosso, grosso * .9, grosso * .7], tom, mat, n=6)
        o.cano([(x, alto * .47, z), (x + s * r * .56, alto * .45, z + c * r * .56)], grosso * .45, tom, mat, n=4)
        o.caixa((x + s * r, .02, z + c * r), (.03, .02, .03), "#101012")


def camera(o, y, z=0.0, s=1.0):
    """Câmera de cinema com dois rolos e quebra-luz, olhando para +Z."""
    o.caixa((0, y + .16 * s, z), (.10 * s, .16 * s, .22 * s), "#24252b", "brilho")
    o.caixa((.112 * s, y + .17 * s, z - .02), (.014 * s, .11 * s, .15 * s), "#3a3b44", "metal")
    for q in (-.15, .17):
        o.torno([(.001, -.055), (.19, -.055), (.205, -.04), (.205, .04), (.19, .055), (.001, .055)], (0, y + .50 * s, z + q * s), "#202127", "brilho", n=18, g=DE_LADO)
        o.torno([(.001, .058), (.05, .058), (.05, .075), (.001, .075)], (0, y + .50 * s, z + q * s), CROMO, "metal", n=10, g=DE_LADO)
    o.torno([(.055, 0), (.065, .06), (.065, .14), (.08, .15), (.08, .20)], (0, y + .17 * s, z + .20 * s), "#111114", "brilho", n=14, g=DEITADO)
    a, b, z0, z1 = .10 * s, .20 * s, z + .38 * s, z + .58 * s
    ce = y + .17 * s
    fundo = [(-a, ce - a, z0), (a, ce - a, z0), (a, ce + a, z0), (-a, ce + a, z0)]
    boca = [(-b, ce - b * .8, z1), (b, ce - b * .8, z1), (b, ce + b * .8, z1), (-b, ce + b * .8, z1)]
    for k in range(4):
        j = (k + 1) % 4
        o.face([fundo[j], fundo[k], boca[k], boca[j]], "#0d0d10")
        o.face([fundo[k], fundo[j], boca[j], boca[k]], "#1a1a1f")
    o.face(fundo, "#050507")
    o.cano([(-.12 * s, y + .22 * s, z - .05 * s), (-.20 * s, y + .24 * s, z - .10 * s), (-.20 * s, y + .24 * s, z - .34 * s)], .022 * s, "#15151a", "brilho", n=8)
    o.cano([(.02 * s, y + .02 * s, z - .2 * s), (.06 * s, y - .10 * s, z - .5 * s)], .012, "#101012", n=5)


def holofote(o, y, r=.34, comp=.46, inclina=16, x=0, z=0, aceso=True, abas=True):
    """Corpo de refletor redondo com lente, aletas e abas, olhando para +Z e para baixo."""
    g = giro(x=90 + inclina)
    c = np.array([x, y, z])
    o.torno([(.001, -comp * .5), (r * .6, -comp * .5), (r * .9, -comp * .36), (r, -comp * .2), (r, comp * .42), (r * 1.06, comp * .44), (r * 1.06, comp * .5), (r * .90, comp * .5), (r * .88, comp * .40)],
            c, "#2b2d36", "brilho", n=20, g=g)
    for k in range(5):
        h = -comp * .30 + k * comp * .13
        o.torno([(r * .98, h), (r * 1.07, h + .004), (r * 1.07, h + .018), (r * .98, h + .022)], c, "#1a1b22", "metal", n=20, g=g)
    lente = [(rr, comp * (.40 + .06 * (1 - rr / r))) for rr in (r * .89, r * .6, r * .3, .001)]
    o.torno(lente, c, [cor(LUZ), cor("#ffffff"), cor("#ffffff"), cor("#ffffff")] if aceso else "#39424f", "luz" if aceso else "janela", n=20, g=g)
    if abas:
        for k in range(4):
            q = g @ giro(y=k * 90)
            base, fora = r * 1.02, r * 1.55
            p = np.array([(-r * .7, comp * .5, base), (r * .7, comp * .5, base), (r * .9, comp * .5 + r * .75, fora), (-r * .9, comp * .5 + r * .75, fora)]) @ q.T + c
            o.face(p, "#131318"), o.face(p[::-1], "#26262e")
    for s in (1, -1):  # garfo
        o.cano([(x + s * r * 1.10, y, z), (x + s * r * 1.12, y - r * .9, z), (x, y - r * 1.35, z)], .018, "#15151a", "metal", n=5)


def equipamento():
    o = obra("camera_tripe")
    tripe(o, 1.12, .46)
    o.caixa((0, 1.17, 0), (.09, .03, .12), GRAFITE, "metal")
    camera(o, 1.20)

    o = obra("holofote")
    tripe(o, 1.62, .50, "#1c1c22")
    holofote(o, 2.10)
    o.cano([(-.02, 1.5, -.05), (-.16, .8, -.2), (-.1, .05, -.42), (.3, .02, -.9), (-.2, .02, -1.5)], .014, "#0e0e10", n=5)

    o = obra("refletor_grande")  # arco voltaico de aletas, com a lente a 2,5 m
    tripe(o, 1.95, .56, "#1a1a20", grosso=.032)
    holofote(o, 2.52, .44, .66, 14)
    for k in range(9):  # aletas fundas atrás
        o.torno([(.47, -.012), (.53, -.012), (.53, .012), (.47, .012)], np.array([0, 2.52, 0]) + giro(x=104) @ np.array([0, -.28 + k * .055, 0]), "#5a6076", "metal", n=22, g=giro(x=104))
    o.caixa((0, 2.98, -.04), (.10, .06, .22), "#4a5064", "metal"), o.caixa((.30, .12, -.30), (.20, .12, .15), "#3f8a94", "brilho")
    o.cano([(.04, 1.9, -.1), (.22, 1.0, -.25), (.30, .24, -.30), (.1, .02, -.9), (-.3, .02, -1.6)], .018, "#0e0e10", n=5)

    o = obra("bandeira")  # pano preto no tripé, para cortar luz
    tripe(o, 1.35, .46, "#c8cad2", "brilho", grosso=.022)
    o.cano([(-.10, 1.40, 0), (.62, 2.32, 0)], .014, "#c8cad2", "metal", n=6)
    o.caixa((.12, 1.78, .02), (.56, .60, .012), "#08080a")
    for y in (1.17, 2.39):
        o.caixa((.12, y, .02), (.58, .012, .016), "#b8bac2", "metal")

    o = obra("escada")  # de abrir, 2,2 m
    for s in (1, -1):
        o.cano([(s * .30, .02, .48), (s * .21, 2.2, .02)], .026, "#c8a02a", "brilho", n=6), o.cano([(s * .30, .02, -.48), (s * .21, 2.2, -.02)], .022, "#8a8c94", "metal", n=6)
        o.cano([(s * .27, .9, .30), (s * .27, .9, -.30)], .010, "#5a5c64", "metal", n=4)
    for k in range(7):
        t = (k + 1) / 8
        o.caixa((0, 2.2 * t, .48 - .46 * t), (.30 - .09 * t, .016, .055), "#b8902a", "brilho")
    for t in (.25, .55, .85):
        o.caixa((0, 2.2 * t, -.48 + .46 * t), (.30 - .09 * t, .014, .02), "#8a8c94", "metal")
    o.caixa((0, 2.22, 0), (.24, .02, .12), "#c8a02a", "brilho")

    o = obra("refletor")  # tripé branco com travessa, como os do palco escuro
    tripe(o, 1.95, .50, "#d8dae2", "brilho", grosso=.026)
    o.cano([(-.62, 2.05, 0), (.62, 2.05, 0)], .02, "#c8cad2", "metal", n=6)
    o.caixa((0, 1.70, .03), (.05, .16, .04), "#1a1a1f")
    for x in (-.42, .42):
        o.caixa((x, 2.05, .10), (.15, .11, .07), "#24252c", "brilho", giro(x=14))
        o.caixa((x, 2.03, .175), (.125, .085, .004), "#ffffff", "luz", giro(x=14))

    o = obra("pendente", False)  # lâmpada de grua; a origem é o teto
    o.cano([(0, 0, 0), (0, -.55, 0)], .02, "#101014", "metal", n=5)
    holofote(o, -1.0, .26, .40, 52)

    o = obra("caixa_grande")
    caixote(o, .95, 1.8)

    o = obra("cadeira")  # de diretor
    for x in (-.27, .27):
        o.cano([(x, .02, -.24), (x, .56, .24)], .018, CARVALHO, n=5), o.cano([(x, .02, .24), (x, .56, -.24)], .018, CARVALHO, n=5)
        o.caixa((x, .02, 0), (.02, .02, .28), CARVALHO), o.caixa((x, .70, 0), (.035, .015, .26), CARVALHO)
        o.caixa((x, .75, -.22), (.018, .23, .018), CARVALHO), o.caixa((x, .60, .22), (.014, .10, .014), CARVALHO)
    o.caixa((0, .50, 0), (.27, .012, .22), PRETO), o.caixa((0, .88, -.235), (.29, .10, .010), PRETO)

    o = obra("carretel")  # rolo de cabo no chão, com sobra
    a = np.linspace(0, 5 * 2 * np.pi, 170)
    o.cano(np.stack([(.30 + .012 * a / 6) * np.cos(a), .03 + .02 * np.abs(np.sin(a * .7)), (.30 + .012 * a / 6) * np.sin(a)], 1), .016, "#b01a16", n=5)

    o = obra("cabos", False)  # 6 m de fios em Z
    z = np.linspace(-3, 3, 90)
    for k, (t, d, f) in enumerate((("#c01c16", .34, 1.02), ("#141416", .30, .78), ("#141416", .26, 1.27))):
        # Duas ondas largas de passo diferente: o fio serpenteia sem repetir o desenho.
        x = d * np.sin(z * f + k * 2.1) + .11 * np.sin(z * f * 2.3 + k * 1.3) + (k - 1) * .17
        fio = np.stack([x, np.full(90, .014 + .009 * k), z + .06 * np.sin(z * 2 + k)], 1)
        o.cano(fio, .013, t, n=5)
        for ponta, antes in ((fio[0], fio[2]), (fio[-1], fio[-3])):
            o.cano([ponta, ponta + (ponta - antes) / np.linalg.norm(ponta - antes) * .11], .026, "#101012", "metal", n=8)

    o = obra("claquete")
    g = giro(x=-12)
    o.caixa((0, .22, 0), (.17, .10, .008), "#121216", g=g), o.placa((0, .22, .012), .33, .19, "claquete", (0, .2, 1))
    o.caixa((0, .37, .01), (.17, .02, .010), "#f0f0ea", g=giro(z=14))

    o = obra("gravando", False)  # luz vermelha de gravação, na parede, virada para +X
    o.caixa((.05, 0, 0), (.05, .30, .24), "#26161a"), o.torno([(.17, 0), (.17, .12), (.14, .22), (.07, .28), (.001, .29)], (.08, .08, 0), [cor("#ff3a1c"), cor("#ff3a1c"), cor("#ff6a40"), cor("#ff8a60"), cor("#ffa080")], "luz", n=14, g=giro(z=-60))
    for k in range(3):
        a = np.radians(k * 60)
        o.cano([(.12 + .26 * np.cos(t) * np.sin(np.pi / 3), .08 + .24 * np.sin(t) * np.cos(a), .24 * np.sin(t) * np.sin(a)) for t in np.linspace(-np.pi / 2, np.pi / 2, 7)], .010, "#1a1014", "metal", n=4)
    o.placa((.105, -.42, 0), .9, .40, "quieto", (1, 0, 0), "placa_luz"), o.caixa((.05, -.42, 0), (.05, .23, .48), "#1a0c0c")

    o = obra("trilhos")  # 6 m em X
    for z in (-.34, .34):
        o.caixa((0, .06, z), (3, .018, .018), CROMO, "metal")
    for x in np.arange(-2.6, 3, 1.04):
        o.caixa((x, .022, 0), (.06, .022, .46), "#6a5036", "madeira")

    o = obra("camera_trilho")
    o.caixa((0, .24, 0), (.98, .05, .52), GRAFITE, "brilho")
    for x in (-.72, .72):
        for z in (-.34, .34):
            o.torno([(.001, -.03), (.10, -.03), (.10, .03), (.001, .03)], (x, .13, z), "#101013", "brilho", n=12, g=DEITADO)
    o.torno([(.14, .28), (.11, .34), (.09, .95), (.13, 1.0), (.13, 1.05)], (0, 0, 0), "#3a3c46", "brilho", n=14)
    camera(o, 1.08, 0, 1.15)
    o.cano([(-.9, .28, -.45), (-.9, 1.0, -.45), (-.9, 1.0, .45), (-.9, .28, .45)], .022, CROMO, "metal", n=6)
    o.torno([(.17, .29), (.18, .60), (.02, .62)], (.62, 0, 0), "#1a1a1e", n=12)


def caixote(o, m, alto):
    """Engradado de ripas com moldura e diagonal."""
    h = alto / 2
    o.caixa((0, h, 0), (m - .05, h - .04, m - .05), "#a0662e", "madeira", topo="#b87a3c", escala=.8)
    for s in (1, -1):
        for g in (giro(), giro(y=90)):
            f = lambda c, meia, q=None: o.caixa(g @ np.array(c, float), meia, "#c07a34", "madeira", g if q is None else g @ q, escala=.8)  # noqa: E731
            f((0, .10, s * (m - .035)), (m, .10, .035)), f((0, alto - .10, s * (m - .035)), (m, .10, .035))
            f((-(m - .10), h, s * (m - .03)), (.10, h - .2, .034)), f(((m - .10), h, s * (m - .03)), (.10, h - .2, .034))
            f((0, h, s * (m - .045)), (.08, np.hypot(m - .2, h - .2), .028), giro(z=s * np.degrees(np.arctan2(m - .2, h - .2))))
    o.placa((0, h * 1.25, -(m + .004)), .8, .4, "fragil", (0, 0, -1))


# ---------------------------------------------------------------- pátio

def listras(o, x0, x1, y0, y1, z, frente, passo=.42):
    """Faixas inclinadas amarelas e pretas numa placa de frente para ±Z."""
    n = int(np.ceil((x1 - x0) / passo)) + 2
    inclina = (y1 - y0) * .8
    for k in range(-2, n):
        a, b = x0 + k * passo, x0 + (k + 1) * passo
        q = [(np.clip(x, x0, x1), y, z) for x, y in ((a, y0), (b, y0), (b + inclina, y1), (a + inclina, y1))]
        q = [p for i, p in enumerate(q) if p[0] != q[i - 1][0] or p[1] != q[i - 1][1]]  # na ponta vira triângulo
        if len(q) < 3 or q[-1][0] == q[0][0] == q[1][0]:
            continue
        o.face(q if frente > 0 else q[::-1], "#e8dc14" if k % 2 else "#141416", "brilho")


def patio():
    o = obra("pilar")
    o.caixa((0, 1.6, 0), (.92, 1.6, .92), "#b4553a", "tijolo", escala=.5, sem="y")
    o.caixa((0, .14, 0), (1.0, .14, 1.0), "#8a4030", "tijolo", escala=.5)
    o.caixa((0, 3.24, 0), (1.04, .07, 1.04), "#a89a8c", "reboco"), o.caixa((0, 3.38, 0), (.80, .08, .80), "#b4553a", "tijolo", escala=.5)
    t = np.linspace(-1.25, np.pi / 2, 12)
    o.torno([(max(.52 * np.cos(a), .001), 3.95 + .52 * np.sin(a)) for a in t], (0, 0, 0), "#d4d2cc", "reboco", n=22)
    o.placa((0, 1.95, -.945), 1.15, .86, "particular", (0, 0, -1)), o.caixa((0, 1.95, -.93), (.585, .44, .012), "#c8c4ba")

    o = obra("guarita")
    c, e = "#8f9198", "#a9abb0"
    o.caixa((0, .5, 0), (1.15, .5, 1.35), c, "chapa")
    o.caixa((1.05, 1.65, 0), (.1, 1.0, 1.35), c, "chapa")
    for x in (-1.07, 1.07):
        for z in (-1.27, 1.27):
            o.caixa((x, 1.65, z), (.08, 1.0, .08), e)
    o.caixa((0, 2.52, 0), (1.15, .13, 1.35), c, "chapa"), o.caixa((0, 2.76, 0), (1.55, .11, 1.75), "#5c5e66", topo="#74767e"), o.caixa((0, 2.90, 0), (1.35, .04, 1.55), "#4a4c54")
    o.caixa((0, 1.72, -1.30), (.96, .67, .015), "#1c2430", "janela"), o.caixa((0, 1.72, 1.30), (.96, .67, .015), "#1c2430", "janela")
    o.caixa((-1.10, 1.72, .60), (.015, .67, .60), "#1c2430", "janela"), o.caixa((-1.12, 1.36, -.62), (.03, .98, .52), "#3a3c44"), o.caixa((-1.155, 1.8, -.62), (.01, .42, .38), "#1c2430", "janela")
    o.caixa((-1.25, 1.03, .60), (.22, .03, .60), e), o.placa((0, 2.52, -1.355), .6, .20, "saida", (0, 0, -1))

    o = obra("cancela")  # a vara fecha de x = -5 a 5, entre 0,60 e 1,02 m
    o.caixa((0, .81, 0), (4.96, .20, .035), "#141416", sem="zZ")
    listras(o, -4.96, 4.96, .61, 1.01, .037, 1), listras(o, -4.96, 4.96, .61, 1.01, -.037, -1)
    for s in (1, -1):
        o.placa((-.75, .74, s * .05), 1.12, .72, "nao_entre", (0, 0, s))
    o.caixa((4.72, .55, .22), (.20, .55, .18), "#d8b41a", "brilho"), o.caixa((4.72, 1.14, .22), (.23, .04, .21), PRETO), o.caixa((-4.86, .32, .14), (.06, .32, .06), GRAFITE)
    o.torno([(.10, 0), (.10, .16), (.001, .18)], (4.72, 1.18, .22), [cor("#ff3a1c"), cor("#ff3a1c"), cor("#ff8a60")], "luz", n=10)

    moto()
    o = obra("container")
    v = "#1d5a48"
    o.caixa((0, 1.14, 0), (1.17, 1.04, 2.96), v, "chapa", topo="#246a55")
    for s in (1, -1):
        for z in np.arange(-2.7, 2.75, .30):
            o.caixa((s * 1.18, 1.14, z), (.045, .96, .085), "#226854", "chapa", sem="yY")
        for z in (-2.98, 2.98):
            o.caixa((s * 1.16, 1.12, z), (.09, 1.12, .07), "#164637")
        for y in (.09, 2.16):
            o.caixa((s * 1.18, y, 0), (.07, .09, 3.0), "#164637"), o.caixa((0, y, s * 2.98), (1.2, .09, .07), "#164637")
        for x in (-.55, -.25, .25, .55):
            o.cano([(x, .2, s * 3.03), (x, 2.05, s * 3.03)], .02, "#9aa29c", "metal", n=6)
        o.caixa((0, 1.12, s * 2.99), (.015, .95, .02), "#0e2c22")
        o.placa((-.62, 1.5, s * 3.012), .5, .5, "palco1", (0, 0, s))

    o = obra("barreira")  # 3,5 m
    for y in (.38, .82):
        o.caixa((0, y, 0), (1.74, .15, .03), "#141416", sem="zZ"), listras(o, -1.74, 1.74, y - .15, y + .15, .032, 1, .30), listras(o, -1.74, 1.74, y - .15, y + .15, -.032, -1, .30)
    for x in (-1.35, 1.35):
        for s in (1, -1):
            o.cano([(x, .98, 0), (x, .02, s * .30)], .028, "#c8cad0", "metal", n=6)
        o.torno([(.07, 0), (.08, .05), (.08, .11), (.05, .15), (.001, .16)], (x, .98, 0), [cor("#ff8a1a")] * 3 + [cor("#ffc060")] * 2, "luz", n=10)

    o = obra("painel")  # fundo pintado sobre rodinhas
    o.caixa((0, 1.36, 0), (1.70, 1.24, .02), "#6a5036", "madeira", sem="z"), o.placa((0, 1.36, -.022), 3.40, 2.48, "fundo", (0, 0, -1))
    for x in (-1.64, 0, 1.64):
        o.caixa((x, 1.36, .05), (.05, 1.24, .035), "#a98256", "madeira")
    for y in (.17, 1.36, 2.55):
        o.caixa((0, y, .05), (1.68, .05, .035), "#a98256", "madeira")
    for s in (1, -1):
        o.caixa((s * .82, 1.36, .055), (.045, .95, .028), "#94704a", "madeira", giro(z=s * 34))
        o.caixa((s * 1.35, .07, 0), (.04, .04, .32), GRAFITE)
        for z in (-.28, .28):
            o.torno([(.001, -.02), (.055, -.02), (.055, .02), (.001, .02)], (s * 1.35, .055, z), "#0e0e10", n=10, g=DEITADO)
        o.caixa((s * 1.35, .55, .20), (.03, .60, .025), "#94704a", "madeira", giro(x=-24))


def moto():
    o = obra("moto")
    br = "#ecebf0"
    for z in (-.78, .76):
        o.torno([(.22, -.05), (.30, -.075), (.36, -.05), (.375, 0), (.36, .05), (.30, .075), (.22, .05)], (0, .375, z), "#121216", n=22, g=DE_LADO)
        o.torno([(.23, -.03), (.205, 0), (.23, .03)], (0, .375, z), CROMO, "metal", n=22, g=DE_LADO), o.torno([(.001, -.07), (.05, -.07), (.05, .07), (.001, .07)], (0, .375, z), CROMO, "metal", n=10, g=DE_LADO)
        for k in range(8):
            a = k * np.pi / 4
            o.cano([(0, .375, z), (0, .375 + .22 * np.sin(a), z + .22 * np.cos(a))], .008, CROMO, "metal", n=4)
        a = np.linspace(.15, np.pi - (.15 if z < 0 else .55), 9)
        o.grade([[(x, .375 + .43 * np.sin(t), z + .43 * np.cos(t)) for t in a] for x in (.095, .0, -.095)], br, "brilho", fechada=False), o.grade([[(x, .375 + .425 * np.sin(t), z + .425 * np.cos(t)) for t in a] for x in (-.095, .0, .095)], "#b8b8c0", "brilho", fechada=False)
    o.torno([(.001, -.34), (.11, -.30), (.17, -.10), (.18, .10), (.12, .28), (.001, .32)], (0, .92, .12), br, "brilho", n=14, g=DEITADO @ giro())  # tanque
    o.torno([(.001, -.42), (.12, -.36), (.17, -.10), (.13, .16), (.001, .26)], (0, .82, -.42), "#141418", n=12, g=DEITADO)
    o.caixa((0, .50, .02), (.13, .19, .22), "#8a8e98", "metal")
    for y in np.arange(.40, .70, .05):
        o.caixa((0, y, .02), (.17, .010, .25), CROMO, "metal")
    for s in (1, -1):
        o.cano([(s * .10, .40, .74), (s * .11, .82, .56), (s * .10, 1.12, .44)], .026, CROMO, "metal", n=8)
        o.cano([(s * .12, .42, .15), (s * .20, .28, 0), (s * .22, .27, -.5), (s * .22, .30, -1.0)], [.03, .035, .045, .05], CROMO, "metal", n=8)
        o.caixa((s * .27, .62, -.72), (.09, .17, .26), br, "brilho", afina=(.9, .95)), o.caixa((s * .27, .74, -.72), (.092, .012, .262), "#2a3a6a", "brilho")
        o.cano([(0, 1.10, .44), (s * .20, 1.14, .42), (s * .36, 1.08, .24)], .016, CROMO, "metal", n=6), o.cano([(s * .33, 1.09, .27), (s * .39, 1.07, .17)], .024, "#101012", n=6)
        o.cano([(s * .22, 1.12, .42), (s * .30, 1.28, .42)], .008, CROMO, "metal", n=4), o.torno([(.001, -.01), (.06, 0), (.001, .01)], (s * .31, 1.30, .42), CROMO, "metal", n=10, g=DEITADO)
    o.torno([(.001, -.14), (.08, -.10), (.11, 0), (.11, .04)], (0, .98, .62), CROMO, "metal", n=14, g=DEITADO), o.torno([(.105, .04), (.001, .055)], (0, .98, .62), "#fff8e4", "luz", n=14, g=DEITADO)
    o.face([(-.20, 1.10, .56), (.20, 1.10, .56), (.15, 1.48, .40), (-.15, 1.48, .40)], "#8aa0b8", "janela"), o.face([(.20, 1.10, .555), (-.20, 1.10, .555), (-.15, 1.48, .395), (.15, 1.48, .395)], "#8aa0b8", "janela")


def galpoes():
    """Frente em arco de 20 m por 13 m. O `nN` usa outra porta e outra placa."""
    meia, beiral, flecha = 9.7, 8.2, 4.6
    def altura(z):
        return beiral + flecha * np.sqrt(max(0.0, 1 - (z / meia) ** 2))
    for k in range(4):
        aberta = k == 3
        o = obra("galpao_porta" if aberta else f"galpao_{k}", False)
        c = "#ffffff"
        zs = np.unique(np.concatenate([meia * np.sin(np.linspace(-np.pi / 2, np.pi / 2, 25)), [-2.1, 2.1] if aberta else [0]]))
        for a, b in zip(zs, zs[1:]):
            y0 = 4.3 if aberta and a > -2.11 and b < 2.11 else 0.0
            ys = [y for y in (0, 4.1, 8.2) if y > y0]
            linhas = [y0, *[y for y in ys if y < min(altura(a), altura(b)) - .01], None]
            for p, q in zip(linhas, linhas[1:]):
                yb = q if q is not None else altura(b)
                ya = q if q is not None else altura(a)
                o.face([(0, p, b), (0, p, a), (0, ya, a), (0, yb, b)], c, "chapa", escala=.25)
        # Beira do telhado: arco saliente e cobertura para trás.
        arco = [(altura(z), z) for z in zs]
        for (ya, a), (yb, b) in zip(arco, arco[1:]):
            for x0, x1, d in ((.25, .25, 0),):
                o.face([(x0, yb + .22, b), (x0, yb - .20, b), (x0, ya - .20, a), (x0, ya + .22, a)], "#b9b9bc", "chapa", escala=.25)
            o.face([(-9, ya + .22, a), (-9, yb + .22, b), (.25, yb + .22, b), (.25, ya + .22, a)], "#8f9096", "chapa", escala=.25)
            o.face([(.25, ya - .20, a), (.25, yb - .20, b), (0, yb - .20, b), (0, ya - .20, a)], "#5c5c62", "chapa", escala=.25)
        for s in (1, -1):
            # A parede sobe até a cobertura, 22 cm acima do beiral, e a calha escura cobre a emenda.
            o.caixa((-4.5, (beiral + .3) / 2, s * (meia + .02)), (4.5, (beiral + .3) / 2, .05), c, "chapa", sem="yYzZ"[0:2] + ("z" if s > 0 else "Z"), escala=.25)
            o.caixa((-4.37, beiral + .22, s * (meia + .13)), (4.63, .16, .13), "#2e2f34", "chapa", escala=.25)
            o.caixa((.12, beiral / 2, s * (meia - .12)), (.12, beiral / 2, .14), "#a4a5aa", "chapa", escala=.25)
            o.cano([(.30, .1, s * (meia - .55)), (.30, beiral, s * (meia - .55))], .06, "#7c7e86", "metal", n=8)
        o.caixa((.05, .22, 0), (.06, .22, meia), "#6c6c72", "chapa", sem="x", escala=.25) if not aberta else [o.caixa((.05, .22, s * 5.9), (.06, .22, 3.7), "#6c6c72", "chapa", sem="x", escala=.25) for s in (1, -1)]
        if aberta:
            for s in (1, -1):
                o.caixa((-.15, 2.2, s * 2.2), (.28, 2.2, .11), "#4a4a52", "chapa")
            o.caixa((-.15, 4.36, 0), (.28, .12, 2.3), "#4a4a52", "chapa"), o.caixa((.16, 4.62, 2.0), (.10, .07, 4.4), "#5c5e66", "metal")
            o.caixa((.17, 2.25, 4.5), (.06, 2.2, 2.2), "#8c8d94", "chapa", escala=.5)
            for z in (3.0, 4.5, 6.0):
                o.caixa((.25, 2.25, z), (.03, 2.2, .06), "#6c6d74", "chapa")
            o.placa((.265, 2.6, 5.25), 1.2, 1.2, "palco3", (1, 0, 0))
        else:
            zc, w, h = ((-2.2, 3.0, 5.2), (2.4, 2.6, 4.6), (0, 3.4, 5.6))[k]
            o.caixa((.10, h / 2, zc), (.08, h / 2, w), "#9c9da2", "chapa", sem="xy", escala=.5)
            for z in np.linspace(zc - w, zc + w, 5):
                o.caixa((.20, h / 2, z), (.04, h / 2, .07), "#77787f", "chapa", sem="xy")
            for y in (.5, h * .5, h - .1):
                o.caixa((.20, y, zc), (.04, .08, w), "#77787f", "chapa", sem="x")
            o.caixa((.16, h + .12, zc + .6), (.11, .09, w + 1.2), "#55565e", "metal")
            o.placa((.21, h * .74, zc - w * .5), 1.35, 1.35, f"palco{k}", (1, 0, 0))
            zp = (5.4, -4.6, 6.6)[k]  # porta de gente, com marquise
            o.caixa((.05, 1.1, zp), (.05, 1.1, .55), "#50525a", sem="xy"), o.caixa((.11, 1.0, zp + .4), (.02, .02, .07), CROMO, "metal")
            o.caixa((.40, 2.45, zp), (.42, .05, .85), "#6c6d74"), o.placa((.06, 2.75, zp), .7, .35, "saida", (1, 0, 0), "placa_luz")
            ze = (7.6, -7.2, -6.8)[k]  # quadro de força e canos
            o.caixa((.16, 1.4, ze), (.16, .55, .38), "#6a7a78", "brilho"), o.placa((.325, 1.45, ze), .34, .46, "perigo", (1, 0, 0))
            o.cano([(.14, 1.95, ze - .15), (.14, 7.6, ze - .15)], .045, "#8a8c94", "metal", n=6), o.cano([(.14, 1.95, ze + .15), (.14, 6.2, ze + .15), (.14, 6.4, ze + .6)], .045, "#8a8c94", "metal", n=6)
            o.caixa((.12, 9.9, 0), (.10, .75, 1.3), "#5c5d64")  # veneziana no alto
            for y in np.arange(9.3, 10.6, .22):
                o.caixa((.24, y, 0), (.02, .06, 1.2), "#82838a", g=giro(z=-30))


# ---------------------------------------------------------------- paredes e teto dos cenários

def bastidor():
    o = obra("verso", False)  # costas de tapadeira, 4 m por 5 m, viradas para +Z
    o.caixa((0, 2.5, 0), (2.0, 2.5, .03), "#34353a", "madeira", escala=.5)
    for x in (-1.9, 0, 1.9):
        o.caixa((x, 2.5, .08), (.10, 2.5, .06), "#6a6660", "madeira")
    for y in (.10, 2.5, 4.90):
        o.caixa((0, y, .075), (1.98, .10, .05), "#6a6660", "madeira")
    for s, y in ((1, 1.3), (-1, 3.7)):
        for x in (-.95, .95):
            o.caixa((x, y, .07), (.09, 1.35, .04), "#7a766e", "madeira", giro(z=s * 36))
    for x, s in ((-1.4, 1), (1.4, 1)):
        o.cano([(x, 3.2, .12), (x, .05, 1.2)], .045, "#5a5650", "madeira", n=5), o.torno([(.18, 0), (.20, .10), (.10, .22), (.03, .25)], (x, .0, 1.2), "#6e5a34", n=9)

    o = obra("batente", False)  # vão de 4,2 m por 4,1 m, com a parede em x = 0
    for s in (1, -1):
        o.caixa((0, 2.1, s * 2.02), (.42, 2.1, .11), "#4c4844", "madeira"), o.caixa((0, 2.1, s * 2.22), (.36, 2.1, .12), "#2e2c2c", "madeira")
    o.caixa((0, 4.18, 0), (.42, .14, 2.34), "#4c4844", "madeira")
    o.caixa((0, .012, 0), (.45, .012, 2.0), "#5a5650", "metal")

    o = obra("trelica", False)  # 6 m em X; a origem é a corda de baixo
    for y, z in ((0, -.18), (0, .18), (.42, 0)):
        o.cano([(-3, y, z), (3, y, z)], .032, "#5a5c66", "metal", n=5)
    xs = np.linspace(-3, 3, 9)
    for k, (a, b) in enumerate(zip(xs, xs[1:])):
        for z in (-.18, .18):
            p, q = ((a, 0, z), (b, .42, 0)) if k % 2 else ((a, .42, 0), (b, 0, z))
            o.cano([p, q], .018, "#50525c", "metal", n=4)
        o.cano([(a, 0, -.18), (a, 0, .18)], .015, "#50525c", "metal", n=4)

    o = obra("janela_branca", False)  # 2,4 m por 4 m, virada para +Z
    o.caixa((0, 2.0, .0), (1.2, 2.0, .06), "#dedad0", sem="z"), o.caixa((0, 2.0, .065), (1.02, 1.82, .006), "#f4f6ff", "luz")
    for x in (-.34, .34):
        o.caixa((x, 2.0, .09), (.03, 1.82, .025), "#e6e2d8")
    for y in np.linspace(.65, 3.35, 4):
        o.caixa((0, y, .09), (1.02, .03, .025), "#e6e2d8")
    o.caixa((0, .10, .14), (1.32, .06, .16), "#e6e2d8")


# ---------------------------------------------------------------- espaço

def espaco():
    o = obra("rocha")
    rnd = np.random.default_rng(3)
    a = np.arange(16) * 2 * np.pi / 16
    linhas = []
    for h, r in ((0, 1.0), (.18, .99), (.40, .92), (.62, .84), (.86, .76), (1.05, .66), (1.13, .56), (1.15, .30), (1.15, .001)):
        k = 1 + .16 * (ruido(np.stack([np.cos(a) * 2, np.full(16, h * 2.4), np.sin(a) * 2], 1), 1, 5) - .5) * 2 * (h < 1.1)
        linhas.append(np.stack([np.sin(a) * r * k * 1.8, np.full(16, h), np.cos(a) * r * k * 1.5], 1))
    o.grade(linhas, "#6a5c74", "pedregulho", liso=False)
    for _ in range(7):
        t, s = rnd.uniform(0, 6.28), rnd.uniform(.14, .30)
        o.torno([(s, -.02), (s * .9, s * .5), (s * .45, s * .85), (.001, s * .9)], (np.sin(t) * 2.0, 0, np.cos(t) * 1.7), "#5a4e64", "pedregulho", n=6, liso=False)

    o = obra("cratera")
    o.torno([(2.2, 0), (1.95, .05), (1.75, .09), (1.6, .07), (1.35, .012), (.001, .010)], (0, 0, 0), [cor(c) for c in ("#3a3344", "#5a4e64", "#74667e", "#4a4054", "#2a2432", "#241f2c")], "pedregulho", n=26)

    o = obra("anel", False)  # risco claro no chão preto
    o.torno([(1.0, .006), (1.012, .008), (1.024, .006)], (0, 0, 0), "#b8bcc8", n=56)

    o = obra("canhao")
    o.caixa((0, .10, 0), (.34, .10, .30), "#23242c", "brilho"), o.caixa((0, .62, -.06), (.22, .48, .16), "#3a3d4c", "brilho", afina=(.75, .8))
    o.torno([(.11, 0), (.13, .05), (.13, .20), (.09, .24), (.09, .34), (.12, .36), (.12, .40), (.07, .40)], (0, .55, .04), "#1a1b22", "metal", n=14, g=DEITADO), o.torno([(.07, .39), (.001, .40)], (0, .55, .04), "#ff4a36", "luz", n=14, g=DEITADO)
    for s in (1, -1):
        o.cano([(s * .18, .16, .05), (s * .26, .5, .10), (s * .12, .82, .02)], .026, "#b01a16", n=6)
    o.torno([(.05, 0), (.05, .06), (.001, .09)], (0, 1.10, -.06), "#ff4a36", "luz", n=10)

    nave()
    for k, nome in enumerate(("jato_vermelho", "jato_roxo")):  # 1 m por 1 m, virado para +Z; o jogo estica
        o = obra(nome, False)
        o.face([(-.5, -.5, 0), (.5, -.5, 0), (.5, .5, 0), (-.5, .5, 0)], "#ffffff", "jato", [(k / 2, 0), (k / 2 + .5, 0), (k / 2 + .5, 1), (k / 2, 1)])
    o = obra("planeta", False)
    t = np.linspace(-np.pi / 2, np.pi / 2, 16)
    faixa = [misturar(cor("#c86a34"), cor("#f0c890"), .5 + .5 * np.sin(k * 2.3)) * (.8 + .2 * np.cos(k)) for k in range(16)]
    o.torno([(max(1.5 * np.cos(q), .001), 1.5 * np.sin(q)) for q in t], (0, 0, 0), faixa, "pedregulho", n=30)
    g = giro(x=20, z=16)
    for r0, r1, c in ((1.95, 2.35, "#d8b890"), (2.42, 2.75, "#a87a5c")):
        o.torno([(r0, 0), (r1, 0)], (0, 0, 0), c, "liso", n=44, g=g), o.torno([(r1, -.02), (r0, -.02)], (0, 0, 0), c, "liso", n=44, g=g)
    o.cano([(0, 1.5, 0), (0, 5, 0)], .012, "#1a1a20", n=4)


def nave():
    """Caça de maquete pendurado: nariz para +Z, 4,6 m de asa. O corpo fica entre 0,7 e 2,1 m."""
    o = obra("nave", False)
    c1, c2 = "#8f97a4", "#5e6675"
    def corte(z, w, h, y):
        a = np.arange(12) * np.pi / 6
        return np.stack([np.sin(a) * w, y + np.cos(a) * h * np.where(np.cos(a) < 0, .7, 1), np.full(12, z)], 1)
    est = [(-2.0, .30, .22, 1.40), (-1.9, .46, .34, 1.40), (-1.0, .56, .46, 1.42), (0, .52, .46, 1.42), (.7, .40, .34, 1.38), (1.6, .22, .18, 1.30), (2.15, .06, .05, 1.26)]
    linhas = [corte(*e) for e in est]
    o.grade(linhas[::-1], c1, "casco", uv=lambda i, j: (j / 6, i / 2.5))
    o.face(linhas[0], "#1a1c22"), o.face(linhas[-1][::-1], c2)
    o.torno([(.001, -.55), (.15, -.42), (.24, -.05), (.18, .30), (.001, .48)], (0, 1.76, .32), "#1a2c30", "janela", n=14, g=DEITADO)
    for s in (1, -1):
        p = [(s * .45, 1.36, .55), (s * .45, 1.36, -1.6), (s * 2.25, 1.12, -1.75), (s * 2.25, 1.12, -.75)]
        for y, inv in ((.05, s > 0), (-.05, s < 0)):
            q = [(a, b + y, c) for a, b, c in p]
            o.face(q[::-1] if inv else q, c2 if y < 0 else c1, "casco", escala=.8)
        for i in range(4):
            a, b = p[i], p[(i + 1) % 4]
            q = [(a[0], a[1] - .05, a[2]), (b[0], b[1] - .05, b[2]), (b[0], b[1] + .05, b[2]), (a[0], a[1] + .05, a[2])]
            o.face(q if s < 0 else q[::-1], "#3a404c", "casco")
        o.torno([(.10, -.95), (.24, -.85), (.29, -.2), (.29, .35), (.20, .75), (.001, .85)], (s * 1.05, 1.22, -1.0), c2, "casco", n=14, g=DEITADO, uv=lambda i, j: (j / 5, i / 3))
        o.torno([(.001, -.93), (.20, -.90), (.235, -.86)][::-1], (s * 1.05, 1.22, -1.0), [cor("#1f9a4c"), cor(VERDE), cor("#e0ffe8")], "luz", n=14, g=DEITADO @ giro(x=0))
        o.torno([(.001, .93), (.20, .90), (.24, .84)][::-1], (s * 1.05, 1.22, -1.0), [cor("#1f9a4c"), cor(VERDE), cor("#e0ffe8")], "luz", n=14, g=giro(x=-90))
        o.cano([(s * 2.25, 1.12, -1.7), (s * 2.25, 1.12, .25)], [.06, .03], "#2c303a", "metal", n=8), o.caixa((s * 1.7, 1.24, -1.45), (.04, .30, .26), c2, "casco", afina=(1, .5))
        o.torno([(.06, 0), (.001, .03)], (s * .52, 1.45, .10), VERDE, "luz", n=8, g=giro(z=-90 * s))
    o.caixa((0, 1.98, -1.35), (.04, .34, .40), c2, "casco", afina=(1, .45))
    for x, z in ((-.4, .6), (.4, .6), (0, -1.4)):
        o.cano([(x, 1.8, z), (x * .3, 9, z * .3 - .1)], .010, "#22242c", n=4)


# ---------------------------------------------------------------- cozinha

def panela(o, x, y, z, r, h, c=CROMO, mat="metal", cabo=0):
    o.torno([(.001, 0), (r * .96, 0), (r, h * .1), (r, h), (r * 1.04, h), (r * .94, h - .01), (r * .92, h * .5)], (x, y, z), c, mat, n=14)
    s, k = np.sin(cabo), np.cos(cabo)
    o.cano([(x + s * r, y + h * .8, z + k * r), (x + s * (r + .22), y + h * .86, z + k * (r + .22))], .012, "#1a1a1e", n=5)


def cozinha():
    rnd = np.random.default_rng(12)
    o = obra("bancada")  # 1,4 m por 12 m
    o.caixa((-.05, .48, 0), (.62, .40, 5.95), LARANJA, "madeira", sem="yY", escala=.8), o.caixa((-.10, .05, 0), (.55, .05, 5.95), "#2a1c14")
    o.caixa((0, .91, 0), (.70, .04, 6.0), "#d8d4ca", topo="#e6e2d8")
    for z in np.arange(-5.5, 5.6, 1.0):
        o.caixa((.58, .42, z), (.02, .28, .45), "#d27c30", "madeira", escala=.8), o.caixa((.58, .78, z), (.02, .06, .45), "#d27c30", "madeira", escala=.8)
        o.caixa((.61, .78, z), (.015, .012, .09), CROMO, "metal"), o.caixa((.61, .60, z + .36), (.015, .06, .012), CROMO, "metal")
    o.caixa((-.68, 1.45, 0), (.02, .50, 6.0), "#d8cfae", "azulejo", sem="x", escala=1)
    o.caixa((-.05, .955, 2.2), (.36, .006, .55), "#5a6068", "metal"), o.cano([(-.48, .95, 2.2), (-.48, 1.30, 2.2), (-.36, 1.38, 2.2), (-.22, 1.30, 2.2)], .022, CROMO, "metal", n=8)
    for k in range(4):
        panela(o, -.2 + .1 * (k % 2), .95, -5.2 + k * .62, .15 + .03 * (k % 3), .16 + .06 * (k % 2), [CROMO, "#c8442a", "#d8a43a", CROMO][k], "metal" if k in (0, 3) else "brilho", rnd.uniform(0, 6))
    for k in range(7):
        t = rnd.uniform(0, 6.28)
        o.torno([(.001, -.05), (.045, -.03), (.055, 0), (.045, .035), (.001, .045)], (-.15 + .13 * np.sin(t), 1.02 + .03 * (k % 3), -1.6 + .13 * np.cos(t)), ["#c8281e", "#e8a01a", "#6a9a2a"][k % 3], "brilho", n=9)
    o.torno([(.10, 0), (.12, .01), (.25, .09), (.26, .10), (.10, .02)], (-.15, .95, -1.6), "#e8e6ee", "brilho", n=16)
    o.caixa((-.1, .965, -.2), (.24, .015, .34), "#b07a40", "madeira"), o.torno([(.001, -.24), (.07, -.18), (.085, 0), (.07, .18), (.001, .24)], (-.1, 1.04, -.2), "#c8843a", n=9, g=DEITADO)
    for k in range(6):
        o.torno([(.055, 0), (.06, .02), (.06, .16), (.04, .20), (.045, .23), (.001, .235)], (-.52, .95, .5 + k * .18), ["#e8e2d0", "#c04a2a", "#2a6a5a"][k % 3], "brilho", n=10)
    for k in range(5):
        o.torno([(.045, 0), (.05, .02), (.05, .19), (.018, .26), (.018, .33), (.001, .33)], (-.45 + .06 * (k % 2), .95, 4.0 + k * .16), ["#2a5a2a", "#7a1a1a", "#c8a02a", "#e8e6e0", "#4a2a14"][k], "brilho", n=9)

    o = obra("fogao")
    o.caixa((0, .47, 0), (.72, .47, 2.15), "#aab0ba", "metal", topo="#3a3c42"), o.caixa((.68, .86, 0), (.08, .06, 2.15), "#d0d4dc", "metal")
    for z in (-1.6, -.55, .55, 1.6):
        o.caixa((.735, .44, z), (.02, .28, .46), "#4a4e58", "metal"), o.caixa((.76, .48, z), (.006, .15, .32), "#d88a34", "luz" if z in (-.55,) else "janela"), o.cano([(.80, .70, z - .38), (.80, .70, z + .38)], .016, CROMO, "metal", n=6)
        for d in (-.22, 0, .22):
            o.torno([(.032, 0), (.028, .04), (.001, .042)], (.765, .86, z + d), "#141418", n=8, g=DE_LADO)
        for x in (-.35, .30):
            o.torno([(.17, 0), (.18, .03), (.15, .035), (.14, .01)], (x, .94, z), "#141418", n=12)
            for q in range(4):
                o.caixa((x, .975, z), (.18, .010, .010), "#0e0e10", g=giro(y=q * 45))
            o.torno([(.07, .005), (.10, .025), (.06, .02)], (x, .945, z), ["#3a7aff", "#6ab0ff", "#3a7aff"][0], "luz", n=12)
    panela(o, .28, .985, -1.55, .24, .30, cabo=1.2), panela(o, -.32, .985, -.5, .20, .22, "#c8442a", "brilho", 2.0), panela(o, .28, .985, .6, .26, .10, "#22232a", "brilho", .9), panela(o, -.3, .985, 1.6, .24, .34, cabo=2.2)
    o.caixa((-.10, 2.75, 0), (.65, .30, 2.2), "#b4bac4", "metal", afina=(.55, .7)), o.caixa((-.10, 2.42, 0), (.66, .05, 2.22), "#d0d4dc", "metal"), o.caixa((-.35, 5.0, 0), (.28, 2.0, .45), "#9aa0aa", "metal")

    o = obra("geladeira")
    o.caixa((-.04, 1.18, 0), (.76, 1.10, 1.02), "#a8d4c4", "brilho", topo="#b8dccf"), o.caixa((.76, .72, 0), (.07, .60, .98), "#b4dece", "brilho", afina=(1, 1)), o.caixa((.76, 1.80, 0), (.07, .44, .98), "#b4dece", "brilho")
    for y, h in ((.95, .22), (1.62, .16)):
        o.cano([(.84, y - h, .80), (.90, y - h * .8, .80), (.90, y + h * .8, .80), (.84, y + h, .80)], .02, CROMO, "metal", n=6)
    o.caixa((.835, 1.98, -.35), (.008, .05, .25), CROMO, "metal"), o.caixa((.2, .06, 0), (.6, .06, .95), "#17181c")
    for k, (y, z) in enumerate(((1.0, -.5), (1.2, -.1), (.8, .1), (1.75, .2))):
        o.caixa((.834, y, z), (.004, .09, .07), ["#f4e8a0", "#f0a0b8", "#a0c8f0", "#ffffff"][k], g=giro(x=(k - 1) * 7))

    o = obra("prateleira")
    for z in (-1.95, 0, 1.95):
        o.caixa((0, 1.3, z), (.38, 1.3, .04), CARVALHO, "madeira")
    o.caixa((-.36, 1.3, 0), (.02, 1.3, 1.95), "#7a4a28", "madeira")
    for y in (.12, .72, 1.32, 1.92, 2.56):
        o.caixa((0, y, 0), (.38, .03, 1.95), CARVALHO, "madeira")
        if y > 2.5:
            continue
        for z in np.arange(-1.75, 1.8, .27):
            if abs(z) < .12 or rnd.random() < .10:
                continue
            c, r, h = ["#c8442a", "#e0b030", "#3a7a5a", "#e8e4d8", "#7a4a8a", "#3a6ab0"][rnd.integers(6)], rnd.uniform(.08, .115), rnd.uniform(.18, .38)
            if rnd.random() < .3:
                o.caixa((.05, y + .03 + h / 2, z), (.13, h / 2, .10), c), o.caixa((.182, y + .03 + h * .6, z), (.003, h * .22, .08), "#f4f0e4")
            else:
                o.torno([(r, 0), (r, h * .75), (r * .7, h * .9), (r * .74, h), (.001, h)], (.05, y + .03, z), [cor(c)] * 3 + [cor(CROMO)] * 2, "brilho", n=10), o.torno([(r + .003, h * .25), (r + .003, h * .55)], (.05, y + .03, z), "#f0ead8", n=10)

    o = obra("mesa")  # 8,4 m por 1,3 m, com toalha de losangos
    o.caixa((0, .80, 0), (4.1, .05, .60), LARANJA, "madeira")
    for x in (-3.7, -1.25, 1.25, 3.7):
        for z in (-.46, .46):
            o.caixa((x, .38, z), (.06, .38, .06), "#a85a20", "madeira", afina=(1.35, 1.35))
    from obra import CARTAZES
    u0, v0, u1, v1 = CARTAZES["zigue"]
    n = 8
    for k in range(n):
        a, b = -4.2 + 8.4 * k / n, -4.2 + 8.4 * (k + 1) / n
        for p, q, w0, w1 in (((.875, -.65), (.875, .65), 0, 1), ((.875, .65), (.54, .67), 0, .3), ((.54, -.67), (.875, -.65), .7, 1)):
            o.face([(a, p[0], p[1]), (a, q[0], q[1]), (b, q[0], q[1]), (b, p[0], p[1])], "#ffffff", "placa", [(u0, v0 + (v1 - v0) * w0), (u0, v0 + (v1 - v0) * w1), (u1, v0 + (v1 - v0) * w1), (u1, v0 + (v1 - v0) * w0)])
    for s in (1, -1):
        o.face([(s * 4.2, .54, s * .65), (s * 4.2, .54, -s * .65), (s * 4.2, .875, -s * .65), (s * 4.2, .875, s * .65)], "#ffffff", "placa", [(u0, v0), (u1, v0), (u1, v0 + .3 * (v1 - v0)), (u0, v0 + .3 * (v1 - v0))])
    for x, c in ((-3.75, "#e8c8d0"), (3.75, "#7a4424")):
        o.torno([(.001, 0), (.24, 0), (.25, .012), (.10, .008)], (x, .88, 0), "#f0eef4", "brilho", n=18), o.torno([(.19, .01), (.19, .13), (.17, .15), (.001, .155)], (x, .88, 0), c, "brilho", n=18)
        for k in range(8):
            a = k * np.pi / 4
            o.torno([(.022, 0), (.024, .02), (.001, .04)], (x + .15 * np.sin(a), 1.03, .15 * np.cos(a)), "#d8202a" if c != "#7a4424" else "#fff0d8", "brilho", n=6)

    o = obra("cadeira_cozinha")
    for x in (-.19, .19):
        o.caixa((x, .22, .18), (.022, .22, .022), LARANJA, "madeira"), o.caixa((x, .47, -.19), (.022, .47, .022), LARANJA, "madeira")
    o.caixa((0, .45, 0), (.23, .022, .22), "#d8d2c4"), [o.caixa((0, y, -.19), (.17, .035, .012), LARANJA, "madeira") for y in (.62, .76, .90)]

    o = obra("armario")  # quadro elétrico azul-esverdeado
    c = "#4f8a8c"
    o.caixa((0, 1.12, 0), (1.08, 1.04, .46), c, "brilho", topo="#5f9a9c"), o.caixa((0, .05, 0), (1.05, .05, .44), "#22282a")
    for s in (1, -1):
        o.caixa((s * .53, 1.12, .465), (.51, .98, .012), "#5a979a", "brilho"), o.caixa((s * .09, 1.15, .485), (.02, .12, .015), CROMO, "metal"), o.placa((s * .62, 1.62, .482), .34, .46, "perigo", (0, 0, 1))
        for y in np.arange(.32, .60, .06):
            o.caixa((s * .55, y, .48), (.30, .014, .008), "#2a4a4c")
    o.caixa((0, 1.12, .478), (.008, .98, .004), "#16282a"), o.placa((.62, 1.18, .482), .30, .15, "saida", (0, 0, 1))
    for x in (-.7, -.3, .5):
        o.cano([(x, 2.16, -.15), (x, 6.5, -.15)], .06, "#8c9298", "metal", n=8)

    o = obra("carrinho")
    for y in (.30, .62, .97):
        o.caixa((0, y, 0), (.80, .02, .46), "#c2c8d2", "metal"), [o.caixa((0, y + .03, s * .46), (.80, .035, .012), "#d4d8e0", "metal") for s in (1, -1)]
    for x in (-.78, .78):
        for z in (-.44, .44):
            o.cano([(x, .10, z), (x, 1.0, z)], .018, CROMO, "metal", n=6), o.torno([(.001, -.02), (.06, -.02), (.06, .02), (.001, .02)], (x, .06, z), "#141416", n=10, g=DEITADO)
    for x in (-.45, .1, .55):
        o.torno([(.20, 0), (.20, .01), (.17, .06), (.10, .10), (.02, .12), (.02, .14), (.001, .145)], (x, .64, 0), CROMO, "metal", n=14)
    for k in range(8):
        o.torno([(.10, 0), (.12, .015), (.06, .012), (.001, .01)], (-.6 + (k % 4) * .38, .99, -.2 + (k // 4) * .4), "#f0eef4", "brilho", n=12)


# ---------------------------------------------------------------- castelo

def castelo():
    PEDRA = "#c9c8d0"
    o = obra("coluna")  # preta e trabalhada, 8 m
    c = ["#2a2a32"] * 3
    perfil = [(.55, 0), (.55, .22), (.47, .26), (.50, .34), (.50, .44), (.36, .52), (.40, .60), (.31, .68), (.30, 1.5), (.35, 1.54), (.35, 1.62), (.30, 1.66), (.27, 4.6), (.34, 4.66), (.34, 4.78), (.28, 4.84), (.33, 5.1), (.46, 5.45), (.50, 5.5), (.50, 5.66), (.56, 5.7), (.56, 5.9)]
    o.torno(perfil, (0, 0, 0), c[0], "brilho", n=16)
    for k in range(8):  # caneluras em espiral e folhas do capitel
        a = np.linspace(k * np.pi / 4, k * np.pi / 4 + 2.6, 12)
        y = np.linspace(1.68, 4.6, 12)
        r = np.linspace(.30, .272, 12)
        o.cano(np.stack([np.sin(a) * r, y, np.cos(a) * r], 1), .034, "#3a3a44", "brilho", n=5)
        b = k * np.pi / 4
        s, t = np.sin(b), np.cos(b)
        o.cano([(s * .29, 4.86, t * .29), (s * .38, 5.12, t * .38), (s * .54, 5.36, t * .54), (s * .50, 5.24, t * .50)], [.05, .055, .04, .015], "#3a3a44", "brilho", n=5)
    o.caixa((0, 6.95, 0), (.46, 1.05, .46), PEDRA, "pedra", escala=.34)

    o = obra("nervura", False)  # arco ogival de 13 m entre as colunas, em Z
    m = 6.5
    t = np.linspace(0, 1, 12)
    for s in (1, -1):
        zz, yy = s * (m - m * t ** 1.0), 5.6 + 2.9 * np.sin(t * np.pi / 2) ** .8
        for (za, ya), (zb, yb) in zip(zip(zz, yy), zip(zz[1:], yy[1:])):
            for x in (-.26, .26):
                q = [(x, ya, za), (x, yb, zb), (x, yb + .5, zb), (x, ya + .5, za)]
                o.face(q if (x > 0) == (s < 0) else q[::-1], "#8a8892", "pedra", escala=.34)
            q = [(-.26, ya, za), (.26, ya, za), (.26, yb, zb), (-.26, yb, zb)]
            o.face(q if s > 0 else q[::-1], "#5c5a64", "pedra", escala=.34)

    o = obra("arco_da_grade", False)
    def meia_boca(y):
        return 3.3 if y <= 2.9 else 3.3 * max(0.0, 1 - ((y - 2.9) / 2.5) ** 1.7)
    ys = [0, .95, 1.9, 2.9, 3.3, 3.7, 4.1, 4.5, 4.8, 5.1, 5.4, 6.7, 8.0]
    for a, b in zip(ys, ys[1:]):
        for s in (1, -1):
            wa, wb = meia_boca(a), meia_boca(b)
            for x in (-.6, .6):
                cortes = [0, .5, 1]
                for k0, k1 in zip(cortes, cortes[1:]):
                    za0, za1 = wa + (8 - wa) * k0, wa + (8 - wa) * k1
                    zb0, zb1 = wb + (8 - wb) * k0, wb + (8 - wb) * k1
                    q = [(x, a, s * za0), (x, a, s * za1), (x, b, s * zb1), (x, b, s * zb0)]
                    o.face(q if (x > 0) == (s < 0) else q[::-1], PEDRA, "pedra", escala=.34)
            if wa > 0:
                q = [(-.6, a, s * wa), (.6, a, s * wa), (.6, b, s * wb), (-.6, b, s * wb)]
                o.face(q if s < 0 else q[::-1], "#8c8a94", "pedra", escala=.34)
    # Aduelas coladas umas nas outras: com vão entre elas, a luz de trás da parede acende os lados como riscos.
    def lado(pts, fora, tom):
        pts = np.asarray(pts, float)
        o.face(pts if np.cross(pts[1] - pts[0], pts[2] - pts[0]) @ fora > 0 else pts[::-1], tom, "pedra", escala=.34)
    SOMBRA = "#0a0a0c"
    ys = np.concatenate([np.linspace(0, 2.9, 30), 2.9 + 2.5 * np.linspace(0, 1, 60)[1:]])
    curva = np.stack([[meia_boca(y) for y in ys], ys], 1)
    ao_longo = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(curva, axis=0), axis=1))])
    cortes = np.linspace(0, ao_longo[-1], 2 * 17 + 1)  # 17 pedras, cada uma em dois pedaços
    borda = np.stack([np.interp(cortes, ao_longo, curva[:, k]) for k in (0, 1)], 1)
    rumo = np.gradient(borda, axis=0)
    normal = np.stack([rumo[:, 1], -rumo[:, 0]], 1) / np.linalg.norm(rumo, axis=1)[:, None]
    dentro, fora = borda - .05 * normal, borda + .36 * normal
    dentro[:, 0], fora[:, 0] = np.maximum(dentro[:, 0], 0), np.maximum(fora[:, 0], 0)
    for s in (1, -1):
        for k in range(len(cortes) - 1):
            tom = "#e0dee4" if (k // 2) % 2 else "#a8a6b0"
            em = lambda x, q: (x, q[1], s * q[0])  # noqa: E731
            n = np.array([0, normal[k, 1], s * normal[k, 0]])
            for x in (-.69, .69):
                lado([em(x, dentro[k]), em(x, fora[k]), em(x, fora[k + 1]), em(x, dentro[k + 1])], np.array([x, 0, 0]), tom)
                lado([em(x, fora[k]), em(x, fora[k + 1]), em(np.sign(x) * .6, fora[k + 1]), em(np.sign(x) * .6, fora[k])], n, SOMBRA)
            lado([em(-.69, dentro[k]), em(.69, dentro[k]), em(.69, dentro[k + 1]), em(-.69, dentro[k + 1])], -n, tom)
    chave = [(.26, 5.28), (.364, 5.96)]
    for x in (-.74, .74):
        lado([(x, y, s * z) for (z, y), s in ((chave[0], 1), (chave[0], -1), (chave[1], -1), (chave[1], 1))], np.array([x, 0, 0]), "#e0dee4")
    for s in (1, -1):
        lado([(x, y, s * z) for x, (z, y) in ((-.74, chave[0]), (.74, chave[0]), (.74, chave[1]), (-.74, chave[1]))], np.array([0, 0, s]), SOMBRA)
    for y, z, tom in ((5.28, .26, "#8c8a94"), (5.96, .364, SOMBRA)):
        lado([(-.74, y, -z), (.74, y, -z), (.74, y, z), (-.74, y, z)], np.array([0, y - 5.6, 0]), tom)

    o = obra("grade", False)  # origem na ponta das lanças
    for z in np.linspace(-3.15, 3.15, 12):
        o.caixa((0, 1.65, z), (.035, 1.47, .035), "#33343c", "metal"), o.torno([(.001, 0), (.06, .14), (.04, .20)], (0, 0, z), "#8a8c96", "metal", n=5)
    for y in (.45, 1.1, 1.75, 2.4, 3.0):
        o.caixa((0, y, 0), (.045, .04, 3.25), "#2a2b32", "metal")

    o = obra("barril", False)  # deitado, eixo em Z; a origem é o centro
    barril(o, (0, 0, 0), .46, .90, DEITADO)
    o = obra("barris")
    barril(o, (-.58, .60, 0), .52, 1.20), barril(o, (.58, .60, .02), .52, 1.20)
    o.torno([(.03, 0), (.03, .10), (.05, .11), (.05, .14), (.001, .14)], (-.58, .32, .52), ESCURO, n=8, g=DEITADO)

    o = obra("mesa_longa")
    o.caixa((0, .80, 0), (2.6, .05, .55), "#6a4224", "madeira", topo="#7a4e2c")
    for x in (-2.1, 2.1):
        o.caixa((x, .40, 0), (.07, .36, .34), ESCURO, "madeira"), o.caixa((x, .05, 0), (.10, .05, .48), ESCURO, "madeira")
    o.caixa((0, .34, 0), (2.1, .05, .05), ESCURO, "madeira")
    for x in (-1.5, 1.3):
        o.torno([(.14, 0), (.10, .03), (.03, .06), (.025, .26), (.05, .28)], (x, .85, 0), "#c8a040", "metal", n=10)
        for d in (-.16, 0, .16):
            o.cano([(x, 1.10, 0), (x + d, 1.12, 0), (x + d, 1.20, 0)], .012, "#c8a040", "metal", n=5), o.torno([(.022, 0), (.022, .14), (.001, .145)], (x + d, 1.20, 0), "#f0e6cc", n=7), o.torno([(.001, 0), (.016, .025), (.001, .08)], (x + d, 1.35, 0), ["#ff9a30"] and "#ffc860", "luz", n=6)
    o.torno([(.16, 0), (.26, .02), (.27, .03), (.10, .02)], (0, .85, .05), "#9aa0aa", "metal", n=16), o.torno([(.001, -.17), (.09, -.12), (.12, 0), (.08, .13), (.001, .18)], (0, .95, .05), "#a85a24", "brilho", n=10, g=giro(z=80))
    for x, z in ((-.7, .3), (-.4, -.3), (.6, .32), (.8, -.28), (1.9, .1)):
        o.torno([(.045, 0), (.05, .01), (.012, .03), (.012, .09), (.05, .13), (.055, .20), (.045, .20), (.03, .13)], (x, .85, z), "#c8a040", "metal", n=9)

    o = obra("bau")
    o.caixa((0, .26, 0), (.76, .25, .44), "#6a3e20", "madeira")
    a = np.linspace(0, np.pi, 9)
    o.grade([[(x, .50 + .28 * np.sin(q), .46 * np.cos(q)) for q in a] for x in (-.78, .78)][::-1], "#7a4a28", "madeira", fechada=False)
    for x in (-.78, .78):
        p = [(x, .50 + .28 * np.sin(q), .46 * np.cos(q)) for q in a]
        o.face(p if x < 0 else p[::-1], "#5a3418", "madeira")
    for x in (-.55, .55):
        o.grade([[(x + d, .50 + .295 * np.sin(q), .475 * np.cos(q)) for q in a] for d in (-.05, .05)][::-1], "#c09030", "metal", fechada=False), o.caixa((x, .26, 0), (.05, .26, .46), "#c09030", "metal", sem="yY")
    o.caixa((0, .50, .455), (.09, .10, .02), "#d8a838", "metal")

    o = obra("armadura")
    aco = "#9aa0ae"
    o.torno([(.34, 0), (.36, .06), (.30, .10)], (0, 0, 0), "#4a4a54", "pedra", n=14, tampas=True)
    for s in (1, -1):
        o.torno([(.075, .10), (.085, .30), (.065, .52), (.09, .60), (.075, .66), (.10, .95)], (s * .11, 0, 0), aco, "metal", n=10), o.caixa((s * .11, .13, .07), (.055, .035, .13), aco, "metal")
        o.torno([(.001, .16), (.10, .12), (.13, 0), (.09, -.10)][::-1], (s * .27, 1.52, 0), aco, "metal", n=10), o.cano([(s * .29, 1.48, 0), (s * .33, 1.22, .03), (s * .28, 1.02, .16)], [.055, .05, .045], aco, "metal", n=8)
    o.torno([(.20, .86), (.17, 1.0), (.15, 1.08), (.21, 1.25), (.22, 1.42), (.14, 1.56), (.08, 1.60)], (0, 0, 0), aco, "metal", n=14)
    o.torno([(.09, 1.58), (.115, 1.66), (.12, 1.78), (.09, 1.88), (.001, 1.93)], (0, 0, 0), aco, "metal", n=12), o.caixa((0, 1.74, .115), (.085, .012, .02), "#0c0c10")
    o.cano([(0, 1.9, 0), (0, 2.02, -.05), (0, 1.95, -.18)], [.02, .05, .02], "#a81c24", n=6)
    o.cano([(.30, .05, .20), (.30, 2.35, .20)], .018, ESCURO, "madeira", n=6), o.torno([(.001, 0), (.05, .12), (.001, .36)][0:3], (.30, 2.32, .20), CROMO, "metal", n=4), o.caixa((.30, 2.24, .20), (.16, .10, .012), CROMO, "metal", afina=(.4, 1))

    o = obra("tocha", False)  # na parede, virada para +Z
    o.caixa((0, 0, .03), (.08, .22, .03), "#2a2a30", "metal"), o.cano([(0, -.10, .05), (0, -.12, .22), (0, .05, .28)], .022, "#2a2a30", "metal", n=6)
    o.torno([(.03, -.35), (.045, .02), (.09, .12), (.10, .18), (.07, .18)], (0, .05, .28), "#4a2c18", n=9), o.torno([(.10, .10), (.11, .13), (.10, .16)], (0, .05, .28), "#2a2a30", "metal", n=9)
    o.torno([(.05, .16), (.10, .24), (.075, .38), (.03, .52), (.001, .60)], (0, .05, .28), [cor(q) for q in ("#fff0b0", "#ffd860", "#ffa030", "#ff6a1a", "#ff4a10")], "luz", n=9)

    o = obra("flamula", False)  # bandeira com estrela, virada para +Z; a origem é o alto
    o.cano([(-.95, 0, .10), (.95, 0, .10)], .03, "#c09030", "metal", n=6)
    xs, n = (-.8, -.4, 0, .4, .8), 5
    def pano(x, y):
        return .10 + .05 * np.sin(x * 5 + y * 1.3) * min(1, -y / 1.5)
    for (a, b) in zip(xs, xs[1:]):
        for y0, y1 in ((0, -1.2), (-1.2, -2.4), (-2.4, -3.4)):
            f = lambda x, y: (x, y - (.45 * (1 - abs(x) / .8) if y < -3.3 else 0), pano(x, y))  # noqa: E731
            q = [f(a, y1), f(b, y1), f(b, y0), f(a, y0)]
            o.face(q, "#9a1a24"), o.face([(x, y, z - .012) for x, y, z in q[::-1]], "#6a1018")
    t = np.arange(10) * np.pi / 5
    r = np.where(np.arange(10) % 2 == 0, .50, .20)
    e = [(np.sin(q) * k, -1.65 + np.cos(q) * k, .17) for q, k in zip(t, r)]
    for k in range(10):
        o.face([(0, -1.65, .185), e[(k + 1) % 10], e[k]], "#e0b040", "metal")

    o = obra("lustre", False)  # roda de velas; a origem é o teto
    for s, x in ((1, .55), (-1, -.55), (0, 0)):
        o.cano([(0, -1.0, 0), (x, -2.5, .62 if s == 0 else -.3)], .010, "#1e1e24", "metal", n=4)
    o.cano([(0, 0, 0), (0, -1.0, 0)], .012, "#1e1e24", "metal", n=4)
    o.torno([(.62, -2.5), (.74, -2.5), (.74, -2.40), (.62, -2.40), (.62, -2.5)], (0, 0, 0), ESCURO, "madeira", n=20)
    for k in range(8):
        a = k * np.pi / 4
        o.torno([(.03, 0), (.03, .15), (.001, .155)], (.68 * np.sin(a), -2.40, .68 * np.cos(a)), "#f0e6cc", n=6), o.torno([(.001, 0), (.022, .03), (.001, .11)], (.68 * np.sin(a), -2.24, .68 * np.cos(a)), "#ffc860", "luz", n=6)


def barril(o, c, r, alto, g=None):
    h = alto / 2
    q = np.eye(3) if g is None else g
    ys = np.array([-1, -.6, 0, .6, 1])
    o.torno([(r * (1 - .16 * y * y), y * h) for y in ys], c, "#8a5a30", "madeira", n=16, g=g, uv=lambda i, j: (j / 16 * 2, i / 4 * .6))
    for s in (1, -1):
        p = [(r * .80, s * h * .94), (.001, s * h * .94)]
        o.torno(p if s > 0 else p[::-1], c, "#6e4424", "madeira", n=16, g=g, liso=False, uv=lambda i, j: (.5 + .4 * (1 - i) * np.sin(j / 16 * 6.283), .5 + .4 * (1 - i) * np.cos(j / 16 * 6.283)))
        o.torno(p[::-1] if s < 0 else [(r * .84, s * h), (r * .80, s * h * .94)], c, "#5a3418", n=16, g=g) if s > 0 else o.torno([(r * .80, s * h * .94), (r * .84, s * h)], c, "#5a3418", n=16, g=g)
        for y in (.82, .42):
            rr = r * (1 - .16 * y * y) + .008
            o.torno([(rr, s * y * h - .03), (rr, s * y * h + .03)], c, "#4a4c56", "metal", n=16, g=g)
    return q


# ---------------------------------------------------------------- ateliê

def atelie():
    for nome, quadro in (("cavalete_mona", "mona"), ("cavalete_esboco", "esboco")):
        o = obra(nome)
        g = giro(x=9)
        c = "#b06a30"
        p = lambda x, y, z: g @ np.array([x, y, z], float)  # noqa: E731
        for s in (1, -1):
            o.cano([p(s * .62, .03, 0), p(s * .20, 2.55, 0)], .035, c, "madeira", n=5)
        o.cano([p(0, 2.4, .02), (0, .03, 1.05)], .035, c, "madeira", n=5)
        o.caixa(p(0, .78, -.03), (.66, .035, .08), c, "madeira", g), o.caixa(p(0, .42, 0), (.55, .03, .025), c, "madeira", g), o.caixa(p(0, 1.6, .03), (.035, 1.0, .02), c, "madeira", g)
        l, a = 1.06, 1.58
        o.caixa(p(0, .82 + a / 2, -.045), (l / 2, a / 2, .022), "#8a7450", "madeira", g)
        frente, cima = g @ np.array([0, 0, -1.0]), g @ np.array([0, 1.0, 0])
        o.placa(p(0, .82 + a / 2, -.069), l - .01, a - .01, quadro, frente, "placa", cima=cima), o.caixa(p(0, .84 + a, -.03), (.10, .04, .06), c, "madeira", g)

    o = obra("helice")  # máquina de voar em parafuso, numa plataforma redonda
    o.torno([(2.2, 0), (2.2, .10), (2.1, .12), (2.1, .40), (2.2, .42), (2.2, .50), (.001, .50)], (0, 0, 0), [cor(q) for q in ("#4a3826", "#5a4430", "#3a2c1e", "#3a2c1e", "#6a5238", "#7a6044", "#6a5238")], "madeira", n=36, uv=lambda i, j: (j / 36 * 8, i * .2))
    o.torno([(.10, .5), (.08, 6.0), (.001, 6.15)], (0, 0, 0), "#5a3c22", "madeira", n=9)
    n, voltas = 72, 1.6
    a = np.linspace(0, voltas * 2 * np.pi, n)
    y = np.linspace(3.1, 5.9, n)
    r = 3.6 * (1 - .62 * np.linspace(0, 1, n))
    fora = np.stack([np.sin(a) * r, y - .10, np.cos(a) * r], 1)
    dentro = np.stack([np.sin(a) * .08, y + .18, np.cos(a) * .08], 1)
    meio = (fora + dentro) / 2 + [0, .06, 0]
    o.grade([dentro, meio, fora], "#2e2a30", "pano", fechada=False, uv=lambda i, j: (j * .15, i * .8)), o.grade([fora, meio, dentro], "#221f26", "pano", fechada=False, uv=lambda i, j: (j * .15, i * .8))
    o.cano(fora, .035, "#4a3020", "madeira", n=5)
    for k in range(0, n, 5):
        o.cano([dentro[k], meio[k] - [0, .02, 0], fora[k]], [.028, .022, .016], "#4a3020", "madeira", n=4)
    for k in range(4):
        q = k * np.pi / 2 + .4
        o.cano([(np.sin(q) * 1.9, .5, np.cos(q) * 1.9), (0, 3.0, 0)], .035, "#5a3c22", "madeira", n=5)
    o.torno([(.70, 1.2), (.78, 1.2), (.78, 1.28), (.70, 1.28)], (0, 0, 0), "#5a3c22", "madeira", n=18)

    o = obra("mesa_de_tintas")
    o.caixa((0, .80, 0), (1.18, .045, .52), CARVALHO, "madeira")
    for x in (-1.05, 1.05):
        for z in (-.40, .40):
            o.caixa((x, .38, z), (.045, .38, .045), "#7a4a28", "madeira")
    o.caixa((0, .24, 0), (1.05, .025, .42), "#7a4a28", "madeira")
    for k, c in enumerate(("#c8281e", "#e8b01a", "#2a4ac0", "#e8e6e0", "#2a7a3a", "#6a2a8a")):
        x, z = -.95 + k * .17, .22 - .16 * (k % 2)
        o.torno([(.06, 0), (.065, .11), (.055, .11), (.05, .085)], (x, .845, z), "#a88a6a", n=10), o.torno([(.054, .092), (.001, .094)], (x, .845, z), c, "brilho", n=10)
    o.torno([(.08, 0), (.10, .10), (.07, .20), (.075, .24), (.06, .23)], (.85, .845, .2), "#8a5a3a", n=12)
    for k in range(7):
        q = k * .9
        o.cano([(.85, .95, .2), (.85 + .13 * np.sin(q), 1.32 + .05 * (k % 3), .2 + .13 * np.cos(q))], .008, CARVALHO, n=4), o.torno([(.012, 0), (.018, .03), (.001, .07)], (.85 + .13 * np.sin(q), 1.31 + .05 * (k % 3), .2 + .13 * np.cos(q)), "#3a2414", n=5)
    q = np.linspace(0, 2 * np.pi, 16)[:-1]
    o.face(np.stack([.25 + .24 * np.sin(q) * (1 + .15 * np.cos(q)), np.full(15, .855), -.12 + .17 * np.cos(q)], 1), "#b88a54", "madeira")
    for k, c in enumerate(("#c8281e", "#e8b01a", "#2a4ac0", "#e8e6e0", "#2a7a3a")):
        o.torno([(.032, 0), (.02, .012), (.001, .015)], (.25 + .15 * np.sin(k * 1.1), .856, -.12 + .10 * np.cos(k * 1.1)), c, "brilho", n=8)
    for k in range(3):
        o.torno([(.03, -.30), (.03, .30)], (.0, .06 + .29 - .06 + k * .0, -.15 + k * .12), "#d8c49a", n=8, g=DE_LADO)

    o = obra("busto")
    o.caixa((0, .06, 0), (.36, .06, .36), "#8a8690", "pedra"), o.caixa((0, .52, 0), (.28, .42, .28), "#a4a0aa", "pedra", afina=(.92, .92)), o.caixa((0, .97, 0), (.33, .04, .33), "#8a8690", "pedra")
    g = "#dedad2"
    o.torno([(.13, 0), (.10, .05), (.09, .09)], (0, 1.0, 0), g, n=14)
    ombro = [(.10, .08, .06), (.26, .15, .10), (.27, .24, .11), (.17, .30, .09), (.075, .34, .07), (.06, .42, .065)]
    a = np.arange(16) * np.pi / 8
    o.grade([np.stack([np.sin(a) * w, np.full(16, 1.0 + y), np.cos(a) * d], 1) for w, y, d in ombro], g)
    cab = [(.05, .40, .06), (.075, .44, .09), (.088, .52, .105), (.092, .60, .115), (.085, .68, .105), (.055, .745, .07), (.001, .765, .001)]
    o.grade([np.stack([np.sin(a) * w, np.full(16, 1.0 + y), np.cos(a) * d - .01], 1) for w, y, d in cab], g)
    o.caixa((0, 1.545, -.125), (.014, .035, .022), g, afina=(.6, .3)), o.caixa((0, 1.60, -.112), (.055, .010, .016), g)
    o.torno([(.095, .56), (.108, .62), (.100, .70), (.06, .775), (.001, .785)], (0, 1.0, .018), "#d0ccc4", n=12, liso=False)

    o = obra("arco_do_atelie", False)  # vão de 6 m, virado para -Z, com 9 m de altura; atrás aparece a noite
    larg, r, base = 3.0, 2.15, 4.4
    for s in (1, -1):
        o.torno([(.52, 0), (.52, .24), (.40, .32), (.44, .42), (.36, .50), (.34, 3.7), (.40, 3.76), (.36, 3.86), (.52, 4.15), (.56, 4.18), (.56, 4.4)], (s * larg, 0, 0), "#7c7884", "pedra", n=16, uv=lambda i, j: (j / 16 * .8, i * .16))
    # Com um ponto em cada quina: sem ele a face corta o canto e o céu aparece no furo.
    a = np.sort(np.append(np.linspace(0, np.pi, 19), (np.pi / 4, 3 * np.pi / 4)))
    for t0, t1 in zip(a, a[1:]):  # face do arco até o alto
        p0, p1 = (r * np.cos(t0), base + r * np.sin(t0)), (r * np.cos(t1), base + r * np.sin(t1))
        f0, f1 = (larg * np.cos(t0) / max(abs(np.cos(t0)), abs(np.sin(t0))), 0), (larg * np.cos(t1) / max(abs(np.cos(t1)), abs(np.sin(t1))), 0)
        y0 = base + larg * np.sin(t0) / max(abs(np.cos(t0)), abs(np.sin(t0)))
        y1 = base + larg * np.sin(t1) / max(abs(np.cos(t1)), abs(np.sin(t1)))
        for z, inv in ((-.4, True), (.4, False)):
            q = [(p0[0], p0[1], z), (f0[0], y0, z), (f1[0], y1, z), (p1[0], p1[1], z)]
            o.face(q[::-1] if inv else q, "#7a4638", "tijolo", escala=.5)
        o.face([(p0[0], p0[1], -.4), (p1[0], p1[1], -.4), (p1[0], p1[1], .4), (p0[0], p0[1], .4)][::-1], "#54302a", "tijolo", escala=.5)
    for k, t in enumerate(np.linspace(.07, np.pi - .07, 17)):  # aduelas de tijolo claro
        o.caixa(((r + .22) * np.cos(t), base + (r + .22) * np.sin(t), 0), (.24, .19, .48), "#a87860" if k % 2 else "#8a5444", "tijolo", giro(z=np.degrees(t)), escala=.5)
    o.caixa((0, (base + larg + 9.2) / 2, 0), (larg, (9.2 - base - larg) / 2, .4), "#6a3c30", "tijolo", sem="yYxX", escala=.5)
    o.caixa((0, 7.55, 0), (larg, .10, .52), "#8a8490", "pedra")

    o = obra("parapeito", False)  # fecha o vão embaixo, nos arcos encostados na parede
    o.caixa((0, .36, 0), (3.0, .36, .14), "#6a6672", "pedra", sem="xXy", escala=.34), o.caixa((0, .77, 0), (3.0, .05, .22), "#8a8490", "pedra", sem="xXy", escala=.34)

    varal()


def varal():
    """Varal de panelas pendurado, 3 m em X; a origem é o teto. Quem chega vem de -Z."""
    o = obra("panelas", False)
    for x in (-1.3, 1.3):
        o.cano([(x, 0, 0), (x, -2.6, 0)], .012, "#2a2a30", "metal", n=4)
    o.cano([(-1.5, -2.6, 0), (1.5, -2.6, 0)], .025, "#a8873a", "metal", n=8)
    COBRE, FERRO, INOX = "#a8562a", "#24252b", "#aab0bc"
    # Raio, fundura, cor, giro em graus (0 mostra o fundo, 180 a boca) e quanto a beira abre.
    pecas = ((.13, .11, INOX, 208, 1), (.19, .045, FERRO, 150, 1.22), (.15, .13, COBRE, 24, 1), (.17, .04, INOX, 196, 1.2),
             (.12, .10, COBRE, 160, 1), (.20, .05, FERRO, 28, 1.22), (.15, .14, INOX, 214, 1), (.17, .045, COBRE, 146, 1.2))
    for (r, f, c, vira, abre), x in zip(pecas, np.linspace(-1.32, 1.32, len(pecas))):
        dentro = misturar(cor(c), cor("#0c0c0e"), .45)
        cabo = .34 if abre > 1 else .27
        o.em(x, -2.6, 0, vira)
        g = giro(x=94) # a boca olha para +Z, um pouco para baixo
        c0 = np.array([0, -.10 - cabo - r * abre, 0])
        b = r * abre
        # Parede, beira, avesso e fundo em peças separadas: sem a quina viva, o disco vira bola.
        for perfil, tom in (([(r, 0), (b, f)], c), ([(b, f), (b + .008, f + .004), (b - .006, f + .004)], c), ([(b - .008, f), (r - .008, .008)], dentro)):
            o.torno(perfil, c0, tom, "metal", n=28, g=g)
        o.torno([(r, 0), (.001, 0)][::-1], c0, misturar(cor(c), cor("#101014"), .35), "brilho", n=28, g=g @ giro(x=180))
        o.torno([(r - .008, 0), (.001, 0)][::-1], c0 + g @ np.array([0, .008, 0]), dentro, "brilho", n=28, g=g @ giro(z=0))
        beira = c0 + g @ np.array([0, f * .8, 0]) + np.array([0, b - .01, 0])
        o.cano([beira, beira + [0, .05, .012], beira + [0, cabo - .03, .006]], .013, "#17171b" if c != FERRO else c, "liso", n=6)
        o.cano([(0, -.10, beira[2]), (0, -.045, .03), (0, .03, .012), (0, .032, -.02), (0, -.012, -.035)], .006, "#8a8c94", "metal", n=5)
    o.em()


# ---------------------------------------------------------------- tudo

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    folha = texturas.folha()
    equipamento(), patio(), galpoes(), bastidor(), espaco(), cozinha(), castelo(), atelie()
    for o in OBRAS:
        if o.nome in ("arco_da_grade", "arco_do_atelie", "coluna"):
            o.subdividir(1.6, ("pedra", "tijolo"))
        o.sombrear(raios=16, fora=("luz", "placa_luz", "vidro", "janela", "jato"))
    pele = lambda f, nome, a: material(nome, f(), a)  # noqa: E731
    mats = {n: material(n, None, .6) for n in ("liso", "brilho", "metal", "janela", "luz", "tijolo", "reboco", "pano", "pedregulho", "azulejo")}
    mats |= {n: pele(getattr(texturas, f), n, .85) for n, f in (("casco", "casco"), ("madeira", "madeira"), ("pedra", "pedra"), ("chapa", "chapa"), ("jato", "jato"))}
    # Texturas que só o piso e as paredes montados no jogo usam: vão numa peça sem lugar no cenário.
    o = obra("texturas", False)
    for k, n in enumerate(("nebulosa", "damasco", "piso_da_cozinha", "paralelepipedo", "concreto", "laje")):
        mats[n] = pele(getattr(texturas, n), n, .8)
        o.caixa((k, 0, 0), (.1, .1, .1), "#ffffff", n, sem="xXyYz")
    mats["placa"] = material("placa", folha, .5)
    mats["placa_luz"] = material("placa_luz", next(n for n in mats["placa"].node_tree.nodes if n.type == "TEX_IMAGE").image, .5)
    exportar(OBRAS, mats, SAIDA)


main()
