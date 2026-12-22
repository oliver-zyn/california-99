import { AmbientLight, Fog, Group, type PerspectiveCamera, type Quaternion, type Vector3 } from 'three';
import type { Personagem } from '../../motor/personagem';
import type { Carrinho } from './carrinho';
import type { Escalada } from './escalada';
import type { Turma } from './lenhadores';
import type { Mapa } from './mapa';
import type { Urso } from './urso';

export interface Vivos {
  urso: Urso;
  turma: Turma;
  escalada: Escalada;
  carrinho: Carrinho;
}

/** Tudo o que se vê na fase. Não decide nada: só mostra o que a lógica manda. */
export class Cenario {
  readonly raiz = new Group();
  readonly nevoa = new Fog('#0b1a18', 40, 160);
  constructor(readonly mapa: Mapa, readonly personagem: Personagem) {
    this.raiz.add(new AmbientLight());
  }
  async carregar(progresso: (parte: number) => void): Promise<void> { progresso(1); }
  levantarFolhas(_p: Vector3, _n: number): void {}
  faiscar(_p: Vector3, _rumo: number, _n: number): void {}
  acenar(): void {}
  empinar(_p: Vector3, _rumo: number): void {}
  alertar(_p: Carrinho['proximo']): void {}
  porCarrinho(_p: Vector3, _q: Quaternion, _s: number): void {}
  passo(_dt: number, _v: Vivos): void {}
  desenhar(_alfa: number, _dt: number, _c: PerspectiveCamera, _visto: Vector3, _momento: string, _v: Vivos): void {}
  encerrar(): void {}
}
