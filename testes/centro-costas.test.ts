import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OLHAR_NA_QUEDA } from '../src/fases/centro/camera';
import { BOCA, RESPIROS } from '../src/fases/centro/roteiro';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { assistir, conferirCenas, filmar, GRAU, medirCostas, type Montada, type Quadro } from './apoio-camera';

afterEach(() => vi.restoreAllMocks());

/** Na queda as costas são o alto: quanto a lente sai do prumo, em graus. */
const DO_PRUMO = 10;
/** Do pouso em diante não há mais o que guiar: a roda e os créditos. */
const DEPOIS_DA_BOCA = (p: Montada) => p.personagem.raiz.position.y < BOCA + 7;
const [frente, direita] = [new Vector3(), new Vector3()];
/** Para onde ela olha sem o jogador mexer: quase a prumo. */
const SEM_OLHAR = new Vector3(0, -1, -0.11).normalize();
/** Graus entre a câmera e o prumo, e entre a direita da tela e a direita do comando, que é -X. */
function tombo({ camera }: Pick<Quadro, 'camera'>): { prumo: number; torto: number } {
  camera.three.getWorldDirection(frente);
  direita.setFromMatrixColumn(camera.three.matrixWorld, 0);
  return { prumo: Math.acos(Math.min(1, -frente.y)) * GRAU, torto: Math.acos(Math.min(1, -direita.x)) * GRAU };
}

describe('câmera de quem cai pelo poço', () => {
  it.each([1, 2, 3, 4, 5, 6])(`fica por cima dele, a menos de ${DO_PRUMO}° do prumo, sem corte, e as cenas não tiram nada, na semente %i`, async semente => {
    let [prumo, torto, vira] = [0, 0, 0];
    const antes = new Vector3();
    const partida = await medirCostas('centro', semente, q => {
      const t = tombo(q);
      prumo = Math.max(prumo, t.prumo);
      torto = Math.max(torto, t.torto);
      // Tão perto da vertical a imagem pode girar sem a lente sair do lugar.
      if (!q.cortou) vira = Math.max(vira, direita.angleTo(antes) * GRAU);
      antes.copy(direita);
      return null;
    }, { semComando: DEPOIS_DA_BOCA });
    conferirCenas(partida);
    expect(partida.cenas, 'abertura, garganta de lava e pouso com a roda').toHaveLength(3);
    expect(partida.quadros).toBeGreaterThan(1000);
    expect(prumo).toBeLessThan(DO_PRUMO);
    // O balanço da queda e a inclinação de quem vai para o lado.
    expect(torto).toBeLessThan(11);
    expect(partida.anda).toBeLessThan(0.5);
    expect(partida.vira).toBeLessThan(1);
    expect(vira).toBeLessThan(1);
  }, 30_000);

  it('pular as três cenas leva ao mesmo fim, com os pontos do pouso uma vez só', async () => {
    const bonus = vi.spyOn(PAINEL_NULO, 'bonus');
    const pulada = await assistir('centro', 2, ({ cinema }, fase) => (cinema.ativa ? { acao: cinema.tempo > 0.5 } : fase.piloto()));
    expect(pulada.fim).toBe('concluir');
    expect(pulada.cenas).toHaveLength(3);
    // Quem pula o pouso ainda vê o estouro.
    expect(pulada.cenas.slice(0, 2).map(c => c.dura < 0.7)).toEqual([true, true]);
    expect(bonus.mock.calls.filter(([texto]) => texto === 'LANDING +500')).toHaveLength(1);
  }, 30_000);

  it.each([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1]])('com o olhar no limite (%i, %i), direita e cima do comando seguem os da tela, e a lente não encosta na parede', async (lado, alto) => {
    const [corpo, antes, anda, cima] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    let [medidos, longe, girou, fora] = [0, 0, 0, 0];
    const { quadros } = await medirCostas('centro', 3, q => {
      const { camera: { three }, personagem, olhar, cortou } = q;
      tombo(q);
      girou = Math.max(girou, frente.angleTo(SEM_OLHAR) * GRAU);
      corpo.copy(personagem.raiz.position);
      longe = Math.max(longe, Math.hypot(three.position.x, three.position.z));
      const y = corpo.y;
      cima.setFromMatrixColumn(three.matrixWorld, 1);
      anda.copy(corpo).sub(antes).setY(0);
      antes.copy(corpo);
      if (!cortou && anda.length() > 0.06) {
        medidos++;
        const [paraOLado, paraCima] = [anda.dot(direita), anda.dot(cima)];
        // O comando é -X e +Z: o que ele andou tem de aparecer com o mesmo sinal na tela.
        if (Math.abs(anda.x) > 0.05) expect(Math.sign(paraOLado), `y ${y.toFixed(0)}`).toBe(-Math.sign(anda.x));
        if (Math.abs(anda.z) > 0.05) expect(Math.sign(paraCima), `y ${y.toFixed(0)}`).toBe(Math.sign(anda.z));
      }
      corpo.project(three);
      fora = Math.max(fora, Math.abs(corpo.x), Math.abs(corpo.y));
      expect(Math.abs(olhar.volta) + Math.abs(olhar.altura)).toBeLessThan(OLHAR_NA_QUEDA.lado + OLHAR_NA_QUEDA.cima + 1e-6);
      return null;
    }, { mexer: p => p.olhar.mexer(60 * lado, 60 * alto), semComando: DEPOIS_DA_BOCA });
    expect(quadros).toBeGreaterThan(1000);
    expect(medidos).toBeGreaterThan(100);
    expect(girou, 'o olhar chegou ao limite').toBeGreaterThan((lado ? OLHAR_NA_QUEDA.lado : OLHAR_NA_QUEDA.cima) * GRAU - 2);
    expect(longe).toBeLessThan(8);
    expect(fora).toBeLessThan(0.9);
  }, 30_000);

  it('a cinemática da garganta começa no respiro e devolve o jogo antes do próximo perigo', async () => {
    let [entrou, saiu] = [0, 0];
    await filmar('centro', 5, () => undefined, {
      mexer: ({ cinema, personagem: { raiz: { position: { y } } } }) => {
        if (!cinema.ativa || y > RESPIROS[1].de + 1 || y < BOCA + 20) return;
        entrou ||= y;
        saiu = y;
      },
      comandos: (_, fase) => ({ ...fase.piloto(), especial: true }),
    });
    expect(entrou).toBeGreaterThan(RESPIROS[1].ate + 60);
    // Vindo de cabeça ele chega mais fundo; ainda assim sobra mais de um segundo, na queda normal.
    expect((saiu - RESPIROS[1].ate) / 23).toBeGreaterThan(1.1);
  }, 30_000);
});
