import { Color, Vector3 } from 'three';
import { Sorteio } from '../../motor/sorteio';
import { girado, type OpcoesDoPrisma, type Pedreiro, retangulo, roda } from './pedreiro';
import { corposDo, type Estilo, INCLINADO, type Predio } from './percurso';
import type { Trajeto } from './trajeto';

/** Tamanho de uma janela, em metros. */
const JANELA: Record<Estilo, number> = {
  vidro: 2.7, faixas: 2.8, furos: 2.7, persianas: 2.6, rosa: 2.6, verde: 3, marrom: 2.9, branca: 2.7, pilares: 2.8, noite: 2.7, preto: 2.8, liso: 3.5,
};
/** Tons por que cada estilo passeia, para dois prédios da mesma família não saírem iguais. */
const TONS: Record<Estilo, readonly [string, string]> = {
  vidro: ['#dfe6ff', '#ffffff'], faixas: ['#ffffff', '#e6e6f4'], furos: ['#ffffff', '#c9cdf0'], persianas: ['#ffffff', '#cfe0ff'], rosa: ['#ffffff', '#ffd9d0'],
  verde: ['#ffffff', '#c8f0ff'], marrom: ['#ffffff', '#e8d4c4'], branca: ['#ffffff', '#f4f2ff'], pilares: ['#ffffff', '#d8dcf4'], noite: ['#ffffff', '#aab4e8'], preto: ['#ffffff', '#c0c4d8'],
  liso: ['#ffffff', '#dcdcec'],
};
const PEDRA: Partial<Record<Estilo, string>> = {
  rosa: '#b07a86', marrom: '#8d7f74', noite: '#4a5178', pilares: '#c4c8da', verde: '#5f979e', vidro: '#5d6794', persianas: '#7f8dbc', preto: '#262a3a', branca: '#dcdde4',
};

const p = new Vector3();

export function levantar(obra: Pedreiro, t: Trajeto, predio: Predio): void {
  const { s, u, largura, fundo, altura, forma, estilo, longe, sorte } = predio;
  t.ponto(s, u, 0, p);
  const { x, z } = p;
  const giro = t.rumo(s) + predio.giro;
  const acaso = new Sorteio(Math.floor(sorte * 1e6) + 5);
  const [claro, escuro] = TONS[estilo];
  const tom = new Color(claro).lerp(new Color(escuro), acaso.valor()).multiplyScalar(acaso.entre(0.9, 1.04));
  const pedra = new Color(PEDRA[estilo] ?? '#b4b8cc').multiplyScalar(acaso.entre(0.88, 1.05));
  const celula = JANELA[estilo] * acaso.entre(0.92, 1.12);
  const salto = acaso.inteiro(0, 7);
  const [mx, mz] = [fundo / 2, largura / 2];
  const parede = (contorno: [number, number][], y0: number, y1: number, mais: OpcoesDoPrisma = {}) =>
    obra.em(estilo, s, tom).prisma(contorno, y0, y1, { celula, salto, topo: false, ...mais });
  const laje = (contorno: [number, number][], y0: number, y1: number, mais: OpcoesDoPrisma = {}) =>
    obra.em('liso', s, pedra).prisma(contorno, y0, y1, { celula: 3.5, ...mais });
  const corpos = corposDo(predio);
  const caixa = (folga: number) => retangulo(x, z, mx + folga, mz + folga, giro);

  /** Mureta, casa de máquinas e antena: o que dá escala ao telhado. */
  const telhado = (y: number, ax: number, az: number) => {
    if (longe && altura > t.altura(s)) return;
    const em = (a: number, b: number) => girado([[a, b]], x, z, giro)[0]!;
    for (let i = 0; i < (longe ? 1 : 3); i++) {
      const [bx, bz] = [ax * acaso.entre(0.12, 0.3), az * acaso.entre(0.12, 0.34)];
      const [cx, cz] = em(acaso.entre(-1, 1) * (ax - bx) * 0.7, acaso.entre(-1, 1) * (az - bz) * 0.7);
      const h = acaso.entre(1.6, 5);
      obra.em('liso', s, pedra.clone().multiplyScalar(0.86)).caixa(cx, y + h / 2, cz, bx, h / 2, bz, giro, { celula: 3.5 });
    }
    if (acaso.chance(0.35)) {
      const [cx, cz] = em(0, 0);
      const h = acaso.entre(9, 22);
      obra.em('aco', s, '#8b90a8').barra(new Vector3(cx, y, cz), new Vector3(cx, y + h, cz), 0.45);
    }
  };

  switch (forma) {
    case 'caixa': {
      const casa = Math.min(7, altura * 0.08);
      laje(caixa(0.5), 0, 7, { topo: true });
      parede(caixa(0), 7, altura - casa);
      if (!longe && altura > 60) laje(caixa(0.35), altura * 0.55, altura * 0.55 + 1.6, {});
      laje(caixa(0.45), altura - casa, altura - casa + 1.4);
      parede(retangulo(x, z, mx * 0.86, mz * 0.86, giro), altura - casa + 1.4, altura - 0.6);
      laje(retangulo(x, z, mx * 0.88, mz * 0.88, giro), altura - 0.6, altura + 0.5);
      telhado(altura + 0.5, mx * 0.8, mz * 0.8);
      break;
    }
    case 'degraus': {
      for (const [i, { y0, y1, mx: ax, mz: az }] of corpos.entries()) {
        const c = retangulo(x, z, ax, az, giro);
        parede(c, y0, y1 - 1.2);
        laje(retangulo(x, z, ax + 0.4, az + 0.4, giro), y1 - 1.2, y1);
        if (i === 2) telhado(y1, ax, az);
      }
      break;
    }
    case 'chanfrado': {
      const k = corpos[0]!.chanfro;
      const oito = (f: number) =>
        girado([[-mx, -mz + k], [-mx, mz - k], [-mx + k, mz], [mx - k, mz], [mx, mz - k], [mx, -mz + k], [mx - k, -mz], [-mx + k, -mz]].map(([a, b]) => [a! * f, b! * f] as const), x, z, giro);
      parede(oito(1), 0, altura - 3);
      laje(oito(1.03), altura - 3, altura - 0.5);
      laje(oito(0.8), altura - 0.5, altura + 2.4);
      telhado(altura + 2.4, mx * 0.6, mz * 0.6);
      break;
    }
    case 'redondo': {
      const lados = longe ? 20 : 40;
      const alto = altura * 0.93;
      parede(roda(x, z, mx, lados), 0, alto, { liso: true });
      laje(roda(x, z, mx + 0.35, lados), alto, alto + 1.5, { liso: true });
      parede(roda(x, z, mx * 0.84, lados), alto + 1.5, altura - 1, { liso: true });
      laje(roda(x, z, mx * 0.87, lados), altura - 1, altura + 0.4, { liso: true });
      if (longe) break;
      // Coroa de lâminas da torre clara; nas azuis, a casa de máquinas.
      if (estilo === 'branca') {
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * Math.PI * 2;
          obra.em('liso', s, '#e9eaf4').caixa(x + Math.cos(a) * mx * 0.8, altura + 4, z + Math.sin(a) * mx * 0.8, 0.5, 4.5, 1.7, -a, { celula: 3.5 });
        }
      } else laje(retangulo(x, z, mx * 0.34, mx * 0.3, giro + 0.5), altura + 0.4, altura + 6);
      // Colunas de elevador por fora, como nas torres azuis do clipe.
      if (estilo === 'persianas') {
        for (const a of [0.7, 2.4, 4.4]) {
          const [cx, cz] = [x + Math.cos(giro + a) * (mx + 0.7), z + Math.sin(giro + a) * (mx + 0.7)];
          obra.em('liso', s, '#a9b4dc').caixa(cx, alto / 2 + 2, cz, 0.9, alto / 2 + 2, 1.3, -(giro + a), { celula: 3.5 });
        }
      }
      break;
    }
    case 'inclinado': {
      // Bloco de janelas embaixo e, em cima, a parede que se deita para trás.
      const meio = altura * INCLINADO.meio;
      obra.em('furos', s, tom).prisma(caixa(0), 0, meio, { celula: JANELA.furos, salto, topo: false });
      laje(caixa(0.4), meio, meio + 1.2);
      const [dx, dz] = girado([[Math.sign(u) * mx * INCLINADO.recua, 0]], 0, 0, giro)[0]!;
      parede(caixa(0), meio + 1.2, altura - 1, { encolhe: INCLINADO.encolhe, desloca: [dx, dz] });
      laje(retangulo(x + dx, z + dz, mx * 0.74, mz * 0.74, giro), altura - 1, altura + 0.8);
      telhado(altura + 0.8, mx * 0.5, mz * 0.6);
      break;
    }
  }
}
