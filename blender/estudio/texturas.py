"""Texturas e folha de placas do estúdio. Todos os nomes são inventados; o quadro é a Mona Lisa, em domínio público."""
from pathlib import Path

import bpy
import numpy as np
from cartazes import Folha, desgaste
from obra import cor, malha_uv, misturar, rampa, ruido, ruido2

AQUI = Path(__file__).parent


def pontos(u, v, quantos, semente, menor, maior, proporcao=1.0):
    """Estrelas soltas, que emendam em u."""
    rnd = np.random.default_rng(semente)
    img = np.zeros(u.shape)
    alt, larg = u.shape
    for _ in range(quantos):
        x, y, r, b = rnd.random(), rnd.random(), rnd.uniform(menor, maior), rnd.uniform(.3, 1)
        k = int(np.ceil(r * 3))
        cx, cy = int(x * larg), int(y * alt)
        for j in range(max(0, cy - k), min(alt, cy + k + 1)):
            for i in range(cx - k, cx + k + 1):
                d = np.hypot(i - cx, j - cy) / r
                img[j, i % larg] = max(img[j, i % larg], b * np.exp(-d * d * 1.4))
    return img


def nebulosa():
    """Pano pintado de 36 m por 9 m: poeira ferrugem cheia de estrelas, com nuvens vermelhas e roxas."""
    u, v = malha_uv(2048, 512)
    # O pano é quatro vezes mais largo que alto: o ruído acompanha, para a nuvem não sair esticada.
    p = lambda e, s: ruido(np.stack([np.cos(u * 2 * np.pi) * e, np.sin(u * 2 * np.pi) * e, v * e * 1.57], -1), 1, s)  # noqa: E731
    fbm = p(4, 1) * .5 + p(9, 2) * .28 + p(20, 3) * .15 + p(44, 4) * .07
    poeira = rampa(fbm, .36, .68)
    img = np.ones((*u.shape, 3)) * cor("#07040a") + poeira[..., None] * cor("#4a2412") * .95
    img += (rampa(p(6, 7), .5, .75) * poeira)[..., None] * cor("#3a3a10") * .6
    fios = p(30, 11) * .5 + p(60, 12) * .5
    # Centro (u, v), largura, altura e giro de cada nuvem, com espaço de céu escuro entre elas.
    manchas = [
        (.05, .66, .30, .42, .5, "#d8241c", "#ffd0c8"), (.115, .40, .20, .30, -.6, "#8a1a20", "#ff9a80"), (.20, .72, .13, .34, .1, "#5a2ac8", "#e8dcff"), (.245, .58, .10, .26, .2, "#6a30d0", "#ffffff"),
        (.36, .50, .34, .34, -.4, "#a8241a", "#ffb898"), (.44, .74, .16, .30, .3, "#d83020", "#ffe4d0"), (.56, .62, .15, .40, -.15, "#4a22b0", "#d0c4ff"), (.63, .36, .26, .22, .7, "#5a1c60", "#e0a0ff"),
        (.72, .68, .32, .36, -.5, "#c8202a", "#ffc8c0"), (.80, .46, .16, .30, .2, "#8a2418", "#ffb080"), (.90, .70, .13, .32, 0, "#5a2ac0", "#f0e4ff"), (.955, .44, .20, .26, .5, "#7a1c18", "#ff9070"),
    ]
    for cx, cy, lx, ly, g, fora, miolo in manchas:
        du, dv = (u - cx + .5) % 1 - .5, v - cy
        x, y = (du * 4 * np.cos(g) + dv * np.sin(g)) / lx, (dv * np.cos(g) - du * 4 * np.sin(g)) / ly
        d = np.hypot(x, y) + (fbm - .5) * 4.2
        corpo = rampa(d, 1.05, .1) ** 1.5 * (.5 + .8 * rampa(fios, .34, .66))
        img += corpo[..., None] * cor(fora) * .85 + (rampa(d, .35, -.3) ** 2 * (.35 + .65 * rampa(fios, .42, .62)))[..., None] * cor(miolo) * .75
    e = pontos(u, v, 5200, 1, .45, .9) * .75 * (.35 + .65 * poeira) + pontos(u, v, 420, 2, .9, 1.8)
    quente = misturar(np.ones((*u.shape, 3)) * cor("#e8e4ff"), cor("#ffb870"), poeira * .8)
    return np.clip(img + e[..., None] * quente, 0, 1)


def casco():
    """Chapas escuras com trilhas finas, como placa de circuito."""
    n = 512
    u, v = malha_uv(n, n)
    rnd = np.random.default_rng(4)
    img = np.ones((n, n, 3)) * .50
    for k, (lado, tom) in enumerate(((8, .16), (16, .10))):
        t = rnd.random((lado, lado))
        i, j = (u * lado).astype(int) % lado, (v * lado).astype(int) % lado
        img *= (1 - tom + 2 * tom * t[j, i])[..., None]
        a, b = u * lado % 1, v * lado % 1
        junta = np.minimum(np.minimum(a, 1 - a), np.minimum(b, 1 - b)) < .035 * (k + 1)
        img = misturar(img, [.16, .17, .20], junta * (.9 - .5 * k) * (t[j, i] > .35))
    for _ in range(90):
        x, y, c = rnd.integers(0, n), rnd.integers(0, n), rnd.integers(20, 90)
        tom = [.30, .74, .62] if rnd.random() < .16 else [.78, .80, .86]
        if rnd.random() < .5:
            img[y, x:x + c] = tom
        else:
            img[y:y + c, x] = tom
    return img * (.9 + .2 * ruido2(u, v, 30, 5))[..., None]


def damasco():
    """Papel de parede mostarda com ramagem, 1,6 m por repetição."""
    n = 512
    u, v = malha_uv(n, n)

    def motivo(x, y):
        x, y = (x + .5) % 1 - .5, (y + .5) % 1 - .5
        a, r = np.arctan2(x, y), np.hypot(x * 1.25, y)
        flor = r < .20 + .07 * np.cos(a * 6) + .05 * np.cos(a * 2)
        vazio = np.abs(r - .155 - .04 * np.cos(a * 6)) < .016
        folha = np.abs(np.hypot(np.abs(x) - .30, y * .8) - .13) < .035 + .025 * np.sin(np.arctan2(y, np.abs(x) - .30) * 5)
        miolo = r < .055
        return (flor & ~vazio) | folha, miolo
    m1, n1 = motivo(u * 2, v * 2)
    m2, n2 = motivo(u * 2 + .5, v * 2 + .5)
    img = np.ones((n, n, 3)) * cor("#cbb94a") * (.92 + .14 * ruido2(u, v, 80, 2))[..., None]
    img = misturar(img, cor("#a08f2c"), (m1 | m2) * .7)
    img = misturar(img, cor("#e4d67c"), (n1 | n2) * .8)
    return img * (.86 + .20 * ruido2(u, v, 6, 3))[..., None]


def piso_da_cozinha():
    """Ladrilho creme e terracota, 1,6 m por repetição."""
    n = 512
    u, v = malha_uv(n, n)
    i, j = np.floor(u * 4), np.floor(v * 4)
    a, b = u * 4 % 1, v * 4 % 1
    h = np.sin(i * 12.7 + j * 78.2) * 43758.5
    h = h - np.floor(h)
    img = np.where(((i + j) % 2 == 0)[..., None], cor("#b8a884"), cor("#74402a")) * (.86 + .18 * h)[..., None]
    img *= (.86 + .22 * ruido2(u, v, 26, 4))[..., None]
    borda = np.minimum(np.minimum(a, 1 - a), np.minimum(b, 1 - b))
    img *= (.80 + .20 * rampa(borda, .02, .08))[..., None]
    return misturar(img, cor("#4a3a30"), rampa(borda, .022, .012))


def pedra():
    """Parede de cantaria irregular, 3 m por repetição."""
    n = 512
    u, v = malha_uv(n, n)
    rnd = np.random.default_rng(9)
    img, relevo, y = np.zeros((n, n, 3)), np.zeros((n, n)), 0
    torto = (ruido2(u, v, 22, 5) - .5) * .022
    U, V = (u + torto) % 1, (v + torto * .8) % 1
    fiadas = np.array([.11, .075, .10, .085, .13, .07, .10, .09, .13, .11])
    for f in fiadas / fiadas.sum():
        larg = rnd.uniform(.6, 1.5, 6)
        larg /= larg.sum()
        x = rnd.random()
        for w in larg:
            a, b = (U - x) % 1, (V - y) % 1
            dentro = (a < w) & (b < f)
            d = np.minimum(np.minimum(a, w - a), np.minimum(b, f - b))
            tom = cor(["#8a8a92", "#a2a099", "#75757f", "#9a948a", "#b0b0b2", "#6a6a72"][rnd.integers(6)]) * rnd.uniform(.85, 1.1)
            img = np.where(dentro[..., None], tom, img)
            relevo = np.where(dentro, d, relevo)
            x += w
        y += f
    img *= (.62 + .38 * rampa(ruido2(u, v, 60, 3), .2, .8) + .16 * rampa(relevo, .004, .022))[..., None]
    img *= (.9 + .25 * (ruido2(u, v, 190, 8) - .5))[..., None]
    return misturar(img, cor("#33323a"), rampa(relevo, .0085, .004) * .92)


def paralelepipedo():
    """Rua de pedra, 2,4 m por repetição: fiadas arredondadas com brilho no topo."""
    n = 512
    u, v = malha_uv(n, n)
    torto = (ruido2(u, v, 14, 2) - .5) * .018
    f = (v + torto) * 16
    fiada = np.floor(f) % 16
    x = (u + torto) * 9 + np.sin(fiada * 57.3) * 3.1 + (fiada % 2) * .5
    a, b = x % 1, f % 1
    h = np.sin(np.floor(x) % 9 * 91.7 + fiada * 47.3) * 43758.5
    h = h - np.floor(h)
    alto = rampa(np.minimum(np.minimum(a, 1 - a) * 1.8, np.minimum(b, 1 - b)), .03, .30)
    img = np.ones((n, n, 3)) * cor("#8e8a90") * (.62 + .42 * h)[..., None]
    img *= (.25 + .85 * alto + .22 * (ruido2(u, v, 110, 6) - .5))[..., None]
    # Luz rasante: a borda de cima de cada pedra é mais clara.
    return np.clip(img * (1 + .30 * (b - .5) * alto)[..., None], 0, 1)


def concreto():
    """Piso claro do pátio, 6 m por repetição, com manchas, trincas e uma junta."""
    n = 1024
    u, v = malha_uv(n, n)
    g = .70 + .10 * (ruido2(u, v, 7, 1) - .5) + .10 * (ruido2(u, v, 34, 2) - .5) + .10 * (ruido2(u, v, 330, 3) - .5)
    mancha = rampa(ruido2(u, v, 12, 4), .64, .80) * .12
    trinca = rampa(np.abs(ruido2(u, v, 8, 9) - .5), .0045, .0012) * rampa(ruido2(u, v, 5, 10), .45, .6)
    g = (g - mancha) * (1 - .45 * trinca)
    pneu = rampa(np.abs((u * 2 % 1) - .5 + .03 * (ruido2(u, v, 6, 11) - .5)), .10, .02) * rampa(ruido2(u, v * 3 % 1, 20, 12), .45, .7) * .07
    g -= pneu
    junta = np.minimum(v, 1 - v) < .0022
    return misturar(np.stack([g, g * .99, g * .975], -1), [.36, .35, .36], junta * .8)


def madeira():
    """Tábuas verticais de 20 cm em cinza claro: a cor vem do vértice. 1,6 m por repetição."""
    n = 512
    u, v = malha_uv(n, n)
    t = np.floor(u * 8)
    a = u * 8 % 1
    h = np.sin(t * 91.7) * 43758.5
    h = h - np.floor(h)
    veio = ruido2((u * 3 + h * .37) % 1, (v * .25 + h) % 1, 90, 3)
    onda = np.sin((u * 8 + .35 * ruido2(u, v, 9, 4) + h) * 40) * .5 + .5
    g = (.74 + .22 * h) * (.80 + .26 * veio + .08 * onda)
    no = pontos(u, v, 14, 5, 5, 10)
    img = np.stack([g, g * .985, g * .96], -1) * (1 - .5 * no)[..., None]
    return misturar(img, [.14, .13, .13], (np.minimum(a, 1 - a) < .035) * .85)


def chapa():
    """Parede dos galpões: painéis de 2 m com escorridos, 4 m por repetição."""
    n = 512
    u, v = malha_uv(n, n)
    i, j = np.floor(u * 2), np.floor(v * 2)
    a, b = u * 2 % 1, v * 2 % 1
    h = np.sin(i * 12.7 + j * 78.2 + 3) * 43758.5
    h = h - np.floor(h)
    g = .84 + .06 * h + .10 * (ruido2(u, v, 9, 1) - .5) + .07 * (ruido2(u, v, 150, 2) - .5)
    g -= .12 * rampa(ruido2(u, v * .12, 50, 6), .60, .82) * (1 - b * .5)
    borda = np.minimum(np.minimum(a, 1 - a), np.minimum(b, 1 - b))
    img = misturar(np.stack([g, g * .995, g * .985], -1), [.40, .40, .42], (borda < .008) * .8)
    parafuso = np.hypot(np.abs(a - .5) - .455, np.abs(b - .5) - .455) < .011
    return misturar(img, [.35, .35, .37], parafuso * .8)


# ---------------------------------------------------------------- folha

def _quadro(f, nome, l, a, arquivo):
    f.lugar(nome, l, a)
    i = bpy.data.images.load(str(arquivo))
    larg, alt = i.size
    px = np.empty(larg * alt * i.channels, "f4")
    i.pixels.foreach_get(px)
    img = px.reshape(alt, larg, i.channels)[..., :3].astype(float)

    def pintar(u, v):
        x, y = np.clip(u * larg - .5, 0, larg - 1.001), np.clip(v * alt - .5, 0, alt - 1.001)
        i0, j0 = x.astype(int), y.astype(int)
        fx, fy = (x - i0)[..., None], (y - j0)[..., None]
        c = (img[j0, i0] * (1 - fx) + img[j0, i0 + 1] * fx) * (1 - fy) + (img[j0 + 1, i0] * (1 - fx) + img[j0 + 1, i0 + 1] * fx) * fy
        # Filme de época: mais dourado e contrastado, para ler de longe na luz do ateliê.
        return np.clip(c ** .82 * [1.12, 1.04, .86], 0, 1), np.ones(u.shape)
    f.pintar(pintar)


def _risco(u, v, pts, grosso=.004):
    """Linha de tinta por uma lista de pontos."""
    m = np.zeros(u.shape)
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        dx, dy = x1 - x0, y1 - y0
        t = np.clip(((u - x0) * dx + (v - y0) * dy) / max(dx * dx + dy * dy, 1e-9), 0, 1)
        m = np.maximum(m, rampa(np.hypot(u - x0 - t * dx, (v - y0 - t * dy) * 1.4), grosso, grosso * .4))
    return m


def _esboco(u, v):
    """Folha de caderno com a máquina de voar em parafuso e anotações em garranchos."""
    img = np.ones((*u.shape, 3)) * cor("#c9ae7c") * (.84 + .26 * ruido(np.stack([u * 5, v * 7, u * 0], -1), 1, 3))[..., None]
    a = np.linspace(0, 1, 60)
    gira = a * 2.1 * 2 * np.pi
    raio = .34 * (1 - .72 * a)
    tinta = _risco(u, v, np.stack([.5 + raio * np.cos(gira), .52 + a * .30 + raio * .22 * np.sin(gira)], 1), .006)
    for k in range(0, 60, 4):
        tinta = np.maximum(tinta, .7 * _risco(u, v, [(.5, .52 + a[k] * .30), (.5 + raio[k] * np.cos(gira[k]), .52 + a[k] * .30 + raio[k] * .22 * np.sin(gira[k]))], .003))
    tinta = np.maximum(tinta, _risco(u, v, [(.5, .36), (.5, .86)], .006))
    base = np.linspace(0, 2 * np.pi, 30)
    for h in (.36, .33):
        tinta = np.maximum(tinta, _risco(u, v, np.stack([.5 + .26 * np.cos(base), h + .05 * np.sin(base)], 1), .004))
    for x in (.28, .72):
        tinta = np.maximum(tinta, _risco(u, v, [(x, .35), (.5, .60)], .004))
    rnd = np.random.default_rng(2)
    for y in (*np.arange(.06, .25, .028), .93, .90):
        x = .12
        while x < .84:
            w = rnd.uniform(.03, .10)
            xs = np.linspace(x, x + w, 7)
            tinta = np.maximum(tinta, .8 * _risco(u, v, np.stack([xs, y + rnd.uniform(-.006, .006, 7)], 1), .003))
            x += w + .022
    return misturar(img, cor("#3a2412"), np.clip(tinta, 0, 1) * .85), np.ones(u.shape)


def _por_do_sol(u, v):
    """Fundo pintado que a equipe empurra pelo pátio: praia com sol baixo."""
    ceu = misturar(np.ones((*u.shape, 3)) * cor("#ffb84a"), cor("#c0407a"), rampa(v, .42, .75))
    ceu = misturar(ceu, cor("#3a2a86"), rampa(v, .70, 1.0))
    ceu = misturar(ceu, cor("#fff2b0"), rampa(np.hypot((u - .62) * 1.3, v - .47), .15, .135))
    mar = np.ones((*u.shape, 3)) * cor("#2a4a9a") * (.75 + .5 * (np.sin(v * 170 + np.sin(u * 22) * 2) > .3))[..., None]
    mar = misturar(mar, cor("#ffd070"), (np.abs(u - .62) < .10 + .10 * (.40 - v)) * (np.sin(v * 150) > -.2) * .8)
    img = np.where((v > .40)[..., None], ceu, mar)
    areia = v < .16 + .035 * np.sin(u * 6)
    img = np.where(areia[..., None], cor("#d8a868") * (.9 + .15 * np.sin(u * 60 + v * 90))[..., None], img)
    tronco = np.abs(u - .20 - .10 * (v - .1) ** 2) < .012 * (1.5 - v)
    img = np.where((tronco & (v > .08) & (v < .80))[..., None], cor("#2a1420"), img)
    x, y = u - .247, (v - .80) * .76
    ang, r = np.arctan2(y, x), np.hypot(x, y)
    folha = (r < .20) & (np.abs(np.sin(ang * 3.5 + r * 5)) < .34 * (1 - r / .22)) & (y > -.13)
    return np.where(folha[..., None], cor("#1c1a2c"), img), np.ones(u.shape)


def _zigue(u, v):
    """Toalha de losangos cinza e branco."""
    a, b = np.abs((u * 2) % 1 - .5) * 2, np.abs((v * 2) % 1 - .5) * 2
    d = a + b
    faixa = np.floor(d * 4) % 2 == 0
    img = np.where(faixa[..., None], cor("#ece8ee"), cor("#5a5468"))
    return img, np.ones(u.shape)


def folha():
    f = Folha(2048, 1024)
    _quadro(f, "mona", 384, 572, AQUI / "mona-lisa.jpg")
    f.lugar("esboco", 384, 572), f.pintar(_esboco)
    f.lugar("fundo", 640, 484), f.pintar(_por_do_sol)
    f.lugar("particular", 384, 288)
    f.retangulo(0, 0, 384, 288, "#f4f2ea"), f.retangulo(8, 8, 368, 272, "#1a1a1c", .1), f.retangulo(12, 12, 360, 264, "#f4f2ea", .2)
    f.texto("PRIVATE", 192, 62, 330, 58, "#141416", .05), f.texto("PROPERTY", 192, 132, 330, 58, "#141416", .05)
    f.texto("CAST AND CREW", 192, 194, 300, 24, "#141416", .02), f.texto("PARKING ONLY", 192, 230, 300, 24, "#141416", .02)
    f.lugar("zigue", 256, 256), f.pintar(_zigue)
    f.linha = 572
    f.lugar("nao_entre", 448, 288)
    f.retangulo(0, 0, 448, 288, "#f6f1e2")
    f.texto("DO NOT", 224, 88, 400, 96, "#b8321c", .06), f.texto("ENTER", 224, 210, 400, 96, "#b8321c", .06)
    for i, n in enumerate(("7", "12", "19", "23")):
        f.lugar(f"palco{i}", 256, 256)
        f.retangulo(0, 0, 256, 256, "#e9e6dc" if i % 2 else "#17181c")
        tom = "#17181c" if i % 2 else "#e9e6dc"
        f.texto("STAGE", 128, 50, 200, 42, tom, .03), f.texto(n, 128, 160, 200, 124, tom, .05)
    f.lugar("perigo", 192, 256)
    f.retangulo(0, 0, 192, 256, "#f4f2ea"), f.retangulo(6, 6, 180, 74, "#c8202a", .1), f.texto("DANGER", 96, 44, 150, 38, "#ffffff", .03)
    f.texto("HIGH", 96, 200, 150, 28, "#141416", .03), f.texto("VOLTAGE", 96, 234, 160, 26, "#141416", .03)
    f.pintar(lambda u, v: (cor("#e8b81a"), _risco(u, v, [(.62, .66), (.40, .48), (.58, .47), (.38, .28)], .045)))
    f.lugar("quieto", 256, 128)
    f.retangulo(0, 0, 256, 128, "#5a0a08"), f.texto("RECORDING", 128, 64, 226, 44, "#ffb0a0", .03)
    f.linha = max(f.linha, 288)
    f.y, f.x, f.linha = 572 + 288, 0, 0
    f.lugar("claquete", 256, 160)
    f.retangulo(0, 0, 256, 160, "#121216")
    for i, t in enumerate(("PROD  STARFALL", "SCENE 9   TAKE 41")):
        f.texto(t, 128, 34 + i * 40, 226, 20, "#f0f0ea", .01), f.retangulo(8, 54 + i * 40, 240, 2, "#f0f0ea", .1)
    f.texto("ROLL 1999", 128, 118, 200, 20, "#f0f0ea", .01)
    f.lugar("saida", 192, 96)
    f.retangulo(0, 0, 192, 96, "#0f6a3a"), f.texto("EXIT", 96, 48, 150, 56, "#eafff0", .04)
    f.lugar("fragil", 256, 128)
    f.retangulo(0, 0, 256, 128, "#b98a4e"), f.texto("PROPS", 128, 42, 200, 44, "#3a1c0c", .05), f.texto("HANDLE WITH CARE", 128, 98, 220, 20, "#3a1c0c", .02)
    img = f.fechar()
    u, v = malha_uv(f.larg, f.alt)
    return img * desgaste(u * 4, v * 2, .05)
