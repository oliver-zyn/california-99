import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CENAS, planoEm, SILHUETAS } from '../src/fases/libelula/cenas';
import { sortearPercurso, vaoEm } from '../src/fases/libelula/percurso';
import { distancia } from '../src/fases/libelula/solidos';
import { Trajeto } from '../src/fases/libelula/trajeto';
import { altoDoVoador } from '../src/fases/libelula/voadores';
import { SOBRA, type Vao } from '../src/fases/libelula/voo';
import { PASSO } from '../src/motor/laco';
import { espiarCamera } from './libelula-apoio';
import { correr } from './robo';

afterEach(() => vi.restoreAllMocks());

describe('comando nas cenas', () => {
  it('o comando lateral segue a tela, de costas e de frente', async () => {
    const camera = espiarCamera();
    const cena = CENAS[1]!;
    const t = new Trajeto(3);
    const p = new Vector3();
    /** Voa com o piloto até `s0` e depois segura `x`. Devolve onde estava e o lado direito da tela, meio segundo depois. */
    const voar = async (s0: number, x: number) => {
      let desde = -1;
      const onde = new Vector3();
      const direita = new Vector3();
      await correr('libelula', 3, (passo, { fase, personagem }) => {
        if (desde < 0 && personagem.raiz.position.distanceTo(t.ponto(s0, 0, personagem.raiz.position.y - t.altura(s0), p)) < 26 && personagem.raiz.position.z > p.z - 1) desde = passo;
        if (desde < 0) return fase.piloto();
        const n = passo - desde;
        if (n === 40) {
          fase.desenhar(1, PASSO);
          onde.copy(personagem.raiz.position);
          direita.setFromMatrixColumn(camera().three.matrixWorld, 0);
        }
        return n < 6 ? {} : n <= 40 ? { x } : fase.piloto();
      });
      expect(desde).toBeGreaterThan(0);
      return { onde, direita };
    };
    for (const s0 of [640, cena.s0 + 20]) {
      const [paraDireita, paraEsquerda] = [await voar(s0, 1), await voar(s0, -1)];
      expect(paraDireita.onde.clone().sub(paraEsquerda.onde).dot(paraDireita.direita), `s ${s0}`).toBeGreaterThan(1);
    }
  });
});

describe('cenas da libélula', () => {
  it('cada plano dura o bastante para ser visto e as cenas não se encostam', () => {
    CENAS.forEach((c, i) => {
      const anterior = CENAS[i - 1];
      // A 40 m/s, um segundo entre uma cena e outra para retomar o voo.
      if (anterior) expect(c.s0 - anterior.s1).toBeGreaterThan(40);
      // A 33 m/s na cidade, um segundo por plano.
      let comeco = 0;
      for (const p of c.planos) {
        expect((p.ate - comeco) * (c.s1 - c.s0)).toBeGreaterThan(33);
        comeco = p.ate;
      }
      if (c.planos.length) expect(comeco).toBe(1);
    });
    for (const [s0] of SILHUETAS) expect(planoEm(s0 + 6).plano).toBeGreaterThanOrEqual(0);
  });

  it('enquanto a câmera olha para outro lado, nada fica no alcance de quem voa', () => {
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
