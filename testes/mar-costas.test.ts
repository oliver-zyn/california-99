import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { naFace } from '../src/fases/mar/onda';
import { ALCANCE } from '../src/fases/mar/surfe';
import { limitar } from '../src/motor/contas';
import { assistir, conferirCenas, filmar, medirCostas, type Montada } from './apoio-camera';
import { espiarMar } from './mar-apoio';

afterEach(() => vi.restoreAllMocks());

/** Com a pedra encostada a câmera a contorna; sem isso, só o corpo virando a deixa para trás. */
const DAS_COSTAS = 45;
/** Segundos até o tubarão da carona apontar para a subida. */
const VIRAR = 1.5;

/** Em 4:3, a tela mais estreita em que se joga. */
const noQuadro = (p: Vector3, { camera: { three } }: Montada) => {
  p.project(three);
  return Math.abs(p.x) * three.aspect < 4 / 3 && Math.abs(p.y) < 1 && p.z < 1;
};

describe('câmera do mar', () => {
  it.each([1, 2, 3, 4, 5, 6])(`fica a menos de ${DAS_COSTAS}° das costas, sem corte, com o tubarão à vista, e as cenas não tiram nada, na semente %i`, async semente => {
    const mar = espiarMar();
    const [frente, p] = [new Vector3(), new Vector3()];
    let [carona, anuncios, vistos] = [0, 0, 0];
    const partida = await medirCostas('mar', semente, q => {
      const { controles: { atual }, personagem: { raiz } } = q;
      if (atual === 'surfe') return null;
      if (atual === 'carona') {
        carona += 1 / 60;
        frente.set(0, 0, 1).applyQuaternion(raiz.quaternion);
        return carona > VIRAR ? Math.atan2(frente.x, frente.z) : null;
      }
      const { estado, posicao } = mar.cacador!;
      if (estado === 'anuncio') {
        anuncios++;
        if (noQuadro(p.copy(posicao), q)) vistos++;
      }
      return mar.nadador!.rumo;
    }, { corpo: ({ controles: { atual }, personagem: { raiz } }) => (atual === 'nado' ? mar.nadador!.posicao : p.set(0, 0.97, 0).applyQuaternion(raiz.quaternion).add(raiz.position)) });
    const { angulo, vira, cenas } = partida;
    conferirCenas(partida);
    expect(cenas, 'abertura, saída da água e salto').toHaveLength(3);
    expect(angulo).toBeLessThan(DAS_COSTAS);
    expect(vira).toBeLessThan(5);
    expect(anuncios).toBeGreaterThan(60);
    // Quem vira as costas para ele no meio do aviso o perde de vista.
    expect(vistos / anuncios).toBeGreaterThan(0.75);
  });

  it('no surfe a câmera fica atrás e do lado da praia, e toda barbatana aparece pelo menos 1 s antes de encostar', async () => {
    const mar = espiarMar();
    const [direcao, p, normal] = [new Vector3(), new Vector3(), new Vector3()];
    const desde = new Map<object, number>();
    const avisos: number[] = [];
    await filmar('mar', 3, q => {
      const s = mar.surfista;
      if (q.controles.atual !== 'surfe' || !s) return;
      q.camera.three.getWorldDirection(direcao);
      // Olha para a parede e para a frente dele: correr na onda é ir para a direita e para o fundo da tela.
      expect(direcao.z).toBeGreaterThan(0.4);
      expect(direcao.x).toBeGreaterThan(0.6);
      for (const e of s.encontros) {
        if (e.tipo !== 'barbatana') continue;
        naFace(s.distancia(e), e.f, p, normal);
        p.z += q.personagem.raiz.position.z - s.d;
        if (s.aVista(e) > 0 && !desde.has(e) && noQuadro(p, q)) desde.set(e, s.tempo);
        // Só vale depois de 1 s fora da espuma.
        if (s.d - s.distancia(e) < ALCANCE && s.aVista(e) >= 1 && !avisos[s.encontros.indexOf(e)] && Math.abs(e.f - s.f) < 0.17) avisos[s.encontros.indexOf(e)] = s.tempo - (desde.get(e) ?? s.tempo);
      }
    }, {
      // Vai ao encontro de cada uma.
      comandos: ({ controles }, fase) => {
        const s = mar.surfista;
        if (controles.atual !== 'surfe' || !s) return fase.piloto();
        const alvo = s.encontros.find(e => e.tipo === 'barbatana' && !e.feito)?.f ?? 0.4;
        return { ...fase.piloto(), pular: s.tempo > 16, x: limitar(10.5 - s.d, -1, 1), y: limitar((alvo - s.f) * 6, -1, 1) };
      },
    });
    const vistos = avisos.filter(a => a !== undefined);
    expect(vistos.length).toBeGreaterThan(3);
    expect(Math.min(...vistos)).toBeGreaterThan(0.95);
  });

  it('pular as três cenas leva ao mesmo fim', async () => {
    const pulada = await assistir('mar', 2, ({ cinema }, fase) => (cinema.ativa ? { acao: cinema.tempo > 0.5 } : fase.piloto()));
    expect(pulada.fim).toBe('concluir');
    expect(pulada.cenas.map(c => c.dura < 0.7)).toEqual([true, true, true]);
    expect(pulada.placar.pontos).toBeGreaterThan(2000);
  });
});
