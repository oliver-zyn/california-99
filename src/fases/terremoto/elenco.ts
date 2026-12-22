import { Vector3 } from 'three';
import { degrau } from '../../motor/contas';
import { Elenco } from '../../motor/modelos';
import { Personagem } from '../../motor/personagem';
import type { IdPersonagem } from '../../motor/tipos';
import { semTela } from './materiais';

const TODOS: readonly IdPersonagem[] = ['milo', 'ray', 'buck', 'dutch'];
const DE_LADO = new Vector3(1, 0, 0);

/** Os quatro corredores juntos na cena. No robô são bonecos. */
export async function chamarOsQuatro(): Promise<Record<IdPersonagem, Personagem>> {
  const elenco = new Elenco();
  if (!semTela) await elenco.carregar();
  return Object.fromEntries(TODOS.map(id => [id, semTela ? new Personagem(id) : elenco.criar(id)])) as Record<IdPersonagem, Personagem>;
}

/** Mistura o trote, a corrida e a disparada conforme a rapidez. */
export function passada(p: Personagem, rapidez: number, transicao = 0.16): void {
  const anda = degrau(0.4, 2.6, rapidez);
  const corre = degrau(7.7, 9.2, rapidez);
  p.misturar({ parado: 1.001 - anda, correr: anda * (1 - corre) + 0.001, correr_rapido: anda * corre + 0.001 }, transicao);
  p.acompanhar(Math.max(rapidez, 2));
}

/** Braços por cima da cabeça, de susto. `quanto` de 0 a 1. */
export function protegerACabeca(p: Personagem, quanto: number): void {
  if (quanto <= 0.01) return;
  for (const lado of ['E', 'D'] as const) {
    p.girarOsso(`braco_${lado}`, DE_LADO, -2.1 * quanto);
    p.girarOsso(`antebraco_${lado}`, DE_LADO, -1.2 * quanto);
  }
  p.girarOsso('coluna', DE_LADO, 0.25 * quanto);
}

