/** Um efeito gerado na hora: recebe o contexto de áudio, a saída e o instante de começo. */
export type Receita = (a: Oficina, saida: AudioNode, t: number, tom: number) => void;

export interface SomContinuo {
  /** Volume de 0 a 1 e tom (1 é o normal). Pode chamar a cada passo: o som desliza até lá. */
  ajustar(volume: number, tom?: number): void;
  parar(): void;
}

export interface Som {
  /** Toca um efeito curto. Nome desconhecido não faz nada. */
  tocar(nome: string, opcoes?: { volume?: number; tom?: number }): void;
  /** Som que não para, como vento ou motor: `vento`, `neve`, `motor`. Começa mudo. */
  continuo(nome: string): SomContinuo;
  /** Ensina um efeito novo para `tocar`. */
  receita(nome: string, receita: Receita): void;
}

/** Peças prontas para montar um efeito. */
export class Oficina {
  readonly ruido: AudioBuffer;

  constructor(readonly audio: BaseAudioContext) {
    const tamanho = audio.sampleRate * 2;
    this.ruido = audio.createBuffer(1, tamanho, audio.sampleRate);
    const dados = this.ruido.getChannelData(0);
    for (let i = 0; i < tamanho; i++) dados[i] = Math.random() * 2 - 1;
  }

  /** Volume que sobe em `ataque` e some em `duracao`. */
  envelope(saida: AudioNode, t: number, pico: number, duracao: number, ataque = 0.005): GainNode {
    const g = this.audio.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(pico, t + ataque);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duracao);
    g.connect(saida);
    return g;
  }

  nota(saida: AudioNode, t: number, de: number, ate: number, duracao: number, forma: OscillatorType = 'sine'): void {
    const o = this.audio.createOscillator();
    o.type = forma;
    o.frequency.setValueAtTime(de, t);
    if (ate !== de) o.frequency.exponentialRampToValueAtTime(Math.max(1, ate), t + duracao);
    o.connect(saida);
    o.start(t);
    o.stop(t + duracao + 0.05);
  }

  chiado(
    saida: AudioNode,
    t: number,
    duracao: number,
    filtro: BiquadFilterType,
    de: number,
    ate = de,
    q = 1,
  ): void {
    const fonte = this.audio.createBufferSource();
    fonte.buffer = this.ruido;
    fonte.loop = true;
    const f = this.audio.createBiquadFilter();
    f.type = filtro;
    f.Q.value = q;
    f.frequency.setValueAtTime(de, t);
    if (ate !== de) f.frequency.exponentialRampToValueAtTime(Math.max(20, ate), t + duracao);
    fonte.connect(f).connect(saida);
    fonte.start(t, Math.random() * 1.5);
    fonte.stop(t + duracao + 0.05);
  }
}

const RECEITAS: Record<string, Receita> = {
  mover(a, s, t, tom) {
    a.nota(a.envelope(s, t, 0.16, 0.07), t, 620 * tom, 880 * tom, 0.05, 'square');
  },
  confirmar(a, s, t, tom) {
    a.nota(a.envelope(s, t, 0.17, 0.12), t, 520 * tom, 780 * tom, 0.09, 'square');
    a.nota(a.envelope(s, t + 0.08, 0.17, 0.3), t + 0.08, 1040 * tom, 1040 * tom, 0.25, 'square');
    a.chiado(a.envelope(s, t, 0.1, 0.35), t, 0.35, 'bandpass', 900, 5200, 1.4);
  },
  voltar(a, s, t, tom) {
    a.nota(a.envelope(s, t, 0.16, 0.18), t, 700 * tom, 320 * tom, 0.15, 'square');
  },
  carregou(a, s, t, tom) {
    a.nota(a.envelope(s, t, 0.09, 0.1), t, 1250 * tom, 1250 * tom, 0.06, 'triangle');
  },
  zunido(a, s, t, tom) {
    a.chiado(a.envelope(s, t, 0.5, 0.75, 0.3), t, 0.75, 'bandpass', 260 * tom, 2600 * tom, 1.1);
  },
  estrela(a, s, t, tom) {
    [0, 4, 7, 12, 16].forEach((semitom, i) => {
      const f = 880 * tom * 2 ** (semitom / 12);
      a.nota(a.envelope(s, t + i * 0.055, 0.16, 0.45), t + i * 0.055, f, f, 0.42, 'triangle');
      a.nota(a.envelope(s, t + i * 0.055, 0.05, 0.3), t + i * 0.055, f * 2.01, f * 2.01, 0.28);
    });
  },
  bonus(a, s, t, tom) {
    [0, 7, 12].forEach((semitom, i) => {
      const f = 523 * tom * 2 ** (semitom / 12);
      a.nota(a.envelope(s, t + i * 0.07, 0.12, 0.35), t + i * 0.07, f, f, 0.3, 'sawtooth');
    });
  },
  pulo(a, s, t, tom) {
    a.chiado(a.envelope(s, t, 0.4, 0.28, 0.02), t, 0.28, 'bandpass', 500 * tom, 2400 * tom, 0.9);
    a.nota(a.envelope(s, t, 0.35, 0.12), t, 170 * tom, 70, 0.1);
  },
  pouso(a, s, t, tom) {
    a.nota(a.envelope(s, t, 0.8, 0.26), t, 120 * tom, 38, 0.2);
    a.chiado(a.envelope(s, t, 0.6, 0.4), t, 0.4, 'lowpass', 2600 * tom, 260, 0.6);
  },
  batida(a, s, t, tom) {
    a.nota(a.envelope(s, t, 1, 0.4), t, 150 * tom, 30, 0.32, 'triangle');
    a.chiado(a.envelope(s, t, 0.9, 0.3), t, 0.3, 'lowpass', 1800, 160, 1.2);
    a.chiado(a.envelope(s, t + 0.03, 0.4, 0.7), t + 0.03, 0.7, 'bandpass', 900, 240, 0.7);
  },
  lataria(a, s, t, tom) {
    for (const [f, v] of [[212, 0.5], [347, 0.34], [533, 0.22], [811, 0.13]] as const) {
      a.nota(a.envelope(s, t, v, 0.9), t, f * tom, f * tom * 0.985, 0.85, 'triangle');
    }
    a.nota(a.envelope(s, t, 1, 0.3), t, 110, 34, 0.25);
    a.chiado(a.envelope(s, t, 0.7, 0.25), t, 0.25, 'highpass', 1400);
  },
  fim(a, s, t, tom) {
    [12, 7, 4, 0].forEach((semitom, i) => {
      const f = 262 * tom * 2 ** (semitom / 12);
      a.nota(a.envelope(s, t + i * 0.24, 0.16, 0.6), t + i * 0.24, f, f, 0.5, 'sawtooth');
    });
  },
};

interface Camada {
  filtro: BiquadFilterType;
  frequencia: number;
  q: number;
  forma?: OscillatorType;
}

/** Cada som contínuo é ruído filtrado, com ou sem um oscilador junto. */
const CONTINUOS: Record<string, Camada[]> = {
  vento: [
    { filtro: 'bandpass', frequencia: 520, q: 0.7 },
    { filtro: 'bandpass', frequencia: 1500, q: 2.5 },
  ],
  neve: [
    { filtro: 'bandpass', frequencia: 2900, q: 0.6 },
    { filtro: 'lowpass', frequencia: 380, q: 0.8 },
  ],
  motor: [
    { filtro: 'lowpass', frequencia: 220, q: 0.9 },
    { filtro: 'lowpass', frequencia: 58, q: 1, forma: 'sawtooth' },
  ],
};

const MUDO: SomContinuo = { ajustar() {}, parar() {} };

/** Efeitos sonoros gerados por código. Só faz barulho depois de `ligar`, num clique ou tecla. */
export class SomJogo implements Som {
  #audio: AudioContext | null = null;
  #oficina: Oficina | null = null;
  #saida: GainNode | null = null;
  /** Só os sons contínuos passam por aqui: a pausa cala estes e deixa os botões soarem. */
  #cenario: GainNode | null = null;
  #volume = 0.8;
  #calado = false;
  readonly #receitas = new Map(Object.entries(RECEITAS));
  readonly #vivos = new Set<SomContinuo>();

  constructor(private readonly mudo = false) {}

  /** Monta tudo ainda no carregamento: abrir o áudio segura a página por 50 ms, e no primeiro toque isso apareceria. */
  preparar(): void {
    if (this.mudo || this.#audio) return;
    try {
      this.#audio = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      // Sem placa de som o jogo abre mudo.
      return;
    }
    const limite = this.#audio.createDynamicsCompressor();
    limite.threshold.value = -10;
    limite.ratio.value = 6;
    limite.connect(this.#audio.destination);
    this.#saida = this.#audio.createGain();
    this.#saida.gain.value = this.#volume;
    this.#saida.connect(limite);
    this.#cenario = this.#audio.createGain();
    this.#cenario.gain.value = this.#calado ? 0 : 1;
    this.#cenario.connect(this.#saida);
    this.#oficina = new Oficina(this.#audio);
  }

  /** O navegador só libera áudio depois de um gesto do jogador. */
  ligar(): void {
    this.preparar();
    if (this.#audio?.state === 'suspended') void this.#audio.resume();
  }

  set volume(v: number) {
    this.#volume = v;
    if (this.#audio && this.#saida) this.#saida.gain.setTargetAtTime(v, this.#audio.currentTime, 0.03);
  }

  receita(nome: string, receita: Receita): void {
    this.#receitas.set(nome, receita);
  }

  tocar(nome: string, { volume = 1, tom = 1 }: { volume?: number; tom?: number } = {}): void {
    const receita = this.#receitas.get(nome);
    if (!receita || !this.#audio || !this.#oficina || !this.#saida || this.#audio.state !== 'running') return;
    const g = this.#audio.createGain();
    g.gain.value = volume;
    g.connect(this.#saida);
    // Repetição idêntica soa artificial: cada toque sai com o tom um pouco diferente.
    receita(this.#oficina, g, this.#audio.currentTime + 0.002, tom * (0.96 + Math.random() * 0.08));
    setTimeout(() => g.disconnect(), 4000);
  }

  continuo(nome: string): SomContinuo {
    const camadas = CONTINUOS[nome];
    if (!camadas) return MUDO;
    let montado: ReturnType<SomJogo['montar']> | null = null;
    let parado = false;
    const som: SomContinuo = {
      ajustar: (volume, tom = 1) => {
        // O áudio pode ser liberado só depois de a fase começar.
        if (parado || (!montado && !(montado = this.montar(camadas)))) return;
        const { audio, saida, partes } = montado;
        saida.gain.setTargetAtTime(volume, audio.currentTime, 0.05);
        for (const p of partes) p.alvo.setTargetAtTime(p.base * tom, audio.currentTime, 0.05);
      },
      parar: () => {
        parado = true;
        this.#vivos.delete(som);
        if (!montado) return;
        const { audio, saida, partes } = montado;
        saida.gain.setTargetAtTime(0, audio.currentTime, 0.05);
        for (const p of partes) p.fonte.stop(audio.currentTime + 0.4);
        setTimeout(() => saida.disconnect(), 600);
      },
    };
    this.#vivos.add(som);
    return som;
  }

  private montar(camadas: Camada[]) {
    const audio = this.#audio;
    const oficina = this.#oficina;
    if (!audio || !oficina || !this.#cenario) return null;
    const saida = audio.createGain();
    saida.gain.value = 0;
    saida.connect(this.#cenario);
    const partes = camadas.map(camada => {
      const filtro = audio.createBiquadFilter();
      filtro.type = camada.filtro;
      filtro.frequency.value = camada.forma ? 900 : camada.frequencia;
      filtro.Q.value = camada.q;
      filtro.connect(saida);
      if (camada.forma) {
        const o = audio.createOscillator();
        o.type = camada.forma;
        o.frequency.value = camada.frequencia;
        o.connect(filtro);
        o.start();
        return { fonte: o as AudioScheduledSourceNode, alvo: o.frequency, base: camada.frequencia };
      }
      const f = audio.createBufferSource();
      f.buffer = oficina.ruido;
      f.loop = true;
      f.connect(filtro);
      f.start(0, Math.random());
      return { fonte: f as AudioScheduledSourceNode, alvo: filtro.frequency, base: camada.frequencia };
    });
    return { audio, saida, partes };
  }

  pararContinuos(): void {
    for (const som of [...this.#vivos]) som.parar();
  }

  /** Na pausa, vento e motor param junto com o jogo. */
  silenciar(sim: boolean): void {
    this.#calado = sim;
    if (this.#audio && this.#cenario) this.#cenario.gain.setTargetAtTime(sim ? 0 : 1, this.#audio.currentTime, 0.04);
  }

  /** Um toque para o jogador ouvir o volume escolhido. */
  amostra(): void {
    this.tocar('estrela');
  }
}

export const SOM_MUDO: Som = { tocar() {}, continuo: () => MUDO, receita() {} };
