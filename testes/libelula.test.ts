import { Euler, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { rota, sortearPercurso } from '../src/fases/libelula/percurso';
import { FIM, Trajeto } from '../src/fases/libelula/trajeto';
import { CORPO, TOMBADO } from '../src/fases/libelula/voo';

const SEMENTES = Array.from({ length: 40 }, (_, i) => i + 1);

describe('percurso da libélula', () => {
  it('sempre há por onde passar entre os prédios e as estruturas', () => {
    const [p, base, fora] = [new Vector3(), new Vector3(), new Vector3()];
    const giro = new Quaternion();
    const apertos: string[] = [];
    for (const semente of SEMENTES) {
      const t = new Trajeto(semente);
      const { passagens, solidos } = sortearPercurso(t, semente);
      for (let s = 0; s < FIM; s += 1.5) {
        const { u, v, tombo } = rota(passagens, s);
        t.ponto(s, u, v, base);
        giro.setFromEuler(new Euler(0, t.rumo(s), tombo * TOMBADO, 'YXZ'));
        for (const c of CORPO) {
          p.copy(c.p).applyQuaternion(giro).add(base);
          const folga = solidos.menor(p, s, fora) - c.raio;
          if (folga < 0.25) apertos.push(`semente ${semente} s ${s} folga ${folga.toFixed(2)} u ${u.toFixed(1)} v ${v.toFixed(1)}`);
        }
      }
    }
    expect(apertos).toEqual([]);
  });
});
