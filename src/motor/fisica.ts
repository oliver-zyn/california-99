import type RAPIER from '@dimforge/rapier3d-compat';
import { PASSO } from './laco';

export type { RAPIER };

let modulo: typeof RAPIER;
let pronto: Promise<void> | null = null;

/** O navegador só compila o passo da física ao usá-lo, e leva 50 ms: que seja aqui, no carregamento. */
function aquecer(rapier: typeof RAPIER): void {
  const mundo = new rapier.World({ x: 0, y: -9.81, z: 0 });
  mundo.createCollider(rapier.ColliderDesc.cuboid(5, 0.1, 5));
  const corpo = mundo.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(0, 0.55, 0));
  mundo.createCollider(rapier.ColliderDesc.ball(0.5), corpo);
  for (let i = 0; i < 3; i++) mundo.step();
  mundo.free();
}

/** O Rapier é WebAssembly e pesa 2 MB: vem uma vez só, antes da primeira fase e fora da abertura. */
export const prepararFisica = (): Promise<void> =>
  (pronto ??= import('@dimforge/rapier3d-compat')
    .then(async ({ default: rapier }) => {
      await rapier.init();
      modulo = rapier;
      aquecer(rapier);
    })
    .catch((erro: unknown) => {
      pronto = null;
      throw erro;
    }));

/** Mundo de física de uma fase. O motor cria antes de `carregar` e libera depois de `encerrar`. */
export class Fisica {
  readonly mundo: RAPIER.World;
  readonly RAPIER = modulo;

  constructor(gravidade = -9.81) {
    this.mundo = new modulo.World({ x: 0, y: gravidade, z: 0 });
    this.mundo.timestep = PASSO;
  }

  passo(): void {
    this.mundo.step();
  }

  liberar(): void {
    this.mundo.free();
  }
}
