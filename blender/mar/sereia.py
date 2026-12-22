"""Sereia: rosto, braços e tronco de gente; escamas do peito para baixo e cauda de peixe da cintura em diante."""
from pathlib import Path

import numpy as np

import comum
import corpo as co
import malha as m
from elenco import pintor_pele
from esqueleto import INDICE
from malha import Peca, cor, grade, misturar, rampa, ruido

COS = 1.03                                   # onde a cauda começa
CAUDA = [0.84, 0.62, 0.40, 0.20, 0.03]       # altura dos ossos da cauda
TRONCO = ["quadril", "coluna", "peito", "pescoco", "cabeca", "ombro_E", "braco_E", "antebraco_E", "mao_E",
          "ombro_D", "braco_D", "antebraco_D", "mao_D"]
NOMES = TRONCO + [f"cauda_{k}" for k in range(1, 6)] + ["cabelo_1", "cabelo_2", "cabelo_3"]
FIO = [(0, 1.66, -0.06), (0, 1.46, -0.13), (0, 1.24, -0.15)]
VERDE, CLARO, FUNDO, OURO = cor("#2f8f74"), cor("#8fe0b0"), cor("#0f3f4a"), cor("#d8c46a")


class Corpo(co.Corpo):
    def __init__(self):
        alvo = np.load(Path(__file__).parent / "base" / "feminino.npz")
        v = co.BASE["v"].astype(float)
        v[alvo["i"].astype(int)] += alvo["d"].astype(float)
        ids = np.unique(co.BASE["f_body"])
        chao, topo = v[ids, 1].min(), v[ids, 1].max()
        v = (v - [0, chao, 0]) * 1.72 / (topo - chao)
        self.jt = co.juntas(v)
        self.v = co._fechar_mao(v, self.jt)
        self.f = co.BASE["f_body"]
        self.uv = co.BASE["uv"][co.BASE["fuv_body"]].reshape(-1, 2).astype(float)
        self.w = co._pesos(self.f)
        # O corpete de escamas é liso: apaga o relevo da pele por baixo dele.
        viz = m.vizinhos(len(self.v), self.f)
        coberto = m.suavizar(self.corpete(self.v)[:, None], viz, 10)
        liso = m.suavizar(self.v, viz, 170)
        # Alisar encolhe: devolve a largura do tronco. A frente vira uma curva só, como um corpete rígido.
        liso[:, 0] *= 1.10
        x, y, z = liso.T
        meia = np.interp(y, [.95, 1.05, 1.15, 1.25, 1.35, 1.45], [.150, .128, .130, .146, .156, .160])
        funda = np.interp(y, [.95, 1.05, 1.15, 1.22, 1.29, 1.37, 1.45], [.108, .100, .106, .122, .124, .100, .070])
        curva = funda * np.maximum(1 - np.abs(x / meia) ** 2.3, 0) ** .5
        frente = rampa(z, -.02, .03)
        liso[:, 2] = z * (1 - frente) + np.maximum(curva, z * .55) * frente
        self.v = self.v * (1 - coberto) + liso * coberto
        self.v += m.normais(self.v, self.f) * coberto * .007
        self.n = m.normais(self.v, self.f)
        self.bvh = m.arvore(self.v, self.f)
        self.olho = self.jt["l-eye"]
        self.centro = np.array([0, self.olho[1] + 0.03, self.jt["head"][2] - 0.002])

    def corpete(self, p):
        """1 onde as escamas cobrem o tronco: até logo abaixo das clavículas, sem descer pelos braços."""
        alto = self.jt["l-shoulder"][1] - .012 - .030 * np.exp(-(p[..., 0] / .05) ** 2) * (p[..., 2] > 0)
        braco = rampa(np.abs(p[..., 0]), .152, .140)
        return rampa(p[..., 1], alto + .004, alto - .004) * braco


def pesos(w):
    """Do esqueleto dos personagens para o da sereia; o que era da perna vai para a cauda."""
    r = np.zeros((len(w), len(NOMES)))
    for k, n in enumerate(TRONCO):
        r[:, k] = w[:, INDICE[n]]
    r[:, 0] += 1 - r.sum(1)
    return r


def pesos_da_cauda(y):
    r = np.zeros((len(y), len(NOMES)))
    resto = np.ones(len(y))
    for k, h in enumerate(CAUDA):
        passa = rampa(y, h + .10, h - .10)
        r[:, len(TRONCO) + k - 1 if k else 0] += resto * (1 - passa)
        resto = resto * passa
    r[:, len(TRONCO) + 4] += resto
    return r


def escamas(img, a, y, tam=.026):
    """Escamas em fileiras alternadas. `a`: metros em volta do corpo; `y`: altura."""
    lin = y / (tam * .62)
    cor_final = np.zeros(img.shape)
    feito = np.zeros(y.shape)
    for k in (0, 1):  # a fileira de cima cobre a de baixo
        i = np.floor(lin) + 1 - k
        dx = (a / tam + .5 * (i % 2)) % 1 - .5
        dy = lin - i
        col = np.floor(a / tam + .5 * (i % 2))
        r = np.hypot(dx * 1.12, dy * .62)
        dentro = (r < .60) & (feito == 0)
        tom = ruido(np.stack([col, i, col * 0], -1) * 1.0, 1.37, 4)
        c = np.ones(img.shape) * VERDE
        c = misturar(c, CLARO, rampa(r, .20, .50) * .75)
        c = misturar(c, FUNDO, rampa(r, .52, .60) * .85)
        c = misturar(c, OURO, rampa(tom, .70, .90) * .40)
        c = misturar(c, cor("#1f6f8f"), rampa(tom, .35, .10) * .55)
        cor_final = np.where(dentro[..., None], c, cor_final)
        feito = np.maximum(feito, dentro)
    return np.where(feito[..., None] > 0, cor_final, np.ones(img.shape) * FUNDO)


def pintar(tom, cabelo):
    base = pintor_pele(tom, cabelo, cabelo * .7, 0, .9, [])

    def f(c, mapa):
        p = mapa["p"]
        img = base(c, mapa)
        x, y = p[..., 0], p[..., 1] - c.olho[1]
        # Boca com cor e olhos marcados: de longe o rosto precisa se ler.
        boca = np.hypot(x / .024, (y + .066) / .0085)
        img = misturar(img, cor("#b2524e"), rampa(boca, 1.1, .7) * (p[..., 2] > .05) * .55)
        corpete = c.corpete(p)
        a = np.arctan2(x, p[..., 2] - .01) * .13
        esc = escamas(img, a, p[..., 1])
        esc = esc * (.55 + .45 * mapa["ao"])[..., None]
        img = misturar(img, esc, corpete)
        beira = corpete * (1 - c.corpete(p + [0, .012, 0]))
        img = misturar(img, OURO, beira * .8)
        # Escamas soltas nos ombros e nos antebraços, sumindo na pele.
        solta = rampa(np.abs(x), .42, .62) * rampa(ruido(p, 45, 3), .45, .7)
        return misturar(img, VERDE * 1.1, solta * .5)
    return f


def cauda(c):
    colunas, zc = 28, c.jt["l-upper-leg"][2] + .008
    ang = np.arange(colunas) * 2 * np.pi / colunas
    ys = np.concatenate([np.linspace(COS + .004, .84, 7), np.linspace(.79, -.08, 20)])
    from roupa import _raio
    corpo = {}
    for y in ys:
        r = np.array([_raio(c.bvh, (0, max(y, .95), zc), a) for a in ang]) + .004
        corpo[y] = m.suavizar(r, np.array([(i, (i + s) % colunas) for i in range(colunas) for s in (1, -1)]), 2)
    largo = ([-.08, .02, .12, .28, .46, .64, .80, .90, .98, 1.03], [.026, .031, .042, .070, .106, .142, .160, .158, .146, .136])
    fundo = ([-.08, .02, .12, .28, .46, .64, .80, .90, .98, 1.03], [.020, .025, .036, .062, .092, .116, .126, .118, .104, .096])
    v = []
    for y in ys:
        a, b = np.interp(y, *largo), np.interp(y, *fundo)
        elipse = a * b / np.sqrt((b * np.sin(ang)) ** 2 + (a * np.cos(ang)) ** 2)
        k = rampa(y, 1.03, .86)
        r = corpo[y] * (1 - k) + elipse * k
        v.append(np.stack([r * np.sin(ang), np.full(colunas, y), r * np.cos(ang) + zc * (1 - rampa(y, .7, .3))], 1))
    v = np.concatenate(v)
    faces, uv = grade(len(ys), colunas, inverter=True)
    alt = {i: y for i, y in enumerate(np.repeat(ys, colunas))}
    uv = [(u, (alt[i] + .10) / 1.18) for (u, _), i in zip(uv, [i for f in faces for i in f])]
    w = pesos_da_cauda(v[:, 1])
    topo = rampa(v[:, 1], .90, 1.0)[:, None]
    w = w * (1 - topo) + pesos(m.transferir(v, c.bvh, c.v, c.f, c.w)) * topo
    p = Peca("cauda", v, faces, uv, w, aspereza=.34, dupla=True)
    larg, alto = 512, 1024
    u, t = comum.coordenadas(larg, alto)
    y = t * 1.18 - .10
    a = (u - .5) * 2 * np.pi
    raio = np.interp(y, *largo)
    # As fileiras encolhem com a cauda, sem a emenda aparecer nas costas.
    n = np.round(2 * np.pi * .15 / .026)
    passo = np.clip(raio[:, 0] / .15, .3, 1.2)
    fileira = np.cumsum(1.18 / alto / passo)
    img = escamas(np.zeros((alto, larg, 3)), (u * n) * .026, np.tile(fileira[:, None], larg), .026)
    q = np.stack([np.sin(a) * .15, y, np.cos(a) * .15], -1)
    img = misturar(img, FUNDO, rampa(np.cos(a), -.1, -1) * .55)            # dorso escuro
    img = misturar(img, cor("#c9ecc0"), rampa(np.cos(a), .35, 1) * .30)     # frente clara
    img = misturar(img, cor("#1a5f86"), rampa(y, .5, .0) * .45)
    img = misturar(img, OURO, rampa(np.abs(y - COS + .012 + .010 * np.sin(a * 9)), .010, .004) * .8)
    p.imagem = img * (.86 + .28 * ruido(q, 7, 2))[..., None]
    return p


def leque(origem, lobos, osso, comprimento, ondas=5):
    """Membrana com raios. `lobos`: lista de (ângulo de, até, comprimento) no plano x-y, a partir de baixo."""
    pecas = []
    for de, ate, comp in lobos:
        raios, passos = 19, 9
        a = np.radians(np.linspace(de, ate, raios))
        s = np.linspace(0, 1, passos)
        v = np.zeros((passos, raios, 3))
        t = np.linspace(0, 1, raios)
        borda = comp * (.60 + .40 * np.sin(np.pi * np.clip(t * .9 + .12, 0, 1)) ** .8) * (1 + .055 * np.cos(np.arange(raios) * np.pi))
        for i, x in enumerate(s):
            r = borda * x
            v[i, :, 0] = np.sin(a) * r
            v[i, :, 1] = -np.cos(a) * r - .05 * x * np.abs(np.sin(a))
            v[i, :, 2] = .020 * x * np.sin(t * ondas * np.pi) + .010 * x * x
        v = v.reshape(-1, 3) + origem
        faces, uv = grade(passos, raios, fechada=False)
        w = np.zeros((len(v), len(NOMES)))
        w[:, NOMES.index(osso)] = 1
        pecas.append(Peca("leque", v, faces, uv, w))
    return pecas


def nadadeiras():
    pecas = leque([0, -.05, 0], [(6, 92, .46), (-6, -92, .46)], "cauda_5", .46)
    for s in (1, -1):
        pecas += leque([s * .150, .80, 0], [(s * 30, s * 95, .15)], "cauda_1", .15, 2)
        pecas += leque([s * .060, .24, 0], [(s * 25, s * 85, .12)], "cauda_4", .12, 2)
    u, v = comum.coordenadas(256, 128)
    raio = np.abs(((u * 18 + .5) % 1) - .5) * 2
    img = np.ones((128, 256, 3)) * cor("#3fae93")
    img = misturar(img, cor("#b9f0c4"), rampa(1 - v, .35, 1) * .75)
    img = misturar(img, FUNDO, rampa(1 - v, .30, 0) * .7)
    img = misturar(img, cor("#175a68"), rampa(raio, .30, .08) * .75)
    img = misturar(img, OURO, rampa(1 - v, .93, .98) * .6)
    return comum.juntar("nadadeiras", pecas, img, aspereza=.35, dupla=True)


def mechas(c, claro, base, escuro):
    """Cabelo comprido, solto na água: mechas achatadas que saem da nuca e abrem para trás."""
    r = np.random.default_rng(8)
    pecas = []
    for k in range(34):
        t = k / 33
        a = np.radians(np.interp(t, [0, 1], [-118, 118]) + 180 + r.uniform(-4, 4))
        cima = r.uniform(-.05, .035)
        raiz = c.centro + [np.sin(a) * .066, cima, np.cos(a) * .078]
        comp, passos, voltas = r.uniform(.42, .68), 13, 6
        larg = r.uniform(.020, .034)
        fase, giro = r.uniform(0, 6.28), r.uniform(.8, 1.5)
        fora = np.array([np.sin(a), 0, np.cos(a)])
        v = np.zeros((passos, voltas, 3))
        eixo = np.zeros((passos, 3))
        for i in range(passos):
            s = i / (passos - 1)
            eixo[i] = raiz + fora * (.018 + .085 * np.sin(s * 1.9)) + [0, -comp * s, -.05 * s]
            eixo[i] += np.array([np.cos(a), 0, -np.sin(a)]) * .040 * s * np.sin(s * 6 * giro + fase) + fora * .022 * s * np.cos(s * 7 * giro + fase)
        for i in range(passos):
            s = i / (passos - 1)
            d = eixo[min(i + 1, passos - 1)] - eixo[max(i - 1, 0)]
            d /= np.linalg.norm(d)
            lado = np.cross(d, fora)
            lado /= np.linalg.norm(lado)
            esp = np.cross(lado, d)
            g = larg * (1 - s ** 2.2) ** .7 * (.55 + .9 * np.sin(min(1, s * 2.2) * np.pi / 2)) + .0006
            for j in range(voltas):
                b = j / voltas * 2 * np.pi
                v[i, j] = eixo[i] + lado * np.cos(b) * g + esp * np.sin(b) * g * .34
        v = v.reshape(-1, 3)
        faces, uv = grade(passos, voltas)
        w = np.zeros((len(v), len(NOMES)))
        resto = np.ones(len(v))
        w[:, NOMES.index("cabeca")] = 1 - (p1 := rampa(v[:, 1], 1.66, 1.52))
        p2, p3 = rampa(v[:, 1], 1.50, 1.36), rampa(v[:, 1], 1.30, 1.16)
        w[:, NOMES.index("cabelo_1")] = p1 * (1 - p2)
        w[:, NOMES.index("cabelo_2")] = p1 * p2 * (1 - p3)
        w[:, NOMES.index("cabelo_3")] = p1 * p2 * p3
        n = m.normais(v, faces)
        if ((v - np.repeat(eixo, voltas, 0)) * n).sum() < 0:
            faces = [f[::-1] for f in faces]
            uv = [x for q in range(0, len(uv), 4) for x in uv[q:q + 4][::-1]]
        pecas.append(Peca("mecha", v, faces, uv, w))
    u, t = comum.coordenadas(128, 256)
    fio = .6 * ruido(np.stack([u * 14, t * 1.2, u * 0], -1), 1.6, 3) + .4 * ruido(np.stack([u * 40, t * 2, u * 0], -1), 1.6, 5)
    img = np.ones((256, 128, 3)) * base
    img = misturar(img, escuro, rampa(fio, .5, .2) * .9)
    img = misturar(img, claro, rampa(fio, .5, .8) * .8)
    img = misturar(img, claro, rampa(t, .5, 0) * .35)
    return comum.juntar("mechas", pecas, img, aspereza=.4, dupla=True)


def fazer():
    comum.limpar()
    c = Corpo()
    tom = cor("#dcae90")
    base, claro, escuro = cor("#a8482a"), cor("#f0a35c"), cor("#4a1712")
    pele = co.pele(c, COS, None, pintar(tom, base))
    olhos = co.olhos(c, cor("#3fa08a"))
    olhos.imagem = np.clip(olhos.imagem * 1.1, 0, 1)

    def volume(a, t):
        return (.010 + .012 * np.sin(np.clip(t, 0, 1) * np.pi * .8)) * (.35 + .65 * rampa(t, 0, .18))
    fios = ([0, 12, 26, 44, 60, 80, 110, 180], [.074, .062, .030, -.010, -.050, -.085, -.10, -.11])
    casco = co.cabelo(c, 42, 9, lambda a: c.olho[1] + np.interp(a, *fios), volume, base, claro, escuro, mecha=.012, cair=True)
    pecas = [pele, olhos, casco]
    for p in pecas:
        p.w = pesos(p.w)
    pecas += [mechas(c, claro, base, escuro), cauda(c), nadadeiras()]
    j = c.jt
    pos = {"quadril": [0, j["l-upper-leg"][1] + .01, 0], "coluna": j["spine-3"], "peito": j["spine-2"],
           "pescoco": j["neck"], "cabeca": j["head"]}
    for lado, l in (("E", "l"), ("D", "r")):
        pos |= {f"ombro_{lado}": j[f"{l}-clavicle"], f"braco_{lado}": j[f"{l}-shoulder"],
                f"antebraco_{lado}": j[f"{l}-elbow"], f"mao_{lado}": j[f"{l}-hand"]}
    pai = {"quadril": None, "coluna": "quadril", "peito": "coluna", "pescoco": "peito", "cabeca": "pescoco"}
    for lado in "ED":
        pai |= {f"ombro_{lado}": "peito", f"braco_{lado}": f"ombro_{lado}", f"antebraco_{lado}": f"braco_{lado}",
                f"mao_{lado}": f"antebraco_{lado}"}
    for k, h in enumerate(CAUDA):
        pos[f"cauda_{k + 1}"], pai[f"cauda_{k + 1}"] = (0, h, 0), f"cauda_{k}" if k else "quadril"
    for k, x in enumerate(FIO):
        pos[f"cabelo_{k + 1}"], pai[f"cabelo_{k + 1}"] = x, f"cabelo_{k}" if k else "cabeca"
    for n in ("coluna", "peito", "pescoco", "cabeca"):
        pos[n] = np.array(pos[n]) * [0, 1, 1]
    comum.gravar("sereia", [(n, pai[n], pos[n]) for n in NOMES], pecas)
