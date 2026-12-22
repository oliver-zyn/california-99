import { Vector3 } from 'three';
import { type Pedreiro, retangulo } from './pedreiro';
import { type Estrutura, LARGURA_DA_COLUNATA, medidasDaColunata, medidasDoGuindaste, MEIO_VAO, pontasDoTubo } from './percurso';
import type { Trajeto } from './trajeto';

const VERDE = '#8fe01e';
const LARANJA = '#c8401c';
const AZUL = '#3a4470';

/** Eixos de uma viga treliçada: `ao` corre no comprimento, `de` na largura. Y é sempre a altura. */
interface Eixos {
  o: Vector3;
  ao: Vector3;
  de: Vector3;
}

const deLado = (e: Eixos, a: number, b: number, y: number) =>
  new Vector3(e.o.x + e.ao.x * a + e.de.x * b, e.o.y + e.ao.y * a + y, e.o.z + e.ao.z * a + e.de.z * b);

/** Viga de quatro barras com travessas em X, deitada de `a0` a `a1`. */
function trelica(obra: Pedreiro, e: Eixos, a0: number, a1: number, meiaLargura: number, meiaAltura: number, grossa: number, vao: number): void {
  const vaos = Math.max(1, Math.round((a1 - a0) / vao));
  const q = (i: number, b: number, y: number) => deLado(e, a0 + ((a1 - a0) * i) / vaos, b * meiaLargura, y * meiaAltura);
  for (const b of [-1, 1]) for (const y of [-1, 1]) obra.barra(q(0, b, y), q(vaos, b, y), grossa);
  for (let i = 0; i <= vaos; i++) {
    for (const b of [-1, 1]) obra.barra(q(i, b, -1), q(i, b, 1), grossa * 0.6);
    for (const y of [-1, 1]) obra.barra(q(i, -1, y), q(i, 1, y), grossa * 0.6);
    if (i === vaos) break;
    const troca = i % 2 ? 1 : -1;
    for (const b of [-1, 1]) obra.barra(q(i, b, troca), q(i + 1, b, -troca), grossa * 0.6);
    obra.barra(q(i, troca, 1), q(i + 1, -troca, 1), grossa * 0.5);
  }
}

/** Torre treliçada em pé, de `y0` a `y1`. */
function mastro(obra: Pedreiro, x: number, z: number, giro: number, meio: number, y0: number, y1: number, grossa: number, vao: number): void {
  const vaos = Math.max(1, Math.round((y1 - y0) / vao));
  const cantos = retangulo(x, z, meio, meio, giro);
  const q = (c: number, i: number) => new Vector3(cantos[c % 4]![0], y0 + ((y1 - y0) * i) / vaos, cantos[c % 4]![1]);
  for (let c = 0; c < 4; c++) {
    obra.barra(q(c, 0), q(c, vaos), grossa);
    for (let i = 0; i < vaos; i++) {
      obra.barra(q(c, i), q(c + 1, i), grossa * 0.6);
      const troca = (i + c) % 2;
      obra.barra(q(c + troca, i), q(c + 1 - troca, i + 1), grossa * 0.6);
    }
  }
}

export function construir(obra: Pedreiro, t: Trajeto, e: Estrutura): void {
  const rumo = t.rumo(e.s);
  const meio = t.ponto(e.s, 0, 0, new Vector3());
  const lugar = (u: number, y = 0) => t.ponto(e.s, u, 0, new Vector3()).setY(y);
  /** Viga que atravessa o corredor na altitude `y`. */
  const atravessa = (y: number, giro = 0): Eixos => ({
    o: meio.clone().setY(y),
    ao: new Vector3(Math.cos(rumo + giro), 0, -Math.sin(rumo + giro)),
    de: new Vector3(Math.sin(rumo + giro), 0, Math.cos(rumo + giro)),
  });

  switch (e.tipo) {
    case 'guindaste': {
      const { mastro: m, contra, carga } = medidasDoGuindaste(e);
      const cor = e.cor === 'verde' ? VERDE : LARANJA;
      const base = lugar(e.u);
      const giro = rumo + e.giro;
      obra.em('aco', e.s, cor);
      mastro(obra, base.x, base.z, giro, m.meio, 0, m.topo - 1, 0.42, 3.2);
      const eixos: Eixos = {
        o: base.clone().setY(e.y),
        ao: new Vector3(Math.cos(giro) * -e.lado, 0, -Math.sin(giro) * -e.lado),
        de: new Vector3(Math.sin(giro), 0, Math.cos(giro)),
      };
      trelica(obra, eixos, 1.4, e.alcance, 0.85, 0.95, 0.3, 2.5);
      trelica(obra, eixos, -contra, -1.4, 0.85, 0.7, 0.3, 2.5);
      const topo = new Vector3(base.x, m.topo, base.z);
      obra.barra(new Vector3(base.x, m.topo - 1, base.z), topo, 1.4);
      obra.em('aco', e.s, '#2a3040');
      for (const [a, b] of [[e.alcance * 0.88, 0], [e.alcance * 0.5, 0], [-contra + 1, 0]] as const) obra.barra(topo, deLado(eixos, a, b, 0.9), 0.13);
      // Contrapeso, cabine e o carro da carga.
      const contrapeso = deLado(eixos, -contra + 2.5, 0, -1.6);
      obra.em('liso', e.s, '#8b90a4').caixa(contrapeso.x, contrapeso.y, contrapeso.z, 2.4, 1.9, 1.5, giro);
      const cabine = deLado(eixos, 2.6, 2, -1.2);
      obra.em('vidro', e.s, '#ffffff').caixa(cabine.x, cabine.y, cabine.z, 1, 1.2, 0.9, giro, { celula: 1.2 });
      const carro = deLado(eixos, e.carga, 0, -1.2);
      const peso = deLado(eixos, e.carga, 0, -carga.cabo - carga.alto / 2);
      obra.em('aco', e.s, '#2a3040').barra(carro, peso, 0.14);
      obra.caixa(carro.x, carro.y, carro.z, 1, 0.3, 0.9, giro);
      obra.em('aco', e.s, e.cor === 'verde' ? '#e8b21a' : '#6d7898').caixa(peso.x, peso.y, peso.z, carga.largo / 2, carga.alto / 2, carga.largo / 2, giro);
      break;
    }
    case 'trelica': {
      obra.em('aco', e.s, AZUL);
      trelica(obra, atravessa(e.y, e.giro), -MEIO_VAO, MEIO_VAO, 1.4, 1.6, 0.42, 3.4);
      break;
    }
    case 'passarela': {
      const eixos = atravessa(e.y, e.giro);
      const giro = rumo + e.giro;
      const c = eixos.o;
      obra.em('vidro', e.s, '#ffffff').caixa(c.x, c.y + 0.1, c.z, MEIO_VAO, 1.7, 2.9, giro, { celula: 3.4, topo: false });
      obra.em('liso', e.s, '#c9cede').caixa(c.x, c.y + 2.2, c.z, MEIO_VAO, 0.42, 3.2, giro);
      obra.em('liso', e.s, '#c9cede').caixa(c.x, c.y - 2.1, c.z, MEIO_VAO, 0.5, 3.2, giro);
      const vaos = 14;
      const arco = (k: number) => -2.4 - 5.2 * (2 * (k / vaos) - 1) ** 2 * 1.15;
      for (const b of [-2.8, 2.8]) {
        for (let i = 0; i < vaos; i++) {
          const a = ((i / vaos) * 2 - 1) * MEIO_VAO;
          const a2 = (((i + 1) / vaos) * 2 - 1) * MEIO_VAO;
          obra.em('liso', e.s, '#b9c0d6').barra(deLado(eixos, a, b, -1.7), deLado(eixos, a, b, 1.9), 0.34);
          if (!e.arco) continue;
          obra.barra(deLado(eixos, a, b, arco(i)), deLado(eixos, a2, b, arco(i + 1)), 0.75);
          obra.barra(deLado(eixos, a, b, arco(i)), deLado(eixos, a, b, -2.2), 0.3);
        }
      }
      break;
    }
    case 'tubo': {
      const [a, b] = pontasDoTubo(e, t);
      obra.em('tubo', e.s, '#ffffff').cano(a, b, e.raio, 28, 9);
      break;
    }
    case 'andaime': {
      obra.em('aco', e.s, LARANJA);
      const alto = Math.max(...e.vigas) + 16;
      for (const u of e.torres) {
        const base = lugar(u);
        mastro(obra, base.x, base.z, rumo, 1.15, 0, alto, 0.36, 3);
      }
      for (const y of e.vigas) trelica(obra, atravessa(y), -MEIO_VAO, MEIO_VAO, 0.9, 0.9, 0.32, 2.7);
      // Tirantes em X entre a viga de cima e o alto das torres, fora do vão.
      const [t1, t2] = [lugar(e.torres[0]!, alto), lugar(e.torres[1]!, alto)];
      const y = Math.max(...e.vigas);
      obra.barra(t1, lugar(e.torres[1]!, y), 0.2);
      obra.barra(t2, lugar(e.torres[0]!, y), 0.2);
      break;
    }
    case 'fenda': {
      for (const l of [1, -1]) {
        const [de, ate] = [e.u + (l * e.abertura) / 2, l * 46];
        const c = lugar((de + ate) / 2);
        const [mx, mz] = [Math.abs(ate - de) / 2, e.fundo / 2];
        obra.em(l > 0 ? 'vidro' : 'noite', e.s, '#ffffff').prisma(retangulo(c.x, c.z, mx, mz, rumo), 0, e.altura, { celula: 3.6, topo: false, salto: l > 0 ? 2 : 0 });
        obra.em('liso', e.s, '#c9cede').prisma(retangulo(c.x, c.z, mx + 0.1, mz + 0.4, rumo), e.altura, e.altura + 2);
        // Quina clara nos dois lados da fenda: mostra de longe por onde passar.
        const quina = lugar(de + l * 0.45);
        for (const z of [-1, 1]) {
          const f = [Math.sin(rumo) * z * (mz + 0.15), Math.cos(rumo) * z * (mz + 0.15)] as const;
          obra.em('liso', e.s, '#f4f5ff').caixa(quina.x + f[0], e.altura / 2, quina.z + f[1], 0.45, e.altura / 2, 0.3, rumo);
        }
      }
      break;
    }
    case 'colunata': {
      const { pilares, base, teto } = medidasDaColunata(e);
      const [mx, mz] = [LARGURA_DA_COLUNATA / 2, e.fundo / 2 + 1.5];
      const pedra = '#eceef4';
      const c = meio;
      obra.em('noite', e.s, '#ffffff').prisma(retangulo(c.x, c.z, mx - 1, mz - 0.7, rumo), 0, base - 3, { celula: 3.8, topo: false });
      obra.em('liso', e.s, pedra).prisma(retangulo(c.x, c.z, mx, mz, rumo), base - 3, base);
      for (const u of pilares) {
        const q = lugar(u);
        // Duas lâminas por pilar, com fresta escura entre elas, como no clipe.
        for (const z of [-1, 1]) {
          const [fx, fz] = [Math.sin(rumo) * z * e.fundo * 0.27, Math.cos(rumo) * z * e.fundo * 0.27];
          obra.em('liso', e.s, pedra).prisma(retangulo(q.x + fx, q.z + fz, e.coluna / 2, e.fundo * 0.23, rumo), base, teto, { topo: false });
        }
        obra.em('liso', e.s, '#23263a').prisma(retangulo(q.x, q.z, e.coluna * 0.36, e.fundo * 0.1, rumo), base, teto, { topo: false });
      }
      obra.em('liso', e.s, pedra);
      obra.tampa(retangulo(c.x, c.z, mx, mz, rumo), teto, -1);
      obra.prisma(retangulo(c.x, c.z, mx, mz, rumo), teto, teto + 6);
      obra.prisma(retangulo(c.x, c.z, mx * 0.8, mz * 0.95, rumo), teto + 6, teto + 11);
      // Pirâmide de degraus.
      for (let i = 0; i < 13; i++) {
        const k = 0.74 - i * 0.05;
        obra.prisma(retangulo(c.x, c.z, mx * k, mz * (0.92 - i * 0.05), rumo), teto + 11 + i * 2.6, teto + 11 + (i + 1) * 2.6);
      }
      // Os braços do prédio fecham o corredor dos dois lados.
      for (const l of [1, -1]) {
        const q = lugar(l * 40);
        obra.em('noite', e.s, '#dfe2f4').prisma(retangulo(q.x, q.z, 40 - mx + 6, e.fundo / 2 - 1, rumo), 0, 180, { celula: 3.8, topo: false, salto: 3 });
        obra.em('liso', e.s, pedra).prisma(retangulo(q.x, q.z, 40 - mx + 6.3, e.fundo / 2 - 0.7, rumo), 180, 183);
      }
      break;
    }
    case 'torre':
      break;
  }
}
