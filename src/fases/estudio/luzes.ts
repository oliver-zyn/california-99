import { AmbientLight, Color, DirectionalLight, Group, PointLight, Vector3 } from 'three';
import { aproximar } from '../../motor/contas';
import { Sol } from '../../motor/luz';
import type { IdSala } from './mapa';

interface Ponto {
  em: readonly [number, number, number];
  cor: string;
  forca: number;
  alcance: number;
  /** Tremula como fogo ou pisca como luz de aviso. */
  vida?: 'fogo' | 'pisca';
}

export interface Clima {
  ambiente: string;
  forcaAmbiente: number;
  chave: string;
  forcaChave: number;
  /** Do chão para a luz principal. */
  direcao: readonly [number, number, number];
  preenchimento: string;
  forcaPreenchimento: number;
  pontos: readonly Ponto[];
}

export const CLIMAS: Record<IdSala, Clima> = {
  patio: {
    ambiente: '#949cbc', forcaAmbiente: 0.55, chave: '#fff0d6', forcaChave: 1.05, direcao: [-0.66, 0.72, -0.4], preenchimento: '#a8b4d8', forcaPreenchimento: 0.22,
    pontos: [
      { em: [-6.2, 5, 90], cor: '#ff2a14', forca: 30, alcance: 16, vida: 'pisca' },
      { em: [-6.2, 5, 166], cor: '#ff2a14', forca: 34, alcance: 16, vida: 'pisca' },
    ],
  },
  espaco: {
    ambiente: '#4a5684', forcaAmbiente: 0.36, chave: '#dfe8ff', forcaChave: 0.5, direcao: [0.5, 0.8, -0.35], preenchimento: '#7a5ac0', forcaPreenchimento: 0.25,
    pontos: [
      { em: [-41, 3.2, 170], cor: '#38ff7a', forca: 46, alcance: 20 },
      { em: [-18, 4, 187], cor: '#ff3a3a', forca: 40, alcance: 22 },
      { em: [-56, 4, 172], cor: '#c04aff', forca: 40, alcance: 20 },
    ],
  },
  cozinha: {
    ambiente: '#b8ac94', forcaAmbiente: 0.66, chave: '#fff2d0', forcaChave: 0.8, direcao: [0.55, 0.75, -0.4], preenchimento: '#ffd8a0', forcaPreenchimento: 0.25,
    pontos: [{ em: [-59, 5, 211], cor: '#ffe0a8', forca: 26, alcance: 22 }],
  },
  castelo: {
    ambiente: '#7c84a8', forcaAmbiente: 0.6, chave: '#d4dcff', forcaChave: 0.72, direcao: [-0.55, 0.75, -0.3], preenchimento: '#5a68a8', forcaPreenchimento: 0.25,
    pontos: [
      { em: [-26, 3.1, 229.2], cor: '#ff8a2a', forca: 44, alcance: 15, vida: 'fogo' },
      { em: [4, 3.1, 239], cor: '#ff8a2a', forca: 44, alcance: 15, vida: 'fogo' },
      { em: [26, 3.1, 229.2], cor: '#ff8a2a', forca: 44, alcance: 15, vida: 'fogo' },
    ],
  },
  atelie: {
    ambiente: '#5c6498', forcaAmbiente: 0.5, chave: '#ffe8bc', forcaChave: 0.75, direcao: [0.35, 0.8, -0.6], preenchimento: '#5a68c0', forcaPreenchimento: 0.3,
    pontos: [
      { em: [24, 4.2, 274], cor: '#ffdc9a', forca: 44, alcance: 14 },
      { em: [12, 4, 280], cor: '#ff7a2a', forca: 26, alcance: 14, vida: 'fogo' },
      { em: [38, 4, 280], cor: '#ff7a2a', forca: 26, alcance: 14, vida: 'fogo' },
    ],
  },
};

const QUANTOS = 3;

/** As mesmas luzes servem a todos os cenários: ao trocar de sala, mudam de lugar e de cor. */
export class Luzes {
  readonly raiz = new Group();
  readonly #ambiente = new AmbientLight();
  /** Uma por sala, só a da vez acesa: a direção de um `Sol` não muda depois de criado. */
  readonly #chaves = Object.fromEntries((Object.keys(CLIMAS) as IdSala[]).map(id => [id, new Sol({ direcao: new Vector3(...CLIMAS[id].direcao), sombra: 34 })])) as Record<IdSala, Sol>;
  #chave = this.#chaves.patio;
  readonly #preenchimento = new DirectionalLight();
  readonly #pontos = Array.from({ length: QUANTOS }, () => new PointLight('#ffffff', 0, 10, 1.6));
  readonly #alvo = { ambiente: new Color(), chave: new Color(), preenchimento: new Color() };
  #clima = CLIMAS.patio;
  #pressa = Infinity;

  constructor() {
    this.raiz.add(this.#ambiente, this.#preenchimento, ...this.#pontos);
    for (const c of Object.values(this.#chaves)) this.raiz.add(c, c.target);
    this.trocar('patio', true);
  }

  trocar(sala: IdSala, jaEstou = false): void {
    this.#clima = CLIMAS[sala];
    this.#pressa = jaEstou ? Infinity : 5;
    const { direcao, ambiente, chave, preenchimento } = this.#clima;
    this.#alvo.ambiente.set(ambiente);
    this.#alvo.chave.set(chave);
    this.#alvo.preenchimento.set(preenchimento);
    const antes = this.#chave;
    this.#chave = this.#chaves[sala];
    this.#chave.color.copy(antes.color);
    this.#chave.intensity = antes.intensity;
    for (const c of Object.values(this.#chaves)) c.visible = c === this.#chave;
    this.#preenchimento.position.set(-direcao[0], 0.5, -direcao[2]);
    this.#pontos.forEach((p, i) => {
      const novo = this.#clima.pontos[i];
      if (!novo) return void (p.intensity = 0);
      p.position.set(...novo.em);
      p.color.set(novo.cor);
      p.distance = novo.alcance;
    });
  }

  atualizar(foco: Vector3, tempo: number, dt: number): void {
    const k = this.#pressa === Infinity ? 1 : 1 - Math.exp(-this.#pressa * dt);
    const c = this.#clima;
    this.#ambiente.color.lerp(this.#alvo.ambiente, k);
    this.#chave.color.lerp(this.#alvo.chave, k);
    this.#preenchimento.color.lerp(this.#alvo.preenchimento, k);
    const forca = (de: number, para: number) => (this.#pressa === Infinity ? para * Math.PI : aproximar(de, para * Math.PI, this.#pressa, dt));
    this.#ambiente.intensity = forca(this.#ambiente.intensity, c.forcaAmbiente);
    this.#chave.intensity = forca(this.#chave.intensity, c.forcaChave);
    this.#preenchimento.intensity = forca(this.#preenchimento.intensity, c.forcaPreenchimento);
    this.#pontos.forEach((p, i) => {
      const q = c.pontos[i];
      if (!q) return;
      const vida = q.vida === 'fogo' ? 0.85 + 0.15 * Math.sin(tempo * 13 + i * 4) * Math.sin(tempo * 7.3 + i) : q.vida === 'pisca' ? (Math.sin(tempo * 5) > -0.2 ? 1 : 0.15) : 1;
      p.intensity = q.forca * vida;
    });
    if (this.#pressa === Infinity) this.#pressa = 5;
    this.#chave.seguir(foco);
  }
}
