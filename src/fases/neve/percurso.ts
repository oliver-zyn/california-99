import type { RAPIER } from '../../motor/fisica';
import { TAU, degrau } from '../../motor/contas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { ARCO, ARCOS, CRISTA, PENHASCO, type Relevo } from './relevo';

export interface Obstaculo {
  x: number;
  y: number;
  z: number;
  raio: number;
  altura: number;
  tipo: 'pedra' | 'pinheiro' | 'poste';
  forma: number;
  giro: number;
  /** Achata ou estica a pedra em cada eixo. */
  escala: [number, number, number];
}

export interface Percurso {
  obstaculos: Obstaculo[];
  /** Pinheiros da encosta, fora do alcance do jogador. */
  enfeites: Obstaculo[];
  estrelas: { x: number; y: number; z: number }[];
}

export const FORMAS_DE_PEDRA = 5;

/** Corredor sempre livre que serpenteia pela pista: por ali dá para descer sem bater. */
export const corredorEm = (z: number, semente: number, largura: number) =>
  ruido(z / 140, 11.5, semente + 20) * largura * 0.6;
const MEIO_CORREDOR = 4.2;

export function sortearPercurso(relevo: Relevo, semente: number): Percurso {
  const s = new Sorteio(semente * 17 + 3);
  const obstaculos: Obstaculo[] = [];
  const enfeites: Obstaculo[] = [];

  const longeDeTudo = (x: number, z: number, folga: number) =>
    obstaculos.every(o => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.raio + folga) ** 2);
  const naRampa = (u: number, z: number, raio: number) =>
    relevo.rampas.some(r => Math.abs(u - r.u) < r.largura / 2 + raio + 2 && z > r.z - r.comprimento - 14 && z < r.z + 46);
  const noVooDaCrista = (z: number) => z > CRISTA - 60 && z < CRISTA + 105;

  const por = (tipo: 'pedra' | 'pinheiro', u: number, z: number, tamanho: number, lista = obstaculos) => {
    const x = relevo.centroEm(z) + u;
    const pedra = tipo === 'pedra';
    const escala: [number, number, number] = pedra
      ? [s.entre(0.85, 1.35), s.entre(0.6, 1), s.entre(0.85, 1.3)]
      : [1, s.entre(0.9, 1.15), 1];
    lista.push({
      x,
      y: relevo.altura(x, z) - (pedra ? tamanho * escala[1] * 0.28 : 0.35),
      z,
      raio: pedra ? tamanho * Math.max(escala[0], escala[2]) : 0.38,
      altura: pedra ? tamanho * escala[1] : tamanho,
      tipo,
      forma: s.inteiro(0, FORMAS_DE_PEDRA - 1),
      giro: s.entre(0, Math.PI * 2),
      escala: pedra ? [tamanho * escala[0], tamanho * escala[1], tamanho * escala[2]] : [tamanho / 8, (tamanho / 8) * escala[1], tamanho / 8],
    });
  };

  for (let z = 75; z < PENHASCO - 75; z += s.entre(2.6, 5)) {
    if (noVooDaCrista(z)) continue;
    const largura = relevo.larguraEm(z);
    // Trechos de bosque, de pedras e abertos se alternam.
    const mata = ruido(z / 110, 2.2, semente + 30);
    const cheio = degrau(60, 200, z);
    if (!s.chance(0.35 + 0.4 * cheio)) continue;
    const tipo = s.chance(0.36 + mata * 0.6) ? 'pinheiro' : 'pedra';
    const tamanho = tipo === 'pinheiro' ? s.entre(6, 12) : s.entre(0.8, 1.7) * (s.chance(0.3) ? 1.8 : 1);
    const u = s.entre(-1, 1) * (largura + 7);
    const raio = tipo === 'pedra' ? tamanho * 1.35 : 0.5;
    if (Math.abs(u - corredorEm(z, semente, largura)) < MEIO_CORREDOR + raio) continue;
    if (naRampa(u, z, raio) || !longeDeTudo(relevo.centroEm(z) + u, z, raio + 3.2)) continue;
    if (ARCOS.some(a => Math.abs(z - a) < 24)) continue;
    por(tipo, u, z, tamanho);
  }

  for (let z = -25; z < PENHASCO - 14; z += 2.1) {
    for (const lado of [-1, 1]) {
      if (!s.chance(0.62) || ARCOS.some(a => Math.abs(z - a) < 11)) continue;
      const largura = relevo.larguraEm(z);
      const fora = largura + 7 + s.valor() ** 1.6 * 50;
      const u = lado * fora;
      const mata = ruido(z / 60 + lado * 7, fora / 30, semente + 31);
      if (mata > 0.02 || s.chance(0.18)) por('pinheiro', u, z, s.entre(7, 15) * (z > CRISTA - 60 && z < CRISTA + 60 ? 0.65 : 1), fora < largura + 12 ? obstaculos : enfeites);
      else if (s.chance(0.72)) por('pedra', u, z, s.entre(1.5, 3.2) * (s.chance(0.3) ? 1.9 : 1), fora < largura + 12 ? obstaculos : enfeites);
    }
  }

  // Estrelas: no voo de duas rampas, no corredor, no salto da crista e na beira do penhasco.
  const estrelas: Percurso['estrelas'] = [];
  const estrela = (u: number, z: number, acima: number) => {
    const x = relevo.centroEm(z) + u;
    estrelas.push({ x, y: relevo.altura(x, z) + acima, z });
  };
  const [primeira, , terceira] = relevo.rampas as [Relevo['rampas'][0], Relevo['rampas'][0], Relevo['rampas'][0]];
  estrela(primeira.u, primeira.z + 11, 5.2);
  estrela(corredorEm(420, semente, relevo.larguraEm(420)), 420, 1.2);
  estrela(terceira.u, terceira.z + 11, 5.2);
  estrela(corredorEm(905, semente, relevo.larguraEm(905)), 905, 1.2);
  estrela(0, CRISTA + 26, 15);

  return { obstaculos, enfeites, estrelas };
}

/** Pontos da pedra de raio 1, iguais na malha e no corpo de colisão. */
export function deformarPedra(x: number, y: number, z: number, forma: number): [number, number, number] {
  const f =
    1 +
    0.24 * ruido(x * 1.3 + forma * 9, y * 1.3 + z * 1.7, forma) +
    0.12 * ruido(x * 3 + z, y * 3 - z * 2, forma + 9) -
    0.1 * Math.max(0, -y);
  return [x * f, y * f, z * f];
}

/** Anéis de pontos do arco `n`, de um pé ao outro, iguais na malha e no corpo de colisão. */
export function pontosDoArco(relevo: Relevo, n: number): number[] {
  const zc = ARCOS[n]!;
  const centro = relevo.centroEm(zc);
  const base = relevo.altura(centro, zc) - 1;
  const pontos: number[] = [];
  for (let i = 0; i <= ARCO.voltas; i++) {
    const a = -0.35 + (i / ARCO.voltas) * (Math.PI + 0.7);
    const grosso = 5.2 + 3.4 * Math.cos(a) ** 2;
    for (let j = 0; j <= ARCO.lados; j++) {
      const b = (j / ARCO.lados) * TAU;
      const fundo = Math.sin(b);
      const raio = grosso * (1 + 0.5 * fractal(a * 2.2 + n * 5, Math.cos(b) * 1.4 + fundo * 1.9, 4, 90 + n));
      const r = Math.cos(b) * raio;
      pontos.push(
        centro + Math.cos(a) * (ARCO.meiaLargura + r),
        base + Math.sin(a) * (ARCO.altura + r),
        zc + fundo * raio * 1.7 + 3 * ruido(a * 1.7, n * 3.1, 92),
      );
    }
  }
  return pontos;
}

const DIRECOES = (() => {
  const pontos: [number, number, number][] = [];
  const n = 60;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    const a = i * Math.PI * (3 - Math.sqrt(5));
    pontos.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  return pontos;
})();

export function criarColisores(mundo: RAPIER.World, R: typeof RAPIER, relevo: Relevo, percurso: Percurso): void {
  for (const o of percurso.obstaculos) {
    const meio = o.giro / 2;
    let forma: RAPIER.ColliderDesc | null;
    let y = o.y;
    if (o.tipo === 'pedra') {
      const pontos = new Float32Array(DIRECOES.length * 3);
      DIRECOES.forEach((d, i) => {
        const p = deformarPedra(...d, o.forma);
        pontos.set([p[0] * o.escala[0], p[1] * o.escala[1], p[2] * o.escala[2]], i * 3);
      });
      forma = R.ColliderDesc.convexHull(pontos);
    } else {
      forma = R.ColliderDesc.cylinder(4, o.raio);
      y += 4;
    }
    if (!forma) continue;
    mundo.createCollider(
      forma.setTranslation(o.x, y, o.z).setRotation({ x: 0, y: Math.sin(meio), z: 0, w: Math.cos(meio) }),
    );
  }
  // Cada fatia do arco é quase reta: a casca convexa dela acompanha a rocha.
  const fatia = 2;
  const anel = (ARCO.lados + 1) * 3;
  for (const n of ARCOS.keys()) {
    const pontos = new Float32Array(pontosDoArco(relevo, n));
    for (let i = 0; i < ARCO.voltas; i += fatia) {
      const forma = R.ColliderDesc.convexHull(pontos.slice(i * anel, (i + fatia + 1) * anel));
      if (forma) mundo.createCollider(forma);
    }
  }
}
