import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Perseguidora } from '../src/fases/floresta/camera';
import { Cenario } from '../src/fases/floresta/cenario';
import { COMECO, TOPO, raioDaGigante } from '../src/fases/floresta/escalada';
import { BOCA, Mapa, ehMuro, ehTora } from '../src/fases/floresta/mapa';
import { foraDoTunel } from '../src/fases/floresta/mina';
import { OLHAR_NA_ARVORE, OLHAR_NA_MINA, VISTA } from '../src/fases/floresta/planos';
import { CameraJogo } from '../src/motor/camera';
import { giroCurto } from '../src/motor/contas';
import { filmar, paraADireita, rumoDaCamera } from './costas';

const GRAU = Math.PI / 180;

afterEach(() => void vi.restoreAllMocks());

/** O que a fase acabou de desenhar. */
function espiar() {
  const visto = { momento: '', s: 0, ramo: 1 as 1 | -1, subindo: 0 };
  const { desenhar } = Cenario.prototype;
  vi.spyOn(Cenario.prototype, 'desenhar').mockImplementation(function (this: Cenario, ...a) {
    desenhar.apply(this, a);
    const { carrinho, escalada } = a[5];
    Object.assign(visto, { momento: a[4], s: carrinho.s, ramo: carrinho.ramo, subindo: escalada.a });
  });
  return visto;
}

describe('câmera de quem joga na floresta', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('fica nas costas a pé, no carrinho, no cerco e na árvore, sem corte nem tranco (semente %i)', async semente => {
    const visto = espiar();
    const mapa = new Mapa(semente);
    const { trilho, gigante } = mapa;
    const [antes, agora] = [new Vector3(), new Vector3()];
    const torta = new Map<string, number>();
    let [rumo, gira, salta, onde] = [0, 0, 0, ''];
    const { estado, placar } = await filmar('floresta', semente, q => {
      const { x, z } = q.personagem.raiz.position;
      const { momento, s, ramo, subindo } = visto;
      const olha = rumoDaCamera(q);
      const frente = momento === 'mina' ? trilho.em(s, ramo).rumo
        : momento === 'escalada' ? subindo
          : momento === 'cerco' ? Math.atan2(gigante.x - x, gigante.z - z) : mapa.rumo(z + 3);
      // Na chegada à clareira o caminho é a árvore, não a trilha: ver `cerco`.
      if (momento !== 'mata' || z < mapa.saida.z || z < gigante.z - 24) torta.set(momento, Math.max(torta.get(momento) ?? 0, Math.abs(giroCurto(frente, olha)) / GRAU));
      agora.copy(q.camera.three.position).sub(q.personagem.raiz.position);
      if (!q.cortou) {
        if (Math.abs(giroCurto(rumo, olha)) / GRAU > gira) [gira, onde] = [Math.abs(giroCurto(rumo, olha)) / GRAU, momento];
        salta = Math.max(salta, agora.distanceTo(antes));
      }
      antes.copy(agora);
      rumo = olha;
    }, { volta: 3 });
    expect(estado.fim).toBe('concluir');
    expect(placar.vida).toBeGreaterThan(0.4);
    // Mirar ao lado dele, para ele não tapar o caminho, já vira a câmera uns 14°; o resto é a curva.
    expect(torta.get('mata')).toBeLessThan(30);
    expect(torta.get('mina')).toBeLessThan(30);
    expect(torta.get('cerco')).toBeLessThan(30);
    expect(torta.get('escalada')).toBeLessThan(30);
    expect(gira, onde).toBeLessThan(3);
    expect(salta).toBeLessThan(0.45);
  });

  it.each([1, 2, 3])('no salto da mina ela sobe com o carrinho, para a traseira não tapar ele (semente %i)', async semente => {
    const visto = espiar();
    const { vao } = new Mapa(semente).trilho;
    const altura: number[] = [];
    await filmar('floresta', semente, ({ camera, personagem }) => {
      // Embicado, o carrinho esconde quem está menos de dois metros abaixo dela.
      if (visto.momento === 'mina' && visto.s > vao + 7 && visto.s < vao + 22) altura.push(camera.three.position.y - personagem.raiz.position.y);
    });
    expect(altura.length).toBeGreaterThan(20);
    expect(Math.min(...altura)).toBeGreaterThan(2.2);
  });

  it('num quadro sem tempo, como na pausa, a câmera encolhida não volta para dentro do tronco', () => {
    const [tela, camera, alvo] = [new Perseguidora(), new CameraJogo(), new Vector3()];
    const livre = () => 0.5;
    for (let i = 0; i < 60; i++) tela.mirar(camera, alvo, 0, VISTA.trilha, { livre }, 1 / 60);
    const antes = camera.posicao.clone();
    tela.mirar(camera, alvo, 0, VISTA.trilha, { livre }, 0);
    expect(camera.posicao.distanceTo(antes)).toBeLessThan(1e-6);
    tela.mirar(camera, alvo, 0, VISTA.trilha, { livre }, 1 / 60);
    expect(camera.posicao.distanceTo(antes)).toBeLessThan(0.01);
  });

  it.each([-1, 0, 1])('com a câmera girada até o fim para um lado (%i), direita é sempre a direita da tela', async lado => {
    const visto = espiar();
    const antes = new Vector3();
    const [medidos, olhou] = [new Map<string, number>(), new Map<string, number>()];
    let [seguidos, x, naMina] = [0, 1, 0];
    const mapa = new Mapa(5);
    await filmar('floresta', 5, q => {
      const p = q.personagem.raiz.position;
      const { momento } = visto;
      // Ele chega ao carrinho com o giro de quem está a pé: vale depois do primeiro segundo.
      if (momento === 'mina') naMina++;
      if (momento !== 'mina' || naMina > 60) olhou.set(momento, Math.max(olhou.get(momento) ?? 0, Math.abs(q.olhar.volta) / GRAU));
      // Só o quanto ele andou para o lado do caminho, já embalado e longe da beirada.
      const frente = momento === 'escalada' ? visto.subindo : mapa.rumo(p.z + 3);
      const deLado = -(p.x - antes.x) * Math.cos(frente) + (p.z - antes.z) * Math.sin(frente);
      if (!q.cortou && seguidos > 12 && deLado * x > 0.015) {
        antes.set(p.x + Math.cos(frente) * deLado, p.y, p.z - Math.sin(frente) * deLado);
        expect(paraADireita(q, antes) * x, `${momento} em ${p.z.toFixed(0)}`).toBeGreaterThan(0);
        medidos.set(momento, (medidos.get(momento) ?? 0) + 1);
      }
      antes.copy(p);
      if (++seguidos > 24) [seguidos, x] = [0, -x];
      q.placar.vida = 1;
      q.placar.tempo = 200;
    }, {
      mexer: olhar => olhar.mexer(60 * lado, 0),
      // A pé e na árvore, de um lado para o outro; o resto é do piloto.
      comandos: ({ personagem }) => {
        const { z } = personagem.raiz.position;
        if (visto.momento === 'mata' && (z < 45 || z > mapa.saida.z)) return { x, y: 0.7, pular: seguidos % 12 === 0 };
        return visto.momento === 'escalada' ? { x, y: 0.4 } : undefined;
      },
      segundos: 120, volta: 3,
    });
    expect(olhou.get('mata')).toBeCloseTo(lado ? 70 : 0, 0);
    expect(olhou.get('mina')).toBeCloseTo(lado ? OLHAR_NA_MINA.lado / GRAU : 0, 0);
    expect(olhou.get('escalada')).toBeCloseTo(lado ? OLHAR_NA_ARVORE.lado / GRAU : 0, 0);
    expect(medidos.get('mata')).toBeGreaterThan(150);
    expect(medidos.get('escalada')).toBeGreaterThan(60);
  });

  it.each([60, -60])('na mina e na saída dela, com a câmera girada (%i), ela chega e se abre aos poucos', async mexe => {
    const visto = espiar();
    const { saida } = new Mapa(1);
    const [antes, agora] = [new Vector3(), new Vector3()];
    let [salta, medidos] = [0, 0];
    await filmar('floresta', 1, q => {
      const p = q.personagem.raiz.position;
      agora.copy(q.camera.three.position).sub(p);
      if (!q.cortou && (visto.momento === 'mina' || (p.z > saida.z - 20 && p.z < saida.z + 15))) {
        salta = Math.max(salta, agora.distanceTo(antes));
        medidos++;
      }
      antes.copy(agora);
    }, { volta: 3, segundos: 54, mexer: olhar => olhar.mexer(mexe, 0) });
    expect(medidos).toBeGreaterThan(1200);
    expect(salta).toBeLessThan(0.45);
  });

  it.each([[1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1]])('girada até o fim (%i, %i) não entra em tronco, pedra da mina nem chão, e ele continua no quadro', async (x, y) => {
    const visto = espiar();
    const peito = new Vector3();
    for (const semente of [1, 4, 6]) {
      const mapa = new Mapa(semente);
      const { trilho, gigante, saida } = mapa;
      const erros: string[] = [];
      const { estado } = await filmar('floresta', semente, ({ camera: { three }, personagem }) => {
        const p = three.position;
        const { raiz } = personagem;
        const { momento, s } = visto;
        const onde = `${momento} em ${momento === 'mina' ? s.toFixed(0) : raiz.position.z.toFixed(0)}`;
        if (momento === 'mina') {
          if (p.z > BOCA - 4 && p.z < saida.z - 2 && Math.min(foraDoTunel(trilho, 1, p, s), foraDoTunel(trilho, -1, p, s)) > -0.1) erros.push(`na pedra, ${onde}`);
        } else if (momento === 'escalada') {
          const h = p.y - mapa.altura(gigante.x, gigante.z);
          if (Math.hypot(p.x - gigante.x, p.z - gigante.z) < raioDaGigante(h) + 0.3) erros.push(`na árvore, ${onde}`);
        } else if (momento === 'mata' || momento === 'cerco') {
          for (const c of mapa.perto(p.x, p.z)) if (!ehTora(c) && !ehMuro(c) && c.topo > 1.5 && Math.hypot(p.x - c.x, p.z - c.z) < c.raio) erros.push(`num tronco, ${onde}`);
          if (p.y < mapa.altura(p.x, p.z) + 0.3) erros.push(`no chão, ${onde}`);
        }
        personagem.posicaoDoOsso('peito', peito);
        three.updateMatrixWorld();
        peito.project(three);
        // Também em 4:3.
        if (Math.abs(peito.x) * three.aspect > 4 / 3 || Math.abs(peito.y) > 1 || peito.z > 1) erros.push(`fora do quadro, ${onde}`);
      }, { mexer: olhar => olhar.mexer(60 * x, 60 * y), volta: 3 });
      expect(estado.fim).toBe('concluir');
      expect([...new Set(erros)], `semente ${semente}`).toEqual([]);
    }
  });
});

describe('cinemáticas da floresta', () => {
  /** Joga e conta quanto dura cada cinemática e o que ela custou. */
  const assistir = async (semente: number, pularEm = Infinity) => {
    const mapa = new Mapa(semente);
    const base = mapa.altura(mapa.gigante.x, mapa.gigante.z);
    const cenas: { dura: number; subiu: number }[] = [];
    let [desde, gasto, ferido, tempo, vida] = [-1, 0, 0, 300, 1];
    const { estado, placar } = await filmar('floresta', semente, ({ cinema, placar, quadro, personagem }) => {
      if (cinema.ativa && desde < 0) [desde, tempo, vida] = [quadro, placar.tempo, placar.vida], cenas.push({ dura: 0, subiu: 0 });
      if (cinema.ativa) {
        gasto = Math.max(gasto, tempo - placar.tempo);
        ferido = Math.max(ferido, vida - placar.vida);
      } else if (desde >= 0) {
        Object.assign(cenas.at(-1)!, { dura: (quadro - desde) / 60, subiu: personagem.raiz.position.y - base });
        desde = -1;
      }
    }, { tudo: true, volta: 3, comandos: ({ cinema }) => (cinema.ativa ? { pular: cinema.tempo > pularEm } : undefined) });
    return { cenas, gasto, ferido, estado, placar };
  };

  it.each([1, 2, 3, 4, 5, 6])('são três, a do salto para a árvore dura de 2 a 3 s, e nenhuma custa vida nem relógio (semente %i)', async semente => {
    const { cenas, gasto, ferido, estado } = await assistir(semente);
    expect(estado.fim).toBe('concluir');
    expect(cenas).toHaveLength(3);
    expect(cenas[1]!.dura).toBeGreaterThanOrEqual(2);
    expect(cenas[1]!.dura).toBeLessThanOrEqual(3);
    expect(cenas[1]!.subiu).toBeGreaterThan(COMECO - 0.1);
    expect(cenas[1]!.subiu).toBeLessThan(TOPO / 2);
    expect(gasto).toBe(0);
    expect(ferido).toBe(0);
  });

  it('dá para pular as três: ele aparece no mesmo lugar da árvore, com os mesmos prêmios', async () => {
    const inteira = await assistir(2);
    const pulada = await assistir(2, 0.5);
    expect(pulada.cenas).toHaveLength(3);
    for (const { dura } of pulada.cenas.slice(0, 2)) expect(dura).toBeLessThan(0.7);
    expect(pulada.cenas[1]!.subiu).toBeCloseTo(COMECO, 0);
    expect(pulada.estado.fim).toBe('concluir');
    expect(Math.abs(pulada.placar.pontos - inteira.placar.pontos)).toBeLessThan(700);
    expect(pulada.placar.tempo).toBeGreaterThan(inteira.placar.tempo - 8);
  });
});
