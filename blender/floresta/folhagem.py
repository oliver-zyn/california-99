"""Desenha os tufos de folha, os galhos da copa e a parede de copas ao longe, com transparência, para public/modelos/floresta/.

    blender --background --factory-startup --python blender/floresta/folhagem.py [-- tufo copa galho parede]
"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np

SAIDA = Path(__file__).resolve().parents[2] / "public" / "modelos" / "floresta"


def cor(hexa):
    return [(int(hexa[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)] + [1]


def material(nome, base, ponta, varia=0.35):
    """Do verde de baixo ao da ponta, com um pouco de acaso por ramo. A luz atravessa a folha."""
    m = bpy.data.materials.new(nome)
    n, l = m.node_tree.nodes, m.node_tree.links
    b = next(x for x in n if x.type == "BSDF_PRINCIPLED")
    atr = n.new("ShaderNodeVertexColor")
    atr.layer_name = "tom"
    mix = n.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    a_in = [s for s in mix.inputs if s.type == "RGBA"]
    a_in[0].default_value, a_in[1].default_value = cor(base), cor(ponta)
    l.new(atr.outputs["Color"], mix.inputs[0])
    l.new(next(s for s in mix.outputs if s.type == "RGBA"), b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.75
    b.inputs["Transmission Weight"].default_value = 0.0
    b.inputs["Subsurface Weight"].default_value = 0.0
    return m


class Folhas:
    """Junta folhas finas numa malha só, com um tom por vértice."""

    def __init__(self, semente):
        self.r = np.random.default_rng(semente)
        self.v, self.f, self.t = [], [], []

    def lamina(self, a, b, larg, tom0, tom1, lado=None):
        d = b - a
        lado = np.cross(d, self.r.normal(size=3)) if lado is None else lado
        lado = lado / max(np.linalg.norm(lado), 1e-9) * larg
        k = len(self.v)
        self.v += [a - lado * .5, a + lado * .5, a + d * .55 + lado * .6, b, a + d * .55 - lado * .6]
        self.t += [tom0, tom0, (tom0 + tom1) / 2, tom1, (tom0 + tom1) / 2]
        self.f.append([k, k + 1, k + 2, k + 3, k + 4])

    def ramo(self, base, direcao, comp, folhas, folha, cai, tom, larg=0.004):
        """Haste que se curva para baixo com folhinhas dos dois lados."""
        p, d = np.array(base, float), direcao / np.linalg.norm(direcao)
        passos = folhas
        lado = np.cross(d, [0, 0, 1.0]) + self.r.normal(size=3) * 0.25
        lado /= np.linalg.norm(lado)
        for i in range(passos):
            t = i / passos
            q = p + d * comp / passos
            self.lamina(p, q, larg * (1.3 - t), tom * 0.5, tom * 0.6)
            tam = folha * (0.35 + 1.1 * math.sin(math.pi * min(1, 0.12 + t * 0.92)))
            for s in (1, -1):
                f = d * 0.75 + lado * s * 0.9 + self.r.normal(size=3) * 0.16
                f /= np.linalg.norm(f)
                self.lamina(p, p + f * tam, tam * 0.22, tom * (0.45 + 0.3 * t), min(1, tom * (0.8 + 0.5 * t)))
            d = d + np.array([0, 0, -cai / passos * (0.4 + t)]) + self.r.normal(size=3) * 0.02
            d /= np.linalg.norm(d)
            p = q

    def objeto(self, mat):
        me = bpy.data.meshes.new("folhas")
        me.from_pydata([list(map(float, x)) for x in self.v], [], self.f)
        c = me.color_attributes.new("tom", "FLOAT_COLOR", "POINT")
        t = np.clip(np.array(self.t), 0, 1)
        c.data.foreach_set("color", np.stack([t, t, t, np.ones_like(t)], 1).astype("f4").ravel())
        me.materials.append(mat)
        ob = bpy.data.objects.new("folhas", me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def cena(larg, alt, escala, centro, ambiente=0.55, sol=3.6, giro=(38, 18, 0)):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.samples = 48
    s.cycles.use_denoising = False
    s.render.film_transparent = True
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = larg, alt, 100
    s.view_settings.view_transform = "Standard"
    s.world = bpy.data.worlds.new("mundo")
    fundo = next(n for n in s.world.node_tree.nodes if n.type == "BACKGROUND")
    fundo.inputs[0].default_value = (0.72, 0.85, 1, 1)
    fundo.inputs[1].default_value = ambiente
    luz = bpy.data.objects.new("sol", bpy.data.lights.new("sol", "SUN"))
    luz.data.energy = sol
    luz.data.angle = 0.05
    luz.rotation_euler = [math.radians(g) for g in giro]
    cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = escala
    cam.location = (centro[0], -20, centro[1])
    cam.rotation_euler = (math.pi / 2, 0, 0)
    for o in (luz, cam):
        s.collection.objects.link(o)
    s.camera = cam


def gravar(nome):
    s = bpy.context.scene
    s.render.image_settings.file_format = "WEBP"
    s.render.image_settings.color_mode = "RGBA"
    s.render.image_settings.quality = 84
    s.render.filepath = str(SAIDA / f"{nome}.webp")
    bpy.ops.render.render(write_still=True)


def tufo():
    """Leque de ramos finos: a moita é feita de uns vinte destes."""
    f = Folhas(3)
    for i in range(92):
        a = f.r.uniform(-1.05, 1.05)
        comp = 0.98 * (1 - 0.30 * abs(a)) * f.r.uniform(0.62, 1.0)
        d = np.array([math.sin(a), f.r.uniform(-0.35, 0.35), math.cos(a)])
        f.ramo([f.r.uniform(-0.05, 0.05), f.r.uniform(-0.1, 0.1), 0], d, comp, 34, 0.044, f.r.uniform(0.1, 0.55), f.r.uniform(0.55, 1.0))
    f.objeto(material("tufo", "#0c2410", "#8cc06a"))
    cena(512, 512, 1.24, (0, 0.6), 0.8, 3.4)
    gravar("tufo")


def copa():
    """Quatro tufos redondos de copa, num atlas de 2 por 2: folha miúda, miolo escuro e borda irregular."""
    f = Folhas(21)
    for quadro in range(4):
        cx, cz = 0.5 + quadro % 2, 0.5 + quadro // 2
        # Vários caroços fazem o contorno de nuvem.
        carocos = [(0.0, -0.03, 0.27)] + [(0.25 * math.cos(a + quadro), 0.22 * math.sin(a + quadro) - 0.02, f.r.uniform(0.11, 0.17)) for a in np.arange(7) * 0.9]
        for px, pz, raio in carocos:
            for _ in range(int(1100 * raio)):
                n = f.r.normal(size=3)
                n /= np.linalg.norm(n)
                n[1] = -abs(n[1])
                base = np.array([cx + px, 0, cz + pz]) + n * raio * [0.62, 1, 0.62]
                alto = 0.5 + 0.5 * n[2]
                # De frente, o ramo se deita de lado: apontado para a câmera ele sumiria.
                volta = f.r.uniform(0, 2 * math.pi)
                d = n * [1, 0.2, 1] + np.array([math.cos(volta), -0.25, math.sin(volta) + 0.15]) * (0.25 + 0.9 * -n[1])
                tom = (0.22 + 0.78 * alto) * (0.55 + 0.45 * -n[1]) * f.r.uniform(0.65, 1.15)
                f.ramo(base, d, raio * f.r.uniform(0.34, 0.6), 7, 0.021, f.r.uniform(0.2, 0.9), min(1, tom), 0.002)
    f.objeto(material("copa", "#0a201f", "#9fcdb0"))
    cena(1024, 1024, 2.0, (1, 1), 0.75, 3.0, (30, 14, 0))
    gravar("copa")


def galho():
    """Quatro galhos de conífera vistos de cima, com o cabo embaixo, num atlas de 2 por 2: haste, ramos de lado e folha miúda.

    Os dois de baixo são cheios; os de cima, mais ralos, deixam ver a madeira.
    """
    f = Folhas(47)
    madeira = Folhas(48)
    for quadro in range(4):
        x0, z0 = quadro % 2 + 0.5, quadro // 2 + 0.03
        ralo = quadro // 2
        torto = f.r.uniform(-0.05, 0.05)
        eixo = lambda t: np.array([x0 + torto * math.sin(t * 4), -0.12 * math.sin(t * 2.6), z0 + 0.85 * t])
        for i in range(24):
            madeira.lamina(eixo(i / 24), eixo((i + 1.2) / 24), 0.017 * (1.15 - i / 24), 0.9, 0.9, lado=np.array([1.0, 0, 0]))
        lados = 19 if ralo else 25
        for i in range(lados):
            t = 0.06 + 0.92 * i / lados
            for s in (1, -1):
                if f.r.random() < (0.2 if ralo else 0.06):
                    continue
                largo = 0.43 * math.sin(math.pi * min(1, 0.2 + t * 0.78)) ** 0.8 * f.r.uniform(0.66, 1.06)
                abre = f.r.uniform(0.75, 1.15) - 0.45 * t
                d = np.array([s * math.sin(abre), 0, math.cos(abre)])
                p, passos = eixo(t), 9
                fundo = f.r.uniform(-0.05, 0.1)
                for k in range(passos):
                    u = k / passos
                    q = p + d * largo / passos
                    madeira.lamina(p, q, 0.005 * (1.3 - u), 0.7, 0.7, lado=np.array([d[2], 0, -d[0]]))
                    # Raminhos curtos dos dois lados, mais claros na ponta e no alto da nervura.
                    for v in (1, -1):
                        a = math.atan2(d[0], d[2]) + v * f.r.uniform(0.5, 1.15)
                        r = np.array([math.sin(a), f.r.uniform(-0.55, 0.15), math.cos(a)])
                        tom = (0.1 + 0.8 * u ** 1.3 + 0.15 * t) * f.r.uniform(0.55, 1.25)
                        f.ramo(p + np.array([0, fundo + f.r.uniform(-0.05, 0.05), 0]), r, 0.115 * (1.25 - 0.7 * u) * f.r.uniform(0.7, 1.2), 7, 0.021, f.r.uniform(-0.2, 0.4), min(1, tom), 0.0016)
                    d = d + np.array([0, 0, 0.05]) + f.r.normal(size=3) * 0.05
                    d /= np.linalg.norm(d)
                    p = q
    f.objeto(material("galho", "#06181a", "#b4dcaa"))
    madeira.objeto(material("madeira", "#1a0f08", "#6b4526"))
    cena(1024, 1024, 2.0, (1, 1), 0.7, 3.4, (52, 26, 0))
    gravar("galho")


def parede():
    """Copas ao longe, com frestas por onde se vê o céu. Repete na horizontal: cada ramo perto da borda aparece dos dois lados."""
    f = Folhas(9)
    larg = 8.0
    for fundo in range(1, 5):
        for i in range(400):
            x, z = f.r.uniform(0, larg), f.r.uniform(-0.6, 4.0)
            a = f.r.uniform(0, 2 * math.pi)
            tom = f.r.uniform(0.35, 1.0) * (0.35 + 0.16 * fundo)
            d = np.array([math.cos(a), -0.35, 0.8 * math.sin(a)])
            semente = int(f.r.integers(1 << 30))
            for dx in (0, larg) if x < 1 else (0, -larg) if x > larg - 1 else (0,):
                f.r, antes = np.random.default_rng(semente), f.r
                f.ramo([x + dx, 6 - fundo * 1.4, z], d, 0.6, 14, 0.1, 0.8, tom, 0.01)
                f.r = antes
    f.objeto(material("parede", "#04100f", "#4f9488"))
    cena(1024, 512, larg, (larg / 2, 2), 0.7, 3.2)
    gravar("parede")


if __name__ == "__main__":
    pedidos = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for nome in pedidos or ["tufo", "copa", "galho", "parede"]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        {"tufo": tufo, "copa": copa, "galho": galho, "parede": parede}[nome]()
