"""Os quatro personagens: medidas, cores e desenhos de cada um."""
import numpy as np

import corpo as co
import roupa as ro
from malha import cor, misturar, rampa, ruido


def _faixa_braco(c, p, lado, de, ate):
    """Posição ao longo do braço (0 a 1 na faixa) e ângulo em volta dele."""
    l = "l" if lado == "E" else "r"
    a, b = c.jt[f"{l}-shoulder"], c.jt[f"{l}-elbow"]
    if de < 0:
        a, b, de, ate = c.jt[f"{l}-elbow"], c.jt[f"{l}-hand"], -de, -ate
    d = b - a
    t = ((p - a) @ d) / (d @ d)
    e1 = np.cross(d, [0, 0, 1.0])
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(d, e1) / np.linalg.norm(d)
    perto = np.linalg.norm(p - a - t[..., None] * d, axis=-1) < 0.075
    g = np.arctan2((p - a) @ e2, (p - a) @ e1)
    return np.where(perto, (t - de) / (ate - de), -9), g


def _tinta(img, m, forca=0.80):
    return misturar(img, cor("#1a1f2b"), np.clip(m, 0, 1) * forca)


def _linha(d, larg, macio=0.0008):
    return rampa(np.abs(d), larg + macio, larg - macio)


def faixa_dentes(img, c, p, lado, de, ate, dentes=9):
    t, g = _faixa_braco(c, p, lado, de, ate)
    zig = np.abs(((g / (2 * np.pi) * dentes) % 1) - 0.5) * 2
    m = (t > 0) & (t < 1) & ((t < 0.14) | (t > 0.86) | (t - 0.16 < zig * 0.68))
    return _tinta(img, m)


def faixa_lisa(img, c, p, lado, de, ate):
    t, _ = _faixa_braco(c, p, lado, de, ate)
    return _tinta(img, (t > 0) & (t < 1))


def faixa_onda(img, c, p, lado, de, ate, ondas=5):
    t, g = _faixa_braco(c, p, lado, de, ate)
    m = np.zeros(t.shape)
    for k in (0.2, 0.5, 0.8):
        m = np.maximum(m, _linha(t - k - 0.10 * np.sin(g * ondas), 0.07, 0.02))
    return _tinta(img, m)


def sol_nas_costas(img, c, p, costas):
    """Sol de doze raios entre as escápulas."""
    cy = c.jt["l-shoulder"][1] - 0.075
    x, y = p[..., 0], p[..., 1] - cy
    r, a = np.hypot(x, y), np.arctan2(x, y)
    m = _linha(r - 0.034, 0.0042)
    m = np.maximum(m, _linha(r - 0.021, 0.0022))
    m = np.maximum(m, rampa(r, 0.0105, 0.0090))
    k = a / (2 * np.pi) * 12
    alterna = np.round(k) % 2 == 0
    comp = np.where(alterna, 0.105, 0.080)
    meia = 0.0150 * np.clip((comp - r) / (comp - 0.044), 0, 1)
    m = np.maximum(m, rampa(np.abs((k - np.round(k)) * 2 * np.pi / 12 * r), meia + .0006, meia - .0006) * (r > 0.044) * (r < comp))
    return _tinta(img, m * costas, 0.78)


def ondas_nas_costas(img, c, p, costas):
    """Três ondas de ponta a ponta das escápulas."""
    cy = c.jt["l-shoulder"][1] - 0.045
    x, y = p[..., 0], p[..., 1] - cy
    m = np.zeros(x.shape)
    for k, meia in enumerate((0.135, 0.110, 0.080)):
        fase = x / 0.045
        crista = (np.abs(((fase + 0.5 * (k % 2)) % 1) - 0.5) * 2) ** 1.8 * 0.021
        d = y + k * 0.034 + 0.012 - crista
        m = np.maximum(m, _linha(d, 0.0052 * np.clip((meia - np.abs(x)) / 0.05, 0, 1)) * (np.abs(x) < meia))
    return _tinta(img, m * costas, 0.78)


def pintor_pele(tom, cabelo, sobrancelha, barba, raspado, desenhos, volume=1.0):
    def pintar(c, mapa):
        p, ao, curva = mapa["p"], mapa["ao"], mapa["curva"]
        img = np.ones(p.shape) * tom
        img = img * (0.94 + 0.12 * ruido(p, 38, 1))[..., None] * (0.965 + 0.07 * ruido(p, 330, 2))[..., None]
        # Músculo desenhado na textura: vincos escurecem e relevos clareiam.
        img = misturar(img, tom * [0.42, 0.30, 0.27], rampa(curva, 0.0004, 0.0042) * min(0.34 * volume, 0.9))
        img = misturar(img, np.minimum(tom * [1.22, 1.20, 1.18], 1), rampa(-curva, 0.0004, 0.0034) * min(0.40 * volume, 0.9))
        img = misturar(img, tom * [0.36, 0.22, 0.20], np.clip(1 - ao, 0, 1) ** 1.3 * min(0.70 * volume, 0.95))
        ox, oy, oz = c.olho
        x, y, z = p[..., 0], p[..., 1] - oy, p[..., 2]
        ax = np.abs(x)
        frente = (z > oz - 0.045) & (y > -0.14) & (ax < 0.09)
        torso = y < -0.19
        for s in (1, -1):  # mamilos
            d = np.hypot(x - s * 0.098, y + 0.415)
            img = misturar(img, tom * [0.62, 0.42, 0.40], rampa(d, 0.0135, 0.0095) * (z > 0.02) * torso)
        # Rosto
        img = misturar(img, tom * [0.95, 0.66, 0.60], rampa(np.hypot((ax - 0.040) / 1.2, y + 0.040), 0.030, 0.0) * frente * 0.35)
        arco = 0.0195 + 0.0055 * np.sin(np.clip((ax - 0.012) / 0.045, 0, 1) * np.pi * 0.62)
        grossura = 0.0052 * rampa(ax, 0.060, 0.040) * rampa(ax, 0.009, 0.016) + 0.0006
        pelo = 0.8 + 0.4 * ruido(p * [3, 1, 1], 260, 8)
        img = misturar(img, sobrancelha, rampa(np.abs(y - arco), grossura + .0014, grossura - .0008) * (ax < .058) * (ax > .010) * frente * np.clip(pelo, 0, 1))
        olho = ((ax - ox) / 0.0175) ** 2 + ((y - 0.0005) / 0.0082) ** 2
        img = misturar(img, tom * [0.30, 0.18, 0.17], rampa(olho, 1.6, 0.95) * frente * 0.55)
        boca = co.BOCA
        lx = np.clip(ax / 0.0265, 0, 1)
        lab = np.abs(y - boca - 0.0008) / (0.0088 * np.sqrt(np.maximum(1 - lx ** 2.2, 1e-4)) + 1e-4)
        img = misturar(img, tom * [0.84, 0.58, 0.54], rampa(lab, 1.15, 0.8) * (ax < .0265) * frente * 0.7)
        img = misturar(img, tom * [0.26, 0.12, 0.12], rampa(np.abs(y - boca), .0016, .0006) * (ax < .025) * frente * 0.85)
        if "forro" in mapa:
            img = misturar(img, [0.13, 0.03, 0.035], rampa(mapa["forro"], 0.35, 0.75))
        if barba:
            m = rampa(y, -0.030, -0.055) * rampa(z, oz - 0.105, oz - 0.060) * rampa(y, -0.165, -0.125) * rampa(np.hypot((y - boca) / .012, ax / .031), .9, 1.25)
            img = misturar(img, cabelo * 0.8, m * barba * (0.5 + 0.7 * ruido(p, 520, 4)))
        m = co.couro(c, p) * (c.olho[1] - 0.09 < p[..., 1])
        img = misturar(img, cabelo * (0.75 + 0.5 * ruido(p, 480, 5))[..., None], m * raspado)
        costas = (z < c.jt["l-shoulder"][2] - 0.02) & torso
        for d in desenhos:
            img = d(img, c, p, costas) if d in (sol_nas_costas, ondas_nas_costas) else d(img, c, p)
        return img
    return pintar


def _curto(grosso):
    ang, alt = co.CONTORNO

    def ponta(c, sobra=0.0):
        return lambda a: c.olho[1] + np.interp(a, ang, alt) - sobra

    def volume(a, t):
        return grosso * (0.75 + 0.25 * np.sin(t * np.pi)) * (1 - rampa(t, 0.80, 1.0)) + 0.0012 - 0.002 * (t > 0.99)
    return ponta, volume


FOSCO = 0.92  # sem brilho de plástico: o volume vem da luz e da pintura
VOLUME = 1.45
TRONCO = dict(ombro=0.017, cintura=0.13, braco=0.08)


def ray():
    c = co.Corpo({"torso-vshape-incr": 0.0, "head-oval": 0.5, "head-fat-decr": 0.3}, **TRONCO)
    tom, castanho = cor("#cc9878"), cor("#4a3a20")
    pele = co.pele(c, 0.985, (0.17, 0.44), pintor_pele(tom, cor("#8a6d40"), cor("#6b5230"), 0.10, 0.5, [
        ondas_nas_costas, lambda i, c, p: faixa_dentes(i, c, p, "E", 0.46, 0.62),
        lambda i, c, p: faixa_dentes(i, c, p, "D", 0.46, 0.62)], VOLUME), aspereza=FOSCO, sobe=0.07)
    fios = ([0, 8, 20, 34, 50, 66, 84, 110, 140, 180],
            [.020, .006, -.004, -.010, -.034, -.050, -.056, -.062, -.078, -.086])

    def volume(a, t):
        return 0.006 * (0.6 + 0.4 * np.sin(t * np.pi)) * (1 - rampa(t, 0.9, 1)) + 0.001
    couro = co.cabelo(c, 30, 7, lambda a: c.olho[1] + max(np.interp(a, *co.CONTORNO), -.055), volume, castanho,
                      cor("#8a7446"), cor("#1c150c"))

    def ponta(sobra):
        return lambda a: c.olho[1] + np.interp(a, *fios) + sobra
    tons = [cor("#2a2115"), cor("#857250"), cor("#d3c39a"), cor("#fbf0d6")]
    cab = co.juntar(couro, co.mechas(c, [
        (30, ponta(-.004), .009, .0150, [.60, .30, .10, 0]), (34, ponta(.004), .0155, .0125, [.26, .24, .34, .16]),
        (22, ponta(.018), .022, .0090, [.16, .14, .36, .34])], tons))
    calca = ro.calca(c, 0.985, 0.335, lambda y: np.interp(y, [.33, .55, .85], [.080, .088, .10]), 0.016, sobe=0.07,
                     pintar=lambda c, mp, ci, ba: ro.pano(mp, cor("#1d1c21"), cor("#3a3840")))
    botas = ro.calcados(c, 0.235, (cor("#2a2624"), cor("#8a8478"), cor("#8a7446"), cor("#57493a")), ro.pintar_bota)
    return [pele, co.olhos(c, cor("#5b7f8c"), True), cab, calca, botas]


def dutch():
    c = co.Corpo({"head-square": 0.6, "universal-male-young-maxmuscle-minweight": 0.9, "torso-vshape-incr": 0.0,
                  "universal-male-young-averagemuscle-minweight": 0.1, "torso-muscle-dorsi-incr": 0.2}, **TRONCO)
    tom, escuro = cor("#c28c6e"), cor("#1d1613")
    pele = co.pele(c, 1.005, None, pintor_pele(tom, escuro, cor("#2a1d16"), 0.30, 0.92, [
        sol_nas_costas, lambda i, c, p: faixa_onda(i, c, p, "E", 0.30, 0.56)], VOLUME), aspereza=FOSCO, sobe=0.05)
    ponta, vol = _curto(0.0035)
    cab = co.cabelo(c, 40, 8, ponta(c), vol, cor("#2a201b"), cor("#4a382d"), cor("#14100e"), contraste=0.5)
    azul = cor("#1c2a5c")

    def pinta(c, mp, ci, ba):
        img = ro.pano(mp, azul, cor("#31468a"))
        x, y, z = np.moveaxis(mp["p"], -1, 0)
        topo = ci + ro.alta_no_cos(np.arctan2(x, z - c.jt["l-upper-leg"][2] - 0.005), 0.05)
        return misturar(img, azul * 0.55, _linha(y - topo + 0.034, 0.0022))
    calca = ro.calca(c, 1.005, 0.092, lambda y: np.interp(y, [.09, .5, .85], [.076, .079, .092]), 0.010, dobra=0.008,
                     pintar=pinta, semente=4, sobe=0.05)
    tenis = ro.calcados(c, 0.098, (cor("#e4e2dc"), cor("#f4f2ec"), cor("#8f979f"), cor("#d6d4ce")), ro.pintar_tenis)
    return [pele, co.olhos(c, cor("#4d6a7a"), True), cab, calca, tenis]


def milo():
    c = co.Corpo({"universal-male-young-maxmuscle-minweight": 0.45, "universal-male-young-averagemuscle-minweight": 0.55,
                  "torso-vshape-incr": 0.0, "head-rectangular": 0.7, "head-fat-decr": 0.4, "stomach-tone-incr": 0.3}, **TRONCO)
    tom, preto = cor("#c69278"), cor("#0f0d10")
    pele = co.pele(c, 1.038, None, pintor_pele(tom, preto, cor("#17120f"), 0.22, 0.95, [
        lambda i, c, p: faixa_onda(i, c, p, "D", 0.22, 0.44), lambda i, c, p: faixa_lisa(i, c, p, "E", -0.62, -0.70)], VOLUME), aspereza=FOSCO)
    ponta, vol = _curto(0.013)
    cab = co.cabelo(c, 40, 9, ponta(c, 0.004), vol, preto * 1.3, cor("#3d3a4a"), preto * 0.5, mecha=0.003)
    jeans = cor("#1a2a72")

    def pinta(c, mp, ci, ba):
        img = ro.pano(mp, jeans, cor("#2f4798"), 0.14)
        x, y, z = np.moveaxis(mp["p"], -1, 0)
        costura = np.zeros(x.shape)
        costas = mp["n"][..., 2] < -0.35
        bx, by = np.abs(np.abs(x) - 0.082), y - (ci - 0.135)
        costura = np.maximum(costura, _linha(np.maximum(bx - 0.050, np.abs(by) - 0.055), 0.0015) * costas)
        costura = np.maximum(costura, _linha(y - ci + 0.036, 0.0015))
        img = misturar(img, jeans * 0.45, costura * 0.9)
        for rx, ry in ((0.034, 0.055), (0.130, 0.055)):
            d = np.hypot(np.abs(x) - rx, by - ry)
            img = misturar(img, cor("#d9cfa8"), rampa(d, 0.0055, 0.0040) * costas)
        return img
    calca = ro.calca(c, 0.965, 0.086, lambda y: np.interp(y, [.08, .3, .55, .85], [.081, .085, .090, .104]), 0.018,
                     queda=0.055, dobra=0.014, pintar=pinta, semente=7)
    tenis = ro.calcados(c, 0.100, (cor("#2747a8"), cor("#f2f0ea"), cor("#e4e4ea"), cor("#dcdad4")), ro.pintar_tenis)
    return [pele, co.olhos(c, cor("#4a3322"), True), cab, ro.elastico(c, 0.950, 1.040), calca, tenis]


def buck():
    c = co.Corpo({"universal-male-young-maxmuscle-minweight": 0.85, "universal-male-young-averagemuscle-averageweight": 0.15,
                  "universal-male-young-averagemuscle-minweight": 0.0, "torso-vshape-incr": 0.1,
                  "torso-muscle-dorsi-incr": 0.3, "head-triangular": 0.5}, **TRONCO)
    tom, castanho = cor("#cf9f80"), cor("#2b1d14")
    pele = co.pele(c, 1.010, None, pintor_pele(tom, castanho, cor("#2b1d14"), 0.26, 0.9, [
        lambda i, c, p: faixa_lisa(faixa_lisa(i, c, p, "E", 0.34, 0.43), c, p, "E", 0.47, 0.50),
        lambda i, c, p: faixa_dentes(i, c, p, "D", 0.32, 0.54, 7)], VOLUME), aspereza=FOSCO, sobe=0.045)
    ponta, vol = _curto(0.005)
    cab = co.cabelo(c, 36, 7, ponta(c), vol, castanho * 1.3, cor("#5b412c"), castanho * 0.6)
    calca = ro.calca(c, 1.010, 0.086, lambda y: np.interp(y, [.08, .3, .55, .85], [.081, .086, .090, .102]), 0.017,
                     dobra=0.012, pintar=lambda c, mp, ci, ba: ro.pano(mp, cor("#17161b"), cor("#34323c")), semente=11, sobe=0.045)
    tenis = ro.calcados(c, 0.102, (cor("#17171b"), cor("#f2f0ea"), cor("#efede6"), cor("#8c8a88")), ro.pintar_tenis)
    return [pele, co.olhos(c, cor("#3d4a3a"), True), cab, co.chapeu(c), calca, tenis]


ELENCO = {"ray": ray, "dutch": dutch, "milo": milo, "buck": buck}
