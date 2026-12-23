import { Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import { degrau, limitar } from '../../motor/contas';
import type { Plano } from '../calcada/camera';
import { CANCELA, CAVALETE } from './mapa';

/** Atrás de quem joga, a fase inteira. Corta no joelho, como no clipe; correndo, a câmera ainda atrasa meio metro. */
export const PERTO: Plano = { distancia: 1.7, altura: 1.5, mira: 1.24, desvio: 0.24, volta: 0, campo: 56 };

/** Segundos da abertura, e quanto dela é de frente antes do corte para as costas. */
export const ABERTURA = 3;
export const DE_FRENTE = 1.6;
/** Segundos do salto sobre a cancela, e quando a câmera passa da placa para a frente dele. */
export const SALTO = 2.3;
const DA_PLACA = 0.85;
/** Segundos na frente do quadro, no fim. */
export const FINAL = 5.2;

const olho = new Vector3();
const alvo = new Vector3();

const mirar = (camera: CameraJogo, campo: number, dt: number) => camera.mirar({ posicao: olho, olhar: alvo, campo, taxa: Infinity }, dt);

/** De frente e do chão, recuando mais devagar do que ele chega. */
export function abertura(camera: CameraJogo, visto: Vector3, tempo: number, comeco: number, dt: number): void {
  const t = tempo / DE_FRENTE;
  olho.set(0.95 + t * 0.2, 0.34 + t * 0.2, comeco + 4.7 + t * 1.7);
  alvo.set(visto.x + 0.1, 1.2, visto.z);
  mirar(camera, 50, dt);
}

/** Por cima da cancela, com a placa enorme na frente da lente; depois do chão, à frente dele, com os guardas chegando. */
export function salto(camera: CameraJogo, visto: Vector3, tempo: number, dt: number): void {
  if (tempo < DA_PLACA) {
    const t = tempo / DA_PLACA;
    olho.set(-0.25 - t * 0.12, 1.16 + t * 0.1, CANCELA - 1.25);
    // Acompanha metade do salto: a placa e a cabeça cabem no mesmo quadro.
    alvo.set(visto.x * 0.6, 1.02 + visto.y * 0.5, CANCELA + 3.4);
    return mirar(camera, 60, dt);
  }
  const t = degrau(DA_PLACA, SALTO, tempo);
  olho.set(visto.x - 0.75 + t * 0.35, 0.5 + t * 0.6, visto.z + 2.5 - t * 0.3);
  alvo.set(visto.x + 0.2, 1.15 + visto.y * 0.6, visto.z);
  mirar(camera, 54, dt);
}

/** Atrás da equipe, com a câmera de cinema cortada pela borda; depois perto, com ele e o quadro. */
export function final(camera: CameraJogo, tempo: number, dt: number): void {
  if (tempo < 0.9) {
    olho.set(CAVALETE.x - 3.1, 1.35, CAVALETE.z - 8.2);
    alvo.set(CAVALETE.x - 0.9, 1.45, CAVALETE.z - 1);
    return mirar(camera, 44, dt);
  }
  const t = limitar(tempo / (FINAL - 1), 0, 1);
  olho.set(CAVALETE.x - 1.15 + t * 0.2, 1.25 + t * 0.1, CAVALETE.z - 6.1 + t * 0.8);
  alvo.set(CAVALETE.x - 0.45, 1.42, CAVALETE.z - 0.6);
  mirar(camera, 46, dt);
}
