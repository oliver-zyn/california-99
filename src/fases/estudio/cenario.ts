import { BoxGeometry, BufferAttribute, Color, Group, type Material, Mesh, PlaneGeometry, Vector3 } from 'three';
import { existeModelo } from '../../motor/modelos';
import { SEM_TELA } from '../calcada/gente';
import { abrirKit, Montagem, type Pecas } from '../calcada/kit';
import { ARCADA, BARRIL, CANCELA, type IdSala, type Lugar, type Mapa, PORTAS, type Sala, SALAS, trechos } from './mapa';
import { vestirEstudio } from './materiais';
import { ALTO_DO_LASER, GRADE_ABERTA, type Mecanismos } from './mecanismos';

const MEIA_VOLTA = Math.PI;
const QUARTO = Math.PI / 2;
/** Altura das portas dos cenários e do teto preto do galpão. */
const PORTA = 4.1;
const TETO = 11;
const GROSSURA = 0.28;
const PRETO = '#101014';

/** O que é parede, piso ou luz não faz sombra; o resto faz. */
const SEM_SOMBRA = new Set(['luz', 'placa_luz', 'halo', 'noite', 'raio', 'vidro', 'janela']);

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

  /** As peças de molde e os materiais que nenhuma malha usa não estão na cena: a fase não os alcança. */
  liberar(): void {
    for (const m of this.#materiais.values()) m.dispose();
  }

  // ---------------------------------------------------------------- montagem

  #montar(sala: IdSala, lugares: readonly Lugar[], casca: (m: Montagem) => void, enfeite: (m: Montagem) => void): void {
    const grupo = this.#salas[sala];
    const paredes = new Montagem(this.#pecas);
    casca(paredes);
    for (const malha of paredes.fundir(this.#materiais)) {
      malha.receiveShadow = !SEM_SOMBRA.has(malha.name);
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
    for (const v of m.vaivens) this.#vaivens.push(this.#molde(v.peca, v.sala));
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
      parede(t, material, t.verga ? PORTA : 0, sala.alto, GROSSURA, cor, repete, t.verga ? 0.85 : 0.6);
      parede(t, 'liso', sala.alto, TETO, 0.1, PRETO, 0.3);
      if (rodape && !t.verga) {
        parede(t, 'liso', 0, 0.28, GROSSURA + 0.05, rodape, 0.5);
        parede(t, 'liso', sala.alto - 0.16, sala.alto, GROSSURA + 0.06, rodape, 0.5);
      }
    }
    const [cx, cz, lx, lz] = [(sala.x0 + sala.x1) / 2, (sala.z0 + sala.z1) / 2, sala.x1 - sala.x0, sala.z1 - sala.z0];
    m.caixa('liso', [cx, TETO + 0.1, cz], [lx, 0.2, lz], PRETO, 0.2);
  }

  #piso(m: Montagem, material: string, x0: number, x1: number, z0: number, z1: number, cor: string, repete: number, y = 0): void {
    m.caixa(material, [(x0 + x1) / 2, y - 0.1, (z0 + z1) / 2], [x1 - x0, 0.2, z1 - z0], cor, repete);
  }

  /** Treliças do teto, de ponta a ponta em X, com refletores pendurados. */
  #teto(m: Montagem, sala: Sala, zs: readonly number[], y: number): void {
    for (const z of zs) {
      for (let x = sala.x0 + 3; x < sala.x1 + 2.9; x += 6) m.por('trelica', Math.min(x, sala.x1 - 3), y, z);
      for (let x = sala.x0 + 4; x < sala.x1 - 2; x += 7.5) m.por('pendente', x, y, z, Math.sin(x * 3.1 + z) * 2.5);
    }
  }

  #batente(m: Montagem, de: IdSala): void {
    const p = PORTAS.find(o => o.de === de)!;
    m.por('batente', p.x, 0, p.z, p.eixo === 'x' ? 0 : QUARTO, p.vao > 4.3 ? new Vector3(1, 1, 1.08) : 1);
  }

  // ---------------------------------------------------------------- pátio

  #patio(m: Montagem): void {
    const s = SALAS.patio;
    this.#piso(m, 'concreto', s.x0 - 1, s.x1 + 1, -60, s.z1, '#d6d0c8', 1 / 6);
    for (const x of [-0.1, 0.1]) m.caixa('liso', [x, 0.003, 60], [0.085, 0.006, 230], '#cdb548');
    for (const x of [-6.05, 6.05]) m.caixa('liso', [x, 0.003, 104], [0.11, 0.006, 160], '#dcdad4');
    // À direita da tela ficam os galpões escuros, à esquerda os claros.
    for (let i = 0; i < 8; i++) {
      const z = 30 + i * 20;
      m.por(z === 170 ? 'galpao_porta' : `galpao_${i % 3}`, s.x0 + 0.25, 0, z, 0, 1, i % 2 ? '#3a3236' : '#2e292e');
      m.por(`galpao_${(i + 1) % 3}`, s.x1 - 0.25, 0, z, MEIA_VOLTA, 1, i % 2 ? '#e4e0da' : '#cfccc8');
    }
    m.por('galpao_1', 0, 0, s.z1 - 0.3, QUARTO, 1, '#8c8790');
    for (const lado of [-1, 1]) {
      m.caixa('reboco', [lado * 7.2, 1.6, -20], [0.5, 3.2, 80], '#e2dcd0', 0.3, 0.8);
      m.caixa('reboco', [lado * 7.2, 3.28, -20], [0.7, 0.16, 80], '#b8b0a4');
    }
    this.#batente(m, 'patio');
  }

  #enfeitarPatio(m: Montagem): void {
    for (const lado of [-1, 1]) {
      m.caixa('tijolo', [lado * 6.85, 1.25, 26], [1.0, 2.5, 0.5], '#b4553a', 0.5);
      for (const [i, z] of [-34, -21, -9, 4, 15].entries()) m.por(`palmeira_${(i + (lado > 0 ? 1 : 0)) % 3}`, lado * (9.6 + (i % 2) * 1.4), 0, z, i * 2.1);
    }
    m.por('cancela', 0, 0, CANCELA, MEIA_VOLTA);
    for (const z of [44, 87, 121, 153]) m.por('cabos', z % 2 ? 4.2 : -4.4, 0, z);
    for (const [x, z] of [[-4.9, 43], [4.7, 86], [-4.8, 68.2]] as const) m.por('carretel', x, 0, z);
    m.por('claquete', -4.9, 0.55, 91.8, 1.2);
    for (const [z, y] of [[42.5, 3.9], [57, 4.6], [77, 3.7], [97.5, 4.6], [117, 3.9], [137.5, 4.6], [157, 3.9], [164.4, 5.2]] as const) {
      m.por('gravando', SALAS.patio.x0 + 0.3, y, z);
      this.#halo('patio', SALAS.patio.x0 + 0.72, y, z, 6.5, '#d01c10', QUARTO);
    }
    for (const z of [62, 104, 146]) {
      m.por('gravando', SALAS.patio.x1 - 0.3, 4.4, z, MEIA_VOLTA);
      this.#halo('patio', SALAS.patio.x1 - 0.72, 4.4, z, 3.6, '#6a1008', -QUARTO);
    }
  }

  // ---------------------------------------------------------------- espaço

  #espaco(m: Montagem): void {
    const s = SALAS.espaco;
    this.#paredes(m, s, 'nebulosa', '#ffffff', [1 / 36, 1 / 9]);
    this.#piso(m, 'piso_preto', s.x0, s.x1, s.z0, s.z1, '#ffffff', 1);
    this.#piso(m, 'concreto', -14.5, s.x1, s.z0, s.z1, '#a8b4c0', 1 / 6, 0.012);
    for (const [x, z, r] of [[-28, 172, 9], [-28, 172, 4.6], [-46, 170, 11.5], [-46, 170, 6.2], [-38, 184, 5], [-20, 157, 4.4], [-55, 184, 5.5]] as const) m.por('anel', x, 0, z, 0, new Vector3(r, 1, r));
    this.#teto(m, s, [158, 171, 184], 8.7);
    this.#batente(m, 'espaco');
  }

  #enfeitarEspaco(m: Montagem): void {
    m.por('nave', -25.5, 2.7, 180.5, 2.3, 1.9);
    m.por('nave', -50, 3.4, 164, -0.9, 2.1);
    m.por('nave', -33, 4.4, 158, 1.2, 1.4);
    m.por('planeta', -57, 5.4, 156);
    m.por('planeta', -18, 6.2, 188, 1, 0.8);
    m.por('verso', -46.6, 0, 191.3, MEIA_VOLTA);
    m.por('verso', -7.7, 0, 177, -QUARTO);
    m.por('claquete', -13.8, 0.55, 163.4, -1);
    for (const [x, z, g] of [[-14, 172, QUARTO], [-20, 173.5, QUARTO], [-57.6, 184, 0]] as const) m.por('cabos', x, 0.012, z, g);
    m.por('carretel', -12.4, 0.012, 176);
    for (const [x, y, z] of [[-27.9, 3.4, 178.4], [-48.4, 4.2, 166]] as const) this.#halo('espaco', x, y, z, 5, '#1c8a44', MEIA_VOLTA / 2 + 2.6);
  }

  // ---------------------------------------------------------------- cozinha

  #cozinha(m: Montagem): void {
    const s = SALAS.cozinha;
    this.#paredes(m, s, 'damasco', '#ffffff', 1 / 1.6, '#a85c22');
    this.#piso(m, 'piso_da_cozinha', s.x0, s.x1, s.z0, s.z1, '#ece4dc', 1 / 1.25);
    this.#teto(m, s, [200, 212, 224, 238], 7.6);
    this.#batente(m, 'cozinha');
  }

  #enfeitarCozinha(m: Montagem): void {
    for (const z of [199, 205, 214, 220]) m.por('janela_branca', SALAS.cozinha.x0 + 0.33, 1.9, z, QUARTO, 0.85);
    for (const z of [200, 218.5, 226.5]) m.por('janela_branca', SALAS.cozinha.x1 - 0.33, 0.9, z, -QUARTO, 1.1);
    m.por('verso', -65.4, 0, 193.3, 0.5, 0.95);
    m.por('caixote', -49.6, 0, 201, 0.3);
    m.por('carretel', -50.6, 0, 197.4);
    for (const [x, z] of [[-52.6, 199], [-49, 215], [-50.4, 239.4]] as const) m.por('cabos', x, 0, z);
    m.por('claquete', -49.6, 0.9, 201, -2.4);
    for (const [x, z] of [[-57.5, 204.5], [-62.5, 217], [-66, 208]] as const) m.por('panelas', x, 5.6, z);
    m.por('cabos', -63, 0, 238.6, 0.6);
    m.por('carretel', -61.2, 0, 240);
  }

  // ---------------------------------------------------------------- castelo

  #castelo(m: Montagem): void {
    const s = SALAS.castelo;
    this.#paredes(m, s, 'pedra', '#d2d2dc', 1 / 3);
    this.#piso(m, 'pedra', s.x0, s.x1, s.z0, s.z1, '#8a8a96', 1 / 3);
    this.#batente(m, 'castelo');
  }

  #enfeitarCastelo(m: Montagem): void {
    const s = SALAS.castelo;
    for (const x of [-40, -33, -19, -12, -5, 12, 19, 30]) m.por('nervura', x, 0, 234);
    for (const x of [-36.5, -22.5, -8.5, 8, 15.5]) {
      m.por('tocha', x, 2.9, s.z0 + 0.3);
      if (x < 13) m.por('tocha', x, 2.9, s.z1 - 0.3, MEIA_VOLTA);
      this.#halo('castelo', x, 3.5, s.z0 + 0.36, 4.6, '#8a4210', 0);
      if (x < 13) this.#halo('castelo', x, 3.5, s.z1 - 0.36, 4.6, '#8a4210', MEIA_VOLTA);
    }
    for (const x of [-29.5, -15.5, 1, 9]) {
      m.por('flamula', x, 6.6, s.z0 + 0.3);
      m.por('flamula', x, 6.6, s.z1 - 0.3, MEIA_VOLTA);
    }
    for (const x of [-36.5, -8.5, 15.5]) m.por('lustre', x, 7.9, 234);
    m.por('cabos', 31, 0, 236);
  }

  // ---------------------------------------------------------------- ateliê

  #atelie(m: Montagem): void {
    const s = SALAS.atelie;
    this.#paredes(m, s, 'pedra', '#a8a6b4', 1 / 3);
    this.#piso(m, 'paralelepipedo', s.x0, s.x1, s.z0, s.z1, '#ffffff', 1 / 2.4);
    m.caixa('noite', [(s.x0 + s.x1) / 2, 4.5, s.z1 - 0.36], [s.x1 - s.x0, 9, 0.08], '#ffffff', [1 / 24, 1 / 9]);
    m.caixa('noite', [s.x1 - 0.36, 4.5, (s.z0 + s.z1) / 2], [0.08, 9, s.z1 - s.z0], '#ffffff', [1 / 24, 1 / 9]);
    this.#teto(m, s, [249, 261], 8.9);
  }

  #enfeitarAtelie(m: Montagem): void {
    const s = SALAS.atelie;
    for (let x = s.x0 + 4; x < s.x1; x += 6) {
      m.por('arco_do_atelie', x, 0, s.z1 - 0.9);
      m.por('parapeito', x, 0, s.z1 - 0.7);
      this.#halo('atelie', x + 3, 7.9, s.z1 - 1.36, 3.4, '#a02a10', MEIA_VOLTA);
    }
    for (let z = s.z0 + 3; z < s.z1 - 1; z += 6) {
      m.por('arco_do_atelie', s.x1 - 0.9, 0, z, QUARTO);
      m.por('parapeito', s.x1 - 0.7, 0, z, QUARTO);
    }
    for (const x of ARCADA.slice(1)) m.por('arco_do_atelie', x - 3, 0, 262);
    // Pontas da arcada até as paredes.
    for (const [x, l] of [[9.8, 3.2], [42.6, 2.4]] as const) m.caixa('tijolo', [x, 4.5, 262], [l, 9, 0.7], '#6a3c30', 0.5, 0.5);
   
    for (const x of [18, 24, 30]) m.por('trilhos', x, 0, 256.5);
    m.por('cabos', 21.4, 0, 270);
    m.por('cabos', 27.6, 0, 266, 0.4);
    m.por('carretel', 17.4, 0, 266.4);
    m.por('verso', 14, 0, 243.2, 0, 0.95);
    m.por('caixote', 40.8, 0, 247.4, 0.4);
    m.por('claquete', 40.8, 0.9, 247.4, -2.4);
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
