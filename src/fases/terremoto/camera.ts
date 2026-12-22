import type { Vector3 } from 'three';
import { degrau, limitar, misturar } from '../../motor/contas';
import type { Livre, Vista } from '../floresta/camera';
import type { Abalo } from './abalos';
import type { Corredor } from './corredor';
import type { Caixa, Percurso, Plano } from './roteiro';
import { naEsquina } from './trajeto';

/** Ângulos por trás, colados no corpo. A cada corte entra o seguinte: o comando não muda de lado em nenhum deles. */
const COSTAS: readonly Vista[] = [
  { volta: 0.14, distancia: 2.7, altura: 1.62, mira: 1.56, desvio: 0.42, campo: 57 },
  { volta: 0.52, distancia: 2.75, altura: 1.15, mira: 1.62, desvio: 0.5, campo: 58 },
  { volta: -0.36, distancia: 3.05, altura: 1.95, mira: 1.36, desvio: 0.45, campo: 57 },
  { volta: -0.16, distancia: 2.55, altura: 0.72, mira: 1.72, desvio: 0.45, campo: 60 },
];
/** De baixo para cima, para ver a torre escorregar lá do alto. O chão da frente continua no quadro. */
export const PARA_CIMA: Vista = { volta: 0.1, distancia: 3.1, altura: 0.82, mira: 2.15, desvio: 0.5, campo: 66 };
/** Reta atrás dele, para caber no vão entre a torre e a parede. */
export const NO_VAO: Vista = { volta: 0, distancia: 2.9, altura: 1.75, mira: 1.4, desvio: 0.22, campo: 60 };
/** Aberta o bastante para medir o pulo. */
const ABERTA: Vista = { volta: 0.08, distancia: 3.9, altura: 2.25, mira: 1.05, desvio: 0.4, campo: 60 };

export const entre = (a: Vista, b: Vista, k: number): Vista => ({
  volta: misturar(a.volta, b.volta, k),
  distancia: misturar(a.distancia, b.distancia, k),
  altura: misturar(a.altura, b.altura, k),
  mira: misturar(a.mira, b.mira, k),
  desvio: misturar(a.desvio, b.desvio, k),
  campo: misturar(a.campo, b.campo, k),
});

/** Quanto a câmera precisa abrir, de 0 a 1, para o jogador medir o que vem. */
export function abertura(todos: readonly Abalo[], s: number): number {
  let k = 0;
  for (const { p, t } of todos) {
    const peso = p.tipo === 'racha' ? 1 : p.tipo === 'poste' ? 0.7 : p.tipo === 'viga' ? 0.8 : p.tipo === 'bloco' && Math.abs(p.u) < 4 ? 0.3 : 0;
    const d = p.s - s;
    // Por cima da viga e do poste ela passa ainda no alto.
    const depois = p.tipo === 'viga' || p.tipo === 'poste' ? -5 : -1.5;
    if (peso && t >= 0 && d > depois) k = Math.max(k, peso * degrau(19, 11, d));
  }
  return k;
}

export const planoEm = ({ planos }: Percurso, s: number): Plano | null => planos.find(p => s >= p.de && s < p.ate) ?? null;
/** Quantos cortes por trás já passaram: escolhe o ângulo. */
export const corteEm = ({ cortes }: Percurso, s: number): number => cortes.filter(c => c <= s).length;

/** De frente para o corredor, a direita da tela é a esquerda dele. */
export const espelho = (percurso: Percurso, s: number): 1 | -1 => (planoEm(percurso, s)?.angulo === 'frente' ? -1 : 1);

export function vistaDoPlano({ de, ate, angulo, lado }: Plano, s: number): Vista {
  const k = limitar((s - de) / (ate - de), 0, 1);
  switch (angulo) {
    case 'frente':
      // Da cintura para cima, girando devagar para o lado.
      return { volta: lado * misturar(2.95, 2.45, k), distancia: misturar(2.15, 2.5, k), altura: 1.42, mira: 1.42, desvio: 0.34, campo: 50 };
    case 'lado':
      // Nunca à frente dele: ali a direita do controle iria para a esquerda da tela.
      return { volta: lado * misturar(1.57, 1.15, k), distancia: 2.5, altura: 1.2, mira: 1.34, desvio: 0.3, campo: 54 };
    case 'onibus':
      // Começa no peito de RAY e recua até o ônibus encher o quadro atrás dele.
      return { volta: -lado * misturar(2.98, 2.72, k), distancia: misturar(2.3, 3.1, degrau(0.2, 0.6, k)), altura: misturar(1.45, 0.95, k), mira: misturar(1.4, 1.5, degrau(0.1, 0.6, k)), desvio: misturar(0.35, 0.5, k), campo: misturar(52, 57, k) };
  }
}

export function vistaDeCostas(corte: number, abre: number, corre: number): Vista {
  const base = COSTAS[corte % COSTAS.length]!;
  const v = entre(base, ABERTA, abre);
  return { ...v, distancia: v.distancia + corre * 0.4, campo: v.campo + corre * 6 };
}

/** Pela calçada, o ângulo que cairia dentro do prédio vai para trás, ou para a frente, de quem corre. `beira` é até onde ele pode ir. */
export function longeDaParede(v: Vista, u: number, beira: number): Vista {
  if (Math.sin(v.volta) * u <= 0) return v;
  const reto = Math.abs(v.volta) > 1 ? Math.sign(v.volta) * Math.PI : 0;
  return { ...v, volta: misturar(v.volta, reto, degrau(beira - 3.4, beira - 1, Math.abs(u))) };
}

/** Quanto ele está no meio da fila de carros parados, de 0 a 1. */
export const entreCarros = (s: number, u: number): number => (naEsquina(s, 6) ? 0 : degrau(2.9, 3.7, Math.abs(u)) * degrau(6.9, 6.1, Math.abs(u)));
/** Ao atravessar a fila, a câmera passa por cima dos tetos. */
export const porCimaDosCarros = (v: Vista, k: number): Vista => ({ ...v, altura: misturar(v.altura, Math.max(v.altura, 2.45), k), mira: misturar(v.mira, 1.15, k) });

/** Até onde a câmera pode recuar sem entrar em carro, bloco ou parede. O que encosta no corpo não conta: ali ela não chega. */
export function caminhoLivre(quem: Corredor, rumo: number, caixas: readonly Caixa[]): Livre {
  const PARTES = 14;
  const [sen, cos] = [Math.sin(rumo), Math.cos(rumo)];
  const aberto = naEsquina(quem.s, 6);
  return (de: Vector3, ate: Vector3) => {
    for (let i = 4; i <= PARTES; i++) {
      const k = i / PARTES;
      const [dx, dz, y] = [(ate.x - de.x) * k, (ate.z - de.z) * k, misturar(de.y, ate.y, k)];
      const [s, u] = [quem.s + dx * sen + dz * cos, quem.u - dx * cos + dz * sen];
      if ((!aberto && Math.abs(u) > quem.beirada(s, Math.sign(u)) + 0.35) || caixas.some(c => dentro(c, s, u, y))) return (i - 1) / PARTES;
    }
    return 1;
  };
}

function dentro(c: Caixa, s: number, u: number, y: number): boolean {
  if (c.suave || c.y0 > 0.5 || y > c.y1 + 0.22 || y < c.y0 - 0.2) return false;
  const [ds, du] = [s - c.s, u - c.u];
  if (Math.abs(ds) > c.hs + c.hu + 1 || Math.abs(du) > c.hs + c.hu + 1) return false;
  const [sen, cos] = [Math.sin(c.giro), Math.cos(c.giro)];
  return Math.abs(ds * cos + du * sen) < c.hs + 0.24 && Math.abs(du * cos - ds * sen) < c.hu + 0.24;
}
