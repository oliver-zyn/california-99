"""Esqueleto comum dos quatro personagens e a conta de poses.

Eixos do glTF em todo o código: metros, Y para cima, personagem olhando para +Z, esquerda dele em +X.
Todo osso repousa com rotação identidade: girar `cabeca` em Y vira a cabeça para o lado, em qualquer pose.
"""
import numpy as np

OSSOS = [
    ("quadril", None), ("coluna", "quadril"), ("peito", "coluna"), ("pescoco", "peito"), ("cabeca", "pescoco"),
    ("ombro_E", "peito"), ("braco_E", "ombro_E"), ("antebraco_E", "braco_E"), ("mao_E", "antebraco_E"),
    ("ombro_D", "peito"), ("braco_D", "ombro_D"), ("antebraco_D", "braco_D"), ("mao_D", "antebraco_D"),
    ("coxa_E", "quadril"), ("canela_E", "coxa_E"), ("pe_E", "canela_E"), ("dedos_E", "pe_E"),
    ("coxa_D", "quadril"), ("canela_D", "coxa_D"), ("pe_D", "canela_D"), ("dedos_D", "pe_D"),
]
# Ossos miúdos: dono e o que mexem. Só estes quatro modelos têm; o motor pula as trilhas deles em quem não tem.
FINOS = {"queixo": "cabeca", "palpebras": "cabeca"} | {
    f"{n}_{l}": pai + l for l in "ED" for n, pai in (("falange", "mao_"), ("ponta", "falange_"), ("polegar", "mao_"))}
OSSOS += list(FINOS.items())
ENCAIXES = [("encaixe_mao_E", "mao_E"), ("encaixe_mao_D", "mao_D"), ("encaixe_pes", None)]
TODOS = OSSOS + ENCAIXES
NOMES = [n for n, _ in TODOS]
PAI = dict(TODOS)
INDICE = {n: i for i, n in enumerate(NOMES)}


def grosso(osso):
    """Osso do contrato a que um osso miúdo pertence; os outros são eles mesmos."""
    while osso in FINOS:
        osso = FINOS[osso]
    return osso


def rx(g):
    c, s = np.cos(np.radians(g)), np.sin(np.radians(g))
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def ry(g):
    c, s = np.cos(np.radians(g)), np.sin(np.radians(g))
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rz(g):
    c, s = np.cos(np.radians(g)), np.sin(np.radians(g))
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def unit(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-9)


def eixo_angulo(eixo, rad):
    x, y, z = unit(eixo)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(rad) * k + (1 - np.cos(rad)) * (k @ k)


def entre(a, b):
    """Menor rotação que leva a direção `a` até a direção `b`."""
    a, b = unit(a), unit(b)
    e, c = np.cross(a, b), float(np.dot(a, b))
    s = np.linalg.norm(e)
    if s < 1e-7:
        return np.eye(3) if c > 0 else eixo_angulo(np.cross(a, [1, 0, 0]) + [0, 1e-3, 0], np.pi)
    return eixo_angulo(e, np.arctan2(s, c))


def base(frente, cima):
    """Rotação cujas colunas são lado, cima e frente, com `frente` exato e `cima` o mais perto possível."""
    f = unit(frente)
    x = unit(np.cross(cima, f))
    return np.stack([x, np.cross(f, x), f], axis=1)


def quat(m):
    """Matriz para quatérnio (x, y, z, w)."""
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1) * 2
        q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4]
    else:
        i = int(np.argmax(np.diag(m)))
        j, k = (i + 1) % 3, (i + 2) % 3
        s = np.sqrt(max(1 + m[i, i] - m[j, j] - m[k, k], 1e-12)) * 2
        q = [0, 0, 0, (m[k, j] - m[j, k]) / s]
        q[i], q[j], q[k] = s / 4, (m[j, i] + m[i, j]) / s, (m[k, i] + m[i, k]) / s
    q = np.array(q)
    return q / np.linalg.norm(q)


def matriz(q):
    x, y, z, w = np.asarray(q, float) / np.linalg.norm(q)
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


def slerp(a, b, t):
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = float(np.dot(a, b))
    if d < 0:
        b, d = -b, -d
    if d > 0.9995:
        q = a + (b - a) * t
    else:
        o = np.arccos(d)
        q = (np.sin((1 - t) * o) * a + np.sin(t * o) * b) / np.sin(o)
    return q / np.linalg.norm(q)
