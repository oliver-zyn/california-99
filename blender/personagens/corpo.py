"""Corpo, rosto, cabelo e chapéu, a partir da malha CC0 do MakeHuman guardada em base/corpo.npz."""
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

import malha as m
from esqueleto import FINOS, INDICE, OSSOS, eixo_angulo, grosso, unit
from malha import Peca, alta_no_cos, cor, misturar, rampa, ruido

BASE = np.load(Path(__file__).parent / "base" / "corpo.npz")
ALVOS = list(BASE["alvos"])
TOPO = 1.785  # alto do crânio; o cabelo completa 1,80 m
BOCA = -0.0737  # linha em que os lábios se encostam, a partir da altura dos olhos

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


def _repouso_dos_dedos(jt, l):
    """Para cada dedo, polegar primeiro, o giro e o deslocamento de cada falange que levam da mão aberta à de repouso."""
    punho = jt[f"{l}-hand"]
    palma = unit(np.cross(jt[f"{l}-finger-2-1"] - punho, jt[f"{l}-finger-5-1"] - punho)) * (-1 if l == "l" else 1)
    medio = unit(jt[f"{l}-finger-3-3"] - jt[f"{l}-finger-3-1"])
    saida = []
    for d, graus in enumerate(((6, 10, 14), (15, 26, 20), (17, 28, 20), (19, 30, 20), (14, 18, 16))):
        js = [jt[f"{l}-finger-{d + 1}-{k}"] for k in (1, 2, 3)]
        reto = unit(js[2] - js[0])
        leque = 0.0 if d == 0 else 0.55 * np.arctan2(np.cross(reto, medio) @ palma, reto @ medio)
        r, o, falanges = np.eye(3), np.zeros(3), []
        for k in range(3):
            g = eixo_angulo(np.cross(reto, palma), np.radians(graus[k]))
            if k == 0:
                g = eixo_angulo(palma, leque) @ g
            o = r @ (js[k] - g @ js[k]) + o
            r = r @ g
            falanges.append((r, o))
        saida.append(falanges)
    return saida


def _fechar_mao(v, jt):
    """Mão em repouso: dedos levemente dobrados para a palma e menos abertos em leque. Dali, os ossos miúdos fecham."""
    for lado, l in ((0, "l"), (15, "r")):
        novo = v.copy()
        for d, falanges in enumerate(_repouso_dos_dedos(jt, l)):
            for k, (r, o) in enumerate(falanges):
                peso = BASE["w_dedos"][:, lado + d * 3 + k].astype(float)[:, None]
                novo += peso * (v @ r.T + o - v)
        v = novo
    return v


def _separar_finos(w):
    """Passa para os ossos miúdos a parte da mão e da cabeça que é deles."""
    w = w.copy()
    dedos, rosto = BASE["w_dedos"].astype(float), BASE["w_rosto"].astype(float)
    partes = {"queixo": rosto[:, 0], "palpebras": rosto[:, 1]}
    for lado, l in ((0, "E"), (15, "D")):
        partes[f"polegar_{l}"] = dedos[:, lado:lado + 3].sum(1)
        partes[f"falange_{l}"] = dedos[:, lado + 3:lado + 15:3].sum(1)
        partes[f"ponta_{l}"] = dedos[:, lado + 4:lado + 15:3].sum(1) + dedos[:, lado + 5:lado + 15:3].sum(1)
        # O mindinho é curto: a junta do meio dele fica longe da dos outros, e dobrar ali rasgaria o dedo.
        volta = 0.65 * dedos[:, lado + 13]
        partes[f"falange_{l}"] += volta
        partes[f"ponta_{l}"] -= volta
    for n, x in partes.items():
        dono = INDICE[grosso(n)]
        x = np.minimum(x, w[:, dono])
        w[:, INDICE[n]] = x
        w[:, dono] -= x
    return w


def _silhueta(v, w, jt, ombro, cintura, braco):
    """Ombro mais para dentro (metros), cintura mais cheia (fração) e braço mais fino (fração)."""
    v = v.copy()
    y = v[:, 1]
    alto, baixo = jt["l-shoulder"][1], jt["l-upper-leg"][1]
    tronco = sum(w[:, INDICE[n]] for n in ("quadril", "coluna", "peito"))
    onda = np.exp(-((y - (baixo + (alto - baixo) * 0.36)) / 0.105) ** 2) * tronco
    v[:, 0] *= 1 + cintura * onda
    v[:, 2] *= 1 + cintura * 0.35 * onda
    for l, lado, s in (("l", "E", 1), ("r", "D", -1)):
        a, b = jt[f"{l}-shoulder"], jt[f"{l}-elbow"]
        d = b - a
        t = np.clip((v - a) @ d / (d @ d), 0, 1)
        perto = w[:, INDICE[f"braco_{lado}"]] + 0.45 * w[:, INDICE[f"ombro_{lado}"]]
        eixo = a + t[:, None] * d
        v += (eixo - v) * (braco * perto * rampa(t, 0.02, 0.25))[:, None]
        v[:, 0] -= s * ombro * np.clip(perto, 0, 1) * (1 - rampa(t, 0.15, 1.0))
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
        # As juntas já dobradas do repouso. O mindinho, mais curto, fica fora da média e segue os outros.
        longos = _repouso_dos_dedos(j, l)[1:4]
        for osso, k in (("falange", 0), ("ponta", 1)):
            juntas_ = [j[f"{l}-finger-{d}-{k + 1}"] for d in (2, 3, 4)]
            p[f"{osso}_{lado}"] = np.mean([r @ q + o for (r, o), q in zip([x[k] for x in longos], juntas_)], 0)
        p[f"polegar_{lado}"] = j[f"{l}-finger-1-1"]
    p["palpebras"] = j["l-eye"]
    p["queixo"] = j["l-eye"] + [0, -0.034, -0.072]  # a articulação, logo à frente da orelha
    p["encaixe_pes"] = [0, 0, 0]
    p = {n: np.asarray(x, float) for n, x in p.items()}
    for n in ("quadril", "coluna", "peito", "pescoco", "cabeca", "queixo", "palpebras"):
        p[n][0] = 0
    return p


class Corpo:
    def __init__(self, alvos, ombro=0.0, cintura=0.0, braco=0.0):
        self.v = _deformar(PADRAO | alvos)
        self.jt = juntas(self.v)
        self.v = _fechar_mao(self.v, self.jt)
        self.f = BASE["f_body"]
        self.uv = BASE["uv"][BASE["fuv_body"]].reshape(-1, 2).astype(float)
        self.w = _pesos(self.f)
        self.v = _silhueta(self.v, self.w, self.jt, ombro, cintura, braco)
        self.w = _separar_finos(self.w)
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
        """Peso do osso, com o dos ossos miúdos que saem dele."""
        return self.w[:, INDICE[nome]] + sum(self.w[:, INDICE[n]] for n in FINOS if n != nome and grosso(n) == nome)

    def _soma(self, *prefixos):
        return sum(self.w[:, i] for i, (n, _) in enumerate(OSSOS) if grosso(n).startswith(prefixos))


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


def _ilhas(faces, uv):
    """Número da ilha de UV de cada canto."""
    canto = np.unique(np.column_stack([np.concatenate(faces), np.round(np.asarray(uv) * 1e5)]), axis=0, return_inverse=True)[1].ravel()
    dono = np.arange(canto.max() + 1)
    ini = np.cumsum([0] + [len(q) for q in faces])
    while True:
        antes = dono.copy()
        for a, b in zip(ini[:-1], ini[1:]):
            dono[canto[a:b]] = dono[canto[a:b]].min()
        if (antes == dono).all():
            return np.unique(dono[canto], return_inverse=True)[1].ravel()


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


def pele(c, cos, tornozelo=None, pintar=None, res=1024, aspereza=0.52, sobe=0.0):
    """Torso, braços e cabeça até a altura do `cos` (mais o que o cós `sobe`); com `tornozelo` (de, até), também a canela que a calça mostra."""
    perna = c._soma("coxa", "canela", "pe_", "dedos")
    y = c.v[:, 1]
    braco = c._soma("braco", "antebraco", "mao")
    fica = ((y > cos - 0.055) & (perna < 0.6)) | (braco > 0.5)
    if tornozelo:
        fica |= (perna > 0.6) & (y > tornozelo[0]) & (y < tornozelo[1])
    escondidas = _escondidas(c)
    # O forro da boca fica: é o que se vê quando o queixo abre.
    meio = c.v[c.f].mean(1) - c.olho
    forro = escondidas & (np.abs(meio[:, 1] - BOCA) < 0.020) & (np.abs(c.v[c.f].mean(1)[:, 0]) < 0.040) & (meio[:, 2] > -0.07)
    dentro = np.zeros(len(c.v))
    dentro[np.unique(c.f[forro])] = 1
    faces_ok = fica[c.f].all(1) & (~escondidas | forro)
    cantos = np.repeat(faces_ok, 4)
    faces = c.f[faces_ok]

    viz = m.vizinhos(len(c.v), c.f)
    curva = m.suavizar(np.einsum("ij,ij->i", m.suavizar(c.v, viz, 8) - c.v, c.n), viz, 3)
    ao = np.ones(len(c.v))
    ids = np.unique(faces)
    ao[ids] = m.oclusao(c.v[ids], c.n[ids], c.bvh)

    cab = c.osso("cabeca") > 0.5
    mao = c._soma("mao") > 0.5
    x, yy, z = np.abs(c.v[:, 0]), y - c.olho[1], c.v[:, 2] - c.olho[2]
    # Lábio e pálpebra quase inteiros: reduzidos, eles perdem a linha em que se encostam.
    labio = cab & (np.hypot(x / 1.35, yy - BOCA) < 0.0225) & (z > -0.02) & (dentro < 0.5)
    olho = cab & (np.hypot(x - c.olho[0], yy) < 0.021) & (z > -0.02)
    resto = cab & ~labio & ~olho & (dentro < 0.5)
    v, f, uv, w = _reduzir(c.v, faces, c.uv[cantos], c.w, [
        (olho, 0.50), (dentro > 0.5, 0.18), (resto, 0.21), (mao, 0.32), (~cab & ~mao, 0.60)])
    p = Peca("pele", v, f, uv, m.limitar(w), aspereza=aspereza)
    p.n = m.transferir(v, c.bvh, c.v, c.f, c.n)
    p.n /= np.linalg.norm(p.n, axis=1, keepdims=True)
    topo = cos + alta_no_cos(np.arctan2(v[:, 0], v[:, 2] - c.jt["l-upper-leg"][2] - 0.005), sobe)
    tronco = m.transferir(v, c.bvh, c.v, c.f, braco) < 0.5
    encolhe = rampa(v[:, 1], topo - 0.006, topo - 0.026) * (v[:, 1] > cos - 0.10) * (np.abs(v[:, 0]) < 0.25) * tronco
    p.attr = {"ao": m.transferir(v, c.bvh, c.v, c.f, ao), "curva": m.transferir(v, c.bvh, c.v, c.f, curva),
              "forro": m.transferir(v, c.bvh, c.v, c.f, dentro)}
    rosto = np.concatenate([[v[i][1] > c.olho[1] - 0.14 and abs(v[i][0]) < 0.12 for i in q] for q in f])
    ilha = _ilhas(f, uv)
    parte = np.bincount(ilha, rosto) / np.bincount(ilha)
    empacotar(p, np.where(parte[ilha] > 0.5, 1.6, 1.0))
    mapa, cheio = m.rasterizar(p, (res, res), **p.attr)
    p.imagem = m.sangrar(np.clip(pintar(c, mapa), 0, 1), cheio)
    p.v = v - p.n * 0.017 * encolhe[:, None]  # some para dentro da calça
    return p


# O globo do olho não usa os cantos da textura: ali ficam as cores lisas da boca.
CANTOS = {"dente": (0.05, 0.05), "lingua": (0.95, 0.05), "garganta": (0.05, 0.95)}


def olhos(c, iris, dentes=False):
    """Olhos e, atrás dos lábios, o interior da boca (dentes, língua e garganta) ou só um fundo preto."""
    faces = np.concatenate([BASE["f_l_eye"], BASE["f_r_eye"]])
    faces = [f for f in faces if c.v[f].mean(0)[2] > c.olho[2] - 0.0125]
    usados = np.unique(np.concatenate(faces))
    novo = {k: i for i, k in enumerate(usados)}
    v = c.v[usados]
    f = [[novo[k] for k in q] for q in faces]
    eixo = np.array([[c.olho[0] * (1 if x[0] > 0 else -1), *c.olho[1:]] for x in v])
    d = (v - eixo) / 0.0135
    uv = np.array([d[k, :2] * 0.5 + 0.5 for q in f for k in q])
    perto = (np.abs(c.v[:13380, 0]) < 0.004) & (np.abs(c.v[:13380, 1] - c.olho[1] + 0.071) < 0.010)
    fundo, k = c.v[:13380][perto, 2].max() - 0.013, len(v)
    boca = np.zeros(0, int)  # o que desce com o queixo
    if dentes:
        v = v - [0, 0, 0.0012]  # a pálpebra passa rente ao globo quando fecha
        x = np.linspace(-0.021, 0.021, 9)
        z = fundo + 0.0015 - 0.013 * (x / 0.021) ** 2
        linha = c.olho[1] + BOCA

        def tira(cor_, *bordas):
            """Faixas de lado a lado da boca, de baixo para cima: (altura, largura, z) de cada borda."""
            nonlocal v, f, uv
            k = len(v)
            v = np.concatenate([v] + [np.stack([x * larg, np.broadcast_to(y, 9), q], 1) for y, larg, q in bordas])
            n = len(bordas) - 1
            f += [[k + 9 * b + i, k + 9 * b + i + 1, k + 9 * b + i + 10, k + 9 * b + i + 9] for b in range(n) for i in range(8)]
            uv = np.concatenate([uv, np.tile(CANTOS[cor_], (32 * n, 1))])
            return np.arange(k, len(v))
        arco = 0.0012 * (1 - (x / 0.021) ** 2)
        tira("dente", (linha - 0.0042 - arco, 1.0, z), (linha + 0.0085, 1.0, z))
        baixo = tira("dente", (linha - 0.0105, 0.88, z - 0.0035), (linha - 0.0012 + arco, 0.88, z - 0.0035))
        lingua = tira("lingua", (linha - 0.0100, 0.62, z - 0.007), (linha - 0.0048, 0.66, z - 0.009), (linha - 0.0030, 0.66, z - 0.020),
                      (linha - 0.0050, 0.6, z - 0.034))
        boca = np.concatenate([baixo, lingua])
        tira("garganta", (linha - 0.034, 1.3, z - 0.036), (linha + 0.014, 1.3, z - 0.036))
        for lado in (-1, 1):  # e o canto do olho, que o globo não alcança
            k, (x, y, z) = len(v), c.olho * [lado, 1, 1]
            v = np.concatenate([v, [[x + a * 0.017, y + b * 0.007, z - 0.003] for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]])
            f.append([k, k + 1, k + 2, k + 3])
            uv = np.concatenate([uv, np.full((4, 2), 0.5)])
    else:  # um retângulo no preto da pupila
        x, y = 0.021, c.olho[1] - 0.071
        v = np.concatenate([v, [[-x, y - .009, fundo - .004], [x, y - .009, fundo - .004], [x, y + .009, fundo - .004],
                                [-x, y + .009, fundo - .004]]])
        f.append([k, k + 1, k + 2, k + 3])
        uv = np.concatenate([uv, np.full((4, 2), 0.5)])
    w = m.so("cabeca", len(v))
    w[boca] = m.so("queixo", len(boca))
    p = Peca("olhos", v, f, np.clip(uv, 0, 1), w, aspereza=0.12)
    if len(boca):  # dente curvo pega o sol de um lado só e parece quebrado: as normais olham quase todas para a frente
        p.n = m.normais(v, f)
        for i in range(len(usados), len(v) - 8):
            p.n[i] = unit(np.array([p.n[i][0] * 0.35, p.n[i][1] * 0.35, 1.0]))
    g = (np.stack(np.meshgrid(np.arange(128), np.arange(128)), -1) + 0.5) / 64 - 1
    r = np.linalg.norm(g, axis=-1)
    img = np.ones((128, 128, 3)) * cor("#d8d2ca")
    img = misturar(img, iris, rampa(r, 0.50, 0.44))
    img = misturar(img, iris * 0.35, rampa(np.abs(r - 0.47), 0.06, 0.02))
    img = misturar(img, [0.01, 0.01, 0.015], rampa(r, 0.23, 0.18))
    img = misturar(img, [1, 1, 1], rampa(np.hypot(g[..., 0] + 0.16, g[..., 1] - 0.2), 0.10, 0.06))
    p.imagem = img * (1 - 0.35 * rampa(g[..., 1], 0.15, 0.6))[..., None]
    if dentes:
        for nome, tom in (("dente", "#d2c8b6"), ("lingua", "#8a3c38"), ("garganta", "#2c0e10")):
            a, b = (np.array(CANTOS[nome]) > 0.5) * 114
            p.imagem[b:b + 14, a:a + 14] = cor(tom)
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


def _casco(c, ang):
    """Raio da cabeça por direção, em alturas que descem, e os perfis de onde ele sai."""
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
    return perfis, alturas, raio


def cabelo(c, colunas, linhas, ponta, volume, cor_base, cor_luz, cor_sombra, mecha=0.0, cair=False, semente=2,
           contraste=1.0):
    """Casca de cabelo. `ponta(graus)` é a altura onde o fio acaba; `volume(graus, t)`, a espessura ao longo dele."""
    rnd = np.random.default_rng(semente)
    ang = np.linspace(-180, 180, colunas, endpoint=False)
    perfis, alturas, raio = _casco(c, ang)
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


def mechas(c, camadas, tons, semente=3):
    """Mechas soltas sobre a cabeça, cada uma com a sua cor e terminando em ponta.

    `camadas`: (quantas, ponta(graus), altura sobre o couro, meia largura, fração de cada tom), de dentro para fora.
    `tons`: cores da mecha, da raiz ao fio claro.
    """
    rnd = np.random.default_rng(semente)
    ang = np.linspace(-180, 180, 72, endpoint=False)
    perfis, alturas, raio = _casco(c, ang)
    topo = np.median([p[0, 1] for p in perfis])
    linhas = 7

    def raio_em(a, y):
        j = ((a + 180) % 360) / 5
        k, u = int(j) % 72, j - int(j)
        r = raio[k] * (1 - u) + raio[(k + 1) % 72] * u
        # Perto do redemoinho a cabeça é quase plana: a tabela de alturas não basta, uma cúpula completa.
        abaixo = topo - 0.009
        return np.interp(-y, -alturas, r) if y < abaixo else np.interp(-abaixo, -alturas, r) * np.sqrt(max(topo - y, 0) / 0.009)

    vs, fs, uvs = [], [], []
    for quantas, ponta, sobe, meia, mistura in camadas:
        for i in range(quantas):
            a0 = -180 + 360 * (i + 0.5 + rnd.uniform(-0.3, 0.3)) / quantas
            tom = rnd.choice(len(tons), p=mistura)
            fim = ponta(abs(a0)) + rnd.normal() * 0.013
            nasce = topo - rnd.uniform(0, 0.0012)
            # Repartido no meio: a franja cai para o lado, e o resto quase reto.
            desvio = np.sign(a0) * (12 * rampa(abs(a0), 60, 15) + 4) * rnd.uniform(0.7, 1.2) + rnd.normal() * 3
            solta, larg = rnd.uniform(0.6, 1.35), meia * rnd.uniform(0.75, 1.25)
            t = np.linspace(0, 1, 40)
            y = nasce + (fim - nasce) * t ** 1.7
            a = a0 + desvio * t
            r = np.array([raio_em(q, h) for q, h in zip(a, y)])
            for k in range(1, 40):  # abaixo da parte mais larga o fio pende, sem colar no pescoço
                r[k] = max(r[k], r[k - 1] * 0.996)
            comp = np.concatenate([[0], np.cumsum(np.hypot(np.diff(r), np.diff(y)))])
            corta = np.linspace(0, comp[-1], linhas)
            a, r, y = (np.interp(corta, comp, q) for q in (a, r, y))
            t = np.linspace(0, 1, linhas)
            fora = sobe * (0.85 + 0.15 * rampa(t, 0, 0.3)) + 0.004 * solta * np.sin(np.pi * np.clip(t * 1.1, 0, 1)) \
                + 0.010 * (solta - 0.75) * rampa(t, 0.75, 1)
            inc = np.clip((y - c.centro[1]) / 0.12, 0, 1)
            w = larg * np.interp(t, [0, 0.12, 0.45, 0.78, 1], [0.55, 0.9, 1.0, 0.72, 0.03])
            sen, cos = np.sin(np.radians(a)), np.cos(np.radians(a))
            rad = np.stack([sen, 0 * sen, cos], 1)
            lado = np.stack([cos, 0 * sen, -sen], 1)
            nor = rad * np.sqrt(1 - inc * inc * 0.98)[:, None] + np.outer(inc, [0, 1, 0])
            eixo = rad * r[:, None] + np.outer(y, [0, 1, 0]) + [0, 0, c.centro[2]]
            k = sum(len(q) for q in vs)
            for s, alto in ((-1, -0.8), (0, 0.3), (1, 0.55)):  # como telha: um lado por baixo da vizinha, o outro por cima
                vs.append(eixo + nor * (fora + alto * w * 0.42)[:, None] + lado * (s * w)[:, None])
            for q in range(2):
                for h in range(linhas - 1):
                    p0, p1 = k + q * linhas + h, k + (q + 1) * linhas + h
                    fs.append([p0, p0 + 1, p1 + 1, p1])
                    u0, u1 = (tom + 0.06 + 0.88 * q / 2) / len(tons), (tom + 0.06 + 0.88 * (q + 1) / 2) / len(tons)
                    uvs += [(u0, 1 - t[h]), (u0, 1 - t[h + 1]), (u1, 1 - t[h + 1]), (u1, 1 - t[h])]
    v = np.concatenate(vs)
    p = Peca("cabelo", v, fs, uvs, m.so("cabeca", len(v)), aspereza=0.75, dupla=True)
    p.n = m.normais(v, fs)
    alt, larg = 256, 512
    gx, gy = np.meshgrid((np.arange(larg) + .5) / larg, (np.arange(alt) + .5) / alt)
    qual = np.minimum((gx * len(tons)).astype(int), len(tons) - 1)
    img = np.array(tons)[qual]
    fio = ruido(np.stack([gx * 1.0, gy * 0.035, 0 * gx], -1), 150, 5)
    img = img * (0.62 + 0.62 * fio)[..., None]
    img = misturar(img, np.array(tons)[qual] * 0.32, rampa(gy, 0.80, 1.0) * 0.75)  # raiz escura
    p.imagem = np.clip(img, 0, 1)
    return p


def juntar(a, b):
    """Duas peças de cabelo numa malha só, com as texturas empilhadas."""
    alt = max(a.imagem.shape[0], b.imagem.shape[0])
    larg = max(a.imagem.shape[1], b.imagem.shape[1])
    img = np.concatenate([np.repeat(np.repeat(p.imagem, alt // p.imagem.shape[0], 0), larg // p.imagem.shape[1], 1)
                          for p in (a, b)])
    uv = np.concatenate([np.asarray(a.uv) * [1, 0.49] + [0, 0.005], np.asarray(b.uv) * [1, 0.49] + [0, 0.505]])
    f = [list(q) for q in a.faces] + [[int(i) + len(a.v) for i in q] for q in b.faces]
    p = Peca(a.nome, np.concatenate([a.v, b.v]), f, uv, np.concatenate([a.w, b.w]), aspereza=b.aspereza, dupla=True)
    p.n, p.imagem = np.concatenate([a.n, b.n]), img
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
