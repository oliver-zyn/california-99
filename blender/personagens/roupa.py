"""Calça, elástico e calçados, feitos por anéis em volta do corpo."""
import numpy as np
from mathutils import Vector

import malha as m
from esqueleto import INDICE
from malha import Peca, alta_no_cos, cor, misturar, rampa, ruido

LADO, PONTE = 18, 4  # vértices de meia volta do quadril e da costura entre as pernas


def _raio(bvh, centro, ang, longe=0.30):
    d = Vector((np.sin(ang), 0, np.cos(ang)))
    h = bvh.ray_cast(Vector(centro) + d * longe, -d, longe)
    return longe - h[3] if h[0] is not None else 0.0


def _pesos_cos(c, p, faces, voltas=1):
    """Na cintura o pano segue a pele: com pesos próprios, ela atravessaria o cós quando a coluna dobra."""
    return m.suavizar(m.transferir(p, c.bvh, c.v, c.f, c.w), m.vizinhos(len(p), faces), voltas)


def _pesos_calca(c, p, faces, lado, cintura, gancho, barra):
    """Pesos só pela posição, contínuos do cós à barra. `lado`: 1 e -1 nas pernas, 0 no quadril e na costura.

    Copiar da pele mais próxima daria a perna errada na parte de dentro, onde as duas quase se encostam.
    """
    x, y, z = p.T
    zq = c.jt["l-upper-leg"][2]
    meio = c.jt["l-upper-leg"][1] - 0.045 + np.clip(z - zq, -0.12, 0.12) * 0.35
    coxa = rampa(y, meio + 0.10, meio - 0.13)
    esquerda = rampa(x, -0.055, 0.055)
    desce = rampa(y, gancho, gancho - 0.12)
    esquerda = np.where(lado == 0, esquerda, esquerda * (1 - desce) + (lado > 0) * desce)
    costura = np.exp(-(x / 0.035) ** 2) * (1 - desce)
    coxa = coxa * (1 - 0.45 * costura)
    joelho = c.jt["l-knee"][1]
    canela = rampa(y, joelho + 0.07, joelho - 0.07)
    w = np.zeros((len(p), m.N_OSSOS))
    w[:, INDICE["quadril"]] = 1 - coxa
    # A barra acompanha um pouco o pé, para o cano do tênis não furar o pano. Muito, ela esconderia a sola na corrida.
    pe = 0.55 * rampa(y, barra + 0.16, barra + 0.02) * (barra < 0.12)
    for l, k in (("E", esquerda), ("D", 1 - esquerda)):
        w[:, INDICE[f"coxa_{l}"]] = coxa * k * (1 - canela)
        w[:, INDICE[f"canela_{l}"]] = coxa * k * canela * (1 - pe)
        w[:, INDICE[f"pe_{l}"]] = coxa * k * canela * pe
    alto = rampa(y, cintura - 0.110, cintura - 0.060)[:, None]
    return m.limitar(w * (1 - alto) + _pesos_cos(c, p, faces) * alto)


def calca(c, cintura, barra, perna, folga, queda=0.02, dobra=0.010, pintar=None, res=512, semente=1, sobe=0.0):
    """`perna(y)` é o raio mínimo do pano na altura y; `queda`, quanto o gancho desce além do corpo.

    `sobe` levanta o cós acima de `cintura` para cobrir o começo das nádegas.
    """
    j = c.jt
    quadril, joelho, torno = j["l-upper-leg"], j["l-knee"], j["l-ankle"]
    h = c.bvh.ray_cast(Vector((0, 0.3, quadril[2])), Vector((0, 1, 0)))
    gancho = h[0].y - queda
    zc = quadril[2] + 0.005
    ang = np.arange(2 * LADO) * np.pi / LADO

    def pano(p, forca=1.0):
        q = p * [1, 1.7, 1]
        return ((ruido(q, 15, semente) - 0.5) * 1.3 + (ruido(q, 34, semente + 1) - 0.5) * 0.6) * dobra * forca

    linhas_q = 7
    ys = cintura - (cintura - gancho) * np.linspace(0, 1, linhas_q) ** 1.05
    v, cai = [], np.zeros(2 * LADO)
    for k, y in enumerate(ys):
        alto = 1 - k / (linhas_q - 1)
        yy = y + (alta_no_cos(ang, sobe) - 0.010 * np.cos(ang)) * alto
        # Com o cós levantado, o raio se mede onde o vértice vai ficar; sem isso, na altura do anel.
        r = np.array([_raio(c.bvh, (0, h_, zc), a) for h_, a in zip(yy if sobe else np.full(2 * LADO, y), ang)])
        r = m.suavizar(r, np.array([(i, (i + s) % (2 * LADO)) for i in range(2 * LADO) for s in (1, -1)]), 2)
        ease = 0.009 + (folga - 0.009) * rampa(k / (linhas_q - 1), 0, 0.8)
        cai = np.maximum(r + ease, cai - (0.0 if k == 0 else (ys[k - 1] - y) * 0.30))
        anel = np.stack([cai * np.sin(ang), yy, cai * np.cos(ang) + zc], 1)
        if k > 1:
            anel[:, [0, 2]] += (np.stack([np.sin(ang), np.cos(ang)], 1) * pano(anel)[:, None])
        v.append(anel)
    topo = v[-1]
    t = np.arange(1, PONTE + 1) / (PONTE + 1)
    ponte = topo[LADO] * (1 - t)[:, None] + topo[0] * t[:, None]
    ponte[:, 0] = 0
    ponte[:, 1] -= 0.018 * np.sin(np.pi * t)

    n_perna = LADO + 1 + PONTE
    fi = np.radians(np.concatenate([np.linspace(-58, 238, LADO + 1), 238 + (302 - 238) * t]))
    alt = gancho - barra
    marcos = np.concatenate([np.linspace(0.05, 0.42, 6), np.linspace(0.50, 0.66, 4), np.linspace(0.74, 1, 7)])
    if alt < 0.62:
        marcos = np.linspace(0.07, 1, 13)
    anel0 = np.concatenate([topo[:LADO + 1], ponte])
    legs, ant = [], None
    for s in marcos:
        y = gancho - alt * s
        eixo = np.array([np.interp(-y, [-quadril[1], -joelho[1], -torno[1]], [a, b, d])
                         for a, b, d in zip(quadril, joelho, torno)])
        eixo[1] = y
        corpo = np.array([_raio(c.bvh, eixo, a, 0.17) for a in fi])
        if y < torno[1] + 0.06:
            corpo = np.minimum(corpo, perna(y) - folga)  # o pé sai pela boca da calça, não a empurra
        r = np.maximum(corpo + folga * 0.7, perna(y))
        if ant is not None:
            r = np.maximum(r, ant[0] - (ant[1] - y) * 0.22)
        ant = r, y
        anel = eixo + np.stack([r * np.sin(fi), 0 * r, r * np.cos(fi)], 1)
        # Achata a metade de dentro, para as pernas largas não se cruzarem.
        entra = np.minimum(anel[:, 0] - eixo[0], 0)
        anel[:, 0] -= entra * (1 - min(1, (eixo[0] - 0.006) / max(-entra.min(), 1e-6)))
        k = rampa(s, 0.0, 0.26)
        reto = anel0 + [0, 0, 0]
        reto = np.stack([reto[:, 0] + (eixo[0] - quadril[0]) * s, np.full(n_perna, y), reto[:, 2]], 1)
        anel = reto * (1 - k) + anel * k
        rad = np.stack([np.sin(fi), 0 * fi, np.cos(fi)], 1)
        fundo = np.exp(-(y - barra) / 0.075) if perna(barra) and barra < 0.12 else 0
        ondas = 0.0085 * fundo * np.sin((y + 0.012 * np.sin(fi * 2 + 1)) / 0.043 * 2 * np.pi)
        anel += rad * (pano(anel, k) + ondas)[:, None]
        if s == 1:
            anel[:, 1] += (0.020 if barra < 0.12 else 0.004) * np.cos(fi)
        legs.append(anel)
    dentro = legs[-1].copy()
    centro = dentro.mean(0)
    dentro = centro + (dentro - centro) * 0.90 + [0, 0.012, 0]
    legs.append(dentro)

    labio = v[0].copy()
    labio[:, [0, 2]] = (labio[:, [0, 2]] - [0, zc]) * 0.95 + [0, zc]
    labio[:, 1] -= 0.012
    verts = [labio] + v
    f, uv = m.grade(linhas_q + 1, 2 * LADO, inverter=True)
    uv = [(a, 0.76 + 0.23 * b) for a, b in uv]
    base = (linhas_q) * 2 * LADO
    conta = (linhas_q + 1) * 2 * LADO
    verts.append(ponte)
    ip = np.arange(conta, conta + PONTE)
    conta += PONTE
    for lado, sinal in (("E", 1), ("D", -1)):
        idx = [np.concatenate([base + (np.arange(LADO + 1) * sinal) % (2 * LADO), ip])]
        for anel in legs:
            verts.append(anel * [sinal, 1, 1])
            idx.append(np.arange(conta, conta + n_perna))
            conta += n_perna
        u0 = 0.0 if sinal > 0 else 0.5
        for i in range(len(idx) - 1):
            for k in range(n_perna):
                k2 = (k + 1) % n_perna
                q = [idx[i][k2], idx[i][k], idx[i + 1][k], idx[i + 1][k2]]
                a, b = (k + 1) / n_perna, k / n_perna
                y0, y1 = 0.75 * (1 - i / (len(idx) - 1)), 0.75 * (1 - (i + 1) / (len(idx) - 1))
                cc = [(u0 + a * 0.49, y0), (u0 + b * 0.49, y0), (u0 + b * 0.49, y1), (u0 + a * 0.49, y1)]
                if sinal < 0:
                    q, cc = q[::-1], cc[::-1]
                f.append([int(x) for x in q])
                uv += cc
    v = np.concatenate(verts)
    lado = np.repeat([0, 1, -1], [(linhas_q + 1) * 2 * LADO + PONTE, len(legs) * n_perna, len(legs) * n_perna])
    w = _pesos_calca(c, v, f, lado, cintura, gancho, barra)
    w[:2 * LADO] = w[2 * LADO:4 * LADO]
    p = Peca("calca", v, f, uv, w, aspereza=0.85, dupla=True)
    p.n = m.normais(v, f)
    ao = m.oclusao(v, p.n, m.arvore(v, f), 32, 0.16)
    mapa, cheio = m.rasterizar(p, (res, res), ao=ao)
    p.imagem = m.sangrar(np.clip(pintar(c, mapa, cintura, barra), 0, 1), cheio)
    return p


def pano(mapa, base, claro, trama=0.10, semente=1):
    """Cor do tecido: trama fina, vincos que descem pela perna e sombra nas partes fechadas."""
    p = mapa["p"]
    torto = p + 0.02 * (ruido(p, 9, semente + 5) - 0.5)[..., None]
    desce = ruido(torto * [1, 0.16, 1], 30, semente) * 0.6 + ruido(torto * [1, 0.22, 1], 64, semente + 1) * 0.4
    largo = ruido(p, 5, semente + 2)
    img = np.ones(p.shape) * base
    img = misturar(img, claro, rampa(desce * 0.7 + largo * 0.3, 0.46, 0.78) * 0.50)
    img = img * (0.72 + 0.28 * rampa(desce, 0.20, 0.46))[..., None]
    img = img * (1 - trama + 2 * trama * ruido(p, 420, 9))[..., None]
    return img * (0.42 + 0.58 * mapa["ao"])[..., None]


def elastico(c, de, ate):
    """Cós xadrez da cueca, que aparece acima da calça."""
    n = 4 * LADO
    ang = np.arange(n) * 2 * np.pi / n
    zc = c.jt["l-upper-leg"][2] + 0.005
    v = []
    # O elástico franze o pano: dobras miúdas em cima, que somem perto da calça.
    franze = 0.0022 * np.sin(ang * 13) + 0.0014 * np.sin(ang * 8 + 1)
    aneis = ((ate - 0.006, -0.004, 1), (ate, 0.004, 1), (ate - 0.010, 0.0085, .8), (ate - 0.024, 0.0070, .5),
             ((de + ate) / 2, 0.0090, 1), (de + 0.018, 0.0075, .4), (de, 0.001, 0))
    for y, folga, k in aneis:
        r = np.array([_raio(c.bvh, (0, y, zc), a) for a in ang]) + folga
        r = m.suavizar(r, np.array([(i, (i + s) % n) for i in range(n) for s in (1, -1)]), 1) + franze * k
        v.append(np.stack([r * np.sin(ang), y - 0.008 * np.cos(ang) + franze * k * .8, r * np.cos(ang) + zc], 1))
    v = np.concatenate(v)
    f, uv = m.grade(len(aneis), n, inverter=True)
    p = Peca("cueca", v, f, uv, m.limitar(_pesos_cos(c, v, f)), aspereza=0.8)
    p.n = m.normais(v, f)
    mapa, cheio = m.rasterizar(p, (1024, 128))
    q = mapa["p"]
    volta, alto = np.arctan2(q[..., 0], q[..., 2] - zc) / (2 * np.pi), q[..., 1] + 0.008 * np.cos(np.arctan2(q[..., 0], q[..., 2] - zc))
    # Lista preta em cada direção: onde duas se cruzam, preto cheio; uma só, meio tom.
    xadrez = 0.0215
    a = (volta * 41) % 1 < 0.5  # número inteiro de listas: a emenda nas costas não aparece
    b = (alto / xadrez) % 1 < 0.5
    img = np.ones(q.shape) * cor("#f0dfc4")
    img = misturar(img, cor("#7c5148"), (a ^ b) * 0.72)
    img = misturar(img, cor("#0e0b0f"), (a & b) * 0.96)
    p.imagem = m.sangrar(img * (0.86 + 0.28 * ruido(q, 420, 3))[..., None], cheio)
    return p


def _contorno(n):
    """Contorno da sola visto de cima: lado de -1 a 1, comprimento de 0 (calcanhar) a 1 (bico)."""
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    z = 0.5 + 0.5 * np.cos(a)
    larg = np.interp(z, [0, .06, .18, .40, .62, .78, .90, .97, 1], [.0, .46, .70, .66, .92, 1.0, .82, .46, 0])
    x = np.sign(np.sin(a)) * larg * np.where(np.abs(np.sin(a)) < 1e-6, 0, 1)
    meio = 0.10 * np.sin(np.pi * z) * (z > 0.3)  # a sola entorta um pouco para dentro
    return x, z, meio


def calcados(c, cano, cores, pintar, res=(512, 256)):
    """Par de calçados. `cano`: altura da boca do cano. Com uma quarta cor, o tênis leva a meia, que aparece quando a barra sobe."""
    bota = cano > 0.15
    n = 20 if bota else 26
    sola = 0.036 if bota else 0.030
    x0, z0, meio = _contorno(n)
    aneis = [  # altura, calcanhar, bico, meia largura
        (0.004, -.074, .176, .040), (0.000, -.070, .170, .036), (0.004, -.082, .188, .046),
        (sola * .9, -.086, .193, .0495), (sola, -.084, .190, .048), (sola + .002, -.079, .185, .0455),
        (sola + .022, -.080, .184, .0465), (sola + .038, -.079, .172, .0445), (sola + .048, -.077, .146, .0415),
        (sola + .060, -.075, .105, .0385), (sola + .076, -.073, .070, .0365),
    ]
    if bota:  # sola com vira, bico alto e cano que aperta no tornozelo e abre em cima
        aneis = [
            (0.004, -.074, .172, .041), (0.000, -.070, .166, .037), (0.004, -.085, .192, .0495),
            (sola * .9, -.088, .197, .0525), (sola, -.086, .194, .0510), (sola + .002, -.076, .183, .0445),
            (sola + .024, -.078, .185, .0480), (sola + .042, -.077, .170, .0455), (sola + .052, -.075, .138, .0415),
            (sola + .066, -.072, .098, .0380), (sola + .084, -.066, .066, .0350), (0.150, -.066, .052, .0365),
            (0.180, -.073, .049, .0430), (0.210, -.080, .049, .0490), (cano, -.084, .049, .0525),
            (cano + .005, -.080, .045, .0490), (cano - .02, -.074, .038, .0430)]
    else:
        aneis += [(cano, -.066, .050, .0370), (cano + .003, -.062, .046, .0340), (cano - .02, -.058, .036, .0260)]
        if len(cores) > 3:
            aneis += [(cano - .01, -.052, .034, .0310), (cano + .045, -.047, .028, .0310), (cano + .125, -.050, .032, .0350)]
    vs, fs, uvs, ws, loc, qual = [], [], [], [], [], []
    for lado, l, s in (("E", "l", 1), ("D", "r", -1)):
        torno, bico, bola = c.jt[f"{l}-ankle"], c.jt[f"{l}-foot-2"], c.jt[f"{l}-foot-1"]
        frente = (bico - torno) * [1, 0, 1]
        frente /= np.linalg.norm(frente)
        lat = np.array([frente[2], 0, -frente[0]])
        v, lo = [], []
        for i, (y, za, zb, hw) in enumerate(aneis):
            z = za + (zb - za) * z0
            x = x0 * hw - s * meio * 0.09 * rampa(y, 0.09, 0.05)
            if i > 8:
                redondo = rampa(i, 8, 11)
                r = np.sin(np.linspace(0, 2 * np.pi, n, endpoint=False))
                x = x * (1 - redondo) + r * hw * redondo
            yy = y + (0.010 * rampa(z, 0.13, 0.19) if y < 0.05 else 0)
            if bota and i < 3:  # o vão entre o salto e a planta
                yy = yy + 0.016 * rampa(z, -.034, -.022) * rampa(z, .058, .036)
            if not bota and 11 <= i <= 13:
                yy = yy + 0.012 * rampa(z, 0.03, 0.07)
            sobe = c.jt[f"{l}-knee"] - torno
            desvio = sobe / sobe[1] * max(y - 0.10, 0)
            ponto = torno * [1, 0, 1] + lat * x[:, None] + frente * z[:, None] + [0, 1, 0] * np.reshape(yy, (-1, 1))
            v.append(ponto + desvio * [1, 0, 1])
            lo.append(np.stack([x * s, np.broadcast_to(yy, z.shape), z], 1))
        v.append(np.tile(v[1].mean(0), (1, 1)))
        lo.append(np.array([[0, 0, .05]]))
        # o primeiro anel fecha a sola por baixo
        nr = len(aneis)
        v, lo = np.concatenate(v), np.concatenate(lo)
        f, uv = m.grade(nr, n)
        uv = [((0.0 if s > 0 else 0.5) + a * 0.5, 1 - 0.98 * b) for a, b in uv]
        meio_i = nr * n
        for k in range(n):
            f.append([meio_i, (k + 1) % n, k])
            uv += [((0.25 if s > 0 else 0.75), 0.995)] * 3
        w = np.zeros((len(v), m.N_OSSOS))
        z_bola = float((bola - torno) @ frente)
        dedo = rampa(lo[:, 2], z_bola - 0.018, z_bola + 0.030)
        cn = rampa(lo[:, 1], 0.095, 0.16)
        w[:, INDICE[f"dedos_{lado}"]] = dedo * (1 - cn)
        w[:, INDICE[f"pe_{lado}"]] = (1 - dedo) * (1 - cn)
        w[:, INDICE[f"canela_{lado}"]] = cn
        fs += [[int(i + len(v) * len(vs)) for i in q] for q in f]
        vs.append(v), uvs.extend(uv), ws.append(w), loc.append(lo), qual.append(np.append(np.repeat(np.arange(nr), n), 0))
    v = np.concatenate(vs)
    p = Peca("calcados", v, fs, uvs, m.limitar(np.concatenate(ws)), aspereza=0.86 if bota else 0.70)
    p.n = m.normais(v, fs)
    mapa, cheio = m.rasterizar(p, res, l=np.concatenate(loc), anel=np.concatenate(qual))
    p.imagem = m.sangrar(np.clip(pintar(mapa, sola, cano, cores), 0, 1), cheio)
    return p


def pintar_tenis(mapa, sola, cano, cores):
    """Tênis baixo: sola e biqueira claras, cadarço, uma faixa curva na lateral e a meia."""
    corpo, claro, faixa, *meia = cores
    x, y, z = np.moveaxis(mapa["l"], -1, 0)
    img = np.ones(mapa["p"].shape) * corpo
    img = misturar(img, faixa, rampa(np.abs(y - (sola + .014 + .9 * np.maximum(z - .0, 0) * .35)), .0075, .0055)
                   * (z > -.06) * (z < .10) * (np.abs(x) > .02))
    img = misturar(img, claro, rampa(z + (y - sola) * 0.5, .150, .154) * (y > sola))
    cad = (np.abs(x) < .021) * (z > .035) * (z < .142) * (y > sola + .03)
    img = misturar(img, corpo * 0.6, cad * 0.8)
    img = misturar(img, claro, cad * ((z * 1000 // 7) % 2 == 0))
    img = misturar(img, claro, y < sola + .001)
    # A sola inteira é clara, por baixo também: é ela que mostra o pé na passada. Os riscos são o desenho da borracha.
    img = misturar(img, claro * 0.80, (np.abs(y - sola * .68) < .0016) * (y < sola))
    img = misturar(img, claro * 0.78, (y < .002) * ((z * 1000 // 9) % 2 == 0))
    img = misturar(img, corpo * 0.25, (y > cano - .019) * (mapa["n"][..., 1] < -.2) * (mapa["anel"] < 13.5))
    if meia:
        img = misturar(img, meia[0] * (0.86 + 0.14 * np.cos(y * 2 * np.pi / .0045))[..., None], mapa["anel"] > 13.2)
    return img * (0.88 + 0.24 * ruido(mapa["p"], 160, 2))[..., None]


def pintar_bota(mapa, sola, cano, cores):
    """Bota preta de cano médio, com cadarço claro, vinco no tornozelo e sola grossa com salto."""
    corpo, claro, faixa = cores[:3]
    borracha = cores[3] if len(cores) > 3 else corpo * 0.5
    x, y, z = np.moveaxis(mapa["l"], -1, 0)
    img = np.ones(mapa["p"].shape) * corpo
    frente = (z > np.interp(y, [.06, .09, .13, .3], [.06, .045, .030, .022])) * (np.abs(x) < .017) * (y > sola + .040)
    img = misturar(img, corpo * 0.4, frente * 0.8)
    img = misturar(img, claro, frente * (np.abs(((y - np.abs(x) * .35) * 1000 % 15) - 7) < 1.8))
    img = misturar(img, faixa, (np.abs(y - sola - .003) < .0016) * 0.8)
    img = misturar(img, corpo * 1.7, rampa(np.abs(z - .148 + (y - sola) * .4), .0022, .0010) * (y > sola + .004) * .6)
    img = misturar(img, corpo * 1.8, (np.abs(y - cano + .012) < .0018) * .7)
    # Couro gasto no bico, no salto e na boca; vincos onde o tornozelo dobra.
    img = misturar(img, corpo * 1.55, rampa(z, .135, .178) * (y > sola) * .7)
    img = misturar(img, corpo * 1.45, rampa(y, cano - .05, cano) * .5)
    img = misturar(img, corpo * 0.45, rampa(np.sin((y + .25 * z) * 2 * np.pi / .017), .35, .95) * rampa(np.abs(y - .128), .030, .012) * .8)
    img = misturar(img, borracha, y < sola + .0005)
    img = misturar(img, borracha * 0.55, (np.abs(y - sola * .55) < .0018) * (y > .006))
    img = misturar(img, borracha * 0.5, (y < .018) * (mapa["n"][..., 1] < -.5) * ((z * 1000 // 10) % 2 == 0))
    return img * (0.8 + 0.4 * ruido(mapa["p"], 120, 2))[..., None]
