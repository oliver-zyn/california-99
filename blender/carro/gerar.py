"""Gera os carros da fase em public/modelos/carro/.

    blender --background --factory-startup --python blender/carro/gerar.py [-- conversivel transito]
"""
import sys
import time
from pathlib import Path

import bpy

AQUI = Path(__file__).parent
sys.path.insert(0, str(AQUI))
import malha as m  # noqa: E402

SAIDA = AQUI.parents[1] / "public" / "modelos" / "carro"


def materiais():
    import conversivel
    c = m.material
    return {
        "pintura": c("pintura", (1, 1, 1), .18, 0, m.imagem("pintura", conversivel.pintura())),
        "azul": c("azul", (.020, .022, .34), .2),
        "cromo": c("cromo", (.86, .87, .90), .12, 1), "prata": c("prata", (.80, .81, .85), .3, .6), "aluminio": c("aluminio", (.62, .63, .66), .35, .8),
        "espelho": c("espelho", (.55, .60, .72), .05, 1), "cinza": c("cinza", (.30, .30, .33), .5, .5), "escuro": c("escuro", (.035, .035, .045), .6),
        "preto": c("preto", (.02, .02, .025), .7), "couro": c("couro", (.050, .048, .055), .35), "debrum": c("debrum", (.13, .13, .15), .3),
        "carpete": c("carpete", (.045, .045, .055), .95), "bege": c("bege", (.62, .56, .33), .6), "volante": c("volante", (.10, .045, .03), .25),
        "pneu": c("pneu", (.055, .050, .052), .85), "branco": c("branco", (.85, .85, .86), .6), "placa": c("placa", (.74, .80, .90), .5),
        "vermelho": c("vermelho", (.72, .03, .02), .15, emite=(.12, 0, 0)), "vinho": c("vinho", (.28, .01, .01), .3), "ambar": c("ambar", (.9, .45, .08), .2),
        "leitoso": c("leitoso", (.86, .84, .78), .2), "farol": c("farol", (.90, .92, .96), .08, emite=(.12, .12, .12)),
        "mostrador": c("mostrador", (.16, .18, .17), .4, emite=(.02, .05, .04)), "vidro": c("vidro", (.55, .62, .85), .05, alfa=.16),
    }


def limpar():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def triangulos(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def gerar(nome):
    limpar()
    modulo = __import__(nome)
    obs = modulo.montar(materiais())
    print(nome, {o.name: triangulos(o) for o in obs}, "total", sum(map(triangulos, obs)))
    return obs


if __name__ == "__main__":
    pedidos = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    SAIDA.mkdir(parents=True, exist_ok=True)
    for nome in pedidos or ["conversivel", "transito"]:
        t = time.time()
        gerar(nome)
        m.exportar(SAIDA / f"{nome}.glb")
        print(f"{nome}: {time.time() - t:.1f}s")
