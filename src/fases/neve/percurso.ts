import type { RAPIER } from '../../motor/fisica';
import { degrau, TAU } from '../../motor/contas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { ARCO, ARCOS, CRISTA, FENDAS, MEIA_LARGURA, PENHASCO, type Relevo } from './relevo';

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
  ruido(z / 105, 11.5, semente + 20) * Math.max(0, largura - 5) * 0.85;
const MEIO_CORREDOR = 3.9;
/** Nas passagens apertadas a pedra passa a menos de um braço da linha de quem desce bem. */
const MEIO_DO_APERTO = 3;

/** Passagens apertadas: pedra dos dois lados do corredor, rente a quem passa. */
export const APERTOS: readonly (readonly [de: number, ate: number])[] = [[152, 192], [388, 500]];
/** Pinheiros na beira do corredor, com a sombra atravessada. */
const BOSQUES: readonly (readonly [de: number, ate: number])[] = [[62, 98], [566, 650], [846, 882], [918, 968]];
/** O fim da largada: vazio na lista de baixo, ganha pedras por último. */
const FIM_DA_LARGADA = [40, 60] as const;
/** Trechos sem nada no meio: a largada, o pouso das fendas, a cena do arco com o salto da crista e a beira do penhasco. */
const LIMPOS: readonly (readonly [de: number, ate: number])[] = [
  [-60, 58],
  ...FENDAS.map(f => [f.z - 36, f.z + f.vao + 62] as const),
  [CRISTA - 78, CRISTA + 100],
  [PENHASCO - 58, PENHASCO],
];
/** Metros de pista livre depois de cada rampa: embalado, o voo passa de 40. */
const POUSO_DA_RAMPA = 62;
const em = (faixas: readonly (readonly [number, number])[], z: number) => faixas.some(([de, ate]) => z > de && z < ate);

export function sortearPercurso(relevo: Relevo, semente: number): Percurso {
  let s = new Sorteio(semente * 17 + 3);
  const obstaculos: Obstaculo[] = [];
  const enfeites: Obstaculo[] = [];

  const longeDeTudo = (x: number, z: number, folga: number) =>
    obstaculos.every(o => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.raio + folga) ** 2);
  const naRampa = (u: number, z: number, raio: number) =>
    relevo.rampas.some(r => Math.abs(u - r.u) < r.largura / 2 + raio + 1.5 && z > r.z - r.comprimento - 12 && z < r.z + 40);
  const naFenda = (z: number, raio: number) => FENDAS.some(f => z > f.z - 5 - raio && z < f.z + f.vao + 5 + raio);

  const por = (tipo: 'pedra' | 'pinheiro', u: number, z: number, tamanho: number, lista = obstaculos, emPe = false) => {
    const x = relevo.centroLivre(z) + u;
    const pedra = tipo === 'pedra';
    const escala: [number, number, number] = pedra
      ? emPe
        ? [s.entre(0.75, 0.95), s.entre(1.3, 1.8), s.entre(0.75, 0.95)]
        : [s.entre(0.85, 1.35), s.entre(0.65, 1), s.entre(0.85, 1.3)]
      : [1, s.entre(0.9, 1.15), 1];
    lista.push({
      x,
      y: relevo.alturaLivre(x, z) - (pedra ? tamanho * escala[1] * 0.26 : 0.35),
      z,
      raio: pedra ? tamanho * Math.max(escala[0], escala[2]) : 0.38,
      altura: pedra ? tamanho * escala[1] : tamanho,
      tipo,
      forma: s.inteiro(0, FORMAS_DE_PEDRA - 1),
      giro: s.entre(0, Math.PI * 2),
      escala: pedra ? [tamanho * escala[0], tamanho * escala[1], tamanho * escala[2]] : [tamanho / 8, (tamanho / 8) * escala[1], tamanho / 8],
    });
  };
  let reabrindo = false;
  const livre = (z: number) => (em(LIMPOS, z) && !(reabrindo && z > FIM_DA_LARGADA[0])) || relevo.rampas.some(r => z > r.z && z < r.z + POUSO_DA_RAMPA);
  // O aperto começa em funil: quem chega torto ainda tem tempo de se acertar.
  const meioEm = (z: number) => {
    const aperto = APERTOS.find(([de, ate]) => z > de && z < ate);
    return aperto ? MEIO_DO_APERTO + 3 * (1 - degrau(aperto[0], aperto[0] + 22, z)) : MEIO_CORREDOR;
  };
  const corredor = (z: number) => corredorEm(z, semente, relevo.larguraEm(z));
  /** Põe só se não fechar o corredor, uma rampa, uma fenda ou outra coisa. */
  const tentar = (tipo: 'pedra' | 'pinheiro', u: number, z: number, tamanho: number, folga = 1.2, emPe = false) => {
    const raio = tipo === 'pedra' ? tamanho * 1.35 : 0.5;
    if (Math.abs(u - corredor(z)) < meioEm(z) + raio || naRampa(u, z, raio) || naFenda(z, raio)) return false;
    if (ARCOS.some(a => Math.abs(z - a) < 17 + raio) || !longeDeTudo(relevo.centroEm(z) + u, z, raio + folga)) return false;
    por(tipo, u, z, tamanho, obstaculos, emPe);
    return true;
  };
  /** Uma pedra grande com as pequenas que rolaram para perto. */
  const monte = (u: number, z: number, tamanho: number) => {
    if (!tentar('pedra', u, z, tamanho, 0.6, s.chance(0.22))) return;
    for (let i = s.inteiro(1, 3); i > 0; i--) {
      const a = s.entre(0, Math.PI * 2);
      const d = tamanho * s.entre(1.3, 1.9);
      tentar('pedra', u + Math.cos(a) * d, z + Math.sin(a) * d, tamanho * s.entre(0.25, 0.5), -tamanho * 0.5);
    }
  };

  // Beira do corredor: é o que passa rente ao jogador.
  let ladoDaVez = 1;
  const encherBeira = (de: number, ate: number) => {
    for (let z = de; z < ate; ) {
      const aperto = em(APERTOS, z);
      z += aperto ? s.entre(3.6, 5.6) : s.entre(4.5, 8);
      if (livre(z)) continue;
      const bosque = em(BOSQUES, z);
      ladoDaVez = -ladoDaVez;
      const beira = (lado: number, solto: number, raio: number) => corredor(z) + lado * (meioEm(z) + raio * 1.36 + s.entre(0.1, solto));
      if (aperto) {
        for (const lado of [ladoDaVez, -ladoDaVez]) {
          const tamanho = s.entre(1.4, 3.2);
          if (lado === ladoDaVez || s.chance(0.6)) monte(beira(lado, 0.8, tamanho), z, tamanho);
        }
      } else if (bosque) {
        tentar('pinheiro', beira(ladoDaVez, 2.5, 0.4), z, s.entre(7, 12), 1.6);
        if (s.chance(0.6)) tentar('pinheiro', beira(-ladoDaVez, 6, 0.4), z + 2, s.entre(6, 12), 1.6);
      } else if (s.chance(0.72)) {
        const tamanho = s.entre(0.9, 2.3);
        if (s.chance(0.3)) tentar('pinheiro', beira(ladoDaVez, 5, 0.4), z, s.entre(6, 11), 1.6);
        else monte(beira(ladoDaVez, 3.5, tamanho), z, tamanho);
      }
    }
  };
  encherBeira(60, PENHASCO - 40);

  // Encosta: pinheiros e pedras que o jogador vê mais do que encontra.
  for (let z = -50; z < PENHASCO - 12; z += 1.9) {
    for (const lado of [-1, 1]) {
      if (!s.chance(0.7) || ARCOS.some(a => Math.abs(z - a) < 12)) continue;
      const largura = relevo.larguraEm(z);
      const fora = largura + 3 + s.valor() ** 1.7 * 74;
      if (FENDAS.some(f => z > f.z - 6 && z < f.z + f.vao + 6 && fora < largura + 60)) continue;
      const u = lado * fora;
      const mata = ruido(z / 48 + lado * 7, fora / 26, semente + 31);
      const naCrista = Math.abs(z - CRISTA) < 55;
      const perto = fora < largura + 14;
      const pinheiro = mata > 0.08 || s.chance(0.12);
      const tamanho = pinheiro ? s.entre(6, 14) * (naCrista ? 0.6 : 1) : s.entre(1.1, 2.8) * (s.chance(0.25) ? 1.9 : 1) * (naCrista ? 0.6 : 1);
      if (perto && fora < largura + 9 && livre(z)) continue;
      if (naCrista && perto) continue;
      // Não nasce dentro de uma pedra da beira da pista.
      if (perto && !longeDeTudo(relevo.centroEm(z) + u, z, pinheiro ? 1 : tamanho)) continue;
      if (perto && naRampa(u, z, tamanho)) continue;
      if (perto && !pinheiro && Math.abs(u - corredor(z)) < MEIO_CORREDOR + tamanho * 1.36) continue;
      if (perto && pinheiro && Math.abs(u - corredor(z)) < MEIO_CORREDOR + 0.5) continue;
      por(pinheiro ? 'pinheiro' : 'pedra', u, z, tamanho, perto ? obstaculos : enfeites, !pinheiro && s.chance(0.25));
    }
  }
  // Morros em volta: pedras lisas grandes e bosques ralos, só para os olhos.
  for (let z = -150; z < PENHASCO - 20; z += 4.2) {
    for (const lado of [-1, 1]) {
      const u = lado * (MEIA_LARGURA + s.valor() ** 1.4 * 330);
      const mata = ruido(z / 70 + lado * 3, u / 60, semente + 33);
      if (mata > 0.05) for (let i = 0; i < 3; i++) por('pinheiro', u + s.entre(-14, 14), z + s.entre(-14, 14), s.entre(8, 16), enfeites);
      else if (s.chance(0.7)) por('pedra', u, z, s.entre(3, 9), enfeites, s.chance(0.3));
    }
  }
  // Vale: pedras e moitas soltas na neve em volta da estrada, vistas de cima na queda.
  for (let i = 0; i < 130; i++) {
    const z = PENHASCO + 26 + s.valor() * 290;
    const u = s.escolher([-1, 1]) * (10 + s.valor() ** 1.4 * 62);
    if (s.chance(0.25)) por('pinheiro', u, z, s.entre(4, 9), enfeites);
    else por('pedra', u, z, s.entre(0.5, 1.5) * (s.chance(0.12) ? 3 : 1), enfeites);
  }

  // Por último e com outro dado: o resto da pista continua igual.
  s = new Sorteio(semente * 17 + 4);
  reabrindo = true;
  encherBeira(...FIM_DA_LARGADA);

  // Estrelas: no voo das rampas, no corredor, sobre a primeira fenda e no salto da crista.
  const estrelas: Percurso['estrelas'] = [];
  const estrela = (u: number, z: number, acima: number) => {
    const x = relevo.centroEm(z) + u;
    estrelas.push({ x, y: relevo.altura(x, z) + acima, z });
  };
  const [primeira, segunda] = relevo.rampas as [Relevo['rampas'][0], Relevo['rampas'][0]];
  estrela(primeira.u, primeira.z + 11, 5.2);
  const fenda = FENDAS[0]!;
  estrelas.push({ x: relevo.centroEm(fenda.z + 7), y: relevo.altura(relevo.centroEm(fenda.z), fenda.z - 1.5) + 1.6, z: fenda.z + 7 });
  estrela(corredor(452), 452, 1.2);
  estrela(segunda.u, segunda.z + 11, 5.2);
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
      const largo = fractal(a * 2.2 + n * 5, Math.cos(b) * 1.4 + fundo * 1.9, 4, 90 + n);
      // Lascas de um a dois metros: contra o céu, a beira do arco é rocha quebrada, não um recorte.
      const lasca = fractal(a * 11 + fundo * 1.3, Math.cos(b) * 3.7 + n * 3, 3, 94 + n);
      const raio = grosso * (1 + 0.5 * largo + 0.13 * lasca);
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
  const fatia = ARCO.voltas / 20;
  const anel = (ARCO.lados + 1) * 3;
  for (const n of ARCOS.keys()) {
    const pontos = new Float32Array(pontosDoArco(relevo, n));
    for (let i = 0; i < ARCO.voltas; i += fatia) {
      const forma = R.ColliderDesc.convexHull(pontos.slice(i * anel, (i + fatia + 1) * anel));
      if (forma) mundo.createCollider(forma);
    }
  }
}
