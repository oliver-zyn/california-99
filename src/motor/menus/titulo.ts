import {
  DirectionalLight,
  Group,
  Mesh,
  MeshPhongMaterial,
  MixOperation,
  PerspectiveCamera,
  Scene,
  type WebGLRenderer,
} from 'three';
import { limitar, misturar, saidaCubica, TAU } from '../contas';
import { luzAmbiente } from '../luz';
import { escrever } from '../painel/fonte';
import type { Partida } from '../partida';
import { criarCeuDosMenus, reflexoDoCeu } from './ceuDosMenus';
import { estrela3d, letra3d } from './letras3d';

/** Botões do título, no quadro de 1440 × 1080, quando há uma partida guardada. */
export const CONTINUAR = { x: 250, y: 953, l: 420, a: 96 };
export const NOVO = { x: 770, y: 953, l: 420, a: 96 };

/** O que o jogador já fez, para o que está escrito embaixo da estrela. */
export interface Chamada {
  partida: Partida | null;
  recorde: number;
  /** A opção acesa é a de continuar. */
  sim: boolean;
}

const TEXTO = 'CALIFORNIA 99 ';
/** Vão entre letras e entre palavras, na medida das letras (altura 1). */
const VAO = 0.19;
const ESPACO = 0.42;
const RAIO = 1.7;
/** Onde a largura da letra é contada: por dentro do meio, para os pés dos A não se tocarem. */
const RAIO_DA_LARGURA = 1.44;

export const vermelhoDePlastico = () =>
  new MeshPhongMaterial({
    color: '#d40d06',
    emissive: '#4a0502',
    shininess: 40,
    specular: '#4a1c16',
    envMap: reflexoDoCeu(),
    combine: MixOperation,
    reflectivity: 0.2,
  });

/** Estrela vermelha com `CALIFORNIA 99` girando em volta, contra o céu. */
export class Titulo {
  readonly #cena = new Scene();
  readonly #camera = new PerspectiveCamera(40, 1, 0.1, 100);
  readonly #estrela: Mesh;
  readonly #anel = new Group();
  readonly #ceu = criarCeuDosMenus();
  #tempo = 0;

  constructor() {
    const sol = new DirectionalLight('#ffffff', 3.4);
    sol.position.set(-3, 2.5, 5);
    this.#cena.add(this.#ceu, sol, luzAmbiente('#8f95e0', 0.42));
    this.#estrela = new Mesh(estrela3d(), vermelhoDePlastico());
    this.#cena.add(this.#estrela);
    const prata = new MeshPhongMaterial({
      color: '#d6d8f6',
      shininess: 50,
      specular: '#ffffff',
      envMap: reflexoDoCeu(),
      combine: MixOperation,
      reflectivity: 0.35,
    });
    // Cada letra ocupa a parte do anel que a largura dela pede: o I não abre buraco e o O não aperta.
    const letras = [...TEXTO].map(letra3d);
    const total = letras.reduce((soma, l) => soma + (l ? l.largura + VAO : ESPACO), 0);
    const porUnidade = (Math.PI * 2) / total;
    let andado = 0;
    for (const letra of letras) {
      const passo = letra ? letra.largura + VAO : ESPACO;
      if (letra) {
        const a = -(andado + passo / 2) * porUnidade;
        const m = new Mesh(letra.geometria, prata);
        m.position.set(-Math.sin(a) * RAIO, Math.cos(a) * RAIO, 0);
        m.rotation.z = a;
        m.scale.set(porUnidade * RAIO_DA_LARGURA, 0.72, 1);
        this.#anel.add(m);
      }
      andado += passo;
    }
    this.#cena.add(this.#anel);
  }

  iniciar(): void {
    this.#tempo = 0;
  }

  /** Desenha tudo uma vez no carregamento: senão a estrela e, um segundo depois, as letras chegam travando. */
  preparar(renderer: WebGLRenderer, tela: { width: number; height: number }): void {
    // Numa folha à parte: a tela de verdade está mostrando o carregamento.
    const folha = document.createElement('canvas');
    folha.width = tela.width;
    folha.height = tela.height;
    const g = folha.getContext('2d')!;
    const u = tela.height / 1080;
    g.setTransform(u, 0, 0, u, tela.width / 2 - 720 * u, 0);
    const partida: Partida = { fase: '', escolha: 'elenco', pontos: 0, tempo: 0, estrelas: 0 };
    // Letras ainda entrando e já firmes, com e sem partida guardada.
    for (const t of [1.2, 10]) {
      for (const p of [partida, null]) {
        this.#tempo = t;
        this.desenhar(renderer, g, 1, 0, { partida: p, recorde: 99999, sim: true });
      }
    }
    // O navegador só desenha de fato uma folha que ninguém vê quando alguém a lê.
    g.getImageData(0, 0, 1, 1);
    this.#tempo = 0;
  }

  /** `g` já no quadro de 1440 × 1080. */
  desenhar(renderer: WebGLRenderer, g: CanvasRenderingContext2D, aspecto: number, dt: number, chamada: Chamada): void {
    this.#tempo += dt;
    const t = this.#tempo;
    const entra = saidaCubica(limitar(t / 0.9, 0, 1));
    const camera = this.#camera;
    camera.aspect = aspecto;
    camera.position.set(0, misturar(-4.5, -0.12, entra), 7.3);
    camera.rotation.set(0, 0, 0);
    camera.updateProjectionMatrix();
    this.#ceu.material.uniforms['deslocar']!.value = 0.16 + t * 0.006;
    this.#estrela.rotation.y = -0.2 + t * 1.15;
    this.#anel.rotation.z = 0.35 - t * 0.32;
    this.#anel.rotation.y = Math.sin(t * 0.5) * 0.12;
    renderer.render(this.#cena, camera);
    this.#chamar(g, chamada);
  }

  #chamar(g: CanvasRenderingContext2D, { partida, recorde, sim }: Chamada): void {
    const chegou = limitar((this.#tempo - 1) * 2, 0, 1);
    const pulsa = 0.62 + 0.38 * Math.sin(this.#tempo * TAU * 0.8);
    const letra = { cor: '#f4f6ff', tipo: 'vazada', alinhar: 'centro', peso: 1.45, relevo: 'rgba(20,24,110,.6)' } as const;
    const opcao = (texto: string, lugar: { x: number; y: number; l: number }, acesa: boolean) => {
      // A escolhida brilha sempre: piscando até sumir, pareceria a apagada.
      g.globalAlpha = chegou * (acesa ? 0.75 + pulsa * 0.25 : 0.5);
      const luz = acesa ? { tipo: 'cheia', cor: '#fbffe0', brilho: 'rgba(214,240,60,.95)' } as const : {};
      escrever(g, texto, lugar.x + lugar.l / 2, lugar.y + 22, { ...letra, ...luz, altura: 46 });
    };
    if (partida) {
      opcao('CONTINUE', CONTINUAR, sim);
      opcao('NEW GAME', NOVO, !sim);
    } else {
      g.globalAlpha = chegou * pulsa;
      escrever(g, 'PRESS START', 724, 975, { ...letra, altura: 46 });
    }
    g.globalAlpha = chegou;
    if (recorde) {
      escrever(g, `HI-SCORE ${String(recorde).padStart(5, '0')}`, 1372, 54, { ...letra, altura: 30, alinhar: 'direita', peso: 1.3 });
    }
    g.globalAlpha = 1;
  }
}
