# Carros

O conversível do RAY e os carros do trânsito, feitos por script no Blender 5.3 (sem abrir a janela). Um comando gera
`conversivel.glb` e `transito.glb` em `public/modelos/carro/`:

```sh
blender --background --factory-startup --python blender/carro/gerar.py
```

No Windows o instalador não põe o Blender no `PATH`: troque `blender` por
`"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"` (no PowerShell, com `&` antes).

Para refazer só um: `... gerar.py -- transito`.

Para olhar (a pasta de saída fica fora do repositório):

```sh
blender --background --factory-startup --python blender/carro/ver.py -- <pasta> conversivel
blender --background --factory-startup --python blender/carro/ver.py -- <pasta> transito
```

## Onde fica cada coisa

| Arquivo | O que faz |
| --- | --- |
| `conversivel.py` | o carro do jogador, por fora e por dentro. **É aqui que se muda a aparência dele** |
| `transito.py` | os tipos do trânsito e as cores de cada peça |
| `lataria.py` | carroceria de qualquer carro: casca por estações, com para-lamas e cabine cortados |
| `malha.py` | contas de malha e gravação do GLB |

## Para usar no motor

- Metros, `+Y` para cima, frente em `+Z`, esquerda do carro em `+X`. O chão fica em `y = 0`.
- Cada tipo do trânsito sai em `<tipo>_pintura`, que o jogo tinge, e `<tipo>_detalhe`, com as cores nos vértices. O
  alfa da cor diz quanto a peça reflete o céu: vidro e cromado, muito; borracha, nada. As rodas são uma malha só para
  todos: `<tipo>_pintura` leva nos `extras` o lugar dos eixos, o raio e a bitola, e o jogo as põe ali.
- Depois de refazer o `transito.glb`, rode `node blender/abertura/gerar.mjs <ffmpeg> <blender>`: a subida da abertura usa
  versões leves dele e o conversível de `blender/abertura/conversivel.py`.
- As medidas de colisão ficam em `src/fases/carro/` (`CARRO` e `TIPOS`). `testes/carro.test.ts` confere se batem com os
  modelos.
