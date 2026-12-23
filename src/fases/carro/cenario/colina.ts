import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, MeshPhongMaterial, Quaternion, Vector3 } from 'three';
import { degrau, limitar, misturar } from '../../../motor/contas';
import { letra3d } from '../../../motor/menus/letras3d';
import { fractal, Sorteio } from '../../../motor/sorteio';
import { COLINA, FIM, MIRANTE, type Percurso } from '../percurso';
import type { Planta } from './arvores';
import { BAIRRO, calcarBairro, RUA_DA_CIDADE } from './bairro';
import { Bloco } from './bloco';
import type { Materiais } from './materiais';
import { pedra } from './rio';
import { asfaltar, espelhar, fixar, perfil, pontoLargo, vaos } from './via';

const BAIXO = 5;
const FERRO = '#3a4056';
/** Pé das letras, do outro lado do vale: a última curva passa de lado para elas. `giro` é para onde a encosta sobe. */
const LETREIRO = { s: MIRANTE + 66, u: -214, alto: 88, giro: -0.72, altura: 31 };

/** Lugar em relação ao letreiro: metros para trás e ao longo das letras. */
function doLetreiro(s: number, u: number): { fundo: number; aoLongo: number } {
  const [ds, du] = [s - LETREIRO.s, u - LETREIRO.u];
  const [c, k] = [Math.cos(LETREIRO.giro), Math.sin(LETREIRO.giro)];
  return { fundo: ds * c + du * k, aoLongo: du * c - ds * k };
}

/** Contra a luz, o morro do letreiro fica azul quase preto e o vale da cidade, verde-azulado. */
const MORRO = [0.13, 0.2, 0.95] as const;
const VALE = [0.34, 0.5, 0.85] as const;
const PEDRA = [1.9, 1.6, 1.75] as const;

/** 1 no morro escuro atrás e em volta do letreiro. */
function noMorro(s: number, u: number): number {
  const { fundo, aoLongo } = doLetreiro(s, u);
  return degrau(-85, -8, fundo) * (1 - degrau(210, 330, fundo)) * (1 - degrau(150, 250, Math.abs(aoLongo)));
}

/** Paredões de pedra à direita do salto; à esquerda é o morro do letreiro. */
const ROCHEDOS = [
  { s: MIRANTE + 118, u: 78, comprido: 44, largo: 32, alto: 12 },
  { s: MIRANTE + 84, u: 104, comprido: 40, largo: 40, alto: 26 },
] as const;

/** De 0 a 1: o quanto o ponto está em cima de um paredão, e a altura do topo dele acima do mirante. */
function noRochedo(s: number, u: number): { peso: number; alto: number } {
  let [peso, alto] = [0, 0];
  for (const r of ROCHEDOS) {
    const d = Math.hypot((s - r.s) / r.comprido, (u - r.u) / r.largo) + 0.22 * fractal(s / 24, u / 24, 3, 214);
    const k = 1 - degrau(0.62, 1, d);
    if (k > peso) [peso, alto] = [k, r.alto * (1 - 0.35 * limitar(d, 0, 1))];
  }
  return { peso, alto };
}

/** De que lado está o barranco: 1 é pedra à esquerda e queda à direita; -1, o contrário. */
function barranco(pista: Percurso, s: number): number {
  let soma = 0;
  for (let k = -4; k <= 4; k++) soma += pista.curva(limitar(s + k * 11, COLINA - 20, FIM - 4));
  return limitar((soma / 9) * 130, -1, 1);
}

/** Altura do terreno fora do asfalto, em metros absolutos. */
export function terreno(pista: Percurso, s: number, u: number): number {
  const a = Math.abs(u);
  const base = pista.chao(Math.min(s, MIRANTE - 1), 0);
  // Na reta final a estrada anda na crista: dos dois lados desce, e o letreiro aparece de longe.
  const lado = misturar(barranco(pista, Math.min(s, MIRANTE - 20)) * (u < 0 ? 1 : -1), -1, degrau(MIRANTE - 118, MIRANTE - 62, s));
  const beira = Math.max(0, a - 6.4);
  const solto = fractal(s / 38, u / 38, 5, 211) * 2;
  const miudo = fractal(s / 7, u / 7, 3, 212);
  const pedraria = Math.min(beira * 3.3, 15 + 8 * solto) + Math.max(0, beira - 9) * 0.34 + miudo * 1.5 * degrau(0, 3, beira);
  const queda = -Math.min(beira * 0.62, 30 + solto * 8) - Math.max(0, beira - 50) * 0.06 + miudo * 0.8 * degrau(0, 5, beira);
  let y = base - 0.12 + misturar(queda, pedraria, degrau(-0.5, 0.65, lado + solto * 0.12));
  // Longe da estrada manda a serra.
  const serra = base * 0.72 + 26 * fractal(s / 210, u / 210, 5, 213) + 12;
  y = misturar(y, serra, degrau(70, 210, a));
  // No pé da colina o terreno nasce no nível da cidade.
  y = misturar(BAIXO - 0.9, y, degrau(COLINA - 25, COLINA + 75, s) * (a < 6.4 ? 0 : 1) + (a < 6.4 ? 1 : 0));
  if (s > MIRANTE - 40) {
    const depois = s - MIRANTE;
    const corte = depois + (u > 0 ? u * 0.25 : 0) + solto * 5;
    const vale = BAIXO + 6 * Math.max(0, solto);
    if (a > 9.2) y = misturar(y, vale, degrau(-14, 30, corte - Math.max(0, 9 - a)));
    else if (depois > 0) y = misturar(base - 0.12, vale, degrau(0.4, 17, depois));
  }
  const { peso, alto } = noRochedo(s, u);
  // Debaixo da cidade a terra é rasa: quem aparece é o asfalto.
  const bairro = degrau(MIRANTE + BAIRRO.de - 24, MIRANTE + BAIRRO.de - 2, s) * degrau(BAIRRO.esquerda - 30, BAIRRO.esquerda, u);
  if (bairro) y = misturar(y, RUA_DA_CIDADE - 1.6, bairro);
  if (peso) y = misturar(y, base + alto + 5 * solto + 2 * miudo, peso);
  // O morro sobe até o pé das letras e continua atrás delas até passar do topo.
  const morro = noMorro(s, u);
  const { fundo, aoLongo } = doLetreiro(s, u);
  if (morro) y = misturar(y, LETREIRO.alto - 7 + 0.3 * Math.min(0, fundo) + 62 * degrau(26, 104, fundo) + 6 * solto * degrau(24, 50, fundo), morro);
  // Entre a estrada e as letras o chão fica abaixo da linha do olhar.
  const frente = degrau(-130, -95, fundo) * (1 - degrau(20, 26, fundo)) * (1 - degrau(150, 175, Math.abs(aoLongo)));
  if (frente) y = misturar(y, Math.min(y, LETREIRO.alto - 7 + 0.3 * Math.min(0, fundo)), frente);
  return Math.max(y, BAIXO - 1.4 + solto * 0.6 * (1 - bairro));
}

const COLUNAS = [-900, -560, -360, -250, -185, -140, -108, -84, -66, -52, -41, -32, -25, -20, -16, -13, -10.6, -8.8, -7.5, -6.6];

/** Do lado do letreiro a malha é fina: com vãos largos, um triângulo só passa por cima do pé das letras. */
const COLUNAS_DO_LETREIRO = [-900, -560, -400, -360, -336, -318, -302, -287, -273, -260, -248, -237, -226, -215, -204, -193, -182, -170, -157, -144, -132, -120, ...COLUNAS.filter(u => u >= -108)];

export function erguerColina(pista: Percurso, m: Materiais, semente: number, plantas: Planta[]): Group {
  const g = new Group();
  const s = new Sorteio(semente * 23 + 11);
  const { meia } = pista;
  g.add(asfaltar(pista, m.estrada, { de: COLINA - 12, ate: MIRANTE + 1.2, passo: 2, colunas: z => vaos(-Math.min(meia(z), 6.4) - 0.3, Math.min(meia(z), 6.4) + 0.3, 4) }));
  g.add(terra(pista, m, COLINA - 40, MIRANTE + 60, 5), terra(pista, m, MIRANTE + 60, MIRANTE + 240, 6), terra(pista, m, MIRANTE + 240, MIRANTE + 900, 16));
  // Largo do mirante, de terra batida.
  const largo = (z: number) => [[6, 0.02], [9.4, 0.03]].map(([u, h]) => [Math.min(u!, meia(z) + 0.4), h!] as const);
  for (const p of [largo, espelhar(largo)]) g.add(perfil(pista, m.mato, { de: MIRANTE - 42, ate: MIRANTE + 1.2, passo: 3, pontos: p, cores: ['#c9a878'], uv: 9 }));

  // Guarda-corpo do lado da queda; no fim ele está quebrado, bem onde o carro salta.
  const lata = new Bloco(pista);
  const metal = new Bloco(pista);
  const precisa = (z: number, lado: number) => barranco(pista, z) * -lado < 0.35 && z < MIRANTE - 6;
  for (const lado of [-1, 1]) {
    for (let z = COLINA + 36; z < MIRANTE - 6; z += 4) {
      if (!precisa(z, lado) && !precisa(z + 4, lado)) continue;
      const d = lado * (meia(z) + 0.28);
      const d1 = lado * (meia(z + 4) + 0.28);
      const h = pista.chao(z + 4, d1) - pista.chao(z, d);
      metal.em(z, d).caixa({ d: lado > 0 ? [0.1, 0.24] : [-0.24, -0.1], y: [-0.8, 0.88], f: [-0.08, 0.08], cor: '#8c8f9c' });
      // Chapa em W: quatro tiras que dão o vinco.
      const contorno = [[0.12, 0.36], [0, 0.45], [0.1, 0.55], [0.1, 0.61], [0, 0.71], [0.12, 0.8]] as const;
      const p = pista.ponto(z, d, new Vector3());
      const q = pista.ponto(z + 4, d1, new Vector3());
      const comprimento = Math.hypot(q.x - p.x, q.z - p.z);
      lata.noMundo(p.x, p.y, p.z, Math.atan2(q.x - p.x, q.z - p.z));
      for (let i = 1; i < contorno.length; i++) {
        const [[x0, y0], [x1, y1]] = [contorno[i - 1]!, contorno[i]!];
        lata.quadro([[lado * x0, y0, 0], [lado * x0, y0 + h, comprimento], [lado * x1, y1 + h, comprimento], [lado * x1, y1, 0]], [-lado, y1 > y0 && i % 2 ? 0.6 : -0.6, 0], '#c3c6d2', [0, 0, 1, 0, 1, 1, 0, 1]);
        lata.quadro([[lado * (x0 + 0.03), y0, 0], [lado * (x0 + 0.03), y0 + h, comprimento], [lado * (x1 + 0.03), y1 + h, comprimento], [lado * (x1 + 0.03), y1, 0]], [lado, 0.2, 0], '#8b8fa0', [0, 0, 1, 0, 1, 1, 0, 1]);
      }
    }
    // Pontas retorcidas da abertura.
    metal.em(MIRANTE - 5, lado * 9.1).tubo([0, 0.6, 0], [lado * 0.8, 0.5, 2.4], 0.09, '#c3c6d2').tubo([lado * 0.8, 0.5, 2.4], [lado * 1.9, 0.05, 3.6], 0.09, '#c3c6d2');
    for (let k = 0; k < 4; k++) metal.em(MIRANTE + 0.2, lado * (4.4 + k * 1.5)).caixa({ d: [-0.09, 0.09], y: [-0.6, 0.95], f: [-0.09, 0.09], cor: '#7a5a3c' });
    metal.em(MIRANTE + 0.2, 0).tubo([lado * 4.2, 0.8, 0], [lado * 9.2, 0.8, 0], 0.08, '#8a6844').tubo([lado * 4.2, 0.45, 0], [lado * 9.2, 0.45, 0], 0.08, '#8a6844');
  }
  g.add(lata.pronto(new MeshPhongMaterial({ vertexColors: true, specular: '#c8ccda', shininess: 50 })), metal.pronto(m.metal));

  semear(pista, s, m, g, plantas);
  g.add(letreiro(pista), metropole(pista, m, s), calcarBairro(pista, m, s, plantas));
  return g;
}

/** Malha do terreno: rocha onde é íngreme, mato onde é plano. */
function terra(pista: Percurso, m: Materiais, de: number, ate: number, passo: number): Mesh {
  const us = [...COLUNAS_DO_LETREIRO, ...COLUNAS.map(u => -u).reverse()];
  const meio = COLUNAS_DO_LETREIRO.length;
  if (de >= MIRANTE) us.splice(meio, 0, -3.5, 0, 3.5);
  else us.splice(meio, 0, -5.6, 5.6);
  const n = Math.ceil((ate - de) / passo);
  const [pos, idx, morros, vales, pedras] = [[], [], [], [], []] as [number[], number[], number[], number[], number[]];
  const p = new Vector3();
  for (let i = 0; i <= n; i++) {
    const z = de + ((ate - de) * i) / n;
    for (const u of us) {
      pontoLargo(pista, z, u, p);
      const dentro = de < MIRANTE && Math.abs(u) < 6 && z < MIRANTE + 1;
      pos.push(p.x, dentro ? pista.chao(z, u) - 0.25 : terreno(pista, z, u), p.z);
      morros.push(noMorro(z, u));
      pedras.push(noRochedo(z, u).peso);
      vales.push(degrau(MIRANTE + 6, MIRANTE + 50, z));
    }
  }
  const c = us.length;
  for (let i = 0; i < n; i++) for (let j = 0; j < c - 1; j++) idx.push(i * c + j, i * c + j + 1, (i + 1) * c + j, i * c + j + 1, (i + 1) * c + j + 1, (i + 1) * c + j);
  const bruta = new BufferGeometry();
  bruta.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  bruta.setIndex(idx);
  bruta.computeVertexNormals();
  const normais = bruta.attributes['normal']!;
  // Textura pelos três eixos: na parede a rocha não estica.
  const [uv, cores, peso] = [new Float32Array((pos.length / 3) * 2), new Float32Array(pos.length), new Float32Array(pos.length / 3)];
  for (let i = 0; i < pos.length / 3; i++) {
    const [x, z] = [pos[i * 3]!, pos[i * 3 + 2]!];
    const k = 0.86 + 0.5 * fractal(x / 30, z / 30, 3, 221);
    const [morro, vale] = [morros[i]!, vales[i]!];
    cores.set([0, 1, 2].map(j => k * misturar(misturar(misturar(1, VALE[j]!, vale), PEDRA[j]!, pedras[i]!), MORRO[j]!, morro)), i * 3);
    uv.set([x / 9, z / 9], i * 2);
    peso[i] = 1 - degrau(0.62, 0.84, normais.getY(i) + 0.12 * fractal(x / 9, z / 9, 2, 222));
  }
  bruta.setAttribute('uv', new BufferAttribute(uv, 2));
  bruta.setAttribute('color', new BufferAttribute(cores, 3));
  bruta.setAttribute('rocha', new BufferAttribute(peso, 1));
  const malha = fixar(new Mesh(bruta, materialDaTerra(m)), true);
  malha.name = 'terra';
  return malha;
}

const doTerreno = new WeakMap<Materiais, Materiais['mato']>();
function materialDaTerra(m: Materiais): Materiais['mato'] {
  const pronto = doTerreno.get(m);
  if (pronto) return pronto;
  const material = m.mato.clone();
  const pedraria = m.rocha.map!;
  material.userData['texturas'] = [pedraria];
  material.onBeforeCompile = shader => {
    shader.uniforms['mapaDaRocha'] = { value: pedraria };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float rocha;\nvarying float vRocha;\nvarying vec3 vOnde;\nvarying vec3 vFace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRocha = rocha;\nvOnde = position;\nvFace = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D mapaDaRocha;\nvarying float vRocha;\nvarying vec3 vOnde;\nvarying vec3 vFace;')
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        {
          vec3 f = pow(abs(normalize(vFace)), vec3(4.0));
          f /= f.x + f.y + f.z;
          vec3 pe = texture2D(mapaDaRocha, vOnde.zy / 13.0).rgb * f.x + texture2D(mapaDaRocha, vOnde.xz / 13.0).rgb * f.y + texture2D(mapaDaRocha, vOnde.xy / 13.0).rgb * f.z;
          // Outra escala por cima apaga o desenho repetido nas paredes grandes.
          vec3 maior = texture2D(mapaDaRocha, vOnde.zy / 57.0 + 0.3).rgb * f.x + texture2D(mapaDaRocha, vOnde.xz / 57.0).rgb * f.y + texture2D(mapaDaRocha, vOnde.xy / 57.0 + 0.3).rgb * f.z;
          pe = mix(pe, maior, 0.42) * (0.55 + 1.2 * maior.g);
          float largo = texture2D(map, vMapUv * 0.11).g;
          float serra = texture2D(map, vMapUv * 0.021 + 0.4).g;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.34, 0.17) * (0.7 + 0.8 * diffuseColor.g), 0.45);
          diffuseColor.rgb *= (0.5 + 1.2 * largo) * (0.55 + 1.2 * serra);
          // A borda entre mato e pedra segue o desenho da pedra, não a malha.
          float k = smoothstep(0.38, 0.62, vRocha + (pe.r - 0.4) * 0.7);
          diffuseColor.rgb = mix(diffuseColor.rgb, pe, k);
        }`);
  };
  material.customProgramCacheKey = () => 'terra-da-colina';
  doTerreno.set(m, material);
  return material;
}

const naFrenteDasLetras = (s: number, u: number) => {
  const { fundo, aoLongo } = doLetreiro(s, u);
  return fundo > -130 && fundo < 30 && Math.abs(aoLongo) < 165;
};

/** Pinheiros, moitas e pedras soltas, longe do asfalto. */
function semear(pista: Percurso, s: Sorteio, m: Materiais, g: Group, plantas: Planta[]): void {
  const p = new Vector3();
  const rochas = new Bloco(pista);
  const [q, mat] = [new Quaternion(), new Matrix4()];
  const formas = [pedra(7), pedra(8), pedra(9)];
  for (let i = 0; i < 1900; i++) {
    const z = s.entre(COLINA + 6, MIRANTE + 420);
    const lado = s.chance(0.5) ? 1 : -1;
    const u = lado * (8.5 + s.valor() ** 2.1 * 190);
    if (z > MIRANTE - 25 && Math.abs(u) < 24) continue;
    // Limpo na frente do letreiro e no vale da cidade.
    if ((z > MIRANTE + 20 && u > -70) || naFrenteDasLetras(z, u) || noMorro(z, u) > 0.3) continue;
    const y = terreno(pista, z, u);
    const inclina = Math.abs(terreno(pista, z, u + 1.5) - y) / 1.5;
    pontoLargo(pista, z, u, p);
    const k = s.valor();
    if (inclina > 1.5) continue;
    // Do lado do vale, na última curva, nada alto tapa o letreiro.
    const baixa = u < 0 && z > MIRANTE - 230;
    if (Math.abs(u) < 11 && k < 0.6) {
      if (k < 0.32) plantas.push({ especie: 'moita', x: p.x, y: y - 0.1, z: p.z, altura: s.entre(0.7, 1.5) });
      continue;
    }
    if (baixa && k < 0.72) plantas.push({ especie: 'moita', x: p.x, y: y - 0.1, z: p.z, altura: s.entre(0.8, 1.8) });
    else if (k < 0.62) plantas.push({ especie: 'pinheiro', x: p.x, y: y - 0.3, z: p.z, altura: s.entre(7, 15) });
    else if (k < 0.72) plantas.push({ especie: 'frondosa', x: p.x, y: y - 0.2, z: p.z, altura: s.entre(5, 9) });
    else if (k < 0.93) plantas.push({ especie: 'moita', x: p.x, y: y - 0.1, z: p.z, altura: s.entre(0.9, 2.4) });
    else {
      const t = s.entre(0.8, 2.6);
      if (Math.abs(u) - t * 1.3 < 7.4) continue;
      q.set(s.valor(), s.valor(), s.valor(), s.valor()).normalize();
      rochas.malha(formas[i % 3]!, s.escolher(['#ffffff', '#d8cfc4', '#c4b8ac']), mat.compose(p.setY(y + t * 0.1), q, new Vector3(t * 1.2, t, t)));
    }
  }
  for (const r of ROCHEDOS) {
    for (let i = 0; i < 46; i++) {
      const [z, u] = [r.s + s.entre(-1, 1) * r.comprido, r.u + s.entre(-1, 1) * r.largo];
      // Só onde dá pé: na parede a árvore ficaria pendurada.
      const y = terreno(pista, z, u);
      if (noRochedo(z, u).peso < 0.15 || Math.abs(terreno(pista, z, u + 3) - y) + Math.abs(terreno(pista, z + 3, u) - y) > 5) continue;
      pontoLargo(pista, z, u, p);
      plantas.push({ especie: 'pinheiro', x: p.x, y: y - 1.2, z: p.z, altura: s.entre(7, 13) });
    }
  }
  // Mata fechada no morro do letreiro.
  const [c, k] = [Math.cos(LETREIRO.giro), Math.sin(LETREIRO.giro)];
  for (let i = 0; i < 760; i++) {
    const fundo = s.entre(30, 118);
    const aoLongo = s.entre(-190, 190);
    const z = LETREIRO.s + fundo * c - aoLongo * k;
    const u = LETREIRO.u + fundo * k + aoLongo * c;
    if (u > -40) continue;
    pontoLargo(pista, z, u, p);
    plantas.push({ especie: s.chance(0.8) ? 'pinheiro' : 'frondosa', x: p.x, y: terreno(pista, z, u) - 0.6, z: p.z, altura: s.entre(9, 19), escura: true });
  }
  for (const planta of plantas) if (planta.especie === 'moita') planta.altura = Math.min(planta.altura, 2.6);
  g.add(rochas.pronto(m.rocha));
}

/** CALIFORNIA em letras altas de chapa, cinza-azuladas contra a luz, com a estrutura que as segura por trás. */
function letreiro(pista: Percurso): Mesh {
  const b = new Bloco(pista);
  const { altura } = LETREIRO;
  const letras = [...'CALIFORNIA'].map(l => letra3d(l)!);
  const espaco = 6.4;
  const total = letras.reduce((t, l) => t + l.largura * altura + espaco, -espaco);
  const p = new Vector3();
  const centro = pontoLargo(pista, LETREIRO.s, LETREIRO.u, new Vector3());
  // De frente para quem entra na última curva.
  const olho = pista.ponto(MIRANTE - 150, 0, new Vector3());
  const rumo = Math.atan2(olho.x - centro.x, olho.z - centro.z);
  const direita = new Vector3(Math.cos(rumo), 0, -Math.sin(rumo));
  const [q, mat, e] = [new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rumo), new Matrix4(), new Vector3()];
  let x = -total / 2;
  const s = new Sorteio(9);
  const pes: Vector3[] = [];
  for (const { geometria, largura } of letras) {
    const l = largura * altura;
    p.copy(centro).addScaledVector(direita, x + l / 2);
    p.y = LETREIRO.alto + s.entre(-0.8, 0.8);
    // A letra nasce com o centro no zero.
    b.malha(geometria, '#a3abbd', mat.compose(e.copy(p).setY(p.y + altura / 2), q, new Vector3(altura, altura, 5)));
    geometria.computeBoundingBox();
    const { min, max } = geometria.boundingBox!;
    for (const d of [min.x, (min.x + max.x) / 2, max.x]) pes.push(new Vector3(d, min.y, 0).applyMatrix4(mat));
    b.noMundo(p.x, p.y, p.z, rumo);
    // Postes, travessas e escoras: aparecem embaixo das letras e pelos vãos delas.
    for (const d of [-l * 0.36, l * 0.36]) b.tubo([d, altura * 0.92, -1.6], [d, -12, -1.6], 0.34, FERRO, { lados: 5 }).tubo([d, altura * 0.72, -1.6], [d, -9, -13], 0.28, FERRO, { lados: 5 });
    for (const y of [0.12, 0.5, 0.88]) b.tubo([-l / 2 - espaco / 2, altura * y, -1.6], [l / 2 + espaco / 2, altura * y, -1.6], 0.24, FERRO, { lados: 5 });
    b.tubo([-l * 0.36, altura * 0.12, -1.6], [l * 0.36, altura * 0.5, -1.6], 0.2, FERRO, { lados: 5 }).tubo([l * 0.36, altura * 0.5, -1.6], [-l * 0.36, altura * 0.88, -1.6], 0.2, FERRO, { lados: 5 });
    x += l + espaco;
    geometria.dispose();
  }
  const malha = b.pronto(new MeshPhongMaterial({ vertexColors: true, emissive: '#6a7490', specular: '#222222' }), { projeta: false, recebe: false });
  malha.name = 'letreiro';
  malha.userData['pes'] = pes;
  return malha;
}

/** Uma torre da cidade do fim: parede, vãos e andares em metros. */
interface Estilo {
  material: 'fachadaClara' | 'fachadaDeObra' | 'fachadaDeVidro';
  cores: readonly string[];
  vao: readonly [number, number];
}
const ESTILOS: readonly Estilo[] = [
  { material: 'fachadaClara', cores: ['#b4b8dc', '#a4acd6', '#c4c2de', '#989fcc'], vao: [32, 32] },
  { material: 'fachadaClara', cores: ['#c8c4d8', '#aab0d0'], vao: [26, 30] },
  { material: 'fachadaDeObra', cores: ['#ffffff', '#ecd6cc'], vao: [34, 32] },
  { material: 'fachadaDeVidro', cores: ['#8fa8ee', '#a2b6f2', '#7f96e0'], vao: [24, 30] },
];
/** Torres redondas com o vão da cidade no meio, na mira de quem salta. */
const REDONDAS = [[MIRANTE + 290, 6, 168, 19], [MIRANTE + 470, 150, 140, 17]] as const;

/** A cidade ao pé do mirante: torres com janela, uma delas redonda, e guindastes verdes. */
function metropole(pista: Percurso, m: Materiais, s: Sorteio): Group {
  const g = new Group();
  const torres = { fachadaClara: new Bloco(pista), fachadaDeObra: new Bloco(pista), fachadaDeVidro: new Bloco(pista) };
  const topos = new Bloco(pista);
  const ferro = new Bloco(pista);
  const lojas = new Bloco(pista);
  const p = new Vector3();
  const erguer = (z: number, u: number, l: number, f: number, h: number, estilo: Estilo, giro: number) => {
    pontoLargo(pista, z, u, p);
    const cor = s.escolher(estilo.cores);
    const caixa = { cor, uv: estilo.vao, partes: [8, 8] as const, semTopo: true };
    const rumo = pista.rumo(MIRANTE) + giro;
    const [b, t] = [torres[estilo.material].noMundo(p.x, BAIXO - 4, p.z, rumo), topos.noMundo(p.x, BAIXO - 4, p.z, rumo)];
    b.caixa({ d: [-l / 2, l / 2], y: [0, h], f: [-f / 2, f / 2], ...caixa });
    // Térreo de lojas com marquise: a torre nasce na calçada, e não no chão batido.
    const [pe, laje] = [RUA_DA_CIDADE - BAIXO + 4.3, RUA_DA_CIDADE - BAIXO + 9.6];
    const largo = Math.round(Math.max(l, f) / 5);
    lojas.noMundo(p.x, BAIXO - 4, p.z, rumo).caixa({ d: [-l / 2 - 0.7, l / 2 + 0.7], y: [pe, laje], f: [-f / 2 - 0.7, f / 2 + 0.7], cor: '#b8bcdc', recorte: [0, 0, largo / 4, 1], semTopo: true });
    t.caixa({ d: [-l / 2 - 1.6, l / 2 + 1.6], y: [laje, laje + 0.8], f: [-f / 2 - 1.6, f / 2 + 1.6], cor: '#4a5078', topo: '#8a90b4', fundo: true });
    const beiral = estilo.material === 'fachadaDeObra' ? '#8a5c4a' : '#c9cce4';
    t.caixa({ d: [-l / 2 - 0.5, l / 2 + 0.5], y: [h, h + 1.8], f: [-f / 2 - 0.5, f / 2 + 0.5], cor: beiral, topo: '#7f86ac', fundo: true });
    if (estilo.material === 'fachadaDeObra') {
      // Pilares do andar que ainda não fechou.
      for (let d = -l / 2 + 1; d < l / 2; d += 5) for (const a of [-f / 2 + 1, f / 2 - 1]) t.caixa({ d: [d - 0.4, d + 0.4], y: [h + 1.8, h + 5.5], f: [a - 0.4, a + 0.4], cor: '#94634e' });
    } else if (s.chance(0.55)) {
      const alto = h + s.entre(8, 22);
      b.caixa({ d: [-l * 0.32, l * 0.32], y: [h + 1.8, alto], f: [-f * 0.32, f * 0.32], ...caixa });
      t.caixa({ d: [-l * 0.32, l * 0.32], y: [alto, alto + 1.2], f: [-f * 0.32, f * 0.32], cor: beiral, topo: '#7f86ac' });
      if (s.chance(0.4)) t.tubo([0, alto, 0], [0, alto + s.entre(12, 26), 0], 0.5, '#8088b0', { ponta: 0.12, lados: 5 });
    } else {
      // Casa de máquinas e caixas de ar no topo.
      t.caixa({ d: [-l * 0.3, l * 0.1], y: [h + 1.8, h + 6], f: [-f * 0.25, f * 0.2], cor: '#a5a9c8' }).caixa({ d: [l * 0.18, l * 0.36], y: [h + 1.8, h + 4], f: [-f * 0.2, f * 0.1], cor: '#8b90b4' });
    }
  };
  // As da frente têm lugar certo: moldam o que se vê do salto.
  const [clara, , obra, espelhada] = ESTILOS as [Estilo, Estilo, Estilo, Estilo];
  erguer(MIRANTE + 250, 78, 58, 30, 74, obra, 0.18);
  erguer(MIRANTE + 262, -56, 34, 34, 104, clara, -0.12);
  erguer(MIRANTE + 340, -28, 30, 30, 146, espelhada, 0.1);
  erguer(MIRANTE + 356, 58, 30, 34, 128, clara, 0.3);
  const longeDas = (z: number, u: number) => [...REDONDAS, [MIRANTE + 250, 78, 0, 32], [MIRANTE + 262, -56, 0, 22], [MIRANTE + 340, -28, 0, 20], [MIRANTE + 356, 58, 0, 21]].every(([a, b, , r]) => Math.hypot(z - a!, u - b!) > r! + 22);
  for (let i = 0; i < 130; i++) {
    const longe = s.valor();
    const z = MIRANTE + 255 + longe * 560;
    const u = s.entre(-100, 420) + longe * 30;
    const [l, f] = [s.entre(20, 38), s.entre(20, 36)];
    const h = s.entre(28, 70) + 95 * Math.max(0, 1 - Math.abs(u - 60) / 220) * s.valor();
    const estilo = s.escolher(ESTILOS);
    if (longeDas(z, u)) erguer(z, u, l, f, h, estilo, s.entre(-0.3, 0.3));
  }
  const redondas = new Bloco(pista);
  for (const [z, u, h, r] of REDONDAS) {
    pontoLargo(pista, z, u, p);
    redondas.noMundo(p.x, 0, p.z, 0).tubo([0, 0, 0], [0, h, 0], r, '#ffffff', { lados: 40, voltas: [4, h / 32] });
    lojas.noMundo(p.x, 0, p.z, 0).tubo([0, RUA_DA_CIDADE, 0], [0, RUA_DA_CIDADE + 5.6, 0], r + 0.8, '#b8bcdc', { lados: 40, voltas: [6, 1] });
    topos.noMundo(p.x, 0, p.z, 0).tubo([0, RUA_DA_CIDADE + 5.6, 0], [0, RUA_DA_CIDADE + 6.5, 0], r + 2, '#4a5078', { lados: 40, tampa: true }).tubo([0, h, 0], [0, h + 2.4, 0], r + 0.7, '#dfe2f0', { lados: 40, tampa: true }).tubo([0, h + 2.4, 0], [0, h + 9, 0], r * 0.62, '#b9bfdc', { lados: 28, tampa: true });
  }
  for (const [z, u, h, giro] of [[MIRANTE + 205, 46, 112, -1.2], [MIRANTE + 260, -58, 126, 1.3], [MIRANTE + 330, 120, 150, 1.9]] as const) {
    pontoLargo(pista, z, u, p);
    ferro.noMundo(p.x, 0, p.z, giro);
    const cor = '#74c04a';
    // Sapata de concreto e os contrapesos em volta do mastro.
    topos.noMundo(p.x, RUA_DA_CIDADE, p.z, giro).caixa({ d: [-3.4, 3.4], y: [-0.5, 1.5], f: [-3.4, 3.4], cor: '#8f93ac', topo: '#c4c8da' }).caixa({ d: [-2, 2], y: [1.5, 2.9], f: [-2, 2], cor: '#7a7f9a', topo: '#b0b4ca' });
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) ferro.tubo([a, 0, b], [a, h, b], 0.22, cor, { lados: 4 });
    for (let y = 0; y < h; y += 4) for (const [a, b, c, d] of [[-1, -1, 1, -1], [1, 1, -1, 1], [-1, 1, -1, -1], [1, -1, 1, 1]] as const) ferro.tubo([a, y, b], [c, y + 4, d], 0.12, cor, { lados: 4 });
    ferro.caixa({ d: [-1.4, 1.4], y: [h, h + 2.6], f: [-1.4, 1.4], cor }).tubo([0, h + 2, 0], [0, h + 11, 0], 0.3, cor, { lados: 4 });
    for (const [a, h0] of [[-0.8, 2], [0.8, 2], [0, 4]] as const) ferro.tubo([a, h + h0, -14], [a, h + h0, 44], 0.2, cor, { lados: 4 });
    for (let f = -14; f < 44; f += 3) ferro.tubo([-0.8, h + 2, f], [0, h + 4, f + 1.5], 0.1, cor, { lados: 4 }).tubo([0.8, h + 2, f + 3], [0, h + 4, f + 1.5], 0.1, cor, { lados: 4 });
    ferro.tubo([0, h + 11, 0], [0, h + 4, 36], 0.09, cor, { lados: 4 }).tubo([0, h + 11, 0], [0, h + 4, -13], 0.09, cor, { lados: 4 }).caixa({ d: [-1.2, 1.2], y: [h - 0.4, h + 1.8], f: [-14, -10], cor: '#8b8f9a' });
  }
  const longe = { projeta: false, recebe: false };
  for (const [nome, b] of Object.entries(torres)) g.add(b.pronto(m[nome as Estilo['material']], longe));
  g.add(redondas.pronto(m.fachadaRedonda, longe), topos.pronto(m.liso, longe), lojas.pronto(m.loja, longe), ferro.pronto(m.aceso, { projeta: false, recebe: false }));
  return g;
}
