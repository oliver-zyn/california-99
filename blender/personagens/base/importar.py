"""Reduz os pacotes de terceiros (CC0) ao que os personagens usam: corpo.npz e movimentos.npz.

Só precisa rodar de novo se a base mudar. Os arquivos gerados ficam no repositório.

    blender --background --factory-startup --python blender/personagens/base/importar.py -- \\
        <pasta do makehuman> [<UAL1_Standard.glb> <UAL2_Standard.glb>]

A pasta do MakeHuman tem base.obj, default_weights.mhw e alvos/*.target. Sem os dois GLB, só o corpo é refeito.
"""
import collections
import json
import struct
import sys
from pathlib import Path

import numpy as np

AQUI = Path(__file__).parent
sys.path.insert(0, str(AQUI.parent))
from esqueleto import matriz, quat  # noqa: E402

OSSOS_MH = {
    "quadril": ["root", "pelvis.L", "pelvis.R"],
    "coluna": ["spine05", "spine04"],
    "peito": ["spine03", "spine02", "spine01", "breast.L", "breast.R"],
    "pescoco": ["neck01", "neck02"],
}
for mh, nosso in (("L", "E"), ("R", "D")):
    OSSOS_MH |= {
        f"ombro_{nosso}": [f"clavicle.{mh}", f"shoulder01.{mh}"],
        f"braco_{nosso}": [f"upperarm01.{mh}", f"upperarm02.{mh}"],
        f"antebraco_{nosso}": [f"lowerarm01.{mh}", f"lowerarm02.{mh}"],
        f"coxa_{nosso}": [f"upperleg01.{mh}", f"upperleg02.{mh}"],
        f"canela_{nosso}": [f"lowerleg01.{mh}", f"lowerleg02.{mh}"],
        f"pe_{nosso}": [f"foot.{mh}"],
    }
# O que abre com o queixo e o que desce no piscar. Somam no osso da cabeça quando ninguém os separa.
ROSTO_MH = {
    "queixo": ("jaw", "tongue", "special04", "oris01", "oris02", "oris06.", "oris07."),
    "palpebras": ("orbicularis03",),
}
JUNTAS = ["pelvis", "spine-1", "spine-2", "spine-3", "spine-4", "neck", "head", "head-2", "ground"] + [
    f"{l}-{j}" for l in "lr" for j in (
        "clavicle", "shoulder", "elbow", "hand", "upper-leg", "knee", "ankle", "foot-1", "foot-2", "eye",
        "finger-1-1", "finger-1-2", "finger-1-3", "finger-2-1", "finger-2-2", "finger-2-3", "finger-3-1",
        "finger-3-2", "finger-3-3", "finger-4-1", "finger-4-2", "finger-4-3", "finger-5-1", "finger-5-2",
        "finger-5-3")
]
ALVOS = [
    "african-male-young", "asian-male-young", "caucasian-male-young", "head-fat-decr", "head-oval",
    "head-rectangular", "head-square", "head-triangular", "male-young-maxmuscle-minweight-idealproportions",
    "measure-shoulder-dist-incr", "stomach-tone-incr", "torso-muscle-dorsi-incr", "torso-vshape-incr",
    "universal-male-young-averagemuscle-averageweight", "universal-male-young-averagemuscle-minweight",
    "universal-male-young-maxmuscle-minweight",
]
CLIPES = {
    1: ["Idle_Loop", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop", "Jump_Start", "Jump_Loop", "Jump_Land", "Roll",
        "Push_Loop", "Swim_Fwd_Loop", "Swim_Idle_Loop"],
    2: ["LayToIdle"],
}
OSSOS_UAL = {"quadril": "pelvis", "coluna": "spine_01", "peito": "spine_03", "pescoco": "neck_01", "cabeca": "Head"}
for ual, nosso in (("l", "E"), ("r", "D")):
    OSSOS_UAL |= {f"ombro_{nosso}": f"clavicle_{ual}", f"braco_{nosso}": f"upperarm_{ual}",
                  f"antebraco_{nosso}": f"lowerarm_{ual}", f"mao_{nosso}": f"hand_{ual}",
                  f"coxa_{nosso}": f"thigh_{ual}", f"canela_{nosso}": f"calf_{ual}",
                  f"pe_{nosso}": f"foot_{ual}", f"dedos_{nosso}": f"ball_{ual}"}


def corpo(pasta):
    v, uv, grupo = [], [], None
    faces, fuv = collections.defaultdict(list), collections.defaultdict(list)
    for linha in open(pasta / "base.obj", encoding="utf-8"):
        p = linha.split()
        if not p or p[0] == "#":
            continue
        if p[0] == "v":
            v.append([float(x) for x in p[1:4]])
        elif p[0] == "vt":
            uv.append([float(x) for x in p[1:3]])
        elif p[0] == "g":
            grupo = p[1]
        elif p[0] == "f":
            cantos = [c.split("/") for c in p[1:]]
            faces[grupo].append([int(c[0]) - 1 for c in cantos])
            fuv[grupo].append([int(c[1]) - 1 for c in cantos])
    v = np.array(v)
    saida = {"v": v.astype("f4"), "uv": np.array(uv, "f4")}
    for g in ("body", "helper-l-eye", "helper-r-eye"):
        nome = g.replace("helper-", "").replace("-", "_")
        saida["f_" + nome] = np.array(faces[g], "i4")
        saida["fuv_" + nome] = np.array(fuv[g], "i4")
    saida["juntas"] = np.array(JUNTAS)
    saida["vj"] = np.array([sorted({i for f in faces["joint-" + j] for i in f}) for j in JUNTAS], "i4")

    pesos = json.load(open(pasta / "default_weights.mhw"))["weights"]
    dono = {mh: n for n, lista in OSSOS_MH.items() for mh in lista}
    for mh in pesos:
        lado = "E" if mh.endswith(".L") else "D"
        if mh not in dono:
            if mh.startswith(("wrist", "finger", "metacarpal")):
                dono[mh] = "mao_" + lado
            elif mh.startswith("toe"):
                dono[mh] = "dedos_" + lado
            else:
                dono[mh] = "cabeca"
    nomes = sorted(set(dono.values()))
    w = np.zeros((len(v), len(nomes)), "f4")
    dedos = np.zeros((len(v), 30), "f4")
    rosto = np.zeros((len(v), len(ROSTO_MH)), "f4")
    for mh, pares in pesos.items():
        i = np.array([p[0] for p in pares])
        x = np.array([p[1] for p in pares], "f4")
        np.add.at(w[:, nomes.index(dono[mh])], i, x)
        if mh.startswith("finger"):
            d, f = int(mh[6]) - 1, int(mh[8]) - 1
            np.add.at(dedos[:, d * 3 + f + (0 if mh.endswith("L") else 15)], i, x)
        for k, comeco in enumerate(ROSTO_MH.values()):
            if mh.startswith(comeco):
                np.add.at(rosto[:, k], i, x)
    saida |= {"ossos_peso": np.array(nomes), "w": w.astype("f2"), "w_dedos": dedos.astype("f2"),
              "w_rosto": rosto.astype("f2")}

    saida["alvos"] = np.array(ALVOS)
    for k, nome in enumerate(ALVOS):
        d = np.zeros_like(v)
        for linha in open(pasta / "alvos" / f"{nome}.target", encoding="utf-8"):
            p = linha.split()
            if len(p) == 4 and p[0][0] != "#":
                d[int(p[0])] = [float(x) for x in p[1:]]
        i = np.nonzero(np.abs(d).max(1) > 1e-4)[0]
        saida[f"alvo_i{k}"], saida[f"alvo_d{k}"] = i.astype("u2"), d[i].astype("f2")
    np.savez_compressed(AQUI / "corpo.npz", **saida)


class Glb:
    def __init__(self, caminho):
        b = open(caminho, "rb").read()
        n = struct.unpack("<I", b[12:16])[0]
        self.j, self.bin = json.loads(b[20:20 + n]), b[28 + n:]
        self.nome = {x.get("name"): i for i, x in enumerate(self.j["nodes"])}
        self.pai = {f: i for i, x in enumerate(self.j["nodes"]) for f in x.get("children", [])}

    def ler(self, i):
        a = self.j["accessors"][i]
        bv = self.j["bufferViews"][a["bufferView"]]
        n = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
        o = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.frombuffer(self.bin, "<f4", a["count"] * n, o).reshape(a["count"], n).astype(float)

    def mundo(self, nome, fps):
        """Rotações e posições no mundo de todos os nós, por quadro."""
        a = next(x for x in self.j["animations"] if x["name"] == nome)
        fim = max(self.j["accessors"][s["input"]]["max"][0] for s in a["samplers"])
        t = np.arange(round(fim * fps) + 1) / fps
        local = {}
        for c in a["channels"]:
            s = a["samplers"][c["sampler"]]
            tt, x = self.ler(s["input"])[:, 0], self.ler(s["output"])
            if c["target"]["path"] == "rotation":
                for k in range(1, len(x)):
                    if np.dot(x[k], x[k - 1]) < 0:
                        x[k] *= -1
            local[c["target"]["node"], c["target"]["path"]] = np.stack(
                [np.interp(t, tt, x[:, k]) for k in range(x.shape[1])], 1)
        cache = {}

        def no(i):
            if i in cache:
                return cache[i]
            n = self.j["nodes"][i]
            q = local.get((i, "rotation"), np.tile(n.get("rotation", [0, 0, 0, 1]), (len(t), 1)))
            p = local.get((i, "translation"), np.tile(n.get("translation", [0, 0, 0]), (len(t), 1)))
            r = np.array([matriz(x) for x in q])
            if i in self.pai:
                rp, pp = no(self.pai[i])
                p = pp + np.einsum("nij,nj->ni", rp, p)
                r = rp @ r
            cache[i] = r, p
            return cache[i]

        return t, {n: no(self.nome[u]) for n, u in OSSOS_UAL.items()}


def movimentos(caminhos):
    saida = {}
    for k, caminho in caminhos.items():
        g = Glb(caminho)
        _, ref = g.mundo("A_TPose", 30)
        ref = {n: (r[0], p[0]) for n, (r, p) in ref.items()}
        if k == 1:
            saida["ossos"] = np.array(list(OSSOS_UAL))
            saida["pos_t"] = np.array([ref[n][1] for n in OSSOS_UAL], "f4")
        for clipe in CLIPES[k]:
            t, m = g.mundo(clipe, 30)
            q = np.array([[quat(m[n][0][f] @ ref[n][0].T) for n in OSSOS_UAL] for f in range(len(t))])
            saida["q_" + clipe] = q.astype("f4")
            saida["p_" + clipe] = m["quadril"][1].astype("f4")
    np.savez_compressed(AQUI / "movimentos.npz", **saida)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]
    corpo(Path(args[0]))
    if len(args) > 1:
        movimentos({1: args[1], 2: args[2]})
    for f in ("corpo.npz", "movimentos.npz"):
        print(f, (AQUI / f).stat().st_size)
