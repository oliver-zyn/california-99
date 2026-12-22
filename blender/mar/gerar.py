"""Gera os modelos da fase do mar em public/modelos/mar/.

    blender --background --factory-startup --python blender/mar/gerar.py [-- tubarao sereia mergulhador]
"""
import importlib
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import comum  # noqa: E402,F401  põe as contas dos personagens no caminho

pedidos = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
for nome in pedidos or ["tubarao", "sereia", "mergulhador"]:
    t = time.time()
    importlib.import_module(nome).fazer()
    print(f"{nome}: {time.time() - t:.1f}s")
