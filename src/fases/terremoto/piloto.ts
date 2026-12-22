import type { Comandos } from '../../motor/entrada';
import { limitar } from '../../motor/contas';
import type { Abalos } from './abalos';
import { aberta } from './abalos';
import type { Corredor } from './corredor';
import { type Caixa, caixasDe } from './roteiro';
import { dente, naEsquina } from './trajeto';

/** Metros, no eixo da rua, que uma caixa girada ocupa de cada lado do meio dela. */
const alcances = (c: Caixa) => {
  const [sen, cos] = [Math.abs(Math.sin(c.giro)), Math.abs(Math.cos(c.giro))];
  return { ds: c.hs * cos + c.hu * sen, du: c.hs * sen + c.hu * cos };
};

/** Joga sozinho: escolhe a faixa mais livre, pula o que é baixo e rola por baixo da viga. */
export function pilotar(quem: Corredor, abalos: Abalos, estrelas: readonly { s: number; u: number; pega: boolean }[]): Partial<Comandos> {
  let pular = false;
  let acao = false;
  const paredes: Caixa[] = [];
  let lateral: [number, number] | null = null;
  for (const a of abalos.todos) {
    const { p } = a;
    const d = p.s - quem.s;
    if (d < -8 || d > 24 || a.t < 0) {
      if (p.tipo !== 'vidro' || quem.s > p.ate || d > 10) continue;
    }
    if (p.tipo === 'racha') {
      const ate = p.s + dente(quem.u, aberta(a).fase) - p.largura / 2 - quem.s;
      if (ate > 0 && ate < 1.25) pular = true;
    } else if (p.tipo === 'rosca') {
      if (d > 4 && d < 5.4) pular = true;
    } else if (p.tipo === 'viga') {
      // Só o toque faz rolar: tonto ou já rolando ele solta o botão, para apertar de novo depois.
      if (d > 0 && d < 2.4 && quem.rolando < 0 && !quem.noAr && quem.tropeco > 0.6) acao = true;
    } else if (p.tipo === 'vidro') {
      lateral = p.lado > 0 ? [-6, 0.6] : [-0.6, 6];
    } else if (p.tipo !== 'predio') {
      for (const c of a.feito ? a.caixas : caixasDe(p)) if (c.s + alcances(c).ds > quem.s - 0.4) paredes.push(c);
    }
  }
  const estrela = estrelas.find(e => !e.pega && e.s > quem.s && e.s - quem.s < 14);
  let melhor = 0;
  let menor = Infinity;
  for (let u = -6; u <= 6; u += 0.5) {
    let custo = Math.abs(u - quem.u) * 0.12 + Math.abs(u) * 0.05;
    if (lateral && (u < lateral[0] || u > lateral[1])) custo += 6;
    if (estrela) custo += Math.min(3, Math.abs(u - estrela.u));
    for (const c of paredes) {
      const { ds, du } = alcances(c);
      const d = Math.max(0, c.s - ds - quem.s);
      if (Math.abs(u - c.u) < du + 0.6) custo += 40 / (1 + d * 0.4);
      // Mudar de faixa por dentro do obstáculo também não serve.
      else if (d < 1.5 && (c.u - quem.u) * (c.u - u) < 0) custo += 30;
    }
    if (custo < menor) [menor, melhor] = [custo, u];
  }
  // Sem saída pelos lados, pula por cima do que for baixo.
  if (menor > 5) {
    for (const c of paredes) {
      const { ds, du } = alcances(c);
      const d = c.s - ds - quem.s;
      if (c.y1 < 1.25 && Math.abs(quem.u - c.u) < du + 0.4 && d > 0 && d < 2.3) pular = true;
    }
  }
  const x = naEsquina(quem.s) ? 0 : limitar((melhor - quem.u) * 1.4, -1, 1);
  return { x, y: 0, pular: pular || (quem.noAr && quem.vy > 0), acao };
}
