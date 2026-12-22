"""Reduz as formas femininas do MakeHuman (CC0) a base/feminino.npz. Só roda de novo se a base mudar.

    blender --background --factory-startup --python blender/mar/importar.py -- <pasta com os .target>
"""
import sys
from pathlib import Path

import numpy as np

ALVOS = {
    "caucasian-female-young": 0.45, "african-female-young": 0.25, "asian-female-young": 0.30,
    "universal-female-young-averagemuscle-averageweight": 0.45, "universal-female-young-averagemuscle-minweight": 0.55,
    "female-young-averagemuscle-averageweight-idealproportions": 0.35,
    "female-young-averagemuscle-minweight-idealproportions": 0.45,
}
pasta = Path(sys.argv[sys.argv.index("--") + 1])
d = np.zeros((20000, 3))
for nome, k in ALVOS.items():
    for linha in open(pasta / f"{nome}.target", encoding="utf-8"):
        p = linha.split()
        if len(p) == 4 and p[0][0] != "#":
            d[int(p[0])] += np.array([float(x) for x in p[1:]]) * k
i = np.nonzero(np.abs(d).max(1) > 1e-4)[0]
saida = Path(__file__).parent / "base" / "feminino.npz"
saida.parent.mkdir(exist_ok=True)
np.savez_compressed(saida, i=i.astype("u2"), d=d[i].astype("f2"))
print(len(i), saida.stat().st_size)
