import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { type Plano, planoEm, PLANOS } from '../src/fases/neve/camera';
import { sortearPercurso } from '../src/fases/neve/percurso';
import { CRISTA, PENHASCO, Relevo, TROCA_DO_SOL } from '../src/fases/neve/relevo';
import { CameraJogo } from '../src/motor/camera';
import { PASSO } from '../src/motor/laco';
import { correr } from './robo';

describe('planos de câmera da neve', () => {
  it('no chão a direita do comando continua sendo a direita da tela', () => {
    for (const p of PLANOS) if (!p.noAr) expect(Math.abs(p.vista.volta)).toBeLessThan(1.25);
  });

  it('nenhum plano do chão termina em cima de um obstáculo', () => {
    for (let semente = 1; semente <= 12; semente++) {
      const { obstaculos } = sortearPercurso(new Relevo(semente), semente);
      for (const p of PLANOS) {
        // Do alto a pista já está à vista: o corte de volta não revela nada.
        if (p.noAr || p.vista.altura > 2 || p.ate > PENHASCO) continue;
        // Meio segundo de pista à vista depois do corte de volta.
        const perto = obstaculos.filter(o => o.z > p.ate && o.z < p.ate + 10 && Math.abs(o.x - new Relevo(semente).centroEm(o.z)) < 3);
        expect(perto, `semente ${semente}, plano até ${p.ate}`).toEqual([]);
      }
    }
  });

  it('o sol troca de lado junto com um corte', () => {
    expect(PLANOS.map(p => p.de)).toContain(TROCA_DO_SOL + 12);
  });

  it('no ar, um plano só entra com voo pela frente e fica até perto do pouso', () => {
    const [lado, frente] = PLANOS.filter(p => p.noAr && Math.abs(p.de - CRISTA) < 30) as [Plano, Plano];
    expect(planoEm(lado.de + 2, true, 0.2, 1.4)).toBe(lado);
    expect(planoEm(frente.de + 2, true, 0.8, 0.7, lado)).toBe(lado);
    expect(planoEm(frente.de + 2, true, 0.8, 0.3, lado)).toBeNull();
  });

  it.each([[2, 0], [3, 0], [6, 1], [7, -1]])('a câmera só salta nos cortes e nunca entra na neve nem na pedra (semente %i, lado %i)', async (semente, lado) => {
    const relevo = new Relevo(semente);
    const pedras = sortearPercurso(relevo, semente).obstaculos.filter(o => o.tipo === 'pedra');
    const mirar = vi.spyOn(CameraJogo.prototype, 'mirar');
    const cortar = vi.spyOn(CameraJogo.prototype, 'cortar');
    const antes = new Vector3();
    const agora = new Vector3();
    let cortes = 0;
    let maior = 0;
    let neve = Infinity;
    let pedra = Infinity;
    await correr('neve', semente, (passo, { fase, personagem }) => {
      fase.desenhar(1, PASSO);
      const lente = (mirar.mock.contexts.at(-1) as CameraJogo).three.position;
      const { z } = personagem.raiz.position;
      agora.copy(lente).sub(personagem.raiz.position);
      if (passo > 1 && cortes === cortar.mock.calls.length) maior = Math.max(maior, agora.distanceTo(antes));
      antes.copy(agora);
      cortes = cortar.mock.calls.length;
      mirar.mockClear();
      if (z < PENHASCO + 20) {
        neve = Math.min(neve, lente.y - relevo.alturaLivre(lente.x, lente.z));
        for (const o of pedras) {
          if (Math.abs(o.z - lente.z) > 8) continue;
          const [ex, ey, ez] = o.escala;
          pedra = Math.min(pedra, Math.hypot((o.x - lente.x) / ex, (o.y - lente.y) / ey, (o.z - lente.z) / ez));
        }
      }
      return { ...fase.piloto(), ...(lado && z % 200 > 60 && z % 200 < 110 ? { x: lado } : {}) };
    });
    vi.restoreAllMocks();
    expect(cortes).toBeGreaterThan(5);
    expect(neve).toBeGreaterThan(0.05);
    expect(pedra).toBeGreaterThan(0.95);
    expect(maior).toBeLessThan(2.6);
  });
});
