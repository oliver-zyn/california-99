import { Vector3 } from 'three';
import { aproximar, degrau, limitar, misturar } from '../../motor/contas';
import type { CameraJogo } from '../../motor/camera';
import { RODA } from './roda';
import { alturaDe, ateBater, CORPO, type Perigo, VAOS } from './roteiro';

const v = new Vector3();
const w = new Vector3();
const lado = { x: 0, y: 0 };
const nada = { x: 0, y: 0 };
/** Raio em que a câmera cabe sem encostar na parede. */
const CABE = 7.7;
/**
 * Quanto a câmera de cima olha para trás da vertical: o fundo do poço fica acima do meio do quadro. Só
 * nesse eixo: tão perto da vertical, um desvio para o lado giraria a imagem.
 */
const TOMBO = 0.11;
/** De cima, a lente vai de cabeça para baixo: os pés e o fundo ficam no alto, e a direita segue à direita. */
const DE_PONTA = Math.PI;

export interface Queda {
  /** Quadril de quem cai. */
  lugar: Vector3;
  vel: Vector3;
  /** De 0 (caindo) a 1 (mergulho todo). */
  mergulho: number;
  perigos: readonly Perigo[];
}

/** Trecho sem perigo em que a câmera filma de lado: 0, 1 ou 2; -1 fora deles. */
export const planoEm = (y: number) => VAOS.findIndex(p => y <= p.de && y > p.corte);

/** Desvio atual da câmera: chega e volta com atraso, para a imagem não dar um puxão. */
const desvio = { x: 0, z: 0 };

/**
 * Tira a câmera do caminho do que acabou de passar rente ao corpo. Sai pelo lado em que ela já está: depois
 * de desviar, o jogador pode voltar por baixo da pedra enquanto a câmera ainda passa por ela.
 */
function desviar(p: Vector3, { lugar, perigos }: Queda, dt: number): void {
  let [alvoX, alvoZ] = [0, 0];
  const [aquiX, aquiZ] = [p.x + desvio.x, p.z + desvio.z];
  for (const o of perigos) {
    const longe = Math.abs(alturaDe(o, lugar.y) - p.y);
    if (longe > 14) continue;
    if (ateBater(o, aquiX, alturaDe(o, lugar.y), aquiZ, lado) > 8) continue;
    const [dx, dz] = [lado.x, lado.y];
    const peso = degrau(14, 5, longe);
    let falta = 0;
    // `ateBater` já conta o raio de um corpo; a lente pede um pouco mais.
    for (let i = 0; i < 8; i++) {
      const d = ateBater(o, p.x + dx * falta, alturaDe(o, lugar.y), p.z + dz * falta, nada);
      if (d >= 0.35) break;
      falta += 0.35 - d + 0.02;
    }
    alvoX += dx * falta * peso;
    alvoZ += dz * falta * peso;
  }
  desvio.x = aproximar(desvio.x, alvoX, 14, dt);
  desvio.z = aproximar(desvio.z, alvoZ, 14, dt);
  p.x += desvio.x;
  p.z += desvio.z;
  // O atraso pode deixar um resto dentro da pedra: esse sai na hora, o bastante para a lente passar rente.
  for (let volta = 0; volta < 3; volta++) {
    for (const o of perigos) {
      const alto = alturaDe(o, lugar.y);
      if (Math.abs(alto - p.y) > 4) continue;
      const d = ateBater(o, p.x, p.y, p.z, nada, alto) + CORPO - 0.3;
      if (d >= 0) continue;
      p.x -= nada.x * d;
      p.z -= nada.y * d;
    }
  }
}

function caber(p: Vector3): void {
  const r = Math.hypot(p.x, p.z);
  if (r > CABE) {
    p.x *= CABE / r;
    p.z *= CABE / r;
  }
}

/** A corrida até a beira e o salto, com a fenda preta na frente. */
export function filmarRua(camera: CameraJogo, { x, y, z }: Vector3, tempo: number, beira: number, chao: number, salto: number, dt: number): void {
  if (tempo < salto) {
    v.set(x + 0.9, chao + 1.5, z - 3.7);
    w.set(x - 0.15, chao + 1.25, z + 2);
    return camera.mirar({ posicao: v, olhar: w, campo: 52, taxa: Infinity }, dt);
  }
  v.set(1.9, chao + 1.35, beira - 3.9);
  w.set(x * 0.7 + 0.1, misturar(chao + 0.5, y + 0.4, 0.6), Math.max(z, beira - 0.5) + 1.2);
  camera.mirar({ posicao: v, olhar: w, campo: 58, rolagem: -0.05, taxa: Infinity }, dt);
}

export function filmarQueda(camera: CameraJogo, q: Queda, tempo: number, dt: number): void {
  const { lugar: { x, y, z }, vel, mergulho } = q;
  const plano = planoEm(y);
  if (plano >= 0) {
    desvio.x = desvio.z = 0;
    const { de, corte } = VAOS[plano]!;
    const k = (de - y) / (de - corte);
    // Por trás dele, olhando para +Z: a direita da tela continua sendo a direita do comando.
    const longe = [3.1, 3.4, 3.0][plano]!;
    const dz = Math.min(longe, Math.max(0.5, z + CABE));
    const sobra = Math.sqrt(Math.max(0, longe ** 2 - dz ** 2));
    if (plano === 0) {
      v.set(x + misturar(1.5, 0.5, k), y + 1.3 + sobra, z - dz);
      w.set(x + 0.25, y + 0.15, z + 0.6);
    } else if (plano === 1) {
      v.set(x + misturar(-1.4, 1.2, k), y + 0.3 + sobra, z - dz);
      w.set(x, y + 0.1, z + 0.8);
    } else {
      // De baixo para cima, com a lava acendendo o corpo por baixo.
      v.set(x + misturar(1.0, -0.6, k), y - 2.6, z - Math.min(1.9, dz));
      w.set(x, y + 0.4, z + 0.4);
    }
    caber(v);
    return camera.mirar({ posicao: v, olhar: w, campo: 56, rolagem: misturar(-0.1, 0.1, k), taxa: Infinity }, dt);
  }
  v.set(x * 0.9 - vel.x * 0.025, y + 2.75 + mergulho * 0.35, z * 0.9 + 0.62 - vel.z * 0.02);
  desviar(v, q, dt);
  caber(v);
  w.set(v.x, v.y - 1, v.z - TOMBO);
  camera.mirar({ posicao: v, olhar: w, campo: 64 + mergulho * 12, rolagem: DE_PONTA + vel.x * 0.012 + Math.sin(tempo * 0.7) * 0.07, taxa: Infinity }, dt);
}

/** `k` de 0 a 1: a lente recua um pouco e gira, e a plataforma vem crescendo. */
export function filmarPouso(camera: CameraJogo, { x, y, z }: Vector3, vel: Vector3, tempo: number, k: number, dt: number): void {
  const solta = degrau(0, 0.7, k);
  v.set(x * misturar(0.9, 0.55, solta) - vel.x * 0.025, y + misturar(2.75, 3.3, solta), z * misturar(0.9, 0.7, solta) + misturar(0.62, 1.1, solta) - vel.z * 0.02);
  w.set(v.x, v.y - 1, v.z - misturar(TOMBO, 0.14, solta));
  camera.mirar({ posicao: v, olhar: w, campo: 64, rolagem: DE_PONTA + vel.x * 0.012 + Math.sin(tempo * 0.7) * 0.07 * (1 - solta) + 0.5 * degrau(0, 1, k), taxa: Infinity }, dt);
}

/** `t`: segundos da roda. `depois`: segundos desde o estouro. `centro`: de 0 (lado dos créditos) a 1. */
export function filmarRoda(camera: CameraJogo, t: number, depois: number, centro: number, dt: number): void {
  if (depois <= 0) {
    // Rente à grade, perto do cubo e de quem agacha; recua quando os outros entram pela frente.
    const k = degrau(0.7, 2.9, t);
    const a = misturar(0.2, -0.08, degrau(0, RODA.estouro, t));
    const d = misturar(4.5, 6.3, k) - 0.5 * degrau(RODA.carga, RODA.estouro, t);
    v.set(Math.sin(a) * d, misturar(0.5, 1.02, k), Math.cos(a) * d);
    w.set(misturar(-0.62, -0.06, k), misturar(1.0, 0.98, k), 0);
    return camera.mirar({ posicao: v, olhar: w, campo: 28, taxa: Infinity }, dt);
  }
  // O estouro esconde o corte para o outro lado. Ela dá a volta sem parar, com as pedras passando na frente.
  const a = 1.02 + depois * 0.17;
  const d = 5.9;
  // Durante os créditos os quatro ficam à direita dos nomes; no fim, voltam para o meio.
  const deLado = 0.72 * degrau(2.2, 3.4, depois) * (1 - centro);
  v.set(Math.sin(a) * d - Math.cos(a) * deLado, 1.12 + 0.12 * Math.sin(depois * 0.21), Math.cos(a) * d + Math.sin(a) * deLado);
  w.set(-Math.cos(a) * deLado, 0.97, Math.sin(a) * deLado);
  camera.mirar({ posicao: v, olhar: w, campo: limitar(23.5 + centro, 23.5, 24.5), taxa: Infinity }, dt);
}
