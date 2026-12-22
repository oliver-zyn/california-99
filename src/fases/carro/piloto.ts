import { giroCurto, limitar } from '../../motor/contas';
import type { Carro, Volante } from './carro';
import { CANCELAS, COLINA, MIRANTE, naAgua, naRua, PEDRAS_DO_LEITO, type Percurso, PILARES, SAIDA, SALTO } from './percurso';
import { abertura, ALCAS, FAIXAS, TIPOS, type Transito } from './transito';

const ULTIMA_PEDRA = Math.max(...PEDRAS_DO_LEITO.map(p => p.s));

/** Joga sozinho: escolhe a faixa mais vazia, mira adiante e freia para a curva. */
export class Piloto {
  #alvo = 5.65;

  constructor(
    private readonly pista: Percurso,
    private readonly transito: Transito,
  ) {}

  #faixas(s: number): readonly number[] {
    if (naAgua(s) && s <= ULTIMA_PEDRA) return [0, -4, 4];
    if (s > SAIDA - 60 && s < SAIDA + 90) return [0];
    if (naAgua(s)) return [0, -4, 4];
    if (s > COLINA - 30) return s > MIRANTE - 50 ? [0] : [2.6, 0.2, -2.6];
    if (naRua(s)) return [2.6, 0, -2.6, 4.4];
    if (s > ALCAS - 70) return [0, 3.4];
    const a = abertura(this.pista, s);
    return [...FAIXAS, -FAIXAS[0]].map(u => u * a);
  }

  guiar(carro: Carro): Volante {
    const { pista } = this;
    const { s, u } = carro.lugar;
    const v = Math.max(6, carro.rapidez);
    const frente = s + 6 + v * 0.62;

    let melhor = this.#alvo;
    let menor = Infinity;
    // Só se alinha com a rampa depois da última pedra do rio.
    const nasPedras = naAgua(s) && s < ULTIMA_PEDRA + 3;
    for (const [i, faixa] of this.#faixas(nasPedras ? Math.min(frente, ULTIMA_PEDRA) : frente).entries()) {
      let custo = i * 0.5 + Math.abs(faixa - u) * 0.55 + Math.abs(faixa - this.#alvo) * 0.35;
      for (const o of this.transito.perto) {
        const d = o.s - s;
        if (d < -4 || d > 95) continue;
        const dele = Math.cos(o.rumo) * o.v;
        const quando = d / Math.max(2, v - dele);
        if (quando > 3 || quando < -0.2) continue;
        const { largura } = TIPOS[o.tipo];
        const ondeU = o.estado === 'cruza' ? o.u + Math.sin(o.rumo) * o.v * quando : o.u;
        const folga = Math.abs(ondeU - faixa) - largura / 2 - 1.15;
        if (folga < 0) custo += (3.2 - quando) * 9;
        else if (folga < 0.6) custo += 1.5;
      }
      for (const p of PEDRAS_DO_LEITO) if (p.s > s && p.s < s + 60 && Math.abs(p.u - faixa) < p.raio + 1.3) custo += 20;
      if (custo < menor) {
        menor = custo;
        melhor = faixa;
      }
    }
    // Entre os pilares do pedágio não se troca de faixa.
    const nosPilares = PILARES.some(p => p.s - s > -3 && p.s - s < 26);
    if (nosPilares) melhor = this.#faixas(CANCELAS[0]).reduce((a, b) => (Math.abs(b - u) < Math.abs(a - u) ? b : a));
    this.#alvo = melhor;

    const r = pista.rumo(frente);
    const alvo = pista.ponto(frente, melhor, { x: 0, y: 0, z: 0 });
    const rumo = Math.atan2(alvo.x - carro.posicao.x, alvo.z - carro.posicao.z);
    const erro = giroCurto(carro.rumo - carro.deriva * 0.5, rumo);
    const x = limitar(-erro * 4.6 + carro.guinada * 0.1, -1, 1);

    let maximo = 60;
    for (let d = 0; d < 20 + v * 1.1; d += 8) {
      const k = Math.abs(pista.curva(s + d));
      if (k > 1e-3) maximo = Math.min(maximo, Math.sqrt(17 / k) + d * 0.16);
    }
    if (menor > 14) maximo = Math.min(maximo, v - 6);
    if (naRua(s) && s < SAIDA) maximo = Math.min(maximo, 36);
    const torto = Math.abs(giroCurto(r, carro.rumo));
    const reta = maximo > 58 && torto < 0.1 && menor < 5 && s < SALTO - 120 && carro.combustivel > 9;
    return { x, y: v > maximo + 2 ? -limitar((v - maximo) / 8, 0.2, 1) : v > maximo ? 0 : 1, freioDeMao: false, turbo: reta && !carro.submerso };
  }
}
