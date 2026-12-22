import { Vector3 } from 'three';
import { aproximar, degrau, limitar, misturar } from '../../motor/contas';
import type { CameraJogo } from '../../motor/camera';
import { RODA } from './roda';
import { alturaDe, ateBater, CORPO, type Perigo, VAOS } from './roteiro';

const v = new Vector3();
const w = new Vector3();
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

/** Até onde a lente pode ficar do corpo, em metros, para ele continuar no quadro. */
const PERTO = { x: 1.7, zMenos: -0.9, zMais: 1.45 };
/** Metros por segundo que a lente anda, no máximo, para sair da frente de uma pedra. */
const PRESSA = 7;
/** O quanto a lente está fora do lugar de sempre. Chega e volta com atraso, para a imagem não dar um puxão. */
const desvio = { x: 0, z: 0 };
/** A velocidade dele para os lados, sem o tranco da batida. */
const embalo = { x: 0, z: 0 };

/** Metros da lente até o perigo quando os dois se cruzam. Negativo: ela passaria por dentro. */
const ateALente = (o: Perigo, x: number, z: number, alto: number) => ateBater(o, x, alto, z, nada, alto) + CORPO;

/**
 * O perigo que já passou pelo corpo e ainda vai cobrir a lente: melhor não desenhar. `alto` é a altura dele.
 */
export const tapaALente = (o: Perigo, y: number, olho: Vector3) => {
  const alto = alturaDe(o, y);
  return alto > y + 0.6 && alto < olho.y + 4 && ateALente(o, olho.x, olho.z, alto) < 0.3;
};

/**
 * Tira a câmera do caminho do que vem passando rente ao corpo: entre os lugares de onde ele ainda cabe no
 * quadro, vai para o mais livre e mais perto do de sempre.
 */
function desviar(p: Vector3, { lugar, perigos }: Queda, dt: number): void {
  const perto = perigos.flatMap(o => {
    const alto = alturaDe(o, lugar.y);
    const peso = alto > p.y ? degrau(3, 2, alto - p.y) : degrau(18, 6, p.y - alto);
    return peso > 0 ? [{ o, alto, peso }] : [];
  });
  let [alvoX, alvoZ, menor] = [0, 0, Infinity];
  const [dx0, dz0] = [p.x - lugar.x, p.z - lugar.z];
  for (let i = -5; perto.length && i <= 5; i++) {
    for (let k = 0; k <= 8; k++) {
      const dx = (i / 5) * PERTO.x - dx0;
      const dz = misturar(PERTO.zMenos, PERTO.zMais, k / 8) - dz0;
      let custo = (dx * dx + dz * dz) * 0.25 + ((dx - desvio.x) ** 2 + (dz - desvio.z) ** 2) * 0.25;
      for (const { o, alto, peso } of perto) custo += peso * Math.max(0, 0.75 - ateALente(o, p.x + dx, p.z + dz, alto)) ** 2 * 8;
      if (custo < menor) [menor, alvoX, alvoZ] = [custo, dx, dz];
    }
  }
  // Só sai do lugar de sempre se ali ela estorva.
  if (perto.every(({ o, alto }) => ateALente(o, p.x, p.z, alto) > 0.75)) alvoX = alvoZ = 0;
  const [andaX, andaZ] = [aproximar(desvio.x, alvoX, 9, dt) - desvio.x, aproximar(desvio.z, alvoZ, 9, dt) - desvio.z];
  const freio = Math.min(1, (PRESSA * dt) / (Math.hypot(andaX, andaZ) || 1));
  desvio.x += andaX * freio;
  desvio.z += andaZ * freio;
  p.x = lugar.x + limitar(dx0 + desvio.x, -PERTO.x, PERTO.x);
  p.z = lugar.z + limitar(dz0 + desvio.z, PERTO.zMenos, PERTO.zMais);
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
  embalo.x = aproximar(embalo.x, vel.x, 9, dt);
  embalo.z = aproximar(embalo.z, vel.z, 9, dt);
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
  v.set(x * 0.9 - embalo.x * 0.025, y + 2.75 + mergulho * 0.35, z * 0.9 + 0.62 - embalo.z * 0.02);
  desviar(v, q, dt);
  caber(v);
  w.set(v.x, v.y - 1, v.z - TOMBO);
  camera.mirar({ posicao: v, olhar: w, campo: 64 + mergulho * 12, rolagem: DE_PONTA + embalo.x * 0.012 + Math.sin(tempo * 0.7) * 0.07, taxa: Infinity }, dt);
}

/** `k` de 0 a 1: a lente recua um pouco e gira, e a plataforma vem crescendo. */
export function filmarPouso(camera: CameraJogo, { x, y, z }: Vector3, vel: Vector3, tempo: number, k: number, dt: number): void {
  embalo.x = aproximar(embalo.x, vel.x, 9, dt);
  embalo.z = aproximar(embalo.z, vel.z, 9, dt);
  const solta = degrau(0, 0.7, k);
  v.set(x * misturar(0.9, 0.55, solta) - embalo.x * 0.025, y + misturar(2.75, 3.3, solta), z * misturar(0.9, 0.7, solta) + misturar(0.62, 1.1, solta) - embalo.z * 0.02);
  w.set(v.x, v.y - 1, v.z - misturar(TOMBO, 0.14, solta));
  camera.mirar({ posicao: v, olhar: w, campo: 64, rolagem: DE_PONTA + embalo.x * 0.012 + Math.sin(tempo * 0.7) * 0.07 * (1 - solta) + 0.5 * degrau(0, 1, k), taxa: Infinity }, dt);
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
