import { Vector3 } from 'three';
import type { Comandos } from '../src/motor/entrada';
import type { Olhar } from '../src/motor/olhar';
import { montarFase } from './taxa';

export type Montada = Awaited<ReturnType<typeof montarFase>>;

export interface Quadro extends Montada {
  /** Primeiro quadro depois de uma cinemática ou de uma volta ao caminho: aqui a câmera pode cortar. */
  cortou: boolean;
  quadro: number;
}

interface Pedido {
  /** Gira a câmera antes de cada quadro. */
  mexer?: (olhar: Olhar) => void;
  /** Sem isto, joga o piloto. */
  comandos?: (p: Montada) => Partial<Comandos> | void;
  segundos?: number;
  /** Metros num quadro que só a volta de uma queda anda. */
  volta?: number;
  /** Mostra também as cinemáticas. */
  tudo?: boolean;
}

/** Joga no laço do jogo, a 60 quadros por segundo, e entrega a `ver` cada quadro em que o jogador está no comando. */
export async function filmar(id: string, semente: number, ver: (q: Quadro) => void, { mexer, comandos, segundos = 240, volta = 1.2, tudo = false }: Pedido = {}) {
  const partida: Montada = await montarFase(id, semente, fase => comandos?.(partida) ?? fase.piloto());
  const { laco, cinema, olhar, personagem, estado, camera } = partida;
  camera.intensidade = 0;
  const antes = new Vector3().copy(personagem.raiz.position);
  let cortou = true;
  for (let quadro = 0; quadro < 60 * segundos && !estado.fim; quadro++) {
    mexer?.(olhar);
    laco.quadro(1 / 60);
    const p = personagem.raiz.position;
    if (p.distanceTo(antes) > volta) cortou = true;
    antes.copy(p);
    if (cinema.ativa && !tudo) cortou = true;
    else {
      ver({ ...partida, cortou, quadro });
      cortou = false;
    }
  }
  partida.encerrar();
  return partida;
}

const direcao = new Vector3();

/** Para onde a câmera olha no chão, em radianos: 0 é +Z. */
export function rumoDaCamera({ camera }: Montada): number {
  camera.three.getWorldDirection(direcao);
  return Math.atan2(direcao.x, direcao.z);
}

/** Quanto ele andou para a direita da tela desde `antes`, em metros. */
export function paraADireita({ camera, personagem }: Montada, antes: Vector3): number {
  camera.three.updateMatrixWorld();
  direcao.setFromMatrixColumn(camera.three.matrixWorld, 0);
  return personagem.raiz.position.clone().sub(antes).dot(direcao);
}
