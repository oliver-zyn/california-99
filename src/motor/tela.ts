import { LinearSRGBColorSpace, PCFShadowMap, WebGLRenderer } from 'three';
import { definirAlturaDaTela } from './efeitos/particulas';

const MAXIMO_DE_PIXELS = 2560 * 1440;

/** Telas empilhadas do jogo: mundo 3D, painel, menu e botões. Cuida do tamanho e do modo 4:3. */
export class Tela {
  readonly renderer: WebGLRenderer;
  readonly painel: HTMLCanvasElement;
  readonly menu: HTMLCanvasElement;
  readonly g: CanvasRenderingContext2D;
  readonly botoes: HTMLElement;
  aspecto = 16 / 9;
  /** Pixels de CSS por unidade do painel (a tela tem 1080 unidades de altura). */
  unidade = 1;
  aoMudar: () => void = () => undefined;
  #quatroPorTres = false;

  constructor(readonly raiz: HTMLElement) {
    const mundo = document.createElement('canvas');
    this.painel = document.createElement('canvas');
    this.menu = document.createElement('canvas');
    this.botoes = document.createElement('div');
    this.botoes.className = 'botoes';
    for (const tela of [mundo, this.painel, this.menu]) tela.setAttribute('aria-hidden', 'true');
    raiz.append(mundo, this.painel, this.menu, this.botoes);
    this.g = this.menu.getContext('2d')!;
    this.renderer = new WebGLRenderer({ canvas: mundo, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false;
    addEventListener('resize', () => this.medir());
    this.medir();
  }

  set quatroPorTres(sim: boolean) {
    this.#quatroPorTres = sim;
    this.medir();
  }

  medir(): void {
    let l = Math.max(320, innerWidth);
    let a = Math.max(240, innerHeight);
    if (this.#quatroPorTres) {
      if (l * 3 > a * 4) l = Math.round((a * 4) / 3);
      else a = Math.round((l * 3) / 4);
    }
    this.raiz.style.width = `${l}px`;
    this.raiz.style.height = `${a}px`;
    this.raiz.style.setProperty('--u', `${a / 1080}px`);
    const densidade = Math.min(devicePixelRatio || 1, 2, Math.sqrt(MAXIMO_DE_PIXELS / (l * a)));
    this.aspecto = l / a;
    this.unidade = a / 1080;
    this.renderer.setPixelRatio(densidade);
    this.renderer.setSize(l, a, false);
    for (const tela of [this.painel, this.menu]) {
      tela.width = Math.round(l * densidade);
      tela.height = Math.round(a * densidade);
    }
    definirAlturaDaTela(a * densidade);
    this.aoMudar();
  }

  /** Botões invisíveis por cima do desenho do menu, para mouse, toque e leitor de tela. */
  porBotoes(lista: readonly Botao[]): void {
    this.botoes.replaceChildren(
      ...lista.map(({ rotulo, x, y, l, a, aoClicar }) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', rotulo);
        b.tabIndex = -1;
        b.style.left = `calc(50% + ${x - 720} * var(--u))`;
        b.style.top = `calc(${y} * var(--u))`;
        b.style.width = `calc(${l} * var(--u))`;
        b.style.height = `calc(${a} * var(--u))`;
        b.addEventListener('click', aoClicar);
        return b;
      }),
    );
  }
}

/** Retângulo no quadro 4:3 de 1440 × 1080, centrado na tela. */
export interface Botao {
  rotulo: string;
  x: number;
  y: number;
  l: number;
  a: number;
  aoClicar: () => void;
}
