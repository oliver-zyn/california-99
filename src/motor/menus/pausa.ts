import type { Ajustes } from '../ajustes';
import type { Musica } from '../musica';
import { escrever, larguraDoTexto, type Estilo } from '../painel/fonte';

/** Texto com a letra do jogo dentro de um botão HTML. O leitor de tela lê o `aria-label` do botão. */
function letreiro(texto: string, unidades: number, estilo: Partial<Estilo> = {}): HTMLCanvasElement {
  const altura = 64;
  const tela = document.createElement('canvas');
  tela.width = Math.ceil(larguraDoTexto(texto, altura) + altura * 0.6);
  tela.height = Math.ceil(altura * 1.8);
  tela.style.height = `calc(${unidades * 1.8} * var(--u))`;
  tela.setAttribute('aria-hidden', 'true');
  escrever(tela.getContext('2d')!, texto, altura * 0.2, altura * 0.45, { altura, ...estilo });
  return tela;
}

export interface OpcoesDaPausa {
  ajustes: Ajustes;
  musica: Musica;
  aoAjustar: () => void;
  aoTestarEfeito: () => void;
  aoContinuar: () => void;
  aoSair: () => void;
  aoSoar: (som: 'mover' | 'confirmar') => void;
}

/** Menu de pausa em HTML: volumes, música do jogador, tela 4:3. Funciona com mouse, teclas e controle. */
export class Pausa {
  readonly #caixa: HTMLDivElement;
  readonly #arquivo: HTMLInputElement;
  readonly #aviso: HTMLParagraphElement;
  readonly #nome: HTMLSpanElement;
  readonly #tirar: HTMLButtonElement;

  constructor(
    raiz: HTMLElement,
    private readonly o: OpcoesDaPausa,
  ) {
    const caixa = document.createElement('div');
    caixa.className = 'pausa';
    caixa.hidden = true;
    caixa.setAttribute('role', 'dialog');
    caixa.setAttribute('aria-modal', 'true');
    caixa.setAttribute('aria-label', 'Pausa');
    this.#caixa = caixa;

    const titulo = letreiro('PAUSE', 62, { tipo: 'vazada', cor: '#f1f1ff', brilho: 'rgba(190,195,255,.8)', peso: 1.45 });
    titulo.className = 'titulo';

    this.#arquivo = document.createElement('input');
    this.#arquivo.type = 'file';
    this.#arquivo.accept = 'audio/*,.mp3,.m4a,.ogg,.flac,.wav';
    this.#arquivo.hidden = true;
    this.#arquivo.addEventListener('change', () => void this.#trocarMusica());

    this.#aviso = document.createElement('p');
    this.#aviso.className = 'aviso';
    this.#aviso.setAttribute('role', 'status');
    this.#nome = document.createElement('span');
    this.#nome.className = 'nome';
    this.#tirar = this.#botao('TIRAR ARQUIVO', () => {
      void this.o.musica.esquecer().then(() => this.atualizar());
      this.#aviso.textContent = '';
      this.#focar(0);
    });

    caixa.append(
      titulo,
      this.#botao('CONTINUAR', o.aoContinuar),
      this.#volume('MÚSICA', 'musica'),
      this.#volume('EFEITOS', 'efeitos'),
      this.#botao('USAR MINHA MÚSICA', () => this.#arquivo.click()),
      this.#nome,
      this.#tirar,
      this.#chave('TELA 4:3', 'quatroPorTres'),
      this.#chave('TREMOR DA CÂMERA', 'tremor'),
      this.#botao('SAIR PARA O MENU', o.aoSair),
      this.#aviso,
      this.#arquivo,
    );
    raiz.append(caixa);
    this.atualizar();
  }

  get aberta(): boolean {
    return !this.#caixa.hidden;
  }

  abrir(): void {
    this.#aviso.textContent = '';
    this.atualizar();
    this.#caixa.hidden = false;
    this.#focar(0);
  }

  fechar(): void {
    this.#caixa.hidden = true;
  }

  atualizar(): void {
    const { nome } = this.o.musica;
    this.#nome.textContent = nome ?? '';
    this.#nome.hidden = this.#tirar.hidden = !nome;
    for (const e of this.#caixa.querySelectorAll<HTMLInputElement>('input[type=range]')) {
      e.value = String(Math.round(this.o.ajustes[e.name as 'musica' | 'efeitos'] * 100));
      e.style.setProperty('--cheio', `${e.value}%`);
    }
    for (const b of this.#caixa.querySelectorAll<HTMLButtonElement>('[role=switch]')) {
      b.setAttribute('aria-checked', String(this.o.ajustes[b.name as 'quatroPorTres' | 'tremor']));
    }
  }

  /** Direção e confirmação vindas das ações do jogo (teclado e controle). */
  navegar(x: number, y: number, confirmar: boolean): void {
    const itens = this.#itens();
    const atual = Math.max(0, itens.indexOf(document.activeElement as HTMLElement));
    if (y !== 0) {
      this.#focar(atual - y);
      this.o.aoSoar('mover');
    }
    const item = itens[atual]!;
    if (x !== 0 && item instanceof HTMLInputElement) {
      item.value = String(Number(item.value) + x * 10);
      item.dispatchEvent(new Event('input', { bubbles: true }));
      item.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (confirmar && item instanceof HTMLButtonElement) item.click();
  }

  #itens(): HTMLElement[] {
    return [...this.#caixa.querySelectorAll<HTMLElement>('button, input[type=range]')].filter(e => !e.hidden);
  }

  #focar(indice: number): void {
    const itens = this.#itens();
    itens[(indice + itens.length) % itens.length]?.focus();
  }

  #botao(texto: string, aoClicar: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', texto.charAt(0) + texto.slice(1).toLowerCase());
    b.append(letreiro(texto, 30));
    b.addEventListener('click', () => {
      this.o.aoSoar('confirmar');
      aoClicar();
    });
    return b;
  }

  #chave(texto: string, nome: 'quatroPorTres' | 'tremor'): HTMLButtonElement {
    const b = this.#botao(texto, () => {
      this.o.ajustes[nome] = !this.o.ajustes[nome];
      this.atualizar();
      this.o.aoAjustar();
    });
    b.name = nome;
    b.setAttribute('role', 'switch');
    return b;
  }

  #volume(texto: string, nome: 'musica' | 'efeitos'): HTMLLabelElement {
    const rotulo = document.createElement('label');
    const barra = document.createElement('input');
    barra.type = 'range';
    barra.min = '0';
    barra.max = '100';
    barra.step = '5';
    barra.name = nome;
    barra.setAttribute('aria-label', `Volume: ${texto.toLowerCase()}`);
    barra.addEventListener('input', () => {
      this.o.ajustes[nome] = Number(barra.value) / 100;
      barra.style.setProperty('--cheio', `${barra.value}%`);
      this.o.aoAjustar();
    });
    if (nome === 'efeitos') barra.addEventListener('change', () => this.o.aoTestarEfeito());
    rotulo.append(letreiro(texto, 30), barra);
    return rotulo;
  }

  async #trocarMusica(): Promise<void> {
    const arquivo = this.#arquivo.files?.[0];
    this.#arquivo.value = '';
    if (!arquivo) return;
    const lembrou = await this.o.musica.escolher(arquivo);
    this.#aviso.textContent = lembrou ? '' : 'O navegador não deixou guardar o arquivo: ele vale só até fechar a página.';
    this.atualizar();
  }
}
