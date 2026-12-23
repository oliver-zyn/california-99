import type { Vector3 } from 'three';
import { degrau, misturar } from '../../motor/contas';
import type { Livre, Vista } from '../floresta/camera';
import type { Abalo } from './abalos';
import type { Corredor } from './corredor';
import type { Caixa } from './roteiro';
import { naEsquina, TRECHOS } from './trajeto';

/** Atrás de quem corre, a fase inteira. */
export const ATRAS: Vista = { volta: 0, distancia: 2.9, altura: 1.8, mira: 1.42, desvio: 0.38, campo: 58 };
/** De baixo para cima, para ver a torre escorregar lá do alto. O chão da frente continua no quadro. */
export const PARA_CIMA: Vista = { volta: 0, distancia: 3.1, altura: 1.05, mira: 2.15, desvio: 0.45, campo: 66 };
/** Reta atrás dele, para caber no vão entre a torre e a parede. */
export const NO_VAO: Vista = { volta: 0, distancia: 2.9, altura: 1.75, mira: 1.4, desvio: 0.22, campo: 60 };
/** Aberta o bastante para medir o pulo. */
const ABERTA: Vista = { volta: 0, distancia: 3.9, altura: 2.25, mira: 1.05, desvio: 0.4, campo: 60 };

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

/** Segundos da abertura e do ônibus de RAY, e de quantos metros antes do começo MILO sai correndo. */
export const ABERTURA = 2.8;
export const DO_ONIBUS = 2.9;
export const CORRIDA_DA_ABERTURA = 20;

/** MILO de frente, da cintura para cima, girando devagar para o lado. `k` vai de 0 a 1. */
export const deFrente = (k: number): Vista => ({ volta: misturar(2.95, 2.45, k), distancia: misturar(2.15, 2.6, k), altura: 1.42, mira: 1.42, desvio: 0.34, campo: 50 });

/** Começa no peito de RAY e recua até o ônibus encher o quadro atrás dele. `lado` é por onde a traseira passa. */
export const doOnibus = (k: number, lado: number): Vista => ({
  volta: -lado * misturar(2.98, 2.72, k), distancia: misturar(2.3, 3.1, degrau(0.1, 0.5, k)), altura: misturar(1.45, 0.95, k),
  mira: misturar(1.4, 1.5, degrau(0.1, 0.5, k)), desvio: misturar(0.35, 0.5, k), campo: misturar(52, 57, k),
});

export function vistaDeCostas(abre: number, corre: number): Vista {
  const v = entre(ATRAS, ABERTA, abre);
  return { ...v, distancia: v.distancia + corre * 0.4, campo: v.campo + corre * 6 };
}

/** Quanto ele está no meio da fila de carros parados, de 0 a 1. */
export const entreCarros = (s: number, u: number): number => (naEsquina(s, 6) ? 0 : degrau(2.9, 3.7, Math.abs(u)) * degrau(6.9, 6.1, Math.abs(u)));
/** Ao atravessar a fila, a câmera passa por cima dos tetos. */
export const porCimaDosCarros = (v: Vista, k: number): Vista => ({ ...v, altura: misturar(v.altura, Math.max(v.altura, 2.45), k), mira: misturar(v.mira, 1.15, k) });

/** Metros além da reta em que a câmera ainda pode estar nela: a esquina e mais um pouco. */
const NA_QUINA = 24;

/**
 * Até onde a câmera pode recuar sem entrar em carro, bloco ou parede. O que encosta no corpo não conta: ali ela não chega.
 * `girada`: quanto o jogador a virou, em radianos. De lado, um teto alto rente à lente taparia as pernas dele: ela pede mais folga.
 */
export function caminhoLivre(quem: Corredor, caixas: readonly Caixa[], girada = 0): Livre {
  const PARTES = 14;
  const folga = misturar(0.22, 0.7, degrau(0.1, 0.8, Math.abs(girada)));
  const ruas = TRECHOS.filter(t => quem.s > t.de - NA_QUINA && quem.s < t.ate + NA_QUINA);
  const perto = caixas.filter(c => Math.abs(c.s - quem.s) < 14 + c.hs + c.hu);
  /** Está numa das ruas, e fora do que há nela. */
  const cabe = (x: number, y: number, z: number): boolean => {
    let naRua = false;
    for (const t of ruas) {
      const [sen, cos] = [Math.sin(t.rumo), Math.cos(t.rumo)];
      const [dx, dz] = [x - t.x, z - t.z];
      const [s, u] = [t.de + dx * sen + dz * cos, dz * sen - dx * cos];
      if (Math.abs(u) > quem.beirada(s, Math.sign(u)) + 0.35) continue;
      naRua = true;
      if (s > t.de - 1 && s < t.ate + 1 && perto.some(c => dentro(c, s, u, y, folga))) return false;
    }
    return naRua;
  };
  return (de: Vector3, ate: Vector3) => {
    for (let i = 4; i <= PARTES; i++) {
      const k = i / PARTES;
      if (!cabe(misturar(de.x, ate.x, k), misturar(de.y, ate.y, k), misturar(de.z, ate.z, k))) return (i - 1) / PARTES;
    }
    return 1;
  };
}

function dentro(c: Caixa, s: number, u: number, y: number, folga: number): boolean {
  if (c.suave || c.y0 > 0.5 || y > c.y1 + folga || y < c.y0 - 0.2) return false;
  const [ds, du] = [s - c.s, u - c.u];
  if (Math.abs(ds) > c.hs + c.hu + 1 || Math.abs(du) > c.hs + c.hu + 1) return false;
  const [sen, cos] = [Math.sin(c.giro), Math.cos(c.giro)];
  return Math.abs(ds * cos + du * sen) < c.hs + 0.24 && Math.abs(du * cos - ds * sen) < c.hu + 0.24;
}
