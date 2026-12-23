"""As 35 animações do contrato. Rodar com gerar.py."""
import numpy as np

from controles import afastar, alinhar_bracos, animar, assentar, curva, encostar, firmar, girar, misturar
from esqueleto import eixo_angulo, rx, ry, rz
from pose import (DESVIO, DOBRA, FPS, REST, abrir_boca, braco, euler, fechar, gravar as gravar_glb, levar_pe, pronto,
                  segurar)

ALTURA = REST["quadril"][1]
CLIPES = {}


def clipe(repete, **extras):
    def registrar(f):
        CLIPES[f.__name__] = (f, {"repete": repete, **extras})
        return f
    return registrar


def seno(fase, n=1, desloc=0.0):
    return np.sin(n * fase + desloc)


# ---------------------------------------------------------------- a pé (base da Quaternius)

@clipe(True)
def parado():
    return assentar(pronto("Idle_Loop"))


@clipe(True, velocidade=1.05)
def andar():
    ps = pronto("Walk_Loop")
    n = len(ps) - 1
    for i, p in enumerate(ps):  # ombros mais soltos que os do original
        f = 2 * np.pi * i / n
        girar(p, "peito", ry(-5 * np.cos(f)))
        girar(p, "cabeca", ry(5 * np.cos(f)))
    return assentar(firmar(assentar(ps), 1.05))


def soltar_corrida(ps, ergue, abre, estica):
    """Ergue o tronco e solta os braços para fora, sem tirar os pés do lugar. Tudo em graus."""
    for p in ps:
        pes = {l: (p.pos(f"pe_{l}"), p.r[f"pe_{l}"].copy(), p.r[f"dedos_{l}"].copy()) for l in "ED"}
        girar(p, "quadril", rx(-ergue * .30))
        for l, (onde, pe, dedos) in pes.items():
            levar_pe(p, l, onde)
            p.r[f"pe_{l}"], p.r[f"dedos_{l}"] = pe, dedos
        girar(p, "coluna", rx(-ergue * .38))
        girar(p, "peito", rx(-ergue * .32))
        girar(p, "pescoco", rx(ergue * .45))
        girar(p, "cabeca", rx(ergue * .40))
        rp = p.r["peito"]
        for l, s in (("E", 1), ("D", -1)):
            girar(p, f"braco_{l}", rp @ rx(ergue * .75) @ rz(s * abre) @ rp.T)  # o tronco subiu; as mãos, não
            girar(p, f"antebraco_{l}", eixo_angulo(p.r[f"braco_{l}"] @ DOBRA[l], np.radians(-estica)))
    return ps


@clipe(True, velocidade=6.2)
def correr():
    return assentar(firmar(assentar(soltar_corrida(pronto("Jog_Fwd_Loop"), 26, 16, 22)), 6.2))


@clipe(True, velocidade=9.3)
def correr_rapido():
    ps = pronto("Sprint_Loop")
    for p in ps:
        p.q[1] -= .010
    return assentar(firmar(assentar(soltar_corrida(ps, 22, 14, 14)), 9.3))


NO_ALTO = 0.10  # no ar o corpo sobe isto, para a ponta do pé esticado não passar da origem


@clipe(False)
def pular():
    """Impulso e subida. A altura é do motor: aqui o quadril fica perto da altura de pé."""
    ps = pronto("Jump_Start")[6:24]
    for i, p in enumerate(ps):
        k = i / (len(ps) - 1)
        p.q[1] = min(p.q[1], ALTURA - 0.03) + NO_ALTO * k * k * (3 - 2 * k)
    return assentar(afastar(ps))


@clipe(True)
def ar():
    ps = pronto("Jump_Loop")
    n = len(ps) - 1
    for i, p in enumerate(ps):
        f = 2 * np.pi * i / n
        p.q[1] += NO_ALTO
        for l, s in (("E", 1), ("D", -1)):
            girar(p, f"braco_{l}", euler([0, 0, -s * 9 * np.sin(2 * f + (0.6 if s > 0 else 0))]))
            girar(p, f"coxa_{l}", rx(6 * np.sin(2 * f + (0 if s > 0 else 1.7))))
    return ps


@clipe(False)
def cair_no_chao():
    return assentar(afastar(assentar(pronto("Jump_Land")[2:30])))


@clipe(False)
def rolar():
    ps = pronto("Roll")[4:36]
    for p in ps:  # o original é um mergulho alto; aqui o corpo passa rente ao chão
        p.q[1] -= 0.55 * max(p.q[1] - ALTURA * 0.72, 0)
    return alinhar_bracos(assentar(afastar(assentar(alinhar_bracos(encostar(ps, 8, 20, 5))))))


@clipe(True, velocidade=0.42)
def empurrar():
    ps = pronto("Push_Loop")
    for p in ps:
        p.q[1] -= .024
    return assentar(firmar(assentar(ps), .42))


@clipe(False)
def tropecar():
    """Prende o pé direito, quase cai para a frente, dá dois passos longos e se apruma."""
    ch = [
        dict(t=0, q=[0, -.05, 0], qr=[14, 6, 0], co=[6, 0, 0], pt=[6, -14, 0], ca=[4, 0, 0],
             mE=[.10, -.30, .30], mD=[.22, -.34, -.20], pE=[-.09, .02, .26], fE=[-8, 0, 0], pD=[-.09, .16, -.42], fD=[60, 0, 0], dD=[0]),
        dict(t=.13, q=[0, -.07, .02], qr=[24, 2, -4], co=[14, 0, 0], pt=[10, 4, 0], ca=[14, 0, 0],
             mE=[.34, -.12, .20], mD=[.36, -.16, .10], pE=[-.09, 0, -.05], fE=[0, 0, 0], pD=[-.08, .05, -.40], fD=[42, 0, 0], dD=[25]),
        dict(t=.30, q=[0, -.16, .06], qr=[42, -8, -8], co=[22, 0, 0], pt=[14, 10, 0], ca=[22, 4, 0],
             mE=[.30, .10, .42], mD=[.42, .14, .26], pE=[-.09, .05, -.44], fE=[45, 0, 0], dE=[30], pD=[-.05, .13, .22], fD=[-4, 8, 0], dD=[0]),
        dict(t=.43, q=[-.02, -.24, .07], qr=[44, -10, -6], co=[20, 0, 0], pt=[12, 6, 0], ca=[16, 6, 0],
             mE=[.44, .16, .20], mD=[.40, -.06, .34], pE=[-.08, .20, -.40], fE=[55, 0, 0], dE=[0], pD=[-.05, 0, .30], fD=[0, 8, 0]),
        dict(t=.62, q=[0, -.20, .05], qr=[34, 8, 6], co=[16, 0, 0], pt=[10, -10, 0], ca=[10, 0, 0],
             mE=[.42, -.02, -.12], mD=[.32, .10, .36], pE=[-.05, .12, .30], fE=[-6, 6, 0], pD=[-.08, .04, -.34], fD=[42, 0, 0], dD=[28]),
        dict(t=.74, q=[.01, -.17, .03], qr=[28, 9, 5], co=[12, 0, 0], pt=[8, -8, 0], ca=[6, 0, 0],
             mE=[.38, -.18, -.16], mD=[.28, -.12, .36], pE=[-.05, 0, .28], fE=[0, 6, 0], pD=[-.08, .22, -.36], fD=[58, 0, 0], dD=[0]),
        dict(t=1.0, q=[0, -.05, 0], qr=[14, 6, 0], co=[6, 0, 0], pt=[6, -14, 0], ca=[4, 0, 0],
             mE=[.10, -.30, .30], mD=[.22, -.34, -.20], pE=[-.09, 0, -.12], fE=[4, 0, 0], pD=[-.09, .16, .10], fD=[10, 0, 0]),
    ]
    return assentar(animar(1.0, ch, False, fixo=dict(cE=[.8, .1, -.7], cD=[.8, .1, -.7], uE=[-12, 0, 0], uD=[-12, 0, 0])))


# ---------------------------------------------------------------- prancha

BASE_PRANCHA = dict(
    q=[.085, -.17, -.01], qr=[17, -74, 0], co=[16, 8, 0], pt=[13, 24, 0], ca=[6, -14, 0],
    mE=[.30, -.27, .28], mD=[.42, -.20, .16], cE=[.9, -.1, -.6], cD=[.9, -.1, -.6], uE=[8, 0, 0], uD=[8, 0, 0])


def na_prancha(duracao, chaves, repete, fixo=None, extra=None, maos="peito"):
    ps = animar(duracao, chaves, repete, BASE_PRANCHA | (fixo or {}), extra, pes="prancha", maos=maos)
    return afastar(ps, repete) if maos == "peito" else ps


@clipe(True, encaixe="pes")
def prancha_base():
    def solto(c, f):
        c["q"] += [.006 * seno(f), -.022 * (1 - np.cos(2 * f)) / 2, .010 * seno(f, 1, 1)]
        c["qr"] += [3 * seno(f, 2, .5), 2 * seno(f), 2 * seno(f, 1, 2)]
        c["pt"] += [3 * seno(f, 2, 1.1), 4 * seno(f, 1, .4), 0]
        c["mE"] += [.03 * seno(f, 1, .7), .035 * seno(f, 2, -.4), .02 * seno(f)]
        c["mD"] += [.03 * seno(f, 1, 2.0), .035 * seno(f, 2, -.9), .03 * seno(f, 1, 1)]
        c["br"] += [1.0 * seno(f, 2), 0, 2.0 * seno(f, 1, .3)]
    return na_prancha(1.6, [], True, extra=solto)


def _curva(lado):
    """Curva com o corpo jogado para dentro; +1 esquerda (calcanhar), -1 direita (ponta dos pés)."""
    if lado > 0:
        fixo = dict(q=[.30, -.30, -.02], qr=[30, -66, 9], co=[20, 6, 0], pt=[12, 26, 0], ca=[2, 8, 10],
                    br=[0, 0, 24], mE=[.42, -.10, .22], mD=[.47, -.14, .18], b=[0, .02, 0])
    else:
        fixo = dict(q=[-.20, -.25, 0], qr=[-4, -80, -16], co=[14, 6, 0], pt=[14, 20, 0], ca=[2, -20, -12],
                    br=[0, 0, -24], mE=[.36, -.26, .26], mD=[.44, .02, .02], b=[0, .02, 0])

    def solto(c, f):
        c["q"] += [.012 * seno(f) * lado, -.016 * seno(f, 2), .008 * seno(f, 1, 1)]
        c["qr"] += [2 * seno(f, 2, .5), 2 * seno(f, 1, .4), 0]
        c["pt"] += [2 * seno(f, 2, 1), 3 * seno(f, 1, 1), 0]
        c["mE"] += [.03 * seno(f, 1, .5), .03 * seno(f, 2), .02 * seno(f)]
        c["mD"] += [.03 * seno(f, 1, 1.5), .03 * seno(f, 2, 1), .02 * seno(f)]
        c["br"] += [0, 0, 1.6 * seno(f, 2, .8)]
    return na_prancha(1.2, [], True, fixo, solto)


@clipe(True, encaixe="pes")
def prancha_esquerda():
    return _curva(1)


@clipe(True, encaixe="pes")
def prancha_direita():
    return _curva(-1)


@clipe(True, encaixe="pes")
def prancha_agachar():
    fixo = dict(q=[.17, -.40, -.02], qr=[34, -70, 0], co=[26, 6, 0], pt=[16, 22, 0], ca=[6, -8, 0],
                mE=[.28, -.24, .36], mD=[.44, -.14, .22])

    def solto(c, f):
        c["q"] += [0, -.012 * seno(f, 2), .006 * seno(f)]
        c["pt"] += [2 * seno(f, 2, 1), 2 * seno(f), 0]
        c["mE"] += [.012 * seno(f), .02 * seno(f, 2, .5), 0]
        c["mD"] += [.012 * seno(f, 1, 1), .02 * seno(f, 2, 1), 0]
        c["br"] += [1.2 * seno(f, 2), 0, 1.2 * seno(f)]
    return na_prancha(1.0, [], True, fixo, solto)


NO_AR = dict(q=[.09, -.06, -.03], b=[0, .16, 0], br=[-14, 0, 6], qr=[10, -62, -4], co=[4, 4, 0], pt=[2, 16, 0], ca=[12, -6, 0],
             mE=[.44, .16, .10], mD=[.30, .42, .04], cE=[.7, -.6, -.4], cD=[.9, .1, -.5], uE=[-10, 0, 0], uD=[-14, 0, 0])


@clipe(True, encaixe="pes")
def prancha_ar():
    def solto(c, f):
        c["br"] += [5 * seno(f), 0, 5 * seno(f, 1, 1.2)]
        c["b"] += [0, .025 * seno(f, 1, .4), 0]
        c["qr"] += [4 * seno(f, 1, .8), 3 * seno(f), 3 * seno(f, 1, 2)]
        c["pt"] += [4 * seno(f, 1, 1.6), 5 * seno(f, 1, .5), 0]
        c["mE"] += [.02 * seno(f), .10 * seno(f, 2, .2), .06 * seno(f, 1, 1)]
        c["mD"] += [.06 * seno(f, 1, .5), .05 * seno(f, 2, 1.4), .06 * seno(f, 1, 2)]
    return na_prancha(1.6, [], True, NO_AR, solto)


@clipe(False, encaixe="pes", gira=360)
def prancha_giro():
    """Volta inteira para a esquerda: enrola, recolhe os braços e abre para parar."""
    enrola = dict(q=[.13, -.20, -.02], b=[0, .10, 0], br=[-4, 0, 0], qr=[22, -84, 0], co=[12, -14, 0], pt=[8, -26, 0],
                  ca=[8, -40, 0], mE=[.02, -.18, .40], mD=[.42, .02, -.12])
    solta = dict(q=[.10, -.13, -.02], b=[0, .22, 0], br=[4, 0, 10], qr=[16, -56, -4], co=[10, 16, 0], pt=[8, 34, 0],
                 ca=[6, 38, 0], mE=[.12, -.20, .30], mD=[-.02, -.10, .40])
    ch = [dict(t=0, **{k: v for k, v in NO_AR.items() if k[0] not in "cu" or k == "ca" or k == "co"}),
          dict(t=.16, **enrola), dict(t=.45, **solta),
          dict(t=.72, **(solta | dict(co=[8, 8, 0], pt=[4, 22, 0], ca=[8, 10, 0], mE=[.36, -.06, .24], mD=[.22, .06, .28]))),
          dict(t=1.0, **{k: v for k, v in NO_AR.items() if k[0] not in "cu" or k == "ca" or k == "co"})]
    ps = na_prancha(1.0, ch, False, NO_AR)
    for i, p in enumerate(ps):
        t = i / (len(ps) - 1)
        k = np.clip((t - .10) / .82, 0, 1)
        r = ry(360 * (k * k * (3 - 2 * k)))
        girar(p, "quadril", r)
        p.q = r @ p.q
        p.pes = r @ p.pes[0], r @ p.pes[1]
    return ps


@clipe(True, encaixe="pes")
def prancha_pegada():
    """Mão de trás segura a borda entre os pés; a da frente aponta para o céu."""
    fixo = dict(q=[.03, -.33, -.05], b=[0, .26, 0], br=[-10, 0, -16], qr=[36, -70, -8], co=[32, 2, 0], pt=[18, 8, -6],
                ca=[14, -2, 0], mE=[.34, .40, -.06], cE=[.9, 0, -.4], uE=[-14, 0, 0], cD=[.9, .6, .7])

    def solto(c, f):
        c["br"] += [4 * seno(f), 0, 4 * seno(f, 1, 1)]
        # Dedos por baixo da borda, polegar por cima.
        c["mD"], dedos, palma = segurar("D", [-.140, -.030, -.05], [.50, -.87, .12], [.87, .50, 0])
        c["vD"] = np.concatenate([euler(c["br"]) @ dedos, euler(c["br"]) @ palma])
        c["qr"] += [2 * seno(f, 1, .7), 3 * seno(f), 0]
        c["mE"] += [.05 * seno(f, 1, .4), .03 * seno(f, 2), .05 * seno(f)]
    return na_prancha(1.2, [], True, fixo, solto, maos="prancha")


@clipe(True, encaixe="pes")
def surfar():
    """Base larga e baixa, braço da frente apontando a linha da onda e o de trás no alto."""
    fixo = dict(pE=[0, 0, .34], pD=[0, 0, -.33], q=[.16, -.36, -.07], qr=[20, -62, 0], co=[16, 8, 0], pt=[10, 26, 0],
                ca=[4, 0, 0], mE=[.45, -.05, .20], mD=[.45, .06, -.06], cE=[.5, -.8, -.4], cD=[.6, -.8, -.3], fD=[0, 10, 0],
                uE=[-8, 0, 0], uD=[-12, 0, 0])

    def solto(c, f):
        c["br"] += [4 * seno(f, 1, .6), 0, 7 * seno(f)]
        c["b"] += [0, .010 * seno(f, 2), 0]
        c["q"] += [.035 * seno(f, 1, .4), -.035 * seno(f, 2, .9), .035 * seno(f, 1, 1.8)]
        c["qr"] += [5 * seno(f, 2, .3), 6 * seno(f, 1, .8), 5 * seno(f, 1, .3)]
        c["pt"] += [4 * seno(f, 2, 1), 7 * seno(f, 1, 1.5), 0]
        c["mE"] += [0, .09 * seno(f, 1, 2.6), .06 * seno(f, 2)]
        c["mD"] += [-.03, .12 * seno(f, 1, -.4), .07 * seno(f, 2, 1)]
    return na_prancha(2.4, [], True, fixo, solto)


# ---------------------------------------------------------------- água e ar

@clipe(True, velocidade=1.3)
def nadar():
    ps = pronto("Swim_Fwd_Loop")
    m = np.mean([p.q[1] for p in ps[:-1]])
    for p in ps:
        p.q[1] += ALTURA - m
    return afastar(ps, True)


@clipe(True, velocidade=2.6)
def nadar_rapido():
    """Braçada alternada com o corpo rolando e a perna batendo três vezes por braço."""
    t = .96
    # Fase, mão, cotovelo e punho. O cotovelo vai na frente da mão na volta; nunca na mesma direção dela.
    volta = [(0, [-.02, .50, .10], [1, .2, -.45], [2, 0, 0]), (.14, [.06, .40, .28], [1, .2, -.45], [20, 0, 0]),
             (.30, [.02, .04, .38], [1, .3, -.3], [10, 0, 0]), (.44, [.08, -.34, .22], [1, .4, -.4], [-10, 0, 0]),
             (.54, [.14, -.46, .02], [.8, .4, -.8], [-20, 0, 0]), (.72, [.34, -.10, -.16], [.1, .8, -.9], [20, 0, 0]),
             (.88, [.20, .36, .02], [.4, 0, -1], [10, 0, 0])]
    ch = []
    for k, m, c, u in volta:
        ch.append(dict(t=k * t, mE=m, cE=c, uE=u))
        ch.append(dict(t=((k + .5) % 1) * t, mD=m, cD=c, uD=u))

    def corpo(c, f):
        c["qr"] = np.array([84 + 2 * seno(f, 2), 0, 0.0])
        rola = 24 * np.cos(f - .5)
        c["co"], c["pt"] = np.array([-3, rola * .45, 0]), np.array([-4, rola * .75, 0])
        c["ca"] = np.array([-38, -rola * .8, 0])
        c["q"] += [0, .012 * seno(f, 2), 0]
        for l, d in (("E", 0), ("D", np.pi)):
            b = seno(f, 3, d)
            c["p" + l] = np.array([-.035, -.83 + .035 * abs(b), -.03 + .15 * b])
            c["f" + l] = np.array([58 - 16 * seno(f, 3, d - .9), 0, 0])
    return animar(t, ch, True, dict(q=[0, 0, 0], jE=[.1, 0, 1], jD=[.1, 0, 1]),
                  corpo, pes="quadril", cabeca="peito")


@clipe(True)
def nadar_parado():
    ps = pronto("Swim_Idle_Loop")
    m = np.mean([p.q[1] for p in ps[:-1]])
    for p in ps:
        p.q[1] += ALTURA - m
    return ps


@clipe(True)
def queda_livre():
    """De barriga para baixo, arqueado, com o vento empurrando braços e pernas para cima."""
    fixo = dict(q=[0, 0, 0], qr=[84, 0, 0], co=[-14, 0, 0], pt=[-14, 0, 0], ca=[-34, 0, 0], mE=[.36, .24, -.10], mD=[.40, .14, -.12],
                cE=[.3, -.9, -.1], cD=[.3, -.9, -.1], uE=[-26, 0, 0], uD=[-26, 0, 0], pE=[.15, -.70, -.34], pD=[.19, -.74, -.24],
                fE=[42, 10, 0], fD=[48, 10, 0], jE=[.45, 0, 1], jD=[.45, 0, 1])

    def vento(c, f):
        c["qr"] += [5 * seno(f), 0, 7 * seno(f, 1, 1.1)]
        c["co"] += [3 * seno(f, 2), 5 * seno(f, 1, .7), 0]
        c["pt"] += [3 * seno(f, 2, 1), 6 * seno(f, 1, 1.9), 4 * seno(f)]
        c["ca"] += [5 * seno(f, 1, .5), 14 * seno(f, 1, 2.2), 0]
        c["mE"] += [.02 * seno(f, 3), .06 * seno(f, 1, .4), .045 * seno(f, 4, .2) + .05 * seno(f, 1, 2)]
        c["mD"] += [.02 * seno(f, 3, 1), .07 * seno(f, 1, 2.6), .045 * seno(f, 4, 1.9) + .05 * seno(f)]
        c["pE"] += [.03 * seno(f, 1, 1), .03 * seno(f, 2), .05 * seno(f, 3) + .05 * seno(f, 1, 2)]
        c["pD"] += [.03 * seno(f), .03 * seno(f, 2, 1), .05 * seno(f, 3, 2) + .06 * seno(f, 1, .3)]
    return animar(2.0, [], True, fixo, vento, pes="quadril", cabeca="peito")


# ---------------------------------------------------------------- sentado e montado

@clipe(True, assento=0.44, volante=[0, 0.86, 0.47])
def dirigir():
    """Mãos num volante de 34 cm, com pequenas correções."""
    fixo = dict(q=[0, .53 - ALTURA, 0], qr=[-16, 0, 0], co=[6, 0, 0], pt=[8, 0, 0], ca=[2, 0, 0], cE=[1, -.8, -.1], cD=[1, -.8, -.1],
                pE=[-.06, .06, .60], pD=[-.07, .06, .64], fE=[-28, 6, 0], fD=[-24, 6, 0], jE=[.25, 1, .6], jD=[.25, 1, .6])

    def volante(c, f):
        g = np.radians(9 * seno(f) + 4 * seno(f, 2, .8))
        centro, ax, ay = np.array([0, .86, .47]), np.array([1, 0, 0.0]), np.array([0, .88, .47])
        for l, s in (("E", 1), ("D", -1)):
            a = g + (np.pi / 2 - np.radians(72) * s)
            raio = ax * np.cos(a) + ay * np.sin(a)
            tang = (-ax * np.sin(a) + ay * np.cos(a)) * s
            # A palma encosta no aro por fora; os dedos passam por trás dele e voltam para dentro; o polegar segue o aro.
            longe = np.array([0, -.47, .88])
            punho, dedos, palma = segurar(l, centro + raio * .168, longe - raio * .17 + tang * .13, -raio - longe * .17, .012)
            c["m" + l], c["v" + l] = punho, np.concatenate([dedos, palma])
        c["qr"] += [.8 * seno(f, 3), 0, 1.5 * seno(f)]
        c["pt"] += [1.2 * seno(f, 4), 2 * seno(f, 1, .3), 2 * seno(f, 1, .5)]
        c["ca"] += [1.5 * seno(f, 3, 1), 7 * seno(f, 1, -.4), 0]
        c["q"] += [0, .004 * seno(f, 5), 0]
    return animar(2.0, [], True, fixo, volante, maos="mundo")


def _montado(fixo, solto, duracao=1.2):
    base = dict(q=[0, .58 - ALTURA, 0], pE=[.20, -.50, -.10], pD=[.20, -.50, -.10], fE=[20, 14, 8], fD=[20, 14, 8],
                jE=[1, .15, .95], jD=[1, .15, .95])
    return animar(duracao, [], True, base | fixo, solto, maos="mundo", pes="quadril")


@clipe(True, assento=0.46)
def montar():
    """Pernas abraçando a montaria, tronco à frente e mãos no pescoço dela."""
    fixo = dict(qr=[14, 0, 0], co=[14, 0, 0], pt=[10, 0, 0], ca=[4, 0, 0], cE=[1, -.2, -.5], cD=[1, -.2, -.5],
                vE=[-.35, -.5, .8, -.75, -.55, -.1], vD=[.35, -.5, .8, .75, -.55, -.1])

    def galope(c, f):
        y = .020 * seno(f)
        c["q"] += [0, y, .012 * seno(f, 1, 1)]
        c["qr"] += [5 * seno(f, 1, .8), 0, 1.5 * seno(f, 1, 2)]
        c["pt"] += [4 * seno(f, 1, -.4), 0, 0]
        c["mE"], c["mD"] = np.array([.13, .70 + y * .5, .42]), np.array([-.13, .70 + y * .5, .42])
        for l, d in (("E", 0), ("D", .5)):
            c["p" + l] += [.012 * seno(f, 1, d), .015 * seno(f, 1, 1 + d), .035 * seno(f, 1, 2 + d)]
    return _montado(fixo, galope)


@clipe(True, assento=0.46)
def montar_garupa():
    """Atrás de quem conduz: mais ereto, com as mãos na cintura dele."""
    fixo = dict(qr=[4, 0, 0], co=[6, 0, 0], pt=[4, 0, 0], ca=[2, 8, 0], cE=[1, -.4, -.3], cD=[1, -.4, -.3],
                vE=[-.45, .05, .9, -.9, -.1, -.4], vD=[.45, .05, .9, .9, -.1, -.4], pE=[.21, -.48, -.02], pD=[.21, -.48, -.02])

    def solto(c, f):
        y = .022 * seno(f, 1, -.35)
        c["q"] += [0, y, 0]
        c["qr"] += [4 * seno(f, 1, .4), 0, 2 * seno(f, 1, 1.6)]
        c["pt"] += [4 * seno(f, 1, -.8), 3 * seno(f, 1, .5), 0]
        c["ca"] += [2 * seno(f, 1, 1), 4 * seno(f), 0]
        c["mE"], c["mD"] = np.array([.16, .82 + .018 * seno(f), .38]), np.array([-.16, .82 + .018 * seno(f), .38])
        for l, d in (("E", 0), ("D", .7)):
            c["p" + l] += [.012 * seno(f, 1, d), .02 * seno(f, 1, 1 + d), .045 * seno(f, 1, 2 + d)]
    return _montado(fixo, solto)


@clipe(True, velocidade=0.60, parede=0.40)
def escalar():
    """Subida em tronco ou parede a 40 cm: mão e pé opostos puxam enquanto os outros procuram apoio."""
    t = 1.2
    v = .60
    z = .40

    def subir(c, f):
        k = f / (2 * np.pi)
        for l, s, d in (("E", 1, 0), ("D", -1, .5)):
            u = (k + d) % 1
            apoio = .62
            alto, percurso = 1.93, v * t * apoio
            if u < apoio:
                y, longe = alto - percurso * (u / apoio), 0
            else:
                w = (u - apoio) / (1 - apoio)
                y = alto - percurso * (1 - w * w * (3 - 2 * w))
                longe = np.sin(np.pi * w)
            c["m" + l] = np.array([s * (.21 + .05 * longe), y, z - .055 - .11 * longe])
            c["v" + l] = np.array([-s * .12, 1, .10 - .15 * longe, 0, .05, 1])
            u = (k + d + .5) % 1
            alto = .56
            if u < apoio:
                y, longe = alto - percurso * (u / apoio), 0
            else:
                w = (u - apoio) / (1 - apoio)
                y = alto - percurso * (1 - w * w * (3 - 2 * w))
                longe = np.sin(np.pi * w)
            c["p" + l] = np.array([-.02 + .05 * longe, y - REST["pe_E"][1] + .02, .235 - .12 * longe])
            c["f" + l] = np.array([-22 + 26 * longe, 22, 0])
            c["d" + l] = np.array([22 * (1 - longe)])
        c["q"] = np.array([.035 * np.cos(f - .7), -.02 + .015 * seno(f, 2), -.02 + .012 * seno(f, 2, 1)])
        c["qr"] = np.array([8, 7 * np.cos(f - .5), -7 * np.cos(f - .5)])
        c["co"], c["pt"] = np.array([3, -4 * np.cos(f - .5), 5 * np.cos(f - .5)]), np.array([0, -8 * np.cos(f - .4), 9 * np.cos(f - .4)])
        c["ca"] = np.array([-24, 10 * np.cos(f - .2), 0])
    return animar(t, [], True, dict(cE=[1, -.7, -.2], cD=[1, -.7, -.2], jE=[.75, .2, 1], jD=[.75, .2, 1]), subir, maos="mundo")


# ---------------------------------------------------------------- chão, espera e festa

@clipe(True)
def caido():
    """Deitado de costas, respirando fundo."""
    n = round(2.4 * FPS)
    ps = []
    for i in range(n + 1):
        f = 2 * np.pi * i / n
        p = pronto("LayToIdle")[0]
        girar(p, "peito", rx(-2.2 * (1 - np.cos(f)) / 2))
        girar(p, "cabeca", rx(2.2 * (1 - np.cos(f)) / 2) @ euler([0, 0, 5 * np.sin(f)]))
        ps.append(p)
    return assentar(encostar(ps))


@clipe(False)
def levantar():
    return assentar(afastar(assentar(encostar(pronto("LayToIdle")))))


@clipe(True)
def olhar_em_volta():
    """Olha para a esquerda, protege os olhos com a mão e varre o horizonte até a direita."""
    ps = pronto("Idle_Loop")[:-1]
    n = 120
    saida = []
    # tempo, (para onde olha, quanto a mão subiu)
    chaves = [(0, (0, 0)), (.10, (30, 0)), (.26, (42, 0)), (.36, (36, .55)), (.48, (20, 1)), (.70, (-46, 1)),
              (.82, (-46, .8)), (.93, (-8, .1)), (1, (0, 0))]
    for i in range(n + 1):
        t = i / n
        k = t * 2 * len(ps)
        a, b = ps[int(k) % len(ps)], ps[(int(k) + 1) % len(ps)]
        p = misturar(a, b, k % 1)
        g, m = curva(chaves, t)
        girar(p, "coluna", ry(g * .12))
        girar(p, "peito", ry(g * .22))
        girar(p, "pescoco", ry(g * .28))
        girar(p, "cabeca", ry(g * .38) @ rx(-3))
        if m > .001:
            antes = p.copia()
            r = p.r["cabeca"]
            olho = p.pos("cabeca") + r @ np.array([-.075, .125, .145])
            braco(p, "D", olho, p.r["peito"] @ np.array([-1, -.55, .15]),
                  (r @ np.array([.85, .12, .35]), r @ np.array([.1, -1, -.05])))
            p = misturar(antes, p, m)
        saida.append(p)
    return assentar(saida)


@clipe(True)
def vitoria():
    """Dois pulos com os punhos no alto; no segundo, soco no ar."""
    alto, baixo = [.13, .47, .06], [.26, -.12, .30]
    ch = [
        dict(t=0, q=[0, -.17, 0], qr=[12, 0, 0], co=[10, 0, 0], pt=[8, 0, 0], ca=[4, 0, 0], mE=baixo, mD=baixo, pE=[-.04, 0, 0], pD=[-.04, 0, 0], fE=[0, 12, 0], fD=[0, 12, 0], dE=[0], dD=[0]),
        dict(t=.17, q=[0, .02, 0], qr=[0, 0, 0], co=[-4, 0, 0], pt=[-6, 0, 0], ca=[-10, 0, 0], mE=[.28, .34, .16], mD=[.28, .34, .16], pE=[-.04, .05, 0], pD=[-.04, .05, 0], fE=[30, 12, 0], fD=[30, 12, 0], dE=[26], dD=[26]),
        dict(t=.34, q=[0, .20, 0], qr=[-4, 0, 0], co=[-8, 0, 0], pt=[-10, 0, 0], ca=[-18, 0, 0], mE=alto, mD=alto, pE=[.02, .34, -.12], pD=[.0, .25, -.05], fE=[40, 12, 0], fD=[36, 12, 0], dE=[0], dD=[0]),
        dict(t=.52, q=[0, -.02, 0], qr=[2, 0, 0], co=[0, 0, 0], pt=[-4, 0, 0], ca=[-8, 0, 0], mE=[.20, .43, .10], mD=[.20, .43, .10], pE=[-.04, .02, 0], pD=[-.04, .02, 0], fE=[14, 12, 0], fD=[14, 12, 0]),
        dict(t=.66, q=[0, -.18, 0], qr=[14, 8, 0], co=[10, 4, 0], pt=[8, 10, 0], ca=[2, 0, 0], mE=[.36, .10, .16], mD=[.18, -.20, .22], pE=[-.04, 0, 0], pD=[-.04, 0, 0], fE=[0, 12, 0], fD=[0, 12, 0]),
        dict(t=.84, q=[.02, .03, 0], qr=[0, 0, 0], co=[-4, -4, 0], pt=[-4, -10, 0], ca=[-8, 0, 0], mE=[.40, -.06, .14], mD=[.18, .28, .26], pE=[-.04, .06, 0], pD=[-.04, .06, 0], fE=[30, 12, 0], fD=[30, 12, 0], dE=[26], dD=[26]),
        dict(t=1.0, q=[.03, .19, 0], qr=[-4, -8, 5], co=[-6, -8, 4], pt=[-8, -14, 6], ca=[-16, -4, 0], mE=[.34, -.20, .16], mD=[.05, .51, .08], pE=[-.02, .22, -.04], pD=[.0, .36, -.16], fE=[34, 12, 0], fD=[44, 12, 0], dE=[0], dD=[0]),
        dict(t=1.18, q=[.01, -.02, 0], qr=[2, -4, 0], co=[2, -2, 0], pt=[0, -6, 0], ca=[-4, 0, 0], mE=[.34, -.12, .20], mD=[.18, .34, .12], pE=[-.04, .02, 0], pD=[-.04, .02, 0], fE=[14, 12, 0], fD=[14, 12, 0]),
    ]
    return assentar(animar(1.334, ch, True, dict(cE=[1, -.2, -.1], cD=[1, -.2, -.1], uE=[10, 0, 0], uD=[10, 0, 0])))


# ---------------------------------------------------------------- banda (quatro tempos em 2,5 s)

COMPASSO = 2.5


def no_tronco(c, ponto, giro):
    """Lugar e giro de um instrumento preso ao osso `coluna`, dados com o corpo em repouso."""
    rq = euler(c["qr"])
    r = rq @ euler(c["co"])
    return REST["quadril"] + c["q"] + rq @ DESVIO["coluna"] + r @ (np.array(ponto) - REST["coluna"]), r @ giro


# Lugar e giro que src/motor/painel/cubo.ts dá aos instrumentos; o contrato confere a pega com os números de lá.
GUITARRA, BAIXO = ([-.08, 1.06, .14], .42), ([-.10, 1.0, .14], .50)


def tocar(c, instrumento, casa, palhetada):
    """As duas mãos no instrumento: a esquerda a `casa` metros do meio do corpo dele, a direita palhetando na frente do tampo."""
    corpo, inclina = instrumento
    onde, r = no_tronco(c, corpo, ry(np.degrees(-.18)) @ rz(np.degrees(inclina)))
    # Palma por baixo do braço, dedos subindo pela frente das cordas.
    c["mE"], dedos, palma = segurar("E", onde + r @ [casa, -.011, .060], r @ [0, .26, .966], r @ [0, .966, -.26])
    c["vE"] = np.concatenate([dedos, palma])
    c["mD"] = onde + r @ [-.013, .100 - .040 * palhetada, .171]
    c["vD"] = np.concatenate([r @ [.66, -.66 - .20 * palhetada, -.12], r @ [-.20, -.05, -.97]])


def _batida(f, forca=1.0):
    """1 na batida e perto de 0 no contratempo, quatro por ciclo: sobe em quatro quadros e desce devagar."""
    sobe = 0.21
    u = (f / (2 * np.pi) * 4 + sobe) % 1
    if u < sobe:
        return forca * (u / sobe) ** 2 * (3 - 2 * u / sobe)
    u = (u - sobe) / (1 - sobe)
    return forca * np.exp(-u * 2.6) * (1 - u ** 4)


@clipe(True, instrumento="coluna")
def tocar_guitarra():
    """Curvado sobre o braço da guitarra, pernas abertas, palhetada em colcheias."""
    fixo = dict(q=[-.02, -.09, 0], qr=[-6, -10, 0], co=[10, 2, 0], pt=[12, 6, 0], ca=[26, 24, 0], pE=[.03, 0, .10], pD=[.03, 0, -.10],
                fE=[0, 14, 0], fD=[0, 22, 0], cE=[1, -.9, -.2], cD=[1, .1, -.6], jE=[.2, 0, 1], jD=[.2, 0, 1])

    def toca(c, f):
        b = _batida(f)
        c["q"] += [.035 * seno(f), -.030 * b, .015 * seno(f, 1, 1)]
        c["qr"] += [2 * b, 4 * seno(f), 4 * seno(f)]
        c["pt"] += [4 * b, 5 * seno(f, 1, .4), 0]
        c["ca"] += [9 * b, 5 * seno(f, 1, -.6), 5 * seno(f, 1, .9)]
        casa = .5 + .5 * np.tanh(3 * seno(f, 1, -.5))
        tocar(c, GUITARRA, .43 - .13 * casa + .004 * seno(f, 8), seno(f, 8, .3))
    return assentar(animar(COMPASSO, [], True, fixo, toca, maos="mundo"))


@clipe(True, instrumento="coluna")
def tocar_baixo():
    """O mais agitado da banda: base larga, joelhos molas, cabeça marcando e um chute no fim do compasso."""
    fixo = dict(q=[0, -.17, 0], qr=[6, 8, 0], co=[16, 0, 0], pt=[14, 0, 0], ca=[16, 10, 0], pE=[.12, 0, .12], pD=[.12, 0, -.10],
                fE=[0, 20, 0], fD=[0, 30, 0], cE=[1, -.8, -.1], cD=[1, .2, -.7], jE=[.6, 0, 1], jD=[.6, 0, 1])

    def toca(c, f):
        b = _batida(f)
        u = f / (2 * np.pi)
        chute = np.exp(-((u - .80) / .055) ** 2)
        c["q"] += [.06 * seno(f, 2) - .05 * chute, -.075 * b + .05 * chute, 0]
        c["qr"] += [6 * b - 8 * chute, 9 * seno(f, 2, .4), 6 * seno(f, 2)]
        c["pt"] += [8 * b, 8 * seno(f, 2, .9), 0]
        c["ca"] += [22 * b - 10, 12 * seno(f, 1, .4), 7 * seno(f, 2, 1)]
        c["pE"] += np.array([.02, .34, .30]) * chute
        c["fE"] += np.array([8, 0, 0]) * chute
        casa = .5 + .5 * np.tanh(3 * seno(f, 2, .4))
        tocar(c, BAIXO, .50 - .14 * casa + .004 * seno(f, 8), seno(f, 8, .3))
    return assentar(animar(COMPASSO, [], True, fixo, toca, maos="mundo"))


@clipe(True, assento=0.46)
def tocar_bateria():
    """Sentado: direita no chimbal em colcheias, esquerda na caixa nos tempos 2 e 4, virada no prato no 4."""
    fixo = dict(q=[0, .55 - ALTURA, 0], qr=[6, 0, 0], co=[8, 0, 0], pt=[6, 0, 0], ca=[6, 0, 0], pE=[.05, .02, .42], pD=[.04, .02, .46],
                fE=[-4, 16, 0], fD=[-4, 16, 0], jE=[.45, 1, .8], jD=[.45, 1, .8], cE=[1, -.35, -.25], cD=[1, -.25, -.35])

    def toca(c, f):
        u = f / (2 * np.pi)
        b = _batida(f)

        def golpe(vezes, desloc=0.0):
            """0 em cima, 1 no contato."""
            x = (u * vezes + desloc) % 1
            return np.exp(-((min(x, 1 - x)) / .17) ** 2)
        chimbal, caixa = golpe(8), golpe(2, .5)
        prato = np.exp(-((u - .82) / .10) ** 2)
        toque = np.exp(-((u - .875) / .028) ** 2)
        # As mãos ficam cada uma do seu lado: cruzadas, a baqueta de uma atravessava o braço da outra.
        alto = np.array([-.19, 1.04, .42]) * (1 - prato) + np.array([-.40, 1.42, .34]) * prato
        baixo = np.array([-.17, 1.00, .47]) * (1 - prato) + np.array([-.38, 1.20, .47]) * prato
        k = chimbal * (1 - prato) + toque * prato
        c["mD"] = alto * (1 - k) + baixo * k
        c["vD"] = np.concatenate([np.array([.02 + .30 * k, .55 - .62 * k, .8]), [.75, -.65, -.1]])
        c["mE"] = np.array([.30, 1.03, .34]) * (1 - caixa) + np.array([.30, 1.00, .42]) * caixa
        c["vE"] = np.concatenate([np.array([.12 - .22 * caixa, .60 - .48 * caixa, .8]), [-.55, -.8, -.1]])
        c["q"] += [0, .010 * b, 0]
        c["qr"] += [3 * b, 4 * seno(f), 3 * seno(f, 1, .5)]
        c["pt"] += [5 * b, -10 * prato + 4 * seno(f, 2), 4 * seno(f, 2) - 5 * prato]
        c["ca"] += [10 * b, 12 * seno(f, 1, .4) - 20 * prato, 5 * seno(f, 2, .5)]
        c["fD"] = np.array([-16 + 18 * golpe(4), 16, 0])
        c["fE"] = np.array([-12 + 12 * golpe(4, .5), 16, 0])
    return assentar(animar(COMPASSO, [], True, fixo, toca, maos="mundo"))


@clipe(True)
def girar_baquetas():
    """Em pé, sem bateria: os braços abertos sobem e descem um de cada vez, com as baquetas marcando no ar."""
    fixo = dict(q=[0, -.035, 0], qr=[2, 0, 0], co=[-2, 0, 0], pt=[-2, 0, 0], ca=[-4, 0, 0], pE=[.02, 0, .03], pD=[.02, 0, .02],
                fE=[0, 16, 0], fD=[0, 16, 0], jE=[.2, 0, 1], jD=[.2, 0, 1], cE=[1, -.7, -.35], cD=[1, -.7, -.35])

    def toca(c, f):
        b = _batida(f)
        c["q"] += [.030 * seno(f, 2), -.022 * b, 0]
        c["qr"] += [0, 5 * seno(f, 2), 3 * seno(f, 2)]
        c["pt"] += [2 * b, 6 * seno(f, 2, .5), -4 * seno(f, 2)]
        c["ca"] += [5 * b, 7 * seno(f, 1, .4), 4 * seno(f, 2, .6)]
        for l, s, fase in (("E", 1, 0), ("D", -1, np.pi)):
            alto = .5 + .5 * seno(f, 2, fase)
            punho = seno(f, 2, fase + .9)  # a ponta chega depois da mão
            c["m" + l] = np.array([s * (.47 - .05 * alto), 1.10 + .36 * alto, .20 + .05 * seno(f, 2, fase + 1.4)])
            c["v" + l] = np.concatenate([np.array([s * .35, .25 + .55 * punho, .8]), [-s * .75, -.65, -.1]])
    return assentar(animar(COMPASSO, [], True, fixo, toca, maos="mundo"))


@clipe(True)
def cantar():
    """Cotovelos dobrados e mãos soltas no alto, marcando o tempo com o corpo todo."""
    def canta(c, f):
        b = _batida(f)
        c["q"] += [.045 * seno(f, 2), -.045 * b, 0]
        c["qr"] += [2 * b, 8 * seno(f, 2, .5), 5 * seno(f, 2)]
        c["pt"] += [4 * b, 7 * seno(f, 2, 1.1), -4 * seno(f, 2)]
        c["ca"] += [8 * b, 9 * seno(f, 1, .4), 7 * seno(f, 2, .8)]
        c["mE"] += [0, .035 * b, .03 * seno(f, 4)]
        c["mD"] += [0, .035 * b, .03 * seno(f, 4, 1)]
        c["uE"] += [18 * seno(f, 4, .5), 0, 0]
        c["uD"] += [18 * seno(f, 4, 1.2), 0, 0]
    alto, aberto, baixo = [.28, .16, .26], [.46, .02, .16], [.22, -.16, .34]
    ch = [
        dict(t=0, mE=alto, mD=baixo, ca=[-6, 0, 0]),
        dict(t=.62, mE=aberto, mD=[.30, .06, .30], ca=[2, 0, 0]),
        dict(t=1.25, mE=baixo, mD=alto, ca=[-14, 0, 0]),
        dict(t=1.88, mE=[.30, .04, .32], mD=aberto, ca=[2, 0, 0]),
    ]
    fixo = dict(q=[0, -.04, 0], co=[3, 0, 0], pt=[1, 0, 0], pE=[-.02, 0, .07], pD=[-.02, 0, -.05], fE=[0, 14, 0], fD=[0, 20, 0],
                cE=[.8, -1, -.1], cD=[.8, -1, -.1], uE=[-12, 0, 40], uD=[-12, 0, 40], jE=[.15, 0, 1], jD=[.15, 0, 1])
    return assentar(animar(COMPASSO, ch, True, fixo, canta))


# ---------------------------------------------------------------- dedos e boca

# Graus: base dos dedos, meio dos dedos, polegar para a palma, polegar para os dedos. Zero é a mão entreaberta do modelo.
SOLTA, MEIA, PUNHO = (0, 0, 0, 0), (20, 22, 4, -4), (48, 44, 15, -10)
ABERTA, APOIO = (-16, -30, -8, -6), (-12, -24, -4, 0)
CHAO = (-20, -48, -34, 0)  # espalmada: a mão que apoia o corpo não fura o chão
CABO = (8, 28, 7, 14)  # em volta de um cabo de 3 cm, ao longo do polegar e no meio da palma
BORDA = (44, 54, 12, 0)
MICROFONE = (14, 22, 10, 10)
BAQUETA = (30, 27.6, 16.1, 10.4)  # deixa 1,5 cm de vão no punho, onde `cubo.ts` passa o cabo
PALHETA = (26, 40, 10, 0)


def dedilhar(u):
    """A mão no braço do instrumento aperta e solta as cordas."""
    a = np.sin(2 * np.pi * 8 * u)
    return -9 + 3 * a, 20 - 5 * a, 0, 0


def espalmar(de, ate, fora):
    """Mão no chão entre os tempos `de` e `ate`, e na forma `fora` no resto do clipe."""
    def forma(u):
        k = np.clip(min(u - de, ate - u) / .08 + 1, 0, 1)
        k = k * k * (3 - 2 * k)
        return tuple(a * (1 - k) + b * k for a, b in zip(fora, CHAO))
    return forma


# Clipe: forma das duas mãos, ou (esquerda, direita). Forma pode ser função do tempo, de 0 a 1.
MAOS = {
    "correr": MEIA, "correr_rapido": MEIA, "pular": MEIA, "ar": SOLTA, "rolar": espalmar(0, .45, MEIA),
    "levantar": espalmar(.05, .75, SOLTA), "tropecar": ABERTA, "empurrar": PUNHO,
    "prancha_ar": SOLTA, "prancha_pegada": (SOLTA, BORDA), "nadar": APOIO, "nadar_rapido": APOIO, "nadar_parado": APOIO,
    "surfar": APOIO, "dirigir": CABO, "montar": CABO, "montar_garupa": MEIA, "escalar": CABO, "queda_livre": ABERTA,
    "vitoria": PUNHO, "tocar_guitarra": (dedilhar, PALHETA), "tocar_baixo": (dedilhar, PALHETA), "tocar_bateria": BAQUETA, "girar_baquetas": BAQUETA,
    "cantar": (SOLTA, MICROFONE),
}


def verso(u):
    """Queixo de quem canta: oito sílabas por compasso, com tamanhos diferentes e duas pausas."""
    silabas = ((.03, 9), (.13, 14), (.25, 7), (.35, 16), (.46, 11), (.62, 13), (.72, 8), (.84, 17))
    return sum(g * np.exp(-(((u - t + .5) % 1 - .5) / .034) ** 2) for t, g in silabas)


FECHADA = -1.6  # no modelo os lábios só se tocam; em repouso eles se apertam
BOCAS = {
    "cantar": verso, "vitoria": lambda u: 9 + 5 * np.sin(4 * np.pi * u), "queda_livre": lambda u: 9 + 3 * np.sin(2 * np.pi * u),
    "tropecar": lambda u: 11 * np.sin(np.pi * u) ** 2,
}


def detalhar(nome, poses):
    """Põe dedos e boca em cada pose do clipe."""
    formas = MAOS.get(nome, SOLTA)
    formas = (formas, formas) if callable(formas) or len(formas) == 4 else formas
    boca = BOCAS.get(nome)
    for i, p in enumerate(poses):
        u = i / (len(poses) - 1)
        for l, forma in zip("ED", formas):
            fechar(p, l, forma(u) if callable(forma) else forma)
        abrir_boca(p, FECHADA + (boca(u) if boca else 0))
    return poses


ORDEM = ["parado", "andar", "correr", "correr_rapido", "pular", "ar", "cair_no_chao", "rolar", "tropecar", "empurrar",
         "prancha_base", "prancha_esquerda", "prancha_direita", "prancha_agachar", "prancha_ar", "prancha_giro",
         "prancha_pegada", "nadar", "nadar_rapido", "nadar_parado", "surfar", "dirigir", "montar", "montar_garupa",
         "escalar", "queda_livre", "caido", "levantar", "olhar_em_volta", "vitoria", "tocar_guitarra", "tocar_baixo",
         "tocar_bateria", "cantar", "girar_baquetas"]


def gravar(caminho):
    prontos = {}
    for n in ORDEM:
        f, extras = CLIPES[n]
        prontos[n] = detalhar(n, f()), extras
    gravar_glb(prontos, caminho)
    print(len(prontos), "animações,", sum(len(p) for p, _ in prontos.values()), "quadros")
