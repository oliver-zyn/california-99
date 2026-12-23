"""Peças de malha em numpy: pesos, normais, oclusão e pintura de textura por posição no corpo."""
from dataclasses import dataclass, field

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from esqueleto import INDICE, OSSOS

N_OSSOS = len(OSSOS)


@dataclass
class Peca:
    nome: str
    v: np.ndarray
    faces: list
    uv: list  # por canto, na ordem de `faces`
    w: np.ndarray
    n: np.ndarray = None
    attr: dict = field(default_factory=dict)
    imagem: np.ndarray = None
    aspereza: float = 0.6
    metal: float = 0.0
    dupla: bool = False

    @property
    def triangulos(self):
        return sum(len(f) - 2 for f in self.faces)


def alta_no_cos(ang, sobe):
    """Quanto o cós sobe em cada direção (0 é a frente): inteiro dos lados e atrás, menos à frente."""
    return sobe * (1 - 0.4 * np.clip(np.cos(ang), 0, 1) ** 2)


def tris(faces):
    return np.array([(f[0], f[i], f[i + 1]) for f in faces for i in range(1, len(f) - 1)])


def tris_uv(faces, uv):
    saida, k = [], 0
    for f in faces:
        c = uv[k:k + len(f)]
        saida += [(c[0], c[i], c[i + 1]) for i in range(1, len(f) - 1)]
        k += len(f)
    return np.array(saida, float)


def normais(v, faces):
    t = tris(faces)
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, t[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def vizinhos(n, faces):
    a = np.concatenate([[(f[i], f[(i + 1) % len(f)]) for i in range(len(f))] for f in faces])
    a = np.unique(np.sort(a, 1), axis=0)
    return np.concatenate([a, a[:, ::-1]])


def suavizar(x, viz, vezes, forca=0.5):
    grau = np.maximum(np.bincount(viz[:, 0], minlength=len(x)), 1)
    grau = grau.reshape((-1,) + (1,) * (x.ndim - 1))
    for _ in range(vezes):
        s = np.zeros_like(x)
        np.add.at(s, viz[:, 0], x[viz[:, 1]])
        x = x * (1 - forca) + s / grau * forca
    return x


def limitar(w, n=4):
    """No máximo `n` ossos por vértice, somando 1."""
    w = np.where(w < 0.01, 0, w)
    np.put_along_axis(w, np.argsort(w, axis=1, kind="stable")[:, :-n], 0, axis=1)
    return w / np.maximum(w.sum(1, keepdims=True), 1e-9)


def so(osso, n):
    w = np.zeros((n, N_OSSOS))
    w[:, INDICE[osso]] = 1
    return w


def arvore(v, faces):
    return BVHTree.FromPolygons([Vector(p) for p in v], [list(map(int, f)) for f in faces])


def oclusao(v, n, bvh, raios=40, alcance=0.22, semente=1):
    r = np.random.default_rng(semente)
    d = r.normal(size=(raios, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    saida = np.ones(len(v))
    for i in range(len(v)):
        p = Vector(v[i] + n[i] * 0.004)
        s = np.where(d @ n[i] < 0, -1, 1)
        soma = tot = 0.0
        for k in range(raios):
            q = d[k] * s[k]
            peso = float(q @ n[i])
            tot += peso
            h = bvh.ray_cast(p, Vector(q), alcance)
            if h[0] is not None:
                soma += peso * (1 - h[3] / alcance)
        saida[i] = 1 - soma / tot
    return saida


def transferir(p, bvh, v, faces, valores):
    """Valores por vértice da malha (v, faces), interpolados no ponto dela mais perto de cada `p`."""
    saida = np.zeros((len(p),) + valores.shape[1:])
    for i, x in enumerate(p):
        q, _, f, _ = bvh.find_nearest(Vector(x))
        ids = faces[f]
        d = 1 / (np.linalg.norm(v[ids] - np.array(q), axis=1) + 1e-5) ** 2
        saida[i] = np.tensordot(d / d.sum(), valores[ids], 1)
    return saida


# ---------------------------------------------------------------- pintura

def rasterizar(peca, res, **attr):
    """Para cada ponto da textura: posição, normal e atributos do lugar do corpo que ele cobre."""
    larg, alt = res
    if peca.n is None:
        peca.n = normais(peca.v, peca.faces)
    canais = [peca.v, peca.n] + [np.asarray(a, float).reshape(len(peca.v), -1) for a in attr.values()]
    dados = np.concatenate(canais, 1)
    mapa = np.zeros((alt, larg, dados.shape[1]))
    cheio = np.zeros((alt, larg), bool)
    t = tris(peca.faces)
    u = tris_uv(peca.faces, peca.uv) * [larg, alt] - 0.5
    for ids, c in zip(t, u):
        x0, y0 = np.maximum(np.floor(c.min(0)).astype(int) - 1, 0)
        x1, y1 = np.minimum(np.ceil(c.max(0)).astype(int) + 2, [larg, alt])
        if x1 <= x0 or y1 <= y0:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
        (ax, ay), (bx, by), (cx, cy) = c
        det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(det) < 1e-9:
            continue
        l0 = ((by - cy) * (gx - cx) + (cx - bx) * (gy - cy)) / det
        l1 = ((cy - ay) * (gx - cx) + (ax - cx) * (gy - cy)) / det
        l2 = 1 - l0 - l1
        m = (l0 >= -0.02) & (l1 >= -0.02) & (l2 >= -0.02)
        b = np.stack([l0[m], l1[m], l2[m]], 1)
        mapa[gy[m], gx[m]] = b @ dados[ids]
        cheio[gy[m], gx[m]] = True
    saida, k = {}, 0
    for nome, c in zip(["p", "n", *attr], canais):
        saida[nome] = mapa[..., k:k + c.shape[1]]
        k += c.shape[1]
        if nome not in ("p", "n") and c.shape[1] == 1:
            saida[nome] = saida[nome][..., 0]
    return saida, cheio


def sangrar(img, cheio, passos=8):
    """Estende a cor para fora das ilhas, para a borda não puxar o fundo na redução da textura."""
    img, cheio = img.copy(), cheio.copy()
    media = img[cheio].mean(0)
    for _ in range(passos):
        soma, cont = np.zeros_like(img), np.zeros(cheio.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            c = np.roll(cheio, (dy, dx), (0, 1))
            soma += np.roll(img, (dy, dx), (0, 1)) * c[..., None]
            cont += c
        novo = ~cheio & (cont > 0)
        img[novo] = soma[novo] / cont[novo][:, None]
        cheio |= novo
    img[~cheio] = media
    return img


def ruido(p, escala, semente=0):
    """Ruído de valor suave em 3D, de 0 a 1."""
    q = np.asarray(p) * escala + 1000
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)

    def h(d):
        k = i + d
        x = (k[..., 0] * 374761393 + k[..., 1] * 668265263 + k[..., 2] * 2147483647 + semente * 974711) & 0xFFFFFFFF
        x = ((x ^ (x >> 13)) * 1274126177) & 0xFFFFFFFF
        return ((x ^ (x >> 16)) & 0xFFFF) / 65535.0

    r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                peso = (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]) * \
                       (f[..., 2] if dz else 1 - f[..., 2])
                r = r + peso * h(np.array([dx, dy, dz]))
    return r


def rampa(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def misturar(img, cor, m):
    m = np.asarray(m)[..., None]
    return img * (1 - m) + np.asarray(cor, float) * m


def cor(hexa):
    return np.array([int(hexa[i:i + 2], 16) / 255 for i in (1, 3, 5)])


# ---------------------------------------------------------------- grades

def grade(linhas, colunas, fechada=True, inverter=False):
    """Faces e UV de uma grade `linhas` x `colunas`; fechada dá a volta nas colunas."""
    faces, uv = [], []
    ult = colunas if fechada else colunas - 1
    for i in range(linhas - 1):
        for j in range(ult):
            a, b = i * colunas + j, i * colunas + (j + 1) % colunas
            f = [a, b, b + colunas, a + colunas]
            u0, u1 = j / ult, (j + 1) / ult
            v0, v1 = 1 - i / (linhas - 1), 1 - (i + 1) / (linhas - 1)
            c = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
            if inverter:
                f, c = f[::-1], c[::-1]
            faces.append(f)
            uv += c
    return faces, uv
