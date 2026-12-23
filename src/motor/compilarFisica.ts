import rapier from '@dimforge/rapier3d-compat';
import { aquecerFisica } from './aquecerFisica';
import { iniciarRapier } from './iniciarRapier';

/**
 * Roda num worker: baixa o WebAssembly do Rapier, compila e usa uma vez. O módulo que volta para a página divide
 * o código com este, então lá o primeiro passo da física já o encontra compilado.
 */
addEventListener('message', async ({ data }: MessageEvent<string>) => {
  try {
    const modulo = await WebAssembly.compile(await (await fetch(data)).arrayBuffer());
    await iniciarRapier(rapier, modulo);
    aquecerFisica(rapier);
    postMessage(modulo);
  } catch {
    // Promessa rejeitada aqui não chega ao `onerror` da página, que ficaria esperando.
    postMessage(null);
  }
});
