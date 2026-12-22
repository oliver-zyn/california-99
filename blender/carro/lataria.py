"""Carroceria de qualquer carro da fase: uma casca lisa por estações, com para-lamas e cabine cortados."""
import bpy
import numpy as np

import malha as m


class Forma:
    """Curvas ao longo do carro (Z). Cada uma é uma lista de chaves (z, valor)."""

    def __init__(self, largura, topo, ombro, fundo, cintura=None, chanfro=0.055, quadrada=0.0):
        self.largura, self.topo, self.ombro, self.fundo = map(m.curva, (largura, topo, ombro, fundo))
        self.cintura = m.curva(cintura) if cintura else (lambda z: self.ombro(z) - 0.14)
        self.de, self.ate = largura[0][0], largura[-1][0]
        self.chanfro, self.quadrada = chanfro, quadrada

    def meia_secao(self, z, divide):
        l, t, o, f, c = (float(k(z)) for k in (self.largura, self.topo, self.ombro, self.fundo, self.cintura))
        q = self.quadrada
        pontos = [
            [0, t], [0.36 * l, t - 0.003], [(0.66 + 0.06 * q) * l, t - 0.4 * (t - o) * 0.35 - 0.004], [(0.85 + 0.05 * q) * l, o + (t - o) * 0.3 + 0.008],
            [(0.955 + 0.02 * q) * l, o - 0.018], [0.995 * l, c + 0.035], [l, c - 0.02], [0.985 * l, (c + f) / 2],
            [0.972 * l, f + 0.09], [0.94 * l, f + 0.015], [0.86 * l, f],
            # Sem estes dois, o vão comprido do fundo puxa a curva e dobra a beirada para cima.
            [0.7 * l, f], [0.46 * l, f], [0, f],
        ]
        return m.suave(pontos, divide)

    def casca(self, estacoes=72, divide=(2, 2, 3, 4, 4, 3, 3, 3, 3, 2, 1, 1, 1), ponta=4):
        """Anel fechado em cada estação; nas pontas o anel encolhe e arredonda a quina."""
        q = self.chanfro
        zs = [(z, 0.0) for z in np.linspace(self.de + q, self.ate - q, estacoes)]
        arco = [(1 - np.cos(a), 1 - np.sin(a)) for a in np.linspace(0, np.pi / 2, ponta + 1)[1:]]
        # recuo do anel e distância até a ponta
        tras = [(self.de + q * r, q * s) for s, r in arco][::-1]
        frente = [(self.ate - q * r, q * s) for s, r in arco]
        aneis = []
        for z, recuo in [*tras, *zs, *frente]:
            meia = self.meia_secao(np.clip(z, self.de + 1e-4, self.ate - 1e-4), list(divide))
            anel = np.concatenate([meia, (meia * [-1, 1])[-2:0:-1]])
            if recuo:
                alto, baixo, lado = anel[:, 1].max(), anel[:, 1].min(), anel[:, 0].max()
                meio = (alto + baixo) / 2
                anel = np.stack([anel[:, 0] * (lado - recuo) / lado, meio + (anel[:, 1] - meio) * (1 - 2 * recuo / (alto - baixo))], 1)
            aneis.append(np.column_stack([anel, np.full(len(anel), z)]))
        # O anel vai do topo para a esquerda (+X) e desce: visto da frente, é horário.
        return m.grade(aneis[::-1], "pintura", True, (True, True))


def cilindro_do_eixo(z, y, raio, por_dentro, por_fora, n=40, mat="escuro"):
    """Vão da roda: deitado em X, de `por_dentro` a `por_fora`."""
    a = np.arange(n) / n * 2 * np.pi
    aro = np.stack([y + raio * np.sin(a), z + raio * np.cos(a)], 1)
    aneis = [[[x, *p] for p in aro] for x in (por_dentro, por_fora)]
    return m.grade(aneis, mat, True, (True, True), 60)


def prisma(contorno_de_cima, contorno_de_baixo, y0, y1, mat, lisa=40):
    """Volume entre dois contornos em planta (x, z), em sentido anti-horário visto de cima."""
    baixo = [[x, y0, z] for x, z in contorno_de_baixo]
    cima = [[x, y1, z] for x, z in contorno_de_cima]
    return m.grade([baixo, cima], mat, True, (True, True), lisa)


def fechar_direito(ob):
    """Confere que o volume é fechado e olha para fora: o corte depende disso."""
    import bmesh
    b = bmesh.new()
    b.from_mesh(ob.data)
    bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    if b.calc_volume(signed=True) < 0:
        bmesh.ops.reverse_faces(b, faces=b.faces)
    b.to_mesh(ob.data)
    b.free()
    return ob


def cortada(nome, casca, cortes, materiais):
    normais = m.normais_da_grade(casca.v, casca.f)
    ob = fechar_direito(m.objeto(nome, [casca], materiais))
    # A normal da grade aponta para fora ou para dentro conforme o sentido dos anéis: acerta pelo centro.
    centro = casca.v.mean(0)
    if ((casca.v - centro) * normais).sum() < 0:
        normais = -normais
    volumes = [fechar_direito(m.objeto(f"corte{i}", [c], materiais)) for i, c in enumerate(cortes)]
    m.cortar(ob, volumes)
    m.alisar_como(ob, (casca.v, casca.f, normais), "pintura")
    return ob


def uv_de_cima(ob, meia_largura, de, ate):
    """A tinta é projetada de cima: faixa e fresta de porta caem no lugar também nas laterais."""
    me = ob.data
    uv = me.uv_layers.get("uv") or me.uv_layers.new(name="uv")
    co = np.empty(len(me.vertices) * 3, "f4")
    me.vertices.foreach_get("co", co)
    co = m.do_blender(co.reshape(-1, 3))
    idx = np.empty(len(me.loops), "i4")
    me.loops.foreach_get("vertex_index", idx)
    p = co[idx]
    saida = np.stack([0.5 - p[:, 0] / (2 * meia_largura), (p[:, 2] - de) / (ate - de)], 1).astype("f4")
    uv.uv.foreach_set("vector", saida.ravel())


def juntar(nome, objetos):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objetos:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objetos[0]
    bpy.ops.object.join()
    objetos[0].name = objetos[0].data.name = nome
    return objetos[0]


def barriga(ob, material="escuro"):
    """Por baixo não há tinta: a face virada para o chão é preta."""
    me = ob.data
    nomes = [x.name for x in me.materials]
    if material not in nomes:
        me.materials.append(bpy.data.materials[material])
        nomes.append(material)
    for p in me.polygons:
        if nomes[p.material_index] == "pintura" and p.normal.z < -.75:
            p.material_index = nomes.index(material)
