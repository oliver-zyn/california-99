import { Group, Vector3 } from 'three';
import type { Sorteio } from '../../../motor/sorteio';
import { FIM, MIRANTE, type Percurso } from '../percurso';
import type { Planta } from './arvores';
import { Bloco } from './bloco';
import type { Materiais } from './materiais';
import { pontoLargo } from './via';

/** Nível do asfalto da cidade ao pé do mirante. A terra passa por baixo dele. */
export const RUA_DA_CIDADE = 5.6;
/** Onde a cidade começa, em metros além do mirante, e até onde ela vai para os lados. */
export const BAIRRO = { de: 181, ate: 880, esquerda: -118, direita: 450 } as const;
const GUIA = 0.35;
const AVENIDA = { de: 186, ate: 199 };
/** Ruas que saem da avenida entre as torres da frente. */
const RUAS = [[-34, -20], [29, 41], [112, 124]] as const;
/** Terreno da torre em obra, com o pé do guindaste da frente dentro dele. */
export const CANTEIRO = { d: [42, 110], f: [200.5, 268] } as const;

type Vao = readonly [number, number];

/** O chão da cidade do fim: avenida, ruas, calçadas, carros, árvores e o canteiro da obra. */
export function calcarBairro(pista: Percurso, m: Materiais, s: Sorteio, plantas: Planta[]): Group {
  const g = new Group();
  const origem = pontoLargo(pista, MIRANTE, 0, new Vector3());
  // Depois do fim a pista segue reta: dali em diante `u` e os metros além do mirante formam uma grade.
  const rumo = pista.rumo(FIM - 3);
  const aqui = (b: Bloco) => b.noMundo(origem.x, RUA_DA_CIDADE, origem.z, rumo);
  const [piso, tinta, coisas] = [new Bloco(pista), new Bloco(pista), new Bloco(pista)].map(aqui) as [Bloco, Bloco, Bloco];
  const { de, ate, esquerda, direita } = BAIRRO;
  piso.caixa({ d: [esquerda, direita], y: [-3, 0], f: [de, ate], cor: '#3d4058' });
  const calcada = (d: Vao, f: Vao, cor = '#7d809c') => piso.caixa({ d, y: [-0.2, GUIA], f, cor });
  calcada([esquerda, direita], [de, AVENIDA.de]);
  const quadras: Vao[] = [[esquerda, RUAS[0][0]], [RUAS[0][1], RUAS[1][0]], [RUAS[1][1], RUAS[2][0]], [RUAS[2][1], direita]];
  for (const d of quadras) calcada(d, [AVENIDA.ate, ate]);
  calcada(CANTEIRO.d, [CANTEIRO.f[0], CANTEIRO.f[1]], '#86705f');

  const risco = (d: Vao, f: Vao, cor: string) => tinta.quadro([[d[0], 0.06, f[0]], [d[1], 0.06, f[0]], [d[1], 0.06, f[1]], [d[0], 0.06, f[1]]], [0, 1, 0], cor, [0, 0, 1, 0, 1, 1, 0, 1]);
  const meio = (AVENIDA.de + AVENIDA.ate) / 2;
  let antes: number = esquerda;
  for (const [a, b] of [...RUAS, [direita, direita] as const]) {
    for (const k of [-0.35, 0.35]) risco([antes, a - 4], [meio + k - 0.14, meio + k + 0.14], '#c9a93a');
    for (let u = antes + 2; u < a - 6; u += 8) for (const k of [-3.3, 3.3]) risco([u, u + 3.2], [meio + k - 0.12, meio + k + 0.12], '#c3c6dc');
    // Faixa de pedestres na boca de cada rua e a linha no meio dela.
    for (let u = a + 1; u < b - 0.6; u += 1.6) risco([u, u + 0.8], [AVENIDA.ate + 1, AVENIDA.ate + 4], '#c3c6dc');
    if (b > a) for (let f = AVENIDA.ate + 8; f < 420; f += 8) risco([(a + b) / 2 - 0.14, (a + b) / 2 + 0.14], [f, f + 4], '#c9a93a');
    antes = b + 4;
  }

  // Tapume em volta da obra, com o portão aberto para a avenida.
  const [[d0, d1], [f0, f1]] = [CANTEIRO.d, CANTEIRO.f];
  for (const [d, f] of [[[d0 + 8, d0 + 40], [f0, f0 + 0.3]], [[d0 + 49, d1], [f0, f0 + 0.3]], [[d0, d0 + 0.3], [f0 + 8, f1]], [[d1 - 0.3, d1], [f0, f1]]] as const) coisas.caixa({ d, y: [0, 2.8], f, cor: '#b07c4c', topo: '#d8a06a' });
  for (let i = 0; i < 9; i++) {
    const [d, f, l] = [s.entre(d0 + 14, d1 - 8), s.entre(f0 + 5, f0 + 27), s.entre(1.5, 4)];
    coisas.caixa({ d: [d - l, d + l], y: [0, s.entre(1, 2.6)], f: [f - 1.2, f + 1.2], cor: s.escolher(['#c9a21e', '#9aa0b8', '#6f86c0', '#a85a40']) });
  }

  const carro = (u: number, f: number, aoLongo: boolean) => {
    const caixa = (l: number, a: number, y: Vao, cor: string) => coisas.caixa({ d: aoLongo ? [u - l, u + l] : [u - a, u + a], y, f: aoLongo ? [f - a, f + a] : [f - l, f + l], cor });
    caixa(2.2, 0.9, [0.3, 1], s.escolher(['#c8ccda', '#8a2f34', '#33508f', '#c49a2c', '#2e3246', '#7f8aa8']));
    caixa(1.2, 0.8, [1, 1.55], '#2a3048');
  };
  const naBocaDaRua = (u: number, folga: number) => RUAS.some(([a, b]) => u > a - folga && u < b + folga);
  // À esquerda disso o morro das letras cobre a avenida.
  const doMorro = -40;
  for (let u = doMorro; u < 260; u += 6.5) {
    if (naBocaDaRua(u, 5)) continue;
    if (s.chance(0.55)) carro(u, AVENIDA.de + 1.2, true);
    if (s.chance(0.55)) carro(u, AVENIDA.ate - 1.2, true);
    if (s.chance(0.3)) carro(u, meio + (s.chance(0.5) ? 2 : -2), true);
  }
  for (const [a, b] of RUAS) for (let f = AVENIDA.ate + 12; f < 330; f += 7) for (const u of [a + 1.2, b - 1.2]) if (s.chance(0.6)) carro(u, f, false);

  const p = new Vector3();
  for (let u = doMorro; u < 260; u += 11) {
    for (const f of [de + 2, AVENIDA.ate + 2.5]) {
      if (naBocaDaRua(u, 3) || (f > AVENIDA.ate && u > d0 - 2 && u < d1 + 2)) continue;
      pontoLargo(pista, MIRANTE + f, u, p);
      plantas.push({ especie: 'frondosa', x: p.x, y: RUA_DA_CIDADE + GUIA - 0.1, z: p.z, altura: s.entre(5.5, 8) });
    }
  }
  const tintaDeRua = m.liso.clone();
  Object.assign(tintaDeRua, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const longe = { projeta: false, recebe: false };
  g.add(piso.pronto(m.liso, longe), tinta.pronto(tintaDeRua, longe), coisas.pronto(m.liso, longe));
  return g;
}
