import { Group, Mesh, MeshLambertMaterial, PlaneGeometry } from 'three';
import { Sorteio } from '../../../motor/sorteio';
import { COLINA, CRUZAMENTO, CRUZAMENTOS, ESQUINA, LADEIRAS, MEIO_FIO, PARQUE, type Percurso, ROSQUINHA, SAIDA, SALTO } from '../percurso';
import { TRAVESSA } from '../transito';
import type { Planta } from './arvores';
import { Bloco } from './bloco';
import type { Materiais } from './materiais';
import { pintarPlaca } from './tintas';
import { asfaltar, espelhar, perfil, vaos } from './via';

const RUA = 80;
const FACHADA = 11.7;
type Estilo = 'tijolo' | 'tijoloEscuro' | 'pedra' | 'torreAzul' | 'torreClara';

/** Blocos de fachada de um trecho, um por material. */
export class Quarteirao {
  readonly paredes: Record<Estilo, Bloco>;
  readonly sacadas: Bloco;
  readonly lojas: Bloco;
  readonly remates: Bloco;

  constructor(private readonly pista: Percurso, private readonly s: Sorteio) {
    const novo = () => new Bloco(pista);
    this.paredes = { tijolo: novo(), tijoloEscuro: novo(), pedra: novo(), torreAzul: novo(), torreClara: novo() };
    this.sacadas = novo();
    this.lojas = novo();
    this.remates = novo();
  }

  /** Prédio de frente para a rua: térreo com vitrine, janelas salientes, cornija e caixa-d'água. `avanca`: metros em linha reta a partir de `onde`, para fachada que não segue a curva. */
  predio(estilo: Estilo, onde: number, lado: number, frente: number, fundo: number, altura: number, recuo = FACHADA, avanca = 0): void {
    const { pista, s } = this;
    const [y0, y1] = [pista.chao(onde + avanca - frente / 2), pista.chao(onde + avanca + frente / 2)];
    const baixo = Math.min(y0, y1) - 1.2;
    const terreo = Math.max(y0, y1) + 0.1;
    const topo = terreo + altura;
    const cor = s.escolher(['#ffffff', '#efe6e2', '#dfe0ea', '#fff2e6']);
    const comJanelas = { uv: estilo.startsWith('torre') ? ([14, 14] as const) : ([13.2, 13.2] as const), partes: estilo.startsWith('torre') ? ([8, 4] as const) : ([4, 4] as const), uvTopo: 60, topo: '#6d6c78' };
    // Todas as peças usam `d` para longe da rua e `f` ao longo dela.
    const d = (a: number, b: number): readonly [number, number] => (lado > 0 ? [a, b] : [-b, -a]);
    const f: readonly [number, number] = [avanca - frente / 2, avanca + frente / 2];
    const parede = this.paredes[estilo].em(onde, lado * recuo, 0);
    parede.caixa({ d: d(0, fundo), y: [terreo + 4.4, topo], f, cor, pe: 0.12, ...comJanelas });
    // Na ladeira, cada vitrine desce até a calçada dela.
    const vitrines = Math.max(1, Math.round(frente / 4));
    for (let i = 0; i < vitrines; i++) {
      const [f0, f1] = [f[0] + (frente * i) / vitrines, f[0] + (frente * (i + 1)) / vitrines];
      const pe = Math.max(pista.chao(onde + f0), pista.chao(onde + f1)) + 0.12;
      const k = (i + Math.floor(onde)) % 4;
      this.lojas.em(onde, lado * recuo, 0).caixa({ d: d(-0.12, fundo), y: [pe, terreo + 4.4], f: [f0, f1], recorte: [k / 4, 0, (k + 1) / 4, 1], semTopo: true });
    }
    const r = this.remates.em(onde, lado * recuo, 0);
    r.caixa({ d: d(-0.2, fundo), y: [baixo - 6, terreo], f, cor: '#67656f', semTopo: true });
    r.caixa({ d: d(-0.45, 0.3), y: [terreo + 4.2, terreo + 4.65], f, cor: '#3a4150', fundo: true });
    r.caixa({ d: d(-0.55, fundo + 0.2), y: [topo - 0.2, topo + 0.55], f: [f[0] - 0.1, f[1] + 0.1], cor: '#39404e', topo: '#5a5a66', fundo: true });
    if (estilo.startsWith('tijolo')) {
      const quantas = Math.max(1, Math.floor(frente / 7.6));
      const vao = frente / quantas;
      const ate = topo - (s.chance(0.5) ? 3.4 : 0.9);
      for (let i = 0; i < quantas; i++) {
        const c = f[0] + vao * (i + 0.5);
        this.sacadas.em(onde, lado * recuo, 0).caixa({ d: d(-1.15, 0), y: [terreo + 5, ate], f: [c - 1.9, c + 1.9], uv: [6.6, 13.2], partes: [2, 4], cor, topo: '#39404e', fundo: true });
        r.caixa({ d: d(-1.35, 0), y: [ate, ate + 0.5], f: [c - 2.1, c + 2.1], cor: '#2f3642', fundo: true }).caixa({ d: d(-1.3, 0), y: [terreo + 4.65, terreo + 5], f: [c - 2.05, c + 2.05], cor: '#2f3642', fundo: true });
      }
    }
    const k = s.valor();
    const [cd, cf] = [s.entre(3.5, fundo - 3), s.entre(f[0] + 3, f[1] - 3)];
    if (k < 0.35) {
      const [x, z] = [lado * cd, cf];
      r.tubo([x, topo + 2.2, z], [x, topo + 5, z], 1.5, '#6b4a38', { lados: 10 }).tubo([x, topo + 5, z], [x, topo + 6.1, z], 1.65, '#4a3a34', { lados: 10, ponta: 0.1 });
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) r.tubo([x + a, topo, z + b], [x + a, topo + 2.3, z + b], 0.09, '#3a3a44', { lados: 4 });
    } else if (k < 0.75) r.caixa({ d: d(cd - 1.5, cd + 1.5), y: [topo, topo + 2.2], f: [cf - 2, cf + 2], cor: '#8d8f9c' });
  }

  prontos(m: Materiais): Mesh[] {
    const lista = [...Object.entries(this.paredes), ['sacada', this.sacadas], ['loja', this.lojas], ['concreto', this.remates]] as [keyof Materiais, Bloco][];
    return lista.filter(([, b]) => !b.vazio).map(([nome, b]) => b.pronto(m[nome]));
  }
}

/** Fileira de prédios de `de` até `ate` nos dois lados, com outra mais alta atrás. */
function encher(q: Quarteirao, s: Sorteio, de: number, ate: number, altos: readonly [number, number]): void {
  for (const lado of [-1, 1]) {
    let [onde, n] = [de, s.inteiro(0, 2)];
    while (ate - onde > 9) {
      const resta = ate - onde;
      const frente = resta < 26 ? resta : s.entre(13, Math.min(21, resta - 10));
      const estilo = s.escolher(['tijolo', 'tijolo', 'tijoloEscuro', 'pedra', 'tijolo', 'torreAzul'] as const);
      // O sol entra pela direita e de trás: uma loja baixa, com um prédio médio antes dela, deixa uma faixa de luz na rua.
      const aberto = lado > 0 && altos[1] > 20 ? n % 3 : 0;
      const baixo = aberto === 2;
      n++;
      const altura = baixo ? 4.6 : s.entre(...altos);
      q.predio(estilo, onde + frente / 2, lado, frente - 0.1, 14, aberto === 1 ? Math.min(altura, 12.5) : altura);
      if (!baixo && s.chance(0.75)) q.predio(s.escolher(['torreAzul', 'torreClara', 'tijolo', 'pedra'] as const), onde + frente / 2, lado, frente, 17, s.entre(altos[0] * 1.3, altos[1] * 2), FACHADA + 24);
      onde += frente;
    }
  }
}

/** Pé das ladeiras: um paredão de tijolo de frente para quem desce, e a rua que dobra à direita. */
function erguerEsquina(pista: Percurso, s: Sorteio): Quarteirao {
  const q = new Quarteirao(pista, s);
  const saida = ESQUINA.ate + 12;
  // Altos e colados: do último salto até a curva, a rua acaba neles.
  for (const [avanca, frente, altura, estilo] of [[-1, 17, 27, 'tijolo'], [-19.5, 20, 41, 'tijolo'], [-39.5, 20, 35, 'tijolo'], [-59, 19, 44, 'tijoloEscuro']] as const) q.predio(estilo, saida, -1, frente, 16, altura, FACHADA, avanca);
  for (const [avanca, altura] of [[-28, 68], [-58, 82], [6, 56]] as const) q.predio('torreClara', saida, -1, 24, 18, altura, FACHADA + 26, avanca);
  // Os dois cantos da rua que chega.
  const chega = CRUZAMENTOS[5]! + CRUZAMENTO;
  q.predio('pedra', chega, -1, 17, 14, 18, FACHADA, 11);
  q.predio('tijolo', chega, -1, 17, 14, 25, FACHADA, 28.2);
  q.predio('tijoloEscuro', chega, 1, 13, 16, 15, FACHADA, 9);
  for (const [avanca, altura] of [[18, 13], [36, 10]] as const) q.predio('tijolo', saida, 1, 17, 13, altura, FACHADA, avanca - 9);
  return q;
}

/** Placa de curva fechada no pé do paredão, com setas para a direita. */
function setasDaEsquina(pista: Percurso, m: Materiais): Group {
  const g = new Group();
  const chapa = new Bloco(pista);
  const setas = new Bloco(pista);
  const fim = ESQUINA.ate + 12;
  for (const avanca of [-52, -42, -32, -22]) {
    const [d, f] = [-(FACHADA - 0.9), avanca];
    chapa.em(fim, 0, pista.chao(fim)).caixa({ d: [d - 0.05, d + 0.05], y: [0.7, 2.5], f: [f - 2.6, f + 2.6], cor: '#14141a', fundo: true });
    for (const p of [f - 2.1, f + 2.1]) chapa.caixa({ d: [d - 0.06, d + 0.02], y: [0, 0.8], f: [p - 0.06, p + 0.06], cor: '#6b6e7c' });
    setas.em(fim, 0, pista.chao(fim));
    for (const k of [-1.65, 0, 1.65]) {
      for (const [y0, y1] of [[1.6, 0.95], [1.6, 2.25]] as const) setas.quadro([[d + 0.07, y0, f + k + 0.62], [d + 0.07, y1, f + k - 0.1], [d + 0.07, y1, f + k - 0.62], [d + 0.07, y0, f + k + 0.1]], [1, 0, 0], '#ffd21e', [0, 0, 1, 0, 1, 1, 0, 1]);
    }
  }
  g.add(chapa.pronto(m.liso), setas.pronto(m.aceso, { projeta: false, recebe: false }));
  return g;
}

/** Rua do pouso, ladeiras até o parque e a outra margem do rio até a colina. */
export function erguerCidade(pista: Percurso, m: Materiais, semente: number, plantas: Planta[]): Group {
  const g = new Group();
  const s = new Sorteio(semente * 7 + 19);
  const beira = PARQUE + 26;
  g.add(asfaltar(pista, m.rua, { de: 1400, ate: SALTO + 2.5, passo: 25, colunas: () => vaos(-MEIO_FIO, MEIO_FIO, 2), chao: () => RUA }));
  for (const [de, ate] of [[SALTO + 2.5, LADEIRAS + 184], [LADEIRAS + 184, LADEIRAS + 368], [LADEIRAS + 368, beira], [SAIDA + 0.4, COLINA - 12]] as const) {
    g.add(asfaltar(pista, m.rua, { de, ate, passo: 1.4, colunas: () => vaos(-MEIO_FIO, MEIO_FIO, 4) }));
  }

  // Calçada e chão dos quarteirões, interrompidos em cada travessa.
  const guia = () => [[MEIO_FIO, 0], [MEIO_FIO + 0.1, 0.14], [FACHADA + 0.2, 0.16], [110, 0.16]] as const;
  const cores = ['#8d8c92', '#c2c0c2', '#7f7e86'];
  const quadras: [number, number][] = [[SALTO + 3, LADEIRAS]];
  CRUZAMENTOS.forEach((c, i) => quadras.push([c + CRUZAMENTO, CRUZAMENTOS[i + 1] ?? beira]));
  quadras.push([SAIDA + 0.5, TRAVESSA], [TRAVESSA + CRUZAMENTO, COLINA - 12]);
  for (const [de, ate] of quadras) {
    const passo = de > SAIDA ? 8 : 2;
    g.add(perfil(pista, m.calcada, { de, ate, passo, pontos: guia, cores, uv: 6 }));
    g.add(perfil(pista, m.calcada, { de, ate, passo, pontos: espelhar(guia), cores: [...cores].reverse(), uv: 6 }));
  }

  const risco = new Bloco(pista);
  const metal = new Bloco(pista);
  const luzes = new Bloco(pista);
  for (const c of [...CRUZAMENTOS, TRAVESSA]) {
    for (const lado of [-1, 1]) {
      const colunas = () => (lado > 0 ? [MEIO_FIO, MEIO_FIO + 0.12, 60, 110] : [-110, -60, -MEIO_FIO - 0.12, -MEIO_FIO]);
      g.add(asfaltar(pista, m.travessa, { de: c, ate: c + CRUZAMENTO, passo: 1.4, colunas }));
      // Faixa amarela no meio da travessa e parede de prédio no fundo dela.
      for (const k of [-0.16, 0.16]) {
        const f = CRUZAMENTO / 2 + k;
        risco.em(c, 0, pista.chao(c + f, 9) + 0.02).quadro([[lado * 13, 0, f - 0.06], [lado * 100, 0, f - 0.06], [lado * 100, 0, f + 0.06], [lado * 13, 0, f + 0.06]], [0, 1, 0], '#b8991c', [0, 0, 1, 0, 1, 1, 0, 1]);
      }
      semaforo(metal, luzes, c + (lado > 0 ? -0.9 : CRUZAMENTO + 0.9), lado);
    }
  }
  const listraFina = m.liso.clone();
  listraFina.polygonOffset = true;
  listraFina.polygonOffsetFactor = -2;
  g.add(risco.pronto(listraFina, { projeta: false }));

  // O pouso é mais aberto; as ladeiras, apertadas; perto do parque os prédios baixam.
  const trechos: [number, number, readonly [number, number]][] = [[SALTO + 40, LADEIRAS - 3, [16, 30]]];
  CRUZAMENTOS.slice(0, -1).forEach((c, i) => trechos.push([c + CRUZAMENTO + 2.6, CRUZAMENTOS[i + 1]! - 2.6, i < 3 ? [15, 33] : [12, 25]]));
  trechos.push([ROSQUINHA + 13, TRAVESSA - 2.6, [9, 20]], [TRAVESSA + CRUZAMENTO + 2.6, COLINA - 26, [8, 16]]);
  for (let i = 0; i < trechos.length; i += 2) {
    const q = new Quarteirao(pista, s);
    for (const [de, ate, altos] of trechos.slice(i, i + 2)) encher(q, s, de, ate, altos);
    g.add(...q.prontos(m));
  }
  g.add(...erguerEsquina(pista, s).prontos(m), setasDaEsquina(pista, m));
  // Fundo das travessas: uma torre de cada lado fecha a vista.
  const fundos = new Quarteirao(pista, s);
  for (const c of [...CRUZAMENTOS.slice(0, 5), TRAVESSA]) {
    for (const lado of [-1, 1]) fundos.predio(s.escolher(['tijolo', 'torreAzul', 'torreClara', 'tijolo'] as const), c + CRUZAMENTO / 2, lado, 30, 18, s.entre(24, 52), 92);
  }
  g.add(...fundos.prontos(m));

  // Árvores nas esquinas, atrás da linha por onde o carro passa.
  for (const [de, ate] of quadras) {
    for (const lado of [-1, 1]) {
      for (const z of [de + 1.6, ate - 1.6]) {
        if (z < SALTO + 30 || s.chance(0.35)) continue;
        const p = pista.ponto(z, lado * 15.5, { x: 0, y: 0, z: 0 });
        plantas.push({ especie: 'frondosa', ...p, altura: s.entre(6, 8.5) });
      }
    }
  }
  for (let z = SALTO + 14; z < SALTO + 38; z += 8) for (const lado of [-1, 1]) plantas.push({ especie: s.chance(0.5) ? 'pinheiro' : 'frondosa', ...pista.ponto(z, lado * s.entre(15, 24), { x: 0, y: 0, z: 0 }), altura: s.entre(8, 13) });

  for (let z = SAIDA + 8; z < ROSQUINHA - 9; z += 6) for (const lado of [-1, 1]) plantas.push({ especie: s.chance(0.6) ? 'frondosa' : 'moita', ...pista.ponto(z, lado * s.entre(17, 40), { x: 0, y: 0, z: 0 }), altura: s.entre(4, 7) });

  // Nome de cada travessa no poste do semáforo.
  const nomes = ['SUNSET ST', 'OCEAN AVE', 'PALM ST', 'GOLDEN ST', 'BAY ST', 'RIVER ST'];
  CRUZAMENTOS.forEach((c, i) => {
    const placa = new Mesh(new PlaneGeometry(2.2, 0.5), new MeshLambertMaterial({ map: pintarPlaca([nomes[i]!], 4.4, '#1d5a48', '#eef2f0', 64) }));
    pista.ponto(c - 0.9, 7.4, placa.position);
    placa.position.y += 5;
    placa.rotation.y = pista.rumo(c) + Math.PI;
    placa.translateZ(0.12);
    g.add(placa);
  });
  g.add(metal.pronto(m.metal), luzes.pronto(m.aceso, { projeta: false, recebe: false }));
  return g;
}

/** Poste no canto da calçada com braço sobre a rua; o farol olha para quem chega. */
function semaforo(metal: Bloco, luzes: Bloco, s: number, lado: number): void {
  const [d, para] = [lado * 11.05, lado > 0 ? -1 : 1];
  metal.em(s, 0).tubo([d, 0, 0], [d, 6.1, 0], 0.11, '#2c2f3a', { lados: 7, ponta: 0.08 }).tubo([d, 5.8, 0], [d - lado * 8.2, 6.1, 0], 0.07, '#2c2f3a', { lados: 6 });
  for (const x of [d - lado * 4.6, d - lado * 8]) {
    metal.caixa({ d: [x - 0.18, x + 0.18], y: [5.2, 6.2], f: [-0.16, 0.16], cor: '#c79a1a', fundo: true });
    for (const [y, cor] of [[5.98, '#3a1210'], [5.7, '#3a2c10'], [5.42, '#5dff8a']] as const) luzes.em(s, 0).tubo([x, y, para * 0.1], [x, y, para * 0.19], 0.1, cor, { lados: 8, tampa: true });
  }
}
