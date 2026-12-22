"""Folha de letreiros, cartazes e placas: texto do Blender (fonte Inter) desenhado numa imagem só. Todos os nomes são inventados."""
import tempfile
from pathlib import Path

import bpy
import numpy as np
from malha import cor, misturar
from mathutils import Vector
from obra import CARTAZES, malha_uv, rampa, ruido

LARG, ALT = 2048, 1024


def fonte():
    """Inter, que vem com o Blender. A fonte embutida nas curvas não diz a licença."""
    achada = next((f for f in bpy.data.fonts if f.filepath.endswith("Inter.woff2")), None)
    return achada or bpy.data.fonts.load(str(Path(bpy.utils.resource_path("LOCAL")) / "datafiles" / "fonts" / "Inter.woff2"))


def _linear(h):
    c = cor(h)
    return (*np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4), 1)


class Folha:
    """Posições em pixels, a partir do canto de cima à esquerda."""

    def __init__(self, larg=LARG, alt=ALT):
        self.larg, self.alt, self.x, self.y, self.linha = larg, alt, 0, 0, 0
        self.cena = bpy.data.scenes.new("folha")
        self.depois = []

    def lugar(self, nome, l, a):
        if self.x + l > self.larg:
            self.x, self.y, self.linha = 0, self.y + self.linha, 0
        x, y = self.x, self.y
        assert y + a <= self.alt, f"folha cheia em {nome}"
        self.x += l
        self.linha = max(self.linha, a)
        CARTAZES[nome] = ((x + 1.5) / self.larg, 1 - (y + a - 1.5) / self.alt, (x + l - 1.5) / self.larg, 1 - (y + 1.5) / self.alt)
        self.canto = (x, y, l, a)
        return x, y

    def _por(self, ob, tom):
        ob.color = _linear(tom)
        self.cena.collection.objects.link(ob)

    def retangulo(self, x, y, l, a, tom, z=0.0, raio=0):
        cx, cy = self.canto[0] + x, self.canto[1] + y
        me = bpy.data.meshes.new("r")
        if raio:
            v = []
            for ox, oy, g0 in ((l - raio, raio, 0), (raio, raio, 90), (raio, a - raio, 180), (l - raio, a - raio, 270)):
                v += [(cx + ox + raio * np.cos(np.radians(g0 + g)), -(cy + oy - raio * np.sin(np.radians(g0 + g))), 0) for g in range(0, 91, 15)]
        else:
            v = [(cx, -cy, 0), (cx, -cy - a, 0), (cx + l, -cy - a, 0), (cx + l, -cy, 0)]
        me.from_pydata(v, [], [list(range(len(v)))])
        ob = bpy.data.objects.new("r", me)
        ob.location.z = z
        self._por(ob, tom)

    def texto(self, t, x, y, larg, alt, tom, peso=.02, z=.5, inclina=0.0, encaixar=True, junto=1.0):
        """Escreve centrado em (x, y), cabendo em `larg` por `alt` (altura das maiúsculas)."""
        c = bpy.data.curves.new("t", "FONT")
        c.font = fonte()
        c.body, c.shear, c.space_character = t, inclina, junto + peso * 1.6
        c.align_x, c.align_y = "CENTER", "CENTER"
        c.resolution_u = 6
        ob = bpy.data.objects.new("t", c)
        self._por(ob, tom)
        bpy.context.window.scene = self.cena
        bpy.context.view_layer.update()
        d = ob.dimensions
        s = alt / (.727 + peso * 2)
        sx = min(s, larg / max(d.x, 1e-6)) if encaixar else s
        ob.scale = (sx, s, 1)
        ob.location = (self.canto[0] + x, -(self.canto[1] + y) , z)
        bpy.context.view_layer.update()
        # O centro da caixa de texto não é o das letras maiúsculas.
        ys = [(ob.matrix_world @ Vector(p)).y for p in ob.bound_box]
        meio = (min(ys) + max(ys)) / 2
        ob.location.y += -(self.canto[1] + y) - meio
        # Engrossa repetindo a letra em volta. O deslocamento da própria curva abre furos onde os traços da Inter se cruzam.
        for k, (dx, dy) in enumerate([(a, b) for a in (-1, -.5, 0, .5, 1) for b in (-1, -.5, 0, .5, 1) if max(abs(a), abs(b)) == 1]):
            borda = ob.copy()
            borda.location.x += dx * peso * sx
            borda.location.y += dy * peso * s
            borda.location.z += .01 * (k + 1)
            self.cena.collection.objects.link(borda)

    def pintar(self, funcao):
        """Desenho em numpy por cima do pedaço atual: `funcao(u, v)` devolve (cor, máscara)."""
        self.depois.append((self.canto, funcao))

    def fechar(self):
        s = self.cena
        s.render.engine = "BLENDER_WORKBENCH"
        s.display.shading.light, s.display.shading.color_type = "FLAT", "OBJECT"
        s.display.render_aa = "16"
        s.view_settings.view_transform = "Standard"
        s.render.resolution_x, s.render.resolution_y = self.larg, self.alt
        cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
        s.collection.objects.link(cam)
        cam.data.type, cam.data.ortho_scale = "ORTHO", max(self.larg, self.alt)
        cam.location, s.camera = (self.larg / 2, -self.alt / 2, 100), cam
        cam.data.clip_end = 500
        arq = Path(tempfile.gettempdir()) / "folha-de-cartazes.png"
        s.render.filepath = str(arq)
        bpy.context.window.scene = s
        bpy.ops.render.render(write_still=True, scene=s.name)
        i = bpy.data.images.load(str(arq))
        px = np.empty(self.larg * self.alt * 4, "f4")
        i.pixels.foreach_get(px)
        img = px.reshape(self.alt, self.larg, 4)[..., :3].astype(float)
        for (x, y, l, a), f in self.depois:
            u, v = malha_uv(l, a)
            base = self.alt - y - a
            c, m = f(u, v)
            img[base:base + a, x:x + l] = misturar(img[base:base + a, x:x + l], c, m) if np.ndim(c) == 1 else img[base:base + a, x:x + l] * (1 - m[..., None]) + c * m[..., None]
        bpy.data.scenes.remove(s)
        arq.unlink()
        return img


def desgaste(u, v, forca=.12, semente=3):
    p = np.stack([u * 6, v * 6, u * 0], -1)
    return (1 - forca + forca * 1.6 * ruido(p, 3, semente))[..., None]


def postais(n, m, semente):
    """Grade de cartões: pôr do sol, praia, morro, prédio, estrela."""
    def f(u, v):
        rnd = np.random.default_rng(semente)
        img = np.ones((*u.shape, 3)) * cor("#e8e4da")
        for i in range(n):
            for j in range(m):
                a, b = u * n - i, v * m - j
                dentro = (a > .06) & (a < .94) & (b > .07) & (b < .93)
                x, y = (a - .06) / .88, (b - .07) / .86
                ceu, chao = [cor(c) for c in (("#3f7fe0", "#e8d49a"), ("#f07a3a", "#3a2350"), ("#8ad0f0", "#2f8f4a"), ("#24306a", "#d8385a"), ("#f2c040", "#b8321e"), ("#e65a9a", "#1f7f9a"))[rnd.integers(6)]]
                h = rnd.uniform(.3, .55)
                c = ceu * (1 - y[..., None] * .35 + .2)
                c = np.where((y < h + .08 * np.sin(x * rnd.uniform(4, 11) + rnd.uniform(0, 6)))[..., None], chao * (.75 + .5 * y[..., None]), c)
                sol = np.hypot(x - rnd.uniform(.25, .75), (y - rnd.uniform(.6, .8)) * .75) < rnd.uniform(.08, .16)
                c = np.where(sol[..., None], cor("#fff0b0"), c)
                if rnd.random() < .5:  # figura no meio
                    px = rnd.uniform(.3, .7)
                    c = np.where(((np.abs(x - px) < .1) & (y < .6) | (np.hypot(x - px, (y - .68) * .8) < .085))[..., None], cor(["#1a1420", "#c8283a", "#f4e6d0", "#2a4ab0"][rnd.integers(4)]), c)
                if rnd.random() < .35:
                    c = np.where(((y > .80) & (np.abs(x - .5) < .36) & (np.sin(x * 60) > -.6))[..., None], cor("#ffffff"), c)
                img = np.where(dentro[..., None], c, img)
        return np.clip(img, 0, 1), np.ones(u.shape)
    return f


def moldura(f, l, a, fundo, borda, g=6, raio=0):
    f.retangulo(0, 0, l, a, borda)
    f.retangulo(g, g, l - 2 * g, a - 2 * g, fundo, .1, raio)


def marquise(f, nome, linhas, l=640, a=256):
    """Painel de cinema: letras pretas soltas em trilhos sobre fundo branco."""
    f.lugar(nome, l, a)
    f.retangulo(0, 0, l, a, "#f4f1ea")
    total = sum(p for _, p in linhas)
    y = 8
    for i, (t, p) in enumerate(linhas):
        h = (a - 16) * p / total
        f.retangulo(0, y + h - 3, l, 3, "#8f8c88", .1)
        f.texto(t, l / 2 + (i % 2) * 6 - 3, y + h / 2 - 2, l - 40, h * .66, "#17120f", .012, junto=1.16)
        y += h


def folha_da_rua():
    f = Folha()
    marquise(f, "marquise1", [("AUDITIONS", 1.5), ("TODAY", 1.5), ("BRING YOUR", 1), ("OWN STAR", 1)])
    marquise(f, "marquise2", [("NOW PLAYING", 1.1), ("THE LAST WAVE", 1.4), ("AND THE MAN", 1), ("WHO RAN  WEST", 1)])
    marquise(f, "marquise3", [("CALIFORNIA", 1.7), ("END OF THE ROAD", 1.1), ("TICKETS  9 99", 1)])
    f.lugar("estacionar", 128, 192)
    moldura(f, 128, 192, "#f2f4ef", "#1f8a4a", 0)
    f.retangulo(5, 5, 118, 182, "#1f8a4a", .2, 12), f.retangulo(9, 9, 110, 174, "#f2f4ef", .3, 9)
    for i, t in enumerate(("PARALLEL", "PARKING", "ONLY")):
        f.texto(t, 64, 38 + i * 34, 96, 22, "#1f8a4a", .02)
    f.texto("<   >", 64, 154, 88, 26, "#1f8a4a", .04)

    fachadas = [
        ("SOUVENIRS", "#ffffff", "#c81e2c"), ("SUNNY DONUTS", "#fff2d8", "#e8468c"), ("STAR WIGS", "#1b1230", "#ff9ad0"), ("VINYL PARADISE", "#121214", "#f4c21a"),
        ("LUCKY PAWN", "#e8b81a", "#18181c"), ("STAR MAPS & TOURS", "#1f4fb0", "#ffffff"), ("PALM COFFEE", "#1d5a3a", "#f4ead0"), ("NEON JEANS", "#2a2f6a", "#7af0ff"),
        ("HOTEL MIRADOR", "#5a1420", "#f4d890"), ("BOOKS & COMICS", "#e2562a", "#fff6e0"), ("1 HOUR PHOTO", "#f4f4f0", "#1a3fae"), ("COLD DRINKS  ICE", "#e4f2f8", "#1473b8"),
    ]
    for t, fundo, letra in fachadas:
        f.lugar(t, 512, 72)
        f.retangulo(0, 0, 512, 72, fundo)
        f.retangulo(0, 3, 512, 3, letra, .1), f.retangulo(0, 66, 512, 3, letra, .1)
        f.texto(t, 256, 36, 430, 38, letra, .03, junto=1.08)

    f.lugar("cavalete1", 160, 224)
    f.retangulo(0, 0, 160, 224, "#f2dc1a")
    f.texto("Star", 80, 42, 120, 34, "#1aa0b8", .03, inclina=.3), f.retangulo(0, 78, 160, 58, "#7a35c8", .1)
    f.texto("HOMES", 80, 107, 136, 32, "#ffffff", .03), f.texto("Tour $12", 80, 172, 128, 30, "#1aa0b8", .03, inclina=.3)
    f.lugar("cavalete2", 160, 224)
    f.retangulo(0, 0, 160, 224, "#fbf6ea")
    f.texto("2 FOR 1", 80, 44, 130, 34, "#d8242c", .04), f.texto("T SHIRTS", 80, 100, 130, 26, "#16161a", .02), f.texto("TODAY ONLY", 80, 140, 130, 18, "#16161a", .02)
    f.retangulo(20, 164, 120, 36, "#d8242c", .1), f.texto("INSIDE", 80, 182, 90, 20, "#ffffff", .02)
    f.lugar("cavalete3", 160, 224)
    f.retangulo(0, 0, 160, 224, "#20242c")
    f.texto("FRESH", 80, 46, 120, 30, "#ff9ac8", .03), f.texto("DONUTS", 80, 90, 132, 32, "#ffe08a", .03), f.texto("HOT NOW", 80, 176, 124, 28, "#ffffff", .03)

    f.lugar("postais", 256, 224), f.pintar(postais(6, 5, 1))
    f.lugar("postais2", 256, 224), f.pintar(postais(5, 4, 2))
    f.lugar("revistas", 256, 224), f.pintar(postais(8, 3, 5))
    f.lugar("jornal", 128, 112)
    f.retangulo(0, 0, 128, 112, "#ecebe4"), f.texto("COAST NEWS", 64, 14, 116, 13, "#111111", .02), f.retangulo(8, 26, 70, 48, "#7a7f8a", .1)
    f.pintar(lambda u, v: (cor("#55555a"), ((np.floor(v * 56) % 2 == 0) & (((u > .66) & (v < .76)) | (v < .30)) & (u > .06) & (u < .94)) * .7))
    f.lugar("aluga", 128, 112)
    f.retangulo(0, 0, 128, 112, "#d8242c"), f.texto("FOR RENT", 64, 40, 108, 22, "#ffffff", .03), f.texto("555 0199", 64, 78, 90, 16, "#ffffff", .01)
    for nome, t, l in (("rua1", "SUNSTONE BLVD", 256), ("rua2", "COMET AVE", 192), ("rua3", "PALMERA ST", 192), ("rua4", "ORANGE WAY", 192), ("linha", "99  BEACH", 256)):
        f.lugar(nome, l, 48)
        preto = nome == "linha"
        f.retangulo(0, 0, l, 48, "#0e0e10" if preto else "#0f5a8a")
        f.texto(t, l / 2, 24, l - 30, 25, "#ffb020" if preto else "#ffffff", .015)
    f.lugar("propaganda", 640, 128)
    f.retangulo(0, 0, 640, 128, "#0f8fb0"), f.retangulo(0, 88, 640, 40, "#f2c21a", .1)
    f.texto("BIG SUR COLA", 330, 44, 470, 50, "#ffffff", .05, inclina=.25), f.texto("TASTE THE WAVE", 330, 108, 330, 22, "#b3182a", .03)
    f.lugar("cartaz1", 160, 240)
    f.retangulo(0, 0, 160, 240, "#e8632a"), f.texto("THE LAST", 80, 170, 130, 22, "#fff2c8", .03), f.texto("WAVE", 80, 204, 130, 34, "#fff2c8", .05)
    f.pintar(lambda u, v: (cor("#ffd84a"), (np.hypot(u - .5, (v - .66) * 1.5) < .26) & (np.sin(v * 90) > -.6 * (v > .62) - .1)))
    f.lugar("cartaz2", 160, 240)
    f.retangulo(0, 0, 160, 240, "#1a2a6a"), f.texto("RUN", 80, 40, 130, 44, "#7af0ff", .06), f.texto("WEST", 80, 92, 130, 44, "#ff7ab0", .06)
    f.pintar(lambda u, v: (cor("#0a0c1c"), (v < .30 + .16 * np.abs(np.sin(u * 5 + 1)) + .05 * np.sin(u * 23))))
    f.lugar("cartaz3", 160, 240)
    f.retangulo(0, 0, 160, 240, "#f4ead2"), f.texto("NO EXIT", 80, 40, 130, 26, "#b3182a", .04), f.texto("ON FRIDAYS", 80, 74, 130, 18, "#17120f", .02)
    f.pintar(lambda u, v: (cor("#b3182a"), (np.abs(u - .5) < .28 * (1 - np.abs(v - .32) / .26)) & (np.abs(v - .32) < .26)))
    f.lugar("pare", 96, 96)
    f.retangulo(0, 0, 96, 96, "#c8202a"), f.texto("STOP", 48, 48, 80, 30, "#ffffff", .03)
    f.lugar("sentido", 192, 64)
    f.retangulo(0, 0, 192, 64, "#101012"), f.texto("ONE WAY  >", 96, 32, 170, 26, "#ffffff", .03)
    f.lugar("aberto", 96, 48)
    f.retangulo(0, 0, 96, 48, "#141420"), f.texto("OPEN", 48, 24, 80, 26, "#ff4a5a", .02)
    img = f.fechar()
    u, v = malha_uv(LARG, ALT)
    return img * desgaste(u * 4, v * 2, .07)
