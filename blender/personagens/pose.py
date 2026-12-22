"""Pose do esqueleto: reencaixe de movimento pronto, poses por controles com IK e gravação em GLB."""
import json
import struct
from pathlib import Path

import numpy as np

import corpo
from esqueleto import (FINOS, INDICE, NOMES, PAI, base, eixo_angulo, entre, matriz, quat, rx, ry, rz, unit)

FPS = 30
REST = corpo.esqueleto()
R0 = {n: (REST["_eixos_" + n[8:]] if n.startswith("encaixe_mao") else np.eye(3)) for n in NOMES}
DESVIO = {n: REST[n] - (REST[PAI[n]] if PAI[n] else 0) for n in NOMES}
SOLA = {l: REST[f"pe_{l}"][1] for l in "ED"}  # altura do tornozelo com o pé no chão
_MOV = np.load(Path(__file__).parent / "base" / "movimentos.npz")


def euler(g):
    """[inclina para a frente, vira para a esquerda, tomba para a esquerda dele], em graus."""
    return ry(g[1]) @ rx(g[0]) @ rz(-g[2])


class Pose:
    """Rotação no mundo de cada osso e posição do quadril. Rotação identidade é o repouso."""

    def __init__(self):
        self.r = {n: np.eye(3) for n in NOMES}
        self.q = REST["quadril"].copy()
        self.pes = None  # (posição, rotação) do encaixe dos pés
        self.finos = {}  # rotação local dos ossos miúdos: dedos e queixo

    def pos(self, n):
        p = PAI[n]
        return self.q if n == "quadril" else self.pos(p) + self.r[p] @ DESVIO[n]

    def copia(self):
        o = Pose()
        o.r, o.q = {k: v.copy() for k, v in self.r.items()}, self.q.copy()
        o.pes, o.finos = self.pes, dict(self.finos)
        return o


# ---------------------------------------------------------------- IK

def _membro(raiz, alvo, polo, a, b, folga=0.997, macio=True):
    """Direções dos dois segmentos (tamanhos a e b) para alcançar `alvo`, com a dobra virada para `polo`."""
    d = alvo - raiz
    n = np.linalg.norm(d)
    lim = (a + b) * folga
    # Encosta no alcance máximo aos poucos: sem isso o joelho estala ao esticar.
    ini = lim * 0.965
    if not macio:
        n = min(n, lim)
    elif n > ini:
        n = ini + (lim - ini) * (1 - np.exp(-(n - ini) / (lim - ini)))
    n = max(n, abs(a - b) + 0.01)
    t = unit(d)
    p = unit(polo - t * (polo @ t))
    c = np.clip((a * a + n * n - b * b) / (2 * a * n), -1, 1)
    s = np.sqrt(1 - c * c)
    u = t * c + p * s
    return u, unit(t * n - u * a), np.cross(p, t)


def _tamanho(x, y):
    return np.linalg.norm(REST[y] - REST[x])


_REP = {}
for _l in "ED":
    _u = unit(REST[f"antebraco_{_l}"] - REST[f"braco_{_l}"])
    _f = unit(REST[f"mao_{_l}"] - REST[f"antebraco_{_l}"])
    _h = unit(np.cross(_u, _f))
    _c = unit(REST[f"canela_{_l}"] - REST[f"coxa_{_l}"])
    _k = unit(REST[f"pe_{_l}"] - REST[f"canela_{_l}"])
    _lado = np.array([1.0, 0, 0])
    _REP[_l] = dict(
        braco=base(_u, _h), antebraco=base(_f, _h), coxa=base(_c, _lado), canela=base(_k, _lado),
        dobra=_h, dedos=REST[f"_eixos_mao_{_l}"][:, 2], polegar=REST[f"_eixos_mao_{_l}"][:, 1])
    _REP[_l]["palma"] = np.cross(_REP[_l]["polegar"], _REP[_l]["dedos"]) * (1 if _l == "D" else -1)


def braco(p, l, alvo, polo, mao=None, punho=(0, 0, 0), ombro=(0, 0), solto=0.30):
    """Leva a mão ao `alvo` (posição do punho). `mao`: (dedos, palma) no mundo; sem ela, segue o antebraço."""
    s = 1 if l == "E" else -1
    rep = _REP[l]
    peito = p.r["peito"]
    # A clavícula acompanha o braço: sobe quando ele passa do ombro e avança quando ele cruza.
    raiz0 = p.pos(f"ombro_{l}") + peito @ DESVIO[f"braco_{l}"]
    d = peito.T @ unit(alvo - raiz0)
    sobe = 24 * np.clip(d[1] + 0.25, 0, 1.2) + ombro[0]
    frente = 14 * np.clip(d[2], -0.7, 1) * (1 - 0.4 * abs(d[1])) + ombro[1]
    p.r[f"ombro_{l}"] = peito @ rz(s * sobe) @ ry(-s * frente)
    raiz = p.pos(f"braco_{l}")
    a, b = _tamanho(f"braco_{l}", f"antebraco_{l}"), _tamanho(f"antebraco_{l}", f"mao_{l}")
    u, f, h = _membro(raiz, alvo, polo, a, b)
    p.r[f"braco_{l}"] = base(u, h) @ rep["braco"].T
    ante = base(f, h) @ rep["antebraco"].T
    if mao is None:
        flex, desvio, giro = punho
        eixo_f = unit(REST[f"mao_{l}"] - REST[f"antebraco_{l}"])
        alinha = entre(rep["dedos"], eixo_f)
        m = ante @ eixo_angulo(eixo_f, np.radians(giro * s)) @ eixo_angulo(
            rep["polegar"], np.radians(flex) * np.sign(np.cross(rep["polegar"], rep["dedos"]) @ rep["palma"])) @ \
            eixo_angulo(rep["palma"], np.radians(desvio) * np.sign(np.cross(rep["palma"], rep["dedos"]) @ rep["polegar"])) @ alinha
    else:
        dedos, palma = mao
        r0 = base(rep["dedos"], rep["palma"])
        m = base(dedos, palma) @ r0.T
    # Metade do giro da mão vai para o antebraço, senão o punho torce como papel de bala.
    q = quat(ante.T @ m)
    e = unit(REST[f"mao_{l}"] - REST[f"antebraco_{l}"])
    giro = 2 * np.arctan2(q[:3] @ e, q[3])
    giro = (giro + np.pi) % (2 * np.pi) - np.pi
    p.r[f"antebraco_{l}"] = ante @ eixo_angulo(e, giro * 0.5)
    p.r[f"mao_{l}"] = m


DEDOS = {l: _REP[l]["dedos"] for l in "ED"}
POLEGAR = {l: unit(_REP[l]["polegar"] + _REP[l]["dedos"]) for l in "ED"}
DOBRA = {l: _REP[l]["dobra"] for l in "ED"}  # eixo em que o cotovelo dobra, preso ao braço


def _levar(p, cima, baixo, ponta, alvo, frente, esticar):
    """Leva a ponta do membro ao alvo partindo da pose atual, sem trocar o lado da dobra nem a torção dos ossos."""
    raiz, meio, antes = p.pos(cima), p.pos(baixo), p.pos(ponta)
    a, b = _tamanho(cima, baixo), _tamanho(baixo, ponta)
    dobra = meio - raiz - unit(antes - raiz) * ((meio - raiz) @ unit(antes - raiz))
    # Com o membro quase reto, ou dobrado ao contrário, quem diz o lado é a articulação.
    dobra += frente * max(-2 * (dobra @ frente), 0)
    u, f, _ = _membro(raiz, alvo, dobra + frente * 0.03, a, b, 0.999 if esticar else 0.99999, esticar)
    p.r[cima] = entre(meio - raiz, u) @ p.r[cima]
    p.r[baixo] = entre(antes - meio, f) @ p.r[baixo]


def _rumo(eixo, ponta, para):
    """`eixo` com o sinal em que um giro positivo leva a direção `ponta` para o lado de `para`."""
    return eixo * np.sign(np.cross(eixo, ponta) @ para)


_DEDOS = {}
for _l in "ED":
    _r = _REP[_l]
    _dobra = _rumo(_r["polegar"], _r["dedos"], _r["palma"])
    _t = _r["polegar"] * 0.7 + _r["dedos"] * 0.7
    _DEDOS[_l] = dict(dobra=_dobra, opoe=_rumo(_r["dedos"], _t, _r["palma"]), fecha=_rumo(_r["palma"], _t, _r["dedos"]))


def fechar(p, l, forma):
    """Dobra os dedos. `forma`: graus na base dos dedos, no meio deles, e do polegar [para a palma, para os dedos]."""
    base_, meio, opoe, fecha = forma
    d = _DEDOS[l]
    p.finos[f"falange_{l}"] = eixo_angulo(d["dobra"], np.radians(base_))
    p.finos[f"ponta_{l}"] = eixo_angulo(d["dobra"], np.radians(meio))
    p.finos[f"polegar_{l}"] = eixo_angulo(d["opoe"], np.radians(opoe)) @ eixo_angulo(d["fecha"], np.radians(fecha))


def abrir_boca(p, graus):
    p.finos["queixo"] = rx(graus)


def segurar(l, ponto, dedos, palma, recuo=0.0):
    """Onde pôr o punho para a palma encostar em `ponto`: (punho, dedos, palma). `recuo`: do encaixe para o punho."""
    rep = _REP[l]
    r = base(dedos, palma) @ base(rep["dedos"], rep["palma"]).T
    meio = DESVIO[f"encaixe_mao_{l}"] - rep["dedos"] * recuo
    return np.asarray(ponto, float) - r @ meio, np.asarray(dedos, float), np.asarray(palma, float)


def levar_mao(p, l, punho):
    t = unit(p.pos(f"mao_{l}") - p.pos(f"braco_{l}"))
    _levar(p, f"braco_{l}", f"antebraco_{l}", f"mao_{l}", punho, unit(np.cross(t, p.r[f"braco_{l}"] @ DOBRA[l])), False)


def levar_pe(p, l, tornozelo, esticar=False):
    _levar(p, f"coxa_{l}", f"canela_{l}", f"pe_{l}", tornozelo, p.r[f"coxa_{l}"] @ np.array([0, 0, 1.0]), esticar)


def perna(p, l, tornozelo, polo, pe=np.eye(3), dedos=0.0):
    """Leva o tornozelo ao ponto dado, com a rotação do pé no mundo e a dobra dos dedos em graus."""
    rep = _REP[l]
    raiz = p.pos(f"coxa_{l}")
    a, b = _tamanho(f"coxa_{l}", f"canela_{l}"), _tamanho(f"canela_{l}", f"pe_{l}")
    u, f, h = _membro(raiz, tornozelo, polo, a, b, 0.999)
    p.r[f"coxa_{l}"] = base(u, h) @ rep["coxa"].T
    p.r[f"canela_{l}"] = base(f, h) @ rep["canela"].T
    p.r[f"pe_{l}"] = pe
    p.r[f"dedos_{l}"] = pe @ rx(-dedos)


# ---------------------------------------------------------------- reencaixe da Quaternius

_OSSOS_MOV = [str(x) for x in _MOV["ossos"]]
_POS_T = {n: p.astype(float) for n, p in zip(_OSSOS_MOV, _MOV["pos_t"])}


def _para_t():
    """Rotação que leva o nosso repouso (braços a 45 graus) à pose em T da origem."""
    t = {n: np.eye(3) for n in NOMES}
    for l, s in (("E", 1), ("D", -1)):
        rep = _REP[l]
        lado, h = np.array([s, 0, 0.0]), np.array([0, -s, 0.0])
        t[f"braco_{l}"] = base(lado, h) @ rep["braco"].T
        t[f"antebraco_{l}"] = base(lado, h) @ rep["antebraco"].T
        t[f"mao_{l}"] = base(lado, [0, -1, 0]) @ base(rep["dedos"], rep["palma"]).T
        for a, b in (("coxa", "canela"), ("canela", "pe")):
            de, para = f"{a}_{l}", f"{b}_{l}"
            t[de] = entre(REST[para] - REST[de], _POS_T[para] - _POS_T[de])
        f = (REST[f"dedos_{l}"] - REST[f"pe_{l}"]) * [1, 0, 1]
        g = (_POS_T[f"dedos_{l}"] - _POS_T[f"pe_{l}"]) * [1, 0, 1]
        t[f"pe_{l}"] = t[f"dedos_{l}"] = entre(f, g)
    return t


_T = _para_t()
_ESCALA = (REST["quadril"][1] - SOLA["E"]) / (_POS_T["quadril"][1] - _POS_T["pe_E"][1])


def pronto(nome):
    """Clipe da Quaternius como lista de poses a 30 quadros por segundo."""
    q, pq = _MOV["q_" + nome], _MOV["p_" + nome].astype(float)
    saida = []
    for f in range(len(q)):
        p = Pose()
        for k, n in enumerate(_OSSOS_MOV):
            p.r[n] = matriz(q[f, k]) @ _T[n]
        p.q = REST["quadril"] + (pq[f] - _POS_T["quadril"]) * _ESCALA
        saida.append(p)
    return saida


# ---------------------------------------------------------------- gravação

def locais(p):
    """Rotação local de cada osso (quatérnio), posição do quadril e do encaixe dos pés."""
    q = {}
    for n in NOMES:
        if n.startswith("encaixe"):
            continue
        if n in FINOS:
            if n != "palpebras":  # quem pisca é o motor
                q[n] = quat(p.finos.get(n, np.eye(3)))
            continue
        rp = p.r[PAI[n]] if PAI[n] else np.eye(3)
        q[n] = quat(rp.T @ p.r[n])
    pes = p.pes or (np.zeros(3), np.eye(3))
    return q, p.q, (pes[0], quat(pes[1]))


def gravar(clipes, caminho):
    """`clipes`: {nome: (poses, extras)}. Uma pose a cada 1/30 s; a última de uma repetição é igual à primeira."""
    bins, vistas, acess = [], [], []

    def acessor(x, tipo, comp, norm=False, limites=False):
        dados = x.tobytes()
        desloc = sum(len(b) for b in bins)
        bins.append(dados + b"\0" * (-len(dados) % 4))
        vistas.append({"buffer": 0, "byteOffset": desloc, "byteLength": len(dados)})
        a = {"bufferView": len(vistas) - 1, "componentType": comp, "count": len(x), "type": tipo}
        if norm:
            a["normalized"] = True
        if limites:
            a["min"], a["max"] = [float(x.min())], [float(x.max())]
        acess.append(a)
        return len(acess) - 1

    nos = []
    for n in NOMES:
        no = {"name": n, "translation": [round(float(x), 6) for x in DESVIO[n]]}
        if n.startswith("encaixe_mao"):
            no["rotation"] = [round(float(x), 6) for x in quat(R0[n])]
        filhos = [INDICE[f] for f in NOMES if PAI[f] == n]
        if filhos:
            no["children"] = filhos
        nos.append(no)
    nos.append({"name": "esqueleto", "children": [INDICE[n] for n in NOMES if PAI[n] is None]})

    tempos, anims = {}, []
    for nome, (poses, extras) in clipes.items():
        dados = [locais(p) for p in poses]
        if extras["repete"]:
            dados[-1] = dados[0]
        n = len(dados)
        if n not in tempos:
            tempos[n] = acessor(np.arange(n, dtype="<f4") / FPS, "SCALAR", 5126, limites=True)
        um = tempos.get("um")
        if um is None:
            um = tempos["um"] = acessor(np.zeros(1, "<f4"), "SCALAR", 5126, limites=True)
        canais, amostras = [], []

        def canal(osso, qual, x):
            x = np.asarray(x)
            fixo = np.abs(x - x[0]).max() < 1e-4
            if fixo:
                x = x[:1]
            if qual == "rotation":
                s = acessor(np.round(np.clip(x, -1, 1) * 32767).astype("<i2"), "VEC4", 5122, True)
            else:
                s = acessor(x.astype("<f4"), "VEC3", 5126)
            amostras.append({"input": um if fixo else tempos[n], "output": s, "interpolation": "LINEAR"})
            canais.append({"sampler": len(amostras) - 1, "target": {"node": INDICE[osso], "path": qual}})

        def continuo(qs):
            qs = np.array(qs)
            for k in range(1, len(qs)):
                if qs[k] @ qs[k - 1] < 0:
                    qs[k] *= -1
            return qs

        canal("quadril", "translation", [d[1] for d in dados])
        for osso in dados[0][0]:
            canal(osso, "rotation", continuo([d[0][osso] for d in dados]))
        canal("encaixe_pes", "translation", [d[2][0] for d in dados])
        canal("encaixe_pes", "rotation", continuo([d[2][1] for d in dados]))
        anims.append({"name": nome, "channels": canais, "samplers": amostras, "extras": extras})

    bruto = b"".join(bins)
    j = {"asset": {"version": "2.0", "generator": "california-99"}, "scene": 0,
         "scenes": [{"name": "animacoes", "nodes": [len(nos) - 1]}], "nodes": nos, "animations": anims,
         "accessors": acess, "bufferViews": vistas, "buffers": [{"byteLength": len(bruto)}]}
    t = json.dumps(j, separators=(",", ":"), ensure_ascii=False).encode()
    t += b" " * (-len(t) % 4)
    with open(caminho, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(t) + len(bruto)))
        f.write(struct.pack("<I4s", len(t), b"JSON") + t + struct.pack("<I4s", len(bruto), b"BIN\0") + bruto)

