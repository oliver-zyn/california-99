import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cabeNoTransito, OLHAR_AO_VOLANTE } from '../src/fases/carro/camera';
import { Carro } from '../src/fases/carro/carro';
import { type Lugar, naAgua, NIVEL_DO_RIO, Percurso, PILARES, RIO, SAIDA } from '../src/fases/carro/percurso';
import { TIPOS, Transito } from '../src/fases/carro/transito';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { assistir, conferirCenas, filmar, GRAU, medirCostas } from './apoio-camera';

afterEach(() => vi.restoreAllMocks());

/** Na esquina de 90 graus o carro vira antes, e a lente o alcança logo depois. */
const DAS_COSTAS = 30;
const pista = new Percurso();

/** Se a lente está dentro da lataria de alguém ou fora da mureta. */
function dentroDeAlgo({ s, u }: { s: number; u: number }, y: number, transito: Transito): boolean {
  if (Math.abs(u) > pista.meia(s)) return true;
  return transito.perto.some(o => {
    const { comprimento, largura, altura } = TIPOS[o.tipo];
    const [seno, cosseno] = [Math.sin(o.rumo), Math.cos(o.rumo)];
    const [ds, du] = [s - o.s, u - o.u];
    return y < o.y + altura && Math.abs(ds * cosseno + du * seno) < comprimento / 2 && Math.abs(du * cosseno - ds * seno) < largura / 2;
  });
}

/** Guarda o carro e o trânsito da partida que está correndo. */
function espiar(): { carro: Carro; transito: Transito } {
  const visto = {} as { carro: Carro; transito: Transito };
  const [andar, circular] = [Carro.prototype.passo, Transito.prototype.passo];
  vi.spyOn(Carro.prototype, 'passo').mockImplementation(function (this: Carro, ...a) {
    visto.carro = this;
    return andar.apply(this, a);
  });
  vi.spyOn(Transito.prototype, 'passo').mockImplementation(function (this: Transito, ...a) {
    visto.transito = this;
    return circular.apply(this, a);
  });
  return visto;
}

describe('câmera de quem dirige', () => {
  it.each([1, 2, 3, 4, 5, 6])(`fica a menos de ${DAS_COSTAS}° da traseira, sem corte, e as cenas não tiram nada, na semente %i`, async semente => {
    const visto = espiar();
    const partida = await medirCostas('carro', semente, () => visto.carro.rumo, {
      corpo: () => visto.carro.posicao,
    });
    conferirCenas(partida);
    expect(partida.cenas, 'abertura, mergulho no rio e voo do fim').toHaveLength(3);
    expect(partida.angulo).toBeLessThan(DAS_COSTAS);
    // Uma batida empurra o carro até um metro num quadro só.
    expect(partida.anda).toBeLessThan(1.2);
    expect(partida.vira).toBeLessThan(4);
  });

  it('a água só engole a lente no corte da cena, e depois dela nem encosta na superfície até a rampa', async () => {
    const visto = espiar();
    let [naCena, noFundo] = [Infinity, -Infinity];
    const olhar = ({ camera, cinema }: { camera: { three: { position: Vector3 } }; cinema: { ativa: boolean } }) => {
      const s = visto.carro?.lugar.s ?? 0;
      const acima = camera.three.position.y - NIVEL_DO_RIO;
      if (cinema.ativa && s > RIO && s < SAIDA) naCena = Math.min(naCena, acima);
      else if (naAgua(s) && s < SAIDA - 45) noFundo = Math.max(noFundo, acima);
    };
    await filmar('carro', 7, () => undefined, { mexer: olhar });
    expect(naCena).toBeGreaterThan(0.2);
    expect(noFundo).toBeLessThan(-0.4);
  });

  it('pular as três cenas leva ao mesmo fim', async () => {
    const pulada = await assistir('carro', 2, ({ cinema }, fase) => (cinema.ativa ? { acao: cinema.tempo > 0.5 } : fase.piloto()));
    expect(pulada.fim).toBe('concluir');
    expect(pulada.cenas.map(c => c.dura < 0.7)).toEqual([true, true, true]);
  });

  it.each([1, -1])('com o olhar no limite, do lado %i, direita leva para a direita da tela, e a lente não fica dentro de carro nem de parede', async lado => {
    const visto = espiar();
    const [direita, frente] = [new Vector3(), new Vector3()];
    let [quadro, antes, virou, trechos, olhou, dentro, quadros] = [0, 0, 0, 0, 0, 0, 0];
    const vai = () => (Math.floor(quadro / 40) % 2 ? 1 : -1);
    const noTeste = () => visto.carro && visto.carro.lugar.s > 226 && visto.carro.lugar.s < 480;
    await filmar('carro', 3, ({ camera, olhar, cortou }) => {
      quadro++;
      const { carro } = visto;
      direita.setFromMatrixColumn(camera.three.matrixWorld, 0);
      frente.set(Math.sin(carro.rumo) - Math.sin(antes), 0, Math.cos(carro.rumo) - Math.cos(antes));
      antes = carro.rumo;
      olhou = Math.max(olhou, Math.abs(olhar.volta) * GRAU);
      if (cortou) return;
      // No fim de cada volante, já virando: a soma do trecho, porque uma batida empurra o carro num quadro só.
      if (noTeste() && quadro % 40 > 20) virou += frente.dot(direita);
      if (quadro % 40 === 39) {
        if (virou) trechos++;
        if (virou) expect(Math.sign(virou), `s ${carro.lugar.s.toFixed(0)}`).toBe(vai());
        virou = 0;
      }
      const { x, y, z } = camera.three.position;
      quadros++;
      dentro += +dentroDeAlgo(pista.achar(x, z, carro.lugar.s), y, visto.transito);
    }, {
      mexer: p => p.olhar.mexer(60 * lado, 0),
      comandos: (_, fase) => (noTeste() ? { ...fase.piloto(), x: 0.5 * vai(), y: 0 } : fase.piloto()),
    });
    expect(trechos).toBeGreaterThan(5);
    expect(olhou).toBeCloseTo(OLHAR_AO_VOLANTE.lado * GRAU, 0);
    expect(quadros).toBeGreaterThan(3000);
    expect(dentro).toBe(0);
  });
});

describe('regras em volta da câmera do carro', () => {
  it('voltar para a pista devolve o olhar às costas, e o relógio da volta para na cena do rio', async () => {
    const linhas = vi.spyOn(PAINEL_NULO, 'linhas');
    const visto = espiar();
    const relogioDaVolta = () => linhas.mock.lastCall?.[0].find(([, nome]) => nome === 'LAP TIME')?.[0];
    let [apertou, naCena] = [-1, 0];
    let parado: string | undefined;
    await filmar('carro', 3, ({ olhar }) => {
      if (apertou === 0) expect(olhar.volta).toBe(0);
      if (apertou >= 0) apertou++;
    }, {
      mexer: ({ olhar, cinema }) => {
        if (apertou < 0) olhar.mexer(60, 0);
        const s = visto.carro?.lugar.s ?? 0;
        if (!cinema.ativa || s < 1000 || s > SAIDA) return;
        if (++naCena === 3) parado = relogioDaVolta();
        else if (naCena > 3) expect(relogioDaVolta()).toBe(parado);
      },
      comandos: ({ olhar }, fase) => {
        if (apertou >= 0 || !visto.carro || visto.carro.lugar.s < 400 || !olhar.volta) return fase.piloto();
        apertou = 0;
        return { acao: true };
      },
    });
    expect(apertou).toBeGreaterThan(100);
    expect(naCena).toBeGreaterThan(120);
    expect(parado).toBeDefined();
  });

  it('a lente girada não cabe dentro de um pilar do pedágio', () => {
    const cabe = cabeNoTransito(pista, { perto: [] });
    const { s, u } = PILARES.find(p => p.u > 0)!;
    const carro = { rapidez: 20 } as Carro;
    expect(cabe({ s, u } as Lugar, 2, carro)).toBe(false);
    expect(cabe({ s, u: u - 2.8 } as Lugar, 2, carro)).toBe(true);
  });
});
