"""Roupas e acessórios para a gente da rua e do estúdio, sobre o corpo de blender/personagens."""
import sys
from pathlib import Path

import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parents[1] / "personagens"))
import corpo as co  # noqa: E402
import elenco as el  # noqa: E402
import malha as m  # noqa: E402
import roupa as ro  # noqa: E402
from esqueleto import INDICE, unit  # noqa: E402
from malha import Peca, cor, misturar, rampa, ruido  # noqa: E402

# O que cada peça marca no vértice, para o jogo trocar a cor (ver src/fases/calcada/gente.ts).
FIXO, CIMA, BAIXO, CABELO, PELE = (0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1), (1, 1, 1)

BRACOS = ("braco", "antebraco", "mao")
PERNAS = ("coxa", "canela", "pe_", "dedos")


def marcar(peca, marca, metal=False):
    peca.marca, peca.brilha = marca, metal
    return peca


# ---------------------------------------------------------------- corpo

def _refazer(c, mudar):
    """Aplica `mudar(pontos)` ao corpo e às juntas e refaz o que depende deles."""
    nomes = list(c.jt)
    j = mudar(np.array([c.jt[n] for n in nomes]), None)
    c.v = mudar(c.v, c)
    c.jt = dict(zip(nomes, j))
    c.n = m.normais(c.v, c.f)
    c.bvh = m.arvore(c.v, c.f)
    c.olho = c.jt["l-eye"]
    c.centro = np.array([0, c.olho[1] + 0.03, c.jt["head"][2] - 0.002])
    return c


def _para_o_eixo(c, v, a, b, peso, quanto):
    """Engrossa (positivo) ou afina (negativo) um membro em volta do osso de `a` até `b`."""
    d = b - a
    t = np.clip(((v - a) @ d) / (d @ d), 0, 1)[:, None]
    return v + (v - a - t * d) * (peso * quanto)[:, None]


def mulher(c, busto=1.0):
    ombro, quadril, olho = c.jt["l-shoulder"], c.jt["l-upper-leg"], c.olho.copy()
    pesos = {n: c._soma(n) for n in ("braco_E", "braco_D", "antebraco_E", "antebraco_D", "coxa_E", "coxa_D", "canela_E", "canela_D")}
    juntas = {k: x.copy() for k, x in c.jt.items()}

    def mudar(v, corpo):
        v = v.copy()
        y = v[:, 1]
        cintura = quadril[1] + 0.20
        fx = np.interp(y, [0, quadril[1] - .25, quadril[1] - .02, cintura, cintura + .12, ombro[1] - .03, ombro[1] + .10, olho[1] - .05, olho[1] + .2],
                       [1, 1.0, 1.07, .84, .87, .90, .84, .95, .97])
        fz = np.interp(y, [0, quadril[1] - .02, cintura, ombro[1] - .1, ombro[1] + .1, olho[1] - .05], [1, 1.04, .88, .90, .86, 1])
        if corpo is not None:
            for l, s in (("E", "l"), ("D", "r")):
                v = _para_o_eixo(c, v, juntas[f"{s}-shoulder"], juntas[f"{s}-elbow"], pesos[f"braco_{l}"], -.24)
                v = _para_o_eixo(c, v, juntas[f"{s}-elbow"], juntas[f"{s}-hand"], pesos[f"antebraco_{l}"], -.20)
                v = _para_o_eixo(c, v, juntas[f"{s}-knee"], juntas[f"{s}-ankle"], pesos[f"canela_{l}"], -.14)
        # Dos ombros para fora o braço anda junto, sem encolher.
        borda = abs(ombro[0])
        x = np.clip(v[:, 0], -borda, borda)
        v[:, 0] += x * (fx - 1)
        v[:, 2] = v[:, 2] * fz
        if corpo is not None and busto:
            for s in (1, -1):
                d = ((np.abs(v[:, 0] - s * .078) / .062) ** 2 + ((y - (ombro[1] - .135)) / .068) ** 2)
                v[:, 2] += .052 * busto * np.exp(-d) * (v[:, 2] > .02) * (corpo.osso("peito") + corpo.osso("coluna") > .3)
        return v
    return _refazer(c, mudar)


def gordo(c, quanto=1.0):
    quadril, ombro = c.jt["l-upper-leg"], c.jt["l-shoulder"]

    def mudar(v, corpo):
        if corpo is None:
            return v
        v = v.copy()
        tronco = corpo._soma("quadril", "coluna", "peito")
        y = v[:, 1]
        barriga = np.exp(-(((y - quadril[1] - .13) / .19) ** 2)) * tronco
        v[:, 0] *= 1 + .26 * quanto * barriga
        v[:, 2] += (.115 * rampa(v[:, 2], -.02, .10) - .04 * rampa(v[:, 2], .0, -.10)) * barriga * quanto
        peito = np.exp(-(((y - ombro[1] + .12) / .12) ** 2)) * tronco
        v[:, 0] *= 1 + .08 * quanto * peito
        for l, s in (("E", "l"), ("D", "r")):
            v = _para_o_eixo(c, v, c.jt[f"{s}-shoulder"], c.jt[f"{s}-elbow"], corpo.osso(f"braco_{l}"), .20 * quanto)
        rosto = corpo.osso("cabeca") * rampa(y, c.olho[1] + .01, c.olho[1] - .08)
        v[:, 0] *= 1 + .12 * quanto * rosto
        return v
    return _refazer(c, mudar)


def pele(c, fica, pintar, res=512, finura=(0.17, 0.10, 0.30)):
    """Só a pele que aparece. `fica` é a máscara dos vértices à mostra."""
    ok = fica[c.f].all(1) & ~co._escondidas(c)
    faces, cantos = c.f[ok], np.repeat(ok, 4)
    viz = m.vizinhos(len(c.v), c.f)
    curva = m.suavizar(np.einsum("ij,ij->i", m.suavizar(c.v, viz, 8) - c.v, c.n), viz, 3)
    ao = np.ones(len(c.v))
    ids = np.unique(faces)
    ao[ids] = m.oclusao(c.v[ids], c.n[ids], c.bvh, 24)
    cab, mao = c.osso("cabeca") > .5, c._soma("mao") > .5
    v, f, uv, w = co._reduzir(c.v, faces, c.uv[cantos], c.w, [(cab, finura[0]), (mao, finura[1]), (~cab & ~mao, finura[2])])
    p = Peca("pele", v, f, uv, m.limitar(w), aspereza=.55)
    p.n = m.transferir(v, c.bvh, c.v, c.f, c.n)
    p.n /= np.linalg.norm(p.n, axis=1, keepdims=True)
    p.attr = {"ao": m.transferir(v, c.bvh, c.v, c.f, ao), "curva": m.transferir(v, c.bvh, c.v, c.f, curva)}
    rosto = np.concatenate([[v[i][1] > c.olho[1] - .14 and abs(v[i][0]) < .12 for i in q] for q in f])
    co.empacotar(p, np.where(rosto, 2.2, 1.0))
    mapa, cheio = m.rasterizar(p, (res, res), **p.attr)
    p.imagem = m.sangrar(np.clip(pintar(c, mapa), 0, 1), cheio)
    return marcar(p, PELE)


def mostra(c, manga=None, gola=.0, perna=None):
    """Máscara da pele à mostra, com folga para entrar por baixo do pano. `manga`: fração do braço coberta (1 é o
    cotovelo, 2 o punho); `perna`: altura abaixo da qual a perna aparece."""
    ombro = c.jt["l-shoulder"][1]
    fica = c.osso("cabeca") + c.osso("pescoco") > .3
    fica |= (c.v[:, 1] > ombro + .02 - gola) & (np.abs(c.v[:, 0]) < .13 + gola * .4)
    if manga is not None:
        fica |= (posicao_no_braco(c, c.v) > manga - .16) & (_braco(c) > .3)
    if perna is not None:
        fica |= (c.v[:, 1] < perna + .03) & (c._soma(*PERNAS) > .5) & (c.v[:, 1] > .07)
    return fica


def _braco(c):
    if not hasattr(c, "_peso_braco"):
        c._peso_braco = m.suavizar(c._soma(*BRACOS), m.vizinhos(len(c.v), c.f), 6)
    return c._peso_braco


def posicao_no_braco(c, p):
    """0 no ombro, 1 no cotovelo, 2 no punho; -1 longe do braço."""
    saida = np.full(len(p), -1.0)
    for l in "lr":
        a, b, d = (c.jt[f"{l}-{n}"] for n in ("shoulder", "elbow", "hand"))
        t1 = ((p - a) @ (b - a)) / ((b - a) @ (b - a))
        t2 = ((p - b) @ (d - b)) / ((d - b) @ (d - b))
        t = np.where(t2 > 0, 1 + t2, np.minimum(t1, 1))
        no_eixo = np.where((t2 > 0)[:, None], b + np.clip(t2, 0, 2.4)[:, None] * (d - b), a + np.clip(t1, 0, 1)[:, None] * (b - a))
        saida = np.where((np.linalg.norm(p - no_eixo, axis=1) < .125) & (t > -.35), t, saida)
    return saida


def olhos(c, iris):
    return marcar(co.olhos(c, cor(iris)), FIXO)


# ---------------------------------------------------------------- roupa colada ao corpo

def cortar(v, faces, uv, w, d):
    """Corta a malha na linha em que o campo `d` passa por zero e fica com o lado positivo."""
    v, w, novo, meio = list(v), list(w), {}, {}
    nf, nuv = [], []
    for k, f in enumerate(faces):
        df = d[f]
        if (df <= 0).all():
            continue
        if (df > 0).all():
            nf.append(list(map(int, f)))
            nuv += [tuple(x) for x in uv[k]]
            continue
        poli, puv = [], []
        for i in range(len(f)):
            a, b = int(f[i]), int(f[(i + 1) % len(f)])
            ua, ub = uv[k][i], uv[k][(i + 1) % len(f)]
            if d[a] > 0:
                poli.append(a)
                puv.append(tuple(ua))
            if (d[a] > 0) != (d[b] > 0):
                t = d[a] / (d[a] - d[b])
                chave = (min(a, b), max(a, b))
                if chave not in meio:
                    meio[chave] = len(v)
                    v.append(v[a] * (1 - t) + v[b] * t)
                    w.append(w[a] * (1 - t) + w[b] * t)
                poli.append(meio[chave])
                puv.append(tuple(np.asarray(ua) * (1 - t) + np.asarray(ub) * t))
        # O redutor de malha só recebe polígonos do mesmo tamanho: tudo sai em triângulos e quadrados soltos.
        for i in range(1, len(poli) - 1):
            nf.append([poli[0], poli[i], poli[i + 1]])
            nuv += [puv[0], puv[i], puv[i + 1]]
    return np.array(v), nf, np.array(nuv), np.array(w)


def casca(c, nome, campo, folga, pintar, res=512, liso=10, finura=.22, marca=CIMA, dobra=.006, semente=1, aspereza=.85, bainha=.014):
    """Pano que segue o corpo. `campo`: máscara de vértices, ou distância até a borda do pano (positiva por dentro);
    `folga`: metros, ou função dos pontos."""
    campo = np.where(campo, 1.0, -1.0) if campo.dtype == bool else campo
    viz = m.vizinhos(len(c.v), c.f)
    base = m.suavizar(c.v, viz, liso)
    n = m.normais(base, c.f)
    f = folga(c.v) if callable(folga) else np.full(len(c.v), folga)
    q = c.v * [1, 1.6, 1]
    ondas = ((ruido(q, 13, semente) - .5) * 1.2 + (ruido(q, 31, semente + 1) - .5) * .6) * dobra
    # O pano nunca fica por dentro da pele que o alisamento encolheu.
    fundo = np.maximum(m.suavizar(np.maximum(np.einsum("ij,ij->i", c.v - base, n), 0), viz, 2), 0)
    casca_v = base + n * (f + fundo + np.maximum(ondas, -f * .5))[:, None]
    v, fs, uv, w = cortar(casca_v, c.f, c.uv.reshape(len(c.f), -1, 2), c.w, campo)
    v, fs, uv, w = co._reduzir(v, fs, uv, w, [(np.ones(len(v), bool), finura)])
    # Bainha: a borda vira para dentro, até a pele.
    pares = {}
    for face in fs:
        for i in range(len(face)):
            pares[(face[i], face[(i + 1) % len(face)])] = 1
    soltas = [(a, b) for (a, b) in pares if (b, a) not in pares]
    ids = sorted({i for par in soltas for i in par})
    novo = {i: len(v) + k for k, i in enumerate(ids)}
    nv = m.normais(v, fs)
    v = np.concatenate([v, v[ids] - nv[ids] * bainha])
    w = np.concatenate([w, w[ids]])
    uvs = list(map(tuple, uv))
    k, canto = 0, {}
    for face in fs:
        for i in face:
            canto[i] = uvs[k]
            k += 1
    for a, b in soltas:
        fs.append([b, a, novo[a], novo[b]])
        uvs += [canto[b], canto[a], canto[a], canto[b]]
    p = Peca(nome, v, fs, uvs, m.limitar(w), aspereza=aspereza, dupla=True)
    p.n = m.normais(v, fs)
    ao = m.oclusao(v, p.n, m.arvore(v, fs), 40, .16)
    ao = m.suavizar(ao, m.vizinhos(len(v), fs), 2)
    co.empacotar(p)
    mapa, cheio = m.rasterizar(p, (res, res), ao=ao)
    p.imagem = m.sangrar(np.clip(pintar(c, mapa), 0, 1), cheio)
    return marcar(p, marca)


def tronco(c, manga, barra, gola=.03, decote=None):
    """Campo de camisa: da barra à gola, com a manga até a fração dada do braço. Negativo em `manga` é sem manga."""
    v = c.v
    ombro = c.jt["l-shoulder"][1]
    d = v[:, 1] - barra
    d = np.minimum(d, np.maximum((manga - posicao_no_braco(c, v)) * .28, (.5 - _braco(c)) * .16))
    teto = ombro + .075 - gola + .035 * rampa(v[:, 2], .03, -.06) + 3 * np.maximum(np.abs(v[:, 0]) - .11, 0)
    d = np.minimum(d, teto - v[:, 1])
    if decote:
        fundo, larg = decote
        linha = ombro - fundo + np.abs(v[:, 0]) / larg * fundo
        d = np.minimum(d, np.maximum.reduce([(linha - v[:, 1]) * .5, np.abs(v[:, 0]) - larg, .02 - v[:, 2]]))
    return d


def por_dentro(c, cos, folga):
    """Folga de camisa para dentro da calça: some na altura do cós."""
    return lambda v: .004 + (folga - .004) * rampa(v[:, 1], cos, cos + .07)


def solta_no_corpo(c, calca, nome, campo, barra, folga, pintar, abre=.012, res=512, **k):
    """Camisa por fora da calça: a casca até a cintura e, dali para baixo, um pano que cai por cima da `calca`
    e dobra junto com ela: com pesos próprios, a coxa que sobe furaria a camisa."""
    emenda = quadril_de(c) + .075
    cima = casca(c, nome, np.minimum(campo, c.v[:, 1] - emenda + .02), folga, pintar, res=res, bainha=.004, **k)
    marca, dobra = k.get("marca", CIMA), k.get("dobra", .006)
    baixo = saia(c, emenda + .012, barra, None, pintar, folga=.0015, marca=marca, sobre=m.arvore(cima.v, cima.faces), abre=abre, linhas=8, dobra=dobra, calca=calca)
    return [cima, baixo]


def quadril_de(c):
    return c.jt["l-upper-leg"][1]


def saia(c, cintura, barra, raio, pintar, folga=.012, marca=BAIXO, res=(512, 256), pregas=0, n=36, linhas=9, presa=.35, dura=False,
         sobre=None, abre=0, dobra=0, calca=None):
    """Pano em volta das duas pernas, da cintura à barra. `raio`: (largura, fundo) na barra; sem ele, o pano só cai.
    `sobre`: malha em que a primeira linha se apoia (a camisa que ele continua). `calca`: peça
    que o pano cobre e acompanha."""
    ang = np.arange(n) * 2 * np.pi / n
    zc = c.jt["l-upper-leg"][2]
    roda = np.array([(i, (i + s) % n) for i in range(n) for s in (1, -1)])
    ys = cintura - (cintura - barra) * np.linspace(0, 1, linhas)
    perna = m.arvore(calca.v, calca.faces) if calca is not None else None
    v, ant = [], None
    for k, y in enumerate(ys):
        t = k / (linhas - 1)
        r = np.array([ro._raio(c.bvh, (0, y, zc), a, .27) for a in ang])
        if sobre is not None and k < 2:
            r = np.maximum([ro._raio(sobre, (0, y, zc), a, .29) for a in ang], r) + folga
        else:
            r = m.suavizar(r, roda, 3) + (.012 if sobre is not None else folga)
        if calca is not None:
            por_baixo = np.array([ro._raio(perna, (0, y, zc), a, .29) for a in ang])
            r = np.maximum(r, m.suavizar(np.maximum(por_baixo, por_baixo[roda[:, 1]].reshape(n, 2).max(1)), roda, 1) + .010)
        if raio:
            cone = np.hypot(raio[0] * np.sin(ang), raio[1] * np.cos(ang))
            r = np.maximum(r, cone * rampa(t, -.25, 1.05) if dura else cone * (.45 + .55 * t))
        if ant is not None:
            r = np.maximum(r, ant * .995 + abre / linhas)
        ant = r
        p = np.stack([np.sin(ang), np.full(n, y * 1.6), np.cos(ang)], 1) * [.2, 1, .2]
        r = r * (1 + pregas * .06 * t * np.sin(ang * 12)) + (ruido(p, 13, 1) - .5) * dobra * 1.4 * min(t * 2, 1)
        v.append(np.stack([r * np.sin(ang), np.full(n, y) + .010 * np.cos(ang) * (1 - t), r * np.cos(ang) + zc], 1))
    dentro = v[-1] * [.93, 1, .93] + [0, .015, zc * .07]
    v = np.concatenate([*v, dentro])
    f, uv = m.grade(linhas + 1, n, inverter=True)
    w = np.zeros((len(v), m.N_OSSOS))
    desce = rampa(v[:, 1], cintura - .06, barra + (cintura - barra) * .3)
    larg = raio[0] if raio else .2
    esq = rampa(v[:, 0], -larg * .7, larg * .7)
    w[:, INDICE["quadril"]] = 1 - desce * (1 - presa)
    w[:, INDICE["coxa_E"]] = desce * (1 - presa) * esq
    w[:, INDICE["coxa_D"]] = desce * (1 - presa) * (1 - esq)
    alto = rampa(v[:, 1], cintura - .07, cintura - .02)[:, None]
    if calca is not None:
        w = m.suavizar(m.transferir(v, perna, calca.v, calca.faces, calca.w), m.vizinhos(len(v), f), 2)
        topo = calca.v[:, 1].max()
        alto = rampa(v[:, 1], topo - .04, topo - .01)[:, None]
    w = w * (1 - alto) + ro._pesos_cos(c, v, f) * alto
    p = Peca("saia", v, f, uv, m.limitar(w), aspereza=.8, dupla=True)
    p.n = m.normais(v, f)
    ao = m.suavizar(m.oclusao(v, p.n, m.arvore(v, f), 32, .16), m.vizinhos(len(v), f), 2)
    mapa, cheio = m.rasterizar(p, res, ao=ao)
    p.imagem = m.sangrar(np.clip(pintar(c, mapa), 0, 1), cheio)
    return marcar(p, marca)


def calca(c, cintura, barra, perna, folga=.014, marca=BAIXO, pintar=None, res=384, **k):
    pintar = pintar or (lambda c, mp, ci, ba: tecido(mp, .12))
    return marcar(ro.calca(c, cintura, barra, perna, folga, pintar=pintar, res=res, **k), marca)


def tecido(mapa, trama=.05, base="#ececef", semente=1, vinco=1.0):
    """Pano claro que o jogo tinge: vinco macio, trama fina e sombra, sem mancha que pareça sujeira."""
    p = mapa["p"]
    torto = p + .03 * (ruido(p, 7, semente + 5) - .5)[..., None]
    desce = ruido(torto * [1, .30, 1], 22, semente) * .65 + ruido(torto * [1, .4, 1], 47, semente + 1) * .35
    luz = 1 + vinco * .16 * (rampa(desce, .30, .70) - .55)
    luz = luz * (1 - trama + 2 * trama * ruido(p, 420, 9)) * (.62 + .38 * rampa(mapa["ao"], .25, .95))
    return np.ones(p.shape) * cor(base) * luz[..., None]


def calcados(c, corpo, claro="#efede6", faixa=None, cano=.098, bota=False, liso=False):
    cores = (cor(corpo), cor(claro), cor(faixa or claro))

    def social(mapa, sola, cano_, _):
        y = mapa["l"][..., 1]
        img = np.ones(mapa["p"].shape) * cores[0]
        img = misturar(img, cores[0] * .45, y < sola)
        img = misturar(img, np.minimum(cores[0] * 2.2 + .06, 1), rampa(mapa["l"][..., 2], .12, .17) * (y > sola + .01) * .45)
        return misturar(img, cores[0] * .3, (y > cano_ - .019) * (mapa["n"][..., 1] < -.2))
    p = ro.calcados(c, .22 if bota else cano, cores, social if liso else ro.pintar_bota if bota else ro.pintar_tenis, res=(256, 128))
    p.aspereza = .35 if liso or bota else .6
    return marcar(p, FIXO)


# ---------------------------------------------------------------- cabeça

def rosto(tom, sobrancelha="#2a1c14", barba=0, raspado=.0, cabelo="#2a1c14", boca=None, sombra=None, extras=()):
    pintar = el.pintor_pele(cor(tom), cor(cabelo), cor(sobrancelha), barba, raspado, [])

    def fazer(c, mapa):
        img = pintar(c, mapa)
        p = mapa["p"]
        x, y, z = np.abs(p[..., 0]), p[..., 1] - c.olho[1], p[..., 2]
        frente = (z > c.olho[2] - .045) & (y > -.14) & (x < .09)
        if boca:
            lx = np.clip(x / .0245, 0, 1)
            lab = np.abs(y + .0702) / (.0098 * np.sqrt(np.maximum(1 - lx ** 2.2, 1e-4)) + 1e-4)
            img = misturar(img, cor(boca), rampa(lab, 1.1, .85) * (x < .0245) * frente * .85)
            img = misturar(img, cor(boca) * .35, rampa(np.abs(y + .071), .0016, .0006) * (x < .022) * frente)
        if sombra:
            olho = ((x - c.olho[0]) / .020) ** 2 + ((y - .006) / .012) ** 2
            img = misturar(img, cor(sombra), rampa(olho, 1.5, .6) * frente * .6)
            img = misturar(img, cor("#120c0e"), rampa(np.abs(np.sqrt(((x - c.olho[0]) / .0165) ** 2 + ((y - .001) / .0085) ** 2) - 1), .22, .08) * frente * (y > -.001) * .9)
        for d in extras:
            img = d(img, c, p, frente)
        return img
    return fazer


def cabelo(c, tipo, marca=CABELO, tom="#dedee2"):
    base = cor(tom)
    claro, escuro = np.minimum(base * 1.15, 1), base * .52
    ang, alt = co.CONTORNO
    if tipo == "curto":
        ponta, vol = el._curto(.009)
        p = co.cabelo(c, 32, 7, ponta(c), vol, base, claro, escuro, mecha=.004)
    elif tipo == "raspado":
        ponta, vol = el._curto(.0065)
        p = co.cabelo(c, 28, 6, ponta(c), vol, base, claro, escuro, contraste=.5)
    elif tipo == "topete":
        ponta, _ = el._curto(.01)
        p = co.cabelo(c, 36, 8, ponta(c), lambda a, t: (.010 + .032 * rampa(a, 60, 0) * rampa(t, .95, .55) * rampa(t, .05, .4)) * (1 - rampa(t, .85, 1)) + .001,
                      base, claro, escuro, mecha=.005)
    elif tipo == "careca":  # só a coroa em volta das orelhas
        ponta, vol = el._curto(.007)
        p = co.cabelo(c, 32, 8, ponta(c), lambda a, t: .008 * rampa(t, .52, .66) * (1 - rampa(t, .9, 1)) * rampa(a, 55, 80) - .006 * (1 - rampa(t, .5, .62) * rampa(a, 55, 80)), base, claro, escuro)
    else:
        # Cabelos que caem: chanel, longo e preso.
        fim = {"chanel": -.085, "longo": -.185, "preso": -.05}[tipo]
        graus = [0, 12, 24, 38, 52, 66, 84, 110, 140, 180]
        alturas = [.070, .058, .030, -.01, fim * .6, fim * .9, fim, fim, fim, fim * 1.02]
        if tipo == "preso":
            alturas = [.078, .078, .070, .050, .030, .006, -.010, -.035, -.055, -.060]
        cheio = .010 if tipo == "preso" else .024

        def vol(a, t):
            return cheio * (.55 + .45 * np.sin(np.clip(t, 0, 1) * np.pi * .8)) * (.5 + .5 * rampa(t, 0, .2)) + .002
        p = co.cabelo(c, 40, 10, lambda a: c.olho[1] + np.interp(a, graus, alturas), vol, base, claro, escuro,
                      mecha=.004 if tipo == "preso" else .010, cair=tipo != "preso")
    p.imagem = p.imagem[::2, ::2]
    return marcar(p, marca)


# ---------------------------------------------------------------- peças soltas presas a um osso

def torno(perfil, n=16, centro=(0, 0, 0), escala=(1, 1), giro=None):
    """Sólido de revolução em Y: `perfil` é uma lista de (raio, altura), de baixo para cima."""
    ang = np.arange(n) * 2 * np.pi / n
    v = np.concatenate([np.stack([r * np.sin(ang) * escala[0], np.full(n, y), r * np.cos(ang) * escala[1]], 1) for r, y in perfil])
    f, uv = m.grade(len(perfil), n)
    if giro is not None:
        v = v @ np.asarray(giro).T
    return v + centro, f, uv


def bola(raio, centro, n=14, k=9, achatar=(1, 1, 1)):
    t = np.linspace(-np.pi / 2, np.pi / 2, k)
    v, f, uv = torno([(max(np.cos(a), .001), np.sin(a)) for a in t], n)
    return v * raio * np.asarray(achatar) + centro, f, uv


def bloco(centro, meia, giro=None, macio=.25):
    """Caixa de cantos chanfrados."""
    hx, hy, hz = meia
    b = min(meia) * macio
    v = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                v += [[sx * hx, sy * (hy - b), sz * (hz - b)], [sx * (hx - b), sy * hy, sz * (hz - b)], [sx * (hx - b), sy * (hy - b), sz * hz]]
    v = np.array(v, float)
    import bpy
    import bmesh
    bm = bmesh.new()
    for x in v:
        bm.verts.new(x)
    bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.dissolve_limit(bm, angle_limit=.01, verts=bm.verts, edges=bm.edges)
    bm.verts.index_update()
    v = np.array([x.co[:] for x in bm.verts])
    f = [[x.index for x in face.verts] for face in bm.faces]
    bm.free()
    del bpy
    uv = []
    for face in f:
        q = v[face]
        n = np.abs(np.cross(q[1] - q[0], q[2] - q[0]))
        e = [i for i in range(3) if i != int(np.argmax(n))]
        uv += [tuple(np.clip(x[e] / np.array(meia)[e] * .5 + .5, 0, 1)) for x in q]
    if giro is not None:
        v = v @ np.asarray(giro).T
    return v + centro, f, uv


def cano(pontos, raio, n=8):
    """Tubo ao longo de uma linha."""
    pontos = np.asarray(pontos, float)
    raios = np.broadcast_to(raio, len(pontos))
    v = []
    for i, p in enumerate(pontos):
        d = unit(pontos[min(i + 1, len(pontos) - 1)] - pontos[max(i - 1, 0)])
        a = unit(np.cross(d, [0, 0, 1] if abs(d[2]) < .9 else [0, 1, 0]))
        b = np.cross(d, a)
        t = np.arange(n) * 2 * np.pi / n
        v.append(p + raios[i] * (np.cos(t)[:, None] * a + np.sin(t)[:, None] * b))
    f, uv = m.grade(len(pontos), n, inverter=True)
    return np.concatenate(v), f, uv


def solta(nome, formas, osso, imagem, marca=FIXO, metal=False, aspereza=.5, duro=False):
    """Junta formas (v, f, uv) numa peça presa a um osso. `imagem`: cor hexa ou matriz."""
    vs, fs, uvs, k = [], [], [], 0
    for v, f, uv in formas:
        vs.append(np.asarray(v, float))
        fs += [[int(i) + k for i in q] for q in f]
        uvs += list(uv)
        k += len(v)
    v = np.concatenate(vs)
    if duro:  # faces planas: cada uma com os seus vértices
        v, fs = np.concatenate([v[q] for q in fs]), list(np.split(np.arange(sum(map(len, fs))), np.cumsum([len(q) for q in fs])[:-1]))
        fs = [list(map(int, q)) for q in fs]
    w = m.so(osso, len(v)) if isinstance(osso, str) else osso(v)
    p = Peca(nome, v, fs, uvs, w, aspereza=aspereza, dupla=True)
    p.n = m.normais(v, fs)
    if isinstance(imagem, str):
        g = np.linspace(.86, 1.06, 32)[:, None, None]
        imagem = np.clip(np.ones((32, 32, 3)) * cor(imagem) * g, 0, 1)
    p.imagem = imagem
    return marcar(p, marca, metal)


def no_corpo(c, x, y, frente=True, folga=.01):
    """Ponto na superfície do corpo, na frente ou nas costas."""
    s = 1 if frente else -1
    h = c.bvh.ray_cast(Vector((x, y, .5 * s)), Vector((0, 0, -s)))
    return np.array([x, y, (h[0].z if h[0] else 0) + folga * s])


def pesos_da_pele(c):
    return lambda v: m.limitar(m.transferir(v, c.bvh, c.v, c.f, c.w))


def gravata(c, tinta="#15151a", folga=.020, comprimento=.33):
    topo = c.jt["l-shoulder"][1] + .046
    v, larg = [], []
    for t in np.linspace(0, 1, 9):
        y = topo - t * comprimento
        v.append(no_corpo(c, 0, y, folga=folga + .006 + .010 * rampa(t, .30, .0)))
        larg.append(np.interp(t, [0, .08, .12, .85, 1], [.020, .024, .014, .033, .002]))
    v = np.array(v)
    pts = np.concatenate([np.stack([v[:, 0] + s * np.array(larg), v[:, 1], v[:, 2] - (.004 if s else -.004)], 1) for s in (-1, 0, 1)])
    f, uv = [], []
    for i in range(8):
        for a in (0, 9):
            f.append([a + i, a + i + 1, a + 9 + i + 1, a + 9 + i])
            uv += [(a / 18, 1 - i / 8), (a / 18, 1 - (i + 1) / 8), (a / 18 + .5, 1 - (i + 1) / 8), (a / 18 + .5, 1 - i / 8)]
    no = bloco(v[0] + [0, .004, .004], (.017, .016, .010))
    return solta("gravata", [(pts, f, uv), no], pesos_da_pele(c), tinta, aspereza=.5)


def gola(c, tinta="#f2f0ea", folga=.007, marca=FIXO):
    """Colarinho dobrado: fecha no pescoço e cai em duas pontas na frente."""
    pescoco = c.jt["neck"]
    y0 = c.jt["l-shoulder"][1] + .072
    n = 28
    ang = np.arange(n) * 2 * np.pi / n
    zc = pescoco[2] + .004
    r = np.array([ro._raio(c.bvh, (0, y0 + .045, zc), a, .16) for a in ang])
    r = np.clip(m.suavizar(r, np.array([(i, (i + s) % n) for i in range(n) for s in (1, -1)]), 3), .045, .085) + folga
    frente = rampa(np.cos(ang), .55, .97)
    fecho = rampa(np.cos(ang), .97, 1)
    v = []
    for dy, dr, cai in ((-.050, .016, 0), (.018, .001, 0), (.026, .004, 0), (.016, .012, .4), (-.022, .026, 1)):
        y = y0 + dy - .030 * rampa(np.cos(ang), .1, 1) + .012 * rampa(-np.cos(ang), 0, 1) - .036 * cai * frente * (1 - fecho)
        rr = r + dr + .012 * cai * frente
        v.append(np.stack([rr * np.sin(ang), y, rr * np.cos(ang) + zc], 1))
    f, uv = m.grade(len(v), n)
    return solta("gola", [(np.concatenate(v), f, uv)], pesos_da_pele(c), tinta, marca, aspereza=.8)


def cinto(c, y, tinta="#17120f", fivela="#c9b26a", folga=.022, alto=.020):
    n = 28
    ang = np.arange(n) * 2 * np.pi / n
    zc = c.jt["l-upper-leg"][2] + .005
    r = np.array([ro._raio(c.bvh, (0, y, zc), a) for a in ang]) + folga
    r = m.suavizar(r, np.array([(i, (i + s) % n) for i in range(n) for s in (1, -1)]), 2)
    v = np.concatenate([np.stack([(r + d) * np.sin(ang), np.full(n, y + h) - .010 * np.cos(ang), (r + d) * np.cos(ang) + zc], 1)
                        for h, d in ((-alto, -.012), (-alto, .003), (alto, .003), (alto, -.012))])
    f, uv = m.grade(4, n)
    lista = [solta("cinto", [(v, f, uv)], pesos_da_pele(c), tinta, aspereza=.4)]
    if fivela:
        lista.append(solta("fivela", [bloco((0, y - .010, r[0] + zc + .004), (.024, .017, .005))], pesos_da_pele(c), fivela, metal=True, aspereza=.25))
    return lista


def bone(c, tinta, aba=.075, marca=FIXO, emblema=None, alto=.075, copa=1.0):
    """Boné ou quepe: copa redonda, aba na frente."""
    y = c.olho[1] + .058
    q = {a: np.interp(-y, -(k := co._perfil(c, a))[:, 1], k[:, 0]) for a in (0, 90, 180, -90)}
    rx, rz = (q[90] + q[-90]) / 2 + .012, (q[0] + q[180]) / 2 + .012
    zc = c.centro[2] + (q[0] - q[180]) / 2
    perfil = [(.96, 0), (1.0, .004), (1.0 * copa, alto * .45), (.90 * copa, alto * .85), (.55 * copa, alto * 1.12), (.02, alto * 1.18)]
    v, f, uv = torno(perfil, 24, (0, y, zc), (rx, rz))
    ang = np.linspace(-1.05, 1.05, 11)
    ab = []
    for k, (d, h) in enumerate([(0, .004), (.55, -.002), (1, -.016), (1, -.020), (.55, -.007), (0, -.002)]):
        ab.append(np.stack([(rx + aba * d * np.cos(ang) ** .5 * .35) * np.sin(ang), np.full(11, y + h), (rz + aba * d * np.cos(ang * .9)) * np.cos(ang) + zc], 1))
    fa, ua = m.grade(6, 11, fechada=False, inverter=True)
    lista = [solta("copa", [(v, f, uv)], "cabeca", tinta, marca, aspereza=.7),
             solta("aba", [(np.concatenate(ab), fa, ua)], "cabeca", "#101014" if emblema else tinta, FIXO if emblema else marca, aspereza=.35)]
    if emblema:
        lista.append(solta("emblema", [bola(.020, (0, y + alto * .5, zc + rz * copa + .003), 8, 5, (1, 1.2, .35))], "cabeca", emblema, metal=True, aspereza=.2))
    return lista


def oculos(c, tinta="#0c0c10", metal=True):
    x, y, z = c.olho
    formas = [bola(.024, (s * (x + .002), y - .001, z + .013), 12, 7, (1, .78, .22)) for s in (1, -1)]
    formas.append(bloco((0, y + .004, z + .018), (.010, .003, .003)))
    formas += [cano([(s * (x + .020), y + .005, z + .010), (s * .076, y + .006, z - .015), (s * .079, y + .004, z - .085)], .0026, 5) for s in (1, -1)]
    return solta("oculos", formas, "cabeca", tinta, metal=metal, aspereza=.12)
