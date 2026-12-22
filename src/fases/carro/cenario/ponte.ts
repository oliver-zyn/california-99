import { AdditiveBlending, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, type Texture } from 'three';
import { degrau } from '../../../motor/contas';
import { pintarTextura } from '../../../motor/efeitos/texturas';
import { semTela } from '../modelos';
import { CANCELAS, COBERTURA, NIVEL_DA_PONTE, type Percurso, PILARES, PORTICOS, TORRES } from '../percurso';
import { Bloco } from './bloco';
import type { Materiais } from './materiais';
import { pintarPainel } from './tintas';
import { asfaltar, espelhar, perfil, vaos } from './via';

const VERMELHO = '#c8452a';
const ESCURO = '#8c2c1c';
const DE = -190;
const CABO = 14.6;
const TOPO = NIVEL_DA_PONTE + 76;

/** Onde o cabo entra no bloco de pedra, antes do pedágio. */
const ANCORA = 590;

/** Altura do cabo principal: parábola entre as torres e descida reta até as ancoragens. */
function cabo(s: number): number {
  const [a, b] = TORRES;
  const baixo = NIVEL_DA_PONTE + 4;
  if (s >= a && s <= b) return baixo + (TOPO - baixo) * ((s - (a + b) / 2) / ((b - a) / 2)) ** 2;
  const t = s < a ? (a - s) / 330 : (s - b) / (ANCORA - b);
  return TOPO + (NIVEL_DA_PONTE - 1 - TOPO) * t + 10 * t * (t - 1);
}

/** Clarão redondo para lâmpadas, somado por cima. */
export function pintarClarao(): Texture {
  return pintarTextura(semTela ? 4 : 64, semTela ? 4 : 64, (u, v) => {
    const g = Math.max(0, 1 - Math.hypot(u - 0.5, v - 0.5) * 2) ** 2;
    return [g, g, g];
  });
}

export function erguerPonte(pista: Percurso, m: Materiais): Group {
  const g = new Group();
  const { meia } = pista;
  g.add(asfaltar(pista, m.ponte, { de: DE, ate: 820, passo: 5, colunas: s => vaos(-meia(s), meia(s), 6) }));

  // Passeio claro com mureta baixa por dentro e viga por fora. No pedágio vira parede.
  const parede = (s: number) => 0.95 + 1.05 * degrau(560, 640, s);
  const passeio = (s: number) => [[meia(s), 0], [meia(s) + 0.16, 0.62], [meia(s) + 0.4, 0.62], [meia(s) + 0.45, 0.3], [meia(s) + 1.9, 0.32], [meia(s) + 2, parede(s)], [meia(s) + 2.35, parede(s)], [meia(s) + 2.4, -3.2]] as const;
  const cores = ['#8f8e9c', '#b3b1b8', '#8f8e9c', '#a9a7b0', '#4b4f66', '#83869c', '#7d3426'];
  const cinzas = ['#8f8e9c', '#b3b1b8', '#8f8e9c', '#a9a7b0', '#4b4f66', '#83869c', '#565b72'];
  // Os primeiros metros do viaduto já têm a mureta dele, colada na pista.
  for (const [de, ate, c] of [[DE, 565, cores], [565, 862, cinzas]] as const) {
    g.add(perfil(pista, m.concreto, { de, ate, passo: 5, pontos: passeio, cores: c }, true));
    g.add(perfil(pista, m.concreto, { de, ate, passo: 5, pontos: espelhar(passeio), cores: [...c].reverse() }, true));
  }

  const aco = new Bloco(pista);
  const pedra = new Bloco(pista);
  for (const t of TORRES) {
    aco.em(t, 0, 0);
    for (const lado of [-1, 1]) {
      // Pernas em degraus, mais finas para cima.
      for (const [y0, y1, l, f] of [[-6, NIVEL_DA_PONTE - 8, 5.2, 9], [NIVEL_DA_PONTE - 8, NIVEL_DA_PONTE + 26, 4.2, 7], [NIVEL_DA_PONTE + 26, NIVEL_DA_PONTE + 54, 3.6, 6], [NIVEL_DA_PONTE + 54, TOPO + 3, 3, 5]] as const) {
        const c = lado * CABO + lado * 1.6;
        aco.caixa({ d: [c - l / 2, c + l / 2], y: [y0, y1], f: [-f / 2, f / 2], cor: VERMELHO, topo: ESCURO, uv: 5 });
        for (const k of [-0.28, 0.28]) aco.caixa({ d: [c + l * k - 0.3, c + l * k + 0.3], y: [y0, y1 - 1], f: [-f / 2 - 0.25, f / 2 + 0.25], cor: ESCURO, uv: 5 });
      }
    }
    // Travessas com moldura, como portal.
    for (const [y, alto] of [[NIVEL_DA_PONTE + 22, 6], [NIVEL_DA_PONTE + 47, 5], [TOPO - 5, 6]] as const) {
      aco.caixa({ d: [-CABO, CABO], y: [y, y + alto], f: [-1.9, 1.9], cor: VERMELHO, topo: ESCURO, fundo: true });
      aco.caixa({ d: [-CABO, CABO], y: [y + 0.7, y + alto - 0.7], f: [-2.05, 2.05], cor: '#b03a24', semTopo: true });
      for (const lado of [-1, 1]) for (let k = 0; k < 3; k++) aco.caixa({ d: lado > 0 ? [CABO - 2 - k * 1.3, CABO - 0.5] : [-CABO + 0.5, -CABO + 2 + k * 1.3], y: [y - 1.1 * (3 - k), y - 1.1 * (2 - k)], f: [-1.5, 1.5], cor: ESCURO, fundo: true });
    }
  }
  // A pista alarga no pedágio: o cabo abre junto e nunca passa por cima do asfalto.
  const fora = (s: number) => Math.max(CABO, meia(s) + 3.4);
  for (const lado of [-1, 1]) {
    for (let s = DE; s < ANCORA; s += 15) {
      const ate = Math.min(s + 15, ANCORA);
      const d = lado * fora(s);
      aco.em(s, 0, 0).tubo([d, cabo(s), 0], [lado * fora(ate), cabo(ate), ate - s], 0.46, VERMELHO, { lados: 7 });
      if (s > DE && cabo(s) > NIVEL_DA_PONTE + 3) for (const k of [-0.25, 0.25]) aco.tubo([d, NIVEL_DA_PONTE, k], [d, cabo(s), k], 0.05, ESCURO, { lados: 4 });
    }
    const d = lado * (fora(ANCORA) + 0.6);
    pedra.em(ANCORA, 0, 0).caixa({ d: [d - 2.2, d + 2.2], y: [40, NIVEL_DA_PONTE + 3.4], f: [-3, 12], cor: '#8d8c98' }).caixa({ d: [d - 2.5, d + 2.5], y: [NIVEL_DA_PONTE + 3.4, NIVEL_DA_PONTE + 4.1], f: [-3.4, 12.4], cor: '#a5a4b0', fundo: true });
    // Guarda-corpo do passeio e treliça embaixo do tabuleiro.
    for (let s = DE; s < 560; s += 2.5) {
      const d = lado * 13.75;
      aco.em(s, 0).caixa({ d: [d - 0.05, d + 0.05], y: [0.9, 1.75], f: [-0.05, 0.05], cor: VERMELHO, semTopo: true });
      if (Math.round((s - DE) / 2.5) % 6) continue;
      aco.tubo([lado * 14, -0.8, 0], [lado * 14, -7, 7.5], 0.32, ESCURO, { lados: 4 }).tubo([lado * 14, -7, 7.5], [lado * 14, -0.8, 15], 0.32, ESCURO, { lados: 4 });
    }
    for (let s = DE; s < 560; s += 50) aco.em(s, 0).caixa({ d: [lado * 13.75 - 0.07, lado * 13.75 + 0.07], y: [1.7, 1.84], f: [0, 50], cor: VERMELHO }).caixa({ d: [lado * 14 - 0.4, lado * 14 + 0.4], y: [-7.6, -6.8], f: [0, 50], cor: ESCURO, fundo: true });
  }
  g.add(aco.pronto(m.metal), pedra.pronto(m.concreto));

  const postes = new Bloco(pista);
  for (let s = DE + 20; s < 1390; s += 45) {
    for (const lado of [-1, 1]) {
      const d = lado * (meia(s) + 2.1);
      if (s > COBERTURA.de - 20 && s < COBERTURA.ate + 20) continue;
      postes.em(s, 0).tubo([d, 0.9, 0], [d, 9, 0], 0.11, '#4d505e', { ponta: 0.07, lados: 6 }).tubo([d, 9, 0], [d - lado * 2.6, 9.7, 0], 0.06, '#4d505e', { lados: 5 });
      postes.caixa({ d: lado > 0 ? [d - 3.3, d - 2.5] : [d + 2.5, d + 3.3], y: [9.6, 9.78], f: [-0.16, 0.16], cor: '#6a6d7a', fundo: true });
    }
  }
  g.add(postes.pronto(m.metal));
  g.add(cobrirPedagio(pista, m));
  return g;
}

/** Garagem do pedágio: laje escura, pilares grossos com anéis e luz verde-limão no pé. */
function cobrirPedagio(pista: Percurso, m: Materiais): Group {
  const g = new Group();
  const obra = new Bloco(pista);
  const luz = new Bloco(pista);
  const { de, ate, altura } = COBERTURA;
  const meio = (ate - de) / 2;
  obra.em((de + ate) / 2, 0);
  obra.caixa({ d: [-20.5, 20.5], y: [altura, altura + 2.4], f: [-meio, meio], cor: '#4a4e64', topo: '#6a6d80', fundo: true });
  for (const f of [-meio, meio]) obra.caixa({ d: [-20.9, 20.9], y: [altura - 0.35, altura + 2.8], f: [f - 0.45, f + 0.45], cor: '#7c8094', fundo: true });
  for (let f = -meio + 6; f < meio - 2; f += 7) obra.caixa({ d: [-19, 19], y: [altura - 0.55, altura], f: [f - 0.3, f + 0.3], cor: '#33364a', semTopo: true, fundo: true });
  for (const lado of [-1, 1]) obra.caixa({ d: lado > 0 ? [19, 20.4] : [-20.4, -19], y: [-1, altura], f: [-meio, meio], cor: '#3d4157', semTopo: true });
  for (let f = -meio + 9.5; f < meio - 3; f += 7) for (const d of [-13.8, -8.4, -2.8, 2.8, 8.4, 13.8]) luz.em((de + ate) / 2, 0).caixa({ d: [d - 1.2, d + 1.2], y: [altura - 0.1, altura - 0.02], f: [f - 0.12, f + 0.12], cor: '#dfe6ff', fundo: true });

  for (const p of PILARES) {
    obra.em(p.s, p.u).tubo([0, 0, 0], [0, 1.15, 0], p.raio * 1.24, '#8d8c98', { ponta: p.raio, lados: 18 }).tubo([0, 1.1, 0], [0, altura, 0], p.raio, '#a5a4b2', { lados: 18 });
    for (const y of [3.1, 3.7, 6.6]) obra.tubo([0, y, 0], [0, y + 0.32, 0], p.raio + 0.05, '#23263c', { lados: 18, tampa: true });
    luz.em(p.s, p.u).tubo([0, 0.32, 0], [0, 0.62, 0], p.raio * 1.2, '#d8f04a', { lados: 18 });
  }
  g.add(obra.pronto(m.concreto), luz.pronto(m.aceso, { projeta: false, recebe: false }));

  // Halo no pé dos pilares e no chão em volta.
  const halo = new MeshBasicMaterial({ map: pintarClarao(), color: '#a8c42c', blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  const clarao = new Bloco(pista);
  for (const p of PILARES) {
    clarao.em(p.s, p.u).quadro([[-2.5, 0.03, -2.5], [2.5, 0.03, -2.5], [2.5, 0.03, 2.5], [-2.5, 0.03, 2.5]], [0, 1, 0], '#ffffff', [0, 0, 1, 0, 1, 1, 0, 1]);
    clarao.quadro([[-1.7, -1.1, -0.95], [1.7, -1.1, -0.95], [1.7, 2.1, -0.95], [-1.7, 2.1, -0.95]], [0, 0, -1], '#ffffff', [0, 0, 1, 0, 1, 1, 0, 1]);
  }
  const malhaDoHalo = clarao.pronto(halo, { projeta: false, recebe: false });
  malhaDoHalo.renderOrder = 4;
  g.add(malhaDoHalo);

  // Pórtico de entrada com o painel de lâmpadas e a luz de cada faixa.
  const portico = new Bloco(pista);
  const sinal = new Bloco(pista);
  const s = PORTICOS[0];
  const largo = pista.meia(s) + 1.2;
  portico.em(s, 0);
  for (const lado of [-1, 1]) portico.caixa({ d: [lado * largo - 0.35, lado * largo + 0.35], y: [-1, 7.2], f: [-0.35, 0.35], cor: '#5b5f74' });
  portico.caixa({ d: [-largo, largo], y: [6.5, 7.1], f: [-0.3, 0.3], cor: '#6d7188', fundo: true }).caixa({ d: [-largo, largo], y: [8, 8.35], f: [-0.2, 0.2], cor: '#6d7188', fundo: true });
  for (let d = -largo; d < largo; d += 1.75) portico.tubo([d, 7, 0], [d + 0.87, 8.1, 0], 0.07, '#6d7188', { lados: 4 }).tubo([d + 0.87, 8.1, 0], [d + 1.75, 7, 0], 0.07, '#6d7188', { lados: 4 });
  portico.caixa({ d: [-6.7, 6.7], y: [8.5, 10.9], f: [-0.3, 0.3], cor: '#1c1d28', fundo: true });
  for (const d of [-9.25, -5.65, -2.05, 2.05, 5.65, 9.25]) {
    portico.caixa({ d: [d - 0.5, d + 0.5], y: [5.4, 6.5], f: [-0.2, 0.2], cor: '#1c1d28', fundo: true });
    sinal.em(s, 0);
    if (d < 0) sinal.tubo([d - 0.3, 5.65, -0.23], [d + 0.3, 6.25, -0.23], 0.06, '#ff4a2a', { lados: 4 }).tubo([d + 0.3, 5.65, -0.23], [d - 0.3, 6.25, -0.23], 0.06, '#ff4a2a', { lados: 4 });
    else sinal.tubo([d, 6.3, -0.23], [d, 5.7, -0.23], 0.06, '#6cff6a', { lados: 4 }).tubo([d - 0.25, 5.95, -0.23], [d, 5.65, -0.23], 0.06, '#6cff6a', { lados: 4 }).tubo([d + 0.25, 5.95, -0.23], [d, 5.65, -0.23], 0.06, '#6cff6a', { lados: 4 });
  }
  g.add(portico.pronto(m.metal), sinal.pronto(m.aceso, { projeta: false, recebe: false }));
  const painel = new Mesh(new PlaneGeometry(13, 2.1), new MeshBasicMaterial({ map: pintarPainel('PAY TOLL AHEAD') }));
  pista.ponto(s, 0, painel.position);
  painel.position.y += 9.7;
  painel.rotation.y = pista.rumo(s) + Math.PI;
  painel.translateZ(0.32);
  g.add(painel);

  // Ilhas pintadas antes de cada fileira de pilares.
  const zebra = new Bloco(pista);
  for (const c of CANCELAS) for (const p of PILARES) if (Math.abs(p.s - c) < 5) zebra.em(c - 1, p.u).quadro([[-0.6, 0.025, -5], [0.6, 0.025, -5], [0.6, 0.025, 3.5], [-0.6, 0.025, 3.5]], [0, 1, 0], '#c9c9b8', [0, 0, 1, 0, 1, 7, 0, 7]);
  const pintura = m.listras.clone() as MeshLambertMaterial;
  pintura.polygonOffset = true;
  pintura.polygonOffsetFactor = -2;
  g.add(zebra.pronto(pintura, { projeta: false }));
  return g;
}
