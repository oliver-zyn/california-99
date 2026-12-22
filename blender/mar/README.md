# Modelos do mar

Tubarão, sereia e mergulhador de escafandro, feitos por script no Blender 5.3. Um comando gera os três em
`public/modelos/mar/`, em menos de meio minuto:

```sh
blender --background --factory-startup --python blender/mar/gerar.py
```

Para refazer um só: `... gerar.py -- tubarao`. Para olhar (a imagem fica fora do repositório):

```sh
blender --background --factory-startup --python blender/mar/ver.py -- <saída.png> tubarao mandibula=32,0,0
```

| Arquivo | O que faz |
| --- | --- |
| `tubarao.py` | corpo em anéis, boca que abre, dentes, nadadeiras e pintura |
| `sereia.py` | corpo do MakeHuman até a cintura, corpete e cauda de escamas, cabelo comprido |
| `mergulhador.py` | roupa de lona, capacete de cobre e botas, no mesmo esqueleto dos personagens |
| `comum.py` | esqueleto, materiais e gravação do GLB |
| `base/feminino.npz` | formas femininas do MakeHuman já reduzidas; `importar.py` refaz a partir dos `.target` |

As contas de malha, pele e pintura são as de `blender/personagens/`. Todo osso repousa com rotação zero, olhando para +Z.
