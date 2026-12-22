"""O mestre do ateliê: barba branca, gorro e manto escuro até o chão, em public/modelos/estudio/mestre.glb.

    blender --background --factory-startup --python blender/estudio/mestre.py

O corpo e o esqueleto são os da gente da rua: as mesmas animações servem.
"""
import sys
from pathlib import Path

import numpy as np

AQUI = Path(__file__).parent
sys.path[:0] = [str(AQUI.parent / "calcada"), str(AQUI.parent / "personagens")]
import gente  # noqa: E402
import pecas as pc  # noqa: E402
from malha import cor, misturar, rampa, ruido  # noqa: E402
from pecas import FIXO  # noqa: E402


def mestre():
    c = pc.gordo(gente.homem(head_oval=.8), .35)
    q, ombro = gente.quadril(c), c.jt["l-shoulder"][1]
    pano, ouro = "#2a1c26", cor("#a8803a")

    def manto(c, mp):
        img = pc.tecido(mp, .10, pano, vinco=1.6)
        a = np.degrees(np.arctan2(mp["p"][..., 0], mp["p"][..., 2]))
        return misturar(img, ouro * (.7 + .5 * ruido(mp["p"], 120, 3))[..., None], (np.abs(np.abs(a) - 9) < 2.4) * .8)

    def corpete(c, mp):
        img = pc.tecido(mp, .10, pano, vinco=1.6)
        t = pc.posicao_no_braco(c, mp["p"].reshape(-1, 3)).reshape(mp["p"].shape[:2])
        return misturar(img, ouro, rampa(np.abs(t - 1.78), .06, .04) * .8)
    y, z = c.olho[1], c.centro[2]
    fios = np.random.default_rng(5)
    barba = [pc.cano([(x, y - .075, z + .088 - abs(x) * .5), (x * 1.15, y - .15, z + .118 - abs(x) * .5), (x * .8, y - .24 + abs(x) * .9, z + .108), (x * .35, y - .31 + abs(x) * 1.6, z + .092)],
                     [.017, .021, .016, .003], 7) for x in np.linspace(-.062, .062, 9) + fios.uniform(-.003, .003, 9)]
    bigode = [pc.cano([(0, y - .052, z + .112), (s * .030, y - .060, z + .106), (s * .058, y - .088, z + .086)], [.010, .011, .004], 6) for s in (1, -1)]
    longo = [pc.cano([(np.sin(a) * .088, y + .03, z - .012 + np.cos(a) * .088), (np.sin(a) * .108, y - .07, z - .015 + np.cos(a) * .104), (np.sin(a) * .112, y - .17, z - .02 + np.cos(a) * .10)],
                     [.016, .024, .006], 7) for a in np.radians(np.linspace(68, 292, 15))]
    gorro = pc.torno([(.100, -.012), (.106, 0), (.118, .012), (.142, .040), (.140, .062), (.10, .084), (.04, .094), (.002, .096)], 24, (.008, y + .050, z - .004), giro=None)
    gola = pc.torno([(.078, .0), (.128, -.020), (.150, -.012), (.120, .020), (.082, .030)], 24, (0, ombro + .058, c.jt["neck"][2] + .006))
    branco = "#dcd8d0"
    return [pc.pele(c, pc.mostra(c, 1.86), pc.rosto("#c99a7c", "#d8d4cc", .0, .1, "#d8d4cc")), pc.olhos(c, "#4a5a6a"),
            pc.casca(c, "corpete", pc.tronco(c, 1.96, q + .02, .0), lambda v: .022 + .045 * rampa(np.abs(pc.posicao_no_braco(c, v) - 1.75), .5, .0), corpete, marca=FIXO, dobra=.014, liso=12),
            pc.saia(c, q + .15, .045, (.33, .31), manto, marca=FIXO, folga=.030, presa=.55, linhas=12, pregas=.7),
            pc.solta("barba", [*barba, *bigode, *longo], "cabeca", branco, aspereza=.95), pc.solta("gorro", [gorro], "cabeca", "#3a1418", aspereza=.9),
            pc.solta("gola", [gola], "peito", "#4a3524", aspereza=.95), pc.calcados(c, "#1a1412", liso=True)]


gente.SAIDA = AQUI.parents[1] / "public" / "modelos" / "estudio"
gente.PESSOAS["mestre"] = mestre
gente.gerar_pessoa("mestre")
