import { BoxGeometry, Color, DirectionalLight, Group, type Material, Mesh, MeshPhongMaterial, Vector3 } from 'three';
import { existeModelo } from '../../motor/modelos';
import { Sorteio } from '../../motor/sorteio';
import { SEM_TELA } from './gente';
import { abrirKit, Montagem, type Pecas } from './kit';
import { CRUZAMENTOS, FIM, inicioDoQuarteirao, type Mapa, MARCOS, MEIO_FIO, PAREDE, QUARTEIRAO, QUARTEIROES, RUA, VAO } from './mapa';
import { pintarReflexo, vestirKit } from './materiais';

/** Baixo e à esquerda da tela, de frente para quem corre. */
export const SOL = new Vector3(0.29, 0.29, 0.91).normalize();

const VAO_DA_LOJA = 8;
const TERREO = 4.55;
/** A avenida, do meio-fio de cá ao de lá. */
const DE = MEIO_FIO + 0.28;
const ATE = 21;
const OUTRA_FACHADA = 25.2;
/** Quarteirões só de cenário, antes do começo e depois do fim. */
const [ANTES, DEPOIS] = [1, 2];
/** Até onde se vê o miolo das vitrines, em metros. */
const LONGE_DA_VITRINE = 75;

const LOJAS = [
  'loja_roupa', 'loja_rosquinha', 'loja_perucas', 'loja_discos', 'loja_penhor', 'loja_mapas', 'loja_cafe', 'loja_jeans', 'loja_hotel', 'loja_livros', 'loja_fotos', 'loja_bebidas',
];
const ANDARES = ['andar_tijolo', 'andar_claro', 'andar_azul', 'andar_escuro'] as const;
const ALTURA_DO_ANDAR = { andar_tijolo: 3.6, andar_claro: 3.6, andar_azul: 3.4, andar_escuro: 3.6 };
const TINTAS = {
  andar_tijolo: ['#ffffff', '#e8c8b0', '#c8a0a0'],
  andar_claro: ['#ffffff', '#f4d8c0', '#d8e0d0', '#f0c8b8'],
  andar_azul: ['#ffffff', '#e0c8f0', '#f0e0d0', '#c8e8e0'],
  andar_escuro: ['#ffffff', '#f0c8b0', '#c8d0f0'],
};
const PINTURAS = ['#c8202a', '#1f3f9a', '#e9e6de', '#17181c', '#8a9098', '#2f6a4a', '#d87a1c', '#5a1a3a', '#4aa0c8', '#b8a888'];
const CARROS = ['carro_0', 'carro_1', 'carro_2', 'taxi', 'van'] as const;
const NEONS = ['neon_vertical', 'neon_flamingo', 'neon_rosquinha', 'neon_palmeira'];

interface CarroNaAvenida {
  no: Group;
  x: number;
  rapidez: number;
  fase: number;
}

/** Tudo o que se vê na rua, fora a gente: prédios, chão, mobiliário e o trânsito da avenida. */
export class Rua {
  readonly raiz = new Group();
  /** Luz sem sombra, vinda de trás da câmera: as costas do jogador se leem contra o sol. */
  readonly preenchimento = new DirectionalLight('#c8b8d8', 0.5 * Math.PI);

  #pecas: Pecas = new Map();
  #materiais = new Map<string, Material>();
  readonly #moldes = new Map<string, Mesh[]>();
  readonly #vitrines: Mesh[] = [];
  readonly #avenida: CarroNaAvenida[] = [];
  readonly #troncos: { x: number; z: number; raio: number }[] = [];
  readonly #marquises: number[] = [];

  async carregar(mapa: Mapa, semente: number): Promise<void> {
    this.preenchimento.position.set(-0.3, 0.8, -1);
    if (SEM_TELA || !existeModelo('calcada/kit.glb')) return;
    const { pecas, materiais } = await abrirKit('calcada/kit.glb');
    this.#pecas = pecas;
    this.#materiais = vestirKit(materiais, pintarReflexo(new Color('#26309c'), new Color('#aab0f4'), new Color('#4a444c')));
    const s = new Sorteio(semente * 13 + 3);
    const m = new Montagem(pecas);
    for (let q = -ANTES; q < QUARTEIROES + DEPOIS; q++) {
      this.#quarteirao(m, q, s);
      this.#outroLado(m, q, s);
      this.#cruzamento(m, q);
    }
    this.#chao(m);
    this.#mobiliar(m, mapa, s);
    this.#longe(m, s);
    for (const malha of m.fundir(this.#materiais)) {
      const solida = !['vidro', 'luz', 'mato', 'dentro', 'cartaz_luz'].includes(malha.name);
      malha.castShadow = solida && malha.name !== 'chao' && malha.name !== 'asfalto';
      malha.receiveShadow = solida;
      if (malha.name === 'vidro' || malha.name === 'dentro') this.#vitrines.push(malha);
      this.raiz.add(malha);
    }
    this.#transito(s);
  }

  #quarteirao(m: Montagem, q: number, s: Sorteio): void {
    const z0 = inicioDoQuarteirao(q);
    let antes = '';
    let antesDela = '';
    let andar: (typeof ANDARES)[number] = 'andar_tijolo';
    let pisos = 1;
    let tinta = '#ffffff';
    let resta = 0;
    for (let i = 0; i < QUARTEIRAO / VAO_DA_LOJA; i++) {
      const z = z0 + VAO_DA_LOJA * (i + 0.5);
      let loja = s.escolher(LOJAS);
      while (loja === antes || loja === antesDela) loja = s.escolher(LOJAS);
      [antesDela, antes] = [antes, loja];
      m.por(loja, PAREDE, 0, z);
      if (resta-- <= 0) {
        const outro = ANDARES.filter(a => a !== andar);
        andar = s.escolher(outro);
        pisos = s.escolher([1, 1, 2, 2, 3, 4]);
        tinta = s.escolher(TINTAS[andar]);
        resta = s.chance(0.6) ? 1 : 0;
      }
      const alto = ALTURA_DO_ANDAR[andar];
      for (let p = 0; p < pisos; p++) m.por(andar, PAREDE, TERREO + p * alto, z, 0, 1, tinta);
      const topo = TERREO + pisos * alto;
      m.por(pisos % 2 ? 'cimalha' : 'cimalha2', PAREDE, topo, z);
      m.caixa('reboco', [PAREDE - 7.2, (TERREO + topo + 0.6) / 2, z], [13.6, topo + 0.6 - TERREO, VAO_DA_LOJA], '#8d8494');
      if (i % 2 === 1 && i < 11) {
        const neon = NEONS[(i >> 1) % NEONS.length]!;
        const y = neon === 'neon_vertical' ? 6.9 : 5.3;
        if (neon !== 'neon_vertical' || pisos > 1) m.por(neon, PAREDE + 0.1, y, z + VAO_DA_LOJA / 2);
      }
    }
    // Fundos e empenas do térreo, que aparecem nas esquinas.
    m.caixa('reboco', [PAREDE - 8, TERREO / 2, z0 + QUARTEIRAO / 2], [12, TERREO, QUARTEIRAO - 0.7], '#7d7484');
    for (const z of [z0 + 0.15, z0 + QUARTEIRAO - 0.15]) m.caixa('tijolo', [PAREDE - 7, TERREO / 2 - 0.1, z], [13.9, TERREO + 0.2, 0.3], '#9a6a5a', 0.5);
    // Uma marquise de cinema por quarteirão, longe dos momentos marcantes.
    const lugar = { 0: 34, 1: 58, 2: 84, 3: 14, 4: FIM - inicioDoQuarteirao(4) }[q];
    if (lugar !== undefined) {
      m.por(`marquise_${q === 4 ? 2 : q % 2}`, PAREDE, 3.3, z0 + lugar);
      this.#marquises.push(z0 + lugar);
    }
  }

  #outroLado(m: Montagem, q: number, s: Sorteio): void {
    const z0 = inicioDoQuarteirao(q);
    let antes = '';
    for (let i = 0; i < QUARTEIRAO / VAO_DA_LOJA; i++) {
      const z = z0 + VAO_DA_LOJA * (i + 0.5);
      const loja = s.escolher(LOJAS.filter(l => l !== antes));
      antes = loja;
      m.por(loja, OUTRA_FACHADA, 0, z, Math.PI);
      const andar = s.escolher(ANDARES);
      const pisos = s.escolher([1, 2, 3, 4]);
      const alto = ALTURA_DO_ANDAR[andar];
      for (let p = 0; p < pisos; p++) m.por(andar, OUTRA_FACHADA, TERREO + p * alto, z, Math.PI, 1, s.escolher(TINTAS[andar]));
      const topo = TERREO + pisos * alto;
      m.por('cimalha', OUTRA_FACHADA, topo, z, Math.PI);
      m.caixa('reboco', [OUTRA_FACHADA + 7.2, (topo + 0.6) / 2, z], [11.4, topo + 0.6, VAO_DA_LOJA - 0.02], '#847c90');
      if (i % 3 === 1) m.por(NEONS[i % 4]!, OUTRA_FACHADA - 0.1, 6.4, z + 3.9, Math.PI);
      if (i % 2 === 0) m.por(`palmeira_${i % 3}`, ATE + 1.3, 0, z, s.valor() * 6);
    }
  }

  #cruzamento(m: Montagem, q: number): void {
    const z = q * VAO + QUARTEIRAO + RUA / 2;
    for (let x = -70; x < DE - 1; x += 8) for (const dz of [-3, 3]) m.por('asfalto', Math.min(x + 4, DE - 4), -0.14, z + dz);
    for (let x = ATE + 4; x < ATE + 70; x += 8) for (const dz of [-3, 3]) m.por('asfalto', x, -0.14, z + dz);
    m.por('faixa', 0, -0.125, z - 3.6, 0, new Vector3(1, 1, 2.6)).por('faixa', 0, -0.125, z + 3.6, 0, new Vector3(1, 1, 2.6));
    m.por('semaforo', 3.5, 0, z - RUA / 2 - 0.7).por('semaforo', 3.5, 0, z + RUA / 2 + 0.7, Math.PI);
    // Rebaixo da calçada nas duas esquinas.
    for (const l of [-1, 1]) m.caixa('liso', [0.1, -0.1, z + l * (RUA / 2 - 0.12)], [7.7, 0.18, 0.28], '#9a9490');
  }

  #chao(m: Montagem): void {
    for (let q = -ANTES; q < QUARTEIROES + DEPOIS; q++) {
      const z0 = inicioDoQuarteirao(q);
      const passo = QUARTEIRAO / 13;
      for (let i = 0; i < 13; i++) {
        const z = z0 + (i + 0.5) * passo;
        const e = new Vector3(1, 1, passo / 7.6);
        m.por('calcada', 0.1, 0, z, 0, e).por('calcada', OUTRA_FACHADA - 2.05, 0, z, 0, new Vector3(0.56, 1, passo / 7.6));
        m.por('meio_fio', MEIO_FIO + 0.12, 0, z, 0, e).por('meio_fio', ATE, 0, z, Math.PI, e);
      }
    }
    // Por baixo de tudo, para nenhuma fresta mostrar o céu.
    for (let z = -VAO; z < FIM + 300; z += 40) m.caixa('liso', [0, -0.5, z], [190, 0.6, 40], '#4a464c');
    for (let z = -VAO; z < FIM + 260; z += 8) {
      for (let x = DE + 4; x < ATE + 3; x += 8) m.por('asfalto', Math.min(x, ATE - 4), -0.14, z);
      m.por('risco', 12.5, -0.13, z).por('risco', 12.8, -0.13, z);
    }
  }

  #mobiliar(m: Montagem, mapa: Mapa, s: Sorteio): void {
    for (const { peca, x, z, giro, sorte } of mapa.lugares) {
      if (peca === 'palmeira') {
        m.por(`palmeira_${Math.floor(sorte * 3)}`, x, 0, z, sorte * 6.28);
        this.#troncos.push({ x, z, raio: 0.2 });
      } else if (peca === 'cavalete') m.por(`cavalete_${Math.floor(sorte * 3)}`, x, 0, z, giro + (sorte - 0.5) * 0.4);
      else if (peca === 'postais') m.por(peca, x, 0, z, 0.25);
      else if (peca === 'poste') m.por(peca, x, 0, z);
      else m.por(peca, x, 0, z, giro);
    }
    m.por('andaime_topo', -0.8, 0, MARCOS.andaime);
    m.por('tapete', 0, 0, MARCOS.tapete, Math.PI / 2, new Vector3(2.4, 1, 0.72));
    for (const p of mapa.parados) {
      if (p.tipo === 'onibus') m.por('onibus', MEIO_FIO + 1.75, -0.14, p.z);
      else m.por(p.tipo === 'van' ? 'van' : CARROS[Math.floor(p.sorte * 4)]!, MEIO_FIO + 1.45, -0.14, p.z, 0, 1, p.sorte > 0.75 && p.tipo !== 'van' ? '#e8b81a' : PINTURAS[Math.floor(p.sorte * 97) % PINTURAS.length]!);
    }
    for (let z = -80; z < FIM + 160; z += s.entre(6.5, 14)) {
      if ([...CRUZAMENTOS, CRUZAMENTOS[0]! - VAO, FIM + 19].some(c => Math.abs(z - c) < RUA / 2 + 4)) continue;
      m.por(s.escolher(['carro_0', 'carro_1', 'van']), ATE - 1.3, -0.14, z, Math.PI, 1, s.escolher(PINTURAS));
    }
  }

  #longe(m: Montagem, s: Sorteio): void {
    const torres = ['torre_a', 'torre_b', 'torre_c', 'torre_d'];
    for (let z = -70; z < FIM + 190; z += 26) {
      for (const [x, chance] of [[-27, 0.8], [47, 0.85], [-52, 0.6], [72, 0.6]] as const) {
        if (!s.chance(chance) || [...CRUZAMENTOS, FIM + 19].some(c => Math.abs(z - c) < 15)) continue;
        m.por(s.escolher(torres), x + s.entre(-2, 2), 0, z, s.escolher([0, Math.PI / 2]), new Vector3(1, s.entre(0.5, 1.1), 1), s.escolher(['#ffffff', '#e8d8f0', '#f0d8c0']));
      }
    }
    m.por('cupula', -34, 4, 176).por('colinas', 0, -4, FIM + 235, 0, new Vector3(1.3, 1.15, 1));
  }

  #molde(tipo: string, cor: string): Mesh[] {
    const chave = `${tipo}|${cor}`;
    let molde = this.#moldes.get(chave);
    if (!molde) {
      molde = new Montagem(this.#pecas).por(tipo, 0, 0, 0, 0, 1, cor).fundir(this.#materiais);
      this.#moldes.set(chave, molde);
    }
    return molde;
  }

  /** Um carro solto, virado para +Z. */
  carro(sorte: number): Group | null {
    const g = new Group();
    if (!this.#pecas.size) {
      g.add(new Mesh(new BoxGeometry(1.86, 1.38, 4.5).translate(0, 0.7, 0), new MeshPhongMaterial({ color: '#a02020' })));
      return g;
    }
    const tipo = CARROS[Math.floor(sorte * CARROS.length) % CARROS.length]!;
    const cor = tipo === 'taxi' ? '#e8b81a' : PINTURAS[Math.floor(sorte * 53) % PINTURAS.length]!;
    for (const m of this.#molde(tipo, cor)) {
      const copia = new Mesh(m.geometry, m.material);
      copia.castShadow = copia.receiveShadow = true;
      g.add(copia);
    }
    return g;
  }

  #transito(s: Sorteio): void {
    for (const [x, sentido] of [[7.7, 1], [10.7, 1], [14.6, -1], [17.3, -1]] as const) {
      for (let i = 0; i < 4; i++) {
        const no = this.carro(s.valor())!;
        no.rotation.y = sentido > 0 ? 0 : Math.PI;
        no.position.set(x, -0.14, 0);
        this.raiz.add(no);
        this.#avenida.push({ no, x, rapidez: sentido * (x < 9 || x > 16 ? 9.5 : 12.5), fase: i * 62 + s.entre(0, 26) });
      }
    }
  }

  /** De 0 a 1: quanto do sol chega à câmera sem prédio nem tronco na frente. */
  solVisivel(olho: Vector3): number {
    let visivel = 1;
    const [porX, porY] = [SOL.x / SOL.z, SOL.y / SOL.z];
    for (const { x, z, raio } of this.#troncos) {
      const dz = z - olho.z;
      if (dz < 0.5 || dz > 40) continue;
      const alto = olho.y + dz * porY;
      const desvio = Math.abs(olho.x + dz * porX - x);
      if (alto < 8.4 && desvio < raio + 0.14) visivel = Math.min(visivel, 0.25);
      else if (alto < 11 && alto > 7.6 && desvio < 1.8) visivel = Math.min(visivel, 0.55);
    }
    for (const z of this.#marquises) {
      const dz = z - olho.z;
      const [x, y] = [olho.x + dz * porX, olho.y + dz * porY];
      if (dz > 0 && y > 3.2 && y < 5.4 && x < -0.3) visivel = 0;
    }
    return visivel;
  }

  desenhar(olho: Vector3, tempo: number, _dt: number): void {
    const volta = 250;
    for (const c of this.#avenida) {
      const z = ((((c.fase + c.rapidez * tempo - olho.z + 40) % volta) + volta) % volta) - 40;
      c.no.position.z = olho.z + z;
    }
    for (const v of this.#vitrines) {
      const { center, radius } = v.geometry.boundingSphere!;
      v.visible = Math.abs(center.z - olho.z) < radius + LONGE_DA_VITRINE;
    }
  }

  /** Os moldes de carro não estão na cena: a fase não os alcança para liberar. */
  liberar(): void {
    for (const molde of this.#moldes.values()) for (const m of molde) m.geometry.dispose();
    for (const m of this.#materiais.values()) m.dispose();
  }
}
