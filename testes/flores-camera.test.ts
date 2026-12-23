import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DIRIGIVEL, sortearCeu } from '../src/fases/flores/ceu';
import { ABERTURA, OLHAR_NA_QUEDA, POUSO } from '../src/fases/flores/filmagem';
import { Floresta, sortearMata } from '../src/fases/flores/mata';
import { giroCurto } from '../src/motor/contas';
import { filmar, paraADireita, rumoDaCamera } from './costas';

const GRAU = Math.PI / 180;

afterEach(() => void vi.restoreAllMocks());

describe('câmera de quem joga nas flores', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('fica atrás e acima na queda e nas costas na mata, sem corte nem tranco (semente %i)', async semente => {
    const antes = new Vector3();
    const p = new Vector3();
    const passos: Vector3[] = [];
    const naMata: number[] = [];
    let [rumo, quadrosNoAr, quadrosNoChao] = [0, 0, 0];
    const pior = { queda: 0, gira: 0, salta: 0, baixo: 99 };
    const { estado } = await filmar('flores', semente, q => {
      const { raiz } = q.personagem;
      // Da câmera até ele: a queda é na vertical, então o passo dele para baixo não conta como tranco.
      p.copy(q.camera.three.position).sub(raiz.position);
      const agora = rumoDaCamera(q);
      const noAr = raiz.position.y > 20;
      if (noAr) {
        quadrosNoAr++;
        pior.queda = Math.max(pior.queda, Math.abs(Math.atan2(-p.x, -p.z)) / GRAU);
        pior.baixo = Math.min(pior.baixo, p.y);
      } else {
        quadrosNoChao++;
        // O rumo dele é o do último segundo e meio: o corpo vira para cada tronco que desvia, a câmera não.
        passos.push(raiz.position.clone());
        const de = passos[passos.length - 91];
        if (de) naMata.push(Math.abs(giroCurto(Math.atan2(raiz.position.x - de.x, raiz.position.z - de.z), agora)) / GRAU);
      }
      if (!q.cortou) {
        pior.gira = Math.max(pior.gira, Math.abs(giroCurto(rumo, agora)) / GRAU);
        pior.salta = Math.max(pior.salta, p.distanceTo(antes));
      }
      antes.copy(p);
      rumo = agora;
    });
    expect(estado.fim).toBe('concluir');
    expect(quadrosNoAr).toBeGreaterThan(60 * 12);
    expect(quadrosNoChao).toBeGreaterThan(60 * 12);
    // O quanto ele escorrega para o lado, visto de quase em cima.
    expect(pior.queda).toBeLessThan(20);
    expect(pior.baixo).toBeGreaterThan(1.5);
    naMata.sort((a, b) => a - b);
    expect(naMata[Math.floor(naMata.length * 0.95)]).toBeLessThan(25);
    expect(naMata.at(-1)).toBeLessThan(65);
    expect(pior.gira).toBeLessThan(3);
    // O mais rápido é encolher quando um broto fura entre ela e ele.
    expect(pior.salta).toBeLessThan(0.45);
  });

  it.each([-1, 0, 1])('com a câmera girada até o fim para um lado (%i), direita é sempre a direita da tela', async lado => {
    const antes = new Vector3();
    const medidos = { queda: 0, mata: 0 };
    const olhou = { queda: 0, mata: 0 };
    let seguidos = 0;
    let x = 1;
    await filmar('flores', 5, q => {
      const p = q.personagem.raiz.position;
      const onde = p.y > 20 ? 'queda' : 'mata';
      olhou[onde] = Math.max(olhou[onde], Math.abs(q.olhar.volta) / GRAU);
      const andou = paraADireita(q, antes);
      // Já embalado para o lado que o comando pede: sem tronco ou tombo que o segure.
      if (!q.cortou && seguidos > 40 && ((p.y > 20 && Math.abs(p.x - antes.x) > 0.02) || (p.y < 20 && Math.hypot(p.x - antes.x, p.z - antes.z) > 0.08))) {
        expect(andou * x, `${onde} em ${p.y.toFixed(0)} ${p.z.toFixed(0)}`).toBeGreaterThan(0);
        medidos[onde]++;
      }
      antes.copy(p);
      if (++seguidos > 90) [seguidos, x] = [0, -x];
      q.placar.vida = 1;
    }, { mexer: olhar => olhar.mexer(60 * lado, 0), comandos: () => ({ x }), segundos: 45, volta: 4 });
    expect(olhou.queda).toBeCloseTo(lado ? OLHAR_NA_QUEDA.lado / GRAU : 0, 0);
    expect(olhou.mata).toBeCloseTo(lado ? 70 : 0, 0);
    expect(medidos.queda).toBeGreaterThan(200);
    expect(medidos.mata).toBeGreaterThan(100);
  });

  it.each([[1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1]])('girada até o fim (%i, %i) não entra em tronco, dirigível nem chão, e ele continua no quadro', async (x, y) => {
    const peito = new Vector3();
    for (const semente of [1, 4, 6]) {
      const { arvores } = sortearMata(semente);
      const troncos = arvores.filter(a => !a.broto);
      const dirigivel = sortearCeu(semente).perigos.find(o => o.tipo === 'dirigivel')!;
      const erros: string[] = [];
      const { estado } = await filmar('flores', semente, ({ camera: { three }, personagem }) => {
        const p = three.position;
        const { raiz } = personagem;
        const noAr = raiz.position.y > 20;
        const onde = noAr ? `altura ${raiz.position.y.toFixed(0)}` : `z ${raiz.position.z.toFixed(0)}`;
        if (noAr) {
          const lado = (p.x - dirigivel.x) * Math.cos(dirigivel.rumo) - (p.z - dirigivel.z) * Math.sin(dirigivel.rumo);
          const longo = (p.x - dirigivel.x) * Math.sin(dirigivel.rumo) + (p.z - dirigivel.z) * Math.cos(dirigivel.rumo);
          if (Math.hypot(lado, p.y - dirigivel.y) < DIRIGIVEL.raio && Math.abs(longo) < 20) erros.push(`dentro do dirigível na ${onde}`);
        } else {
          if (troncos.some(a => Math.hypot(a.x - p.x, a.z - p.z) < a.raio)) erros.push(`dentro de um tronco em ${onde}`);
          if (p.y < 0.15) erros.push(`no chão em ${onde}`);
        }
        personagem.posicaoDoOsso('peito', peito);
        three.updateMatrixWorld();
        peito.project(three);
        // Também em 4:3.
        if (Math.abs(peito.x) * three.aspect > 4 / 3 || Math.abs(peito.y) > 1 || peito.z > 1) erros.push(`fora do quadro em ${onde}`);
      }, { mexer: olhar => olhar.mexer(60 * x, 60 * y) });
      expect(estado.fim).toBe('concluir');
      expect([...new Set(erros)], `semente ${semente}`).toEqual([]);
    }
  });
});

describe('câmera das flores com ele encostado num tronco', () => {
  it.each([[5, 1], [6, -1]])('correndo só de lado, rente às árvores, ela não entra nelas nem perde ele do quadro (semente %i, lado %i)', async (semente, x) => {
    let mata!: Floresta;
    const { andar } = Floresta.prototype;
    vi.spyOn(Floresta.prototype, 'andar').mockImplementation(function (this: Floresta, dt) {
      mata = this;
      andar.call(this, dt);
    });
    const { arvores } = sortearMata(semente);
    const peito = new Vector3();
    let [dentro, fora, medidos] = [0, 0, 0];
    await filmar('flores', semente, q => {
      q.placar.vida = 1;
      if (q.personagem.raiz.position.y > 20) return;
      const p = q.camera.three.position;
      medidos++;
      if (arvores.some((a, i) => !a.broto && mata.idade(i) > 1 && Math.hypot(a.x - p.x, a.z - p.z) < a.raio)) dentro++;
      const { three } = q.camera;
      peito.copy(q.personagem.raiz.position).y += 1.2;
      three.updateMatrixWorld();
      peito.project(three);
      if (Math.abs(peito.x) * three.aspect > 4 / 3 || Math.abs(peito.y) > 1 || peito.z > 1) fora++;
    }, { segundos: 42, volta: 4, comandos: ({ cinema, personagem }) => (cinema.ativa ? {} : personagem.raiz.position.y > 20 ? undefined : { x, y: 0 }) });
    expect(medidos).toBeGreaterThan(600);
    expect(dentro).toBe(0);
    expect(fora).toBe(0);
  });
});

describe('cinemáticas das flores', () => {
  /** Joga e conta quanto dura cada cinemática e o que ela custou. */
  const assistir = async (semente: number, pularEm = Infinity) => {
    const cenas: { dura: number; altura: number; depois: Vector3 }[] = [];
    let [desde, gasto, ferido, tempo, vida] = [-1, 0, 0, 300, 1];
    const { estado, placar } = await filmar('flores', semente, ({ cinema, placar, quadro, personagem }) => {
      if (cinema.ativa && desde < 0) [desde, tempo, vida] = [quadro, placar.tempo, placar.vida], cenas.push({ dura: 0, altura: personagem.raiz.position.y, depois: new Vector3() });
      if (cinema.ativa) {
        gasto = Math.max(gasto, tempo - placar.tempo);
        ferido = Math.max(ferido, vida - placar.vida);
      } else if (desde >= 0) {
        cenas.at(-1)!.dura = (quadro - desde) / 60;
        cenas.at(-1)!.depois.copy(personagem.raiz.position);
        desde = -1;
      }
    }, { tudo: true, volta: 4, comandos: ({ cinema }) => (cinema.ativa ? { pular: cinema.tempo > pularEm } : undefined) });
    return { cenas, gasto, ferido, estado, placar };
  };

  it.each([1, 2, 3, 4, 5, 6])('são três, a do pouso dura de 2 a 3 s, e nenhuma custa vida nem relógio (semente %i)', async semente => {
    const { cenas, gasto, ferido, estado } = await assistir(semente);
    expect(estado.fim).toBe('concluir');
    expect(cenas).toHaveLength(3);
    expect(cenas[0]!.dura).toBeCloseTo(ABERTURA, 1);
    expect(cenas[1]!.dura).toBeGreaterThanOrEqual(2);
    expect(cenas[1]!.dura).toBeLessThanOrEqual(3);
    expect(cenas[1]!.dura).toBeCloseTo(POUSO, 1);
    expect(cenas[1]!.altura).toBeGreaterThan(30);
    expect(cenas[2]!.altura).toBeLessThan(2);
    expect(gasto).toBe(0);
    expect(ferido).toBe(0);
  });

  it('dá para pular as três sem perder o bônus do pouso, e a corrida começa de pé no meio da clareira', async () => {
    const inteira = await assistir(2);
    const pulada = await assistir(2, 0.5);
    expect(pulada.cenas).toHaveLength(3);
    for (const { dura } of pulada.cenas.slice(0, 2)) expect(dura).toBeLessThan(0.7);
    expect(pulada.estado.fim).toBe('concluir');
    expect(Math.abs(pulada.placar.pontos - inteira.placar.pontos)).toBeLessThan(900);
    const { x, y, z } = pulada.cenas[1]!.depois;
    expect(y).toBeLessThan(0.3);
    expect(Math.hypot(x, z)).toBeLessThan(1);
  });
});
