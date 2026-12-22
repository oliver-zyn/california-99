import { Group, Mesh, MeshLambertMaterial, PlaneGeometry, Vector3 } from 'three';
import { degrau } from '../../../motor/contas';
import { Sorteio } from '../../../motor/sorteio';
import { type Percurso, PASSARELAS, PORTICOS, SALTO } from '../percurso';
import { ALCAS, alca } from '../transito';
import { Bloco } from './bloco';
import type { Materiais } from './materiais';
import { pintarPlaca } from './tintas';
import { asfaltar, espelhar, perfil, pontoLargo, vaos } from './via';

const RUA = 80;
const FIM_DA_ALCA = SALTO + 34;

export function erguerViaduto(pista: Percurso, m: Materiais, semente: number): Group {
  const g = new Group();
  const { meia } = pista;
  g.add(asfaltar(pista, m.ponte, { de: 820, ate: 1440, passo: 4, colunas: s => vaos(-meia(s), meia(s), 6) }));
  g.add(asfaltar(pista, m.travessa, { de: 1440, ate: SALTO, passo: 2, colunas: s => vaos(-meia(s), meia(s), 6) }));

  const parede = (s: number) => 1.5 + 0.7 * degrau(860, 940, s) - 0.5 * degrau(1300, 1400, s);
  const mureta = (s: number) => [[meia(s) - 0.75, 0.015], [meia(s) + 0.02, 0.05], [meia(s) + 0.16, 0.42], [meia(s) + 0.26, parede(s)], [meia(s) + 0.7, parede(s)], [meia(s) + 0.75, -2.4]] as const;
  const cores = ['#b3b1b8', '#8d8f9e', '#474b62', '#7d8096', '#5a5e76'];
  // Em ALCAS a mureta abre: quem segue por fora vai para as rampas dos lados.
  const abre = ALCAS + 6;
  g.add(perfil(pista, m.concreto, { de: 860, ate: abre, passo: 4, pontos: mureta, cores }, true));
  g.add(perfil(pista, m.concreto, { de: 860, ate: abre, passo: 4, pontos: espelhar(mureta), cores: [...cores].reverse() }, true));
  g.add(perfil(pista, m.concreto, { de: 820, ate: SALTO, passo: 6, pontos: s => [[meia(s) + 0.7, -0.4], [6, -2.6], [-6, -2.6], [-meia(s) - 0.7, -0.4]], cores: ['#50546a', '#3f4358', '#50546a'] }));

  // As duas alças: asfalto, chão na altura do viaduto e mureta por fora e por dentro.
  const nivel = (s: number) => pista.chao(Math.min(s, ALCAS + 66));
  for (const lado of [-1, 1]) {
    const dentro = (s: number) => Math.max(meia(s) + 0.02, 0.9 + alca(s));
    const fora = (s: number) => 11.7 + alca(s);
    const colunas = (s: number) => (lado > 0 ? vaos(dentro(s), fora(s), 3) : vaos(-fora(s), -dentro(s), 3));
    g.add(asfaltar(pista, m.ponte, { de: ALCAS + 2, ate: FIM_DA_ALCA, passo: 2, colunas, chao: nivel }, s => alca(s) * lado));
    const bordas = (s: number) => {
      const f = fora(s);
      const y = nivel(s);
      return [[f, y], [f + 0.1, y + 1.5], [f + 0.5, y + 1.5], [f + 0.5, y - 2]] as const;
    };
    const faceDeDentro = (s: number) => {
      const d = dentro(s);
      const y = nivel(s);
      return [[d - 0.45, y - 2], [d - 0.4, y + 1.2], [d - 0.05, y + 1.2], [d, y - 2]] as const;
    };
    const vira = (p: (s: number) => readonly (readonly [number, number])[]) => (lado > 0 ? p : espelhar(p));
    g.add(perfil(pista, m.concreto, { de: abre, ate: FIM_DA_ALCA, passo: 3, absoluto: true, pontos: vira(bordas), cores: ['#474b62', '#7d8096', '#5a5e76'] }, true));
    g.add(perfil(pista, m.concreto, { de: ALCAS + 46, ate: FIM_DA_ALCA, passo: 3, absoluto: true, pontos: vira(faceDeDentro), cores: ['#474b62', '#7d8096', '#5a5e76'] }, true));
    const baixo = (s: number) => [[fora(s) + 0.5, nivel(s) - 2], [dentro(s) - 0.45, nivel(s) - 2]] as const;
    g.add(perfil(pista, m.concreto, { de: abre, ate: FIM_DA_ALCA, passo: 3, absoluto: true, pontos: vira(baixo), cores: ['#3f4358'] }));
  }

  const obra = new Bloco(pista);
  const metal = new Bloco(pista);
  const listras = new Bloco(pista);
  // Rampa da obra: muretas de plástico e cavaletes que levam ao salto.
  for (let s = 1448; s < SALTO - 1; s += 4.2) {
    for (const lado of [-1, 1]) {
      const d = lado * (meia(s) + 0.4);
      listras.em(s, 0).caixa({ d: [d - 0.14, d + 0.14], y: [0.5, 1.05], f: [0, 3.9], uv: 0.9, fundo: true });
      metal.em(s, 0).caixa({ d: [d - 0.3, d + 0.3], y: [0, 0.5], f: [0.3, 0.6], cor: '#c96a1c' }).caixa({ d: [d - 0.3, d + 0.3], y: [0, 0.5], f: [3.3, 3.6], cor: '#c96a1c' });
    }
  }
  // Ponta cortada do viaduto, com o ferro à mostra, e os pilares.
  obra.em(SALTO, 0).caixa({ d: [-8.9, 8.9], y: [-2.8, -0.02], f: [-3, 0], cor: '#6b6e82', fundo: true });
  for (let d = -8; d <= 8; d += 1.15) metal.em(SALTO, 0).tubo([d, -0.5, -0.1], [d + 0.1, -0.8, 1.3 + ((d * 7) % 1) * 0.5], 0.035, '#7a4a30', { lados: 4 });
  const pilar = (s: number, u: number, topo: number, raio = 1.1) => {
    obra.em(s, u, RUA).tubo([0, -4, 0], [0, topo - RUA - 3, 0], raio, '#8e90a4', { lados: 12 }).caixa({ d: [-2.6, 2.6], y: [topo - RUA - 3.4, topo - RUA - 1.6], f: [-1.1, 1.1], cor: '#8e90a4', fundo: true });
    obra.caixa({ d: [-1.7, 1.7], y: [-2, 1.1], f: [-1.7, 1.7], cor: '#7d8096' });
  };
  for (const s of [1420, 1456, 1492]) for (const u of [-5, 5]) pilar(s, u, pista.chao(s));

  for (const s of PASSARELAS) {
    const y = 7.6;
    const alto = pista.chao(s);
    obra.em(s, 0, alto, 0.12).caixa({ d: [-150, 150], y: [y, y + 1.7], f: [-4.6, 4.6], cor: '#a3a5b8', topo: '#6b6c78', fundo: true });
    for (const f of [-4.6, 4.6]) obra.caixa({ d: [-150, 150], y: [y + 1.7, y + 2.7], f: [f - 0.2, f + 0.2], cor: '#b4b6c6' });
    for (const d of [-60, -17.5, 17.5, 60]) obra.caixa({ d: [d - 1, d + 1], y: [-30, y], f: [-2, 2], cor: '#8e90a4', semTopo: true });
  }
  // A que cruza por baixo do salto, na altura da rua.
  obra.em(SALTO + 86, 0, RUA, -0.1).caixa({ d: [-140, 140], y: [7.6, 9.3], f: [-4.2, 4.2], cor: '#a9abba', topo: '#5e5f6c', fundo: true });
  for (const f of [-4.2, 4.2]) obra.caixa({ d: [-140, 140], y: [9.3, 10.2], f: [f - 0.2, f + 0.2], cor: '#b9bbc9' });
  for (const d of [-13.4, 13.4]) obra.tubo([d, -1, 0], [d, 7.6, 0], 1, '#a9abba', { lados: 14, ponta: 1.3 }).caixa({ d: [d - 1.6, d + 1.6], y: [-1, 1], f: [-1.6, 1.6], cor: '#8e90a4' });

  // Placas verdes em pórticos; a última fica por cima do salto.
  const textos = [[['DOWNTOWN', 'EXIT 2'], ['HILLS', '1 MILE']], [['ALL TRAFFIC', 'KEEP OUT'], ['ROAD ENDS', 'EXIT NOW']], [['RIVER ST'], ['SUNSET HILL']]] as const;
  for (const [i, s] of PORTICOS.slice(1).entries()) {
    const salto = i === 2;
    const y = salto ? 106.6 - RUA : 6.4;
    const largo = salto ? 10.2 : meia(s) + 1.4;
    metal.em(s, 0, salto ? RUA : undefined);
    for (const lado of [-1, 1]) metal.tubo([lado * largo, -2, 0], [lado * largo, y + 3.6, 0], 0.26, '#7a7e92', { lados: 8 });
    for (const [h, f] of [[y + 0.5, -0.35], [y + 0.5, 0.35], [y + 2.6, 0]] as const) metal.tubo([-largo, h, f], [largo, h, f], 0.12, '#7a7e92', { lados: 6 });
    for (let d = -largo; d < largo - 0.5; d += 2) metal.tubo([d, y + 0.5, 0], [d + 1, y + 2.6, 0], 0.06, '#7a7e92', { lados: 4 }).tubo([d + 1, y + 2.6, 0], [d + 2, y + 0.5, 0], 0.06, '#7a7e92', { lados: 4 });
    textos[i]!.forEach((linhas, k) => {
      const laranja = i === 1;
      const [l, a] = [6.6, linhas.length > 1 ? 2.9 : 1.9];
      const placa = new Mesh(new PlaneGeometry(l, a), new MeshLambertMaterial({ map: pintarPlaca(linhas, l / a, laranja ? '#d8761c' : '#1d5a48', laranja ? '#17171c' : '#eef2f0', 160) }));
      const u = (k ? 1 : -1) * (salto ? 4 : 5.2);
      pista.ponto(s, u, placa.position);
      placa.position.y = (salto ? RUA : pista.chao(s)) + y + 1.5;
      placa.rotation.y = pista.rumo(s) + Math.PI;
      placa.translateZ(0.62);
      placa.castShadow = true;
      g.add(placa);
      metal.caixa({ d: [u - l / 2 - 0.1, u + l / 2 + 0.1], y: [y + 1.5 - a / 2 - 0.1, y + 1.5 + a / 2 + 0.1], f: [-0.58, -0.4], cor: '#5a5e70', fundo: true });
    });
  }
  g.add(obra.pronto(m.concreto), metal.pronto(m.metal), listras.pronto(m.listras));
  g.add(erguerTorres(pista, m, semente));
  return g;
}

/** Arranha-céus dos dois lados do viaduto, cada vez mais apagados pela neblina. */
function erguerTorres(pista: Percurso, m: Materiais, semente: number): Group {
  const g = new Group();
  const s = new Sorteio(semente * 3 + 41);
  const p = new Vector3();
  const chao = new Bloco(pista);
  const blocos = { torreAzul: new Bloco(pista), torreClara: new Bloco(pista), pedra: new Bloco(pista) };
  for (const lado of [-1, 1]) {
    for (let onde = 690; onde < 1500; onde += s.entre(26, 44)) {
      for (const [de, ate, alto] of [[34, 60, 62], [85, 150, 105], [180, 330, 150]] as const) {
        if (s.chance(de === 34 ? 0.45 : 0.2)) continue;
        const u = lado * s.entre(de, ate);
        if (onde > 1395 && Math.abs(u) < 20 + alca(Math.min(onde + 20, FIM_DA_ALCA)) + 20) continue;
        pontoLargo(pista, onde, u, p);
        const [l, f, h] = [s.entre(18, 34), s.entre(18, 34), alto * s.entre(0.6, 1.5)];
        const nome = s.escolher(['torreAzul', 'torreClara', 'torreClara', 'pedra'] as const);
        const cor = s.escolher(['#ffffff', '#e4e6f2', '#d3d8ec', '#f4ece6']);
        const b = blocos[nome].noMundo(p.x, RUA - 6, p.z, pista.rumo(onde) + (s.chance(0.3) ? 0.3 : 0));
        const vao = { uv: [14, 14] as const, partes: [8, 4] as const, uvTopo: 40, topo: '#77798a' };
        b.caixa({ d: [-l / 2, l / 2], y: [0, h], f: [-f / 2, f / 2], cor, ...vao });
        if (s.chance(0.5)) b.caixa({ d: [-l * 0.32, l * 0.32], y: [h, h * 1.16], f: [-f * 0.32, f * 0.32], cor, ...vao });
        else chao.noMundo(p.x, RUA - 6 + h, p.z, 0).caixa({ d: [-3, 3], y: [0, 3.4], f: [-3, 3], cor: '#80839a' }).tubo([1, 3, 1], [1, 12, 1], 0.16, '#6a6d80', { lados: 4 });
      }
    }
  }
  for (const [nome, b] of Object.entries(blocos)) if (!b.vazio) g.add(b.pronto(m[nome as keyof typeof blocos], { projeta: false }));
  g.add(chao.pronto(m.concreto, { projeta: false }));
  return g;
}
