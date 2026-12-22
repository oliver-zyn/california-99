import { type PerspectiveCamera, Vector3 } from 'three';
import { limitar, TAU } from '../../motor/contas';
import { Malha } from '../../motor/painel/instrumentos';
import { ALTO, eixo, FIM, LARGURA, TORRES } from './cabo';

type Linha = [Vector3, Vector3];

/** Linhas da ponte: cabos, pendurais, pista e torres. */
function arame(): Linha[] {
  const linhas: Linha[] = [];
  const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const passo = 25;
  for (let z = -100; z < FIM; z += passo) {
    for (const x of [0, LARGURA]) {
      linhas.push([v(x, eixo(z), z), v(x, eixo(z + passo), z + passo)]);
      linhas.push([v(x, eixo(z), z), v(x, 0, z)]);
      linhas.push([v(x, 0, z), v(x, 0, z + passo)]);
    }
  }
  for (const t of TORRES) {
    for (const x of [-1.5, 1.5, LARGURA - 1.5, LARGURA + 1.5]) linhas.push([v(x, -60, t), v(x, ALTO, t)]);
    for (const y of [22, 25, 45, 48, 68, 73]) linhas.push([v(0, y, t), v(LARGURA, y, t)]);
  }
  return linhas;
}

const VISOR = { x: 36, y: 22, l: 198, a: 232 };

/** A ponte em linhas, vista pela câmera, e o nível de bolha que mostra o equilíbrio. */
export class MalhaDaPonte extends Malha {
  protected override readonly misturados: readonly string[] = ['nivel', 'tombo'];
  camera: PerspectiveCamera | null = null;
  /** -1 a 1: 0 em pé, 1 caindo para a direita da tela. */
  tombo = 0;
  /** Lado para onde se inclinar agora: -1 esquerda, 1 direita, 0 nenhum. */
  incline: -1 | 0 | 1 = 0;
  readonly #linhas = arame();
  readonly #a = new Vector3();
  readonly #b = new Vector3();
  #pisca = 0;
  #relogio = 0;

  constructor() {
    // Sem relevo: as linhas dele ficam fora do quadro, e sobram a régua e as casas de baixo.
    super(() => 1e6);
  }

  override desenhar(g: CanvasRenderingContext2D, dt = 0): void {
    super.desenhar(g);
    const { x, y, l, a } = VISOR;
    const { camera } = this;
    if (camera) {
      const m = camera.matrixWorldInverse;
      const foco = (l * 0.5) / Math.tan((camera.fov * Math.PI) / 360);
      g.save();
      g.beginPath();
      g.rect(x, y, l, a);
      g.clip();
      g.strokeStyle = '#f1f4fb';
      g.lineWidth = 1.5;
      g.beginPath();
      for (const [p, q] of this.#linhas) {
        const u = this.#a.copy(p).applyMatrix4(m);
        const w = this.#b.copy(q).applyMatrix4(m);
        const perto = -0.6;
        if ((u.z > perto && w.z > perto) || Math.min(-u.z, -w.z) > 760) continue;
        if (u.z > perto) u.lerp(w, (perto - u.z) / (w.z - u.z));
        if (w.z > perto) w.lerp(u, (perto - w.z) / (u.z - w.z));
        g.moveTo(x + l / 2 - (u.x / u.z) * foco, y + a / 2 + (u.y / u.z) * foco);
        g.lineTo(x + l / 2 - (w.x / w.z) * foco, y + a / 2 + (w.y / w.z) * foco);
      }
      g.stroke();
      g.restore();
    }

    // Nível: arco com a faixa segura e a agulha.
    const perigo = limitar((Math.abs(this.tombo) - 0.45) / 0.4, 0, 1);
    this.#relogio += dt;
    this.#pisca = (this.#pisca + dt * (3 + perigo * 5)) % 1;
    const cx = x + l / 2;
    const cy = y + 86;
    const r = 74;
    const angulo = (t: number) => -Math.PI / 2 + limitar(t, -1, 1) * 0.95;
    g.lineCap = 'round';
    g.lineWidth = 9;
    g.strokeStyle = 'rgba(10,14,40,.55)';
    g.beginPath();
    g.arc(cx, cy, r, angulo(-1), angulo(1));
    g.stroke();
    g.lineWidth = 5;
    for (const [de, ate, cor] of [[-1, -0.55, '#ff5a30'], [0.55, 1, '#ff5a30'], [-0.55, 0.55, 'rgba(241,244,251,.75)']] as const) {
      g.strokeStyle = cor;
      g.beginPath();
      g.arc(cx, cy, r, angulo(de), angulo(ate));
      g.stroke();
    }
    if (this.incline) {
      // Três setas que correm para o lado de inclinar.
      for (let i = 0; i < 3; i++) {
        const aceso = Math.floor(this.#relogio * 9) % 3 === i;
        const px = cx + this.incline * (14 + i * 24);
        g.strokeStyle = aceso ? '#d9ff1f' : 'rgba(217,255,31,.45)';
        g.lineWidth = 9;
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(px - this.incline * 9, y + 46);
        g.lineTo(px + this.incline * 5, y + 62);
        g.lineTo(px - this.incline * 9, y + 78);
        g.stroke();
      }
    }
    const n = angulo(this.tombo);
    g.fillStyle = perigo > 0 && this.#pisca > 0.5 ? '#ff5a30' : '#d9ff1f';
    g.beginPath();
    g.arc(cx + Math.cos(n) * r, cy + Math.sin(n) * r, 9 + perigo * 3, 0, TAU);
    g.fill();
    g.lineCap = 'butt';
  }
}
