import { afterEach, describe, expect, it, vi } from 'vitest';
import { SomJogo } from '../src/motor/som';

class Parametro {
  value = 1;
  setValueAtTime(v: number) { this.value = v; }
  setTargetAtTime(v: number) { this.value = v; }
  linearRampToValueAtTime(v: number) { this.value = v; }
  exponentialRampToValueAtTime() {}
}

/** Nó de áudio de mentira: sabe a quem está ligado, para somar o volume até a saída. */
class No {
  gain = new Parametro();
  frequency = new Parametro();
  Q = new Parametro();
  threshold = new Parametro();
  ratio = new Parametro();
  destino: No | null = null;
  constructor(readonly tipo: string) {}
  connect(n: No) { return (this.destino = n); }
  disconnect() {}
  start() {}
  stop() {}
  /** Volume que chega ao alto-falante. */
  get chega(): number {
    if (this.tipo === 'alto-falante') return 1;
    return this.destino ? (this.tipo === 'gain' ? this.gain.value : 1) * this.destino.chega : 0;
  }
}

const nos: No[] = [];
const novo = (tipo: string) => {
  const n = new No(tipo);
  nos.push(n);
  return n;
};
class AudioFalso {
  state = 'running';
  currentTime = 0;
  sampleRate = 100;
  destination = novo('alto-falante');
  createGain = () => novo('gain');
  createDynamicsCompressor = () => novo('compressor');
  createBiquadFilter = () => novo('filtro');
  createOscillator = () => novo('oscilador');
  createBufferSource = () => novo('ruido');
  createBuffer = (_: number, n: number) => ({ getChannelData: () => new Float32Array(n) });
}

afterEach(() => vi.unstubAllGlobals());

describe('abertura do áudio', () => {
  const abertos: AudioParado[] = [];
  class AudioParado extends AudioFalso {
    override state = 'suspended';
    resume = async () => void (this.state = 'running');
    constructor() {
      super();
      abertos.push(this);
    }
  }

  it('abre no carregamento e o primeiro toque só libera o que já está pronto', () => {
    vi.stubGlobal('AudioContext', AudioParado);
    abertos.length = 0;
    const som = new SomJogo();
    som.preparar();
    expect(abertos.map(a => a.state)).toEqual(['suspended']);
    som.ligar();
    som.ligar();
    expect(abertos.map(a => a.state)).toEqual(['running']);
  });

  it('não derruba o carregamento em computador sem som', () => {
    vi.stubGlobal('AudioContext', class { constructor() { throw new Error('sem placa'); } });
    const som = new SomJogo();
    som.preparar();
    som.ligar();
    som.tocar('confirmar');
  });
});

describe('som na pausa', () => {
  it('cala o vento e a neve, mas não os botões nem a amostra de volume', () => {
    vi.stubGlobal('AudioContext', AudioFalso);
    vi.useFakeTimers();
    nos.length = 0;
    const som = new SomJogo();
    som.ligar();
    som.continuo('vento').ajustar(1);
    const vento = nos.filter(n => n.tipo === 'ruido');
    const ouvir = () => Math.max(...vento.map(n => n.chega));
    expect(ouvir()).toBeGreaterThan(0);

    som.silenciar(true);
    expect(ouvir()).toBe(0);
    const antes = nos.length;
    som.tocar('mover');
    som.volume = 0.5;
    som.amostra();
    expect(ouvir()).toBe(0);
    // O volume de cada toque, depois do envelope dele.
    const saidas = nos.slice(antes).filter(n => n.tipo === 'gain' && n.destino!.tipo === 'gain' && !nos.slice(antes).includes(n.destino!));
    expect(saidas).toHaveLength(2);
    for (const s of saidas) expect(s.chega).toBeCloseTo(0.5);

    som.silenciar(false);
    expect(ouvir()).toBeCloseTo(0.5);
    vi.useRealTimers();
  });
});
