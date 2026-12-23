import { vi } from 'vitest';
import { Prancha } from '../src/fases/neve/prancha';

/** Guarda a prancha da partida que está correndo. */
export function espiarPrancha(): () => Prancha {
  let prancha: Prancha | undefined;
  const { passo } = Prancha.prototype;
  vi.spyOn(Prancha.prototype, 'passo').mockImplementation(function (this: Prancha, ...a) {
    prancha = this;
    return passo.apply(this, a);
  });
  return () => prancha!;
}
