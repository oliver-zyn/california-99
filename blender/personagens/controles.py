"""Animação por poses-chave: cada chave diz onde vão quadril, mãos e pés, e a IK faz o resto.

Convenções das chaves (metros e graus):
- `q` deslocamento do quadril; `qr` giro dele [inclina para a frente, vira à esquerda, tomba à esquerda];
- `co`, `pt` dobra da coluna e do peito, relativa ao osso de baixo; `ca` cabeça, no mundo ou no peito;
- `mE`, `mD` mão e `cE`, `cD` lado do cotovelo, em [fora, cima, frente] a partir do ombro (espaço do peito);
- `uE`, `uD` punho [dobra para a palma, desvio, giro]; `oE`, `oD` clavícula [sobe, avança];
- `pE`, `pD` tornozelo em [fora, cima, frente]; `fE`, `fD` pé [ponta para baixo, abre, tomba]; `dE`, `dD` dedos do pé;
- `jE`, `jD` para onde o joelho aponta; `b`, `br` posição e giro da prancha.
Uma chave só cita o que muda: cada controle tem a sua própria curva.
"""
import numpy as np

from esqueleto import FINOS, NOMES, PAI, eixo_angulo, matriz, quat, ry, slerp, unit
from pose import DEDOS, DOBRA, FPS, POLEGAR, REST, SOLA, Pose, braco, euler, levar_mao, levar_pe, perna

FRENTE_PE = {l: unit((REST[f"dedos_{l}"] - REST[f"pe_{l}"]) * [1, 0, 1]) for l in "ED"}
ABERTURA = {l: np.degrees(np.arctan2(FRENTE_PE[l][0], FRENTE_PE[l][2])) for l in "ED"}
PADRAO = {
    "q": [0, -0.012, 0], "qr": [0, 0, 0], "co": [2, 0, 0], "pt": [2, 0, 0], "ca": [0, 0, 0],
    "mE": [0.07, -0.49, 0.06], "mD": [0.07, -0.49, 0.06], "cE": [0.5, 0, -1], "cD": [0.5, 0, -1],
    "uE": [5, 0, 0], "uD": [5, 0, 0], "oE": [0, 0], "oD": [0, 0],
    "pE": [-0.075, 0, 0], "pD": [-0.075, 0, 0], "fE": [0, 9, 0], "fD": [0, 9, 0], "dE": [0], "dD": [0],
    "jE": [0.16, 0, 1], "jD": [0.16, 0, 1], "b": [0, 0, 0], "br": [0, 0, 0],
}
PRANCHA = {"pE": [0, 0, 0.27], "pD": [0, 0, -0.27], "fE": [0, 0, 0], "fD": [0, 0, 0]}


def curva(pontos, t, periodo=None):
    """Hermite por diferenças finitas, com tempos desiguais; com `periodo`, a curva fecha."""
    ts = np.array([p[0] for p in pontos], float)
    xs = np.array([p[1] for p in pontos], float)
    if len(ts) == 1:
        return xs[0]
    if periodo:
        ts = np.concatenate([ts[-2:] - periodo, ts, ts[:2] + periodo])
        xs = np.concatenate([xs[-2:], xs, xs[:2]])
    if t <= ts[0]:
        return xs[0]
    if t >= ts[-1]:
        return xs[-1]
    i = int(np.searchsorted(ts, t, "right") - 1)

    def inclina(k):
        if k == 0 or k == len(ts) - 1:
            return np.zeros(xs.shape[1])
        a, b = (xs[k] - xs[k - 1]) / (ts[k] - ts[k - 1]), (xs[k + 1] - xs[k]) / (ts[k + 1] - ts[k])
        # Onde o movimento vira, a tangente é zero: a curva não passa do ponto da chave.
        return np.where(a * b <= 0, 0, 2 * a * b / np.where(np.abs(a + b) < 1e-9, 1, a + b))

    h = ts[i + 1] - ts[i]
    u = (t - ts[i]) / h
    return ((2 * u ** 3 - 3 * u ** 2 + 1) * xs[i] + (u ** 3 - 2 * u ** 2 + u) * h * inclina(i)
            + (-2 * u ** 3 + 3 * u ** 2) * xs[i + 1] + (u ** 3 - u ** 2) * h * inclina(i + 1))


def montar(c, maos="peito", pes="chao", cabeca="mundo"):
    """Uma pose a partir dos controles já interpolados."""
    p = Pose()
    p.q = REST["quadril"] + c["q"]
    rq = p.r["quadril"] = euler(c["qr"])
    p.r["coluna"] = rq @ euler(c["co"])
    rp = p.r["peito"] = p.r["coluna"] @ euler(c["pt"])
    p.r["cabeca"] = (rp if cabeca == "peito" else np.eye(3)) @ euler(c["ca"])
    p.r["pescoco"] = matriz(slerp(quat(rp), quat(p.r["cabeca"]), 0.5))
    rb = euler(c["br"])
    if pes == "prancha":
        p.pes = np.array(c["b"], float), rb
    for l, s in (("E", 1), ("D", -1)):
        lado = np.array([s, 1, 1.0])
        pe, f, joelho = np.array(c["p" + l], float), c["f" + l], np.array(c["j" + l], float) * lado
        if pes == "prancha":
            # Prancha apontada para +Z, pé esquerdo na frente e o peito virado para -X.
            abre = -90 + (14 if l == "E" else -8) + f[1] * s
            alvo = c["b"] + rb @ (pe * [1, 1, 1] + [0.045, SOLA[l], 0])
            r = rb @ ry(abre) @ euler([f[0], 0, f[2]]) @ ry(-ABERTURA[l])
            polo = rb @ ry(abre) @ np.array([0, 0.15, 1.0]) + [0, 0, 0.35 * s]
        elif pes == "quadril":
            alvo = p.pos(f"coxa_{l}") + rq @ (pe * lado)
            r = rq @ euler([f[0], f[1] * s, f[2] * s]) @ ry(-ABERTURA[l])
            polo = rq @ joelho
        else:
            alvo = REST[f"pe_{l}"] + pe * lado
            r = euler([f[0], f[1] * s, f[2] * s]) @ ry(-ABERTURA[l])
            polo = ry(c["qr"][1] * 0.5 + f[1] * s * 0.6) @ joelho
        perna(p, l, alvo, polo, r, float(c["d" + l][0]))
        m, cot = np.array(c["m" + l], float), np.array(c["c" + l], float) * lado
        if maos == "peito":
            alvo, polo = p.pos("peito") + rp @ (REST[f"braco_{l}"] - REST["peito"] + m * lado), rp @ cot
        elif maos == "prancha" and l == "D":
            alvo, polo = c["b"] + rb @ m, rp @ cot
        elif maos == "prancha":
            alvo, polo = p.pos("peito") + rp @ (REST[f"braco_{l}"] - REST["peito"] + m * lado), rp @ cot
        else:
            alvo, polo = m, rq @ cot
        mao = c.get("v" + l)
        braco(p, l, alvo, polo, None if mao is None else (mao[:3], mao[3:]), c["u" + l], c["o" + l])
    return p


def animar(duracao, chaves, repete, fixo=None, extra=None, **modo):
    """Interpola as chaves e devolve uma pose a cada 1/30 s."""
    n = round(duracao * FPS)
    ini = PADRAO | (PRANCHA if modo.get("pes") == "prancha" else {}) | (fixo or {})
    linhas = {}
    for ch in chaves:
        for k, v in ch.items():
            if k != "t":
                linhas.setdefault(k, []).append((ch["t"], v))
    poses = []
    for i in range(n + 1):
        t = i / FPS
        c = {k: np.array(v, float) for k, v in ini.items()}
        for k, pts in linhas.items():
            c[k] = curva(sorted(pts, key=lambda x: x[0]), t % duracao if repete else t, duracao if repete else None)
        if extra:
            extra(c, (t / duracao) * 2 * np.pi)
        poses.append(montar(c, **modo))
    return poses


# ---------------------------------------------------------------- ajustes sobre poses prontas

_ABAIXO = {}


def descendentes(osso):
    if osso not in _ABAIXO:
        s = [osso]
        for n in NOMES:
            if PAI[n] in s:
                s.append(n)
        _ABAIXO[osso] = s
    return _ABAIXO[osso]


def girar(p, osso, r):
    """Gira um osso e tudo o que pende dele, no mundo."""
    for n in descendentes(osso):
        p.r[n] = r @ p.r[n]


def sola(p, l):
    """Pontos mais baixos do calçado: calcanhar, planta e bico."""
    f, a, b = FRENTE_PE[l], p.pos(f"pe_{l}"), p.pos(f"dedos_{l}")
    baixo = np.array([0, -SOLA[l], 0])
    z = (REST[f"dedos_{l}"] - REST[f"pe_{l}"]) @ f
    planta = np.array([0, -REST[f"dedos_{l}"][1], 0])
    return np.array([a + p.r[f"pe_{l}"] @ (baixo - f * 0.078), b + p.r[f"dedos_{l}"] @ planta,
                     b + p.r[f"dedos_{l}"] @ (planta + f * (0.182 - z))])


# Volumes que podem tocar o chão além dos pés: osso, centro a partir dele e raio.
VOLUMES = [("cabeca", (0, .11, .015), .115), ("peito", (0, .13, -.02), .065), ("coluna", (0, 0, -.01), .055),
           ("quadril", (0, -.05, -.015), .070), ("braco_E", (0, 0, 0), .06), ("braco_D", (0, 0, 0), .06),
           ("antebraco_E", (0, 0, 0), .030), ("antebraco_D", (0, 0, 0), .030)]


def fundo_do_corpo(p):
    return min((p.pos(o) + p.r[o] @ np.array(c, float))[1] - r for o, c, r in VOLUMES)


def encostar(poses, de=0, ate=-9, passagem=3):
    """Sobe o corpo que entraria no chão; entre os quadros `de` e `ate`, também desce o que ficaria no ar."""
    baixo = np.array([min(fundo_do_corpo(p), *(sola(p, l)[:, 1].min() for l in "ED")) for p in poses])
    i = np.arange(len(poses))
    k = np.clip(np.minimum(i - de, ate - i) / passagem + 1, 0, 1)
    sobe = np.where(baixo > 0, -baixo * k, -baixo)
    if ate < 0:  # sem rolamento o corpo se move devagar: a troca da parte que encosta não pode dar um tranco
        sobe = np.convolve(np.pad(sobe, 2, mode="edge"), [1, 4, 6, 4, 1], "valid") / 16
    for p, y in zip(poses, sobe):
        p.q[1] += y
    return poses


def alinhar_bracos(poses):
    """Gira o braço no próprio eixo até a articulação do cotovelo bater com a dobra. Nenhum ponto sai do lugar."""
    for p in poses:
        for l in "ED":
            u = unit(p.pos(f"antebraco_{l}") - p.pos(f"braco_{l}"))
            c = np.cross(u, unit(p.pos(f"mao_{l}") - p.pos(f"antebraco_{l}")))
            eixo = p.r[f"braco_{l}"] @ DOBRA[l]
            k = np.clip(np.linalg.norm(c) / 0.4, 0, 1)  # braço reto não tem dobra para seguir
            p.r[f"braco_{l}"] = eixo_angulo(u, k * np.arctan2(np.cross(eixo, c) @ u, eixo @ c)) @ p.r[f"braco_{l}"]
    return poses


BARRA = 0.105  # raio da calça larga no tornozelo


def fundo_da_barra(p, l):
    """Parte mais baixa da barra da calça com a perna deitada; de pé, quem encosta é a sola."""
    eixo = unit(p.pos(f"canela_{l}") - p.pos(f"pe_{l}"))
    deitado = np.clip((0.8 - p.r[f"pe_{l}"][1, 1]) / 0.4, 0, 1)
    return p.pos(f"pe_{l}")[1] - BARRA * np.sqrt(max(1 - eixo[1] ** 2, 0)) * deitado


def assentar(poses, folga=0.0):
    """Levanta o pé ou a mão que entraria no chão, sem mexer no resto do corpo."""
    for p in poses:
        for l in "ED":
            fundo = min(sola(p, l)[:, 1].min(), fundo_da_barra(p, l))
            if fundo < folga:
                levar_pe(p, l, p.pos(f"pe_{l}") + [0, folga - fundo, 0])
            punho = p.pos(f"mao_{l}")
            fundo = min(punho[1] - .03, (punho + p.r[f"mao_{l}"] @ DEDOS[l] * .17)[1] - .034)
            if fundo < folga:
                levar_mao(p, l, punho + [0, folga - fundo, 0])
    return poses


# Perna vestida, em cápsulas: de que osso a que osso e o raio em cada ponta.
PERNA = [("coxa", "canela", .140, .125), ("canela", "pe", .115, .105)]
ASSENTO = [([.09, -.05, -.02], .115), ([.08, -.07, -.06], .10)]  # no osso do quadril: de um lado ao outro, e o raio
# Mão e antebraço em bolas: metros do punho rumo aos dedos, ou fração do cotovelo ao punho, e raio.
MAO = [(.02, .028), (.08, .038), (.13, .024), (.175, .014)]
ANTEBRACO = [(.08, .050), (.35, .045), (.65, .038)]
SUAVE = np.array([1, 10, 45, 120, 210, 252, 210, 120, 45, 10, 1]) / 1024


def _invade(p, l):
    """O maior empurrão que tira mão e antebraço de dentro das pernas, já em deslocamento do punho."""
    s = 1 if l == "E" else -1
    dedos, punho, cotovelo = p.r[f"mao_{l}"] @ DEDOS[l], p.pos(f"mao_{l}"), p.pos(f"antebraco_{l}")
    bolas = [(punho + dedos * d, r, 1) for d, r in MAO]
    bolas.append((p.pos(f"polegar_{l}") + p.r[f"mao_{l}"] @ POLEGAR[l] * .05, .028, 1))
    bolas += [(cotovelo + (punho - cotovelo) * k, r, min(1 / k, 3)) for k, r in ANTEBRACO]
    fora = p.r["peito"] @ np.array([s * .8, 0, .6])
    pior, empurra = 0, np.zeros(3)
    corpo = [(p.pos(f"{a}_{x}"), p.pos(f"{b}_{x}"), ra, rb) for x in "ED" for a, b, ra, rb in PERNA]
    corpo += [(p.q + p.r["quadril"] @ np.array(c), p.q + p.r["quadril"] @ (c * np.array([-1, 1, 1])), r, r) for c, r in ASSENTO]
    for a, b, ra, rb in corpo:
        eixo = b - a
        for c, r, alavanca in bolas:
            t = np.clip((c - a) @ eixo / (eixo @ eixo), 0, 1)
            d = c - a - eixo * t
            longe, raio = np.linalg.norm(d), ra + (rb - ra) * t + r
            falta = (raio - longe) * alavanca
            if falta > pior:
                # Perto do miolo da perna o lado de sair não é claro: vale o de fora do corpo.
                k = min(longe / raio, 1)
                rumo = d / max(longe, 1e-6) * k + fora * (1 - k)
                pior, empurra = falta, unit(rumo) * falta
    return empurra


def afastar(poses, repete=False, vezes=30):
    """Tira das pernas a mão e o antebraço que entrariam nelas. O desvio cresce e some aos poucos, sem tranco."""
    n = len(poses) - 1 if repete else len(poses)
    for l in "ED":
        punhos = [p.pos(f"mao_{l}") for p in poses[:n]]
        carga = desvio = np.zeros((n, 3))
        for volta in range(vezes):
            novo = np.array([_invade(p, l) for p in poses[:n]])
            if not novo.any():
                break
            carga = carga + novo
            borda = np.pad(carga, ((5, 5), (0, 0)), mode="wrap" if repete else "edge")
            desvio = np.stack([np.convolve(x, SUAVE, "valid") for x in borda.T], 1)
            for p, a, d in zip(poses, punhos, desvio):
                levar_mao(p, l, a + d)
            if volta < vezes * .6:  # primeiro o desvio se espalha pelos quadros vizinhos; depois só cresce onde falta
                carga = desvio
        if repete:
            levar_mao(poses[-1], l, punhos[0] + desvio[0])
    return poses


def firmar(poses, velocidade, perto=0.03):
    """Num ciclo de andar, o pé apoiado recua exatamente na velocidade do clipe: no jogo ele não escorrega."""
    n = len(poses) - 1
    for l in "ED":
        s = np.array([sola(p, l) for p in poses])
        apoio = s[:n, :, 1].min(1) < perto
        muda = np.zeros(n)
        inicios = [i for i in range(n) if apoio[i] and not apoio[i - 1]]
        nos = []
        for i in inicios:
            fim = i
            o = [0.0]
            while apoio[(fim + 1) % n] and fim + 1 < i + n:
                a, b = s[fim % n], s[(fim + 1) % n]
                k = int((a[:, 1] + b[:, 1]).argmin())
                o.append(o[-1] - velocidade / FPS - (b[k, 2] - a[k, 2]))
                fim += 1
            o = np.array(o) - np.mean(o)
            muda[np.arange(i, fim + 1) % n] = o
            nos.append((i, fim, o[0], o[-1]))
        for k, (_, fim, _, sai) in enumerate(nos):
            prox = nos[(k + 1) % len(nos)]
            ate = prox[0] + (n if prox[0] <= fim else 0)
            for i in range(fim + 1, ate):
                u = (i - fim) / (ate - fim)
                muda[i % n] = sai + (prox[2] - sai) * u * u * (3 - 2 * u)
        for i, p in enumerate(poses):
            levar_pe(p, l, p.pos(f"pe_{l}") + [0, 0, muda[i % n]], esticar=True)
    return poses


def misturar(a, b, k):
    """Pose entre `a` e `b`, por rotação local."""
    o = Pose()
    for n in NOMES:
        if n.startswith("encaixe") or n in FINOS:
            continue
        pa, pb = (a.r[PAI[n]], b.r[PAI[n]]) if PAI[n] else (np.eye(3), np.eye(3))
        q = matriz(slerp(quat(pa.T @ a.r[n]), quat(pb.T @ b.r[n]), k))
        o.r[n] = (o.r[PAI[n]] if PAI[n] else np.eye(3)) @ q
    o.q = a.q * (1 - k) + b.q * k
    return o
