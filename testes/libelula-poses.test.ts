import { Color, type Object3D, Raycaster, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as poses from '../src/fases/centro/poses';
import { CENAS } from '../src/fases/libelula/cenas';
import { CEU } from '../src/fases/libelula/trajeto';
import { geometriaDoDisco, ParafusoAereo, PUNHO_NA_CADEIRA } from '../src/fases/libelula/voadores';
import { espiarVoo } from './libelula-apoio';
import { correr } from './robo';

vi.mock('../src/fases/centro/poses', async original => {
  const de = await original<typeof poses>();
  return { ...de, desfazer: vi.fn(de.desfazer), levarMao: vi.fn(de.levarMao) };
});

afterEach(() => void vi.restoreAllMocks());

const onde = (raiz: Object3D, nome: string) => raiz.getObjectByName(nome)!.getWorldPosition(new Vector3());

describe('mãos na libélula', () => {
  it('RAY pousa as mãos nas coxas quando voa reto e MILO segura os braços da cadeira', async () => {
    const voo = espiarVoo();
    const ray = { quadros: 0, longe: [] as string[] };
    let milo = 0;
    let reto = 0;
    await correr('libelula', 3, (passo, { fase, cena }) => {
      const { s = 0, vu = 0, tombo = 0, acelerando = 0 } = voo() ?? {};
      // Um segundo reto: a mola dos braços já voltou.
      reto = s > 60 && s < 2400 && Math.abs(vu) < 8 && Math.abs(tombo) < 0.1 && acelerando < 0.05 ? reto + 1 : 0;
      if (passo % 6 !== 1) return fase.piloto();
      cena.updateMatrixWorld(true);
      if (reto > 60) {
        const quem = cena.getObjectByName('personagem_ray')!;
        ray.quadros++;
        for (const lado of ['E', 'D']) {
          const [quadril, joelho, mao] = [onde(quem, `coxa_${lado}`), onde(quem, `canela_${lado}`), onde(quem, `mao_${lado}`)];
          const d = mao.distanceTo(quadril.lerp(joelho, 0.62));
          // O braço do boneco de teste é curto e fica esticado; solta, a mão passa de 0,34.
          if (d > 0.29) ray.longe.push(`${lado} em s ${s.toFixed(0)}: ${d.toFixed(2)}`);
        }
      }
      const maquina = cena.children.find(o => o instanceof ParafusoAereo)!;
      const quem = cena.getObjectByName('personagem_milo')!;
      for (const [lado, fora] of [['E', 1], ['D', -1]] as const) {
        const punho = PUNHO_NA_CADEIRA.clone().setX(PUNHO_NA_CADEIRA.x * fora).applyMatrix4(maquina.matrixWorld);
        if (s > 10) milo = Math.max(milo, onde(quem, `mao_${lado}`).distanceTo(punho));
      }
      return fase.piloto();
    });
    expect(ray.quadros).toBeGreaterThan(80);
    expect(ray.longe).toEqual([]);
    expect(milo).toBeLessThan(0.15);
  });
});

describe('volta dos ossos', () => {
  it('as mãos são devolvidas antes de cada quadro e quando a fase acaba', async () => {
    const [mao, solta] = [vi.mocked(poses.levarMao), vi.mocked(poses.desfazer)];
    mao.mockClear();
    solta.mockClear();
    await correr('libelula', 3);
    const maos = mao.mock.invocationCallOrder;
    const soltas = solta.mock.invocationCallOrder;
    expect(maos.length).toBeGreaterThan(500);
    // Até quatro mãos por quadro, duas de RAY e duas de MILO: nunca mais que isso sem devolver.
    let [seguidas, maior, i] = [0, 0, 0];
    for (const m of maos) {
      while (soltas[i]! < m) [seguidas, i] = [0, i + 1];
      maior = Math.max(maior, ++seguidas);
    }
    expect(maior).toBeLessThanOrEqual(4);
    expect(soltas.at(-1)!).toBeGreaterThan(maos.at(-1)!);
  });

  it('o punho de MILO fica logo acima do braço da cadeira', () => {
    const maquina = new ParafusoAereo();
    maquina.updateMatrixWorld(true);
    for (const lado of [1, -1]) {
      const punho = PUNHO_NA_CADEIRA.clone().setX(PUNHO_NA_CADEIRA.x * lado);
      const [madeira] = new Raycaster(punho, new Vector3(0, -1, 0)).intersectObject(maquina, true);
      expect(madeira!.distance).toBeLessThan(0.08);
    }
  });
});

describe('disco e câmera', () => {
  it('o fundo do disco é cinza, não um buraco preto', () => {
    const g = geometriaDoDisco();
    const [p, c] = [g.getAttribute('position'), g.getAttribute('color')];
    let menor = 1;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.01) menor = Math.min(menor, new Color(c.getX(i), c.getY(i), c.getZ(i)).getHSL({ h: 0, s: 0, l: 0 }).l);
    expect(menor).toBeGreaterThan(0.15);
  });

  it('nas retas da cidade a câmera vem pela frente, com o horizonte inclinado de 18 a 30 graus', () => {
    let deFrente = 0;
    for (const { s0, s1, planos } of CENAS.filter(c => c.s0 < CEU)) {
      let comeco = 0;
      for (const { ate, de, para } of planos) {
        // Do lado a câmera não tomba tanto: ali é o corpo inteiro que se lê.
        if ([de, para].every(v => Math.abs(v.volta) > 2.2)) {
          deFrente += (ate - comeco) * (s1 - s0);
          for (const v of [de, para]) {
            expect(Math.abs(v.torta) * (180 / Math.PI)).toBeGreaterThan(18);
            expect(Math.abs(v.torta) * (180 / Math.PI)).toBeLessThan(30);
          }
        }
        comeco = ate;
      }
    }
    expect(deFrente / CEU).toBeGreaterThan(0.3);
  });
});
