"""Corpo, rosto, cabelo e chapéu, a partir da malha CC0 do MakeHuman guardada em base/corpo.npz."""
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

import malha as m
from esqueleto import INDICE, OSSOS, eixo_angulo, unit
from malha import Peca, cor, misturar, rampa, ruido

BASE = np.load(Path(__file__).parent / "base" / "corpo.npz")
ALVOS = list(BASE["alvos"])
TOPO = 1.785  # alto do crânio; o cabelo completa 1,80 m

PADRAO = {
    "caucasian-male-young": 0.6, "african-male-young": 0.2, "asian-male-young": 0.2,
    "universal-male-young-maxmuscle-minweight": 0.75, "universal-male-young-averagemuscle-minweight": 0.25,
    "male-young-maxmuscle-minweight-idealproportions": 0.65, "torso-vshape-incr": 0.2, "stomach-tone-incr": 0.7,
}


def _deformar(alvos):
    v = BASE["v"].astype(float)
    for nome, k in alvos.items():
        i = ALVOS.index(nome)
        v[BASE[f"alvo_i{i}"].astype(int)] += BASE[f"alvo_d{i}"].astype(float) * k
    ids = np.unique(BASE["f_body"])
    chao, topo = v[ids, 1].min(), v[ids, 1].max()
    return (v - [0, chao, 0]) * TOPO / (topo - chao)


def juntas(v):
    return {n: v[i].mean(0) for n, i in zip(BASE["juntas"], BASE["vj"])}


def _pesos(faces):
    w = np.zeros((len(BASE["v"]), m.N_OSSOS))
    for k, n in enumerate(BASE["ossos_peso"]):
        w[:, INDICE[str(n)]] = BASE["w"][:, k]
    w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    # A base tem mais vértebras e clavículas que o nosso esqueleto: alarga a passagem entre os ossos que sobraram.
    largo = m.suavizar(w, m.vizinhos(len(w), faces), 10)
    tronco = sum(w[:, INDICE[n]] for n in ("quadril", "coluna", "peito", "pescoco", "ombro_E", "ombro_D"))
    mistura = m.suavizar(tronco[:, None], m.vizinhos(len(w), faces), 6)
    return w * (1 - mistura) + largo * mistura


def _fechar_mao(v, jt):
    """Dedos levemente dobrados: a mão é um osso só e precisa servir para correr, segurar e apoiar."""
    v = v.copy()
    for lado, l, sinal in ((0, "l", 1), (15, "r", -1)):
        punho = jt[f"{l}-hand"]
        palma = unit(np.cross(jt[f"{l}-finger-2-1"] - punho, jt[f"{l}-finger-5-1"] - punho)) * -sinal
        novo = v.copy()
        for d in range(5):
            js = [jt[f"{l}-finger-{d + 1}-{k}"] for k in (1, 2, 3)]
            eixo = np.cross(unit(js[2] - js[0]), -palma)
            graus = (6, 10, 14) if d == 0 else (13 + d * 2, 24 + d * 2, 20)
            r, o = np.eye(3), np.zeros(3)
            for k in range(3):
                g = eixo_angulo(eixo, np.radians(graus[k]))
                o = r @ (js[k] - g @ js[k]) + o
                r = r @ g
                peso = BASE["w_dedos"][:, lado + d * 3 + k].astype(float)[:, None]
                novo += peso * (v @ r.T + o - v)
        v = novo
    return v


def esqueleto():
    """Posição de cada osso. Sai de uma forma só, para os quatro terem exatamente o mesmo esqueleto."""
    v = _deformar(PADRAO)
    j = juntas(v)
    p = {
        "quadril": [0, j["l-upper-leg"][1] + 0.01, 0.0],
        "coluna": j["spine-3"], "peito": j["spine-2"], "pescoco": j["neck"], "cabeca": j["head"],
    }
    for lado, l, s in (("E", "l", 1), ("D", "r", -1)):
        p |= {
            f"ombro_{lado}": j[f"{l}-clavicle"], f"braco_{lado}": j[f"{l}-shoulder"],
            f"antebraco_{lado}": j[f"{l}-elbow"], f"mao_{lado}": j[f"{l}-hand"],
            f"coxa_{lado}": j[f"{l}-upper-leg"], f"canela_{lado}": j[f"{l}-knee"],
            f"pe_{lado}": j[f"{l}-ankle"], f"dedos_{lado}": j[f"{l}-foot-1"],
        }
        meio = (j[f"{l}-finger-2-1"] + j[f"{l}-finger-5-1"]) / 2
        dedos = unit(j[f"{l}-finger-3-1"] - j[f"{l}-hand"])
        polegar = unit(j[f"{l}-finger-2-1"] - j[f"{l}-finger-5-1"])
        palma = unit(np.cross(polegar, dedos)) * -s
        p[f"encaixe_mao_{lado}"] = meio + palma * 0.035
        p[f"_eixos_mao_{lado}"] = np.stack([unit(np.cross(polegar, dedos)), unit(np.cross(dedos, np.cross(
            polegar, dedos))), dedos], 1)
    p["encaixe_pes"] = [0, 0, 0]
    p = {n: np.asarray(x, float) for n, x in p.items()}
    for n in ("quadril", "coluna", "peito", "pescoco", "cabeca"):
        p[n][0] = 0
    return p


class Corpo:
    def __init__(self, alvos):
        self.v = _deformar(PADRAO | alvos)
        self.jt = juntas(self.v)
        self.v = _fechar_mao(self.v, self.jt)
        self.f = BASE["f_body"]
        self.uv = BASE["uv"][BASE["fuv_body"]].reshape(-1, 2).astype(float)
        self.w = _pesos(self.f)
        # A coxa não puxa a cintura: sem isto o cós sobe em bico quando a perna abre.
        yq = self.jt["l-upper-leg"][1]
        sai = rampa(self.v[:, 1], yq - 0.04, yq + 0.05)
        for l in "ED":
            k = INDICE[f"coxa_{l}"]
            self.w[:, INDICE["quadril"]] += self.w[:, k] * sai
            self.w[:, k] *= 1 - sai
        self.n = m.normais(self.v, self.f)
        self.bvh = m.arvore(self.v, self.f)
        self.olho = self.jt["l-eye"]
        self.centro = np.array([0, self.olho[1] + 0.03, self.jt["head"][2] - 0.002])

    def osso(self, nome):
        return self.w[:, INDICE[nome]]

    def _soma(self, *prefixos):
        return sum(self.w[:, i] for i, (n, _) in enumerate(OSSOS) if n.startswith(prefixos))


# ---------------------------------------------------------------- pele

# Altura do contorno do cabelo em relação aos olhos, por ângulo a partir da frente.
CONTORNO = ([0, 20, 38, 50, 60, 70, 79, 86, 94, 104, 114, 124, 140, 180],
            [.076, .078, .076, .060, .046, .010, -.022, .012, .034, .032, .004, -.040, -.066, -.074])


def angulo(c, p):
    return np.degrees(np.arctan2(p[..., 0], p[..., 2] - c.centro[2]))


def couro(c, p, folga=0.0):
    """1 dentro do contorno do cabelo, 0 fora, com borda macia."""
    limite = np.interp(np.abs(angulo(c, p)), *CONTORNO) + c.olho[1] + folga
    borda = (ruido(p, 260, 3) - 0.5) * 0.010
    return rampa(p[..., 1] - limite + borda, -0.004, 0.006)


def _escondidas(c):
    """Faces da cabeça que nenhuma direção de fora enxerga: dentro da boca, do nariz e atrás dos olhos."""
    olhos = np.concatenate([BASE["f_l_eye"], BASE["f_r_eye"]])
    todas = np.concatenate([c.f, olhos])
    bvh = m.arvore(c.v, todas)
    r = np.random.default_rng(4)
    d = r.normal(size=(140, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    fora = np.zeros(len(c.f), bool)
    cabeca = c.osso("cabeca")
    for i, f in enumerate(c.f):
        if cabeca[f].min() < 0.5:
            continue
        p, n = c.v[f].mean(0), unit(np.cross(c.v[f[2]] - c.v[f[0]], c.v[f[3]] - c.v[f[1]]))
        o = Vector(p + n * 0.002)
        fora[i] = all(q @ n < 0.05 or bvh.ray_cast(o, Vector(q), 0.4)[0] is not None for q in d)
    # Só tira pedaço grande: uma face solta marcada por engano viraria um furo no rosto.
    dono = np.arange(len(c.v))
    for _ in range(60):
        menor = dono.copy()
        for k in range(4):
            np.minimum.at(menor, c.f[fora].ravel(), np.repeat(dono[c.f[fora]].min(1), 4))
        if (menor == dono).all():
            break
        dono = menor
    grupo = dono[c.f[:, 0]]
    conta = np.bincount(grupo[fora], minlength=len(c.v))
    return fora & (conta[grupo] > 40)


def _reduzir(v, faces, uv, w, regioes):
    """Reduz por região. `regioes`: lista de (máscara de vértices, proporção)."""
    usados = np.unique(np.concatenate(faces))
    novo = -np.ones(len(v), int)
    novo[usados] = np.arange(len(usados))
    me = bpy.data.meshes.new("reduzir")
    me.from_pydata(v[usados].tolist(), [], [novo[f].tolist() for f in faces])
    me.uv_layers.new(name="uv").uv.foreach_set("vector", np.asarray(uv, "f4").ravel())
    ob = bpy.data.objects.new("reduzir", me)
    bpy.context.scene.collection.objects.link(ob)
    for k in range(w.shape[1]):
        g = ob.vertex_groups.new(name=str(k))
        for i in np.nonzero(w[usados, k] > 1e-4)[0]:
            g.add([int(i)], float(w[usados[i], k]), "REPLACE")
    marca = me.attributes.new("regiao", "INT", "POINT")
    r = np.zeros(len(usados), "i4")
    for k, (mask, _) in enumerate(regioes):
        r[mask[usados]] = k + 1
    marca.data.foreach_set("value", r)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    for k, (_, prop) in enumerate(regioes):
        r = np.zeros(len(me.vertices), "i4")
        me.attributes["regiao"].data.foreach_get("value", r)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_mode(type="VERT")
        bpy.ops.mesh.select_all(action="DESELECT")
        bpy.ops.object.mode_set(mode="OBJECT")
        me.vertices.foreach_set("select", r == k + 1)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.decimate(ratio=prop, use_symmetry=True, symmetry_axis="X")
        bpy.ops.object.mode_set(mode="OBJECT")
    v2 = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get("co", v2)
    v2 = v2.reshape(-1, 3)
    f2 = [list(p.vertices) for p in me.polygons]
    uv2 = np.zeros(len(me.loops) * 2)
    me.uv_layers[0].uv.foreach_get("vector", uv2)
    w2 = np.zeros((len(v2), w.shape[1]))
    for i, x in enumerate(me.vertices):
        for g in x.groups:
            w2[i, g.group] = g.weight
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return v2, f2, uv2.reshape(-1, 2), w2


def empacotar(peca, escala_por_canto=None):
    """Reorganiza as ilhas de UV para ocupar a textura toda."""
    uv = np.array(peca.uv, float)
    if escala_por_canto is not None:
        uv = uv * escala_por_canto[:, None]
    me = bpy.data.meshes.new("uv")
    me.from_pydata(peca.v.tolist(), [], [list(map(int, f)) for f in peca.faces])
    me.uv_layers.new(name="uv").uv.foreach_set("vector", uv.astype("f4").ravel())
    ob = bpy.data.objects.new("uv", me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=0.006)
    bpy.ops.object.mode_set(mode="OBJECT")
    saida = np.zeros(len(me.loops) * 2)
    me.uv_layers[0].uv.foreach_get("vector", saida)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    peca.uv = saida.reshape(-1, 2)


def pele(c, cos, tornozelo=None, pintar=None, res=1024):
    """Torso, braços e cabeça até a altura do `cos`; com `tornozelo` (de, até), também a canela que a calça mostra."""
    perna = c._soma("coxa", "canela", "pe_", "dedos")
    y = c.v[:, 1]
    braco = c._soma("braco", "antebraco", "mao")
    fica = ((y > cos - 0.055) & (perna < 0.6)) | (braco > 0.5)
    if tornozelo:
        fica |= (perna > 0.6) & (y > tornozelo[0]) & (y < tornozelo[1])
    faces_ok = fica[c.f].all(1) & ~_escondidas(c)
    cantos = np.repeat(faces_ok, 4)
    faces = c.f[faces_ok]

    viz = m.vizinhos(len(c.v), c.f)
    curva = m.suavizar(np.einsum("ij,ij->i", m.suavizar(c.v, viz, 8) - c.v, c.n), viz, 3)
    ao = np.ones(len(c.v))
    ids = np.unique(faces)
    ao[ids] = m.oclusao(c.v[ids], c.n[ids], c.bvh)

    cab = c.osso("cabeca") > 0.5
    mao = c._soma("mao") > 0.5
    v, f, uv, w = _reduzir(c.v, faces, c.uv[cantos], c.w,
                           [(cab, 0.27), (mao, 0.22), (~cab & ~mao, 0.62)])
    p = Peca("pele", v, f, uv, m.limitar(w), aspereza=0.52)
    p.n = m.transferir(v, c.bvh, c.v, c.f, c.n)
    p.n /= np.linalg.norm(p.n, axis=1, keepdims=True)
    encolhe = rampa(v[:, 1], cos - 0.006, cos - 0.026) * (v[:, 1] > cos - 0.10) * (np.abs(v[:, 0]) < 0.25)
    p.attr = {"ao": m.transferir(v, c.bvh, c.v, c.f, ao), "curva": m.transferir(v, c.bvh, c.v, c.f, curva)}
    rosto = np.concatenate([[v[i][1] > c.olho[1] - 0.14 and abs(v[i][0]) < 0.12 for i in q] for q in f])
    empacotar(p, np.where(rosto, 1.75, 1.0))
    mapa, cheio = m.rasterizar(p, (res, res), **p.attr)
    p.imagem = m.sangrar(np.clip(pintar(c, mapa), 0, 1), cheio)
    p.v = v - p.n * 0.017 * encolhe[:, None]  # some para dentro da calça
    return p


def olhos(c, iris):
    faces = np.concatenate([BASE["f_l_eye"], BASE["f_r_eye"]])
    faces = [f for f in faces if c.v[f].mean(0)[2] > c.olho[2] - 0.001]
    usados = np.unique(np.concatenate(faces))
    novo = {k: i for i, k in enumerate(usados)}
    v = c.v[usados]
    f = [[novo[k] for k in q] for q in faces]
    eixo = np.array([[c.olho[0] * (1 if x[0] > 0 else -1), *c.olho[1:]] for x in v])
    d = (v - eixo) / 0.0135
    uv = np.array([d[k, :2] * 0.5 + 0.5 for q in f for k in q])
    # Fundo da boca: um retângulo no preto da pupila, para não se ver através dos lábios entreabertos.
    perto = (np.abs(c.v[:13380, 0]) < 0.004) & (np.abs(c.v[:13380, 1] - c.olho[1] + 0.071) < 0.010)
    fundo = c.v[:13380][perto, 2].max() - 0.013
    x, y, k = 0.021, c.olho[1] - 0.071, len(v)
    v = np.concatenate([v, [[-x, y - .009, fundo - .004], [x, y - .009, fundo - .004], [x, y + .009, fundo - .004],
                            [-x, y + .009, fundo - .004]]])
    f.append([k, k + 1, k + 2, k + 3])
    uv = np.concatenate([uv, np.full((4, 2), 0.5)])
    p = Peca("olhos", v, f, np.clip(uv, 0, 1), m.so("cabeca", len(v)), aspereza=0.12)
    g = (np.stack(np.meshgrid(np.arange(128), np.arange(128)), -1) + 0.5) / 64 - 1
    r = np.linalg.norm(g, axis=-1)
    img = np.ones((128, 128, 3)) * cor("#d8d2ca")
    img = misturar(img, iris, rampa(r, 0.50, 0.44))
    img = misturar(img, iris * 0.35, rampa(np.abs(r - 0.47), 0.06, 0.02))
    img = misturar(img, [0.01, 0.01, 0.015], rampa(r, 0.23, 0.18))
    img = misturar(img, [1, 1, 1], rampa(np.hypot(g[..., 0] + 0.16, g[..., 1] - 0.2), 0.10, 0.06))
    p.imagem = img * (1 - 0.35 * rampa(g[..., 1], 0.15, 0.6))[..., None]
    return p


# ---------------------------------------------------------------- cabelo e chapéu

def _perfil(c, graus, extra=0.0):
    """Pontos (raio, altura) da cabeça numa direção, do alto até embaixo do queixo ou da nuca."""
    pts = []
    s, k = np.sin(np.radians(graus)), np.cos(np.radians(graus))
    for e in np.linspace(89, -62, 90):
        ce, se = np.cos(np.radians(e)), np.sin(np.radians(e))
        d = Vector((s * ce, se, k * ce))
        h = c.bvh.ray_cast(Vector(c.centro) + d * 0.4, -d, 0.4)
        if h[0] is not None:
            pts.append((np.hypot(h[0].x, h[0].z - c.centro[2]), h[0].y))
    pts = np.array(pts)
    pts[:, 1] = np.minimum.accumulate(pts[:, 1])
    return pts


def cabelo(c, colunas, linhas, ponta, volume, cor_base, cor_luz, cor_sombra, mecha=0.0, cair=False, semente=2,
           contraste=1.0):
    """Casca de cabelo. `ponta(graus)` é a altura onde o fio acaba; `volume(graus, t)`, a espessura ao longo dele."""
    rnd = np.random.default_rng(semente)
    ang = np.linspace(-180, 180, colunas, endpoint=False)
    perfis = [_perfil(c, a) for a in ang]
    alturas = np.linspace(c.centro[1] + 0.2, c.centro[1] - 0.2, 120)
    raio = np.array([np.interp(-alturas, -p[:, 1], p[:, 0], left=0, right=p[-1, 0]) for p in perfis])
    raio = np.median([np.roll(raio, k, 0) for k in (-1, 0, 1)], axis=0)
    # A orelha não empurra o cabelo para fora por inteiro.
    abso = np.abs(ang)
    for lado in (ang < 0, ang >= 0):
        orelha = lado & (abso > 78) & (abso < 124)
        a, b = np.argmin(np.where(lado, np.abs(abso - 76), 999)), np.argmin(np.where(lado, np.abs(abso - 126), 999))
        k = ((abso[orelha] - abso[a]) / (abso[b] - abso[a]))[:, None]
        liso = raio[a] * (1 - k) + raio[b] * k
        raio[orelha] = liso + np.clip(raio[orelha] - liso, 0, None) * 0.35
    grupo = np.arange(colunas) // 3
    solto = rnd.normal(size=colunas)[grupo]
    lombada = np.array([0.0, 1.0, 0.35])[np.arange(colunas) % 3]
    v = np.zeros((linhas + 1, colunas, 3))
    for j, a in enumerate(ang):
        topo = perfis[j][0, 1]
        fim = ponta(abs(a)) + mecha * (0.9 * solto[j] - 0.5 * (1 - lombada[j]))
        ys = np.concatenate([[topo], alturas[(alturas < topo) & (alturas > fim)], [fim]])
        rs = np.interp(-ys, -alturas, raio[j])
        rs[0] = 0
        if cair:
            for k in range(1, len(rs)):
                rs[k] = max(rs[k], rs[k - 1] * 0.988 if ys[k] < c.olho[1] + 0.06 else rs[k])
        comp = np.concatenate([[0], np.cumsum(np.hypot(np.diff(rs), np.diff(ys)))])
        t = np.linspace(0, 1, linhas) ** 0.9
        r = np.interp(t * comp[-1], comp, rs)
        y = np.interp(t * comp[-1], comp, ys)
        e = np.array([volume(abs(a), x) for x in t]) + mecha * 0.45 * lombada[j] * rampa(t, 0.25, 0.9)
        inc = np.clip((y - c.centro[1]) / 0.12, 0, 1)
        r2, y2 = r + e * np.sqrt(1 - inc * inc * 0.98), y + e * inc
        s, k = np.sin(np.radians(a)), np.cos(np.radians(a))
        v[:-1, j] = np.stack([r2 * s, y2, r2 * k + c.centro[2]], 1)
        dentro = max(r[-1] - 0.004, r2[-1] - 0.02)
        v[-1, j] = [dentro * s, y2[-1] + (0.012 if cair else 0.004), dentro * k + c.centro[2]]
    v[0] = v[0].mean(0)
    f, uv = m.grade(linhas + 1, colunas, inverter=True)
    v = v.reshape(-1, 3)
    p = Peca("cabelo", v, f, uv, m.so("cabeca", len(v)), aspereza=0.38, dupla=cair)
    p.n = m.normais(v, f)
    p.n[:colunas] = [0, 1, 0]
    alt, larg = 256, 512
    gx, gy = np.meshgrid((np.arange(larg) + .5) / larg, (np.arange(alt) + .5) / alt)
    volta = np.stack([np.cos(gx * 2 * np.pi), np.sin(gx * 2 * np.pi), gy * 0.05 + 0.02 * np.sin(gy * 5)], -1)
    fio = 0.6 * ruido(volta, 34, 5) + 0.4 * ruido(volta, 90, 6)
    grosso = ruido(volta, 9, 7)
    img = np.ones((alt, larg, 3)) * cor_base
    img = misturar(img, cor_sombra, np.clip(rampa(fio, 0.52, 0.22) * contraste, 0, 1))
    img = misturar(img, cor_luz, rampa(fio * 0.6 + grosso * 0.4, 0.5, 0.75) * 0.8)
    img = misturar(img, cor_sombra, rampa(gy, 0.16, 0.0) * 0.55)
    p.imagem = img
    return p


def chapeu(c, folga=0.012, aba=0.056):
    colunas = 32
    ang = np.linspace(0, 360, colunas, endpoint=False)
    linha = c.olho[1] + 0.046
    r = np.array([np.interp(-linha, -(q := _perfil(c, (a + 180) % 360 - 180))[:, 1], q[:, 0]) for a in ang])
    a, b = np.radians(ang), None
    rx = r[[colunas // 4, 3 * colunas // 4]].mean() + folga
    rz = (r[0] + r[colunas // 2]) / 2 + folga
    zc = c.centro[2] + (r[0] - r[colunas // 2]) / 2
    # (folga no raio, altura, quanto a aba levanta nos lados)
    aneis = [(-0.010, 0.030, 0), (-0.001, 0.001, 0), (aba * .6, -0.004, .5), (aba, -0.003, 1), (aba + .002, 0.001, 1),
             (aba, 0.004, 1), (aba * .5, 0.004, .4), (0.003, 0.006, 0), (0.0035, 0.009, 0), (0.002, 0.034, 0),
             (0.0, 0.036, 0), (-0.004, 0.064, 0), (-0.010, 0.084, 0), (-0.021, 0.098, 0), (-0.038, 0.103, 0),
             (-0.058, 0.099, 0)]
    v = []
    for dr, y, lev in aneis:
        lado = np.abs(np.sin(a)) ** 2
        v.append(np.stack([(rx + dr) * np.sin(a), y + lev * (0.012 * lado - 0.006 * (1 - lado)),
                           (rz + dr) * np.cos(a)], 1))
    v.append(np.tile([0, 0.096, 0], (colunas, 1)))
    v = np.concatenate(v)
    inc = np.radians(-5)
    y, z = v[:, 1] * np.cos(inc) - v[:, 2] * np.sin(inc), v[:, 1] * np.sin(inc) + v[:, 2] * np.cos(inc)
    v = np.stack([v[:, 0], y + linha, z + zc], 1)
    f, uv = m.grade(len(aneis) + 1, colunas)
    p = Peca("chapeu", v, f, uv, m.so("cabeca", len(v)), aspereza=0.75, dupla=False)
    alt, larg = 128, 256
    gx, gy = np.meshgrid((np.arange(larg) + .5) / larg, (np.arange(alt) + .5) / alt)
    q = np.stack([np.cos(gx * 6.283), np.sin(gx * 6.283), gy], -1)
    img = np.ones((alt, larg, 3)) * cor("#17161a") * (0.75 + 0.5 * ruido(q, 60, 1))[..., None]
    faixa = 1 - (np.array([8, 10]) / len(aneis))
    img = misturar(img, cor("#2e2a30"), ((gy < faixa[0]) & (gy > faixa[1])) * 0.9)
    p.imagem = img
    return p
