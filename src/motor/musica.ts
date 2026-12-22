const VIDEO = 'YlUKcNNmywk';
const BANCO = 'california99';
const TABELA = 'arquivos';
const CHAVE = 'musica';

interface Tocador {
  setVolume(v: number): void;
  playVideo(): void;
  destroy(): void;
}

interface ApiYouTube {
  Player: new (
    alvo: HTMLElement,
    opcoes: {
      width: number;
      height: number;
      videoId: string;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: { onReady?: (e: { target: Tocador }) => void };
    },
  ) => unknown;
}

declare global {
  interface Window {
    YT?: ApiYouTube;
    onYouTubeIframeAPIReady?: () => void;
  }
}

function abrirBanco(): Promise<IDBDatabase> {
  return new Promise((resolver, rejeitar) => {
    const pedido = indexedDB.open(BANCO, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(TABELA);
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => rejeitar(pedido.error);
  });
}

async function noBanco<T>(modo: IDBTransactionMode, usar: (t: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const banco = await abrirBanco();
  try {
    return await new Promise<T>((resolver, rejeitar) => {
      const transacao = banco.transaction(TABELA, modo);
      const pedido = usar(transacao.objectStore(TABELA));
      transacao.oncomplete = () => resolver(pedido.result);
      transacao.onerror = () => rejeitar(transacao.error);
      transacao.onabort = () => rejeitar(transacao.error);
    });
  } finally {
    banco.close();
  }
}

/**
 * Música de fundo. Com um arquivo do jogador (guardado só no navegador dele), toca o arquivo.
 * Sem arquivo, abre o player oficial do YouTube, sempre visível, como os termos dele pedem.
 */
export class Musica {
  /** Nome do arquivo do jogador, ou null se não houver. */
  nome: string | null = null;
  aoMudar: () => void = () => undefined;

  readonly #audio = new Audio();
  #volume = 0.6;
  #tocando = false;
  #endereco: string | null = null;
  #tocador: Tocador | null = null;
  #caixa: HTMLElement | null = null;

  constructor(
    private readonly lugar: HTMLElement,
    private readonly mudo = false,
  ) {
    this.#audio.loop = true;
    this.#audio.preload = 'auto';
  }

  get noYouTube(): boolean {
    return this.#caixa !== null;
  }

  /** Lugar do player, em pixels a partir do canto de cima à esquerda do jogo; undefined sem player. */
  get lugarDoPlayer(): { esquerda: number; fundo: number } | undefined {
    const c = this.#caixa;
    return c ? { esquerda: c.offsetLeft, fundo: c.offsetTop + c.offsetHeight } : undefined;
  }

  /** Procura o arquivo guardado numa visita anterior. */
  async lembrar(): Promise<void> {
    try {
      const arquivo = await noBanco<unknown>('readonly', t => t.get(CHAVE));
      if (arquivo instanceof File) this.#usar(arquivo);
    } catch {
      // Navegador sem IndexedDB (janela anônima de alguns): segue sem arquivo.
    }
  }

  /** Chame dentro de um clique ou tecla. */
  tocar(): void {
    if (this.mudo) return;
    this.#tocando = true;
    if (this.#endereco) {
      this.#fecharYouTube();
      this.#audio.volume = this.#volume;
      void this.#audio.play().catch(() => undefined);
    } else {
      this.#abrirYouTube();
    }
  }

  set volume(v: number) {
    this.#volume = v;
    this.#audio.volume = v;
    this.#tocador?.setVolume(v * 100);
  }

  /** Troca a música pelo arquivo escolhido. Devolve se deu para lembrar dele na próxima visita. */
  async escolher(arquivo: File): Promise<boolean> {
    // Guarda antes de mostrar: quem vê o nome já pode fechar a página.
    const lembrou = await noBanco('readwrite', t => t.put(arquivo, CHAVE)).then(
      () => true,
      () => false,
    );
    this.#usar(arquivo);
    this.tocar();
    return lembrou;
  }

  async esquecer(): Promise<void> {
    // Apaga antes de tirar o nome da tela, pelo mesmo motivo. Se não der, não havia nada guardado.
    await noBanco('readwrite', t => t.delete(CHAVE)).catch(() => undefined);
    this.#audio.pause();
    this.#audio.removeAttribute('src');
    if (this.#endereco) URL.revokeObjectURL(this.#endereco);
    this.#endereco = null;
    this.nome = null;
    this.aoMudar();
    if (this.#tocando) this.tocar();
  }

  #usar(arquivo: File): void {
    if (this.#endereco) URL.revokeObjectURL(this.#endereco);
    this.#endereco = URL.createObjectURL(arquivo);
    this.#audio.src = this.#endereco;
    this.nome = arquivo.name;
    this.aoMudar();
  }

  #abrirYouTube(): void {
    if (this.#caixa) {
      this.#tocador?.playVideo();
      return;
    }
    const caixa = document.createElement('div');
    caixa.className = 'youtube';
    const alvo = document.createElement('div');
    caixa.append(alvo);
    this.lugar.append(caixa);
    this.#caixa = caixa;

    const criar = () => {
      if (this.#caixa !== caixa || !window.YT) return;
      new window.YT.Player(alvo, {
        width: 256,
        height: 200,
        videoId: VIDEO,
        host: 'https://www.youtube-nocookie.com',
        playerVars: { autoplay: 1, loop: 1, playlist: VIDEO, playsinline: 1, rel: 0 },
        events: {
          onReady: ({ target }) => {
            if (this.#caixa !== caixa) return target.destroy();
            this.#tocador = target;
            target.setVolume(this.#volume * 100);
            target.playVideo();
          },
        },
      });
    };
    if (window.YT?.Player) return criar();
    window.onYouTubeIframeAPIReady = criar;
    if (document.querySelector('script[data-youtube]')) return;
    const roteiro = document.createElement('script');
    roteiro.src = 'https://www.youtube.com/iframe_api';
    roteiro.dataset['youtube'] = '';
    // Sem internet ou bloqueado: o jogo segue sem música.
    roteiro.onerror = () => {
      roteiro.remove();
      this.#fecharYouTube();
    };
    document.head.append(roteiro);
  }

  #fecharYouTube(): void {
    this.#tocador?.destroy();
    this.#tocador = null;
    this.#caixa?.remove();
    this.#caixa = null;
  }
}
