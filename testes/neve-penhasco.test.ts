import { describe, expect, it } from 'vitest';
import { ARCO, ARCOS, PENHASCO, Relevo } from '../src/fases/neve/relevo';
import { TANQUE } from '../src/fases/neve/vale';
import { correr } from './robo';

describe('penhasco e arcos da neve', () => {
  it.each([0.6, 1.4, 2.4])('quem pula %f m depois da beira do penhasco ainda pousa no tanque', async depois => {
    const noTanque: number[] = [];
    let naBeira = 0;
    await correr('neve', 1, (_, { fase, cena, personagem }) => {
      fase.desenhar(1, 0);
      const { z } = personagem.raiz.position;
      if (z > PENHASCO - 3 && z < PENHASCO) naBeira++;
      const carreta = cena.getObjectByName('carreta')!;
      if (carreta.visible && personagem.raiz.position.y < carreta.position.y + TANQUE.eixo + TANQUE.raio + 0.3) {
        noTanque.push(z - carreta.position.z);
      }
      const comandos = fase.piloto();
      return z > PENHASCO - 14 && z < PENHASCO + 40 ? { ...comandos, pular: z < PENHASCO + depois } : comandos;
    });
    // A beira não segura ninguém: passa por ela na velocidade em que veio.
    expect(naBeira).toBeLessThan(15);
    expect(noTanque.length).toBeGreaterThan(60);
    expect(Math.min(...noTanque)).toBeGreaterThan(0);
    expect(Math.max(...noTanque)).toBeLessThan(TANQUE.comprimento);
  });

  it('os arcos são sólidos dos dois lados e deixam a pista livre', async () => {
    const relevo = new Relevo(1);
    await correr('neve', 1, (passo, { fase, fisica }) => {
      if (passo !== 1) return fase.piloto();
      const { mundo, RAPIER } = fisica;
      const bate = (x: number, y: number, z: number) => {
        let algum = false;
        mundo.intersectionsWithShape({ x, y, z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Ball(0.42), () => !(algum = true));
        return algum;
      };
      for (const z of ARCOS) {
        const centro = relevo.centroEm(z);
        for (const lado of [-1, 1]) {
          const x = centro + lado * ARCO.meiaLargura;
          expect(bate(x, Math.max(relevo.altura(centro, z) + 1.6, relevo.altura(x, z) + 0.6), z)).toBe(true);
        }
        for (let u = -8; u <= 8; u += 2) expect(bate(centro + u, relevo.altura(centro + u, z) + 0.6, z)).toBe(false);
      }
      return fase.piloto();
    });
  });
});
