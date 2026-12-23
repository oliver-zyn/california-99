import type RAPIER from '@dimforge/rapier3d-compat';

/**
 * No navegador, `init` recebe o módulo já compilado (`rapierSemBase64`, em `vite.config.ts`). O pacote original,
 * que os testes de código usam, ignora o argumento e lê o dele.
 */
export const iniciarRapier = (rapier: typeof RAPIER, modulo?: WebAssembly.Module): Promise<void> =>
  (rapier.init as (modulo?: WebAssembly.Module) => Promise<void>)(modulo);
