import { misturar } from '../../motor/contas';
import type { Vista } from './camera';

export const NAVE_MAE = 2060;
export const MAQUINA = 2500;
/** Onde RAY se prepara para saltar. */
export const SALTO = MAQUINA + 36;

/** Trecho do céu em que uma cinemática passa: ali o voo segue sozinho pelo caminho, e nada mais fica por perto. */
export interface Cena {
  s0: number;
  s1: number;
}

/** BUCK despenca da nave-mãe. */
export const CENA_DA_NAVE: Cena = { s0: NAVE_MAE - 70, s1: NAVE_MAE + 90 };
/** MILO na máquina de madeira: começa a chegada. */
export const CENA_DA_MAQUINA: Cena = { s0: MAQUINA - 70, s1: SALTO };
export const CENAS: readonly Cena[] = [CENA_DA_NAVE, CENA_DA_MAQUINA];

export function misturarVistas(a: Vista, b: Vista, k: number, alvo: Vista): Vista {
  for (const campo of Object.keys(a) as (keyof Vista)[]) alvo[campo] = misturar(a[campo], b[campo], k);
  return alvo;
}
