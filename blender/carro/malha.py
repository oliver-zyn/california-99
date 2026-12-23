"""Contas de malha comuns aos carros. Medidas em metros nos eixos do jogo: X esquerda, Y cima, Z frente."""
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def para_blender(v):
    v = np.asarray(v, float)
    return np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)


def do_blender(v):
    v = np.asarray(v, float)
    return np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)


def curva(chaves):
    """Função suave que passa pelas chaves (x, y), sem passar do ponto entre elas."""
    x, y = np.array(chaves, float).T
    h = np.diff(x)
    d = np.diff(y) / h
    m = np.zeros_like(y)
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(x) - 1):
        if d[i - 1] * d[i] > 0:
            a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (a + b) / (a / d[i - 1] + b / d[i])

    def f(q):
        q = np.clip(np.asarray(q, float), x[0], x[-1])
        i = np.clip(np.searchsorted(x, q) - 1, 0, len(h) - 1)
        t = (q - x[i]) / h[i]
        return ((1 + 2 * t) * (1 - t) ** 2 * y[i] + t * (1 - t) ** 2 * h[i] * m[i]
                + t * t * (3 - 2 * t) * y[i + 1] + t * t * (t - 1) * h[i] * m[i + 1])
    return f


def suave(pontos, por_vao, fechada=False):
    """Catmull-Rom pelos pontos. `por_vao`: quantos segmentos em cada vão (número ou lista)."""
    p = np.asarray(pontos, float)
    n = len(p)
    vaos = n if fechada else n - 1
    if np.isscalar(por_vao):
        por_vao = [por_vao] * vaos
    saida = []
    for i in range(vaos):
        pega = (lambda k: p[k % n]) if fechada else (lambda k: p[min(max(k, 0), n - 1)])
        a, b, c, d = pega(i - 1), pega(i), pega(i + 1), pega(i + 2)
        for t in np.arange(por_vao[i]) / por_vao[i]:
            saida.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * (b - c) + d - a) * t ** 3))
    if not fechada:
        saida.append(p[-1])
    return np.array(saida)


class Peca:
    """Vértices, faces e um material. `lisa` alisa a sombra até o ângulo dado, em graus."""

    def __init__(self, v, f, material, lisa=35):
        self.v, self.f, self.material, self.lisa = np.asarray(v, float), [list(map(int, x)) for x in f], material, lisa

    def mover(self, x=0, y=0, z=0):
        self.v = self.v + [x, y, z]
        return self

    def girar(self, eixo, graus):
        a = np.radians(graus)
        c, s = np.cos(a), np.sin(a)
        i, j = {"x": (1, 2), "y": (2, 0), "z": (0, 1)}[eixo]
        v = self.v.copy()
        v[:, i], v[:, j] = self.v[:, i] * c - self.v[:, j] * s, self.v[:, i] * s + self.v[:, j] * c
        self.v = v
        return self

    def espelhar(self):
        return Peca(self.v * [-1, 1, 1], [f[::-1] for f in self.f], self.material, self.lisa)


def dos_dois_lados(*pecas):
    return [q for p in pecas for q in (p, p.espelhar())]


def grade(linhas, material, fecha_volta=False, tampas=(False, False), lisa=40):
    """Liga anéis de pontos do mesmo tamanho. A face olha para fora com o anel no sentido certo."""
    linhas = [np.asarray(x, float) for x in linhas]
    n = len(linhas[0])
    v = np.concatenate(linhas)
    f = []
    for i in range(len(linhas) - 1):
        for j in range(n if fecha_volta else n - 1):
            k = (j + 1) % n
            f.append([i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j])
    if tampas[0]:
        f.append(list(range(n))[::-1])
    if tampas[1]:
        f.append([(len(linhas) - 1) * n + j for j in range(n)])
    return Peca(v, f, material, lisa)


def caixa(l, a, c, x=0, y=0, z=0, material="preto", quina=0.0, seg=2):
    """Largura (X), altura (Y), comprimento (Z), centrada, com a quina arredondada."""
    if not quina:
        v = [[sx * l / 2, sy * a / 2, sz * c / 2] for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
        f = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]
        return Peca(v, f, material, 20).mover(x, y, z)
    q = min(quina, l / 2.01, a / 2.01, c / 2.01)
    aneis = []
    for lado, passos in ((-1, range(seg + 1)), (1, range(seg, -1, -1))):
        for k in passos:
            t = k / seg * np.pi / 2
            recua, sai = q * (1 - np.sin(t)), q * (1 - np.cos(t))
            zz = lado * (c / 2 - sai)
            aneis.append([[px, py, zz] for px, py in retangulo(l - 2 * recua, a - 2 * recua, max(q - recua, 1e-4), seg)])
    return grade(aneis, material, True, (True, True), 50).mover(x, y, z)


def retangulo(l, a, raio, seg=3):
    """Contorno de cantos redondos em XY, no sentido anti-horário visto de +Z."""
    raio = min(raio, l / 2, a / 2)
    p = []
    for k, (cx, cy) in enumerate(((l / 2 - raio, a / 2 - raio), (-l / 2 + raio, a / 2 - raio), (-l / 2 + raio, -a / 2 + raio), (l / 2 - raio, -a / 2 + raio))):
        for t in np.linspace(k * np.pi / 2, (k + 1) * np.pi / 2, seg + 1):
            p.append([cx + raio * np.cos(t), cy + raio * np.sin(t)])
    return np.array(p)


def tubo(caminho, secao, material, fechado=False, cima=(0, 1, 0), lisa=50):
    """Passa a seção (lista de pontos lado, cima) ao longo do caminho."""
    c = np.asarray(caminho, float)
    n = len(c)
    secao = np.asarray(secao, float)
    aneis = []
    for i in range(n):
        a = c[(i - 1) % n] if fechado else c[max(i - 1, 0)]
        b = c[(i + 1) % n] if fechado else c[min(i + 1, n - 1)]
        t = (b - a) / np.linalg.norm(b - a)
        lado = np.cross(np.asarray(cima, float), t)
        lado /= np.linalg.norm(lado)
        alto = np.cross(t, lado)
        aneis.append(c[i] + secao[:, :1] * lado + secao[:, 1:] * alto)
    if fechado:
        aneis.append(aneis[0])
    return grade(aneis, material, True, (not fechado, not fechado), lisa)


def circulo(raio, n=10):
    a = np.arange(n) / n * 2 * np.pi
    return np.stack([np.cos(a), np.sin(a)], 1) * raio


def torno(perfil, material, n=32, lisa=40):
    """Gira o perfil (raio, x) em volta do eixo X, como roda e farol."""
    aneis = []
    for a in np.arange(n) / n * 2 * np.pi:
        aneis.append([[x, r * np.cos(a), r * np.sin(a)] for r, x in perfil])
    aneis.append(aneis[0])
    return grade(aneis, material, lisa=lisa)


# ---------------------------------------------------------------- objetos do Blender

def objeto(nome, pecas, materiais):
    """Junta peças num objeto, com um material por nome e a sombra lisa só entre faces parecidas."""
    v, f, m, lisas = [], [], [], []
    nomes = []
    base = 0
    for p in pecas:
        if p.material not in nomes:
            nomes.append(p.material)
        v.append(p.v)
        f += [[i + base for i in face] for face in p.f]
        m += [nomes.index(p.material)] * len(p.f)
        lisas += [p.lisa] * len(p.f)
        base += len(p.v)
    me = bpy.data.meshes.new(nome)
    me.from_pydata(para_blender(np.concatenate(v)).tolist(), [], f)
    for n in nomes:
        me.materials.append(materiais[n])
    me.polygons.foreach_set("material_index", m)
    me.polygons.foreach_set("use_smooth", [True] * len(f))
    marcar_quinas(me, lisas)
    ob = bpy.data.objects.new(nome, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def marcar_quinas(me, lisas):
    normais = [p.normal.copy() for p in me.polygons]
    faces = {}
    for p in me.polygons:
        for k in p.edge_keys:
            faces.setdefault(k, []).append(p.index)
    for e in me.edges:
        fs = faces.get(tuple(sorted(e.vertices)), [])
        limite = min((lisas[i] for i in fs), default=0) if hasattr(lisas, "__len__") else lisas
        e.use_edge_sharp = bool(len(fs) != 2 or normais[fs[0]].angle(normais[fs[1]], 0) > np.radians(limite))


def cortar(ob, cortes):
    """Tira do objeto cada volume. A face nova fica com o material do corte."""
    for c in cortes:
        mod = ob.modifiers.new("corte", "BOOLEAN")
        mod.operation, mod.solver, mod.object = "DIFFERENCE", "EXACT", c
        mod.material_mode = "TRANSFER"
    malha = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    ob.modifiers.clear()
    ob.data = malha
    for c in cortes:
        bpy.data.objects.remove(c)
    return ob


def alisar_como(ob, original, material):
    """Depois do corte, a lataria mantém a sombra da forma inteira: nenhuma mancha em volta do para-lama."""
    v, f, n = original
    vb = [Vector(x) for x in para_blender(v)]
    nb = para_blender(n)
    arvore = BVHTree.FromPolygons(vb, f)
    me = ob.data
    normais = np.zeros((len(me.loops), 3))
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    for p in me.polygons:
        da_lataria = me.materials[p.material_index].name == material
        for li in p.loop_indices:
            if not da_lataria:
                normais[li] = p.normal
                continue
            co = me.vertices[me.loops[li].vertex_index].co
            onde, fn, i, _ = arvore.find_nearest(co)
            # Na borda de uma tampa vale o lado para onde a face olha.
            if fn.dot(p.normal) < 0.5:
                normais[li] = p.normal
                continue
            d = np.array([(vb[k] - onde).length for k in f[i]]) + 1e-5
            w = 1 / d ** 2
            normais[li] = (nb[f[i]] * w[:, None]).sum(0) / w.sum()
    normais /= np.linalg.norm(normais, axis=1, keepdims=True) + 1e-9
    me.normals_split_custom_set([Vector(x) for x in normais])


def normais_da_grade(v, f):
    v = np.asarray(v, float)
    n = np.zeros_like(v)
    for face in f:
        if len(face) > 4:
            continue
        a, b, c = v[face[0]], v[face[1]], v[face[-1]]
        k = np.cross(b - a, c - a)
        for i in face:
            n[i] += k
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)


def material(nome, cor, aspereza=0.5, metal=0.0, imagem=None, alfa=1.0, emite=None):
    m = bpy.data.materials.new(nome)
    m.use_backface_culling = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    c = [x if x <= 0.04045 * 0 else (x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in cor]
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Roughness"].default_value = aspereza
    b.inputs["Metallic"].default_value = metal
    b.inputs["Alpha"].default_value = alfa
    if alfa < 1:
        m.surface_render_method = "BLENDED"
        m.use_backface_culling = False
    if emite:
        b.inputs["Emission Color"].default_value = (*emite, 1)
        b.inputs["Emission Strength"].default_value = 1
    if imagem is not None:
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = imagem
        m.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    return m


def imagem(nome, px):
    """Imagem a partir de uma matriz (altura, largura, 3), linha 0 embaixo, valores de tela."""
    a, l = px.shape[:2]
    img = bpy.data.images.new(nome, l, a)
    cheia = np.ones((a, l, 4), "f4")
    cheia[..., :3] = np.clip(px, 0, 1)
    img.pixels.foreach_set(cheia.ravel())
    img.pack()
    return img


def exportar(caminho, qualidade=88):
    bpy.ops.export_scene.gltf(
        filepath=str(caminho), export_format="GLB", export_yup=True, export_animations=False, export_apply=True,
        export_image_format="JPEG", export_jpeg_quality=qualidade, export_tangents=False, export_vertex_color="ACTIVE", export_extras=True)
