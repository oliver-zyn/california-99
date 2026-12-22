"""Tubarão de 5,3 m com boca que abre: corpo em anéis, mandíbula recortada na própria pele e dentes."""
import numpy as np

import comum
from malha import Peca, cor, grade, misturar, normais, rampa, ruido

OSSOS = [
    ("tronco", None, (0, 0, 0)), ("cabeca", "tronco", (0, 0.05, 0.85)),
    ("focinho", "cabeca", (0, 0.10, 1.35)), ("mandibula", "cabeca", (0, -0.10, 1.36)),
    ("cauda_1", "tronco", (0, 0, -0.65)), ("cauda_2", "cauda_1", (0, 0, -1.30)), ("cauda_3", "cauda_2", (0, 0, -1.90)),
]
NOMES = [o[0] for o in OSSOS]
I = {n: k for k, n in enumerate(NOMES)}

# z, alto das costas, fundo da barriga, meia largura
PERFIL = np.array([
    (2.460, .035, -.005, .015), (2.440, .075, -.035, .070), (2.380, .125, -.070, .135), (2.25, .190, -.125, .220),
    (2.05, .262, -.190, .310), (1.80, .335, -.262, .392), (1.50, .410, -.345, .462), (1.10, .492, -.440, .530),
    (.65, .560, -.520, .568), (.15, .592, -.556, .572), (-.35, .555, -.520, .515), (-.85, .450, -.418, .400),
    (-1.30, .325, -.298, .278), (-1.70, .218, -.192, .180), (-2.05, .142, -.120, .125), (-2.30, .118, -.098, .096),
    (-2.45, .070, -.060, .040)])
CANTO, PONTA = 1.36, 2.17  # z do canto da boca e da ponta da mandíbula
ABRE = np.radians(92)      # quanto a boca sobe pelos lados, a partir de baixo
BAIXO, CIMA = 15, 21       # colunas de meia volta: mandíbula e o resto


def perfil(z):
    from numpy import interp
    p = PERFIL[::-1]
    return [interp(z, p[:, 0], p[:, k]) for k in (1, 2, 3)]


def suave(z):
    """Perfil sem quinas: média móvel da tabela."""
    ds = np.linspace(-.10, .10, 9)
    peso = np.cos(ds / .10 * np.pi / 2) + .05
    z = np.asarray(z, float)
    folga = np.clip((2.46 - z) / .12, 0, 1)[..., None]
    v = [np.stack([x for x in (perfil(z + d * f)[k] for d, f in ((d, folga[..., 0]) for d in ds))], -1) for k in range(3)]
    return [(x * peso).sum(-1) / peso.sum() for x in v]


def labio(z):
    """Ângulo, a partir de baixo, onde passa a linha da boca."""
    t = np.clip((z - CANTO) / (PONTA - CANTO), 0, 1)
    return ABRE * np.sqrt(np.maximum(1 - t ** 2.3, 0))


def ponto(z, fi):
    """Pele em `z`, com `fi` de 0 (barriga) a pi (costas), lado +X."""
    alto, baixo, largo = suave(z)
    meio = (alto + baixo) / 2 - .04 * (alto - baixo)
    s, c = np.sin(fi), np.cos(fi)
    y = np.where(c > 0, meio - (meio - baixo) * np.abs(c) ** .92, meio + (alto - meio) * np.abs(c) ** 1.02)
    return np.stack([largo * np.abs(s) ** .94, y, z * np.ones_like(fi)], -1)


def pesos(v, mandibula=0.0, focinho=None):
    z = v[:, 2]
    w = np.zeros((len(v), len(NOMES)))
    cab = rampa(z, .55, 1.15)
    c1, c2, c3 = rampa(z, -.35, -.95), rampa(z, -1.05, -1.55), rampa(z, -1.70, -2.10)
    w[:, I["cabeca"]] = cab
    w[:, I["tronco"]] = (1 - cab) * (1 - c1)
    w[:, I["cauda_1"]] = c1 * (1 - c2)
    w[:, I["cauda_2"]] = c2 * (1 - c3)
    w[:, I["cauda_3"]] = c3
    m = np.broadcast_to(np.asarray(mandibula, float), len(v))[:, None]
    f = (rampa(z, 1.25, 1.75) if focinho is None else np.broadcast_to(focinho, len(v)))[:, None] * (1 - m)
    w *= 1 - m - f
    w[:, I["mandibula"]] += m[:, 0]
    w[:, I["focinho"]] += f[:, 0]
    return w


def corpo():
    zs = np.concatenate([np.linspace(2.46, 2.40, 4), np.linspace(2.36, PONTA, 6)[:-1], np.linspace(PONTA, CANTO, 17),
                         np.linspace(CANTO, -.4, 18)[1:], np.linspace(-.4, -2.45, 22)[1:]])
    colunas = BAIXO + CIMA + 1  # meia volta, da barriga às costas
    fi = np.zeros((len(zs), colunas))
    for i, z in enumerate(zs):
        l = labio(z)
        fi[i, :BAIXO + 1] = np.linspace(0, l, BAIXO + 1)
        fi[i, BAIXO:] = np.linspace(l, np.pi, CIMA + 1)
    meia = np.stack([ponto(np.full(colunas, z), fi[i]) for i, z in enumerate(zs)])
    linha_ponta = int(np.argmin(np.abs(zs - PONTA)))
    linha_canto = int(np.argmin(np.abs(zs - CANTO)))

    v, faces, uv, mand = [], [], [], []
    ids = {}

    def vert(i, j, s, solto):
        """`solto`: vértice do lado da mandíbula. Só a linha da boca é duplicada."""
        dentro = linha_ponta <= i < linha_canto
        chave = (i, j, 0 if j in (0, colunas - 1) else s, solto and dentro and (j == BAIXO or i == linha_ponta))
        if chave not in ids:
            ids[chave] = len(v)
            p = meia[i, j] * [s, 1, 1]
            v.append(p)
            # A pele do papo estica entre o tronco e a mandíbula.
            atras = rampa(zs[i], .92, CANTO + .10) * rampa(fi[i, j], ABRE * 1.02, ABRE * .55) if i >= linha_canto else 0
            mand.append(1.0 if solto and dentro else atras)
        return ids[chave]

    def canto_uv(i, j, s):
        # Lado direito e esquerdo dividem a metade da imagem: a emenda fica na barriga e nas costas.
        return ((zs[i] + 2.95) / 5.45, .5 + s * (.5 - fi[i, j] / np.pi * .5) * .96)

    for i in range(len(zs) - 1):
        for j in range(colunas - 1):
            solto = j < BAIXO and linha_ponta <= i < linha_canto
            for s in (1, -1):
                q = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
                if s > 0:
                    q = q[::-1]
                f = [vert(a, b, s, solto) for a, b in q]
                pts = np.array([v[k] for k in f])
                if np.linalg.norm(np.cross(pts[2] - pts[0], pts[3] - pts[1])) < 1e-9:
                    continue
                if len(set(f)) < 4:
                    vistos, g = [], []
                    for k, x in enumerate(f):
                        if x not in vistos:
                            vistos.append(x)
                            g.append(k)
                    if len(g) < 3:
                        continue
                    faces.append([f[k] for k in g])
                    uv += [canto_uv(*q[k], s) for k in g]
                    continue
                faces.append(f)
                uv += [canto_uv(a, b, s) for a, b in q]
    v = np.array(v)
    mand = np.array(mand)
    p = Peca("pele", v, faces, uv, pesos(v, mand), aspereza=.38)
    # Normal contínua na linha da boca fechada: soma a dos vértices no mesmo lugar.
    n = normais(v, faces)
    lugar = {}
    for k, x in enumerate(np.round(v, 5)):
        lugar.setdefault(tuple(x), []).append(k)
    for ks in lugar.values():
        if len(ks) > 1:
            n[ks] = n[ks].sum(0) / max(np.linalg.norm(n[ks].sum(0)), 1e-9)
    p.n = n
    # Linha da boca, do canto direito ao esquerdo passando pela ponta.
    lado = meia[linha_ponta:linha_canto + 1, BAIXO]
    return p, np.concatenate([lado[::-1], (lado * [-1, 1, 1])[1:]])


def dentro_da_boca(boca):
    """Céu e chão da boca: da linha dos lábios até a garganta. Escuros no fundo."""
    pecas = []
    n = len(boca)
    garganta = np.array([0, -.10, .95])
    for cima in (1, 0):
        linhas = 9
        v = np.zeros((linhas, n, 3))
        # No canto da boca as duas folhas são a mesma linha: ali a boca fecha.
        abre = rampa(boca[:, 2], CANTO, CANTO + .16)
        for i in range(linhas):
            t = i / (linhas - 1)
            alvo = garganta + np.stack([boca[:, 0] * .42, np.zeros(n), (boca[:, 2] - CANTO) * .15], 1)
            v[i] = boca * (1 - t) + alvo * t
            v[i, :, 1] += (.17 if cima else -.12) * np.sin(np.pi * t) ** .8 * abre
            v[i, :, 0] *= 1 - .05 * np.sin(np.pi * min(1, t * 3))
        faces, uv = grade(linhas, n, fechada=False, inverter=bool(cima))
        v = v.reshape(-1, 3)
        t = np.repeat(np.linspace(0, 1, linhas), n)
        solta = (1 - rampa(t, .35, 1)) * np.tile(rampa(boca[:, 2], CANTO, CANTO + .05), linhas)
        w = pesos(v, 0 if cima else solta, solta * rampa(v[:, 2], 1.25, 1.75) if cima else 0)
        pecas.append(Peca("boca", v, faces, uv, w))
    larg, alt = 64, 64
    u, vv = comum.coordenadas(larg, alt)
    img = np.ones((alt, larg, 3)) * cor("#8e3a3c")
    img = misturar(img, cor("#1c0608"), rampa(vv, .85, .25))
    img = misturar(img, cor("#c98f88"), rampa(vv, .90, .98))
    img *= (.9 + .2 * ruido(np.stack([u * 6, vv * 20, u * 0], -1), 1.7, 3))[..., None]
    return comum.juntar("boca", pecas, img, aspereza=.35, dupla=True)


def dentes(boca):
    """Triângulos largos e serrilhados na linha da boca, em duas fileiras em cima e uma embaixo."""
    andado = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(boca, axis=0), axis=1))])
    total = andado[-1]
    meio = np.array([0, 0, 1.55])
    v, faces, solta = [], [], []

    def dente(s, tam, cima, recuo, torto):
        p = np.array([np.interp(s, andado, boca[:, k]) for k in range(3)])
        a = np.array([np.interp(min(s + .03, total), andado, boca[:, k]) for k in range(3)])
        b = np.array([np.interp(max(s - .03, 0), andado, boca[:, k]) for k in range(3)])
        t = (a - b) / np.linalg.norm(a - b)
        fora = (p - meio) * [1, 0, 1]
        fora /= np.linalg.norm(fora)
        desce = np.array([0, -1.0 if cima else 1.0, 0])
        raiz = p - fora * (.022 + recuo) - desce * .03
        ponta = raiz + desce * (tam + .03) + fora * (.012 if cima else -.01) + t * torto
        l = tam * (.34 if cima else .26)
        k = len(v)
        # Base em losango e duas alturas: a lâmina engrossa no meio e curva até a ponta.
        for h, larg, esp in ((0, 1, .30), (.42, .74, .24)):
            c = raiz * (1 - h) + ponta * h
            v.extend([c + t * l * larg, c + fora * l * esp, c - t * l * larg, c - fora * l * esp])
        v.append(ponta)
        for q in range(4):
            r = (q + 1) % 4
            faces.append([k + q, k + r, k + 4 + r, k + 4 + q])
            faces.append([k + 4 + q, k + 4 + r, k + 8])
        solta.extend([0.0 if cima else 1.0] * 9)

    r = np.random.default_rng(5)
    for cima, quantos, maior in ((True, 25, .125), (False, 23, .100)):
        for k in range(quantos):
            t = (k + .5) / quantos
            perto = np.sin(np.pi * t) ** .55
            dente(total * (.035 + .93 * t), maior * (.38 + .62 * perto) * r.uniform(.85, 1.1), cima, 0, r.uniform(-.008, .008))
    for k in range(22):
        t = (k + 1) / 23
        dente(total * (.05 + .90 * t), .07 * np.sin(np.pi * t) ** .5, True, .045, 0)
    v = np.array(v)
    faces = [f if _para_fora(v, f, k) else f[::-1] for k, f in enumerate(faces)]
    solta = np.array(solta)
    w = pesos(v, solta, (1 - solta) * rampa(v[:, 2], 1.25, 1.75))
    p = Peca("dentes", v, faces, [(.5, .5)] * sum(len(f) for f in faces), w, aspereza=.25, dupla=True)
    p.imagem = np.ones((4, 4, 3)) * cor("#f3f0e2")
    return p


def _para_fora(v, f, k):
    base = (k // 8) * 9
    centro = v[base:base + 9].mean(0)
    p = v[f]
    return np.cross(p[1] - p[0], p[2] - p[0]) @ (p.mean(0) - centro) > 0


def lamina(contorno_frente, contorno_tras, origem, eixo, corda, normal, grossura, andares=11, fatias=9):
    """Nadadeira: seções em gota ao longo do `eixo`. Os contornos dão a borda em função da altura."""
    origem, eixo, corda, normal = (np.asarray(x, float) for x in (origem, eixo, corda, normal))
    alt = np.linspace(0, 1, andares) ** .85
    volta = 2 * fatias
    v = np.zeros((andares + 1, volta, 3))
    comp = contorno_frente[-1][0]
    for i, h in enumerate(alt):
        f = np.interp(h * comp, *np.array(contorno_frente).T)
        t = np.interp(h * comp, *np.array(contorno_tras).T)
        for j in range(volta):
            a = j / volta * 2 * np.pi
            k = (1 - np.cos(a)) / 2  # 0 na borda da frente, 1 na de trás
            esp = grossura * (1 - .82 * h) * np.sqrt(k + 1e-6) * (1 - k) ** .9 * 2.2 * (f - t) ** .5
            v[i, j] = origem + eixo * h * comp + corda * (f + (t - f) * k) + normal * esp * np.sign(np.sin(a) + 1e-12)
    v[andares] = v[andares - 1].mean(0)
    faces, uv = grade(andares + 1, volta)
    v = v.reshape(-1, 3)
    p = Peca("nadadeira", v, faces, uv, None)
    n = normais(v, faces)
    c = v.reshape(andares + 1, volta, 3).mean(1)
    fora = np.einsum("ij,ij->i", n, v - np.repeat(c, volta, 0)).sum()
    if fora < 0:
        p.faces = [f[::-1] for f in faces]
        p.uv = [x for k in range(0, len(uv), 4) for x in uv[k:k + 4][::-1]]
        n = -n
    p.n = n
    h = np.repeat(np.append(alt, 1), volta)
    k = np.tile((1 - np.cos(np.arange(volta) / volta * 2 * np.pi)) / 2, andares + 1)
    p.attr = {"h": h, "k": k}
    # Cada canto da textura: altura em U, da frente para trás em V.
    p.uv = [(float(h[i]) * .98 + .01, float(k[i]) * .98 + .01) for f in p.faces for i in f]
    return p


def nadadeiras():
    pecas = []

    def por(p, osso=None):
        p.w = pesos(p.v, 0, 0)
        if osso:
            p.w[:] = 0
            p.w[:, I[osso]] = 1
        pecas.append(p)

    alto = lambda z: perfil(z)[0]
    # Dorsal: alta e inclinada para trás, logo atrás de quem vai em pé.
    por(lamina([(0, .52), (.25, .30), (.5, .06), (.72, -.16), (.90, -.38), (.97, -.50)],
               [(0, -.44), (.10, -.40), (.25, -.37), (.5, -.38), (.72, -.44), (.90, -.53), (.97, -.56)],
               (0, .50, -.60), (0, 1, 0), (0, 0, 1), (1, 0, 0), .085))
    for s in (1, -1):
        # Peitorais: compridas, abertas e um pouco para baixo.
        eixo = np.array([s * .90, -.42, -.10])
        eixo /= np.linalg.norm(eixo)
        normal = np.cross(eixo, [0, 0, 1.0])
        por(lamina([(0, .34), (.35, .20), (.75, -.06), (1.1, -.38), (1.32, -.66), (1.40, -.80)],
                   [(0, -.34), (.18, -.28), (.40, -.30), (.75, -.46), (1.1, -.69), (1.32, -.84), (1.40, -.87)],
                   (s * .40, -.28, .62), eixo, (0, 0, 1), normal / np.linalg.norm(normal), .075), "tronco")
        # Pélvicas.
        eixo = np.array([s * .62, -.78, 0])
        por(lamina([(0, .16), (.2, .04), (.36, -.12)], [(0, -.16), (.1, -.14), (.36, -.20)],
                   (s * .13, alto(-1.15) * -.72, -1.15), eixo / np.linalg.norm(eixo), (0, 0, 1),
                   np.cross(eixo / np.linalg.norm(eixo), [0, 0, 1.0]), .05))
    por(lamina([(0, .12), (.12, .02), (.23, -.12)], [(0, -.13), (.08, -.12), (.23, -.20)],
               (0, alto(-1.72) - .03, -1.72), (0, 1, 0), (0, 0, 1), (1, 0, 0), .05))
    por(lamina([(0, .12), (.12, .02), (.23, -.12)], [(0, -.13), (.08, -.12), (.23, -.20)],
               (0, -alto(-1.80) + .06, -1.80), (0, -1, 0), (0, 0, 1), (1, 0, 0), .05))
    # Cauda em meia-lua, com o lobo de cima maior.
    por(lamina([(0, .24), (.18, .12), (.45, -.10), (.80, -.36), (1.05, -.55), (1.13, -.62)],
               [(0, -.16), (.18, -.13), (.45, -.32), (.80, -.52), (1.05, -.65), (1.13, -.66)],
               (0, -.02, -2.28), (0, 1, 0), (0, 0, 1), (1, 0, 0), .075), "cauda_3")
    por(lamina([(0, .24), (.18, .11), (.40, -.06), (.65, -.26), (.80, -.40)],
               [(0, -.16), (.18, -.13), (.40, -.24), (.65, -.38), (.80, -.44)],
               (0, .02, -2.28), (0, -1, 0), (0, 0, 1), (1, 0, 0), .075), "cauda_3")
    larg, alt = 256, 128
    u, v = comum.coordenadas(larg, alt)
    q = np.stack([u * 3, v * 2, u * 0], -1)
    img = np.ones((alt, larg, 3)) * cor("#2f78b4")
    img = misturar(img, cor("#5aa6d6"), rampa(ruido(q, 5, 1), .35, .85) * .5)
    img = misturar(img, cor("#154a7c"), rampa(v, .55, 1.0) * .6)
    img = misturar(img, cor("#12385c"), rampa(u + (ruido(q, 6, 4) - .5) * .12, .74, .96) * .85)
    # Raios da nadadeira, bem de leve.
    img *= (1 - .10 * rampa(np.abs(np.sin(v * 46 + u * 3)), .5, 1) * rampa(v, .25, .8))[..., None]
    return comum.juntar("nadadeiras", pecas, img, aspereza=.42, dupla=True)


def olhos():
    pecas = []
    z, fi = 1.83, np.radians(113)
    p = ponto(np.array([z]), np.array([fi]))[0]
    e = .01
    du = ponto(np.array([z + e]), np.array([fi]))[0] - p
    dv = ponto(np.array([z]), np.array([fi + e]))[0] - p
    n = np.cross(dv, du)
    n /= np.linalg.norm(n)
    n = n if n[0] > 0 else -n
    linhas, voltas, raio = 7, 16, .050
    for s in (1, -1):
        v = np.zeros((linhas, voltas, 3))
        cx = du / np.linalg.norm(du)
        cy = np.cross(n, cx)
        for i in range(linhas):
            a = i / (linhas - 1) * np.pi / 2
            for j in range(voltas):
                b = j / voltas * 2 * np.pi
                v[i, j] = p + n * (np.cos(a) * raio * .62 - .006) + (cx * np.cos(b) * 1.12 + cy * np.sin(b)) * np.sin(a) * raio
        v = v.reshape(-1, 3) * [s, 1, 1]
        faces, uv = grade(linhas, voltas, inverter=s > 0)
        q = Peca("olho", v, faces, uv, pesos(v))
        if np.einsum("ij,ij->i", normais(v, faces), np.tile(n * [s, 1, 1], (len(v), 1))).sum() < 0:
            q.faces = [f[::-1] for f in faces]
            q.uv = [x for k in range(0, len(uv), 4) for x in uv[k:k + 4][::-1]]
        pecas.append(q)
    u, v = comum.coordenadas(16, 64)
    img = np.ones((64, 16, 3)) * cor("#07080c")
    img = misturar(img, cor("#9fb4be"), rampa(v, .22, .10))
    return comum.juntar("olhos", pecas, img, aspereza=.05)


def pintar(p):
    """Azul nas costas, branco na barriga, com a divisa ondulada e as guelras."""
    larg, alt = 1024, 512
    u, v = comum.coordenadas(larg, alt)
    z = u * 5.45 - 2.95
    lado = np.sign(v - .5)
    fi = (1 - np.abs(v - .5) / .48) * np.pi  # 0 barriga, pi costas
    fi = np.clip(fi, 0, np.pi)
    q = np.stack([z * 1.0, np.cos(fi) * .7, lado * np.sin(fi) * .7], -1)
    mancha = .55 * ruido(q, 2.2, 1) + .30 * ruido(q, 5, 2) + .15 * ruido(q, 11, 3)
    risco = ruido(q * [.5, 1, 1], 26, 7)
    img = np.ones((alt, larg, 3)) * cor("#2f80bd")
    img = misturar(img, cor("#63b4e2"), rampa(mancha, .42, .72) * .55)
    img = misturar(img, cor("#164e84"), rampa(fi, 2.0, 3.0) * .75)
    img *= (.94 + .12 * risco)[..., None]
    # A divisa sobe no focinho e desce na barriga.
    divisa = 1.12 + .16 * np.sin(z * 2.1 + 1) + (mancha - .5) * .55 - .25 * rampa(z, -1.0, -2.2) + .10 * rampa(z, 1.4, 2.2)
    barriga = rampa(fi, divisa + .07, divisa - .05)
    img = misturar(img, cor("#d3dedd") * 1.0, barriga * .94)
    img = misturar(img, cor("#a9bcc2"), barriga * rampa(mancha, .55, .35) * .5)
    for k in range(5):
        zc = 1.00 - k * .105 + (fi - 1.4) * .07
        m = rampa(np.abs(z - zc), .017, .006) * rampa(np.abs(fi - 1.45), .52, .40)
        img = misturar(img, cor("#0b2238"), m * .88)
        img = misturar(img, cor("#8fc6e6"), rampa(np.abs(z - zc + .028), .018, .004) * rampa(np.abs(fi - 1.45), .50, .36) * .45)
    # Lábio escuro, para a boca fechada também se ler; poros no focinho.
    dentro = (z > CANTO - .02) & (z < PONTA + .02)
    img = misturar(img, cor("#3b2a30"), rampa(np.abs(fi - labio(z)), .075, .02) * dentro * .85)
    img = misturar(img, cor("#17324a"), (ruido(q, 60, 9) > .86) * rampa(z, 1.7, 2.1) * .6)
    narina = np.hypot((z - 2.20) * 1.0, (fi - 1.02) * .16)
    img = misturar(img, cor("#08111c"), rampa(narina, .034, .020) * .95)
    olho = np.hypot(z - 1.83, (fi - np.radians(113)) * .33)
    img = misturar(img, cor("#0d2a45"), rampa(olho, .095, .050) * .6)
    p.imagem = img


def fazer():
    p, boca = corpo()
    pintar(p)
    comum.gravar("tubarao", OSSOS, [p, dentro_da_boca(boca), dentes(boca), nadadeiras(), olhos()])
