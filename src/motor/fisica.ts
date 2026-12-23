import type RAPIER from '@dimforge/rapier3d-compat';
import enderecoDoWasm from '../../node_modules/@dimforge/rapier3d-compat/dist/rapier_wasm3d_bg.wasm?url';
import { aquecerFisica } from './aquecerFisica';
import { iniciarRapier } from './iniciarRapier';
import { PASSO } from './laco';

export type { RAPIER };

let modulo: typeof RAPIER;
let pronto: Promise<void> | null = null;

/** O módulo compilado fora da linha principal, que segue desenhando. */
async function compilar(): Promise<WebAssembly.Module | undefined> {
  if (typeof Worker === 'undefined') return undefined;
  const endereco = new URL(enderecoDoWasm, location.href).href;
  let operario: Worker | undefined;
  try {
    const w = (operario = new Worker(new URL('./compilarFisica.ts', import.meta.url), { type: 'module' }));
    return await new Promise<WebAssembly.Module>((resolver, rejeitar) => {
      const falhar = () => rejeitar(new Error('O worker da física falhou.'));
      w.onmessage = ({ data }: MessageEvent<WebAssembly.Module | null>) => (data ? resolver(data) : falhar());
      w.onerror = w.onmessageerror = falhar;
      w.postMessage(endereco);
    });
  } catch {
    // Sem worker a página trava um instante, mas a fase abre. Sem internet, falha aqui, e quem chamou tenta de novo.
    return WebAssembly.compile(await (await fetch(endereco)).arrayBuffer());
  } finally {
    operario?.terminate();
  }
}

/** O Rapier é WebAssembly e pesa 3 MB: vem uma vez só, antes da primeira fase e fora da abertura. */
export const prepararFisica = (): Promise<void> =>
  (pronto ??= Promise.all([import('@dimforge/rapier3d-compat'), compilar()])
    .then(async ([{ default: rapier }, compilado]) => {
      await iniciarRapier(rapier, compilado);
      modulo = rapier;
      aquecerFisica(rapier);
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
