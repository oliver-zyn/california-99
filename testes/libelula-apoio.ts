import { Vector3 } from 'three';
import { expect, vi } from 'vitest';
import { Trajeto } from '../src/fases/libelula/trajeto';
import { Voo } from '../src/fases/libelula/voo';
import { CameraJogo } from '../src/motor/camera';
import type { Corrida } from './robo';

/** Nunca longe do corredor, nem no chão, nem de volta para trás do começo. */
export function dentroDoCorredor(semente: number, trilha: Corrida['trilha']): void {
  const t = new Trajeto(semente);
  const p = new Vector3();
  let s = 0;
  for (const { x, y, z } of trilha) {
    let menor = Infinity;
    let perto = s;
    for (let k = Math.max(-10, s - 25); k < s + 25; k += 1) {
      t.ponto(k, 0, 0, p);
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < menor) [menor, perto] = [d, k];
    }
    s = perto;
    expect(menor).toBeLessThan(t.largura(s) + 7);
    expect(Math.abs(y - t.altura(s))).toBeLessThan(t.folga(s) + 16);
    expect(y).toBeGreaterThan(8);
  }
}

/** Pode bater várias vezes no mesmo vão, mas nunca fica grudado: em 3 s sempre anda. */
export function semGrudar(trilha: Corrida['trilha']): void {
  for (let i = 0; i + 30 < trilha.length; i++) {
    const [a, ...resto] = trilha.slice(i, i + 30);
    expect(Math.max(...resto.map(b => Math.hypot(a!.x - b.x, a!.y - b.y, a!.z - b.z)))).toBeGreaterThan(5);
  }
}

/** Guarda a câmera que a fase move, para o teste ler onde ela está. */
export function espiarCamera(): () => CameraJogo {
  let camera: CameraJogo | undefined;
  const original = CameraJogo.prototype.mirar;
  vi.spyOn(CameraJogo.prototype, 'mirar').mockImplementation(function (this: CameraJogo, ...a) {
    camera = this;
    return original.apply(this, a);
  });
  return () => camera!;
}

/** Guarda o voo da fase, para o teste ler `s`, `u` e `v`. */
export function espiarVoo(): () => Voo {
  let voo: Voo | undefined;
  const original = Voo.prototype.passo;
  vi.spyOn(Voo.prototype, 'passo').mockImplementation(function (this: Voo, ...a) {
    voo = this;
    return original.apply(this, a);
  });
  return () => voo!;
}
