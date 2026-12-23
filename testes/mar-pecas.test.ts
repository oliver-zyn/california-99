import { describe, expect, it, vi } from 'vitest';
import { MeshPhongMaterial, Vector3 } from 'three';
import { molhar, molharVivo } from '../src/fases/mar/agua';
import { ANUNCIO, Cacador } from '../src/fases/mar/cacador';
import { Mergulhadora, OLHAR_NO_NADO } from '../src/fases/mar/camera';
import { BAIA, COMECO, FIM, Fundo } from '../src/fases/mar/fundo';
import { type ComandosDoNado, Nadador } from '../src/fases/mar/nado';
import { linhaDaEspuma } from '../src/fases/mar/onda';
import { COMODO, Surfista } from '../src/fases/mar/surfe';
import { CameraJogo } from '../src/motor/camera';
import { giroCurto, limitar } from '../src/motor/contas';
import { Olhar } from '../src/motor/olhar';
import type { Oxigenio } from '../src/motor/painel/instrumentos';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { Sorteio } from '../src/motor/sorteio';
import { correr } from './robo';

/** 1 na casca da pedra mais próxima, menos que isso dentro dela. */
function noFundoDaPedra(fundo: Fundo, p: Vector3): number {
  return Math.min(...fundo.pedras.map(r => Math.hypot((p.x - r.x) / r.rx, (p.y - r.y) / r.ry, (p.z - r.z) / r.rz)));
}

describe('fundo do mar', () => {
  it('o caminho do fundo é livre em todas as sementes', () => {
    for (let semente = 1; semente <= 30; semente++) {
      const fundo = new Fundo(semente);
      for (let z = -8; z < FIM - 10; z += 1) {
        const x = fundo.caminho(z);
        const livre = [2.5, 3.5, 4.5, 6].some(alto => fundo.livre(x, fundo.piso(x, z) + alto, z, 0.9));
        expect(livre, `semente ${semente}, z ${z}`).toBe(true);
      }
    }
  });

  it('nada fica dentro da pedra, do chão nem da parede depois do empurrão', () => {
    const s = new Sorteio(4);
    const p = new Vector3();
    for (const semente of [3, 5, 9]) {
      const fundo = new Fundo(semente);
      const conferir = () => {
        fundo.empurrar(p, 0.5);
        const onde = `semente ${semente}, ${p.toArray().map(n => n.toFixed(2)).join(' ')}`;
        expect(p.y, onde).toBeGreaterThan(fundo.piso(p.x, p.z) + 0.4);
        const lado = p.x > fundo.centro(p.z) ? 1 : -1;
        expect(Math.abs(p.x - fundo.centro(p.z)), onde).toBeLessThan(fundo.parede(p.z, p.y, lado));
        expect(noFundoDaPedra(fundo, p), onde).toBeGreaterThan(1);
      };
      for (let i = 0; i < 3000; i++) {
        p.set(s.entre(-40, 40), s.entre(-44, -2), s.entre(COMECO, FIM));
        conferir();
      }
      for (const r of fundo.pedras) {
        p.set(r.x, r.y, r.z);
        conferir();
      }
    }
  });
});

describe('nado', () => {
  it('ganha velocidade aos poucos e o corpo ainda vira depois de soltar', () => {
    const fundo = new Fundo(1);
    const n = new Nadador(fundo);
    n.por(fundo.caminho(90), -30, 90, 0, 0);
    const parado = { x: 0, y: 0, arrancar: false, forte: false };
    n.passo(1 / 60, parado);
    expect(n.rapidez).toBeLessThan(0.5);
    for (let i = 0; i < 180; i++) n.passo(1 / 60, parado);
    expect(n.rapidez).toBeGreaterThan(4);
    for (let i = 0; i < 40; i++) n.passo(1 / 60, { ...parado, x: 1 });
    const rumo = n.rumo;
    const atraso = Math.abs(giroCurto(Math.atan2(n.velocidade.x, n.velocidade.z), n.rumo));
    expect(atraso).toBeGreaterThan(0.15);
    for (let i = 0; i < 60; i++) n.passo(1 / 60, parado);
    expect(Math.abs(n.rumo - rumo)).toBeGreaterThan(0.1);
  });

  it.each([1, 5, 20, 29])('a câmera nunca entra na pedra, no chão nem na parede, na semente %i', semente => {
    const fundo = new Fundo(semente);
    const n = new Nadador(fundo);
    const camera = new CameraJogo();
    const tubarao = { posicao: new Vector3(), frente: new Vector3() };
    for (const z of [4, 22, 44, 57, 89, 128, 175, 196]) {
      for (const lado of [-1, 1]) {
        const s = new Sorteio(semente * 100 + z + lado);
        const olhar = new Olhar();
        olhar.limites = OLHAR_NO_NADO;
        const tela = new Mergulhadora(fundo, olhar);
        n.por(fundo.caminho(z) + lado * 9, fundo.piso(fundo.caminho(z), z) + 8, z, s.entre(-3, 3), 3);
        for (let i = 0; i < 5; i++) fundo.empurrar(n.posicao, 0.55);
        tela.cortar(n.rumo);
        let c: ComandosDoNado = { x: 0, y: 0, arrancar: false, forte: false };
        for (let i = 0; i < 240; i++) {
          if (i % 20 === 0) c = { x: s.escolher([-1, 0, 1]), y: s.escolher([-1, 0, 1]), arrancar: s.chance(0.4), forte: s.chance(0.4) };
          n.passo(1 / 60, c);
          // A do nado e a da carona, com o olhar indo de um limite ao outro, às vezes com o tubarão roçando a lente e um quadro perdido.
          const vista = i % 80 < 40 ? { volta: 0.3 * Math.sin(i / 90), distancia: 2.4, altura: 0.95, desvio: 0.2, campo: 60, adiante: 0.62 } : { volta: 0, distancia: 5.6, altura: 1.3, desvio: 0, campo: 62 };
          olhar.mexer(i % 120 < 60 ? 60 : -60, i % 50 < 25 ? 40 : -40);
          olhar.atualizar(1 / 60);
          if (i % 40 === 0) tela.cortar(n.rumo, n.subida, vista);
          tubarao.posicao.copy(camera.three.position).add(tubarao.frente.set(s.entre(-1, 1), s.entre(-0.4, 0.4), s.entre(-1, 1)).normalize());
          tela.mirar(camera, n.posicao, n.rumo, n.subida * 0.75, 0, vista, i % 30 === 7 ? 0.25 : 1 / 60, i % 60 < 30 ? tubarao : undefined);
          const p = camera.three.position;
          const onde = `z ${z}, passo ${i}, ${p.toArray().map(x => x.toFixed(2)).join(' ')}`;
          expect(noFundoDaPedra(fundo, p), onde).toBeGreaterThan(1);
          expect(p.y, onde).toBeGreaterThan(fundo.altura(p.x, p.z));
          expect(Math.abs(p.x - fundo.centro(p.z)), onde).toBeLessThan(fundo.parede(p.z, p.y, p.x > fundo.centro(p.z) ? 1 : -1));
        }
      }
    }
  });
});

describe('pernas na frente da lente', () => {
  it('sem espaço para recuar, a câmera sai de cima das botas', () => {
    const fundo = new Fundo(1);
    const tela = new Mergulhadora(fundo);
    const camera = new CameraJogo();
    const alvo = new Vector3(fundo.caminho(90), -30, 90);
    const colada = { volta: 0, distancia: 1.1, altura: 0.05, desvio: 0, campo: 60 };
    tela.cortar(0, 0, colada);
    for (let i = 0; i < 90; i++) tela.mirar(camera, alvo, 0, 0, 0, colada, 1 / 60);
    // As pernas de quem nada para +Z ficam para trás do quadril, até 1,25 m. Sem o desvio ela pararia a 5 cm delas.
    const p = camera.three.position.clone().sub(alvo);
    expect(Math.hypot(p.x, p.y, p.z + limitar(-p.z, 0, 1.25))).toBeGreaterThan(0.55);
  });
});

it('o tubarão que cruza a lente a empurra para o lado, sem passar por dentro dela', () => {
  const fundo = new Fundo(1);
  const tela = new Mergulhadora(fundo);
  const camera = new CameraJogo();
  const alvo = new Vector3(fundo.caminho(90), -28, 90);
  const vista = { volta: 0, distancia: 2.6, altura: 0.62, desvio: 0, campo: 60 };
  tela.cortar(0, 0, vista);
  for (let i = 0; i < 30; i++) tela.mirar(camera, alvo, 0, 0, 0, vista, 1 / 60);
  // De través, meio metro acima de onde a lente quer ficar.
  const tubarao = { posicao: camera.three.position.clone().add(new Vector3(0, 0.5, 0)), frente: new Vector3(1, 0, 0) };
  for (let i = 0; i < 60; i++) tela.mirar(camera, alvo, 0, 0, 0, vista, 1 / 60, tubarao);
  const p = camera.three.position.clone().sub(tubarao.posicao);
  expect(Math.hypot(p.y, p.z)).toBeGreaterThan(1.5);
});

type Reacao = (c: Cacador, n: Nadador) => Partial<ComandosDoNado>;

/** Nada da saída da fenda ao último ataque em várias sementes e conta os ataques e as mordidas. */
function atacar(reagir: Reacao): { ataques: number; mordidas: number; menorAviso: number; dentro: number } {
  const conta = { ataques: 0, mordidas: 0, menorAviso: Infinity, dentro: 0 };
  const eixo = new Vector3();
  const ate = new Vector3();
  for (let semente = 1; semente <= 20; semente++) {
    const fundo = new Fundo(semente);
    const n = new Nadador(fundo);
    const c = new Cacador(fundo, new Sorteio(semente));
    let aviso = 0;
    let t = 0;
    c.aoAnunciar = () => (aviso = t);
    c.aoInvestir = () => {
      conta.ataques++;
      conta.menorAviso = Math.min(conta.menorAviso, t - aviso);
    };
    c.aoMorder = () => conta.mordidas++;
    n.por(fundo.caminho(BAIA + 8), -32, BAIA + 8, 0, 4);
    for (; t < 35 && n.posicao.z < FIM - 42; t += 1 / 60) {
      const z = n.posicao.z + 7;
      const quer = Math.atan2(fundo.caminho(z) - n.posicao.x, 7);
      const x = limitar(-giroCurto(n.rumo, quer) * 2.4, -1, 1);
      const y = limitar((fundo.piso(fundo.caminho(z), z) + 7 - n.posicao.y) * 0.3, -1, 1);
      n.passo(1 / 60, { x, y, arrancar: false, forte: false, ...reagir(c, n) });
      c.passo(1 / 60, n);
      ate.copy(n.posicao).sub(c.posicao);
      ate.addScaledVector(c.frente(eixo), -limitar(ate.dot(eixo), -2, 2));
      if (ate.length() < 0.7) conta.dentro++;
    }
  }
  return conta;
}

describe('tubarão', () => {
  it('avisa antes de investir e morde quem não desvia', () => {
    const { ataques, mordidas, menorAviso } = atacar(() => ({}));
    expect(ataques).toBeGreaterThan(30);
    expect(menorAviso).toBeGreaterThan(1);
    expect(menorAviso).toBeLessThan(ANUNCIO + 0.1);
    expect(mordidas / ataques).toBeGreaterThan(0.75);
  });

  it.each([-1, 1])('erra quem arranca para o lado %i na hora certa', lado => {
    const { ataques, mordidas, dentro } = atacar((c, n) =>
      c.estado === 'investida' ? { x: lado, arrancar: c.focinho.distanceTo(n.posicao) < 4.8 } : {});
    expect(ataques).toBeGreaterThan(30);
    expect(mordidas / ataques).toBeLessThan(0.2);
    // O corpo dele passa ao lado, nunca por dentro do jogador.
    expect(dentro).toBeLessThan(6);
  });
});

describe('carona', () => {
  it.each([1, 5, 7, 19])('o tubarão tonto alcança quem nem vai atrás dele, na semente %i', async semente => {
    const passo = Cacador.prototype.passo;
    let tonto = 0;
    const espiao = vi.spyOn(Cacador.prototype, 'passo').mockImplementation(function (this: Cacador, dt, j) {
      passo.call(this, dt, j);
      if (this.estado === 'tonto') tonto += dt;
    });
    // Segue reto até montar; daí em diante o piloto termina a fase.
    let antes = 0;
    const { fim } = await correr('mar', semente, (_, { fase }) => {
      const esperando = tonto > antes;
      antes = tonto;
      return esperando ? {} : fase.piloto();
    });
    espiao.mockRestore();
    expect(fim).toBe('concluir');
    expect(tonto).toBeGreaterThan(0.5);
    expect(tonto).toBeLessThan(10);
  });
});

describe('surfe', () => {
  it('a espuma engole quem fica para trás, e só ele', () => {
    const s = new Surfista(new Sorteio(2));
    s.encontros.length = 0;
    expect(s.passo(1 / 60, 0, 0, false)).toBe(false);
    s.d = linhaDaEspuma(s.f) + 0.5;
    expect(s.passo(1 / 60, 0, 0, false)).toBe(false);
    s.d = linhaDaEspuma(s.f) - 0.5;
    expect(s.passo(1 / 60, 0, 0, false)).toBe(true);
    s.recomecar();
    expect(s.d).toBeGreaterThan(COMODO);
  });
});

describe('painel do mar', () => {
  it('a profundidade sobe com o corpo, da largada ao surfe, e o ar volta em cima da onda', async () => {
    let instrumento: Oxigenio | undefined;
    const espiao = vi.spyOn(PAINEL_NULO, 'localizar').mockImplementation((_lon, _lat, i) => {
      instrumento = i as Oxigenio;
    });
    let maior = 0;
    let antes: number | undefined;
    const { fim } = await correr('mar', 2, (_, { fase }) => {
      const agora = instrumento!.profundidade;
      if (antes !== undefined) maior = Math.max(maior, Math.abs(agora - antes));
      expect(agora).toBeGreaterThan(0);
      antes = agora;
      return fase.piloto();
    });
    espiao.mockRestore();
    expect(fim).toBe('concluir');
    expect(instrumento!.profundidade).toBe(1);
    expect(instrumento!.oxigenio).toBeGreaterThan(0.5);
    // Sem salto: na carona ela acompanha a subida do tubarão.
    expect(maior).toBeLessThan(0.05);
  });
});

describe('materiais do mar', () => {
  it('ajustes diferentes não dividem o mesmo programa', () => {
    const chave = (m: MeshPhongMaterial): string => m.customProgramCacheKey();
    const chaves = [
      molhar(new MeshPhongMaterial()),
      molharVivo(new MeshPhongMaterial(), 1, 0.5),
      molharVivo(new MeshPhongMaterial(), 0.2, 2.4),
      molharVivo(new MeshPhongMaterial(), 1.5, 2),
    ].map(chave);
    expect(new Set(chaves).size).toBe(4);
    expect(chave(molharVivo(new MeshPhongMaterial(), 1, 0.5))).toBe(chaves[1]);
  });
});
