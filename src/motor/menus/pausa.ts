import type { Ajustes } from '../ajustes';
import { GERAIS, type Indicacao, type LinhaDeControle, TECLAS } from '../controles';
import type { Musica } from '../musica';
import { escrever, larguraDoTexto, type Estilo } from '../painel/fonte';

/** Texto com a letra do jogo dentro de um botão HTML. O leitor de tela lê o `aria-label` do botão. */
export function letreiro(texto: string, unidades: number, estilo: Partial<Estilo> = {}): HTMLCanvasElement {
  const altura = 64;
  const tela = document.createElement('canvas');
  tela.width = Math.ceil(larguraDoTexto(texto, altura) + altura * 0.6);
  tela.height = Math.ceil(altura * 1.8);
  tela.style.height = `calc(${unidades * 1.8} * var(--u))`;
  tela.setAttribute('aria-hidden', 'true');
  escrever(tela.getContext('2d')!, texto, altura * 0.2, altura * 0.45, { altura, ...estilo });
  return tela;
}

type Barra = 'musica' | 'efeitos' | 'sensibilidade';
type Chave = 'quatroPorTres' | 'tremor' | 'inverterY';

export interface OpcoesDaPausa {
  ajustes: Ajustes;
  musica: Musica;
  aoAjustar: () => void;
  aoTestarEfeito: () => void;
  aoContinuar: () => void;
  aoSair: () => void;
  aoSoar: (som: 'mover' | 'confirmar') => void;
}

/** Menu de pausa em HTML: volumes, música do jogador, tela 4:3 e, em outra vista, os controles. Funciona com mouse, teclas e controle. */
export class Pausa {
  readonly #caixa: HTMLDivElement;
  readonly #arquivo: HTMLInputElement;
  readonly #aviso: HTMLParagraphElement;
  readonly #nome: HTMLSpanElement;
  readonly #tirar: HTMLButtonElement;
  readonly #principal: HTMLDivElement;
  readonly #controles: HTMLDivElement;
  readonly #tabela: HTMLTableElement;
  readonly #irAosControles: HTMLButtonElement;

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

    const titulo = (texto: string) => {
      const t = letreiro(texto, 62, { tipo: 'vazada', cor: '#f1f1ff', brilho: 'rgba(190,195,255,.8)', peso: 1.45 });
      t.className = 'titulo';
      return t;
    };
    const vista = () => {
      const v = document.createElement('div');
      v.className = 'vista';
      return v;
    };
    this.#principal = vista();
    this.#controles = vista();
    this.#controles.hidden = true;
    this.#tabela = document.createElement('table');
    this.#irAosControles = this.#botao('CONTROLES', () => this.#trocarVista(true));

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

    this.#principal.append(
      titulo('PAUSE'),
      this.#botao('CONTINUAR', o.aoContinuar),
      this.#barra('MÚSICA', 'musica', 'Volume: música'),
      this.#barra('EFEITOS', 'efeitos', 'Volume: efeitos'),
      this.#botao('USAR MINHA MÚSICA', () => this.#arquivo.click()),
      this.#nome,
      this.#tirar,
      this.#chave('TELA 4:3', 'quatroPorTres'),
      this.#chave('TREMOR DA CÂMERA', 'tremor'),
      this.#irAosControles,
      this.#botao('SAIR PARA O MENU', o.aoSair),
      this.#aviso,
      this.#arquivo,
    );
    this.#controles.append(
      titulo('CONTROLES'),
      this.#tabela,
      this.#barra('SENSIBILIDADE', 'sensibilidade', 'Sensibilidade da câmera'),
      this.#chave('INVERTER VERTICAL', 'inverterY'),
      this.#botao('VOLTAR', () => this.#trocarVista(false)),
    );
    caixa.append(this.#principal, this.#controles);
    raiz.append(caixa);
    this.atualizar();
  }

  get aberta(): boolean {
    return !this.#caixa.hidden;
  }

  /** `controles` são os da fase em andamento. */
  abrir(controles: Indicacao | null): void {
    this.#aviso.textContent = '';
    this.#listar(controles);
    this.#principal.hidden = false;
    this.#controles.hidden = true;
    this.atualizar();
    this.#caixa.hidden = false;
    this.#focar(0);
  }

  fechar(): void {
    this.#caixa.hidden = true;
  }

  /** Dos controles volta para a vista principal. Devolve falso se já estava nela. */
  voltar(): boolean {
    if (this.#controles.hidden) return false;
    this.#trocarVista(false);
    return true;
  }

  #trocarVista(controles: boolean): void {
    this.#principal.hidden = controles;
    this.#controles.hidden = !controles;
    this.#caixa.scrollTop = 0;
    if (controles) this.#focar(0);
    else this.#irAosControles.focus();
  }

  #listar(controles: Indicacao | null): void {
    const linha = (tag: 'th' | 'td', textos: readonly string[], altura: number, cor: string) => {
      const tr = document.createElement('tr');
      for (const texto of textos) {
        const casa = document.createElement(tag);
        const falado = document.createElement('span');
        falado.className = 'voz';
        falado.textContent = texto;
        casa.append(falado, letreiro(texto, altura, { cor }));
        tr.append(casa);
      }
      return tr;
    };
    const cabeca = (texto: string) => linha('th', [texto, 'TECLADO', 'CONTROLE'], 20, '#d8f52e');
    const comandos = (lista: readonly LinhaDeControle[]) =>
      lista.map(([comando, faz]) => linha('td', [faz, TECLAS[comando].teclado, TECLAS[comando].controle], 22, '#f1f1ff'));
    const modos = Object.keys(controles?.controles ?? {});
    this.#tabela.replaceChildren(
      ...modos.flatMap(modo => [cabeca(modo.toUpperCase()), ...comandos(controles!.linhas(modo))]),
      cabeca('SEMPRE'),
      ...comandos(GERAIS),
    );
  }

  atualizar(): void {
    const { nome } = this.o.musica;
    this.#nome.textContent = nome ?? '';
    this.#nome.hidden = this.#tirar.hidden = !nome;
    for (const e of this.#caixa.querySelectorAll<HTMLInputElement>('input[type=range]')) {
      e.value = String(Math.round(this.o.ajustes[e.name as Barra] * 100));
      e.style.setProperty('--cheio', `${e.value}%`);
    }
    for (const b of this.#caixa.querySelectorAll<HTMLButtonElement>('[role=switch]')) {
      b.setAttribute('aria-checked', String(this.o.ajustes[b.name as Chave]));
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
    return [...this.#caixa.querySelectorAll<HTMLElement>('button, input[type=range]')].filter(e => !e.hidden && !e.closest('.vista[hidden]'));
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

  #chave(texto: string, nome: Chave): HTMLButtonElement {
    const b = this.#botao(texto, () => {
      this.o.ajustes[nome] = !this.o.ajustes[nome];
      this.atualizar();
      this.o.aoAjustar();
    });
    b.name = nome;
    b.setAttribute('role', 'switch');
    return b;
  }

  #barra(texto: string, nome: Barra, falado: string): HTMLLabelElement {
    const rotulo = document.createElement('label');
    const barra = document.createElement('input');
    barra.type = 'range';
    barra.min = '0';
    barra.max = '100';
    barra.step = '5';
    barra.name = nome;
    barra.setAttribute('aria-label', falado);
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
