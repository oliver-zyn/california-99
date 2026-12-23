import { type BufferGeometry, Mesh, type Object3D, Raycaster, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Borrifo } from '../src/fases/neve/borrifo';
import { criarCordilheira } from '../src/fases/neve/montanha';
import { PENHASCO, Relevo, TUNEL } from '../src/fases/neve/relevo';
import { criarPrancha, TABUA } from '../src/fases/neve/tabua';
import { alturaDaAbobada, chapaDoTanque, criarCarreta, ESCOTILHAS, TANQUE } from '../src/fases/neve/vale';
import { alturaSobreOCabo, BRACADEIRA, PASSO_DO_PENDURAL } from '../src/fases/ponte/cabo';
import { criarCabos } from '../src/fases/ponte/estrutura';
import { Faiscas } from '../src/fases/ponte/faiscas';
import { CameraJogo } from '../src/motor/camera';
import { Flocos } from '../src/motor/efeitos/particulas';
import { PASSO } from '../src/motor/laco';
import { correr } from './robo';

const v = new Vector3();

/** O ponto da prancha que mais entra no chão, em metros. Negativo é folga. */
function maisFundo(prancha: Object3D, falta: (ponto: Vector3) => number): number {
  prancha.updateWorldMatrix(true, false);
  const p = (prancha as Mesh<BufferGeometry>).geometry.attributes['position']!;
  let pior = -Infinity;
  for (let i = 0; i < p.count; i++) pior = Math.max(pior, falta(v.fromBufferAttribute(p, i).applyMatrix4(prancha.matrixWorld)));
  return pior;
}

describe('a prancha', () => {
  const g = criarPrancha().geometry;
  const p = g.attributes['position']!;

  it('tem todas as faces viradas para fora', () => {
    const [a, b, c, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    const indices = g.index!;
    let viradas = 0;
    for (let i = 0; i < indices.count; i += 3) {
      const [i0, i1, i2] = [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)];
      a.fromBufferAttribute(p, i0);
      b.fromBufferAttribute(p, i1).sub(a);
      c.fromBufferAttribute(p, i2).sub(a);
      const face = b.cross(c);
      // Nas pontas a fileira fecha em um ponto só: triângulo sem área.
      if (face.length() < 1e-9) continue;
      n.fromBufferAttribute(g.attributes['normal']!, i0).add(v.fromBufferAttribute(g.attributes['normal']!, i1)).add(v.fromBufferAttribute(g.attributes['normal']!, i2));
      if (face.normalize().dot(n.normalize()) < 0.5) viradas++;
    }
    expect(viradas).toBe(0);
  });

  it('é quase plana e tem as pontas redondas, sem quina', () => {
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    expect(max.y).toBeLessThanOrEqual(0.0501);
    expect(max.z - min.z).toBeCloseTo(TABUA.meio * 2, 3);
    // O contorno visto de cima: de um lado da ponta ao outro, nenhum canto vira mais que uns graus.
    const pontos = Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getZ(i)] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const contorno: (readonly [number, number])[] = [];
    for (const q of pontos) {
      for (;;) {
        const [a, b] = contorno.slice(-2);
        if (!a || !b || (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) < -1e-7) break;
        contorno.pop();
      }
      contorno.push(q);
    }
    const daPonta = contorno.filter(q => q[1] > TABUA.meio - TABUA.ponta);
    const rumos = daPonta.slice(1).map((q, i) => Math.atan2(q[1] - daPonta[i]![1], q[0] - daPonta[i]![0]));
    expect(rumos.length).toBeGreaterThan(20);
    for (let i = 1; i < rumos.length; i++) expect(rumos[i - 1]! - rumos[i]!).toBeLessThan(0.4);
  });
});

describe('prancha no chão', () => {
  it.each([1, 3, 6])('na semente %i da neve nunca afunda nem boia, na pista e no teto do tanque', async semente => {
    const relevo = new Relevo(semente);
    const vale = relevo.altura(0, PENHASCO + 60);
    let pior = -Infinity;
    let noChao = 0;
    let boiando = 0;
    await correr('neve', semente, (_, { fase, cena, personagem }) => {
      fase.desenhar(1, PASSO);
      const { z } = personagem.raiz.position;
      const prancha = cena.getObjectByName('prancha')!;
      // Na fenda o que está ao lado da prancha é parede, não pista.
      if (relevo.fendaEm(z + 2) || relevo.fendaEm(z - 2)) return fase.piloto();
      const carreta = cena.getObjectByName('carreta')!.position.z;
      const fundo = maisFundo(prancha, q =>
        z < PENHASCO - 2
          ? relevo.altura(q.x, q.z) - q.y
          : q.z > carreta && q.z < carreta + TANQUE.comprimento ? vale + chapaDoTanque(q.z - carreta, q.x) - q.y : -Infinity);
      if (z < PENHASCO - 2 || z > PENHASCO + 125) pior = Math.max(pior, fundo);
      if (fundo > -0.3) noChao++;
      if (fundo > -0.3 && fundo < -0.06) boiando++;
      return fase.piloto();
    });
    expect(noChao).toBeGreaterThan(1000);
    expect(pior).toBeLessThan(0.012);
    expect(boiando / noChao).toBeLessThan(0.12);
  }, 60_000);

  it.each([2, 3])('na semente %i da ponte o cabo e a braçadeira nunca atravessam a prancha, e a faísca nasce atrás dela', async semente => {
    let pior = -Infinity;
    let encostada = 0;
    const naFrente: number[] = [];
    let dentroDoCabo = 0;
    let cauda = -Infinity;
    const emitir = vi.spyOn(Faiscas.prototype, 'emitir').mockImplementation(q => {
      if (q.z > cauda) naFrente.push(q.z - cauda);
      if (alturaSobreOCabo(q) < 0) dentroDoCabo++;
    });
    await correr('ponte', semente, (_, { fase, cena, personagem }) => {
      fase.desenhar(1, PASSO);
      const { raiz } = personagem;
      const prancha = cena.getObjectByName('prancha')!;
      // Depois do último cabo vem o teto do caminhão.
      if (raiz.position.z > 1520) return fase.piloto();
      const fundo = maisFundo(prancha, q => -alturaSobreOCabo(q));
      pior = Math.max(pior, fundo);
      if (fundo > -0.04) encostada++;
      cauda = Infinity;
      const p = (prancha as Mesh<BufferGeometry>).geometry.attributes['position']!;
      for (let i = 0; i < p.count; i++) cauda = Math.min(cauda, v.fromBufferAttribute(p, i).applyMatrix4(prancha.matrixWorld).z);
      return fase.piloto();
    });
    const faiscas = emitir.mock.calls.length;
    vi.restoreAllMocks();
    expect(encostada).toBeGreaterThan(1000);
    expect(pior).toBeLessThan(0.012);
    expect(faiscas).toBeGreaterThan(1000);
    expect(dentroDoCabo).toBe(0);
    expect(Math.max(0, ...naFrente)).toBeLessThan(0.05);
  }, 60_000);
});

/** O ponto mais alto da malha em cima de cada `z`, pelo raio que desce. */
function topos(malha: Object3D, x: number, zs: number[], topo: number): number[] {
  malha.updateMatrixWorld(true);
  const raio = new Raycaster();
  return zs.map(z => {
    raio.set(new Vector3(x, topo, z), new Vector3(0, -1, 0));
    return raio.intersectObject(malha)[0]!.point.y;
  });
}

// O apoio da prancha confia nestas contas: aqui elas são cobradas contra a malha desenhada, não contra si mesmas.
it('o cabo e o tanque desenhados, com braçadeira e anel, nunca passam da altura em que a prancha se apoia', () => {
  const passos = (de: number, n: number, passo: number) => Array.from({ length: n }, (_, i) => de + i * passo);
  const cabos = criarCabos();
  for (const x of [0, 0.12]) {
    const zs = passos(PASSO_DO_PENDURAL * 10 - 1.5, 61, 0.05);
    const sobra = topos(cabos, x, zs, 200).map((y, i) => alturaSobreOCabo({ x, y, z: zs[i]! }));
    expect(Math.max(...sobra)).toBeLessThan(0.006);
    expect(Math.min(...sobra)).toBeGreaterThan(-BRACADEIRA.grossura - 0.02);
  }
  const zs = passos(1.013, 640, 0.03).filter(z => ESCOTILHAS.every(e => Math.abs(z - e) > 1));
  for (const x of [0, 0.3]) {
    const sobra = topos(criarCarreta(), x, zs, 20).map((y, i) => y - chapaDoTanque(zs[i]!, x));
    expect(Math.max(...sobra)).toBeLessThan(0.006);
  }
});

it('no túnel há sempre tijolo em cima da câmera e do jogador, mesmo pulando sem parar, e nada do lado de fora aparece', async () => {
  const mirar = vi.spyOn(CameraJogo.prototype, 'mirar');
  const relevo = new Relevo(3);
  const vale = relevo.altura(0, PENHASCO + 60);
  let quadros = 0;
  let flocosParam = false;
  let folga = Infinity;
  let cabeca = -Infinity;
  const semTeto: number[] = [];
  const deFora = new Set<string>();
  await correr('neve', 3, (passo, { fase, cena, cinema, personagem }) => {
    fase.desenhar(1, PASSO);
    const { position: lente } = (mirar.mock.contexts.at(-1) as CameraJogo).three;
    mirar.mockClear();
    if (lente.z > TUNEL + 4) {
      quadros++;
      folga = Math.min(folga, vale + alturaDaAbobada(lente.x) - lente.y);
      personagem.posicaoDoOsso('cabeca', v);
      cabeca = Math.max(cabeca, v.y - vale - alturaDaAbobada(v.x));
      cena.updateMatrixWorld();
      const raio = new Raycaster(lente.clone(), new Vector3(0, 1, 0));
      if (!raio.intersectObject(cena.getObjectByName('abobada')!).length) semTeto.push(lente.z);
      cena.traverseVisible(o => {
        if (o instanceof Flocos) flocosParam = /step\(p\.z, 14\d\d\.0\)/.test(o.material.vertexShader);
        if (o instanceof Mesh && o.geometry.attributes['rocha']) deFora.add(o.uuid);
      });
    }
    const c = fase.piloto();
    // Aperta e solta: um pulo atrás do outro, com a carga cheia.
    return lente.z > PENHASCO + 125 && !cinema.ativa ? { ...c, pular: passo % 60 < 30 } : c;
  });
  vi.restoreAllMocks();
  expect(quadros).toBeGreaterThan(100);
  expect(semTeto).toEqual([]);
  expect(folga).toBeGreaterThan(0.5);
  expect(cabeca).toBeLessThan(-0.3);
  expect([...deFora]).toEqual([]);
  expect(flocosParam).toBe(true);
}, 60_000);

it('o pó de neve nasce rente à cauda, reto ou em curva', async () => {
  const nascem: number[] = [];
  const po = Borrifo.prototype.po;
  let cauda: Vector3 | null = null;
  vi.spyOn(Borrifo.prototype, 'po').mockImplementation(function (this: Borrifo, ...a) {
    cauda = a[0].clone();
    po.apply(this, a);
    cauda = null;
  });
  const emitir = Borrifo.prototype.emitir;
  vi.spyOn(Borrifo.prototype, 'emitir').mockImplementation(function (this: Borrifo, e) {
    if (cauda) nascem.push(cauda.distanceTo(e.posicao));
    emitir.call(this, e);
  });
  await correr('neve', 3, (_, { fase }) => fase.piloto());
  vi.restoreAllMocks();
  expect(nascem.length).toBeGreaterThan(1000);
  expect(Math.max(...nascem)).toBeLessThan(0.6);
}, 60_000);

it('a serra do horizonte não tem fileira de dentes', () => {
  const p = criarCordilheira().geometry.attributes['position']!;
  // Por volta da malha: o ponto mais alto visto da câmera.
  const alto: number[] = [];
  let volta = NaN;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const angulo = Math.round(Math.atan2(z, x) * 1e4);
    if (angulo !== volta) alto.push(-Infinity);
    volta = angulo;
    alto[alto.length - 1] = Math.max(alto.at(-1)!, y / Math.hypot(x, z));
  }
  const dentes: number[] = [];
  for (let i = 4; i < alto.length; i++) {
    const sobe = [0, 1, 2, 3].map(k => alto[i - k]! - alto[i - k - 1]!);
    // No horizonte baixo cada ponta se recorta contra o céu: três seguidas já são serrote.
    const quantos = alto[i]! < 0.05 ? 3 : 4;
    if (sobe.slice(0, quantos).every((d, k) => Math.abs(d) > 0.002 && (!k || d * sobe[k - 1]! < 0))) dentes.push(i);
  }
  expect(alto.length).toBeGreaterThan(400);
  expect(dentes).toEqual([]);
});
