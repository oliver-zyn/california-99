import { Group, Mesh, MeshLambertMaterial, type Scene, type Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import type { Carro } from './carro';
import { fita } from './fita';
import { FIM, type Percurso, SALTO } from './percurso';
import type { Transito } from './transito';

/** Tudo o que não é o carro do jogador. */
export class Cenario extends Group {
  constructor(
    readonly pista: Percurso,
    readonly transito: Transito,
    readonly semente: number,
  ) {
    super();
  }

  async montar(_cena: Scene, _camera: CameraJogo, pausa: (parte: number) => Promise<void>): Promise<void> {
    const { pista } = this;
    const asfalto = new MeshLambertMaterial({ color: '#5a5a62' });
    for (const [de, ate] of [[-190, SALTO], [SALTO + 1, FIM - 1]] as const) {
      const chao = new Mesh(fita(pista, { de, ate, passo: 2, colunas: s => [-pista.meia(s), 0, pista.meia(s)] }), asfalto);
      chao.receiveShadow = true;
      this.add(chao);
    }
    await pausa(0.9);
  }

  quebrarCancela(_s: number, _u: number, _v: Vector3): void {}
  amassarRosquinha(_u: number, _alto: number): void {}
  passo(_dt: number, _carro: Carro): void {}
  desenhar(_carro: Carro, _visto: Vector3, _alfa: number, _dt: number): void {}
  encerrar(): void {}
}
