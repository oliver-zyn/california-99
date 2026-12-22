"""Lenhador, caçador e moradora, com o corpo, as roupas e o esqueleto dos personagens do jogo.

    blender --background --factory-startup --python blender/floresta/gente.py [-- lenhador cacador moradora]
"""
import sys
from pathlib import Path

import bpy
import numpy as np

AQUI = Path(__file__).parent
sys.path.insert(0, str(AQUI.parent / "personagens"))
import corpo as co  # noqa: E402
import gerar  # noqa: E402
import malha as m  # noqa: E402
import roupa as ro  # noqa: E402
from elenco import pintor_pele  # noqa: E402
from malha import Peca, cor, misturar, rampa, ruido  # noqa: E402

SAIDA = AQUI.parents[1] / "public" / "modelos" / "floresta"


def so_faces(p, fica):
    """Tira da peça as faces que a roupa cobre, com os cantos de UV delas."""
    uv, novas, k = [], [], 0
    for f in p.faces:
        if fica[np.asarray(f, int)].any():
            novas.append(f)
            uv.extend(p.uv[k:k + len(f)])
        k += len(f)
    usados = np.unique(np.concatenate(novas))
    novo = -np.ones(len(p.v), int)
    novo[usados] = np.arange(len(usados))
    p.faces = [novo[np.asarray(f, int)].tolist() for f in novas]
    p.uv, p.v, p.n, p.w = uv, p.v[usados], p.n[usados], p.w[usados]
    return p


def camisa(c, cos, gola, folga, pintar, punho=0.5, dobra=0.009, res=1024, semente=3):
    """Pano por cima do tronco e dos braços: a própria pele afastada, com dobras."""
    braco = c._soma("braco", "antebraco", "mao")
    mao = c._soma("mao")
    y = c.v[:, 1]
    ombro = c.jt["l-shoulder"][1]
    fica = (y > cos - 0.05) & (c._soma("coxa", "canela") < 0.6) | (braco > 0.5)
    fica &= y < gola + 0.05 * rampa(np.abs(c.v[:, 0]), 0.03, 0.09)
    fica &= mao < punho
    faces = c.f[fica[c.f].all(1)]
    cantos = np.repeat(fica[c.f].all(1), 4)
    viz = m.vizinhos(len(c.v), c.f)
    liso = m.suavizar(c.v, viz, 6)
    ao = np.ones(len(c.v))
    ids = np.unique(faces)
    n = m.suavizar(c.n, viz, 4)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    q = c.v * [1, 1.6, 1]
    onda = (ruido(q, 14, semente) - 0.4) * 1.4 + (ruido(q, 33, semente + 1) - 0.5) * 0.7
    # Sobra de pano acima do cós; dali para baixo a barra fica por dentro da calça.
    tronco = braco < 0.5
    sobra = 0.016 * rampa(y, cos + 0.20, cos + 0.09) * tronco
    dentro = rampa(y, cos + 0.066, cos + 0.040) * tronco
    v = liso + n * ((folga + sobra + np.clip(onda, -0.4, 1.4) * dobra) * (1 - dentro) - 0.004 * dentro)[:, None]
    ao[ids] = m.oclusao(v[ids], c.n[ids], m.arvore(v, faces), 28, 0.18)
    v2, f, uv, w = co._reduzir(v, faces, c.uv[cantos], c.w, [(np.ones(len(v), bool), 0.5)])
    p = Peca("camisa", v2, f, uv, m.limitar(w), aspereza=0.9, dupla=True)
    p.n = m.normais(v2, f)
    co.empacotar(p)
    attr = {"ao": m.transferir(v2, m.arvore(v, c.f), v, c.f, ao), "braco": m.transferir(v2, m.arvore(v, c.f), v, c.f, braco)}
    mapa, cheio = m.rasterizar(p, (res, res), **attr)
    p.imagem = m.sangrar(np.clip(pintar(c, mapa, ombro), 0, 1), cheio)
    return p


def xadrez(fundo, claro, escuro, passo=0.030):
    def pintar(c, mapa, _):
        p = mapa["p"]
        x, y, z = np.moveaxis(p, -1, 0)
        lado = np.sign(x)
        a, b = c.jt["l-shoulder"], c.jt["l-hand"]
        d = b - a
        q = np.stack([np.abs(x), y, z], -1) - a
        t = (q @ d) / np.linalg.norm(d)
        e1 = np.cross(d, [0, 0, 1.0])
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(d, e1) / np.linalg.norm(d)
        gb = np.arctan2(q @ e2, q @ e1) * 0.055 * lado
        gt = np.arctan2(x, z + 0.01) * 0.145
        braco = mapa["braco"] > 0.5
        u = np.where(braco, gb, gt)
        v = np.where(braco, t, y)
        img = np.ones(p.shape) * fundo
        for k in (u, v):
            r = (k / passo) % 1
            img = misturar(img, escuro, rampa(np.abs(r - 0.5), 0.25, 0.21) * 0.40)
        for k in (u, v):
            r = (k / passo) % 1
            img = misturar(img, claro, rampa(np.minimum(r, 1 - r), 0.075, 0.045) * 0.80)
        # Abotoadura e bolso no peito.
        frente = (z > 0) & ~braco
        img = misturar(img, fundo * 0.45, rampa(np.abs(x - 0.012), 0.0022, 0.0012) * frente * 0.8)
        botao = np.hypot(x, ((y / 0.085) % 1 - 0.5) * 0.085)
        img = misturar(img, claro, rampa(botao, 0.0062, 0.0048) * frente)
        img = img * (0.86 + 0.28 * ruido(p, 300, 2))[..., None] * (0.80 + 0.32 * ruido(p * [1, 0.4, 1], 26, 4))[..., None]
        return img * (0.38 + 0.62 * np.clip(mapa["ao"], 0, 1))[..., None]
    return pintar


def bone(c, tecido, aba_cor):
    """Boné: copa redonda e pala só na frente."""
    colunas = 40
    ang = np.linspace(0, 360, colunas, endpoint=False)
    linha = c.olho[1] + 0.040
    r = np.array([np.interp(-linha, -(q := co._perfil(c, (a + 180) % 360 - 180))[:, 1], q[:, 0]) for a in ang])
    r = np.maximum(r, np.median(r) * 0.96) + 0.010
    a = np.radians(ang)
    frente = np.clip(np.cos(a), 0, 1) ** 1.2 * (np.abs(((ang + 180) % 360) - 180) < 68)
    zc = c.centro[2]
    aneis = [(-0.012, 0.012, 0, 0), (0.000, -0.004, 0, 0), (0.0, -0.006, 0.5, 0.004), (0.002, -0.008, 1, 0.012),
             (0.002, -0.004, 1, 0.012), (0.001, 0.001, 0.5, 0.004), (0.001, 0.006, 0, 0), (0.002, 0.030, 0, 0), (-0.001, 0.056, 0, 0),
             (-0.012, 0.080, 0, 0), (-0.032, 0.098, 0, 0), (-0.058, 0.109, 0, 0), (-0.074, 0.112, 0, 0)]
    v = []
    for dr, y, pala, cai in aneis:
        raio = np.maximum(r + dr, 0.006) + 0.082 * pala * frente
        v.append(np.stack([raio * np.sin(a), linha + y - cai * frente * 1.4 + 0.004 * np.cos(a), raio * np.cos(a) + zc], 1))
    v.append(np.tile([0, linha + 0.113, zc], (colunas, 1)))
    v = np.concatenate(v)
    f, uv = m.grade(len(aneis) + 1, colunas)
    p = Peca("bone", v, f, uv, m.so("cabeca", len(v)), aspereza=0.9)
    gx, gy = np.meshgrid((np.arange(256) + .5) / 256, (np.arange(128) + .5) / 128)
    q = np.stack([np.cos(gx * 6.283), np.sin(gx * 6.283), gy], -1)
    img = np.ones((128, 256, 3)) * tecido * (0.7 + 0.6 * ruido(q, 40, 1))[..., None]
    img = misturar(img, aba_cor, gy > 1 - 6 / len(aneis))
    img = misturar(img, tecido * 0.45, rampa(np.abs(((gx * 6) % 1) - 0.5), 0.47, 0.495) * (gy < 0.55))
    p.imagem = img
    return p


def colete(laranja, manga):
    """Colete de caça laranja, com costura, bolsos e a correia do cano, por cima da camisa xadrez."""
    def pintar(c, mapa, ombro):
        p = mapa["p"]
        x, y, z = np.moveaxis(p, -1, 0)
        img = manga(c, mapa, ombro)
        pano = np.ones(p.shape) * laranja * (0.80 + 0.30 * ruido(p * [1, 0.4, 1], 24, 4))[..., None]
        pano *= (0.92 + 0.16 * ruido(p, 300, 2))[..., None]
        # Gomos do acolchoado.
        pano *= (1 - 0.34 * rampa(np.abs((y / 0.082) % 1 - 0.5), 0.40, 0.49))[..., None]
        pano = misturar(pano, laranja * 0.25, rampa(np.abs(x), 0.0045, 0.0025) * (z > 0))
        bolso = np.maximum(np.abs(np.abs(x) - 0.085) - 0.048, np.abs(y - 1.17) - 0.045)
        pano = misturar(pano, laranja * 0.35, rampa(np.abs(bolso), 0.0040, 0.0020) * (z > 0))
        correia = np.abs(x * 0.80 + (y - 1.28) * 0.60)
        pano = misturar(pano, cor("#3a2413"), rampa(correia, 0.021, 0.018))
        pano = misturar(pano, cor("#17130f"), rampa(y, 1.075, 1.070))
        pano = pano * (0.30 + 0.70 * np.clip(mapa["ao"], 0, 1))[..., None]
        k = rampa(mapa["braco"], 0.50, 0.44)[..., None]
        return img * (1 - k) + pano * k
    return pintar


def camuflado(c, mapa, _cintura, _barra):
    p = mapa["p"] * [1, 0.75, 1]
    img = np.ones(p.shape) * cor("#4a5232")
    for tom, freq, semente, corte in (("#20261a", 13, 5, 0.56), ("#6e6a48", 16, 11, 0.62), ("#2f2a1c", 19, 17, 0.64)):
        img = misturar(img, cor(tom), rampa(ruido(p, freq, semente), corte, corte + 0.02))
    img = img * (0.8 + 0.35 * ruido(mapa["p"] * [1, 0.35, 1], 28, 4))[..., None]
    return img * (0.35 + 0.65 * np.clip(mapa["ao"], 0, 1))[..., None] if "ao" in mapa else img


def cacador():
    c = co.Corpo({"universal-male-young-averagemuscle-averageweight": 1.0, "universal-male-young-maxmuscle-minweight": 0.1,
                  "universal-male-young-averagemuscle-minweight": 0.0, "torso-vshape-incr": 0.1, "stomach-tone-incr": 0.0,
                  "head-square": 0.9})
    tom, pelo = cor("#d3a78a"), cor("#4a3524")
    pele = co.pele(c, 1.0, None, pintor_pele(tom, pelo, pelo, 0.35, 0.95, []))
    pele = so_faces(pele, (pele.v[:, 1] > c.jt["neck"][1] - 0.075) & (np.abs(pele.v[:, 0]) < 0.115)
                    | (np.abs(pele.v[:, 0]) > np.abs(c.jt["l-hand"][0]) - 0.05))
    ponta = lambda a: c.olho[1] + np.interp(a, *co.CONTORNO) - 0.006  # noqa: E731
    cab = co.cabelo(c, 32, 7, ponta, lambda a, t: 0.005 * (1 - rampa(t, 0.8, 1)) + 0.0012, pelo * 1.2, cor("#7a5a3c"), pelo * 0.6)
    manga = xadrez(cor("#b32638"), cor("#f2dcd8"), cor("#5c1420"), 0.036)
    pano = camisa(c, 1.0, c.jt["neck"][1] + 0.006, 0.020, colete(cor("#ff4f12"), manga), dobra=0.008)
    calca = ro.calca(c, 1.045, 0.040, lambda y: np.interp(y, [.03, .3, .55, .85], [.118, .108, .106, .112]), 0.022, dobra=0.015,
                     pintar=camuflado, semente=5)
    botas = ro.calcados(c, 0.235, (cor("#1d1a18"), cor("#38322c"), cor("#2a2622")), ro.pintar_bota, res=(256, 128))
    return [pele, co.olhos(c, cor("#3a4a3a")), cab, bone(c, cor("#5b4a24"), cor("#463818")), pano, calca, botas]


def lenhador():
    c = co.Corpo({"universal-male-young-averagemuscle-averageweight": 0.8, "universal-male-young-maxmuscle-minweight": 0.3,
                  "universal-male-young-averagemuscle-minweight": 0.0, "torso-vshape-incr": 0.25, "stomach-tone-incr": 0.0,
                  "head-square": 0.7})
    tom, pelo = cor("#b98262"), cor("#2a1a12")
    pele = co.pele(c, 1.0, None, pintor_pele(tom, pelo, pelo, 1.0, 0.95, []))
    pele = so_faces(pele, (pele.v[:, 1] > c.jt["neck"][1] - 0.075) & (np.abs(pele.v[:, 0]) < 0.115)
                    | (np.abs(pele.v[:, 0]) > np.abs(c.jt["l-hand"][0]) - 0.05))
    ponta = lambda a: c.olho[1] + np.interp(a, *co.CONTORNO) - 0.006  # noqa: E731
    cab = co.cabelo(c, 32, 7, ponta, lambda a, t: 0.005 * (1 - rampa(t, 0.8, 1)) + 0.0012, pelo * 1.2, cor("#5a3c28"), pelo * 0.6)
    pano = camisa(c, 1.0, c.jt["neck"][1] + 0.004, 0.012, xadrez(cor("#b5283a"), cor("#f0c8c4"), cor("#4a0f1c")))
    calca = ro.calca(c, 1.045, 0.040, lambda y: np.interp(y, [.03, .3, .55, .85], [.112, .102, .100, .108]), 0.020, dobra=0.014,
                     pintar=lambda c, mp, ci, ba: ro.pano(mp, cor("#232a48"), cor("#4a5478"), 0.16), semente=9)
    botas = ro.calcados(c, 0.235, (cor("#4a2f1c"), cor("#c9a368"), cor("#8a6a3a")), ro.pintar_bota, res=(256, 128))
    return [pele, co.olhos(c, cor("#4a3a26")), cab, bone(c, cor("#5c5a30"), cor("#4a4826")), pano, calca, botas]


class Mulher(co.Corpo):
    """O corpo base é de homem: afina braços, pernas e pescoço, estreita os ombros e dá a barriga de oito meses."""

    def __init__(self):
        super().__init__({"universal-male-young-maxmuscle-minweight": 0.0, "universal-male-young-averagemuscle-minweight": 0.7,
                          "universal-male-young-averagemuscle-averageweight": 0.5, "male-young-maxmuscle-minweight-idealproportions": 0.2,
                          "torso-vshape-incr": 0.0, "stomach-tone-incr": 0.0, "head-oval": 1.0})
        v, j = self.v.copy(), self.jt
        for l, s in (("l", "E"), ("r", "D")):
            for a, b, nomes, k in ((f"{l}-shoulder", f"{l}-elbow", (f"braco_{s}",), 0.74), (f"{l}-elbow", f"{l}-hand", (f"antebraco_{s}",), 0.76),
                                   (f"{l}-knee", f"{l}-ankle", (f"canela_{s}",), 0.84), (f"{l}-upper-leg", f"{l}-knee", (f"coxa_{s}",), 0.95)):
                w = sum(self.osso(n) for n in nomes)[:, None]
                eixo = j[b] - j[a]
                t = np.clip((v - j[a]) @ eixo / (eixo @ eixo), 0, 1.1)[:, None]
                centro = j[a] + eixo * t
                v = v * (1 - w) + (centro + (v - centro) * k) * w
        y = v[:, 1]
        tronco = self._soma("quadril", "coluna", "peito", "ombro")
        k = np.interp(y, [0.86, 0.98, 1.12, 1.30, 1.42, 1.50], [1.10, 1.09, 0.90, 0.86, 0.84, 0.82])
        v[:, 0] *= 1 + (k - 1) * np.clip(tronco, 0, 1)
        frente = rampa(v[:, 2], 0.0, 0.07) * np.clip(tronco, 0, 1)
        yb = 1.085
        d = np.sqrt((v[:, 0] / 0.185) ** 2 + ((y - yb) / 0.205) ** 2)
        v[:, 2] += 0.180 * np.cos(np.clip(d, 0, 1) * np.pi / 2) ** 1.3 * frente
        for s in (1, -1):
            d = np.hypot((v[:, 0] - s * 0.075) / 0.085, (y - 1.315) / 0.085)
            v[:, 2] += 0.030 * np.exp(-d ** 2 * 1.3) * frente
        cab = self._soma("cabeca", "pescoco")
        eixo_z = j["head"][2]
        k = np.interp(y, [1.44, 1.52, 1.58, 1.64, 1.70], [0.84, 0.84, 0.88, 0.95, 0.97])
        v[:, 0] *= 1 + (k - 1) * cab
        v[:, 2] = eixo_z + (v[:, 2] - eixo_z) * (1 + (k - 1) * 0.6 * cab)
        viz = m.vizinhos(len(v), self.f)
        corpo_todo = (np.clip(tronco, 0, 1) * (1 - cab))[:, None]
        v = v * (1 - corpo_todo) + m.suavizar(v, viz, 5) * corpo_todo
        self.v = v
        self.n = m.normais(v, self.f)
        self.bvh = m.arvore(v, self.f)


def saia(c, cintura, barra, cor_base, cor_luz):
    n = 40
    ang = np.arange(n) * 2 * np.pi / n
    zc = c.jt["l-upper-leg"][2] + 0.005
    v, cai, ant = [], np.zeros(n), None
    for k, y in enumerate(np.linspace(cintura, barra, 12)):
        r = np.array([ro._raio(c.bvh, (0, y, zc), a, 0.40) for a in ang])
        cai = np.maximum(r + 0.010, cai - (0 if ant is None else (ant - y) * 0.04)) if y > 0.80 else cai + 0.0035
        ant = y
        solto = rampa(y, cintura - 0.10, barra)
        pregas = 1 + 0.045 * solto * np.sin(ang * 9 + 0.6 * np.sin(ang * 2))
        v.append(np.stack([cai * pregas * np.sin(ang), np.full(n, y) + 0.012 * solto * np.cos(ang * 3), cai * pregas * np.cos(ang) + zc], 1))
    v = np.concatenate(v)
    f, uv = m.grade(12, n, inverter=True)
    w = np.zeros((len(v), m.N_OSSOS))
    perna = rampa(v[:, 1], cintura - 0.08, barra) * 0.75
    esq = rampa(v[:, 0], -0.10, 0.10)
    w[:, m.INDICE["quadril"]] = 1 - perna
    w[:, m.INDICE["coxa_E"]] = perna * esq
    w[:, m.INDICE["coxa_D"]] = perna * (1 - esq)
    p = Peca("saia", v, f, uv, m.limitar(w), aspereza=0.9, dupla=True)
    p.n = m.normais(v, f)
    mapa, cheio = m.rasterizar(p, (256, 256), ao=np.ones(len(v)))
    p.imagem = m.sangrar(ro.pano(mapa, cor_base, cor_luz), cheio)
    return p


def moradora():
    c = Mulher()
    tom, pelo = cor("#d0a084"), cor("#33170f")
    preto = cor("#18171c")
    alca = c.jt["neck"][1] - 0.055
    nua = pintor_pele(tom, pelo, cor("#3a2218"), 0.0, 0.6, [])

    def vestida(c, mapa):
        """A blusa de alça é justa: vai pintada na pele, com a borda certinha."""
        img = nua(c, mapa)
        p = mapa["p"]
        x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
        decote = alca - 0.085 - 0.030 * rampa(x, 0.07, 0.0) * (z > 0)
        cava = rampa(x, 0.150 + 0.20 * np.maximum(alca - 0.10 - y, 0), 0.147 + 0.20 * np.maximum(alca - 0.10 - y, 0))
        pano = np.maximum(rampa(y, decote + 0.002, decote - 0.002) * cava, rampa(np.abs(x - 0.088), 0.0125, 0.0105) * (y > decote - 0.01) * (y < c.jt["neck"][1] + 0.03))
        pano = pano * (y > 0.80)
        tecido = np.ones(p.shape) * preto * (0.8 + 0.5 * ruido(p, 300, 2))[..., None]
        tecido = misturar(tecido, cor("#3c3944"), rampa(ruido(p * [1, 0.35, 1], 30, 4), 0.5, 0.85) * 0.5)
        k = pano[..., None]
        return img * (1 - k) + tecido * (0.5 + 0.5 * np.clip(mapa["ao"], 0, 1))[..., None] * k
    pele = co.pele(c, 0.95, (0.06, 0.70), vestida)
    ponta = lambda a: c.olho[1] + np.interp(a, *co.CONTORNO) - 0.004  # noqa: E731
    cab = co.cabelo(c, 40, 8, ponta, lambda a, t: 0.012 * (1 - rampa(t, 0.75, 1)) + 0.0015, pelo * 1.2, cor("#7a4630"), pelo * 0.55, mecha=0.002)
    coque_v = []
    for i in range(9):
        b = np.pi * i / 8
        for k in range(14):
            a = 2 * np.pi * k / 14
            coque_v.append([0.046 * np.sin(b) * np.cos(a), 0.044 * np.cos(b), 0.046 * np.sin(b) * np.sin(a)])
    coque_f, coque_uv = m.grade(9, 14)
    coque_v = np.array(coque_v) + [0, c.olho[1] + 0.075, c.centro[2] - 0.115]
    coque = Peca("coque", coque_v, coque_f, coque_uv, m.so("cabeca", len(coque_v)), aspereza=0.4)
    coque.imagem = cab.imagem[::2, ::2]
    sapatos = ro.calcados(c, 0.100, (cor("#1b191c"), cor("#2c292e"), cor("#2c292e")), ro.pintar_tenis, res=(256, 128))
    return [pele, co.olhos(c, cor("#4f5a3a")), cab, coque, saia(c, 1.045, 0.50, preto, cor("#34313c")), sapatos]


GENTE = {"lenhador": lenhador, "cacador": cacador, "moradora": moradora}

if __name__ == "__main__":
    pedidos = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else list(GENTE)
    for nome in pedidos:
        gerar.limpar()
        pecas = GENTE[nome]()
        arm = gerar.armadura()
        for p in pecas:
            gerar.objeto(p, nome, arm)
        print(nome, {p.nome: p.triangulos for p in pecas}, "total", sum(p.triangulos for p in pecas))
        bpy.ops.export_scene.gltf(
            filepath=str(SAIDA / f"{nome}.glb"), export_format="GLB", export_animations=False, export_yup=True,
            export_image_format="JPEG", export_jpeg_quality=85, export_def_bones=False, export_rest_position_armature=True,
            export_skins=True, export_morph=False, export_apply=False, export_tangents=False)
