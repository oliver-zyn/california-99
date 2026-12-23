import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CENAS } from '../src/fases/libelula/cenas';
import { sortearPercurso, vaoEm } from '../src/fases/libelula/percurso';
import { distancia } from '../src/fases/libelula/solidos';
import { Trajeto } from '../src/fases/libelula/trajeto';
import { altoDoVoador } from '../src/fases/libelula/voadores';
import { SOBRA, type Vao } from '../src/fases/libelula/voo';

describe('cenas da libélula', () => {
  it('na cinemática, em que o voo segue sozinho, nada fica no alcance de quem voa', () => {
    const [p, q, fora] = [new Vector3(), new Vector3(), new Vector3()];
    const vao: Vao = { u: 0, v: 0, largura: 0, folga: 0 };
    const perto = new Set<string>();
    for (let semente = 1; semente <= 30; semente++) {
      const t = new Trajeto(semente);
      const { solidos, passagens, voadores } = sortearPercurso(t, semente);
      // Balão e disco balançam e não estão entre os sólidos parados.
      const ovos = voadores.flatMap(o => {
        if (o.tipo === 'dirigivel') return [];
        const { x, y, z } = t.ponto(o.s, o.u, o.v, q);
        return [{ s: o.s, o, ovo: { forma: 'ovo', x, y, z, raio: o.raio, alto: altoDoVoador(o) } as const }];
      });
      CENAS.forEach(({ s0, s1 }, cena) => {
        for (let s = s0; s < s1; s += 3) {
          vaoEm(t, passagens, s, vao);
          const [du, dv] = [vao.largura + SOBRA, vao.folga + SOBRA];
          for (const a of [-1, -0.5, 0, 0.5, 1]) {
            for (const b of [-1, -0.5, 0, 0.5, 1]) {
              t.ponto(s, vao.u + a * du, vao.v + b * dv, p);
              // A ponta da asa fica a menos de 3 m do meio do corpo.
              if (solidos.menor(p, s, fora) < 3) perto.add(`cena ${cena} semente ${semente} sólido perto de s ${Math.round(s / 20) * 20}`);
              for (const { s: onde, o, ovo } of ovos) {
                if (Math.abs(onde - s) < 60 && distancia(ovo, p, fora) < 3) perto.add(`cena ${cena} semente ${semente} ${o.tipo} em s ${Math.round(onde)}`);
              }
            }
          }
        }
      });
      expect(passagens.length).toBeGreaterThan(10);
    }
    expect([...perto]).toEqual([]);
  });
});
