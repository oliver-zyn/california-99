import RAPIER from '@dimforge/rapier3d-compat';
import { PASSO } from './laco';

export { RAPIER };

let pronto: Promise<void> | null = null;
/** O Rapier é WebAssembly: precisa carregar uma vez antes do primeiro mundo. */
export const prepararFisica = (): Promise<void> => (pronto ??= RAPIER.init());

/** Mundo de física de uma fase. O motor cria antes de `carregar` e libera depois de `encerrar`. */
export class Fisica {
  readonly mundo: RAPIER.World;
  readonly RAPIER = RAPIER;

  constructor(gravidade = -9.81) {
    this.mundo = new RAPIER.World({ x: 0, y: gravidade, z: 0 });
    this.mundo.timestep = PASSO;
  }

  passo(): void {
    this.mundo.step();
  }

  liberar(): void {
    this.mundo.free();
  }
}
