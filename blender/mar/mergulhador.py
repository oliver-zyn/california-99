"""Mergulhador de escafandro: capacete de cobre com janelas, peitoral, roupa de lona e botas de chumbo."""
import numpy as np

import comum
import corpo as co
import malha as m
import roupa as ro
from esqueleto import OSSOS
from malha import Peca, cor, grade, misturar, rampa, ruido

NOMES = [n for n, _ in OSSOS]
COBRE, LATAO, ESCURO = cor("#b8693a"), cor("#e0b35a"), cor("#3a1d14")


def roupa(c):
    viz = m.vizinhos(len(c.v), c.f)
    v = m.suavizar(c.v, viz, 14)
    n = m.normais(v, c.f)
    mao = c._soma("mao")
    gordo = .034 * (1 - mao) + .010 * mao
    # Pregas fundas nas juntas, onde a lona sobra.
    p = v + n * gordo[:, None]
    p += n * ((ruido(v * [1, 2.6, 1], 16, 2) - .5) * .034 * (1 - mao))[:, None]
    fica = (c.osso("cabeca") < .5) & (c._soma("pe_", "dedos") < .6)
    ok = fica[c.f].all(1)
    v2, f, uv, w = co._reduzir(p, c.f[ok], c.uv[np.repeat(ok, 4)], c.w, [(mao > .5, .22), (mao <= .5, .55)])
    peca = Peca("roupa", v2, f, uv, m.limitar(w), aspereza=.85)
    peca.n = m.normais(v2, f)
    ao = m.oclusao(v2, peca.n, m.arvore(v2, f), 32, .16)
    luva = m.transferir(v2, m.arvore(p, c.f), p, c.f, mao)
    co.empacotar(peca)
    mapa, cheio = m.rasterizar(peca, (512, 512), ao=ao, luva=luva)
    img = ro.pano(mapa, cor("#a98f5e"), cor("#dcc793"), .10, 3)
    q = mapa["p"]
    img = misturar(img, cor("#5a5a3a"), rampa(ruido(q, 7, 5), .55, .85) * .5)
    img = misturar(img, cor("#33261e") * (.6 + .8 * ruido(q, 30, 6))[..., None], rampa(mapa["luva"], .3, .5))
    for y in (.52, .95):
        img = misturar(img, cor("#4d4027"), rampa(np.abs(q[..., 1] - y), .008, .005) * .8)
    peca.imagem = m.sangrar(np.clip(img, 0, 1), cheio)
    return peca


def metal(nome, v, faces, uv, osso):
    p = Peca(nome, v, faces, uv, m.so(osso, len(v)))
    n = m.normais(v, faces)
    if ((v - v.mean(0)) * n).sum() < 0:
        p.faces = [f[::-1] for f in faces]
        p.uv = [x for k in range(0, len(uv), 4) for x in uv[k:k + 4][::-1]]
    return p


def giro(perfil, voltas, centro, eixos=None, faixa=(0, 1)):
    """Peça torneada: `perfil` é uma lista de (raio, altura) ao longo do eixo local Y."""
    a = np.arange(voltas) / voltas * 2 * np.pi
    v = np.concatenate([np.stack([r * np.sin(a), np.full(voltas, h), r * np.cos(a)], 1) for r, h in perfil])
    if eixos is not None:
        v = v @ np.asarray(eixos).T
    f, uv = grade(len(perfil), voltas)
    return v + centro, f, [(faixa[0] + (faixa[1] - faixa[0]) * (.03 + .94 * (1 - y)), x) for x, y in uv]


def capacete(c):
    """Tudo na mesma imagem: U de 0 a 0,5 é cobre, 0,5 a 0,8 latão, 0,8 a 1 vidro."""
    o = np.array([0, c.olho[1] - .005, c.jt["head"][2] + .012])
    pecas = []
    e = np.linspace(-62, 90, 15)
    pecas.append(metal("bola", *giro([(.176 * np.cos(np.radians(x)) + .0005, .182 * np.sin(np.radians(x))) for x in e], 28, o, None, (0, .5)), "cabeca"))
    # Janelas: aro de latão, vidro recuado e grade.
    for az, el, r in ((0, -2, .074), (78, 0, .050), (-78, 0, .050), (0, 52, .044)):
        a, b = np.radians(az), np.radians(el)
        y = np.array([np.sin(a) * np.cos(b), np.sin(b), np.cos(a) * np.cos(b)])
        x = np.cross([0, 1, 0], y)
        x = x / np.linalg.norm(x) if np.linalg.norm(x) > .1 else np.array([1.0, 0, 0])
        eixos = np.stack([x, y, np.cross(x, y)], 1)
        base = o + y * .150
        pecas.append(metal("aro", *giro([(r * 1.18, 0), (r * 1.20, .034), (r * 1.10, .044), (r * .92, .044), (r * .88, .030)], 20, base, eixos, (.5, .8)), "cabeca"))
        vidro = giro([(r * .90, .030), (r * .55, .038), (.0004, .041)], 20, base, eixos, (.8, 1))
        pecas.append(Peca("vidro", vidro[0], vidro[1], vidro[2], m.so("cabeca", len(vidro[0]))))
        if m.normais(vidro[0], vidro[1])[:20].mean(0) @ y < 0:
            pecas[-1].faces = [f[::-1] for f in vidro[1]]
            pecas[-1].uv = [q for k in range(0, len(vidro[2]), 4) for q in vidro[2][k:k + 4][::-1]]
        for k in (-1, 0, 1):
            if r < .06 and k:
                continue
            for d in (0, 1):
                eixo = eixos[:, 0] if d else eixos[:, 2]
                lado = eixos[:, 2] if d else eixos[:, 0]
                meia = np.sqrt(max((r * 1.02) ** 2 - (k * r * .48) ** 2, 0))
                barra = np.stack([lado, eixo, y], 1)
                pecas.append(metal("grade", *giro([(.0045, -meia), (.0045, meia)], 5, base + y * .050 + lado * k * r * .48, barra, (.5, .8)), "cabeca"))
    # Gola parafusada e peitoral.
    og = np.array([0, c.jt["neck"][1] + .012, c.jt["neck"][2] + .016])
    pecas.append(metal("gola", *giro([(.150, -.02), (.172, -.015), (.178, .010), (.172, .034), (.150, .040)], 28, og, None, (.5, .8)), "peito"))
    v, f, uv = giro([(.150, .0), (.190, -.022), (.235, -.060), (.262, -.105), (.268, -.135), (.250, -.140)], 28, og, None, (0, .5))
    v = (v - og) * [1.02, 1, .74] + og + [0, 0, .004]
    ombro = np.abs(v[:, 0]) / .27
    v[:, 1] += .030 * ombro ** 2 - .050 * (1 - ombro ** 2) * (v[:, 1] < og[1] - .05)
    pecas.append(metal("peitoral", v, f, uv, "peito"))
    for k in range(12):
        a = (k + .5) / 12 * 2 * np.pi
        i = np.argmin(np.hypot(v[56:84, 0] - og[0] - np.sin(a) * .235, v[56:84, 2] - og[2] - np.cos(a) * .17))
        pecas.append(metal("porca", *giro([(.014, 0), (.014, .018), (.006, .024), (.0004, .024)], 6, v[56 + i] - [0, .006, 0], None, (.5, .8)), "peito"))
    # Entrada de ar atrás, com um pedaço de mangueira, e os pesos no peito.
    pecas.append(metal("bico", *giro([(.030, 0), (.030, .05), (.022, .055), (.022, .09)], 10, o + [0, .055, -.150], np.stack([[1, 0, 0], [0, .35, -.94], [0, .94, .35]], 1), (.5, .8)), "cabeca"))
    for z, s in ((.135, 1), (-.150, -1)):
        cx = np.array([0, c.jt["spine-2"][1] + .075, z + og[2]])
        pecas.append(metal("peso", *giro([(.0005, -.075), (.085, -.075), (.092, -.05), (.092, .05), (.080, .070), (.0005, .070)], 14, cx, np.diag([1.0, 1, .34]), (0, .5)), "peito"))
    u, t = comum.coordenadas(256, 256)
    q = np.stack([u * 5, t * 5, u * 0], -1)
    n1 = .6 * ruido(q, 2.3, 1) + .4 * ruido(q, 5.1, 7)
    n2 = .4 * ruido(q, 9, 2) + .35 * ruido(q + n1[..., None] * .3, 17, 3) + .25 * ruido(q, 37, 4)
    cobre = misturar(np.ones((256, 256, 3)) * COBRE, cor("#e79a5c"), rampa(n1, .45, .85) * .7)
    cobre = misturar(cobre, cor("#3f8f7e"), rampa(n1 * .6 + n2 * .4, .56, .74) * .55)
    cobre = misturar(cobre, ESCURO, rampa(n2, .35, .1) * .45)
    lat = misturar(np.ones((256, 256, 3)) * LATAO, cor("#7a4d20"), rampa(n2, .45, .15) * .7)
    lat = misturar(lat, cor("#fff0b8"), rampa(n1, .6, .9) * .5)
    vid = misturar(np.ones((256, 256, 3)) * cor("#0c1c2a"), cor("#6fb2c8"), rampa(t * .6 + (u - .8) * 2, .75, .95) * .7)
    img = np.where((u < .5)[..., None], cobre, np.where((u < .8)[..., None], lat, vid))
    return comum.juntar("capacete", pecas, img, aspereza=.32, metal=0.0)


def fazer():
    comum.limpar()
    c = co.Corpo({"universal-male-young-maxmuscle-minweight": .4, "universal-male-young-averagemuscle-averageweight": .6,
                  "universal-male-young-averagemuscle-minweight": 0})
    botas = ro.calcados(c, .115, (cor("#3a3230"), cor("#8d8f93"), cor("#a77f3c")), ro.pintar_bota)
    for l, s in (("l", 1), ("r", -1)):
        meu = botas.v[:, 0] * s > 0
        eixo = c.jt[f"{l}-ankle"] * [1, 0, 1]
        botas.v[meu] = (botas.v[meu] - eixo) * [1.36, 1.06, 1.20] + eixo
    pos = co.esqueleto()
    comum.gravar("mergulhador", [(n, p, pos[n]) for n, p in OSSOS], [roupa(c), capacete(c), botas])
