"""Conversível azul de faixas brancas, com interior. Inspirado nos americanos do fim dos anos 60, sem marca."""
import numpy as np

import malha as m
from lataria import Forma, barriga, cilindro_do_eixo, cortada, juntar, prisma, uv_de_cima

EIXO = 1.375
# Distância entre as rodas de cada eixo, na frente e atrás. Igual a `CARRO` no jogo.
BITOLA = (1.60, 1.76)
RAIO = 0.355
DE, ATE = -2.35, 2.35
MEIA_TEXTURA = 1.0

FORMA = Forma(
    largura=[(DE, .82), (-2.05, .885), (-1.375, .93), (-.55, .893), (.35, .885), (1.375, .915), (2.0, .885), (ATE, .82)],
    topo=[(DE, .865), (-2.2, .885), (-1.45, .925), (-.9, .93), (.6, .955), (.95, .95), (1.6, .915), (2.15, .85), (ATE, .80)],
    ombro=[(DE, .80), (-2.05, .825), (-1.35, .868), (-.65, .80), (.2, .80), (.9, .825), (1.5, .83), (2.1, .785), (ATE, .745)],
    fundo=[(DE, .40), (-2.0, .29), (-1.2, .2), (1.2, .2), (2.0, .235), (ATE, .29)],
    chanfro=.05,
)

LETRAS = {
    "C": [[(1, .15), (.75, 0), (.25, 0), (0, .2), (0, .8), (.25, 1), (.75, 1), (1, .85)]],
    "A": [[(0, 0), (.5, 1), (1, 0)], [(.2, .36), (.8, .36)]],
    "L": [[(0, 1), (0, 0), (.9, 0)]],
    "I": [[(.5, 0), (.5, 1)]],
    "9": [[(.05, .05), (.6, 0), (.95, .35), (1, .75), (.7, 1), (.3, 1), (0, .75), (.25, .48), (.7, .48), (.98, .68)]],
}


def pintura():
    """Azul-marinho, duas faixas com filete e as frestas das portas, do capô e da tampa."""
    larg, alt = 1024, 2048
    x = (0.5 - (np.arange(larg) + .5) / larg) * 2 * MEIA_TEXTURA
    z = DE + (np.arange(alt) + .5) / alt * (ATE - DE)
    X, Z = np.meshgrid(x, z)
    a = np.abs(X)
    px = np.empty((alt, larg, 3))
    px[:] = (.010, .006, .245)
    faixa = ((a > .105) & (a < .275)) | ((a > .305) & (a < .325))
    px[faixa] = (.95, .955, .985)

    def fresta(d, larga=.0032):
        px[np.abs(d) < larga] *= .16
        px[(d > larga) & (d < larga * 2.2)] *= .72

    lado = a > .80
    for zp in (.74, -.60):
        d = np.where(lado, Z - zp - .05 * (a - .8), 9)
        fresta(d)
    # Capô e tampa do porta-malas.
    for z0, z1, larga in ((.93, 2.16, .70), (-2.27, -1.50, .69)):
        borda = np.maximum(np.abs(Z - (z0 + z1) / 2) - (z1 - z0) / 2, a - larga)
        canto = np.hypot(np.maximum(np.abs(Z - (z0 + z1) / 2) - (z1 - z0) / 2 + .06, 0), np.maximum(a - larga + .06, 0)) - .06
        fresta(np.where(np.abs(Z - (z0 + z1) / 2) > (z1 - z0) / 2 - .06, np.where(a > larga - .06, canto, borda), borda))
    return px


def carroceria(mats):
    casca = FORMA.casca(estacoes=84, divide=(3, 3, 3, 4, 4, 3, 3, 3, 3, 2, 2))
    cabine = [(.60, -1.02), (.70, -.85), (.725, -.2), (.70, .45), (.60, .66)]
    contorno = m.suave(cabine + [(-x, z) for x, z in cabine[::-1]], 5, True)
    # Anti-horário visto de cima.
    contorno = [(x, z) for x, z in contorno][::-1]
    baixo = [(x * .97, z * .98) for x, z in contorno]
    cortes = [prisma(contorno, baixo, .27, 1.3, "couro")]
    for z in (-EIXO, EIXO):
        for lado in (1, -1):
            cortes.append(cilindro_do_eixo(z, RAIO + .012, .415, lado * .56, lado * 1.2))
    ob = cortada("lataria", casca, cortes, mats)
    uv_de_cima(ob, MEIA_TEXTURA, DE, ATE)
    barriga(ob)
    return ob


def paralamas():
    """Filete em volta de cada roda e o friso da soleira."""
    pecas = []
    for z0 in (-EIXO, EIXO):
        caminho = []
        for g in np.linspace(-28, 208, 40):
            a = np.radians(g)
            y, z = RAIO + .012 + .42 * np.sin(a), z0 + .42 * np.cos(a)
            meia = FORMA.meia_secao(z, 8)
            lado = meia[len(meia) // 3:]
            x = np.interp(-y, -lado[:, 1], lado[:, 0])
            caminho.append((x + .002, y, z))
        pecas += m.dos_dois_lados(m.tubo(caminho, m.retangulo(.022, .024, .009, 2), "azul", cima=(1, 0, 0)))
    soleira = [(float(FORMA.largura(z)) * .965 + .004, .235, z) for z in np.linspace(-.88, .88, 14)]
    pecas += m.dos_dois_lados(m.tubo(soleira, m.retangulo(.02, .05, .008, 2), "cromo"))
    # Maçaneta e lanterna lateral.
    pecas += m.dos_dois_lados(
        m.caixa(.03, .028, .15, .893, .735, -.42, "cromo", .012), m.caixa(.02, .045, .11, .882, .60, -2.0, "cromo", .009),
        m.caixa(.012, .03, .09, .894, .60, -2.0, "vermelho", .005))
    return pecas


def parachoque(z, y, alcance, avanco, alto=.115):
    """Barra cromada que abraça os cantos."""
    s = np.sign(z)
    meio = [(x, y, z + s * (avanco - .06 * (x / .8) ** 2)) for x in np.linspace(-.78, .78, 15)]
    canto = [(.865, y, z + s * (avanco - .085)), (.915, y, z + s * (avanco - .145)), (.938, y, z - s * .13), (.932, y, z - s * alcance)]
    caminho = [(-x, a, b) for x, a, b in canto[::-1]] + meio + canto
    caminho = m.suave(caminho, 3)
    if s < 0:
        caminho = caminho[::-1]
    secao = [(px, py) for px, py in m.retangulo(.055, alto, .024, 4)]
    return m.tubo(caminho, secao, "cromo", lisa=60)


def moldura(l, a, funda, x, y, z, s, aba=.022):
    """Caixa cromada aberta, com fundo recuado."""
    fora, dentro = m.retangulo(l, a, .022, 3), m.retangulo(l - 2 * aba, a - 2 * aba, .010, 3)
    aneis = [np.column_stack([p, np.full(len(p), h)]) for p, h in
             ((fora, -.03), (fora, funda - .008), (fora * [(l - .01) / l, (a - .01) / a], funda), (dentro, funda), (dentro, .004))]
    p = m.grade(aneis, "cromo", True, lisa=30)
    if s < 0:
        p.girar("y", 180)
    return p.mover(x, y, z)


def traseira():
    z = DE
    pecas = [parachoque(z, .485, .30, .075)]
    for lado in (1, -1):
        pecas.append(moldura(.50, .185, .035, lado * .515, .675, z, -1))
        for dentro, mat in ((-.115, "vermelho"), (.115, "leitoso")):
            pecas.append(m.caixa(.218, .135, .03, lado * (.515 + dentro), .675, z - .006, mat, .008))
        pecas.append(m.caixa(.010, .14, .04, lado * .515, .675, z - .012, "cromo", .003))
        for k in range(5):
            pecas.append(m.caixa(.215, .005, .006, lado * (.515 - .115), .627 + k * .024, z - .022, "vinho"))
        pecas.append(m.torno([(.0, -.004), (.026, 0), (.036, 0), (.039, -.01), (.039, -.36), (.0, -.36)], "cromo", 16).girar("y", 90).mover(lado * .47, .285, z - .10))
    # Emblema redondo, com a estrela do jogo.
    pecas.append(m.torno([(0, 0), (.036, 0), (.043, -.004), (.045, -.012), (.045, -.03)], "cromo", 28).girar("y", 90).mover(0, .685, z - .026))
    pecas.append(estrela(.032, .006).girar("y", 180).mover(0, .685, z - .027))
    pecas += placa(z - .085, .335)
    return pecas


def estrela(raio, fundo):
    a = np.pi / 2 + np.arange(10) * np.pi / 5
    r = np.where(np.arange(10) % 2, raio * .45, raio)
    p = np.stack([np.cos(a) * r, np.sin(a) * r], 1)
    return m.grade([np.column_stack([p, np.zeros(10)]), np.column_stack([p * .92, np.full(10, fundo)])], "vermelho", True, (False, True), 20)


def placa(z, y):
    pecas = [m.caixa(.44, .165, .014, 0, 0, 0, "cromo", .006), m.caixa(.42, .145, .018, 0, 0, 0, "placa", .004)]
    largura, altura, vao = .040, .088, .058
    texto = "CALI 99"
    x = -vao * (len(texto) - 1) / 2 - largura / 2
    for letra in texto:
        for risco in LETRAS.get(letra, []):
            caminho = [(x + px * largura, (py - .5) * altura, .010) for px, py in risco]
            pecas.append(m.tubo(caminho, [(.0065, -.004), (.0065, .004), (-.0065, .004), (-.0065, -.004)], "azul", cima=(0, 0, 1), lisa=20))
        x += vao
    return [p.girar("y", 180).girar("x", -8).mover(0, y, z) for p in pecas]


def frente():
    z = ATE
    pecas = [parachoque(z, .43, .30, .075, .10)]
    pecas.append(m.caixa(1.46, .20, .05, 0, .625, z - .014, "escuro", .015))
    pecas.append(moldura(1.52, .235, .03, 0, .625, z - .008, 1, .016))
    for k in range(6):
        pecas.append(m.caixa(.92, .007, .02, 0, .56 + k * .026, z + .012, "cinza", .003))
    pecas.append(m.caixa(.012, .19, .02, 0, .625, z + .012, "cinza", .003))
    for lado in (1, -1):
        farol = [(0, .034), (.05, .030), (.078, .016), (.084, .004)]
        pecas.append(m.torno(farol, "farol", 28).girar("y", -90).mover(lado * .62, .628, z + .004))
        pecas.append(m.torno([(.082, .004), (.090, .024), (.100, .018), (.102, -.02)], "cromo", 28).girar("y", -90).mover(lado * .62, .628, z + .006))
        pecas.append(m.caixa(.15, .045, .014, lado * .60, .50, z + .0, "ambar", .006))
    return pecas


def parabrisa():
    base = [(.735, .925, .60), (.70, .945, .71), (.45, .958, .80), (0, .962, .835)]
    topo = [(.655, 1.345, .24), (.62, 1.392, .235), (.42, 1.412, .285), (0, 1.418, .305)]
    espelha = lambda l: l + [(-x, y, z) for x, y, z in l[-2::-1]]
    b, t = m.suave(espelha(base), 5), m.suave(espelha(topo), 5)
    lateral = m.suave([base[0], (.705, 1.13, .425), (.668, 1.31, .262), (.648, 1.375, .235), (.60, 1.396, .24)], 5)
    aro = np.concatenate([lateral, m.suave([(.60, 1.396, .24), (.42, 1.412, .285), (0, 1.418, .305), (-.42, 1.412, .285), (-.60, 1.396, .24)], 6)[1:-1],
                          (lateral * [-1, 1, 1])[::-1]])
    vidro = m.grade([b, b * .5 + t * .5 + [0, .012, .012], t], "vidro", lisa=80)
    pecas = [vidro, m.tubo(aro, m.retangulo(.036, .044, .014, 3), "prata", cima=(0, .3, 1), lisa=60),
             m.tubo(b + [0, -.006, 0], m.circulo(.014, 8), "escuro")]
    # Retrovisor de dentro e os de fora.
    pecas += [m.caixa(.24, .062, .022, 0, 1.345, .285, "prata", .012), m.caixa(.22, .046, .004, 0, 1.345, .272, "espelho"),
              m.tubo([(0, 1.405, .30), (0, 1.37, .292)], m.circulo(.008, 6), "prata")]
    pecas += m.dos_dois_lados(
        m.caixa(.15, .098, .055, 1.0, .985, .46, "prata", .026, 3), m.caixa(.125, .076, .004, 1.0, .985, .431, "espelho"),
        m.tubo([(.90, .865, .50), (.94, .93, .485), (.97, .965, .475)], m.circulo(.012, 8), "prata"))
    # Limpadores deitados na base do vidro.
    for x in (.12, -.42):
        pecas.append(m.tubo([(x, .968, .845), (x + .2, .975, .83), (x + .38, .982, .79)], m.circulo(.006, 5), "escuro"))
    return pecas


def grelhas():
    """Duas entradas de ar cromadas em cima das faixas do capô."""
    pecas = []
    for lado in (1, -1):
        for k in range(4):
            z = 1.02 + k * .105
            y = float(FORMA.topo(z)) + .008
            pecas.append(m.caixa(.115, .030, .086, lado * .19, y, z, "cromo", .010).girar("x", 0))
            pecas.append(m.caixa(.098, .010, .066, lado * .19, y + .0125, z, "escuro", .004))
        pecas.append(m.caixa(.135, .022, .45, lado * .19, float(FORMA.topo(1.18)) - .001, 1.178, "escuro", .008).girar("x", 0))
    return pecas


def capota():
    """Capa bege da capota recolhida: almofada em U atrás dos bancos."""
    fora = m.suave([(.765, .60), (.785, .20), (.80, -.35), (.80, -.95), (.77, -1.25), (.62, -1.42), (.30, -1.455), (0, -1.46)], 5)
    dentro = m.suave([(.715, .60), (.732, .20), (.735, -.35), (.70, -.80), (.62, -.95), (.50, -1.0), (.25, -1.015), (0, -1.02)], 5)
    alto = m.curva([(-1.5, .045), (-1.2, .10), (-.9, .10), (-.5, .035), (.1, .016), (.7, .012)])
    aneis = []
    espelho = lambda a: np.concatenate([a, (a * [-1, 1])[-2::-1]])
    fora, dentro = espelho(fora), espelho(dentro)
    for (xf, zf), (xd, zd) in zip(fora, dentro):
        anel = []
        hd, hf = float(alto(zd)), float(alto(zf))
        for t, k in ((0, -.7), (.02, .35), (.10, .86), (.28, 1), (.72, 1), (.90, .86), (.98, .35), (1, -.7)):
            x, z = xd + (xf - xd) * t, zd + (zf - zd) * t
            h = hd + (hf - hd) * t
            base = min(float(FORMA.topo(z)), .93) - .012
            anel.append((x, base + h * k, z))
        aneis.append(anel)
    p = m.grade(aneis, "bege", True, (True, True), 70)
    # Costura em volta.
    linha = [(xd + (xf - xd) * .84, min(float(FORMA.topo(zd + (zf - zd) * .84)), .93) - .010 + float(alto(zd)) * .93, zd + (zf - zd) * .84) for (xf, zf), (xd, zd) in zip(fora, dentro)]
    return [p, m.tubo(linha[8:-8], m.circulo(.006, 5), "bege")]


def banco(x):
    """Banco concha com encosto alto e gomos."""
    largo = m.curva([(0, .235), (.3, .25), (.5, .235), (.68, .175), (.76, .13)])
    aneis = []
    for h in [*np.linspace(0, .62, 13), .66, .69, .715, .735, .75, .76]:
        l = float(largo(h))
        if h > .66:
            l *= np.sqrt(max(0.02, 1 - ((h - .66) / .105) ** 2)) * .35 + .65 if h < .755 else .5
        g = .055 if h < .70 else .055 * (1 - (h - .70) / .09)
        sec = []
        for a in np.linspace(0, 2 * np.pi, 22, endpoint=False):
            c, s = np.cos(a), np.sin(a)
            px = l * np.sign(c) * abs(c) ** .55
            gomo = .007 * np.cos(px / .058 * np.pi) if s > 0 and abs(px) < .17 and .12 < h < .55 else 0
            pz = g * np.sign(s) * abs(s) ** .6 + gomo + (.03 * (abs(px) / l) ** 4 if s > 0 else 0)
            sec.append((px, h, pz))
        aneis.append(sec)
    encosto = m.grade(aneis, "couro", True, (True, True), 60).girar("x", -14)
    borda = []
    for h in np.linspace(.06, .60, 12):
        borda.append((float(largo(h)) * 1.0, h, .0))
    debrum = m.tubo([*borda, (.19, .70, 0), (.10, .757, 0), (0, .765, 0), (-.10, .757, 0), (-.19, .70, 0), *[(-a, b, c) for a, b, c in borda[::-1]]],
                    m.circulo(.008, 6), "debrum", cima=(0, 0, 1)).girar("x", -14)
    assento = m.caixa(.50, .15, .50, 0, 0, .25, "couro", .055, 4)
    gomos = [m.caixa(.055, .02, .36, k * .066, .073, .27, "couro", .009, 3) for k in range(-2, 3)]
    return [p.mover(x, .46, -.62) for p in [encosto, debrum]] + [p.mover(x, .445, -.62) for p in [assento, *gomos]]


def interior():
    pecas = banco(.38) + banco(-.38)
    # Assoalho, túnel, console, alavanca.
    pecas += [m.caixa(1.36, .02, 1.62, 0, .283, -.18, "carpete"), m.caixa(.24, .20, 1.5, 0, .36, -.12, "couro", .05, 3),
              m.caixa(.17, .05, .62, 0, .475, .02, "escuro", .015), m.caixa(.12, .012, .17, 0, .503, .06, "cromo", .004),
              m.tubo([(0, .50, .07), (0, .60, .05), (0, .66, .02)], m.circulo(.009, 8), "cromo")]
    pecas.append(bola(.026, 0, .675, .015, "preto"))
    # Banco de trás e forros das portas.
    pecas += [m.caixa(1.15, .16, .30, 0, .46, -.86, "couro", .05, 3), m.caixa(1.2, .40, .09, 0, .70, -.985, "couro", .04, 3)]
    pecas += m.dos_dois_lados(m.caixa(.03, .06, .52, .70, .66, -.08, "couro", .015), m.tubo([(.70, .72, .20), (.672, .72, .20), (.655, .70, .10)], m.circulo(.008, 6), "cromo"),
                              m.caixa(.012, .012, 1.0, .708, .80, -.12, "cromo", .004))
    # Painel: capuz acolchoado, mostradores e porta-luvas.
    perfil = [(.62, .945), (.44, .945), (.375, .915), (.38, .885), (.42, .865), (.44, .70), (.52, .60), (.62, .60)]
    pecas.append(m.grade([[(x, y, z) for z, y in perfil] for x in np.linspace(.70, -.70, 9)], "couro", True, (True, True), 30))
    pecas.append(m.caixa(.42, .16, .02, .38, .785, .422, "escuro", .012).girar("x", 0))
    for x, r in ((.47, .062), (.29, .062), (.38, .030)):
        pecas.append(m.torno([(0, 0), (r, 0), (r + .006, .010), (r + .010, .004), (r + .010, -.012)], "cromo", 24).girar("y", 90).mover(x, .785, .408))
        pecas.append(m.torno([(0, .003), (r * .97, .003)], "mostrador", 24).girar("y", 90).mover(x, .785, .407))
    pecas += [m.caixa(.42, .015, .012, -.36, .80, .424, "cromo", .004), m.caixa(.18, .06, .02, 0, .80, .424, "cinza", .008)]
    # Coluna da direção.
    pecas.append(m.tubo([(.38, .912, .085), (.38, .79, .32), (.38, .74, .43)], m.circulo(.026, 12), "couro"))
    return pecas


def bola(r, x, y, z, mat, n=14):
    p = [(r * np.sin(a), -r * np.cos(a)) for a in np.linspace(0, np.pi, 9)]
    return m.torno(p, mat, n, 80).mover(x, y, z)


def assoalho():
    """O que se vê de baixo nos saltos: chapa, cardã, eixo, escapamento e silencioso."""
    pecas = [m.caixa(1.1, .05, 2.0, 0, .205, 0, "escuro", .015)]
    pecas += [m.tubo([(0, .19, .9), (0, .185, -1.2)], m.circulo(.036, 10), "cinza"), bola(.13, 0, .235, -EIXO, "cinza", 18),
              m.tubo([(-.62, RAIO - .02, -EIXO), (.62, RAIO - .02, -EIXO)], m.circulo(.038, 10), "cinza"),
              m.tubo([(-.60, .20, EIXO), (.60, .20, EIXO)], m.circulo(.03, 8), "cinza"),
              m.caixa(.42, .16, .70, 0, .21, 1.15, "cinza", .05, 3)]
    for lado in (1, -1):
        pecas += [m.tubo([(lado * .2, .20, .9), (lado * .36, .175, .3), (lado * .36, .175, -.9), (lado * .47, .30, -1.5), (lado * .47, .285, -2.40)], m.circulo(.026, 8), "aluminio"),
                  m.caixa(.17, .10, .55, lado * .36, .18, -.35, "aluminio", .045, 3)]
    return pecas


def roda():
    """Pneu largo e roda de cinco raios. Eixo em X, face para +X. O `torno` olha para fora quando o perfil vai de +X para -X."""
    r, m0 = RAIO, .135
    pneu = [(.222, m0 - .018), (.25, m0 - .003), (.30, m0), (r - .022, m0 - .010), (r - .004, m0 - .032), (r, m0 - .06)]
    pecas = [m.torno(pneu + [(a, -x) for a, x in pneu[::-1]], "pneu", 44, 50)]
    for x in (-.055, -.019, .019, .055):
        pecas.append(m.torno([(r + .0006, x + .005), (r + .0006, x - .005)], "preto", 44, 50))
    pecas.append(m.torno([(.240, m0 - .004), (.243, m0 - .001), (.251, m0 + .0008), (.256, m0 - .002)], "branco", 44))
    # Aro: a aba de fora, o tambor que se vê por dentro e, por trás, a chapa escura que fecha o miolo.
    pecas.append(m.torno([(.198, m0 - .05), (.206, m0 - .022), (.216, m0 - .006), (.226, m0 - .010), (.228, m0 - .02)], "cromo", 44, 40))
    pecas.append(m.torno([(.196, .0), (.198, m0 - .05)], "cinza", 44, 40))
    pecas.append(m.torno([(0, .012), (.200, .012)], "escuro", 32))
    pecas.append(m.torno([(.226, -m0 + .02), (.20, -m0 + .035), (.196, -.02), (.15, -.02), (.15, -.075), (.13, -.09), (0, -.09)], "escuro", 32, 30))
    fora = m0 - .12
    for k in range(5):
        a = k * 72
        braco = m.grade([[(.030, y0, -w), (.030, y0, w), (x + fora, y0, w * .72), (x + fora, y0, -w * .72)] for y0, w, x in ((.03, .046, .086), (.10, .037, .080), (.17, .044, .088), (.206, .060, .096))],
                        "aluminio", True, (True, True), 30)
        pecas.append(braco.girar("x", a))
        pecas.append(bola(.010, .088 + fora, .058, 0, "cromo", 8).girar("x", a + 36))
    pecas.append(m.torno([(0, .106 + fora), (.022, .104 + fora), (.036, .094 + fora), (.044, .074 + fora), (.046, .03)], "cromo", 20))
    return pecas


def volante():
    """Aro fino de três raios, no plano XY. A frente olha para o motorista (-Z)."""
    a = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    aro = np.stack([np.cos(a) * .17, np.sin(a) * .17, np.zeros(40)], 1)
    pecas = [m.tubo(aro, m.circulo(.0125, 10), "volante", True, (0, 0, 1), 80)]
    for g in (-90, 20, 160):
        t = np.radians(g)
        d = np.array([np.cos(t), np.sin(t), 0])
        pecas.append(m.tubo([d * .03 + [0, 0, .012], d * .165], [(.013, -.002), (.013, .002), (-.013, .002), (-.013, -.002)], "cromo", cima=(0, 0, 1), lisa=20))
    pecas.append(m.torno([(0, -.022), (.026, -.020), (.036, -.008), (.036, .04)][::1], "preto", 20).girar("y", 90).girar("y", 180))
    return pecas


def montar(mats):
    lataria = carroceria(mats)
    resto = m.objeto("resto", [*paralamas(), *traseira(), *frente(), *parabrisa(), *grelhas(), *capota(), *interior(), *assoalho()], mats)
    corpo = juntar("corpo", [lataria, resto])
    return [corpo, m.objeto("roda", roda(), mats), m.objeto("volante", volante(), mats)]
