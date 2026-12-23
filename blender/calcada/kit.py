"""Kit da rua: lojas, prédios, chão, mobiliário, carros e palmeiras, em public/modelos/calcada/kit.glb.

    blender --background --factory-startup --python blender/calcada/kit.py

A fachada das lojas fica em x = 0, virada para +X, com 8 m em Z. O que está solto na calçada tem a origem no chão e a
frente para -Z, de onde o jogador vem. `pintura` é a parte que o jogo tinge.
"""
import sys
from pathlib import Path

import bpy
import numpy as np

AQUI = Path(__file__).parent
sys.path[:0] = [str(AQUI), str(AQUI.parent / "personagens")]
import cartazes  # noqa: E402
import vitrines  # noqa: E402
from obra import CARTAZES, Obra, cor, exportar, giro, malha_uv, material, misturar, rampa, ruido, ruido2  # noqa: E402

SAIDA = AQUI.parents[1] / "public" / "modelos" / "calcada" / "kit.glb"
OBRAS = []
sorte = np.random.default_rng(7)


def obra(nome, chao=True):
    o = Obra(nome, chao)
    OBRAS.append(o)
    return o


# ---------------------------------------------------------------- texturas

def tex_liso():
    u, v = malha_uv(256, 256)
    g = .90 + .10 * ruido2(u, v, 9, 1) + .06 * (ruido2(u, v, 70, 2) - .5)
    return np.stack([g] * 3, -1)


def tex_tijolo():
    u, v = malha_uv(512, 512)
    fiada = np.floor(v * 16)
    x = u * 8 + (fiada % 2) * .5
    a, b = x % 1, v * 16 % 1
    h = np.sin(np.floor(x) % 8 * 91.7 + fiada * 47.3) * 43758.5
    h = h - np.floor(h)
    img = np.ones((512, 512, 3)) * .80 * (.70 + .42 * h)[..., None]
    img *= (.85 + .3 * ruido2(u, v, 60, 3))[..., None]
    junta = np.minimum(np.minimum(a, 1 - a) * 2, np.minimum(b, 1 - b)) < .07
    return misturar(img, [.62, .60, .60], junta * .9)


def tex_reboco():
    u, v = malha_uv(256, 256)
    g = .84 + .14 * ruido2(u, v, 7, 4) + .10 * (ruido2(u, v, 90, 5) - .5)
    g -= .10 * rampa(ruido2(u, v * .3, 26, 6), .62, .85)
    return np.stack([g, g * .995, g * .985], -1)


def tex_predio():
    """Um vão de janela por repetição: parede clara, janela escura com reflexo."""
    u, v = malha_uv(256, 256)
    img = np.ones((256, 256, 3)) * (.80 + .10 * ruido2(u, v, 20, 8))[..., None]
    dentro = (np.abs(u - .5) < .29) & (np.abs(v - .5) < .33)
    vidro = np.stack([.16 + .20 * v, .19 + .24 * v, .30 + .34 * v], -1) * (.8 + .5 * (np.sin((u + v) * 14) > .55))[..., None]
    img = np.where(dentro[..., None], vidro, img)
    caixilho = dentro & ((np.abs(np.abs(u - .5) - .28) < .012) | (np.abs(u - .5) < .010) | (np.abs(v - .55) < .012) | (np.abs(np.abs(v - .5) - .32) < .012))
    img = misturar(img, [.62, .62, .64], caixilho)
    img = misturar(img, [.95, .95, .95], (np.abs(u - .5) < .34) & (v > .125) & (v < .165))
    img = misturar(img, [.42, .42, .46], ((np.abs(u - .5) < .34) & (v > .10) & (v < .125)) * .8)
    return misturar(img, [.60, .60, .62], (v > .985) * 1.0)


def tex_calcada():
    """Granilite preto polido, 3,8 m por 3,8 m, em quatro placas de tons diferentes com juntas finas."""
    n = 1024
    u, v = malha_uv(n, n)
    M = 3.8
    fino, grosso = ruido2(u, v, 420, 1), ruido2(u, v, 210, 2)
    placa = np.floor(u * 2) + 2 * np.floor(v * 2)
    img = np.ones((n, n, 3)) * cor("#2a2324") * (.70 + .34 * ruido2(u, v, 7, 9))[..., None] * np.choose(placa.astype(int), [1.0, .84, .90, 1.08])[..., None]
    img = misturar(img, cor("#8c7c7c"), rampa(fino, .77, .88) * .7)
    img = misturar(img, cor("#0c0a0c"), rampa(grosso, .72, .82) * .8)
    img = misturar(img, cor("#9a5a4c"), rampa(ruido2(u, v, 300, 7), .80, .88) * .55)
    # Manchas de uso e chiclete pisado.
    img *= (1 - .32 * rampa(ruido2(u, v, 11, 21), .60, .80))[..., None]
    rnd = np.random.default_rng(3)
    for _ in range(26):
        x, y, r = rnd.random(), rnd.random(), rnd.uniform(.003, .007)
        d = np.hypot((u - x + .5) % 1 - .5, (v - y + .5) % 1 - .5)
        img = misturar(img, cor("#0e0c0f"), rampa(d, r, r * .6) * .7)
    junta = np.minimum.reduce([np.abs(u * M - k * M / 2) for k in (0, 1, 2)] + [np.abs(v * M - k * M / 2) for k in (0, 1, 2)])
    img = misturar(img, cor("#0a080a"), rampa(junta, .030, .012) * .7)
    return misturar(img, cor("#877c7c"), rampa(junta, .011, .006) * (.45 + .5 * ruido2(u, v, 30, 11)))


def tex_estrela():
    """Pedra vermelha das estrelas: granilite gasto, com o meio mais pisado."""
    u, v = malha_uv(512, 512)
    fino = ruido2(u, v, 210, 4)
    img = np.ones((512, 512, 3)) * (.80 + .22 * ruido2(u, v, 9, 6) + .20 * (fino - .5))[..., None]
    img = misturar(img, [.42, .36, .36], rampa(ruido2(u, v, 14, 8), .56, .78) * .75)
    img = misturar(img, [1.0, .95, .9], rampa(fino, .80, .90) * .5)
    risco = rampa(np.abs(ruido2(u, v, 8, 12) - .5), .008, .002)
    return misturar(img, [.25, .2, .2], risco * .5)


def tex_asfalto():
    u, v = malha_uv(512, 512)
    g = .235 + .06 * ruido2(u, v, 5, 1) + .10 * (ruido2(u, v, 200, 2) - .5)
    remendo = rampa(ruido2(u, v, 9, 6), .66, .70) * .05
    trinca = rampa(np.abs(ruido2(u, v, 13, 8) - .5), .008, .002) * .5
    g = (g - remendo) * (1 - trinca)
    return np.stack([g, g * .985, g * 1.03], -1)


def tex_folha():
    """Folha de palmeira: nervura no meio e folíolos inclinados, com recorte."""
    larg, alt = 512, 128
    u, v = malha_uv(larg, alt)
    y = (v - .5) * 2
    abre = np.minimum(rampa(u, .0, .16), 1) * (1 - .75 * rampa(u, .55, 1.0)) * .97
    # Folíolos: a base sai da nervura e a ponta cai para a frente.
    fase = (u - np.abs(y) * .10) * 34
    f = np.abs(fase % 1 - .5) * 2
    cheio = 1 - np.abs(y) / np.maximum(abre, 1e-3)
    ok = ((f < .20 + .62 * np.clip(cheio, 0, 1) ** .6) & (cheio > 0)) | ((np.abs(y) < .045) & (u < .97))
    c = np.ones((alt, larg, 3)) * cor("#6f8f3c") * (.55 + .45 * (1 - f) + .18 * u)[..., None]
    c = misturar(c, cor("#c0b45c"), rampa(np.abs(y), .06, .02) * .8)
    c = misturar(c, cor("#b89a50"), rampa(u, .75, 1) * .4)
    return np.concatenate([c, ok[..., None] * 1.0], -1)


def tex_tronco():
    u, v = malha_uv(128, 256)
    anel = v * 14 + .22 * np.sin(u * 2 * np.pi * 2) + .5 * (ruido2(u, v, 5, 3) - .5)
    b = anel % 1
    g = .62 + .38 * b - .45 * rampa(b, .16, .0) + .24 * (ruido2(u, v, 40, 2) - .5)
    return np.clip(np.ones((256, 128, 3)) * cor("#a5896a") * g[..., None], 0, 1)


MORRO = (840, 330)  # largura e fundo da encosta, em metros


def altura_do_morro(gx, gz):
    """Altura da encosta e o quanto cada ponto está numa crista (1) ou no fundo de uma grota (0)."""
    zero = np.zeros_like(gx)
    s = gz / MORRO[1]
    grande = ruido(np.stack([gx / 130, gz / 200, zero], -1), 1, 4)
    # Grotas que descem a encosta: o vinco é o módulo do ruído, esticado para baixo.
    vinco = np.abs(ruido(np.stack([gx / 46 + gz / 160, gz / 210, zero], -1), 1, 9) - .5) * 2
    miudo = ruido(np.stack([gx / 17, gz / 17, zero], -1), 2, 5)
    h = np.sin(np.clip(s * 1.15, 0, 1) * np.pi * .60) * (58 + 74 * grande) + (30 * np.sqrt(vinco) - 14 + 9 * miudo) * np.sin(np.clip(s * 1.3, 0, 1) * np.pi) - 3
    return h, np.clip(vinco * 1.5, 0, 1)


def tex_mato():
    """A encosta inteira vista de longe, sem repetir: matas fechadas em manchas grandes, capim claro e terra. A última faixa é só copa."""
    larg, alt = 2048, 1024
    u, v = np.meshgrid((np.arange(larg) + .5) / larg, (np.arange(alt) + .5) / alt)
    gx, gz = (.5 - u) * MORRO[0], v * MORRO[1]
    zero = np.zeros_like(gx)

    def r(metros, oitavas, semente, estica=1.0):
        return ruido(np.stack([gx / metros, gz / (metros * estica), zero], -1), oitavas, semente)
    _, crista = altura_do_morro(gx, gz)
    # A mata toma as grotas; o capim, as costas dos morros.
    mata = rampa(.62 * r(52, 3, 41, 1.5) + .38 * r(15, 2, 42) + .30 * (.45 - crista), .43, .53)
    mata = np.where(v > .965, 1, mata)
    copa = r(5.5, 2, 43)
    funda = rampa(r(8.5, 1, 44), .32, .5)
    verde = misturar(np.ones((alt, larg, 3)) * cor("#23401e"), cor("#4d6e2b"), rampa(copa, .34, .68))
    verde = misturar(verde, cor("#6c8434"), rampa(r(34, 2, 45), .5, .72) * rampa(copa, .45, .7) * .8) * (.62 + .38 * funda)[..., None]
    capim = misturar(np.ones((alt, larg, 3)) * cor("#7f8f42"), cor("#a8a050"), rampa(r(40, 2, 46), .38, .66))
    capim = misturar(capim, cor("#8d6f48"), rampa(r(21, 3, 47), .6, .74) * .75)
    # Moitas soltas no capim, cada vez mais juntas perto da mata.
    moitas = rampa(r(6.5, 2, 48) + .22 * mata, .58, .66)
    capim = misturar(capim, cor("#3f5c27"), moitas * .85) * (.86 + .28 * r(3.2, 1, 49))[..., None]
    img = misturar(capim, verde, mata)
    # Luz de um lado das grotas.
    d = altura_do_morro(gx - 3, gz)[0] - altura_do_morro(gx + 3, gz)[0]
    return np.clip(img * (.92 + .30 * np.clip(d / 7, -1, 1))[..., None], 0, 1)


# ---------------------------------------------------------------- lojas

BRANCO, PRATA, PRETO, AMARELO = "#e9e8ea", "#b9bcc6", "#1c1b20", "#e8c21c"
ROUPAS = ["#e0202c", "#101014", "#1f58d8", "#e9e7e2", "#12a08a", "#f0308a", "#101014", "#c8f02a", "#e9e7e2", "#7a2fc0"]


def toldo(o, tipo, z0, z1, a, b, y=3.05, sai=1.25):
    """Toldo de lona listrada: reto ou em gomos."""
    n = max(4, int((z1 - z0) / .42))
    zs = np.linspace(z0, z1, n + 1)
    if tipo == "reto":
        for i in range(n):
            c = a if i % 2 else b
            z0_, z1_ = zs[i], zs[i + 1]
            o.face([(.05, y + .75, z0_), (.05, y + .75, z1_), (sai, y, z1_), (sai, y, z0_)], c)
            o.face([(sai, y, z0_), (sai, y, z1_), (sai, y - .20, z1_), (sai, y - .20, z0_)], c)
            o.face([(.05, y + .73, z1_), (.05, y + .73, z0_), (sai, y - .02, z0_), (sai, y - .02, z1_)], cor(c) * .55)
            o.face([(sai - .005, y, z1_), (sai - .005, y, z0_), (sai - .005, y - .2, z0_), (sai - .005, y - .2, z1_)], cor(c) * .6)
        for z, s in ((z0, -1), (z1, 1)):
            p = [(.05, y + .75, z), (sai, y, z), (sai, y - .2, z), (.05, y - .2, z)]
            o.face(p if s < 0 else p[::-1], a)
            o.face(p[::-1] if s < 0 else p, cor(a) * .6)
        return
    ang = np.linspace(0, np.pi / 2, 6)
    for i in range(n):
        c = a if i % 2 else b
        m = [zs[i], (zs[i] * 3 + zs[i + 1]) / 4, (zs[i] + zs[i + 1]) / 2, (zs[i] + zs[i + 1] * 3) / 4, zs[i + 1]]
        linhas = []
        for t in ang:
            linhas.append([(.05 + (sai + g) * np.sin(t) ** .8, y + (.85 + g) * np.cos(t), z) for z, g in zip(m, (0, .055, .075, .055, 0))])
        o.grade(linhas, c, fechada=False, avesso=False)
        o.grade(np.array(linhas) - [.012, .012, 0], cor(c) * .55, fechada=False, avesso=True)
        o.face([(.05 + sai, y, zs[i]), (.05 + sai, y, zs[i + 1]), (.05 + sai, y - .18, zs[i + 1]), (.05 + sai, y - .18, zs[i])], c)


def loja(nome, letreiro, tema, moldura_, recheios, porta=0, toldo_=None, rodape="#5a5a62", alto=4.4, vao=2.95):
    """Térreo de 8 m: pilares, vitrines com fundo de verdade, porta recuada e faixa do letreiro. `porta`: -1, 0 ou 1."""
    o = obra(nome)
    pilar, parede = tema
    mat = "tijolo" if parede.startswith("t") else "reboco"
    parede = parede[1:] if mat == "tijolo" else parede
    e = 1 / 2.0 if mat == "tijolo" else 1 / 3
    for z in (-4, 4):
        s = -1 if z > 0 else 1
        o.caixa((-.10, alto / 2, z + s * .22), (.22, alto / 2, .22), pilar, mat, escala=e, sem="xy")
    o.caixa((-.22, (alto + vao + .1) / 2, 0), (.22, (alto - vao - .1) / 2, 3.56), parede, mat, escala=e, sem="xzZ")
    # Duas faces no mesmo plano piscam em listras: moldura, rodapé e forro da vitrine passam um centímetro da parede.
    passa = .01
    o.caixa((.0, vao + .055, 0), (.12, .065, 3.56), moldura_, "metal", sem="x")
    o.caixa((.05, alto + .06, 0), (.25, .08, 4), pilar, sem="xy")
    o.placa((.075, (alto + vao + .1) / 2 + .02, 0), 6.6, .93, letreiro, mat="cartaz")
    o.caixa((.03, (alto + vao + .1) / 2 + .02, 0), (.04, .5, 3.36), moldura_, sem="x")
    # Vitrine: a foto fica um palmo atrás do vidro, entre paredes de verdade.
    fundo, zp = -.42, porta * 2.6
    larg_porta = .62
    vaos = [(-3.56, zp - larg_porta), (zp + larg_porta, 3.56)]
    for (z0, z1), r in zip(vaos, recheios):
        if z1 - z0 < .7:
            continue
        c, m = (z0 + z1) / 2, (z1 - z0) / 2
        # O vão largo mostra as duas fotos, para nada esticar.
        fotos = [(z1, z1 - 3.1, recheios[0]), (z1 - 3.1, z0, recheios[1])] if z1 - z0 > 3.2 else [(z1, z0, r)]
        for a, b, foto in fotos:
            u0, v0, u1, v1 = vitrines.lugar(foto)
            ua, ub = u0, u0 + (u1 - u0) * (a - b) / 3.1
            o.face([(fundo, .5, a), (fundo, .5, b), (fundo, vao, b), (fundo, vao, a)], "#ffffff", "vitrine", [(ua, v0), (ub, v0), (ub, v1), (ua, v1)])
        e0, e1 = z0 + passa, z1 - passa
        for q in ([(fundo, .5, z0), (fundo, .5, z1), (0, .5, z1), (0, .5, z0)], [(0, vao, z0), (0, vao, z1), (fundo, vao, z1), (fundo, vao, z0)],
                  [(fundo, .5, e0), (0, .5, e0), (0, vao, e0), (fundo, vao, e0)], [(0, .5, e1), (fundo, .5, e1), (fundo, vao, e1), (0, vao, e1)]):
            o.face(q, "#2c2630")
        o.caixa((-.06, .245, c), (.14, .245, m + passa), rodape, "liso", sem="xy")
        o.caixa((.02, .52, c), (.10, .03, m + 2 * passa), moldura_, "metal", sem="x")
        for z in (z0 + .03, z1 - .03):
            o.caixa((0, (vao + .5) / 2, z), (.05, (vao - .5) / 2, .045), moldura_, "metal", sem="yY")
        if m > 1.3:
            o.caixa((0, (vao + .5) / 2, c), (.035, (vao - .5) / 2, .025), moldura_, "metal", sem="yY")
        o.face([(.0, .5, z1), (.0, .5, z0), (.0, vao, z0), (.0, vao, z1)], "#ffffff", "vidro", uv=[(0, 0), (1, 0), (1, 1), (0, 1)])
    # Porta recuada
    r = -.75
    for s in (1, -1):
        z = zp + s * larg_porta
        p = [(0, 0, z), (r, 0, z), (r, vao, z), (0, vao, z)]
        o.face(p if s > 0 else p[::-1], cor(parede) * .8, mat, escala=e)
    o.face([(r, vao, zp - larg_porta), (0, vao, zp - larg_porta), (0, vao, zp + larg_porta), (r, vao, zp + larg_porta)], cor(parede) * .7)
    o.face([(r, .015, zp - larg_porta), (r, .015, zp + larg_porta), (0, .015, zp + larg_porta), (0, .015, zp - larg_porta)], "#7a7680")
    o.caixa((r - .02, vao / 2, zp), (.02, vao / 2, larg_porta), "#23222a", "metal", sem="x")
    o.face([(r + .012, .32, zp + .46), (r + .012, .32, zp - .46), (r + .012, 2.1, zp - .46), (r + .012, 2.1, zp + .46)], "#ffffff", "vidro", uv=[(0, 0), (1, 0), (1, 1), (0, 1)])
    o.caixa((r + .02, 1.1, zp + .5), (.03, .5, .05), moldura_, "metal")
    o.caixa((r + .05, 1.05, zp - .40), (.03, .16, .015), PRATA, "metal")
    o.placa((r + .03, 1.75, zp), .5, .25, "aberto", mat="cartaz_luz")
    if toldo_:
        toldo(o, toldo_[0], -3.5, 3.5, toldo_[1], toldo_[2], y=vao - .30)
    return o


def lojas():
    loja("loja_roupa", "SOUVENIRS", ("#e6e6ea", "#d8d8de"), PRATA, ("roupa_0", "lembrancas_0"), 0)
    loja("loja_rosquinha", "SUNNY DONUTS", ("#f6d8a8", "#f6e6c8"), "#e8468c", ("rosquinhas_0", "rosquinhas_1"), -1, ("reto", "#f2589c", "#fdf4ec"))
    loja("loja_perucas", "STAR WIGS", ("#4a3a78", "#6a5a9a"), BRANCO, ("perucas_0", "perucas_1"), 1, ("gomos", "#6a2fa8", "#f2eef6"))
    loja("loja_discos", "VINYL PARADISE", ("#6a2a22", "t#a04a38"), "#c9a24a", ("discos_0", "discos_1"), 0)
    loja("loja_penhor", "LUCKY PAWN", ("#5a5a60", "t#8a7a68"), PRETO, ("penhor_0", "penhor_0"), -1)
    loja("loja_mapas", "STAR MAPS & TOURS", ("#2a5a9a", "#d8e0ea"), BRANCO, ("lembrancas_1", "vestidos_2"), 1, ("reto", "#1f4fb0", "#f4f4f8"))
    loja("loja_cafe", "PALM COFFEE", ("#2f4a3a", "#e4d8b8"), "#3a2a1c", ("bebidas_1", "saguao_0"), 0, ("gomos", "#1d6a3a", "#f0ead8"))
    loja("loja_jeans", "NEON JEANS", ("#2a2c48", "#3f4470"), "#7af0ff", ("jeans_0", "jeans_1"), -1)
    loja("loja_hotel", "HOTEL MIRADOR", ("#c8b48c", "#e0cfa8"), "#c9a24a", ("saguao_1", "saguao_0"), 0, ("reto", "#7a1a28", "#8a2434"))
    loja("loja_livros", "BOOKS & COMICS", ("#8a3a2a", "t#b8604a"), "#f0e6d0", ("livros_0", "livros_1"), 1, ("reto", "#e2562a", "#fff0d8"))
    loja("loja_fotos", "1 HOUR PHOTO", ("#dcdce2", "#c8ccd8"), "#1a3fae", ("fotos_0", "roupa_3"), 0)
    loja("loja_vestidos", "RODEO GOWNS", ("#1a1820", "#2a2630"), PRATA, ("vestidos_0", "vestidos_1"), 0, ("gomos", "#4a3fc0", "#f2f0fa"))
    loja("loja_moda", "MELROSE STYLE", ("#8a8a94", "t#b04a34"), PRETO, ("roupa_1", "roupa_2"), 1)
    loja("loja_bebidas", "COLD DRINKS  ICE", ("#d0dce2", "#e4ecf0"), "#c8202a", ("bebidas_0", "bebidas_1"), -1, ("reto", "#1473b8", "#f4f8fa"))


def andares():
    """Andares de cima, com 8 m de frente, a partir de y = 0. O jogo empilha sobre a loja."""
    def janela(o, z, y, l, a, tom, arco=False, prof=.22):
        o.caixa((-prof - .02, y, z), (.02, a / 2, l / 2), "#2c3550", "janela", sem="x")
        for s in (1, -1):
            o.caixa((-prof / 2 + .02, y, z + s * (l / 2 + .05)), (prof / 2 + .05, a / 2 + .08, .05), tom, sem="xy")
            o.caixa((-prof / 2 + .02, y + s * (a / 2 + .05), z), (prof / 2 + (.10 if s < 0 else .05), .05, l / 2 + .1), tom, sem="x")
        o.caixa((-prof + .02, y, z), (.02, a / 2, .025), tom, sem="xyY")
        o.caixa((-prof + .02, y + a * .06, z), (.02, .025, l / 2), tom, sem="xzZ")

    def parede(o, vaos, y0, y1, c, mat, e):
        """Parede com buracos: `vaos` são (z, y, largura, altura)."""
        zs = sorted({-4, 4, *[z + s * l / 2 for z, _, l, _ in vaos for s in (1, -1)]})
        ys = sorted({y0, y1, *[y + s * a / 2 for _, y, _, a in vaos for s in (1, -1)]})
        for a, b in zip(zs, zs[1:]):
            for d, f in zip(ys, ys[1:]):
                m = ((a + b) / 2, (d + f) / 2)
                if any(abs(m[0] - z) < l / 2 and abs(m[1] - y) < h / 2 for z, y, l, h in vaos):
                    continue
                o.face([(0, d, b), (0, d, a), (0, f, a), (0, f, b)], c, mat, escala=e)

    for nome, c, mat, e, tom, alt, larg, n, h in (("andar_tijolo", "#a8523c", "tijolo", .5, "#e2dccc", 3.6, 1.1, 4, 1.9), ("andar_claro", "#dcd2c0", "reboco", .33, "#8a8478", 3.6, 1.5, 3, 1.7),
                                                 ("andar_azul", "#7a88b8", "reboco", .33, "#e8eaf2", 3.4, 2.0, 2, 1.5), ("andar_escuro", "#4c4658", "tijolo", .5, "#8c8898", 3.6, 1.0, 5, 2.0)):
        o = obra(nome, False)
        vaos = [((i + .5) * 8 / n - 4, alt / 2 + .1, larg, h) for i in range(n)]
        parede(o, vaos, 0, alt, c, mat, e)
        for v in vaos:
            janela(o, v[0], v[1], v[2], v[3], tom)
        o.caixa((.04, .06, 0), (.10, .07, 4), tom, sem="x")
        if nome == "andar_tijolo":  # escada de incêndio
            ferro = "#1e1c22"
            o.caixa((.55, .35, 1), (.5, .02, 1.6), ferro)
            for z in np.linspace(-.55, 2.55, 9):
                o.caixa((1.03, .80, z), (.012, .45, .012), ferro, sem="yY")
            o.caixa((1.03, 1.25, 1), (.018, .018, 1.6), ferro)
            for s in (-.58, 2.58):
                o.caixa((.55, 1.25, s), (.5, .018, .018), ferro)
            for x in (.42, .82):
                o.cano([(x, .37, -.3), (x, 3.6, 2.2)], .02, ferro, n=4)
            for t in np.linspace(.06, .94, 11):
                o.caixa((.62, .37 + 3.23 * t, -.3 + 2.5 * t), (.2, .012, .05), ferro)
    o = obra("cimalha", False)
    o.caixa((.12, .20, 0), (.28, .22, 4), "#cfc6b4", sem="x")
    o.caixa((.06, .62, 0), (.16, .24, 4), "#bfb6a4", sem="xy")
    for z in np.arange(-3.75, 4, .5):
        o.caixa((.22, -.10, z), (.14, .10, .08), "#cfc6b4", sem="xY")
    o = obra("cimalha2", False)
    o.caixa((.02, .35, 0), (.12, .40, 4), "#6a6472", sem="xy")
    o.caixa((.06, .78, 0), (.20, .05, 4), "#8a8492", sem="x")


def predios():
    """Volumes de longe: o térreo não interessa, só a massa e as janelas."""
    for nome, c, lx, lz, h, passo in (("torre_a", "#b8a890", 8, 8, 34, 3.2), ("torre_b", "#8a8ea8", 9, 7, 46, 3.4), ("torre_c", "#c89078", 7, 9, 26, 3.0), ("torre_d", "#6a6480", 8, 8, 40, 3.2)):
        o = obra(nome, False)
        nx, nz, ny = round(2 * lx / passo), round(2 * lz / passo), round(h / 3.4)
        for p, n in ((((lx, lz), (lx, -lz)), nz), (((-lx, -lz), (-lx, lz)), nz), (((-lx, lz), (lx, lz)), nx), (((lx, -lz), (-lx, -lz)), nx)):
            (x0, z0), (x1, z1) = p
            o.face([(x0, 0, z0), (x1, 0, z1), (x1, h, z1), (x0, h, z0)], c, "predio", uv=[(0, 0), (n, 0), (n, ny), (0, ny)])
        o.caixa((0, h + .5, 0), (lx + .3, .5, lz + .3), cor(c) * .85, sem="y")
        o.caixa((lx * .3, h + 2.4, 0), (2, 1.6, 2.4), cor(c) * .7, sem="y")
        if nome == "torre_c":  # caixa d'água
            for x, z in ((-3, -3), (-3, -1), (-5, -3), (-5, -1)):
                o.caixa((x, h + 2, z), (.09, 1.4, .09), "#3a3030")
            o.torno([(1.5, 3.3), (1.55, 5.6), (.05, 6.9)], (-4, h, -2), "#7a5038", n=12)
    o = obra("cupula", False)  # o salão redondo de painéis claros e escuros
    a, k = 20, 9
    for i in range(k):
        for j in range(a):
            t0, t1 = [q * np.pi / 2 for q in (i / k, (i + 1) / k)]
            g0, g1 = [q * 2 * np.pi / a for q in (j, j + 1)]
            f = lambda t, g: (13 * np.cos(t) * np.sin(g), 12 + 13 * np.sin(t), 13 * np.cos(t) * np.cos(g))
            c = "#f0eef8" if (i + j) % 2 else "#7a70c0"
            q = [f(t0, g0), f(t0, g1), f(t1, g1), f(t1, g0)]
            o.face(q if i < k - 1 else q[:3], c)
    o.torno([(13, 0), (13, 12)], (0, 0, 0), "#c8c4dc", n=20)


def colinas():
    """Morros de mata fechada no fim da rua, com o letreiro pequeno e torto perto do topo."""
    o = obra("colinas", False)
    nx, nz = 110, 34
    X, Z = np.linspace(-MORRO[0] / 2, MORRO[0] / 2, nx), np.linspace(0, MORRO[1], nz)
    gx, gz = np.meshgrid(X, Z)
    h, crista = altura_do_morro(gx, gz)
    p = np.stack([gx, h, gz], -1)
    tom = np.repeat((.80 + .20 * crista)[..., None], 3, -1)
    o.grade(p[:, ::-1], tom[:, ::-1], "mato", uv=lambda i, j: (j / (nx - 1), i / (nz - 1)), fechada=False)
    # Copas soltas na linha do céu, em grupos: é o que dá o tamanho do morro.
    rnd = np.random.default_rng(8)
    for x in np.sort(np.concatenate([rnd.normal(c, 11, 4) for c in (-150, -96, -52, -8, 34, 78, 122, 168)])):
        fundo = np.linspace(60, 325, 90)
        alto = altura_do_morro(np.full(90, x), fundo)[0]
        k = int(np.argmax((alto - 4) / (fundo + 235)))
        r = rnd.uniform(3.2, 5.6)
        for dx, dy, e in ((0, .75, 1), (rnd.uniform(-.9, .9), .45, .72), (rnd.uniform(-.5, .5), 1.35, .6)):
            a = np.linspace(-np.pi / 2, np.pi / 2, 6)
            perfil = [(max(.02, r * e * np.cos(q) * rnd.uniform(.82, 1.12)), r * e * .92 * np.sin(q)) for q in a]
            canto = rnd.random()
            o.torno(perfil, (x + dx * r, alto[k] + dy * r, fundo[k]), [np.ones(3) * q for q in np.linspace(.55, 1, 6)], "mato", n=8, uv=lambda i, j, canto=canto: (canto + j * .002, .975 + i * .004))
    # Letras de madeira branca sobre a encosta, cada uma num prumo.
    rnd = np.random.default_rng(2)
    x = 128.0
    for t in "CALIFORNIA":
        cu = bpy.data.curves.new("l", "FONT")
        cu.font = cartazes.fonte()
        cu.body, cu.size, cu.extrude, cu.resolution_u, cu.offset = t, 15, .5, 2, .12
        cu.align_x = "CENTER"
        ob = bpy.data.objects.new("l", cu)
        bpy.context.scene.collection.objects.link(ob)
        me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        iz = 13
        base = np.interp(x, X, h[iz]) + 2.5 + rnd.uniform(-1.2, 1.2)
        v = np.array([q.co[:] for q in me.vertices])
        v = np.stack([-v[:, 0] + x, v[:, 1] + base, -v[:, 2] + Z[iz] - 5], 1)
        for f in me.polygons:
            o.face(v[list(f.vertices)], "#fbf6ee")
        x -= 12.6 if t not in "IL" else 9.4
        bpy.data.objects.remove(ob)


# ---------------------------------------------------------------- chão

def chao():
    o = obra("calcada", False)  # 5,7 m de largura por 7,6 m, em placas de 1,9 m
    rnd = np.random.default_rng(6)
    for i in range(3):
        for j in range(4):
            x0, z0 = -2.85 + i * 1.9, -3.8 + j * 1.9
            q = [(x0, 0, z0), (x0, 0, z0 + 1.9), (x0 + 1.9, 0, z0 + 1.9), (x0 + 1.9, 0, z0)]
            a, b = rnd.integers(2) * .5, rnd.integers(2) * .5
            o.face(q, np.ones(3) * rnd.uniform(.78, 1), "chao", uv=[(a, b), (a, b + .5), (a + .5, b + .5), (a + .5, b)])
    for k in range(4):  # estrela de pedra com borda de latão, solta: o jogo escolhe a placa
        o = obra(f"estrela_{k}", False)
        gasta = (.95, .72, .84, .60)[k]
        y = .004

        def ponta(r, e, h=y):
            return np.array([(r * (1 if q % 2 == 0 else .40) * np.sin(q * np.pi / 5), h, -r * (1 if q % 2 == 0 else .40) * np.cos(q * np.pi / 5)) for q in range(10)]) * e
        for r, e, tom, mat in ((.80, 1, cor("#8c7440") * gasta, "estrela"), (.77, 1, cor("#c8543f") * gasta, "estrela")):
            p = ponta(r, 1)
            p[:, 1] = y + (.80 - r) * .05
            for q in range(10):
                tri = [np.array([0, p[0, 1], 0]), p[(q + 1) % 10], p[q]]
                o.face(tri, tom, mat, uv=[(w[0] * .5 + .5 + k * .23, w[2] * .5 + .5 + k * .37) for w in tri])
        for r, tom in ((.125, "#8c7440"), (.108, "#5a2a22")):
            p = [np.array([r * np.sin(g), y + .006 - r * .03, r * np.cos(g)]) for g in np.arange(14) * 2 * np.pi / 14]
            o.face(p, cor(tom) * gasta, "estrela", uv=[(w[0], w[2]) for w in p])
    o = obra("meio_fio", False)
    o.caixa((0, -.07, 0), (.14, .072, 3.8), "#9a9490", "liso", sem="xyzZ")
    o.caixa((.26, -.1385, 0), (.16, .0, 3.8), "#6a666a", sem="xyzZX")
    o = obra("asfalto", False)
    o.face([(-4, 0, -4), (-4, 0, 4), (4, 0, 4), (4, 0, -4)], "#ffffff", "asfalto", uv=[(0, 0), (0, 1.5), (1.5, 1.5), (1.5, 0)])
    o = obra("faixa", False)  # faixa de pedestres: riscos ao longo de Z, cruzando em Z
    for i in range(8):
        x = -3.5 + i
        o.face([(x - .28, 0, -1), (x - .28, 0, 1), (x + .28, 0, 1), (x + .28, 0, -1)], "#d8d4cc")
    o = obra("risco", False)
    o.face([(-.07, 0, -1.5), (-.07, 0, 1.5), (.07, 0, 1.5), (.07, 0, -1.5)], "#e0c040")
    o = obra("tapete", False)
    o.face([(-1.7, .012, -5), (-1.7, .012, 5), (1.7, .012, 5), (1.7, .012, -5)], "#b01424", "liso")
    for s in (1, -1):
        o.face([(s * 1.62 - .05, .016, -5), (s * 1.62 - .05, .016, 5), (s * 1.62 + .05, .016, 5), (s * 1.62 + .05, .016, -5)], "#d8b050")


# ---------------------------------------------------------------- mobiliário

def moveis():
    o = obra("banco")  # comprido em Z, encosto para a rua (+X)
    for z in (-.75, .75):
        o.caixa((-.02, .22, z), (.26, .22, .035), "#2a2a30", sem="y")
        o.caixa((.27, .62, z), (.03, .22, .03), "#2a2a30", g=giro(z=-10))
    for i in range(4):
        o.caixa((-.24 + i * .14, .465, 0), (.058, .02, .95), "#2f55b8")
    for i in range(3):
        o.caixa((.255 + i * .025, .62 + i * .13, 0), (.018, .055, .95), "#2f55b8", g=giro(z=-10))
    o = obra("jornais")  # três caixas de jornal, frente para as lojas (-X)
    for z, c in ((-.57, "#c8202a"), (0, "#e8b81a"), (.57, "#1f5fb0")):
        o.caixa((0, .60, z), (.22, .42, .25), c)
        o.caixa((0, .09, z), (.16, .09, .18), "#2a2a30", sem="yY")
        o.caixa((.02, 1.035, z), (.20, .018, .25), cor(c) * .8)
        o.placa((-.226, .80, z), .38, .33, "jornal", (-1, 0, 0))
        o.caixa((-.235, .60, z), (.02, .02, .18), PRATA, "metal")
    o.placa((0, .80, -.826), .36, .3, "aluga", (0, 0, -1))
    o = obra("lixeira")
    o.torno([(.25, 0), (.27, .05), (.29, .80), (.30, .82), (.30, .88), (.24, .96), (.12, 1.0)], (0, 0, 0), "#3a5a4a", n=16)
    for k in range(16):
        a = k * np.pi / 8
        o.caixa((.292 * np.sin(a), .43, .292 * np.cos(a)), (.02, .36, .012), "#2c4438", g=giro(y=np.degrees(a) + 90), sem="yY")
    o.torno([(.11, 1.0), (.10, .94)], (0, 0, 0), "#0c0c10", n=12)
    o = obra("correio")  # caixa azul-petróleo de tampa redonda
    for x in (-.2, .2):
        for z in (-.18, .18):
            o.caixa((x, .11, z), (.03, .11, .03), "#134a52", sem="yY")
    o.caixa((0, .60, 0), (.27, .40, .27), "#1a7880")
    a = np.linspace(0, np.pi, 9)
    arco = [[(x, 1.0 + .27 * np.sin(t), -.27 * np.cos(t)) for t in a] for x in (.27, -.27)]
    o.grade(arco, "#1f8890", fechada=False)
    for x, s in ((-.27, -1), (.27, 1)):
        p = [(x, 1.0 + .27 * np.sin(t), -.27 * np.cos(t)) for t in a]
        o.face(p if s < 0 else p[::-1], "#1a7880")
    o.caixa((0, 1.02, -.275), (.17, .035, .012), "#0a2c30")
    o.placa((0, .70, -.272), .36, .10, "linha", (0, 0, -1))
    o = obra("hidrante")
    o.torno([(.15, 0), (.15, .04), (.105, .05), (.105, .48), (.13, .50), (.13, .55), (.10, .64), (.04, .70), (.035, .76), (.001, .77)], (0, 0, 0), "#d8b81a", n=12)
    for g in (0, 90, 270):
        o.torno([(.058, 0), (.058, .15), (.07, .15), (.07, .19), (.02, .21)], (0, .38, 0), "#c8c8d0", n=8, g=giro(y=g) @ giro(x=90))
    o = obra("floreira")
    o.caixa((0, .24, 0), (.44, .24, .44), "#a8a2a0", sem="y", afina=(1.1, 1.1))
    o.caixa((0, .50, 0), (.50, .035, .50), "#bcb6b2")
    rnd = np.random.default_rng(4)
    for k in range(34):
        a, r = rnd.uniform(0, 6.28), rnd.uniform(0, .38)
        p = np.array([r * np.cos(a), .52, r * np.sin(a)])
        t = p + [np.cos(a) * .22, rnd.uniform(.18, .42), np.sin(a) * .22]
        lado = np.array([-np.sin(a), 0, np.cos(a)]) * .055
        for s in (1, -1):
            q = [p, (p + t) / 2 + lado + [0, .05, 0], t, (p + t) / 2 - lado + [0, .05, 0]]
            o.face(q[::s], ["#3c7a34", "#5a9a3e", "#2f6a3a"][k % 3])
    for k in range(9):
        a, r = rnd.uniform(0, 6.28), rnd.uniform(.05, .4)
        o.torno([(.01, 0), (.055, .03), (.03, .07), (.002, .08)], (r * np.cos(a), .72 + rnd.uniform(0, .16), r * np.sin(a)), ["#f24a7a", "#f2b02a", "#ff7ac0"][k % 3], n=6)
    o = obra("parquimetro")
    o.cano([(0, 0, 0), (0, 1.05, 0)], .032, "#8a8c96", "metal", n=8)
    o.torno([(.05, 1.02), (.085, 1.08), (.09, 1.26), (.085, 1.34), (.05, 1.40), (.002, 1.42)], (0, 0, 0), "#9a9ca8", "metal", n=10)
    o.caixa((0, 1.28, -.082), (.05, .04, .01), "#e8e8d8")
    o.caixa((0, 1.17, -.09), (.03, .03, .01), "#c8202a")
    o = obra("placa")
    o.cano([(0, 0, 0), (0, 3.25, 0)], .034, "#7c7e88", "metal", n=6)
    for s in (1, -1):
        o.placa((0, 2.62, -s * .04), .80, 1.20, "estacionar", (0, 0, -s))
    for i, nome in enumerate(("cavalete1", "cavalete2", "cavalete3")):
        o = obra(f"cavalete_{i}")
        c = ("#f2dc1a", "#e8e2d4", "#20242c")[i]
        for s in (1, -1):
            g = giro(x=s * 13)
            o.caixa((0, .54, -s * .15), (.34, .53, .018), c, g=g)
            o.placa(np.array([0, .56, -s * .15]) + g @ [0, 0, -s * .021], .60, .84, nome, g @ [0, 0, -s], cima=g @ [0, 1, 0])
        o.caixa((0, 1.05, 0), (.34, .02, .035), cor(c) * .7)
    o = obra("postais")  # expositor quadrado de cartões
    o.caixa((0, .06, 0), (.36, .06, .30), "#3a3a42", sem="y")
    o.caixa((0, .95, 0), (.31, .82, .025), "#c89038")
    for s in (1, -1):
        o.placa((0, .98, -s * .03), .60, 1.56, "postais" if s > 0 else "revistas", (0, 0, -s))
    for s in (1, -1):
        o.placa((s * .315, .98, 0), .05, 1.5, "postais2", (s, 0, 0))
        o.caixa((s * .33, .95, 0), (.02, .84, .04), PRATA, "metal")
    o.caixa((0, 1.77, 0), (.34, .02, .05), PRATA, "metal")
    o = obra("mural")  # quadro de retratos em pé, 1,7 m em X, visto dos dois lados
    o.caixa((0, .82, 0), (.86, .66, .03), "#b8802c")
    for s in (1, -1):
        o.placa((0, .76, -s * .036), 1.60, 1.10, "mural", (0, 0, -s), "letreiro")
        o.placa((0, 1.39, -s * .036), 1.0, .17, "mural_topo", (0, 0, -s), "letreiro")
        for x in (-.80, .80):
            o.caixa((x, .80, s * .02), (.035, .80, .035), "#7a5018")
            o.caixa((x, .04, s * .16), (.03, .04, .2), "#7a5018")
    o = obra("araras")  # arara de roupas, comprida em Z
    for z in (-.72, .72):
        o.cano([(-.28, .06, z), (.28, .06, z)], .02, PRATA, "metal")
        o.cano([(0, .06, z), (0, 1.56, z)], .018, PRATA, "metal")
    o.cano([(0, 1.55, -.76), (0, 1.55, .76)], .018, PRATA, "metal")
    rnd = np.random.default_rng(12)
    for k, z in enumerate(np.linspace(-.64, .64, 15)):
        t = ROUPAS[rnd.integers(10)]
        h = rnd.uniform(.62, .84)
        o.caixa((rnd.uniform(-.02, .02), 1.49 - h / 2, z), (.23, h / 2, .022), t, g=giro(y=rnd.uniform(-9, 9)), afina=(.62, .5))
    o = obra("caixote")
    o.caixa((0, .45, 0), (.42, .44, .42), "#a87a48")
    for x, z, a, b in ((0, -.43, .45, .02), (0, .43, .45, .02), (-.43, 0, .02, .45), (.43, 0, .02, .45)):
        for y in (.08, .82):
            o.caixa((x, y, z), (a, .06, b), "#8a5e34")
    for x in (-.41, .41):
        for z in (-.41, .41):
            o.caixa((x, .45, z), (.045, .44, .045), "#8a5e34")
    for s in (1, -1):
        o.caixa((0, .45, s * .435), (.05, .46, .012), "#96683a", g=giro(z=s * 44))
        o.caixa((s * .435, .45, 0), (.012, .46, .05), "#96683a", g=giro(x=s * 44))
    o = obra("cordao")  # cordão de veludo entre postes dourados, 3,1 m em X
    for x in (-1.5, 0, 1.5):
        o.torno([(.16, 0), (.16, .02), (.03, .05), (.024, .84), (.045, .88), (.03, .93), (.002, .95)], (x, 0, 0), "#e0b84a", "metal", n=10)
    for x0 in (-1.5, 0):
        t = np.linspace(0, 1, 9)
        o.cano([(x0 + 1.5 * q, .83 - .26 * np.sin(np.pi * q), 0) for q in t], .034, "#a81428", n=7)
    o = obra("escada")
    for s in (1, -1):
        for x in (-.26, .26):
            o.cano([(x, 0, s * .50), (x * .8, 1.86, s * .04)], .024, "#e0a020")
        for k in range(1, 6):
            t = k / 6
            o.caixa((0, 1.86 * t, s * (.50 - .46 * t)), (.26 - .05 * t, .015, .04 if s < 0 else .012), "#c8c8d0")
    o.caixa((0, 1.88, 0), (.22, .02, .10), "#e0a020")
    o = obra("carrinho")
    o.caixa((0, .62, 0), (.42, .30, .72), "#d8323a")
    o.caixa((0, .95, 0), (.46, .03, .78), "#e8e8ee", "metal")
    for z in (-.5, .5):
        for x in (-.44, .44):
            o.torno([(.17, -.03), (.2, -.03), (.2, .03), (.17, .03)], (x, .2, z), "#18181c", n=12, g=giro(z=90), tampas=True)
    o = obra("andaime")
    o.cano([(0, 0, 0), (0, 6, 0)], .035, "#c89a20", "metal", n=7)
    o.torno([(.09, 0), (.09, .02)], (0, 0, 0), "#5a5a62", n=8, tampas=True)
    o = obra("andaime_topo")  # plataforma e travessas, centro no meio dos quatro postes
    for z in np.arange(-3, 3.01, .42):
        o.caixa((0, 2.62, z), (2.62, .035, .19), "#a87e4c" if int(z * 10) % 2 else "#96703f")
    for x in (-2.5, 2.5):
        for y in (2.5, 4.4, 5.9):
            o.cano([(x, y, -3), (x, y, 3)], .028, "#c89a20", "metal")
        o.cano([(x, 2.6, -3), (x, 5.9, 3)], .022, "#c89a20", "metal")
    for z in (-3, 3):
        for y in (2.5, 4.4, 5.9):
            o.cano([(-2.5, y, z), (2.5, y, z)], .028, "#c89a20", "metal")
    o.caixa((0, 3.55, -3.04), (2.45, .42, .01), "#e8761a")
    for x in (-1.6, .5):
        o.torno([(.14, 2.66), (.16, 2.95)], (x, 0, .8), "#d8d8de", n=10)


def banca():
    """Banca de revistas: 2,2 m em X por 3,4 m em Z, aberta para as lojas (-X)."""
    o = obra("banca")
    verde = "#1f6a4a"
    o.caixa((1.0, 1.15, 0), (.06, 1.15, 1.6), verde)
    for z in (-1.6, 1.6):
        o.caixa((.05, 1.15, z), (.95, 1.15, .05), verde)
    o.caixa((0, 2.42, 0), (1.12, .10, 1.72), "#17523a", topo="#2a7a58")
    o.caixa((-1.05, 2.20, 0), (.06, .16, 1.70), "#e8c21c")
    o.caixa((.1, .42, 0), (.7, .42, 1.5), "#5a3a24", sem="y")
    for k, (x, y) in enumerate(((-.35, .95), (0, 1.25), (.35, 1.55))):
        for z in (-1.0, 0, 1.0):
            g = giro(z=-28)
            o.placa((x, y, z), .98, .42, ("revistas", "postais2", "postais")[k], g @ [-1, .0, 0], cima=g @ [0, 1, 0])
    for z, s in ((-1.655, -1), (1.655, 1)):
        o.placa((-.45, 1.35, z), .82, 1.25, "cartaz1", (0, 0, s))
        o.placa((.45, 1.35, z), .82, 1.25, "cartaz2", (0, 0, s))
    for z in (-1.725, 1.725):
        o.placa((0, 2.42, z), 1.3, .17, "BOOKS & COMICS", (0, 0, np.sign(z)))


def alto():
    """O que fica no alto: poste de luz, semáforo, placa de rua, néons e a marquise do cinema."""
    o = obra("poste")
    o.torno([(.14, 0), (.14, .5), (.085, .7), (.06, 6.6)], (0, 0, 0), "#3a3d46", n=10)
    t = np.linspace(0, 1, 7)
    o.cano([(2.5 * q, 6.6 + .55 * np.sin(q * np.pi / 2), 0) for q in t], .045, "#3a3d46")
    o.caixa((2.75, 7.12, 0), (.34, .06, .13), "#5a5d66")
    o.caixa((2.78, 7.05, 0), (.26, .03, .10), "#f4f0d8")
    o = obra("semaforo")
    o.torno([(.13, 0), (.13, .4), (.075, .6), (.06, 5.4)], (0, 0, 0), "#4a4d56", n=10)
    o.cano([(0, 5.2, 0), (4.2, 5.45, 0)], [.055, .04], "#4a4d56")
    for x in (0.0, 4.0):
        y = 3.4 if x == 0 else 5.1
        o.caixa((x, y, -.16), (.15, .45, .11), "#d8a81a")
        for k, c in enumerate(("#ff2a20", "#5a4a10", "#12401e")):
            o.torno([(.095, 0), (.095, .015)], (x, y + .28 - k * .28, -.27), c, "luz" if k == 0 else "liso", n=12, g=giro(x=-90), tampas=True)
            o.caixa((x, y + .28 - k * .28 + .10, -.33), (.11, .012, .07), "#1c1b20")
    o.placa((2.2, 5.62, -.03), 1.6, .30, "rua1", (0, 0, -1))
    o.placa((2.2, 5.62, .03), 1.6, .30, "rua1", (0, 0, 1))
    o.placa((0, 2.6, -.09), .95, .32, "sentido", (0, 0, -1))
    # Néons: tubo claro com halo pintado na chapa escura
    o = obra("neon_vertical", False)
    o.caixa((.62, 0, 0), (.42, 1.9, .10), "#2a1a5a")
    o.torno([(.5, -.10), (.5, .10)], (.62, -1.75, 0), "#2a1a5a", n=20, g=giro(x=90), tampas=True)
    for s in (1, -1):
        cano = [(.62 + .36, y, s * .125) for y in (-1.6, 1.78)] + [(.62 - .36, y, s * .125) for y in (1.78, -1.6)]
        o.cano([*cano, cano[0]], .022, "#b88aff", "luz")
        o.cano([(.62 + .40 * np.cos(a), -1.75 + .40 * np.sin(a), s * .125) for a in np.linspace(0, 6.283, 17)], .020, "#ff7ae0", "luz", n=5)
        ponta = [.20 if k % 2 == 0 else .084 for k in range(11)]
        o.cano([(.62 + r * np.sin(k * np.pi / 5), -1.75 + r * np.cos(k * np.pi / 5), s * .13) for k, r in enumerate(ponta)], .016, "#fff0a0", "luz", n=4)
        letras(o, "MIRADOR", (.62, 1.45, s * .125), .40, s, "#f4e6ff", vertical=True)
    o.cano([(0, 1.2, 0), (.3, 1.2, 0)], .04, "#3a3d46"), o.cano([(0, -1.2, 0), (.3, -1.2, 0)], .04, "#3a3d46")
    o = obra("neon_palmeira", False)
    o.caixa((.62, 0, 0), (.55, .62, .06), "#0c1a14")
    for s in (1, -1):
        z = s * .08
        o.cano([(.60, -.5, z), (.66, -.2, z), (.62, .15, z)], .02, "#ffb84a", "luz", n=5)
        for a in (-.1, .7, 1.4, 2.0, 2.6, 3.3):
            o.cano([(.62, .15, z), (.62 + .24 * np.cos(a), .15 + .24 * np.sin(a) + .08, z), (.62 + .42 * np.cos(a), .15 + .30 * np.sin(a) - .05, z)], .018, "#4aff7a", "luz", n=5)
        o.cano([(.15, -.55, z), (1.09, -.55, z), (1.09, .55, z), (.15, .55, z), (.15, -.55, z)], .014, "#4aff7a", "luz", n=4)
    o = obra("neon_flamingo", False)
    o.caixa((.70, 0, 0), (.62, .85, .06), "#1c0c1c")
    for s in (1, -1):
        z = s * .08
        o.cano([(.62 + .30 * np.cos(a), -.1 + .18 * np.sin(a), z) for a in np.linspace(0, 6.283, 15)], .02, "#ff5aa8", "luz", n=5)
        o.cano([(.88, .0, z), (1.02, .18, z), (.86, .38, z), (.78, .54, z), (.90, .66, z), (1.02, .58, z), (1.05, .46, z)], .022, "#ff5aa8", "luz", n=5)
        o.cano([(.60, -.27, z), (.60, -.72, z), (.72, -.74, z)], .016, "#ffb0d8", "luz", n=4)
        o.cano([(.72, -.25, z), (.84, -.42, z), (.70, -.52, z)], .016, "#ffb0d8", "luz", n=4)
    o = obra("neon_rosquinha", False)
    o.torno([(.30, -.12), (.62, -.12), (.72, 0), (.62, .12), (.30, .12), (.24, 0)], (.85, 0, 0), [cor(x) for x in ("#f2589c", "#f2589c", "#d88a48", "#f2589c", "#f2589c", "#d88a48")], n=22, g=giro(x=90))
    rnd = np.random.default_rng(9)
    for s in (1, -1):
        o.cano([(.85 + .47 * np.cos(a), .47 * np.sin(a), s * .15) for a in np.linspace(0, 6.283, 25)], .018, "#ffe0f0", "luz", n=4)
        for _ in range(16):
            a, r = rnd.uniform(0, 6.28), rnd.uniform(.34, .60)
            g = giro(z=rnd.uniform(0, 180))
            o.caixa((.85 + r * np.cos(a), r * np.sin(a), s * .135), (.045, .013, .02), ["#ffe14a", "#5ad0ff", "#ffffff", "#8ee06a"][rnd.integers(4)], g=g)
    o.cano([(0, 0, 0), (.2, 0, 0)], .05, "#3a3d46")
    o = obra("letreiro", False)  # torre de letras acesas com uma esfera embaixo, 1,3 m para fora da fachada
    texto, passo = cartazes.VERTICAIS[0], .74
    alto_ = passo * len(texto) + .5
    o.caixa((.95, alto_ / 2, 0), (.50, alto_ / 2, .17), "#37209a", topo="#5a40d0")
    for s in (1, -1):
        o.caixa((.95, alto_ / 2, s * .175), (.46, alto_ / 2 - .05, .01), "#5a35d8", "luz")
        for k, letra in enumerate(texto):
            o.placa((.95, alto_ - .62 - k * passo, s * .19), .86, passo * .98, f"neon_{letra}", (0, 0, s), "letreiro_luz")
    o.torno([(.02, -.62), (.30, -.52), (.46, -.26), (.50, 0), (.46, .20), (.30, .34)], (.95, -.05, 0), "#141020", "brilho", n=20)
    for y in (.8, alto_ - .8):
        o.cano([(0, y, 0), (.5, y, 0)], .05, "#1c1a24", "metal")
    o = obra("bolhas", False)  # toldos de lona em bolha, um por andar, 3,4 m de frente
    for k in range(3):
        toldo(o, "gomos", -1.7, 1.7, "#4636c4", "#f0eefc", y=.2 + k * 2.3, sai=1.0 - k * .08)
    for i, nome in enumerate(("marquise1", "marquise2", "marquise3")):
        o = obra(f"marquise_{i}", False)  # sai 4,2 m da fachada e tem 5,4 m de frente; a base fica em y = 0
        L, w, h = 4.2, 5.4, 2.75
        for s in (1, -1):
            o.placa((L / 2 + .05, h / 2, s * (w / 2 + .012)), L - .14, h - .16, nome, (0, 0, s), "letreiro_luz")
            o.caixa((L / 2, h / 2, s * (w / 2 - .05)), (L / 2, h / 2, .05), "#8a8478", sem="x")
        o.placa((L + .012, h / 2, 0), w - .2, h - .16, nome, (1, 0, 0), "letreiro_luz")
        o.caixa((L / 2, h / 2, 0), (L / 2, h / 2 - .01, w / 2 - .08), "#3a0c14", sem="x")
        for y in (h + .05, -.05):
            o.caixa((L / 2, y, 0), (L / 2 + .07, .08, w / 2 + .07), "#a81c2a", sem="x")
        for x in np.arange(.3, L, .56):
            for z in np.arange(-w / 2 + .3, w / 2 - .1, .6):
                o.torno([(.05, 0), (.034, -.055), (.002, -.07)][::-1], (x, -.13, z), "#fff0b8", "luz", n=6)
        pontos = [(x, s * (w / 2 + .10)) for x in np.arange(.15, L + .1, .27) for s in (1, -1)] + [(L + .10, z) for z in np.arange(-w / 2, w / 2 + .1, .27)]
        for x, z in pontos:
            for y in (h + .05, -.05):
                o.torno([(.002, -.036), (.036, 0), (.002, .036)], (x, y, z), "#ffe49a", "luz", n=5)


def letras(o, texto, centro, alto_, s, tom, vertical=False, mat="luz", raio=.016):
    """Contorno de letras em tubo fino, uma embaixo da outra se `vertical`."""
    x0, y0, z = centro
    for i, t in enumerate(texto):
        cu = bpy.data.curves.new("n", "FONT")
        cu.font = cartazes.fonte()
        cu.body, cu.size, cu.resolution_u, cu.align_x = t, alto_ * 1.05, 3, "CENTER"
        ob = bpy.data.objects.new("n", cu)
        bpy.context.scene.collection.objects.link(ob)
        cu.fill_mode = "NONE"
        me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        v = np.array([q.co[:] for q in me.vertices])
        viz = {}
        for e in me.edges:
            a, b = e.vertices
            viz.setdefault(a, []).append(b), viz.setdefault(b, []).append(a)
        visto = set()
        for a in viz:
            if a in visto:
                continue
            laco, k = [a], a
            visto.add(a)
            while True:
                prox = [b for b in viz[k] if b not in visto]
                if not prox:
                    break
                k = prox[0]
                visto.add(k), laco.append(k)
            p = v[laco + [a]]
            y = y0 - i * alto_ * 1.12 if vertical else y0
            p = np.stack([x0 + s * p[:, 0], y + p[:, 1] - alto_ * .36, np.full(len(p), z)], 1)
            manter = [0] + [q for q in range(1, len(p)) if np.linalg.norm(p[q] - p[q - 1]) > 1e-4]
            if len(manter) > 2:
                o.cano(p[manter], raio, tom, mat, n=4)
        bpy.data.objects.remove(ob)


# ---------------------------------------------------------------- palmeira e carros

def palmeira():
    for i, (h, semente) in enumerate(((8.6, 1), (10.4, 5), (7.4, 9))):
        o = obra(f"palmeira_{i}")
        rnd = np.random.default_rng(semente)
        torto = rnd.uniform(-.35, .35, 2)
        t = np.linspace(0, 1, 9)
        eixo = np.stack([torto[0] * t ** 2, h * t, torto[1] * t ** 2], 1)
        raios = np.interp(t, [0, .06, .2, 1], [.27, .20, .165, .125])
        o.cano(eixo, raios, "#ffffff", "tronco", n=9, uv=lambda a, b, h=h: (b / 9 * 2, a / 8 * h / 1.6))
        topo = eixo[-1]
        o.torno([(.13, -.5), (.24, -.12), (.20, .22), (.05, .5)], topo, "#8a7a48", "tronco", n=8, uv=lambda a, b: (b / 8, a / 3))
        n = 20
        for k in range(n):
            a = k * 2.39996 + rnd.uniform(-.2, .2)
            alto_ = 1 - k / n
            sobe = -.9 + 2.0 * alto_ + rnd.uniform(-.15, .15)
            comp = rnd.uniform(2.1, 2.7)
            d = np.array([np.sin(a), 0, np.cos(a)])
            lado = np.array([d[2], 0, -d[0]])
            pts, p, ang = [], topo + d * .1 + [0, .1, 0], np.arctan(sobe)
            for s in range(7):
                pts.append(p)
                p = p + (d * np.cos(ang) + np.array([0, np.sin(ang), 0])) * comp / 6
                ang -= .33 + .10 * s * .4
            larg = .46
            tom = cor(["#e8f0c8", "#cfe0a0", "#f4ecb8"][k % 3]) * (.72 + .28 * alto_)
            for e in (1, -1):  # duas metades em V, para a folha ter corpo
                cai = -.16
                linhas = [[q, q + lado * e * larg + np.array([0, cai, 0])] for q in pts]
                o.grade(linhas, tom, "folha", uv=lambda i_, j_, e=e: (i_ / 6, .5 + e * .5 * j_), fechada=False)


def carro(nome, comp, larg, alt, perfil_teto, conversivel=False, taxi=False, van=False):
    """Carro virado para +Z, origem no chão, no centro. Laterais curvas, para-lamas, vidros e lanternas."""
    o = obra(nome)
    hc, hl = comp / 2, larg / 2
    # Corpo em seções ao longo de Z: (z, base, ombro, capô, meia largura)
    cap = .92 if van else .80
    secoes = [(-hc, .42, .62, cap - .10, hl * .84), (-hc + .10, .30, .64, cap - .01, hl * .95), (-hc + .7, .26, .66, cap + .03, hl), (-.5, .24, .66, cap + .04, hl * 1.01), (.7, .24, .66, cap + .02, hl), (hc - .9, .26, .62, cap - .04, hl * .99),
              (hc - .18, .30, .58, cap - .14, hl * .93), (hc, .40, .54, cap - .22, hl * .80)]
    eixos, arco = (-hc + .82, hc - .86), .385
    # Mais seções em volta das rodas: a lateral sobe e abre o vão delas.
    corte = np.unique(np.round(np.concatenate([[q[0] for q in secoes], *[e + arco * np.cos(np.linspace(0, np.pi, 13)) for e in eixos]]), 4))
    linhas = []
    for z in corte:
        b, omb, c, w = (np.interp(z, [q[0] for q in secoes], [q[k] for q in secoes]) for k in range(1, 5))
        meio = np.array([(w * .90, b), (w * .985, b + .10), (w, omb - .08), (w * .985, omb), (w * .93, c - .02), (w * .84, c + .015), (0, c + .035)])
        vao = max(.335 + np.sqrt(max(arco ** 2 - (z - e) ** 2, 0)) if abs(z - e) < arco - 1e-3 else 0 for e in eixos)
        if vao > b:
            topo = c - .02
            t = (vao - b) / (topo - b)
            for k in range(4):
                meio[k] = meio[k][0] + (w * .97 - meio[k][0]) * t, vao + (meio[k][1] - b) / (topo - b) * (topo - vao)
        linhas.append([(x, y, z) for x, y in meio] + [(-x, y, z) for x, y in meio[-2::-1]])
    o.grade(linhas, "#ffffff", "pintura", fechada=False)
    for i, s in ((0, -1), (-1, 1)):
        p = linhas[i]
        o.face(p[::-1] if s < 0 else p, "#ffffff", "pintura")
    # Cabine
    zs, hs, tr = perfil_teto  # (trás, trás do teto, frente do teto, base do para-brisa), altura, quanto estreita
    b = cap - .01
    if not conversivel:
        w0, w1 = hl * .86, hl * tr
        A = {(s, k): np.array([s * (w0 if k in (0, 3) else w1), b if k in (0, 3) else hs, zs[k]]) for s in (1, -1) for k in range(4)}
        miolo = np.mean(list(A.values()), 0)

        def para_fora(q):
            q = np.array(q)
            return q if np.cross(q[1] - q[0], q[2] - q[0]) @ (q.mean(0) - miolo) > 0 else q[::-1]
        o.face(para_fora([A[1, 1], A[-1, 1], A[-1, 2], A[1, 2]]), "#ffffff", "pintura")

        def vidro(q, folga=.07):
            q = para_fora(q)
            m = q.mean(0)
            o.face(q, "#ffffff", "pintura")
            n = np.cross(q[1] - q[0], q[2] - q[0])
            o.face(m + (q - m) * (1 - folga * 1.6) + n / np.linalg.norm(n) * .006, "#1a2230", "janela")
        vidro([A[1, 0], A[-1, 0], A[-1, 1], A[1, 1]]), vidro([A[1, 3], A[1, 2], A[-1, 2], A[-1, 3]])
        for s in (1, -1):
            meio_b = (zs[0] + zs[3]) / 2 - .1
            mb, mt = np.array([s * w0, b, meio_b]), np.array([s * w1, hs, meio_b])
            for q in ([A[s, 0], mb, mt, A[s, 1]], [mb, A[s, 3], A[s, 2], mt]):
                vidro(q)
    else:
        o.caixa((0, .80, -.35), (hl * .80, .06, .85), "#2a1a18", topo="#1a1216")
        for x in (-.36, .36):
            for z in (-.75, .15):
                o.caixa((x, .92, z), (.26, .16, .10), "#d8c8b0", g=giro(x=-12))
        q = np.array([(hl * .82, cap, .78), (-hl * .82, cap, .78), (-hl * .74, cap + .40, .42), (hl * .74, cap + .40, .42)])
        o.face(q, "#26303c", "janela"), o.face(q[::-1], "#26303c", "janela")
        o.cano([q[0], q[3], q[2], q[1]], .018, PRATA, "metal", n=5)
    # Rodas, para-lamas, frisos e luzes
    for z in eixos:
        for s in (1, -1):
            x = s * (hl - .085)
            o.torno([(.0, -.10), (.30, -.10), (.335, -.07), (.335, .07), (.30, .10), (.21, .10), (.20, .06), (.02, .075)], (x, .335, z), [cor(q) for q in ["#121216"] * 6 + ["#b8bac4"] * 2], "liso", n=16, g=giro(z=-90 * s))
            # Caixa de roda: o túnel escuro e a borda do para-lama.
            a = np.linspace(-.22, np.pi + .22, 14)
            volta = a if s > 0 else a[::-1]
            o.grade([[(s * (hl + d), .335 + r * np.sin(q), z + r * np.cos(q)) for q in volta] for r, d in ((.02, -.36), (.392, -.36), (.392, -.01))], [cor("#050506"), cor("#070708"), cor("#101013")], "liso", fechada=False, liso=False)
            a = np.linspace(0, np.pi, 14)
            volta = a if s > 0 else a[::-1]
            o.grade([[(s * (hl + d), .335 + r * np.sin(q), z + r * np.cos(q)) for q in volta] for r, d in ((.383, -.05), (.383, .012), (.412, .010), (.422, -.03))], "#26262c", "liso", fechada=False, avesso=True)
    for s in (1, -1):
        o.caixa((s * hl * .62, .60, hc - .02), (.17, .075, .05), "#fff6d8", "luz_do_carro", g=giro(y=s * 14))
        o.caixa((s * hl * .66, .66, -hc + .02), (.16, .07, .05), "#d01a1a", "luz_do_carro", g=giro(y=-s * 12))
        o.caixa((s * (hl * 1.0), .50, (eixos[0] + eixos[1]) / 2), (.014, .022, (eixos[1] - eixos[0]) / 2 - .45), PRATA, "metal")
        o.caixa((s * (hl + .06), cap + .06, .72), (.08, .05, .05), "#ffffff", "pintura")
        o.caixa((s * hl * .995, .70, -.12), (.012, .014, .07), PRATA, "metal")
    o.caixa((0, .42, hc - .0), (hl * .82, .055, .07), PRATA, "metal"), o.caixa((0, .44, -hc + .0), (hl * .82, .055, .07), PRATA, "metal")
    o.caixa((0, .60, hc - .01), (hl * .38, .06, .03), "#1a1a20")
    o.caixa((0, .60, -hc + .015), (.17, .055, .03), "#f0eee0")
    o.caixa((0, .24, 0), (hl * .82, .06, hc - .15), "#0c0c10")
    if taxi:
        o.caixa((0, hs + .09, -.1), (.30, .08, .10), "#fff0a0", "luz_do_carro")
        for s in (1, -1):
            for k in range(14):
                o.caixa((s * hl * 1.013, .60 + (k % 2) * .05, -.98 + k * .155), (.004, .025, .08), "#17171c")
    return o


def onibus():
    """Ônibus de 11 m virado para +Z, com as portas do lado da calçada (-X)."""
    o = obra("onibus")
    hl, hc, y0, y1 = 1.25, 5.5, .32, 3.05
    creme, faixa = "#f0ead8", "#e8661a"
    perfil = [(hl * .97, y0), (hl, y0 + .1), (hl, 1.05), (hl, 1.06), (hl, 1.38), (hl * .985, 2.62), (hl * .93, 2.9), (hl * .72, y1), (0, y1 + .05)]
    perfil = perfil + [(-x, y) for x, y in perfil[-2::-1]]
    zs = [-hc, -hc + .12, hc - .16, hc]
    esc = [.95, 1, 1, .95]
    for i in range(3):
        for k in range(len(perfil) - 1):
            a, b = perfil[k], perfil[k + 1]
            m = (a[1] + b[1]) / 2
            c = faixa if 1.06 < m < 1.38 else creme
            q = [(a[0] * esc[i], a[1], zs[i]), (b[0] * esc[i], b[1], zs[i]), (b[0] * esc[i + 1], b[1], zs[i + 1]), (a[0] * esc[i + 1], a[1], zs[i + 1])]
            o.face(q, c, "brilho")
    for z, s, e in ((-hc, -1, .95), (hc, 1, .95)):
        p = [(x * e, y, z) for x, y in perfil]
        o.face(p if s > 0 else p[::-1], creme, "brilho")
    for s in (1, -1):
        for k in range(8):
            z = -4.55 + k * 1.16
            if s < 0 and k in (3, 7):
                continue
            o.caixa((s * (hl - .012), 2.0, z), (.02, .46, .50), "#26303c", "janela")
            o.caixa((s * (hl - .002), 2.0, z), (.016, .49, .53), "#2a2a30")
        for z in (-3.4, 3.5):
            o.torno([(.0, -.13), (.42, -.13), (.47, -.09), (.47, .09), (.42, .13), (.28, .13), (.27, .112), (.02, .125)], (s * (hl - .10), .47, z), [cor(q) for q in ["#121216"] * 6 + ["#c8cad2"] * 2], "liso", n=18, g=giro(z=-90 * s))
            a = np.linspace(0, np.pi, 11)
            o.grade([[(s * (hl + d), .45 + r * np.sin(q), z + r * np.cos(q)) for q in (a if s > 0 else a[::-1])] for r, d in ((.53, -.2), (.54, .012), (.60, .012))], "#1c1c22", fechada=False, avesso=True)
        for z in (-hc, hc):
            q = np.sign(z)
            o.caixa((s * .88, .78, z), (.17, .10, .03), "#fff6d8" if q > 0 else "#d01a1a", "luz_do_carro")
    for z in (-4.55 + 3 * 1.16, -4.55 + 7 * 1.16):  # portas
        o.caixa((-hl, 1.42, z), (.02, 1.02, .52), "#2a2a30")
        for d in (-.25, .25):
            o.caixa((-hl - .012, 1.45, z + d), (.014, .88, .20), "#3a4a5c", "janela")
    o.placa((-hl - .012, .72, -.95), 3.6, .56, "propaganda", (-1, 0, 0)), o.placa((hl + .012, .72, 0), 4.4, .62, "propaganda", (1, 0, 0))
    for s, z in ((1, hc), (-1, -hc)):
        o.caixa((0, 1.95, z), (1.02, .50, .02), "#26303c", "janela")
        o.caixa((0, 2.72, z), (.85, .16, .03), "#0c0c10")
        o.placa((0, 2.72, z + s * .035), 1.6, .30, "linha", (0, 0, s), "cartaz_luz")
        o.caixa((0, .42, z), (1.1, .09, .07), "#3a3a42")
        o.placa((0, 1.18, z + s * .025), 1.5, .28, "propaganda", (0, 0, s)) if s < 0 else None


def caminhao():
    """Caminhão de baú de 9 m virado para +Z, escuro, com degraus e tanque do lado da calçada."""
    o = obra("caminhao")
    hl, azul = 1.22, "#1c2036"
    o.caixa((0, 2.05, -1.25), (hl, 1.30, 3.2), "#3a3e52", "brilho")
    for z in np.arange(-4.2, 1.9, .55):
        for s in (1, -1):
            o.caixa((s * (hl + .012), 2.05, z), (.014, 1.24, .03), "#555a70", "metal")
    for y in (.80, 3.30):
        o.caixa((0, y, -1.25), (hl + .03, .06, 3.23), "#8a8e9c", "metal")
    o.caixa((0, .62, -.6), (.42, .12, 3.9), "#0c0c10")
    linhas = [[(x * hl * e, y, z) for x, y in ((-1, .55), (-1, 1.5), (-.96, 2.35), (-.80, 2.62), (.80, 2.62), (.96, 2.35), (1, 1.5), (1, .55))] for z, e in ((2.15, 1), (3.1, 1), (3.5, .985))]
    o.grade(linhas, azul, "pintura", fechada=False, avesso=True)
    o.face([p for p in linhas[0]], azul, "pintura")
    o.caixa((0, 1.05, 3.85), (hl * .95, .52, .42), azul, "pintura")
    o.face([(-hl * .93, 1.56, 4.0), (hl * .93, 1.56, 4.0), (hl * .80, 2.6, 3.5), (-hl * .80, 2.6, 3.5)], "#1a2230", "janela")
    o.caixa((0, 1.0, 4.28), (.62, .34, .02), "#c8cad2", "metal")
    o.caixa((0, .56, 4.28), (hl, .12, .09), "#c8cad2", "metal")
    for s in (1, -1):
        o.caixa((s * (hl + .004), 1.95, 2.85), (.012, .34, .42), "#26303c", "janela")
        o.caixa((s * .95, 1.0, 4.28), (.17, .13, .03), "#fff6d8", "luz_do_carro")
        o.caixa((s * .95, .95, -4.47), (.12, .08, .03), "#d01a1a", "luz_do_carro")
        for k in range(3):  # degraus da cabine
            o.caixa((s * (hl - .10 + .02 * (2 - k)), .42 + k * .28, 2.35), (.16, .025, .32), "#9a9eac", "metal")
        o.torno([(.02, -.62), (.30, -.60), (.31, .60), (.02, .62)], (s * .86, .74, 1.0), "#a8acb8", "metal", n=16, g=giro(x=90))
        for z in (3.55, -2.4, -3.5):
            o.torno([(.0, -.17), (.45, -.17), (.52, -.12), (.52, .12), (.45, .17), (.31, .17), (.29, .135), (.13, .145), (.11, .20), (.02, .21)], (s * (hl - .12), .52, z), [cor(q) for q in ["#0e0e12"] * 6 + ["#8a8e9a"] * 4], "liso", n=22, g=giro(z=-90 * s))
            for k in range(8):
                a = k * np.pi / 4
                o.torno([(.022, 0), (.022, .03)], (s * (hl + .0), .52 + .22 * np.cos(a), z + .22 * np.sin(a)), "#c8cad2", "metal", n=5, g=giro(z=-90 * s), tampas=True)


def carros():
    carro("carro_0", 4.7, 1.82, 1.36, ((-1.75, -1.05, .28, .98), 1.38, .70))
    carro("carro_1", 4.4, 1.78, 1.30, ((-1.55, -.75, .20, .95), 1.28, .66))
    carro("carro_2", 4.6, 1.80, 1.20, ((0, 0, 0, 0), 0, 0), conversivel=True)
    carro("taxi", 4.8, 1.84, 1.42, ((-1.70, -1.15, .32, .98), 1.42, .74), taxi=True)
    carro("van", 4.9, 1.92, 1.95, ((-2.36, -2.26, 1.02, 1.72), 1.92, .82), van=True)


# ---------------------------------------------------------------- tudo

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    folha, letreiros = cartazes.folha_da_rua(), cartazes.folha_dos_letreiros()
    fotos = vitrines.folha(folha, "--refazer" in sys.argv)
    lojas(), andares(), predios(), chao(), moveis(), banca(), alto(), palmeira(), carros(), caminhao(), onibus()
    for o in OBRAS:
        if o.nome.startswith(("loja", "andar")):
            o.subdividir(1.4, ("tijolo", "reboco", "liso"))
        o.sombrear(raios=16, fora=("luz", "cartaz_luz", "letreiro_luz", "vitrine", "estrela", "vidro", "folha", "chao"))
    colinas()
    mats = {
        "liso": material("liso", tex_liso(), .85), "pintura": material("pintura", None, .22), "brilho": material("brilho", None, .3),
        "metal": material("metal", None, .3, .7), "vidro": material("vidro", None, .05, alfa=.22, dupla=False), "janela": material("janela", None, .08),
        "luz": material("luz", None), "luz_do_carro": material("luz_do_carro", None, .2),
        "tijolo": material("tijolo", tex_tijolo(), .9), "reboco": material("reboco", tex_reboco(), .9), "predio": material("predio", tex_predio(), .7),
        "chao": material("chao", tex_calcada(), .35), "asfalto": material("asfalto", tex_asfalto(), .8), "folha": material("folha", tex_folha(), .7, dupla=True),
        "tronco": material("tronco", tex_tronco(), .95), "mato": material("mato", tex_mato(), .95), "estrela": material("estrela", tex_estrela(), .5),
        "vitrine": material("vitrine", fotos, .5), "letreiro_luz": material("letreiro_luz", letreiros, .5),
    }
    mats["cartaz"] = material("cartaz", folha, .5)
    imagem_do_cartaz = next(n for n in mats["cartaz"].node_tree.nodes if n.type == "TEX_IMAGE").image
    mats["cartaz_luz"] = material("cartaz_luz", imagem_do_cartaz, .5)
    # Peças da segunda folha que não têm luz própria.
    mats["letreiro"] = material("letreiro", next(n for n in mats["letreiro_luz"].node_tree.nodes if n.type == "TEX_IMAGE").image, .6)
    exportar(OBRAS, mats, SAIDA)


main()
