import { BoxGeometry, BufferAttribute, Color, Group, type Material, Mesh, PlaneGeometry, Vector3 } from 'three';
import { degrau, misturar } from '../../motor/contas';
import { existeModelo } from '../../motor/modelos';
import { fractal } from '../../motor/sorteio';
import { SEM_TELA } from '../calcada/gente';
import { abrirKit, Montagem, type Pecas } from '../calcada/kit';
import { FOCOS } from './luzes';
import { ARCADA, BARRIL, CANCELA, COLUNAS, type IdSala, type Lugar, type Mapa, PORTAS, type Sala, salaEm, SALAS, TAPADEIRAS, trechos } from './mapa';
import { vestirEstudio } from './materiais';
import { ALTO_DO_LASER, GRADE_ABERTA, type Mecanismos } from './mecanismos';

const MEIA_VOLTA = Math.PI;
const QUARTO = Math.PI / 2;
/** Altura das portas dos cenários e do teto preto do galpão. */
const PORTA = 4.1;
const TETO = 10;
const GROSSURA = 0.28;
const PRETO = '#101014';

/** O que é parede, piso ou luz não faz sombra; o resto faz. */
const SEM_SOMBRA = new Set(['luz', 'placa_luz', 'halo', 'noite', 'raio', 'vidro', 'janela', 'jato']);

/** Tudo o que se vê no estúdio, fora a gente: um grupo por cenário, e as peças que se mexem. */
export class Estudio {
  readonly raiz = new Group();
  readonly #salas = Object.fromEntries((Object.keys(SALAS) as IdSala[]).map(id => [id, new Group()])) as Record<IdSala, Group>;
  #pecas: Pecas = new Map();
  #materiais = new Map<string, Material>();
  readonly #grades: Group[] = [];
  readonly #vaivens: Group[] = [];
  readonly #barris: Group[] = [];
  readonly #raios: { nucleo: Mesh; halo: Mesh }[] = [];
  /** Tiro de mentira da batalha pendurada no teto. */
  #tiro: Group | null = null;
  #apagaTiro = 0;
  #telhado: Mesh[] = [];
  readonly #naves: Group[] = [];

  async carregar(mapa: Mapa, mecanismos: Mecanismos): Promise<void> {
    this.raiz.add(...Object.values(this.#salas));
    if (SEM_TELA || !existeModelo('calcada/kit.glb') || !existeModelo('estudio/kit.glb')) return;
    const [rua, estudio] = await Promise.all([abrirKit('calcada/kit.glb'), abrirKit('estudio/kit.glb')]);
    this.#pecas = new Map([...rua.pecas, ...estudio.pecas]);
    this.#materiais = vestirEstudio(rua.materiais, estudio.materiais);
    this.#montar('patio', mapa.lugares, m => this.#patio(m), m => this.#enfeitarPatio(m));
    this.#montar('espaco', mapa.lugares, m => this.#espaco(m), m => this.#enfeitarEspaco(m));
    this.#montar('cozinha', mapa.lugares, m => this.#cozinha(m), m => this.#enfeitarCozinha(m));
    this.#montar('castelo', mapa.lugares, m => this.#castelo(m), m => this.#enfeitarCastelo(m));
    this.#montar('atelie', mapa.lugares, m => this.#atelie(m), m => this.#enfeitarAtelie(m));
    this.#mover(mecanismos);
  }

  /** Só o cenário da vez e os vizinhos de porta entram no desenho. */
  mostrar(sala: IdSala): void {
    for (const [id, grupo] of Object.entries(this.#salas)) {
      grupo.visible = id === sala || PORTAS.some(p => (p.de === sala && p.para === id) || (p.para === sala && p.de === id));
    }
    // Da rua, o telhado do primeiro cenário segura o sol; lá dentro, os refletores ficam por baixo dele.
    for (const malha of this.#telhado) malha.castShadow = sala === 'patio';
  }

  /** Onde está a nave que cruza o cenário do espaço. */
  get nave(): Vector3 | null {
    return this.#naves[0]?.position ?? null;
  }

  desenhar(m: Mecanismos, alfa: number, tempo: number): void {
    for (const [i, g] of this.#grades.entries()) g.position.y = m.grades[i]!.aberta * GRADE_ABERTA + 0.02;
    for (const [i, g] of this.#vaivens.entries()) {
      const v = m.vaivens[i]!;
      g.position.set(v.antesX + (v.x - v.antesX) * alfa, 0, v.antesZ + (v.z - v.antesZ) * alfa);
      if (v.peca === 'nave') g.position.y = Math.sin(tempo * 1.7) * 0.05;
    }
    for (const [i, g] of this.#barris.entries()) {
      const b = m.barris[i]!;
      const x = b.antes + (b.x - b.antes) * alfa;
      g.visible = b.x > BARRIL.ate;
      g.position.set(x, BARRIL.raio, b.z);
      g.rotation.z = -x / BARRIL.raio;
    }
    if (this.#tiro && tempo > this.#apagaTiro) this.#tiro.visible = false;
    for (const [i, { nucleo, halo }] of this.#raios.entries()) {
      const l = m.lasers[i]!;
      // Pisca fraco antes de acender: dá tempo de parar.
      const aviso = l.falta < 0.55 && Math.floor(l.falta * 14) % 2 === 0;
      nucleo.visible = l.ligado;
      halo.visible = l.ligado || aviso;
      halo.scale.y = l.ligado ? 1 + 0.16 * Math.sin(tempo * 40 + i) : 0.3;
    }
  }

  /** Risca um raio no ar entre dois pontos, por um instante. */
  atirar(de: Vector3, ate: Vector3, agora: number): void {
    if (!this.#tiro) return;
    this.#tiro.position.lerpVectors(de, ate, 0.5);
    this.#tiro.scale.z = de.distanceTo(ate);
    this.#tiro.lookAt(ate);
    this.#tiro.visible = true;
    this.#apagaTiro = agora + 0.32;
  }

  // ---------------------------------------------------------------- montagem

  #montar(sala: IdSala, lugares: readonly Lugar[], casca: (m: Montagem) => void, enfeite: (m: Montagem) => void): void {
    const grupo = this.#salas[sala];
    const paredes = new Montagem(this.#pecas);
    casca(paredes);
    for (const malha of paredes.fundir(this.#materiais)) {
      malha.receiveShadow = !SEM_SOMBRA.has(malha.name);
      if (sala === 'patio') malha.castShadow = malha.name === 'chapa';
      if (sala === 'espaco') this.#telhado.push(malha);
      grupo.add(malha);
    }
    const moveis = new Montagem(this.#pecas);
    for (const l of lugares) if (l.sala === sala) moveis.por(l.peca, l.x, l.y ?? 0, l.z, l.giro, l.escala, l.tinta);
    enfeite(moveis);
    for (const malha of moveis.fundir(this.#materiais)) {
      malha.castShadow = malha.receiveShadow = !SEM_SOMBRA.has(malha.name);
      grupo.add(malha);
    }
  }

  #molde(nome: string, sala: IdSala): Group {
    const g = new Group();
    for (const malha of new Montagem(this.#pecas, 1e6).por(nome, 0, 0, 0).fundir(this.#materiais)) {
      malha.castShadow = malha.receiveShadow = !SEM_SOMBRA.has(malha.name);
      g.add(malha);
    }
    this.#salas[sala].add(g);
    return g;
  }

  #mover(m: Mecanismos): void {
    for (const { x, z } of m.grades) {
      const g = this.#molde('grade', 'castelo');
      g.position.set(x, 0, z);
      this.#grades.push(g);
    }
    for (const v of m.vaivens) {
      const g = this.#molde(v.peca, v.sala);
      this.#vaivens.push(g);
      if (v.peca === 'nave') this.#naves.push(g);
    }
    for (const _ of m.barris) this.#barris.push(this.#molde('barril', 'castelo'));
    for (const l of m.lasers) {
      const largura = l.z1 - l.z0;
      const nucleo = new Mesh(new BoxGeometry(0.035, 0.035, largura), this.#materiais.get('raio'));
      const plano = new PlaneGeometry(largura, 0.62);
      pintar(plano, '#ff2a1c');
      esticarHalo(plano);
      const halo = new Mesh(plano, this.#materiais.get('halo'));
      halo.rotation.y = QUARTO;
      nucleo.position.set(l.x, ALTO_DO_LASER, (l.z0 + l.z1) / 2);
      halo.position.copy(nucleo.position);
      halo.renderOrder = 3;
      this.#salas.espaco.add(nucleo, halo);
      this.#raios.push({ nucleo, halo });
    }
    this.#tiro = new Group();
    this.#tiro.visible = false;
    this.#tiro.add(new Mesh(new BoxGeometry(0.07, 0.07, 1), this.#materiais.get('raio')));
    for (const deitado of [false, true]) {
      const plano = new PlaneGeometry(1, 0.9);
      pintar(plano, '#ff2a1c');
      esticarHalo(plano);
      const halo = new Mesh(plano, this.#materiais.get('halo'));
      halo.rotation.set(deitado ? QUARTO : 0, deitado ? 0 : QUARTO, deitado ? QUARTO : 0);
      this.#tiro.add(halo);
    }
    this.#salas.espaco.add(this.#tiro);
  }

  /** Clarão pintado numa parede: `normal` diz para onde ela olha. */
  #halo(sala: IdSala, x: number, y: number, z: number, lado: number, cor: string, giro: number): void {
    const plano = new PlaneGeometry(lado, lado);
    pintar(plano, cor);
    const m = new Mesh(plano, this.#materiais.get('halo'));
    m.position.set(x, y, z);
    m.rotation.y = giro;
    m.renderOrder = 2;
    this.#salas[sala].add(m);
  }

  // ---------------------------------------------------------------- paredes e piso

  #paredes(m: Montagem, sala: Sala, material: string, cor: string, repete: number | readonly [number, number], rodape?: string): void {
    const parede = (t: ReturnType<typeof trechos>[number], mat: string, y0: number, y1: number, grossura: number, tom: string, r: number | readonly [number, number], pe = 1) => {
      const [meio, comprido] = [(t.de + t.ate) / 2, t.ate - t.de];
      const em = t.em + t.dentro * (0.02 + grossura / 2);
      const [centro, tamanho] = t.eixo === 'x'
        ? [[em, (y0 + y1) / 2, meio] as const, [grossura, y1 - y0, comprido] as const]
        : [[meio, (y0 + y1) / 2, em] as const, [comprido, y1 - y0, grossura] as const];
      m.caixa(mat, centro, tamanho, tom, r, pe);
    };
    for (const t of trechos(sala)) {
      parede(t, material, t.verga ? PORTA : 0, sala.alto, GROSSURA, cor, repete, t.verga ? 0.85 : 0.5);
      parede(t, 'liso', sala.alto, TETO, 0.1, PRETO, 0.3);
      if (rodape && !t.verga) parede(t, 'liso', 0, 0.28, GROSSURA + 0.05, rodape, 0.5);
    }
    const [cx, cz, lx, lz] = [(sala.x0 + sala.x1) / 2, (sala.z0 + sala.z1) / 2, sala.x1 - sala.x0, sala.z1 - sala.z0];
    m.caixa('liso', [cx, TETO + 0.1, cz], [lx, 0.2, lz], PRETO, 0.2);
  }

  /** Cenário de sarrafo no meio da sala: pintado na frente, escoras atrás. */
  #tapadeiras(m: Montagem, sala: IdSala, material: string, cor: string, repete: number | readonly [number, number]): void {
    for (const t of TAPADEIRAS) {
      if (t.sala !== sala) continue;
      const [meio, comprido] = [(t.de + t.ate) / 2, t.ate - t.de];
      const em = t.em + t.frente * 0.06;
      const ponta = (e: number, grosso: number, mat: string, tom: string, r: number | readonly [number, number], alto = t.alto) =>
        t.eixo === 'x' ? m.caixa(mat, [e, alto / 2, meio], [grosso, alto, comprido], tom, r, 0.6) : m.caixa(mat, [meio, alto / 2, e], [comprido, alto, grosso], tom, r, 0.6);
      ponta(em, 0.12, material, cor, repete);
      const quantas = Math.round(comprido / 4);
      const largo = comprido / quantas;
      for (let i = 0; i < quantas; i++) {
        const c = t.de + largo * (i + 0.5);
        const giro = t.eixo === 'x' ? -t.frente * QUARTO : t.frente > 0 ? MEIA_VOLTA : 0;
        const [x, z] = t.eixo === 'x' ? [t.em - t.frente * 0.03, c] : [c, t.em - t.frente * 0.03];
        m.por('verso', x, 0, z, giro, new Vector3(largo / 4, t.alto / 5, 0.72));
      }
    }
  }

  /**
   * Chão em quadros pequenos, com a cor de cada canto: manchas largas quebram a repetição da textura e o pé das
   * paredes escurece.
   */
  #chao(sala: IdSala, material: string, x0: number, x1: number, z0: number, z1: number, cor: string, repete: number, { y = 0, mancha = 0.34, canto = 0.55 } = {}): void {
    const passo = 1;
    const [nx, nz] = [Math.max(1, Math.round((x1 - x0) / passo)), Math.max(1, Math.round((z1 - z0) / passo))];
    const g = new PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
    g.rotateX(-QUARTO).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    const { position: p, uv } = g.attributes;
    const cores = new Float32Array(p!.count * 3);
    const c = new Color(cor);
    const s = SALAS[sala];
    for (let i = 0; i < p!.count; i++) {
      const [x, z] = [p!.getX(i), p!.getZ(i)];
      const parede = Math.min(x - s.x0, s.x1 - x, z - s.z0, s.z1 - z);
      const k = (1 + mancha * (fractal(x * 0.23 + 7, z * 0.23, 3, 5) + fractal(x * 0.9, z * 0.9 + 3, 2, 9) * 0.5)) * misturar(canto, 1, degrau(0, 1.8, parede));
      cores.set([c.r * k, c.g * k, c.b * k], i * 3);
      uv!.setXY(i, x * repete, z * repete);
    }
    g.setAttribute('color', new BufferAttribute(cores, 3));
    const malha = new Mesh(g, this.#materiais.get(material));
    malha.name = material;
    malha.receiveShadow = true;
    this.#salas[sala].add(malha);
  }

  /** Lâmpada pendurada onde nasce cada facho, e as treliças que as seguram. */
  #refletores(m: Montagem, sala: IdSala, trelicas: readonly (readonly [number, number])[], y: number): void {
    for (const [x, z] of trelicas) m.por('trelica', x, y, z);
    for (const { de: [x, alto, z], ate } of FOCOS) if (salaEm(x, z, 'patio') === sala) m.por('pendente', x, alto + 1, z, Math.atan2(ate[0] - x, ate[2] - z));
  }

  #batente(m: Montagem, de: IdSala): void {
    const p = PORTAS.find(o => o.de === de)!;
    m.por('batente', p.x, 0, p.z, p.eixo === 'x' ? 0 : QUARTO, p.vao > 4.3 ? new Vector3(1, 1, 1.08) : 1);
  }

  /** Jato de gás pintado no pano do espaço. */
  #jato(m: Montagem, cor: 'vermelho' | 'roxo', x: number, y: number, z: number, giro: number, larg: number, alto: number): void {
    m.por(`jato_${cor}`, x, y, z, giro, new Vector3(larg, alto, 1));
  }

  // ---------------------------------------------------------------- pátio

  #patio(m: Montagem): void {
    const s = SALAS.patio;
    this.#chao('patio', 'concreto', s.x0 - 1, s.x1 + 1, -60, s.z1, '#cfc8be', 1 / 12, { mancha: 0.22, canto: 0.72 });
    for (const x of [-0.1, 0.1]) m.caixa('liso', [x, 0.006, 40], [0.085, 0.006, 160], '#c4aa46');
    m.caixa('liso', [-4.1, 0.006, 78], [0.11, 0.006, 84], '#d4d0c8');
    // À direita da tela ficam os galpões escuros, à esquerda os claros.
    for (let i = 0; i < 4; i++) {
      const z = 46 + i * 20;
      m.por(z === 106 ? 'galpao_porta' : `galpao_${i % 3}`, s.x0 + 0.25, 0, z, 0, 1, i % 2 ? '#352c30' : '#28232a');
      m.por(i === 2 ? 'galpao_porta' : `galpao_${(i + 1) % 3}`, s.x1 - 0.25, 0, z, MEIA_VOLTA, 1, i % 2 ? '#d8d3cc' : '#eae6e0');
    }
    m.por('galpao_1', 0, 0, s.z1 - 0.3, QUARTO, 1, '#77727c');
    // Galpão aberto à esquerda: depósito com a luz acesa.
    m.caixa('reboco', [9.4, 2.4, 86], [0.2, 4.8, 9], '#a8763a', 0.3, 0.6);
    m.caixa('liso', [7.4, 0.004, 86], [4.6, 0.01, 9], '#4a3a2c');
    m.caixa('liso', [7.4, 4.6, 86], [4.6, 0.1, 9], '#15120f');
    for (const z of [81.6, 90.4]) m.caixa('madeira', [7.4, 2.3, z], [4.6, 4.6, 0.1], '#4a3626', 0.5, 0.6);
    for (const lado of [-1, 1]) {
      m.caixa('reboco', [lado * 5.3, 1.6, -12], [0.5, 3.2, 96.4], '#d8d2c8', 0.3, 0.7);
      m.caixa('reboco', [lado * 5.3, 3.28, -12], [0.7, 0.16, 96.4], '#b8b0a4');
    }
    this.#batente(m, 'patio');
  }

  #enfeitarPatio(m: Montagem): void {
    for (const lado of [-1, 1]) {
      for (const [i, z] of [-34, -21, -9, 4, 15].entries()) m.por(`palmeira_${(i + (lado > 0 ? 1 : 0)) % 3}`, lado * (7.8 + (i % 2) * 1.4), 0, z, i * 2.1);
    }
    m.por('cancela', 0, 0, CANCELA, MEIA_VOLTA);
    for (const [x, z] of [[-2.6, 42], [2.8, 60], [-3, 84], [2.4, 95]] as const) m.por('cabos', x, 0.004, z);
    for (const [x, z] of [[-2.8, 40.2], [3, 58.8], [-3.4, 90]] as const) m.por('carretel', x, 0, z);
    m.por('caixa_grande', 7.6, 0, 84, 0.2);
    m.por('caixote', 7, 0, 87.6, 0.4);
    m.por('verso', 8.6, 0, 88.6, -QUARTO, 0.8);
    this.#halo('patio', 7.8, 3.6, 85.6, 5, '#7a4a18', -QUARTO);
    for (const [z, y] of [[41.4, 3.6], [52, 4.4], [62, 3.6], [74, 4.2], [83, 3.6], [94, 4.4], [101.8, 3.8]] as const) {
      m.por('gravando', SALAS.patio.x0 + 0.3, y, z);
      this.#halo('patio', SALAS.patio.x0 + 0.72, y, z, 4.6, '#c81a10', QUARTO);
    }
    for (const z of [60.6, 97]) {
      m.por('gravando', SALAS.patio.x1 - 0.3, 4.2, z, MEIA_VOLTA);
      this.#halo('patio', SALAS.patio.x1 - 0.72, 4.2, z, 2.6, '#6a1008', -QUARTO);
    }
  }

  // ---------------------------------------------------------------- espaço

  #espaco(m: Montagem): void {
    const s = SALAS.espaco;
    const pano = [1 / 36, 1 / 9] as const;
    this.#paredes(m, s, 'nebulosa', '#ffffff', pano);
    this.#tapadeiras(m, 'espaco', 'nebulosa', '#ffffff', pano);
    this.#chao('espaco', 'piso_preto', s.x0, s.x1, s.z0, s.z1, '#ffffff', 1, { mancha: 0.5 });
    // Perto da porta o chão é o cimento da rua.
    this.#chao('espaco', 'concreto', -11.4, s.x1 + 0.4, 100.4, 112.6, '#8e98a8', 1 / 12, { y: 0.012, canto: 0.8 });
    for (const [x, z, r] of [[-18, 98.6, 4.6], [-18, 98.6, 2.4], [-27.6, 101.4, 5], [-27.6, 101.4, 2.8], [-28.6, 111.6, 3.6], [-14.6, 95.6, 2.2]] as const) m.por('anel', x, 0, z, 0, new Vector3(r, 1, r));
    this.#refletores(m, 'espaco', [[-9, 112], [-15, 104], [-21, 104], [-27, 104], [-30, 96], [-24, 96], [-28, 115]], 8.2);
    this.#batente(m, 'espaco');
    const [fundo, lado] = [s.x0 + 0.34, s.z0 + 0.34];
    this.#jato(m, 'vermelho', fundo, 5.4, 98.2, QUARTO, 3.4, 5.2);
    this.#jato(m, 'roxo', fundo, 5.8, 105.4, QUARTO, 2.6, 4.4);
    this.#jato(m, 'vermelho', fundo, 4.2, 114.2, QUARTO, 3, 6);
    this.#jato(m, 'roxo', -12.2, 5.6, lado, 0, 2.8, 4.6);
    this.#jato(m, 'vermelho', -21.4, 5, lado, 0, 3.6, 5.6);
    this.#jato(m, 'roxo', -29.4, 5.6, lado, 0, 2.6, 4.4);
    this.#jato(m, 'vermelho', -15.6, 3.6, 107.64, MEIA_VOLTA, 2.6, 4);
    this.#jato(m, 'roxo', -21.2, 3.8, 107.64, MEIA_VOLTA, 2.2, 3.4);
    this.#jato(m, 'vermelho', -31.4, 4, s.z1 - 0.34, MEIA_VOLTA, 2.4, 6);
  }

  #enfeitarEspaco(m: Montagem): void {
    m.por('nave', -17.4, 1.5, 96.2, 0.9, 1.15);
    m.por('nave', -28.8, 2.1, 95.6, -0.5, 1.25);
    m.por('nave', -23.4, 3.9, 101.6, 2.4, 0.9);
    m.por('planeta', -30, 6, 106.8, 0.4, 0.6);
    m.por('planeta', -10, 6.4, 94.4, 1, 0.5);
    m.por('verso', -5.4, 0, 97.4, -QUARTO);
    m.por('verso', -5.4, 0, 114.4, -QUARTO);
    m.por('claquete', -11.75, 1.06, 101.55, -0.88);
    for (const [x, z, g] of [[-10.6, 103, QUARTO], [-15, 102.4, 0.6], [-25.6, 111, 0.1]] as const) m.por('cabos', x, 0.012, z, g);
    m.por('carretel', -8.6, 0.012, 103);
    for (const [x, y, z] of [[-17.9, 2.9, 95.4], [-28.4, 3.6, 94.6]] as const) for (const g of [0, QUARTO]) this.#halo('espaco', x, y, z, 3, '#17803c', g);
  }

  // ---------------------------------------------------------------- cozinha

  #cozinha(m: Montagem): void {
    const s = SALAS.cozinha;
    this.#paredes(m, s, 'chapa', '#c8ccd2', 1 / 4);
    this.#tapadeiras(m, 'cozinha', 'damasco', '#ffffff', 1 / 1.6);
    this.#chao('cozinha', 'piso_da_cozinha', s.x0, s.x1, s.z0, 136.2, '#ffffff', 1 / 4);
    this.#chao('cozinha', 'concreto', s.x0, s.x1, 136.2, s.z1, '#7a7c86', 1 / 12);
    this.#refletores(m, 'cozinha', [[-23, 119.6], [-29, 119.6], [-25, 127], [-31, 127], [-23, 138.4], [-29, 138.4]], 7.4);
    this.#batente(m, 'cozinha');
  }

  #enfeitarCozinha(m: Montagem): void {
    const { x1 } = SALAS.cozinha;
    for (const z of [120.4, 123.4, 130.4, 133.4]) m.por('janela_branca', x1 - 0.33, 2.4, z, -QUARTO, 0.95);
    for (const z of [139.4, 142.4]) m.por('janela_branca', x1 - 0.33, 2.6, z, -QUARTO, 0.9);
    m.por('janela_branca', -30.6, 1.6, 136.02, MEIA_VOLTA, 0.8);
    for (const [x, z] of [[-23.4, 126], [-25, 121], [-23.4, 137.4], [-24.6, 143.6]] as const) m.por('cabos', x, 0.004, z, x * 0.7);
    for (const [x, z] of [[-22.8, 127.6], [-22, 144]] as const) m.por('carretel', x, 0, z);
    for (const [x, z] of [[-29, 126.6], [-31, 132.6]] as const) m.por('panelas', x, 5.4, z);
    m.por('caixote', -29.3, 1.8, 140.5, 0.5);
  }

  // ---------------------------------------------------------------- castelo

  #castelo(m: Montagem): void {
    const s = SALAS.castelo;
    this.#paredes(m, s, 'pedra', '#c4c4ce', 1 / 3);
    this.#chao('castelo', 'laje', s.x0, s.x1, s.z0, s.z1, '#b0b0bc', 1 / 6, { mancha: 0.45 });
    this.#refletores(m, 'castelo', [], 8);
    this.#batente(m, 'castelo');
  }

  #enfeitarCastelo(m: Montagem): void {
    const s = SALAS.castelo;
    for (const x of COLUNAS) m.por('nervura', x, 0, 146.5, 0, new Vector3(1, 1, 0.82));
    for (const [x, z] of [[-14, s.z0], [-1.4, s.z1], [9.4, s.z0], [25.6, s.z1], [36, s.z0], [-6.4, s.z0], [18.8, s.z0]] as const) {
      const dentro = z === s.z0 ? 0 : MEIA_VOLTA;
      const face = z === s.z0 ? z + 0.3 : z - 0.3;
      m.por('tocha', x, 2.9, face, dentro);
      this.#halo('castelo', x, 3.5, z === s.z0 ? face + 0.06 : face - 0.06, 3.4, '#8a4210', dentro);
    }
    for (const x of [-9, 4.2, 13, 26.6]) {
      m.por('flamula', x, 6.4, s.z0 + 0.3);
      m.por('flamula', x, 6.4, s.z1 - 0.3, MEIA_VOLTA);
    }
    for (const x of [-14, 9.2, 32]) m.por('lustre', x, 7.6, 146.5);
    m.por('claquete', -7.1, 1.06, 149, 2.2);
    for (const x of [-11, 14, 27, 35]) m.por('cabos', x, 0.004, 148.6, QUARTO + 0.1);
  }

  // ---------------------------------------------------------------- ateliê

  #atelie(m: Montagem): void {
    const s = SALAS.atelie;
    this.#paredes(m, s, 'liso', '#17161c', 1 / 3);
    m.caixa('pedra', [s.x0 + 0.42, 3.4, (s.z0 + s.z1) / 2 - 1], [0.24, 6.8, s.z1 - s.z0 - 2.4], '#d6d4cc', 1 / 3, 0.75);
    this.#chao('atelie', 'concreto', s.x0, s.x1, s.z0, 157, '#6e707c', 1 / 12);
    this.#chao('atelie', 'paralelepipedo', s.x0, s.x1, 157, s.z1, '#d4d0d4', 1 / 4.8, { mancha: 0.4 });
    m.caixa('noite', [(s.x0 + s.x1) / 2, 4.5, s.z1 - 0.36], [s.x1 - s.x0, 9, 0.08], '#ffffff', [1 / 24, 1 / 9]);
    this.#refletores(m, 'atelie', [[32, 160.4], [38, 160.4], [44, 160.4], [32, 166], [38, 166], [44, 166]], 8.4);
  }

  #enfeitarAtelie(m: Montagem): void {
    const s = SALAS.atelie;
    for (const x of ARCADA.vaos) {
      m.por('arco_do_atelie', x, 0, ARCADA.z, 0, ARCADA.escala);
      m.por('parapeito', x, 0, ARCADA.z + 0.2, 0, new Vector3(ARCADA.escala, 1, 1));
      this.#halo('atelie', x + 2.2, 6.3, ARCADA.z - 0.5, 2.4, '#b03010', MEIA_VOLTA);
      m.caixa('luz', [x + 2.2, 6.3, ARCADA.z - 0.46], [0.3, 0.16, 0.12], '#ff5a2a');
    }
    m.caixa('tijolo', [(s.x0 + s.x1) / 2, 7.9, ARCADA.z], [s.x1 - s.x0, 2.2, 0.6], '#4a2620', 0.5);
    for (const x of [33, 37]) m.por('trilhos', x, 0, 160.2, 0, new Vector3(0.7, 1, 1));
    for (const [x, z, g] of [[33.4, 162.8, 0.9], [36.2, 167.4, QUARTO], [39, 162, 0.4], [35, 155.6, 1.2]] as const) m.por('cabos', x, 0.004, z, g);
    m.por('carretel', 33.6, 0, 169.4);
    m.por('verso', 44.4, 0, 152.6, 0, 0.95);
    m.por('armario', 31, 0, 171.6, QUARTO, 0.5);
  }
}

function pintar(plano: PlaneGeometry, cor: string): void {
  const c = new Color(cor);
  const n = plano.attributes.position!.count;
  const cores = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(cores, i * 3);
  plano.setAttribute('color', new BufferAttribute(cores, 3));
}

/** Deixa o halo de um raio com a mesma força do começo ao fim: só a altura esmaece. */
function esticarHalo(plano: PlaneGeometry): void {
  const uv = plano.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setX(i, 0.5);
}
