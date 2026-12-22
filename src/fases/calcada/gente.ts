import { type AnimationClip, Color, type ColorRepresentation, Group, type Mesh, MeshPhongMaterial, type Object3D } from 'three';
import { carregarModelo, copiarModelo, existeModelo, type Modelo } from '../../motor/modelos';
import { Personagem } from '../../motor/personagem';
import type { Sorteio } from '../../motor/sorteio';
import { criarPoses } from './poses';

/** No teste do robô não há navegador nem GLB: a gente existe para a lógica, sem corpo. */
export const SEM_TELA = typeof document === 'undefined';

interface Ficha {
  /** Metros. Cada pessoa sai até 3% maior ou menor. */
  altura: number;
  /** Largura do corpo em relação ao modelo. */
  largura?: number;
  /** Cores sorteadas para cada parte tingível: roupa de cima, de baixo e cabelo. */
  cima?: readonly ColorRepresentation[];
  baixo?: readonly ColorRepresentation[];
  cabelo?: readonly ColorRepresentation[];
}

const CABELOS = ['#1b1410', '#3a2415', '#6b431f', '#a8783a', '#d9b45c', '#8c2f14', '#4a4642'];
const JEANS = ['#2a3f86', '#1c2a52', '#5a6f9e', '#23242c', '#6d5a3c'];

export const FICHAS = {
  agente1: { altura: 1.84 },
  agente2: { altura: 1.88 },
  agente3: { altura: 1.79, largura: 1.08 },
  turista: { altura: 1.76, largura: 1.12, cima: ['#e8402c', '#1f8fd0', '#f0a51e', '#1fa765'], baixo: ['#c9b48a', '#8d9aa8', '#e6e0cf'], cabelo: CABELOS },
  rapaz: { altura: 1.8, cima: ['#e23a2a', '#f2c21c', '#2e9e4f', '#e9e6dc', '#3f51c9', '#ef7a1a', '#20242e'], baixo: JEANS, cabelo: CABELOS },
  skatista: { altura: 1.74, cima: ['#5b2a86', '#d43c5c', '#218a8a', '#3a3f47', '#d98a18'], baixo: ['#77705c', '#3d4a35', '#2c2f3a', '#8a7a55'], cabelo: ['#c43a22', '#222630', '#1f7a4d', '#e0b020'] },
  executivo: { altura: 1.83, cima: ['#4b5266', '#2a2d38', '#7a6a55', '#39503f'], baixo: ['#3c4152', '#23252e', '#5f5344'], cabelo: ['#2a1c12', '#59534e', '#15110f'] },
  senhor: { altura: 1.7, largura: 1.05, cima: ['#8c5a2c', '#5d7a4a', '#a33b34', '#48618c'], baixo: ['#8b8168', '#4c4a48', '#6c5a48'] },
  moca_vestido: { altura: 1.72, cima: ['#15141a', '#a3122a', '#14141c', '#2a1a4a'], cabelo: ['#e0b64a', '#a83c14', '#3a2010', '#d99a30', '#171214'] },
  moca_jeans: { altura: 1.66, cima: ['#f06aa0', '#f4f0e6', '#7ad0e8', '#f2d03a', '#c8342e', '#8ee06a'], baixo: JEANS, cabelo: CABELOS },
  moca_mochila: { altura: 1.7, cima: ['#17161c', '#23314f', '#3d1838'], baixo: ['#e0487c', '#d8662c', '#46b0a0', '#b05ad0'], cabelo: ['#d8a878', '#7a3a1c', '#e6c878', '#2a1a14'] },
  moca_saia: { altura: 1.69, cima: ['#d8c23c', '#c23a6a', '#2f7fbf', '#e8e2d4', '#e06a28'], baixo: ['#7a1f2c', '#2b2f4a', '#e4dcc8', '#1c1c22', '#4d6f3a'], cabelo: CABELOS },
  rainha: { altura: 1.8 },
  rosquinha: { altura: 1.78 },
  astronauta: { altura: 1.84 },
  seguranca: { altura: 1.84, largura: 1.05 },
  tecnico: { altura: 1.79, cima: ['#17181c', '#20242c', '#2a2024', '#7fa0c4'], baixo: ['#20222a', '#2a3350', '#3c3a36'], cabelo: CABELOS },
  cozinheiro: { altura: 1.75, largura: 1.1 },
  cavaleiro: { altura: 1.86 },
} satisfies Record<string, Ficha>;

export type IdModelo = keyof typeof FICHAS;

export const PEDESTRES: readonly IdModelo[] = [
  'turista', 'rapaz', 'moca_vestido', 'executivo', 'moca_jeans', 'skatista', 'moca_saia', 'senhor', 'moca_mochila',
];
export const AGENTES: readonly IdModelo[] = ['agente1', 'agente2', 'agente3'];

const CLIPES = ['parado', 'andar', 'correr', 'correr_rapido', 'olhar_em_volta', 'empurrar', 'tropecar', 'caido', 'levantar', 'vitoria', 'pular', 'cantar'];

/** Quem está em cena: `raiz` se move; `corpo` anima, quando há modelo. */
export interface Figura {
  modelo: IdModelo;
  raiz: Group;
  corpo: Personagem | null;
}

/** Carrega os modelos pedidos e monta uma pessoa de cada vez, com cores e tamanho próprios. */
export class Gentes {
  readonly #modelos = new Map<IdModelo, Modelo>();
  #clipes: AnimationClip[] = [];

  async carregar(quais: readonly IdModelo[]): Promise<void> {
    if (SEM_TELA || !existeModelo('personagens/animacoes.glb')) return;
    const { animacoes } = await carregarModelo('personagens/animacoes.glb');
    this.#clipes = animacoes.filter(a => CLIPES.includes(a.name));
    await Promise.all(
      quais.map(async id => {
        const caminho = `calcada/gente/${id}.glb`;
        if (existeModelo(caminho)) this.#modelos.set(id, await carregarModelo(caminho));
      }),
    );
    const [alguem] = this.#modelos.values();
    const parado = this.#clipes.find(c => c.name === 'parado');
    if (alguem && parado) this.#clipes.push(...criarPoses(alguem.objeto, parado));
  }

  /** `roupa` troca as cores sorteadas, para quem precisa sair igual aos vizinhos. */
  criar(modelo: IdModelo, sorteio: Sorteio, roupa: Partial<Ficha> = {}): Figura {
    const ficha: Ficha = { ...FICHAS[modelo], ...roupa };
    const tamanho = (ficha.altura / 1.8) * sorteio.entre(0.97, 1.03);
    const largura = (ficha.largura ?? 1) * sorteio.entre(0.97, 1.04);
    const cores = [ficha.cima, ficha.baixo, ficha.cabelo].map(c => new Color(c ? sorteio.escolher(c) : '#ffffff'));
    const tom = sorteio.entre(0.72, 1.06);
    const raiz = new Group();
    const guardado = this.#modelos.get(modelo);
    if (!guardado) return { modelo, raiz, corpo: null };
    const objeto = copiarModelo(guardado);
    tingir(objeto, cores, tom);
    const corpo = new Personagem('milo', { objeto, animacoes: this.#clipes });
    corpo.raiz.traverse(o => (o.frustumCulled = false));
    corpo.raiz.scale.set(tamanho * largura, tamanho, tamanho * largura);
    raiz.add(corpo.raiz);
    return { modelo, raiz, corpo };
  }
}

/**
 * O modelo marca no vértice o que muda de cor: vermelho é a roupa de cima, verde a de baixo e azul
 * o cabelo. Sem marca, a cor é a da textura; a pele fica mais clara ou mais escura com `tom`.
 */
function tingir(objeto: Object3D, cores: Color[], tom: number): void {
  objeto.traverse(o => {
    const malha = o as Mesh;
    if (!malha.isMesh) return;
    const velho = malha.material as MeshPhongMaterial;
    const novo = new MeshPhongMaterial({
      map: velho.map, specular: velho.specular, shininess: velho.shininess, side: velho.side,
      vertexColors: velho.vertexColors,
    });
    const pele = new Color(tom, tom * 0.985, tom * 0.97);
    novo.onBeforeCompile = p => {
      Object.assign(p.uniforms, { tintaCima: { value: cores[0] }, tintaBaixo: { value: cores[1] }, tintaCabelo: { value: cores[2] }, tomDaPele: { value: pele } });
      p.fragmentShader = p.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 tintaCima, tintaBaixo, tintaCabelo, tomDaPele;')
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #ifdef USE_COLOR
            vec3 marca = step(0.5, vColor.rgb);
            // Branco é pele; preto, o que não muda.
            float ehPele = marca.r * marca.g * marca.b;
            marca *= 1.0 - ehPele;
            diffuseColor.rgb *= mix(vec3(1.0), tintaCima, marca.r) * mix(vec3(1.0), tintaBaixo, marca.g)
              * mix(vec3(1.0), tintaCabelo, marca.b) * mix(vec3(1.0), tomDaPele, ehPele);
          #endif`,
        );
    };
    novo.customProgramCacheKey = () => 'gente';
    malha.material = novo;
  });
}
