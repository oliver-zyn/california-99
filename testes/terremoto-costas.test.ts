import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Abalos } from '../src/fases/terremoto/abalos';
import { DO_ONIBUS } from '../src/fases/terremoto/camera';
import { Corredor } from '../src/fases/terremoto/corredor';
import { type Caixa, ONIBUS, sortearPercurso } from '../src/fases/terremoto/roteiro';
import { FENDA, MARGEM, naEsquina, noMundo, PAREDE, ruaEm, TRECHOS } from '../src/fases/terremoto/trajeto';
import { giroCurto } from '../src/motor/contas';
import { filmar, paraADireita, rumoDaCamera } from './costas';

/** Deixa à vista, em `quem.agora`, o corredor da partida que `filmar` monta. */
function vigiar() {
  const quem = { agora: new Corredor() };
  const passo = Corredor.prototype.passo;
  vi.spyOn(Corredor.prototype, 'passo').mockImplementation(function (this: Corredor, ...a) {
    quem.agora = this;
    passo.apply(this, a);
  });
  return quem;
}
const GRAU = Math.PI / 180;

afterEach(() => void vi.restoreAllMocks());

describe('câmera de quem joga no terremoto', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('fica nas costas a fase inteira, sem corte nem tranco (semente %i)', async semente => {
    const quem = vigiar();
    const [antes, ruas] = [new Vector3(), new Set<number>()];
    let [rumo, reta, curva, gira, salta] = [0, 0, 0, 0, 0];
    const { estado, placar } = await filmar('terremoto', semente, q => {
      const { s, u } = quem.agora;
      const p = q.camera.three.position;
      const agora = rumoDaCamera(q);
      const torta = Math.abs(giroCurto(noMundo(s, u).rumo, agora)) / GRAU;
      if (naEsquina(s, 12)) curva = Math.max(curva, torta);
      else reta = Math.max(reta, torta);
      if (!q.cortou) {
        gira = Math.max(gira, Math.abs(giroCurto(rumo, agora)) / GRAU);
        salta = Math.max(salta, p.distanceTo(antes));
      }
      ruas.add(ruaEm(s));
      antes.copy(p);
      rumo = agora;
    });
    expect(estado.fim).toBe('concluir');
    expect(placar.vida).toBeGreaterThan(0.5);
    expect(ruas.size).toBe(4);
    // Mirar um pouco ao lado dele já vira a câmera 8° na reta; na esquina ela atravessa a curva atrás dele.
    expect(reta).toBeLessThan(12);
    expect(curva).toBeLessThan(45);
    expect(gira).toBeLessThan(3);
    expect(salta).toBeLessThan(0.45);
  });

  it.each([-1, 0, 1])('com a câmera girada até o fim para um lado (%i), direita é sempre a direita da tela', async lado => {
    const quem = vigiar();
    const antes = new Vector3();
    let [medidos, olhou] = [0, 0];
    const vai = (s: number) => Math.floor(s / 7) % 2 === 0;
    await filmar('terremoto', 5, q => {
      const { u, solto, tropeco, vu } = quem.agora;
      const p = q.personagem.raiz.position;
      olhou = Math.max(olhou, Math.abs(q.olhar.volta) / GRAU);
      // Já andando para o lado que ele aperta, longe de parede e de trombada.
      if (!q.cortou && solto && tropeco > 1 && Math.abs(vu) > 2 && Math.abs(u) < MARGEM - 1.5) {
        // Só o quanto ele andou para o lado: na velocidade da corrida, a câmera girada também vê o caminho passar.
        const { rumo } = noMundo(quem.agora.s, u);
        antes.set(-Math.cos(rumo), 0, Math.sin(rumo)).multiplyScalar(-vu / 60).add(p);
        expect(paraADireita(q, antes) * Math.sign(vu)).toBeGreaterThan(0);
        medidos++;
      }
      q.placar.vida = 1;
    }, { mexer: olhar => olhar.mexer(60 * lado, 0), comandos: () => ({ x: vai(quem.agora.s) ? 1 : -1 }), segundos: 60 });
    expect(olhou).toBeCloseTo(lado ? 70 : 0, 0);
    expect(medidos).toBeGreaterThan(200);
  });

  it.each([[1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1]])('girada até o fim (%i, %i) não entra em carro, bloco, prédio nem chão, e ele continua no quadro', async (x, y) => {
    const quem = vigiar();
    const abalos = Abalos.prototype.passo;
    let caixas: readonly Caixa[] = [];
    vi.spyOn(Abalos.prototype, 'passo').mockImplementation(function (this: Abalos, ...a) {
      abalos.apply(this, a);
      caixas = this.caixas;
    });
    const peito = new Vector3();
    for (const semente of [1, 4, 6]) {
      const erros: string[] = [];
      const { estado } = await filmar('terremoto', semente, ({ camera: { three }, personagem }) => {
        const { s } = quem.agora;
        const p = three.position;
        const onde = TRECHOS.map(t => {
          const [dx, dz, sen, cos] = [p.x - t.x, p.z - t.z, Math.sin(t.rumo), Math.cos(t.rumo)];
          return { s: t.de + dx * sen + dz * cos, u: dz * sen - dx * cos };
        });
        const i = ruaEm(s);
        const ruas = naEsquina(s, 12) ? [onde[i], onde[i + 1], onde[i - 1]] : [onde[i]];
        if (!ruas.some(o => o && Math.abs(o.u) < PAREDE)) erros.push(`dentro do prédio em ${s.toFixed(0)}`);
        const aqui = onde[i]!;
        const dentro = !naEsquina(s, 4) && caixas.some(c => {
          const [ds, du, sen, cos] = [aqui.s - c.s, aqui.u - c.u, Math.sin(c.giro), Math.cos(c.giro)];
          return !c.suave && p.y > c.y0 && p.y < c.y1 && Math.abs(ds * cos + du * sen) < c.hs && Math.abs(du * cos - ds * sen) < c.hu;
        });
        if (dentro) erros.push(`dentro de uma peça em ${s.toFixed(0)}`);
        if (p.y < 0.1) erros.push(`a ${p.y.toFixed(2)} m do chão em ${s.toFixed(0)}`);
        peito.copy(personagem.raiz.position).y += 1.2;
        three.updateMatrixWorld();
        peito.project(three);
        // Também em 4:3.
        if (Math.abs(peito.x) * three.aspect > 4 / 3 || Math.abs(peito.y) > 1.02 || peito.z > 1) erros.push(`fora do quadro em ${s.toFixed(0)}`);
      }, { mexer: olhar => olhar.mexer(60 * x, 60 * y) });
      expect(estado.fim).toBe('concluir');
      expect([...new Set(erros)], `semente ${semente}`).toEqual([]);
    }
  });
});

describe('cinemáticas do terremoto', () => {
  /** Joga e conta quanto dura cada cinemática, onde começa, e o que ela custou. */
  const assistir = async (semente: number, pularEm = Infinity) => {
    const quem = vigiar();
    const cenas: { dura: number; de: number; ate: number }[] = [];
    let [desde, gasto, ferido] = [-1, 0, 0];
    let [tempo, vida] = [300, 1];
    const { estado, placar } = await filmar('terremoto', semente, ({ cinema, placar, quadro }) => {
      if (cinema.ativa && desde < 0) [desde, tempo, vida] = [quadro, placar.tempo, placar.vida], cenas.push({ dura: 0, de: quem.agora.s, ate: 0 });
      if (cinema.ativa) {
        gasto = Math.max(gasto, tempo - placar.tempo);
        ferido = Math.max(ferido, vida - placar.vida);
      } else if (desde >= 0) {
        Object.assign(cenas.at(-1)!, { dura: (quadro - desde) / 60, ate: quem.agora.s });
        desde = -1;
      }
    }, { tudo: true, comandos: ({ cinema }) => (cinema.ativa ? { pular: cinema.tempo > pularEm } : undefined) });
    vi.restoreAllMocks();
    return { cenas, gasto, ferido, estado, placar };
  };

  it.each([1, 2, 3, 4, 5, 6])('são três, a do ônibus dura de 2 a 3 s, e nenhuma custa vida nem relógio (semente %i)', async semente => {
    const { cenas, gasto, ferido, estado } = await assistir(semente);
    expect(estado.fim).toBe('concluir');
    expect(cenas).toHaveLength(3);
    expect(cenas[1]!.dura).toBeGreaterThanOrEqual(2);
    expect(cenas[1]!.dura).toBeLessThanOrEqual(3);
    expect(cenas[1]!.dura).toBeCloseTo(DO_ONIBUS, 1);
    expect(ruaEm(cenas[1]!.ate)).toBe(1);
    expect(FENDA - cenas[2]!.de).toBeLessThan(28);
    expect(gasto).toBe(0);
    expect(ferido).toBe(0);
  });

  it('dá para pular as três, e depois do ônibus sobra tempo de ver a traseira parar na frente', async () => {
    const inteira = await assistir(2);
    const { cenas, estado, placar } = await assistir(2, 0.5);
    expect(cenas).toHaveLength(3);
    for (const { dura } of cenas.slice(0, 2)) expect(dura).toBeLessThan(0.7);
    expect(estado.fim).toBe('concluir');
    // Quem pula o fim leva os mesmos bônus.
    expect(placar.tempo).toBeGreaterThan(inteira.placar.tempo - 8);
    const onibus = sortearPercurso(2).perigos.find(p => p.tipo === 'onibus')!;
    expect(onibus.s - ONIBUS.hs / 2 - inteira.cenas[1]!.ate).toBeGreaterThan(30);
  });
});
