import { Vector3 } from 'three';
import type { Sorteio } from '../../motor/sorteio';
import type { Montagem } from './kit';
import { QUARTEIRAO, RUA, VAO } from './mapa';

export const TERREO = 4.55;
export const LOJAS = [
  'loja_roupa', 'loja_rosquinha', 'loja_perucas', 'loja_discos', 'loja_penhor', 'loja_mapas', 'loja_cafe', 'loja_jeans', 'loja_hotel', 'loja_livros', 'loja_fotos', 'loja_bebidas',
  'loja_vestidos', 'loja_moda',
];
export const ANDARES = ['andar_tijolo', 'andar_claro', 'andar_azul', 'andar_escuro'] as const;
export const ALTURA_DO_ANDAR = { andar_tijolo: 3.6, andar_claro: 3.6, andar_azul: 3.4, andar_escuro: 3.6 };
export const TINTAS = {
  andar_tijolo: ['#ffffff', '#e8c8b0', '#c8a0a0'],
  andar_claro: ['#ffffff', '#f4d8c0', '#d8e0d0', '#f0c8b8'],
  andar_azul: ['#ffffff', '#e0c8f0', '#f0e0d0', '#c8e8e0'],
  andar_escuro: ['#ffffff', '#f0c8b0', '#c8d0f0'],
};

/** Os andares de cima de um vão de loja. */
export interface Andares {
  andar: (typeof ANDARES)[number];
  pisos: number;
  tinta: string;
}

/**
 * Loja, andares e cimalha numa frente de `largura` metros, virada para `giro` (múltiplo de 90°).
 * Devolve a altura do topo.
 */
export function fachada(m: Montagem, loja: string, { andar, pisos, tinta }: Andares, x: number, z: number, giro: number, largura: number): number {
  const escala = new Vector3(1, 1, largura / 8);
  const alto = ALTURA_DO_ANDAR[andar];
  const topo = TERREO + pisos * alto;
  m.por(loja, x, 0, z, giro, escala);
  for (let p = 0; p < pisos; p++) m.por(andar, x, TERREO + p * alto, z, giro, escala, tinta);
  m.por(pisos % 2 ? 'cimalha' : 'cimalha2', x, topo, z, giro, escala);
  return topo;
}

// Sem tijolo lá no fundo: cada material é um desenho a mais.
const LOJAS_DE_REBOCO = LOJAS.filter(l => !['loja_discos', 'loja_penhor', 'loja_livros', 'loja_moda'].includes(l));
const ANDARES_DE_REBOCO = ['andar_claro', 'andar_azul'] as const;

/** Uma fachada com o corpo do prédio atrás dela, recuado o bastante para o miolo da vitrine. */
function predio(m: Montagem, s: Sorteio, x: number, z: number, giro: number, fundo: number, andares: readonly number[]): void {
  const andar = s.escolher(ANDARES_DE_REBOCO);
  const topo = fachada(m, s.escolher(LOJAS_DE_REBOCO), { andar, pisos: s.escolher(andares), tinta: s.escolher(TINTAS[andar]) }, x, z, giro, 8);
  const [nx, nz] = [Math.round(Math.cos(giro)), Math.round(-Math.sin(giro))];
  const recuo = 0.8 + fundo / 2;
  m.caixa('reboco', [x - nx * recuo, (topo + 0.6) / 2, z - nz * recuo], [nx ? fundo : 7.98, topo + 0.6, nz ? fundo : 7.98], '#847c90');
}

/**
 * Um lado da transversal depois das esquinas: de `de` (o fim dos quarteirões) até o prédio atravessado em `fim`,
 * os dois em X. Os carros do cruzamento passam no asfalto do meio, que fica livre.
 */
function braco(m: Montagem, s: Sorteio, z: number, de: number, vaos: number, fim: number): void {
  const lado = Math.sign(de);
  for (const parede of [-1, 1]) {
    // Virada para o asfalto.
    const giro = (parede * Math.PI) / 2;
    for (let i = 0; i < vaos; i++) predio(m, s, de + lado * (i + 0.5) * 8, z + (parede * RUA) / 2, giro, 5, [2, 2, 3, 3, 4]);
  }
  for (let i = -1; i <= 1; i++) predio(m, s, fim, z + i * 8, lado > 0 ? Math.PI : 0, 9, [3, 4, 4, 5]);

  // Calçada e meio-fio, da beira da avenida até o fundo.
  const comeco = lado > 0 ? 21.8 : -2.9;
  const e = new Vector3(1, 1, 8 / 7.6);
  for (let x = comeco + lado * 4; Math.abs(x) - 4 < Math.abs(fim); x += lado * 8) {
    for (const parede of [-1, 1]) {
      const giro = (parede * Math.PI) / 2;
      m.caixa('liso', [x, -0.05, z + parede * 5.95], [8, 0.094, 2.75], '#3c3640').por('meio_fio', x, 0, z + parede * 4.6, giro, e);
    }
  }

  for (const [i, avanco] of [6, 19, 31].entries()) {
    const parede = (i + (z > VAO ? 1 : 0)) % 2 ? 1 : -1;
    const x = de + lado * (avanco + s.entre(-2, 2));
    m.por(`palmeira_${Math.floor(s.valor() * 3)}`, x, 0, z + parede * 5.6, s.valor() * 6);
    // O braço do poste aponta para o asfalto.
    m.por('poste', x + lado * 5, 0, z - parede * 5.1, (-parede * Math.PI) / 2);
  }
}

/** Vidro, ferragem e luzinhas não se notam lá no fundo, e cada material é um desenho a mais. */
export const SO_DE_PERTO = ['vidro', 'metal', 'luz', 'cartaz_luz'];

/** Metros em Z a partir dos quais a parede da esquina tapa o miolo da transversal. */
export const LONGE_DA_TRANSVERSAL = 40;

export const centroDaTransversal = (q: number) => q * VAO + QUARTEIRAO + RUA / 2;

/** Fecha a transversal depois do quarteirão `q`: uma montagem para cada lado, que sai do desenho inteira. */
export function fecharTransversal(nova: () => Montagem, q: number, s: Sorteio): Montagem[] {
  const z = centroDaTransversal(q);
  return ([[-16.6, 5, -58], [34.8, 3, 59.5]] as const).map(([de, vaos, fim]) => {
    const m = nova();
    braco(m, s, z, de, vaos, fim);
    return m;
  });
}
