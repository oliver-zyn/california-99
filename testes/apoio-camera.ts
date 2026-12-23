import { Vector3 } from 'three';
import { expect } from 'vitest';
import { giroCurto } from '../src/motor/contas';
import type { Comandos } from '../src/motor/entrada';
import type { Fase } from '../src/motor/tipos';
import { montarFase } from './taxa';

export const GRAU = 180 / Math.PI;
export type Montada = Awaited<ReturnType<typeof montarFase>>;

/** Um quadro com o jogador no comando. */
export interface Quadro extends Montada {
  /** Primeiro quadro depois de uma cinemática ou de uma queda: ali o corte vale. */
  cortou: boolean;
}

export interface Filmagem {
  /** Chamado antes de cada quadro, para mexer no olhar. */
  mexer?: (p: Montada, quadro: number) => void;
  /** No lugar do piloto. */
  comandos?: (p: Montada, fase: Fase) => Partial<Comandos>;
  /** Diz se neste quadro o jogador caiu, voa sem comando ou acabou de voltar: a câmera é de outra cena. */
  semComando?: (p: Montada) => boolean;
  segundos?: number;
}

export interface CenaVista {
  dura: number;
  /** O que ela tirou de vida e de tempo: zero ou negativo. */
  vida: number;
  tempo: number;
}

/**
 * Joga no laço do jogo, a 60 quadros por segundo e sem tremor, e entrega a `ver` só os quadros em que o jogador manda.
 * Devolve também as cinemáticas da partida.
 */
export async function filmar(id: string, semente: number, ver: (q: Quadro) => void, { mexer, comandos, semComando, segundos = 240 }: Filmagem = {}) {
  const partida: Montada = await montarFase(id, semente, fase => comandos?.(partida, fase) ?? fase.piloto());
  const { laco, cinema, camera, placar, estado } = partida;
  camera.intensidade = 0;
  const cenas: CenaVista[] = [];
  let [cortou, era] = [true, false];
  let antes = { vida: placar.vida, tempo: placar.tempo };
  for (let quadro = 0; quadro < segundos * 60 && !estado.fim; quadro++) {
    mexer?.(partida, quadro);
    laco.quadro(1 / 60);
    if (cinema.ativa && !era) cenas.push({ dura: 0, vida: 0, tempo: 0 });
    else if (cinema.ativa) {
      const cena = cenas.at(-1)!;
      cena.dura = cinema.tempo;
      cena.vida = Math.min(cena.vida, placar.vida - antes.vida);
      cena.tempo = Math.min(cena.tempo, placar.tempo - antes.tempo);
    }
    era = cinema.ativa;
    antes = { vida: placar.vida, tempo: placar.tempo };
    if (estado.fim) break;
    if (cinema.ativa || semComando?.(partida)) cortou = true;
    else {
      camera.three.updateMatrixWorld();
      ver({ ...partida, cortou });
      cortou = false;
    }
  }
  partida.encerrar();
  return { ...estado, cenas, placar };
}

interface Costas extends Filmagem {
  /** O ponto do corpo que a câmera segue. Padrão: os pés. */
  corpo?: (p: Montada) => Vector3;
}

/**
 * Quanto a câmera sai das costas, em graus, e quanto anda e vira de um quadro para o outro, em volta de quem joga.
 * `rumo` nulo: neste quadro não há costas para medir, só o corte.
 */
export async function medirCostas(id: string, semente: number, rumo: (p: Montada) => number | null, { corpo = p => p.personagem.raiz.position, ...filmagem }: Costas = {}) {
  const [direcao, antes, onde, ali] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const maior = { angulo: 0, anda: 0, vira: 0, quadros: 0 };
  const partida = await filmar(id, semente, q => {
    const c = q.camera.three;
    c.getWorldDirection(direcao);
    const costas = rumo(q);
    if (costas !== null) maior.angulo = Math.max(maior.angulo, Math.abs(giroCurto(costas, Math.atan2(direcao.x, direcao.z))) * GRAU);
    onde.copy(c.position).sub(corpo(q));
    if (!q.cortou) {
      maior.anda = Math.max(maior.anda, onde.distanceTo(ali));
      maior.vira = Math.max(maior.vira, direcao.angleTo(antes) * GRAU);
    }
    antes.copy(direcao);
    ali.copy(onde);
    maior.quadros++;
  }, filmagem);
  return { ...maior, ...partida };
}

/** Só as cinemáticas e o placar da partida. */
export const assistir = (id: string, semente: number, comandos?: Filmagem['comandos']) => filmar(id, semente, () => undefined, comandos ? { comandos } : {});

/** Abertura, chegada e no máximo uma cena no meio, de 2 a 3 segundos, sem tirar vida nem tempo. */
export function conferirCenas({ fim, cenas }: Awaited<ReturnType<typeof assistir>>): void {
  expect(fim).toBe('concluir');
  expect(cenas.length).toBeGreaterThanOrEqual(2);
  expect(cenas.length).toBeLessThanOrEqual(3);
  for (const { vida, tempo } of cenas) expect([vida, tempo]).toEqual([0, 0]);
  if (cenas.length < 3) return;
  expect(cenas[1]!.dura).toBeGreaterThan(1.9);
  expect(cenas[1]!.dura).toBeLessThan(3.05);
}
