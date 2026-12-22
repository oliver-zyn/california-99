"""Fotos das vitrines: cada vão de loja é montado em 3D, iluminado e fotografado de frente, numa folha só.

O jogo mostra a foto atrás do vidro. A folha fica guardada na pasta temporária e só é refeita quando este arquivo muda.
"""
import tempfile
from pathlib import Path

import bpy
import cartazes
import numpy as np
from mathutils import Matrix, Vector
from obra import Obra, cor, giro, malha_uv, rampa, ruido

COLUNAS, LINHAS = 5, 5
LARG, ALT = 408, 324
FOLHA = (COLUNAS * LARG, LINHAS * ALT)
#: Vão fotografado, em metros: comprimento e altura.
VAO = (3.1, 2.45)
FUNDO = -1.3
GENTE = Path(__file__).parents[2] / "public" / "modelos" / "calcada" / "gente"

PRETO_E_BRANCO = ["#0c0c10", "#0c0c10", "#17171d", "#e9e7e2", "#e9e7e2", "#8a8a92"]
VIVAS = ["#e0202c", "#12a08a", "#c8f02a", "#f0308a", "#1f58d8", "#f0b01c", "#7a2fc0", "#f07a20", "#38c4e8"]

TEMAS = {
    "roupa": 4, "vestidos": 3, "jeans": 2, "perucas": 2, "discos": 2, "rosquinhas": 2, "bebidas": 2, "livros": 2, "saguao": 2, "lembrancas": 2, "fotos": 1, "penhor": 1,
}
NOMES = [f"{t}_{i}" for t, n in TEMAS.items() for i in range(n)]
assert len(NOMES) <= COLUNAS * LINHAS


def lugar(nome):
    """Canto da foto na folha, em UV: (u0, v0, u1, v1)."""
    k = NOMES.index(nome)
    i, j = k % COLUNAS, k // COLUNAS
    f = 1.5
    return ((i * LARG + f) / FOLHA[0], (j * ALT + f) / FOLHA[1], ((i + 1) * LARG - f) / FOLHA[0], ((j + 1) * ALT - f) / FOLHA[1])


class Loja:
    def __init__(self, semente):
        self.r = np.random.default_rng(semente)
        self.o = Obra("vitrine", False)
        self.luz = []

    def tom(self, vivas=.4):
        lista = VIVAS if self.r.random() < vivas else PRETO_E_BRANCO
        return lista[self.r.integers(len(lista))]

    def roupa(self, x, topo, z, tom, vira=0.0, tipo=None):
        """Peça no cabide, com dobras. `vira` em graus: 0 é de frente para o vidro."""
        r = self.r
        tipo = tipo or ["camisa", "vestido", "casaco", "regata"][r.integers(4)]
        alto, perfil = {
            "camisa": (.68, [(0, .10), (.05, .24), (.16, .29), (.36, .20), (1, .22)]), "vestido": (1.12, [(0, .10), (.05, .18), (.22, .16), (.38, .13), (1, .33)]),
            "casaco": (.98, [(0, .10), (.05, .25), (.18, .30), (.4, .23), (1, .27)]), "regata": (.62, [(0, .07), (.08, .13), (.3, .18), (1, .19)]),
        }[tipo]
        alto *= r.uniform(.9, 1.12)
        nv, nu = 14, 17
        fase, ondas, fundo = r.uniform(0, 6.3), r.uniform(9, 17), r.uniform(.014, .034)
        g = giro(y=vira)
        linhas, cores = [], []
        base, outra = cor(tom), cor(self.tom(.5))
        estampa = r.integers(5)
        for i in range(nv):
            t = i / (nv - 1)
            w = np.interp(t, *zip(*perfil))
            linha, tons = [], []
            for j in range(nu):
                s = j / (nu - 1) * 2 - 1
                dobra = fundo * (.35 + t) * (np.sin(s * ondas + fase + t * 1.6) + .5 * np.sin(s * ondas * 2.3 + fase * 2))
                p = np.array([.05 * (1 - s * s) + dobra, -t * alto, s * w])
                linha.append(g @ p + [x, topo, z])
                c = base
                if estampa == 1 and int(t * 13) % 2:
                    c = outra
                elif estampa == 2 and abs(s) < .16:
                    c = outra
                elif estampa == 3 and .28 < t < .5 and abs(s) < .6:
                    c = outra
                tons.append(c * (.8 + .2 * np.cos(s * ondas + fase)))
            linhas.append(linha)
            cores.append(tons)
        linhas, cores = np.array(linhas), np.array(cores)
        for i in range(nv - 1):
            for j in range(nu - 1):
                q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                self.o.face([linhas[a] for a in q], [cores[a] for a in q])
        self.o.cano([g @ np.array(p) + [x, topo, z] for p in ((0, -.03, -.2), (0, .03, 0), (0, -.03, .2))], .008, "#c8c8d0", "metal", n=5)
        self.o.cano([[x, topo + .02, z], [x, topo + .12, z]], .006, "#c8c8d0", "metal", n=4)

    def arara(self, x, topo, z0, z1, vivas=.4, passo=.07):
        self.o.cano([(x, topo + .12, z0), (x, topo + .12, z1)], .016, "#d8d8e0", "metal", n=8)
        z = z0 + .1
        while z < z1 - .08:
            self.roupa(x, topo, z, self.tom(vivas), self.r.uniform(62, 82) * (1 if self.r.random() < .9 else .3))
            z += self.r.uniform(.8, 1.5) * passo

    def estante(self, ys, por_coisa, x=FUNDO + .22, tom="#d8d4dc", z0=.06, z1=None):
        z1 = z1 or VAO[0] - .06
        for y in ys:
            self.o.caixa((x, y, (z0 + z1) / 2), (.2, .014, (z1 - z0) / 2), tom)
            z = z0 + self.r.uniform(.05, .15)
            while z < z1 - .08:
                z += por_coisa(x + self.r.uniform(-.05, .08), y + .014, z)

    def texto(self, t, y, z, alt, tom, x=.0, inclina=0.0):
        cu = bpy.data.curves.new("t", "FONT")
        cu.font, cu.body, cu.size, cu.shear = cartazes.fonte(), t, alt * 1.38, inclina
        cu.align_x, cu.offset, cu.space_character = "CENTER", .010, 1.12
        ob = bpy.data.objects.new("t", cu)
        bpy.context.scene.collection.objects.link(ob)
        ob.rotation_euler = (np.pi / 2, 0, np.pi / 2)
        ob.location = (x - .05, -z, y)
        ob.data.materials.append(chapado(tom))

    def boneco(self, nome, x, z, vira, branco=.55, tinta=None):
        """Manequim: a gente da rua, sem cor na pele, com os braços baixos."""
        antes = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(GENTE / f"{nome}.glb"))
        novos = [o for o in bpy.data.objects if o not in antes]
        for o in novos:
            if o.type == "ARMATURE":
                for osso, s in (("braco_E", -1), ("braco_D", 1)):
                    b = o.pose.bones.get(osso)
                    if not b:
                        continue
                    m = b.matrix.copy()
                    eixo = Vector((0, 1, 0)) if abs((o.matrix_world @ b.head).x) > .05 else Vector((1, 0, 0))
                    p = b.head.copy()
                    b.matrix = Matrix.Translation(p) @ Matrix.Rotation(np.radians(self.r.uniform(18, 34)) * s * -1, 4, o.matrix_world.to_3x3().inverted() @ eixo) @ Matrix.Translation(-p) @ m
            for mat in [s.material for s in o.material_slots if s.material]:
                nos, liga = mat.node_tree.nodes, mat.node_tree.links
                bsdf = next(n for n in nos if n.type == "BSDF_PRINCIPLED")
                tex = next((n for n in nos if n.type == "TEX_IMAGE"), None)
                attr = nos.new("ShaderNodeVertexColor")
                sep = nos.new("ShaderNodeSeparateColor")
                liga.new(attr.outputs["Color"], sep.inputs[0])
                pele = nos.new("ShaderNodeMath")
                pele.operation = "MULTIPLY"
                liga.new(sep.outputs[1], pele.inputs[0]), liga.new(sep.outputs[2], pele.inputs[1])
                if not tex:
                    continue
                veste = nos.new("ShaderNodeMixRGB")
                veste.blend_type = "MULTIPLY"
                liga.new(sep.outputs[0], veste.inputs[0]), liga.new(tex.outputs["Color"], veste.inputs[1])
                veste.inputs[2].default_value = (*cartazes._linear(tinta or self.tom(.35))[:3], 1)
                fim = nos.new("ShaderNodeMixRGB")
                liga.new(pele.outputs[0], fim.inputs[0]), liga.new(veste.outputs[0], fim.inputs[1])
                fim.inputs[2].default_value = (branco, branco * .93, branco * .87, 1)
                liga.new(fim.outputs[0], bsdf.inputs["Base Color"])
        raiz = [o for o in novos if o.parent is None]
        for o in raiz:
            o.rotation_mode = "XYZ"
            o.rotation_euler = (0, 0, np.radians(90 + vira))
            o.location = (x, -z, .5)
            o.scale = [q * .97 for q in o.scale]


def chapado(tom, forca=1.0):
    m = bpy.data.materials.new("chapado")
    nos, liga = m.node_tree.nodes, m.node_tree.links
    e = nos.new("ShaderNodeEmission")
    e.inputs[0].default_value = cartazes._linear(tom)
    e.inputs[1].default_value = forca
    liga.new(e.outputs[0], next(n for n in nos if n.type == "OUTPUT_MATERIAL").inputs[0])
    return m


def pintado(nome, aspereza, metal=0.0):
    m = bpy.data.materials.new(nome)
    nos, liga = m.node_tree.nodes, m.node_tree.links
    b = next(n for n in nos if n.type == "BSDF_PRINCIPLED")
    c = nos.new("ShaderNodeVertexColor")
    c.layer_name = "cor"
    liga.new(c.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value = aspereza, metal
    return m


# ---------------------------------------------------------------- o que cada loja mostra

def _garrafa(l):
    tons = ["#c8202a", "#1f8a4a", "#e8a020", "#1a4ab0", "#e8e8f0", "#101014", "#38c4e8"]

    def f(x, y, z):
        k, c, e = l.r.uniform(.75, 1.25), tons[l.r.integers(7)], l.r.uniform(.8, 1.3)
        if l.r.random() < .12:
            return .12
        l.o.torno([(.042 * e, 0), (.042 * e, .19 * k), (.018, .27 * k), (.018, .33 * k)], (x, y, z), c, "brilho", n=10)
        l.o.torno([(.044 * e, .06 * k), (.044 * e, .15 * k)], (x, y, z), l.tom(.6), n=10)
        return .095 * e
    return f


def _livro(l):
    def f(x, y, z):
        if l.r.random() < .06:
            return .22
        e, h = l.r.uniform(.012, .034), l.r.uniform(.17, .31)
        if l.r.random() < .12:
            l.o.caixa((x + .06, y + h / 2, z + .11), (.012, h / 2, .1), l.tom(.75), g=giro(z=-9))
            return .24
        l.o.caixa((x, y + h / 2, z + e), (.09, h / 2, e * .94), l.tom(.6), g=giro(x=l.r.choice([0, 0, 0, 9, -7])))
        return 2 * e
    return f


def _disco(l):
    def f(x, y, z):
        a = l.r.uniform(.13, .17)
        g = giro(z=-14, y=l.r.uniform(-8, 8))
        l.o.caixa((x, y + a, z + a), (.006, a, a), l.tom(.6), g=g)
        l.o.torno([(a * .62, 0), (a * .62, .01)], np.array([x, y + a, z + a]) + g @ [.012, 0, 0], l.tom(.7), n=20, g=g @ giro(z=-90), tampas=True)
        return 2 * a + l.r.uniform(.01, .07)
    return f


def _peruca(l):
    tons = ["#f2d060", "#e0463a", "#ff8ad0", "#5ad0ff", "#20120c", "#9a5ae0", "#f4f0f0", "#101014"]

    def f(x, y, z):
        c, k = tons[l.r.integers(8)], l.r.uniform(.8, 1.7)
        g = giro(y=l.r.uniform(-35, 35))
        l.o.torno([(.055, 0), (.04, .07), (.07, .14), (.078, .22), (.05, .30), (.005, .32)], (x + .03, y, z), "#e9e0da", n=14, g=g)
        n = 26
        a = np.arange(n) * 2 * np.pi / n
        mecha = 1 + .10 * np.sin(a * 13 + l.r.uniform(0, 6))
        linhas = []
        for rr, h in ((.105 + .03 * k, .26 - .17 * k), (.115, .18), (.108, .27), (.075, .345), (.01, .37)):
            linhas.append([(x - .012 + rr * np.sin(t) * m, y + h, z + rr * np.cos(t) * m) for t, m in zip(a, mecha)])
        l.o.grade(linhas, [cor(c) * q for q in (.55, .8, 1, 1.1, 1.1)], "brilho")
        return l.r.uniform(.27, .4)
    return f


def _rosquinha(l):
    def f(x, y, z):
        c = ["#f2589c", "#4a2a14", "#f6e6c0", "#7ad0e0", "#e8c21c"][l.r.integers(5)]
        g = giro(z=l.r.uniform(-62, -38), y=l.r.uniform(-14, 14))
        e = l.r.uniform(.85, 1.15)
        l.o.torno([(.04 * e, 0), (.10 * e, 0), (.122 * e, .035), (.10 * e, .07), (.045 * e, .064), (.03 * e, .032)], (x, y + .10, z + .1), [cor("#c98a45")] * 2 + [cor(c)] * 4, "brilho", n=18, g=g)
        return l.r.uniform(.2, .26)
    return f


def _lembranca(l):
    def f(x, y, z):
        t = l.r.integers(5)
        c = l.tom(.8)
        if t == 0:  # caneca
            l.o.torno([(.05, 0), (.052, .12), (.044, .12), (.042, .02)], (x, y, z + .05), c, "brilho", n=14)
            return .15
        if t == 1:  # estatueta com estrela
            l.o.caixa((x, y + .03, z + .05), (.05, .03, .05), "#17171d")
            l.o.torno([(.03, .06), (.014, .16), (.036, .24), (.02, .29), (.026, .33), (.002, .37)], (x, y, z + .05), "#e8b83c", "metal", n=12)
            return .15
        if t == 2:  # boné
            l.o.torno([(.095, 0), (.10, .05), (.07, .10), (.01, .12)], (x, y, z + .1), c, n=14)
            l.o.caixa((x + .11, y + .008, z + .1), (.05, .006, .07), c)
            return .25
        if t == 3:  # quadro
            l.o.caixa((x, y + .14, z + .11), (.01, .14, .11), "#c89038", g=giro(z=-10))
            l.o.caixa((x + .014, y + .14, z + .11), (.006, .115, .088), c, g=giro(z=-10))
            return .27
        l.o.caixa((x, y + .07, z + .05), (.05, .07, .045), c)  # caixa
        return .12
    return f


def roupa(l, i):
    l.arara(FUNDO + .25, 2.32, .05, VAO[0] - .05, .35)
    l.arara(FUNDO + .45, 1.38, .05, VAO[0] - .05, .5)
    for z in np.arange(.45, VAO[0] - .2, .95):
        l.boneco(["moca_jeans", "rapaz", "moca_saia", "executivo", "skatista"][l.r.integers(5)], -.42 + l.r.uniform(-.1, .1), z + l.r.uniform(-.12, .12), l.r.uniform(-40, 40))
    l.texto(["SALE", "NEW IN", "50% OFF", "2 FOR 1"][i], 2.08, VAO[0] * [.5, .3, .7, .5][i], .24, ["#ffffff", "#ff3a6a", "#fff04a", "#ffffff"][i])


def vestidos(l, i):
    for z in np.arange(.2, VAO[0] - .1, .36):
        l.roupa(FUNDO + .16, 2.36, z, l.tom(.55), l.r.uniform(-14, 14), "vestido")
    for z in (.42, 1.2, 1.98, 2.72):
        l.boneco("moca_vestido", -.45 + l.r.uniform(-.08, .08), z, l.r.uniform(-32, 32), tinta=["#0c0c10", "#0c0c10", "#e8e6e0", "#c8182c", "#12a08a"][l.r.integers(5)])


def jeans(l, i):
    l.estante((1.0, 1.32, 1.64, 1.96, 2.28), lambda x, y, z: (l.o.caixa((x + .05, y + .06, z + .16), (.13, l.r.uniform(.04, .07), .15), ["#1c2a58", "#2f4a8a", "#5a78b0", "#12141c"][l.r.integers(4)]), .33)[1], tom="#6a4a30")
    for z in (.55, 1.55, 2.55):
        l.boneco(["rapaz", "moca_jeans", "skatista"][int(z)], -.5, z, l.r.uniform(-30, 30), tinta=["#f0f0f0", "#c8f02a", "#101014"][int(z)])
    l.texto("DENIM", 2.5, VAO[0] / 2, .20, "#7af0ff")


def perucas(l, i):
    l.estante((.72, 1.22, 1.72, 2.22), _peruca(l), tom="#e8dff0")
    l.estante((.62,), _peruca(l), x=-.38, tom="#201828")


def discos(l, i):
    l.estante((1.12, 1.52, 1.92, 2.32), _disco(l), tom="#2a1a12")
    l.o.caixa((-.55, .86, VAO[0] / 2), (.36, .10, VAO[0] / 2 - .1), "#3a2418")
    z = .15
    while z < VAO[0] - .15:
        l.o.caixa((-.55, 1.06, z), (.30, .15, .008), l.tom(.6), g=giro(x=l.r.uniform(8, 22)))
        z += l.r.uniform(.035, .06)


def rosquinhas(l, i):
    l.estante((.62, .98, 1.34), _rosquinha(l), x=-.42, tom="#f4f0f4")
    l.estante((.80, 1.16, 1.60, 1.96), _rosquinha(l), x=-.86, tom="#f4f0f4")
    l.texto(["HOT NOW", "FRESH"][i], 2.42, VAO[0] / 2, .26, "#ff4a9a", FUNDO + .15, .2)


def bebidas(l, i):
    l.estante((.62, 1.02, 1.42, 1.82, 2.22), _garrafa(l), x=-.80, tom="#d8e8f0")
    l.o.caixa((FUNDO + .03, 1.7, VAO[0] / 2), (.01, 1.1, VAO[0] / 2), "#8ac8e8")
    l.texto(["ICE COLD", "SODA"][i], 2.58, VAO[0] / 2, .16, "#e8202c")


def livros(l, i):
    l.estante((.62, .98, 1.34, 1.70, 2.06, 2.42), _livro(l), tom="#5a3a22")
    l.estante((.86,), _livro(l), x=-.42, tom="#5a3a22")


def saguao(l, i):
    l.o.caixa((FUNDO + .06, 1.7, VAO[0] / 2), (.03, .85, .8), "#7a1a24")
    l.o.caixa((FUNDO + .10, 1.75, VAO[0] / 2), (.02, .55, .48), "#e0b050")
    l.o.caixa((FUNDO + .13, 1.75, VAO[0] / 2), (.01, .48, .41), ["#24507a", "#a84a1c"][i])
    for z in (.45, VAO[0] - .45):
        l.o.torno([(.15, .5), (.2, .84), (.17, .94)], (-.5, 0, z), "#c89a34", "metal", n=18)
        for k in range(18):
            a, s = k * 2.4, l.r.uniform(.7, 1.2)
            l.o.cano([(-.5, .9, z), (-.5 + .14 * np.cos(a), .9 + .55 * s, z + .14 * np.sin(a)), (-.5 + .42 * np.cos(a), .9 + .75 * s, z + .42 * np.sin(a))], [.014, .034, .003], "#2f6a2a", n=4)
    l.boneco("executivo", -.8, VAO[0] / 2 + .1, 15, .7, "#17171d")


def lembrancas(l, i):
    l.estante((.62, .98, 1.38, 1.78), _lembranca(l), x=-.72, tom="#e0dce4")
    for z in np.arange(.25, VAO[0] - .1, .42):
        l.roupa(FUNDO + .12, 2.72, z, l.tom(.75), l.r.uniform(-8, 8), "camisa")
    l.texto("CALIFORNIA", 2.52, VAO[0] / 2, .19, ["#ffe04a", "#ffffff"][i])


def fotos(l, i):
    for y in (.95, 1.55, 2.2):
        z = .1
        while z < VAO[0] - .4:
            a = l.r.uniform(.3, .55)
            l.o.placa((FUNDO + .15 + l.r.uniform(0, .3), y, z + a / 2), a, l.r.uniform(.36, .56), ["postais", "postais2", "revistas", "cartaz1", "cartaz2", "cartaz3"][l.r.integers(6)], mat="cartaz")
            z += a + .05
    l.estante((.6,), _lembranca(l), x=-.35)


def penhor(l, i):
    l.estante((.62, 1.06, 1.5, 1.94), _lembranca(l), x=-.66, tom="#3a2a20")
    for z in (.5, 1.5, 2.5):  # violões pendurados
        for y, e in ((2.42, .15), (2.22, .19)):
            l.o.torno([(e, 0), (e, .07)], (FUNDO + .5, y, z), ["#b8541c", "#101014", "#c8202a"][int(z)], "brilho", n=22, g=giro(z=-90), tampas=True)
        l.o.caixa((FUNDO + .58, 2.70, z), (.014, .2, .028), "#2a1a10")
    l.texto("CASH", .74, VAO[0] / 2, .17, "#ffe04a")


# ---------------------------------------------------------------- foto

def fotografar(nome, k, saida):
    antes = bpy.context.window.scene
    cena = bpy.data.scenes.new(nome)
    bpy.context.window.scene = cena
    objetos = set(bpy.data.objects)
    tema, i = nome.rsplit("_", 1)
    l = Loja(100 + k)
    parede = cor(["#3a3440", "#6a2430", "#22384a", "#8a8078", "#1c1a22", "#5a4a68"][l.r.integers(6)])
    c = VAO[0] / 2
    l.o.caixa((FUNDO - .02, 1.6, c), (.02, 1.6, c + .4), parede)
    l.o.caixa((FUNDO / 2, .46, c), (-FUNDO / 2 + .1, .04, c + .4), "#4a3a30")
    for z in (-.02, VAO[0] + .02):
        l.o.caixa((FUNDO / 2, 1.6, z), (-FUNDO / 2, 1.6, .02), parede * .8)
    globals()[tema](l, int(i))
    mats = {"liso": pintado("p", .8), "brilho": pintado("b", .25), "metal": pintado("m", .25, .8)}
    if any(f[0] == "cartaz" for f in l.o.faces):
        mats["cartaz"] = bpy.data.materials["cartaz_da_foto"]
    l.o.objeto(mats)
    r = np.random.default_rng(k)
    for z in (.55, 1.55, 2.55):  # focos do teto
        d = bpy.data.lights.new("foco", "SPOT")
        d.energy, d.spot_size, d.spot_blend, d.shadow_soft_size = r.uniform(60, 190), 1.35, .5, .05
        d.color = (1, r.uniform(.78, .95), r.uniform(.55, .9))
        ob = bpy.data.objects.new("foco", d)
        cena.collection.objects.link(ob)
        ob.location = (-.12, -z, 3.1)
        ob.rotation_euler = (Vector((-.75, -z + r.uniform(-.3, .3), 1.2)) - ob.location).to_track_quat("-Z", "Y").to_euler()
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cena.collection.objects.link(cam)
    cena.camera = cam
    longe = 5.0
    cam.location = (longe, -c, 1.62 + .10)
    cam.rotation_euler = (np.pi / 2, 0, np.pi / 2)
    cam.data.sensor_width = 36
    cam.data.lens = 36 * longe / VAO[0] * 1.1
    cena.world = bpy.data.worlds.new("w")
    cena.world.node_tree.nodes["Background"].inputs[0].default_value = (.35, .4, .6, 1)
    cena.world.node_tree.nodes["Background"].inputs[1].default_value = .22
    cena.render.engine = "CYCLES"
    cena.cycles.samples, cena.cycles.use_denoising, cena.cycles.max_bounces = 28, True, 3
    cena.view_settings.view_transform = "Standard"
    cena.render.resolution_x, cena.render.resolution_y = LARG, ALT
    cena.render.filepath = str(saida)
    bpy.ops.render.render(write_still=True, scene=cena.name)
    bpy.context.window.scene = antes
    for ob in [o for o in bpy.data.objects if o not in objetos]:
        bpy.data.objects.remove(ob)
    bpy.data.scenes.remove(cena)


def ler(arq):
    im = bpy.data.images.load(str(arq))
    l, a = im.size
    px = np.empty(l * a * 4, "f4")
    im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    return px.reshape(a, l, 4)[..., :3].astype(float)


def reflexo(k):
    """Rua refletida no vidro: palmeiras, prédios e céu em faixas claras e tortas."""
    u, v = malha_uv(LARG, ALT)
    p = np.stack([u * 3 + k * 5.1, v * .7, u * 0], -1)
    torto = u + .10 * v + .03 * (ruido(p, 1, 3) - .5)
    faixas = ruido(np.stack([torto * 9 + k * 3.3, v * .35, u * 0], -1), 1, k + 5)
    img = np.ones((ALT, LARG, 3)) * cor("#c4ccf0") * (rampa(faixas, .50, .78) * (.2 + .8 * v))[..., None] * .34
    for q in range(2):
        x = (.2 + .31 * q + k * .137) % 1
        img *= 1 - rampa(np.abs(torto - x), .016, .009)[..., None] * .8
    return img


def gravar(img, arq):
    alt, larg = img.shape[:2]
    px = np.ones((alt, larg, 4), "f4")
    px[..., :3] = np.clip(img, 0, 1)
    im = bpy.data.images.new("foto", larg, alt)
    im.pixels.foreach_set(px.ravel())
    im.filepath_raw, im.file_format = str(arq), "PNG"
    im.save()
    bpy.data.images.remove(im)


def folha(cartaz, refazer=False):
    """Imagem com todas as vitrines, linha 0 embaixo. `cartaz`: a folha de cartazes, para os pôsteres da loja de fotos."""
    aqui = Path(__file__).resolve()
    # Dentro da cópia do projeto e fora do git: leva um minuto para desenhar.
    guardada = aqui.parents[2] / "node_modules" / ".cache" / "vitrines.png"
    fontes = [aqui, aqui.with_name("cartazes.py"), *GENTE.glob("*.glb")]
    if not refazer and guardada.exists() and guardada.stat().st_mtime > max(f.stat().st_mtime for f in fontes):
        return ler(guardada)
    guardada.parent.mkdir(parents=True, exist_ok=True)
    img = np.zeros((FOLHA[1], FOLHA[0], 3))
    m = bpy.data.materials.new("cartaz_da_foto")
    m.use_fake_user = True
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    # O Cycles só lê do disco.
    with tempfile.TemporaryDirectory() as pasta:
        solta = Path(pasta) / "cartazes.png"
        gravar(cartaz, solta)
        tex.image = bpy.data.images.load(str(solta))
        m.node_tree.links.new(tex.outputs[0], next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"])
        for k, nome in enumerate(NOMES):
            arq = Path(pasta) / f"{nome}.png"
            fotografar(nome, k, arq)
            foto = np.clip(ler(arq), 0, 1)
            # Mais contraste que a foto: preto fechado entre as peças e claros estourados pelo foco.
            foto = np.clip(foto * (.45 + 1.0 * foto) * 1.25, 0, 1)
            i, j = k % COLUNAS, k // COLUNAS
            img[j * ALT:(j + 1) * ALT, i * LARG:(i + 1) * LARG] = np.clip(foto + reflexo(k), 0, 1)
    gravar(img, guardada)
    return img
