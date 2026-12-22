import { fractal } from './sorteio';

/** Contorno da Califórnia em longitude e latitude, no sentido horário a partir do noroeste. */
const CONTORNO: [number, number][] = [
  [-124.21, 42], [-122.2, 42], [-120, 42], [-120, 40.4], [-120, 39], [-118.2, 37.7], [-116.3, 36.3], [-114.63, 35],
  [-114.57, 34.83], [-114.14, 34.3], [-114.43, 34.08], [-114.53, 33.55], [-114.72, 33.4], [-114.52, 33.03],
  [-114.72, 32.72], [-117.12, 32.53], [-117.28, 33], [-117.6, 33.39], [-118.1, 33.72], [-118.41, 33.74],
  [-118.52, 34.03], [-119.15, 34.1], [-119.55, 34.41], [-120.47, 34.45], [-120.65, 34.58], [-120.61, 35.14],
  [-120.86, 35.37], [-121.28, 35.67], [-121.88, 36.3], [-121.95, 36.58], [-121.8, 36.8], [-122.03, 36.96],
  [-122.41, 37.2], [-122.51, 37.5], [-122.51, 37.78], [-123, 38], [-122.97, 38.25], [-123.35, 38.55],
  [-123.73, 38.92], [-123.82, 39.35], [-123.77, 39.7], [-124.07, 40.08], [-124.36, 40.37], [-124.11, 40.97],
  [-124.16, 41.45],
];
/** Os primeiros pontos são divisa em linha reta; os outros, costa. */
export const COMECO_DA_COSTA = 15;

const CENTRO: [number, number] = [-119.3, 37.27];
/** Encolhe a longitude pela latitude média, para a forma ficar como no mapa. */
const ACHATAR = Math.cos((37.27 * Math.PI) / 180);
const ESCALA = 1 / 4.75;

/** Lugar do mapa: x para leste, y para o norte, com a Califórnia inteira entre -1 e 1. */
export const noMapa = (longitude: number, latitude: number): [number, number] => [
  (longitude - CENTRO[0]) * ACHATAR * ESCALA,
  (latitude - CENTRO[1]) * ESCALA,
];

export const CALIFORNIA: readonly [number, number][] = CONTORNO.map(([lon, lat]) => noMapa(lon, lat));

/** Distância até a borda, positiva dentro. */
export function distanciaDaBorda(x: number, y: number): number {
  let menor = Infinity;
  let dentro = false;
  for (let i = 0, j = CALIFORNIA.length - 1; i < CALIFORNIA.length; j = i++) {
    const [xi, yi] = CALIFORNIA[i]!;
    const [xj, yj] = CALIFORNIA[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
    const dx = xj - xi;
    const dy = yj - yi;
    const t = Math.min(1, Math.max(0, ((x - xi) * dx + (y - yi) * dy) / (dx * dx + dy * dy)));
    menor = Math.min(menor, Math.hypot(x - xi - t * dx, y - yi - t * dy));
  }
  return dentro ? menor : -menor;
}

/** Relevo de 0 a 1: serra a leste, vale no meio, serra baixa na costa. */
export function relevoDaCalifornia(x: number, y: number): number {
  const borda = distanciaDaBorda(x, y);
  if (borda <= 0) return 0;
  // Distância até a linha do vale central, que desce de noroeste para sudeste.
  const vale = (x + 0.12) * 0.82 + (y - 0.05) * 0.57;
  const serra = Math.exp(-(((vale - 0.19) / 0.1) ** 2)) * Math.min(1, 0.4 + Math.max(0, (y + 0.7) * 2.4));
  const costa = Math.exp(-(((vale + 0.14) / 0.07) ** 2)) * 0.5;
  const norte = Math.max(0, (y - 0.55) * 0.9);
  const aspereza = 0.55 + 0.75 * Math.abs(fractal(x * 9 + 3, y * 9, 4, 11));
  return Math.min(1, borda * 12) * Math.min(1, 0.08 + (serra + costa + norte) * aspereza);
}
