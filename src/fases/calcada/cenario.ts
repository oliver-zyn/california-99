import { BoxGeometry, Color, DirectionalLight, Group, type Material, Mesh, MeshBasicMaterial, MeshPhongMaterial, Vector3 } from 'three';
import { existeModelo } from '../../motor/modelos';
import { Sorteio } from '../../motor/sorteio';
import { SEM_TELA } from './gente';
import { abrirKit, Montagem, type Pecas } from './kit';
import { criarHalos, type Neon } from './luzes';
import { ANDAIME, CRUZAMENTOS, FIM, inicioDoQuarteirao, type Mapa, MARCOS, MARQUISES, MEIO_FIO, PAREDE, QUARTEIRAO, QUARTEIROES, RUA, VAO } from './mapa';
import { pintarReflexo, vestirKit } from './materiais';
import { ALTURA_DO_ANDAR, ANDARES, type Andares, centroDaTransversal, fachada, fecharTransversal, LOJAS, LONGE_DA_TRANSVERSAL, SO_DE_PERTO, TERREO, TINTAS } from './transversal';

/** Baixo e à esquerda da tela, de frente para quem corre. */
export const SOL = new Vector3(0.21, 0.27, 0.93).normalize();

const VAO_DA_LOJA = 8;
/** A avenida, do meio-fio de cá ao de lá. */
const DE = MEIO_FIO + 0.28;
const ATE = 17.8;
const OUTRA_FACHADA = 21.8;
/** Quarteirões só de cenário, antes do começo e depois do fim. */
const [ANTES, DEPOIS] = [1, 2];
/** Até onde se vê o miolo das vitrines, em metros. */
const LONGE_DA_VITRINE = 75;

/** Lojas que os momentos marcantes pedem, pelo Z do meio delas. */
const LOJA_CERTA = new Map([[MARCOS.rosquinha - 2, 'loja_rosquinha'], [FIM - 8, 'loja_vestidos'], [FIM, 'loja_moda'], [MARCOS.agentes + 10, 'loja_moda']]);
const PINTURAS = ['#c8202a', '#1f3f9a', '#e9e6de', '#17181c', '#8a9098', '#2f6a4a', '#d87a1c', '#5a1a3a', '#4aa0c8', '#b8a888'];
const CARROS = ['carro_0', 'carro_1', 'carro_2', 'taxi', 'van'] as const;
const NEONS = ['neon_vertical', 'neon_flamingo', 'neon_rosquinha', 'neon_palmeira'];
const BRILHO_DO_NEON = ['#8a4aff', '#ff3a90', '#ff6ab0', '#2aff60'];
/** Altura da base das marquises: ninguém bate a cabeça. */
const MARQUISE = 3.05;
/** Placas do chão, em metros ao longo de Z. */
const PLACA = 2;

interface CarroNaAvenida {
  no: Group;
  x: number;
  rapidez: number;
  fase: number;
}

/** Na névoa dos prédios o morro sumiria: nele, ela para no meio. */
export function nevoaDoMorro(material: Material): void {
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', '#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 0.34 * smoothstep(60.0, 420.0, vFogDepth));\n#endif');
  };
  material.customProgramCacheKey = () => 'morro-da-calcada';
}

/**
 * Parede clara no sol passa do teto do contraste e vira uma chapa lisa. Aqui quem dobra perto do teto é a luz, e não a cor
 * pronta: as manchas do reboco continuam lá.
 */
export function segurarOClaro(material: Material): void {
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `#include <opaque_fragment>
      #ifdef USE_MAP
        vec3 semTextura = gl_FragColor.rgb / max(sampledDiffuseColor.rgb, 0.1);
        float claro = max(semTextura.r, max(semTextura.g, semTextura.b));
        if (claro > 0.46) gl_FragColor.rgb *= (0.46 + 0.2 * (1.0 - exp((0.46 - claro) / 0.2))) / claro;
      #endif`);
  };
  material.customProgramCacheKey = () => 'claro-da-calcada';
}

/** Tudo o que se vê na rua, fora a gente: prédios, chão, mobiliário e o trânsito da avenida. */
export class Rua {
  readonly raiz = new Group();
  /** Rebatida do outro lado da avenida, sem sombra: acende as fachadas e as costas do jogador, quase nada o chão. */
  readonly preenchimento = new DirectionalLight('#d4ccdc', 0.7 * Math.PI);

  #pecas: Pecas = new Map();
  #materiais = new Map<string, Material>();
  readonly #moldes = new Map<string, Mesh[]>();
  readonly #vitrines: Mesh[] = [];
  readonly #avenida: CarroNaAvenida[] = [];
  readonly #troncos: { x: number; z: number; raio: number }[] = [];
  readonly #neons: Neon[] = [];
  readonly #transversais: { grupo: Group; z: number }[] = [];

  async carregar(mapa: Mapa, semente: number): Promise<void> {
    this.preenchimento.position.set(1.2, 0.1, -0.7);
    if (SEM_TELA || !existeModelo('calcada/kit.glb')) return;
    const { pecas, materiais } = await abrirKit('calcada/kit.glb');
    this.#pecas = pecas;
    this.#materiais = vestirKit(materiais, pintarReflexo(new Color('#26309c'), new Color('#aab0f4'), new Color('#4a444c')));
    this.#acertar();
    const s = new Sorteio(semente * 13 + 3);
    const m = new Montagem(pecas);
    for (let q = -ANTES; q < QUARTEIROES + DEPOIS; q++) {
      this.#quarteirao(m, q, s);
      this.#outroLado(m, q, s);
      this.#cruzamento(m, q);
      // Depois do último quarteirão jogado já não há quem chegue perto.
      if (q < QUARTEIROES) this.#fecharTransversal(q, semente);
    }
    this.#chao(m, s);
    this.#mobiliar(m, mapa, s);
    this.#longe(m, s);
    for (const malha of m.fundir(this.#materiais)) {
      const solida = !['vidro', 'luz', 'mato', 'vitrine', 'cartaz_luz', 'letreiro_luz'].includes(malha.name);
      malha.castShadow = solida && !['chao', 'asfalto', 'estrela', 'cartaz'].includes(malha.name);
      malha.receiveShadow = solida;
      if (malha.name === 'vidro' || malha.name === 'vitrine') this.#vitrines.push(malha);
      this.raiz.add(malha);
    }
    this.raiz.add(...this.#morrosDosLados(), criarHalos(this.#neons));
    this.#transito(s);
  }

  #fecharTransversal(q: number, semente: number): void {
    const materiais = new Map([...this.#materiais].filter(([nome]) => !SO_DE_PERTO.includes(nome)));
    for (const braco of fecharTransversal(() => new Montagem(this.#pecas, 10_000), q, new Sorteio(semente * 131 + q))) {
      const grupo = new Group();
      grupo.add(...braco.fundir(materiais));
      for (const malha of grupo.children) malha.receiveShadow = true;
      this.#transversais.push({ grupo, z: centroDaTransversal(q) });
      this.raiz.add(grupo);
    }
  }

  /** Só desta rua: o estúdio veste o mesmo kit com outra luz. */
  #acertar(): void {
    const m = (nome: string) => this.#materiais.get(nome) as MeshPhongMaterial;
    m('chao').reflectivity = 0.05;
    m('chao').specular.set('#4a382c');
    m('chao').shininess = 90;
    // O morro fica na contraluz: metade da cor é luz própria.
    const mato = m('mato');
    mato.color.set('#d8dcc8');
    mato.emissive.set('#767a70');
    mato.emissiveMap = mato.map;
    nevoaDoMorro(mato);
    m('liso').color.setScalar(0.76);
    m('janela').reflectivity = 0.24;
    m('janela').specular.set('#584c48');
    m('pintura').reflectivity = 0.15;
    m('metal').reflectivity = 0.2;
    m('cartaz').color.set('#c8c6c8');
    for (const [nome, k] of [['reboco', 1.15], ['tijolo', 1.9], ['predio', 2.8], ['janela', 3]] as const) {
      const fachada = m(nome);
      fachada.color.setScalar(k);
      // O lado da sombra não fecha em preto: guarda um resto da luz do céu.
      fachada.emissive.set('#363246');
      fachada.emissiveMap = fachada.map;
    }
    segurarOClaro(m('reboco'));
    m('cartaz').specular.set('#101010');
    m('folha').color.set('#c8c8b8');
    m('folha').specular.set('#1c2410');
    Object.assign(m('estrela'), { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, shininess: 60 });
    // Pedra clara, que se lê igual no sol e na sombra: quase toda a cor é luz própria.
    const estrela = m('estrela');
    estrela.color.setScalar(0.35);
    estrela.specular.set('#1c1410');
    estrela.emissive.setRGB(0.75, 1.15, 1.5);
    estrela.emissiveMap = estrela.map;
    estrela.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '$&\ntotalEmissiveRadiance *= vColor.rgb;');
    };
    for (const nome of ['vitrine', 'letreiro_luz']) {
      const { map, side } = m(nome);
      m(nome).dispose();
      const aceso = new MeshBasicMaterial({ map, side, vertexColors: true, color: nome === 'vitrine' ? '#dcd4e2' : '#d6d0ce' });
      aceso.name = nome;
      this.#materiais.set(nome, aceso);
    }
  }

  #acender(neon: Neon): void {
    this.#neons.push(neon);
  }

  #quarteirao(m: Montagem, q: number, s: Sorteio): void {
    const z0 = inicioDoQuarteirao(q);
    let antes = '';
    let antesDela = '';
    let andar: (typeof ANDARES)[number] = 'andar_tijolo';
    let pisos = 1;
    let tinta = '#ffffff';
    let resta = 0;
    const pontas: Andares[] = [];
    const vaos = QUARTEIRAO / VAO_DA_LOJA;
    for (let i = 0; i < vaos; i++) {
      const z = z0 + VAO_DA_LOJA * (i + 0.5);
      let loja = s.escolher(LOJAS);
      while (loja === antes || loja === antesDela) loja = s.escolher(LOJAS);
      for (const [onde, certa] of LOJA_CERTA) if (Math.abs(onde - z) <= VAO_DA_LOJA / 2) loja = certa;
      [antesDela, antes] = [antes, loja];
      m.por(loja, PAREDE, 0, z);
      if (resta-- <= 0) {
        const outro = ANDARES.filter(a => a !== andar);
        andar = s.escolher(outro);
        pisos = s.escolher([1, 2, 2, 3, 3, 4]);
        tinta = s.escolher(TINTAS[andar]);
        resta = s.chance(0.6) ? 1 : 0;
      }
      const alto = ALTURA_DO_ANDAR[andar];
      for (let p = 0; p < pisos; p++) m.por(andar, PAREDE, TERREO + p * alto, z, 0, 1, tinta);
      const topo = TERREO + pisos * alto;
      m.por(pisos % 2 ? 'cimalha' : 'cimalha2', PAREDE, topo, z);
      // Nas pontas o corpo recua, para as janelas da esquina ficarem à frente dele.
      const recuo = i === 0 ? 0.4 : i === vaos - 1 ? -0.4 : 0;
      m.caixa('reboco', [PAREDE - 7.2, (TERREO + topo + 0.6) / 2, z + recuo / 2], [13.6, topo + 0.6 - TERREO, VAO_DA_LOJA - Math.abs(recuo)], '#8d8494');
      if (recuo) pontas.push({ andar, pisos, tinta });
      // Uma sim, uma não: néon ou toldos em bolha na divisa das lojas. Perto da marquise manda o letreiro dela.
      const divisa = z + VAO_DA_LOJA / 2;
      if (MARQUISES.some(([onde]) => Math.abs(onde - divisa) < 9)) continue;
      if (i % 4 === 2 && pisos > 1) m.por('bolhas', PAREDE, TERREO + 0.4, z);
      else if (i % 2 === 1 && i < 9) {
        const k = (i >> 1) % NEONS.length;
        const neon = NEONS[k]!;
        const y = neon === 'neon_vertical' ? 6.9 : 5.3;
        if (neon === 'neon_vertical' && pisos < 2) continue;
        m.por(neon, PAREDE + 0.1, y, divisa, 0, 1.25);
        this.#acender({ x: PAREDE + 1, y, z: divisa, largura: 4.2, altura: k ? 4.2 : 6.5, cor: BRILHO_DO_NEON[k]!, forca: 0.42 });
      }
    }
    m.caixa('reboco', [PAREDE - 8, TERREO / 2, z0 + QUARTEIRAO / 2], [12, TERREO, QUARTEIRAO - 1.6], '#7d7484');
    this.#esquinas(m, PAREDE, -14, [z0, z0 + QUARTEIRAO], pontas, q);
    for (const [z, desenho] of MARQUISES) {
      if (z < z0 || z > z0 + QUARTEIRAO) continue;
      m.por(`marquise_${desenho}`, PAREDE, MARQUISE, z);
      // Atrás da marquise para quem vem: a torre de letras e, mais adiante, as bolhas de lona.
      m.por('letreiro', PAREDE, 4.2, z - 4.4).por('bolhas', PAREDE, TERREO + 0.4, z + 5.6);
      this.#acender({ x: PAREDE + 1, y: 7.7, z: z - 4.4, largura: 5.6, altura: 12, cor: '#7a48ff', forca: 0.6 });
      this.#acender({ x: PAREDE + 2.2, y: MARQUISE - 0.1, z, largura: 8, altura: 2.6, cor: '#ffb060', forca: 0.22 });
    }
  }

  #outroLado(m: Montagem, q: number, s: Sorteio): void {
    const z0 = inicioDoQuarteirao(q);
    let antes = '';
    const pontas: Andares[] = [];
    const vaos = QUARTEIRAO / VAO_DA_LOJA;
    for (let i = 0; i < vaos; i++) {
      const z = z0 + VAO_DA_LOJA * (i + 0.5);
      const loja = s.escolher(LOJAS.filter(l => l !== antes));
      antes = loja;
      m.por(loja, OUTRA_FACHADA, 0, z, Math.PI);
      const andar = s.escolher(ANDARES);
      const pisos = s.escolher([2, 3, 4, 4, 5]);
      const alto = ALTURA_DO_ANDAR[andar];
      let tinta = '';
      for (let p = 0; p < pisos; p++) m.por(andar, OUTRA_FACHADA, TERREO + p * alto, z, Math.PI, 1, (tinta = s.escolher(TINTAS[andar])));
      const topo = TERREO + pisos * alto;
      m.por('cimalha', OUTRA_FACHADA, topo, z, Math.PI);
      const recuo = i === 0 ? 0.8 : i === vaos - 1 ? -0.8 : 0;
      m.caixa('reboco', [OUTRA_FACHADA + 7.2, (topo + 0.6) / 2, z + recuo / 2], [11.4, topo + 0.6, VAO_DA_LOJA - 0.02 - Math.abs(recuo)], '#847c90');
      if (recuo) pontas.push({ andar, pisos, tinta });
      if (i % 3 === 1) m.por(NEONS[i % 4]!, OUTRA_FACHADA - 0.1, 6.4, z + 3.9, Math.PI, 1.25);
      if (i % 2 === 0) m.por(`palmeira_${i % 3}`, ATE + 1.3, 0, z, s.valor() * 6);
    }
    this.#esquinas(m, OUTRA_FACHADA, 13, [z0, z0 + QUARTEIRAO], pontas, q);
  }

  /** As laterais do quarteirão, que dão para a transversal: duas lojas e os andares da ponta em cada uma. */
  #esquinas(m: Montagem, x: number, fundo: number, [de, ate]: readonly [number, number], pontas: readonly Andares[], q: number): void {
    const largura = Math.abs(fundo) / 2;
    for (const [lado, z] of [de, ate].entries()) {
      for (const k of [0, 1]) {
        const loja = LOJAS[(q * 4 + lado * 2 + k + (fundo > 0 ? 7 : 3) + LOJAS.length) % LOJAS.length]!;
        fachada(m, loja, pontas[lado]!, x + Math.sign(fundo) * largura * (k + 0.5), z, lado ? -Math.PI / 2 : Math.PI / 2, largura);
      }
    }
  }

  #cruzamento(m: Montagem, q: number): void {
    const z = q * VAO + QUARTEIRAO + RUA / 2;
    for (let x = -70; x < DE - 1; x += 8) for (const dz of [-3, 3]) m.por('asfalto', Math.min(x + 4, DE - 4), -0.14, z + dz);
    for (let x = ATE + 4; x < ATE + 70; x += 8) for (const dz of [-3, 3]) m.por('asfalto', x, -0.14, z + dz);
    for (const l of [-1, 1]) m.por('faixa', 0, -0.125, z + l * 3.6, 0, new Vector3(0.72, 1, 2.6));
    m.por('semaforo', 2.42, 0, z - RUA / 2 - 0.6).por('semaforo', 2.42, 0, z + RUA / 2 + 0.6, Math.PI);
    // Rebaixo da calçada nas duas esquinas.
    for (const l of [-1, 1]) m.caixa('liso', [0.1, -0.1, z + l * (RUA / 2 - 0.12)], [5.5, 0.18, 0.28], '#9a9490');
  }

  #chao(m: Montagem, s: Sorteio): void {
    for (let q = -ANTES; q < QUARTEIROES + DEPOIS; q++) {
      const z0 = inicioDoQuarteirao(q);
      const e = new Vector3(1, 1, (PLACA * 4) / 7.6);
      for (let i = 0; i < QUARTEIRAO / 8; i++) {
        const z = z0 + (i + 0.5) * 8;
        m.por('calcada', -0.05, 0, z, 0, e).por('calcada', (ATE + OUTRA_FACHADA) / 2, 0, z, Math.PI, new Vector3(0.74, 1, e.z));
        m.por('meio_fio', MEIO_FIO + 0.12, 0, z, 0, e).por('meio_fio', ATE, 0, z, Math.PI, e);
      }
      // Uma estrela por placa, em fila no meio da calçada até o fundo.
      for (let k = 0; k * PLACA < QUARTEIRAO - 1; k++) m.por(`estrela_${Math.floor(s.valor() * 4)}`, -0.05, 0, z0 + (k + 0.5) * PLACA, 0, 0.74);
    }
    // Por baixo de tudo, para nenhuma fresta mostrar o céu.
    for (let z = -VAO; z < FIM + 300; z += 40) m.caixa('liso', [0, -0.5, z], [190, 0.6, 40], '#4a464c');
    for (let z = -VAO; z < FIM + 260; z += 8) {
      for (let x = DE + 4; x < ATE + 3; x += 8) m.por('asfalto', Math.min(x, ATE - 4), -0.14, z);
      m.por('risco', 10.5, -0.13, z).por('risco', 10.8, -0.13, z);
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
    m.por('andaime_topo', ANDAIME, 0, MARCOS.andaime);
    m.por('tapete', 0, 0, MARCOS.tapete, Math.PI / 2, new Vector3(2.4, 1, 0.52));
    for (const p of mapa.parados) {
      if (p.tipo === 'onibus' || p.tipo === 'caminhao') m.por(p.tipo, MEIO_FIO + 1.7, -0.14, p.z);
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
      for (const [x, chance] of [[-27, 0.8], [44, 0.9], [-52, 0.6], [66, 0.7]] as const) {
        if (!s.chance(chance) || [...CRUZAMENTOS, FIM + 19].some(c => Math.abs(z - c) < 15)) continue;
        m.por(s.escolher(torres), x + s.entre(-2, 2), 0, z, s.escolher([0, Math.PI / 2]), new Vector3(1, s.entre(0.5, 1.1), 1), s.escolher(['#ffffff', '#e8d8f0', '#f0d8c0']));
      }
    }
    m.por('cupula', -34, 4, 146).por('colinas', 0, -4, FIM + 205).por('colinas', 0, -6, -VAO - 95, Math.PI);
  }

  /** Morros no fundo das transversais, sem o letreiro: ele é só o do fim da rua. */
  #morrosDosLados(): Mesh[] {
    const m = new Montagem(this.#pecas, 10_000);
    for (const lado of [-1, 1]) m.por('colinas', lado * 120, -6, FIM / 2, (lado * Math.PI) / 2);
    return m.fundir(new Map([['mato', this.#materiais.get('mato')!]]));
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
    for (const [x, sentido] of [[6.6, 1], [9.1, 1], [12, -1], [14.5, -1]] as const) {
      for (let i = 0; i < 4; i++) {
        const no = this.carro(s.valor())!;
        no.rotation.y = sentido > 0 ? 0 : Math.PI;
        no.position.set(x, -0.14, 0);
        this.raiz.add(no);
        this.#avenida.push({ no, x, rapidez: sentido * (x < 7 || x > 14 ? 9.5 : 12.5), fase: i * 62 + s.entre(0, 26) });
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
    for (const [z] of MARQUISES) {
      const dz = z - olho.z;
      const [x, y] = [olho.x + dz * porX, olho.y + dz * porY];
      if (dz > 0 && y > MARQUISE && y < MARQUISE + 2.8 && x < PAREDE + 4.3) visivel = 0;
    }
    return visivel;
  }

  desenhar(olho: Vector3, tempo: number): void {
    for (const t of this.#transversais) t.grupo.visible = Math.abs(t.z - olho.z) < LONGE_DA_TRANSVERSAL;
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
}
