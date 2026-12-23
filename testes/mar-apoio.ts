import { vi } from 'vitest';
import { Cacador } from '../src/fases/mar/cacador';
import { Nadador } from '../src/fases/mar/nado';
import { Surfista } from '../src/fases/mar/surfe';

/** Quem nada, o tubarão e quem surfa na partida que está correndo. */
export function espiarMar(): { nadador?: Nadador; cacador?: Cacador; surfista?: Surfista } {
  const vistos: ReturnType<typeof espiarMar> = {};
  const { passo } = Nadador.prototype;
  vi.spyOn(Nadador.prototype, 'passo').mockImplementation(function (this: Nadador, ...a) {
    vistos.nadador = this;
    passo.apply(this, a);
  });
  const { passo: passoDoCacador } = Cacador.prototype;
  vi.spyOn(Cacador.prototype, 'passo').mockImplementation(function (this: Cacador, ...a) {
    vistos.cacador = this;
    passoDoCacador.apply(this, a);
  });
  const { passo: passoDoSurfista } = Surfista.prototype;
  vi.spyOn(Surfista.prototype, 'passo').mockImplementation(function (this: Surfista, ...a) {
    vistos.surfista = this;
    return passoDoSurfista.apply(this, a);
  });
  return vistos;
}
