# Personagens

RAY, DUTCH, MILO, BUCK e as 34 animações, feitos por script no Blender 5.3 (sem abrir a janela). Um comando gera tudo em
`public/modelos/personagens/`, em cerca de um minuto:

```sh
blender --background --factory-startup --python blender/personagens/gerar.py
```

No Windows o instalador não põe o Blender no `PATH`: troque `blender` por
`"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"` (no PowerShell, com `&` antes).

Para refazer só uma parte: `... gerar.py -- milo animacoes`. A mesma entrada gera sempre os mesmos arquivos.

O teste do contrato não usa Blender nem dependências:

```sh
node --test blender/personagens/conferir.mjs
```

Para olhar (a pasta de saída fica fora do repositório):

```sh
blender --background --factory-startup --python blender/personagens/ver.py -- <pasta> elenco
blender --background --factory-startup --python blender/personagens/ver.py -- <pasta> rostos
blender --background --factory-startup --python blender/personagens/ver.py -- <pasta> tiras buck andar surfar
```

## Onde fica cada coisa

| Arquivo | O que faz |
| --- | --- |
| `elenco.py` | quem é cada um: medidas, cores, cabelo, tatuagens, roupa. **É aqui que se muda a aparência** |
| `corpo.py`, `roupa.py` | pele, rosto, cabelo, chapéu; calça, elástico e calçados |
| `malha.py`, `esqueleto.py` | contas de malha e pintura; nomes e hierarquia dos ossos |
| `animacoes.py` | os 34 clipes. **É aqui que se muda um movimento**; dedos e boca de cada clipe ficam nas tabelas `MAOS` e `BOCAS`, no fim |
| `controles.py`, `pose.py` | poses-chave, apoio no chão, IK e gravação do GLB |
| `base/` | malha e movimentos de terceiros já reduzidos; `importar.py` refaz a partir dos pacotes originais |
| `conferir.mjs`, `leitor.mjs` | teste do contrato |

## Para usar no motor

- Metros, `+Y` para cima, frente em `+Z`, esquerda do personagem em `+X`. Ossos com `_E` são os da esquerda.
- Todo osso repousa com **rotação zero**. Rotação extra por código (olhar, inclinar) usa os eixos do próprio personagem:
  X inclina para a frente, Y vira para a esquerda.
- Só `quadril` e `encaixe_pes` têm posição animada. Ninguém sai do lugar: quem anda é o motor.
- `encaixe_mao_E` e `encaixe_mao_D` ficam na palma: Y sai pelo lado do polegar (eixo do cabo segurado), Z segue os dedos.
- `encaixe_pes` fica na raiz, não num osso. Em `prancha_*` e `surfar` ele se move com a prancha: o objeto pendurado nele,
  com o topo em `y = 0` e o bico em `+Z`, fica colado nos pés. O pé esquerdo vai na frente.
- Os quatro têm o mesmo esqueleto: um clipe serve para todos.
- Além dos ossos do contrato, os quatro têm os miúdos: `falange_X` (base dos quatro dedos), `ponta_X` (o resto deles) e
  `polegar_X` em cada mão, `queixo` e `palpebras` na cabeça. Os clipes mexem nos dedos e no queixo; quem pisca é o motor.
  Boneco sem esses ossos toca os mesmos clipes: `Personagem` tira as trilhas que ele não tem.
- Mão e antebraço não atravessam a calça: `afastar`, em `controles.py`, desvia o braço nos clipes em que ele passaria pela perna.
- Limites do teste: 14 mil triângulos por personagem e 4 MB na pasta toda.

As notas de cada clipe vêm em `extras` (no three.js, `clip.userData`):

| Nota | Clipes | Significado |
| --- | --- | --- |
| `repete` | todos | emenda em si mesmo; `false` em `pular`, `cair_no_chao`, `rolar`, `tropecar`, `prancha_giro`, `levantar` |
| `velocidade` | `andar` 1,05; `correr` 6,2; `correr_rapido` 9,3; `empurrar` 0,42; `escalar` 0,6; `nadar` 1,3; `nadar_rapido` 2,6 | m/s em que o pé não escorrega (na água, sugestão). Em outra velocidade, ajustar o `timeScale` na mesma proporção |
| `assento` | `dirigir` 0,44; `montar`, `montar_garupa` e `tocar_bateria` 0,46 | altura do assento a partir da origem |
| `volante` | `dirigir` | centro de um volante de 34 cm |
| `parede` | `escalar` | distância da origem até a parede, em `+Z` |
| `gira` | `prancha_giro` | a volta de 360° já está no clipe: não girar também por código |
| `encaixe` | `prancha_*`, `surfar` | usa `encaixe_pes` |
| `instrumento` | `tocar_guitarra`, `tocar_baixo` | o braço do instrumento vai para a esquerda; as duas mãos seguem o que `src/motor/painel/cubo.ts` prende no osso `coluna`. Mudou lá, mude `GUITARRA` e `BAIXO` em `animacoes.py`: o teste compara |

Em `nadar*` e `queda_livre` o quadril fica a cerca de 0,97 m da origem, como de pé: a linha da água é decisão do motor.
Em `pular` e `ar` a altura do salto também é do motor.
