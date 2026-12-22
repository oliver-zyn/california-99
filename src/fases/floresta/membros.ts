import { type Object3D, Quaternion, Vector3 } from 'three';

const A = new Vector3();
const D = new Vector3();
const P = new Vector3();
const J = new Vector3();
const V = new Vector3();
const PAI = new Quaternion();
const GIRO = new Quaternion();

/** Aponta o osso para que o filho em `filho` (posição local, em repouso) fique na direção `para` do mundo. */
function apontar(osso: Object3D, filho: Vector3, para: Vector3): void {
  osso.parent!.getWorldQuaternion(PAI).invert();
  osso.quaternion.setFromUnitVectors(V.copy(filho).normalize(), GIRO_VETOR.copy(para).applyQuaternion(PAI).normalize());
  osso.updateWorldMatrix(false, true);
}
const GIRO_VETOR = new Vector3();

/**
 * Leva a ponta de um membro de dois ossos até `alvo`, no mundo, dobrando para o lado de `polo`.
 * Todo osso do jogo repousa sem giro: a posição local do filho já é a direção do osso.
 */
export function alcancar(alto: Object3D, meio: Object3D, ponta: Object3D, alvo: Vector3, polo: Vector3): void {
  alto.updateWorldMatrix(true, false);
  A.setFromMatrixPosition(alto.matrixWorld);
  const escala = alto.matrixWorld.getMaxScaleOnAxis();
  const a = meio.position.length() * escala;
  const b = ponta.position.length() * escala;
  D.subVectors(alvo, A);
  const d = Math.min(Math.max(D.length(), Math.abs(a - b) + 0.01), (a + b) * 0.998);
  D.normalize();
  P.copy(polo).addScaledVector(D, -polo.dot(D)).normalize();
  const cos = (a * a + d * d - b * b) / (2 * a * d);
  J.copy(D).multiplyScalar(a * cos).addScaledVector(P, a * Math.sqrt(Math.max(0, 1 - cos * cos)));
  const fim = D.clone().multiplyScalar(d).sub(J);
  apontar(alto, meio.position, J);
  apontar(meio, ponta.position, fim);
}

/** Dá ao osso um giro no mundo, qualquer que seja o do pai. */
export function virarNoMundo(osso: Object3D, giro: Quaternion): void {
  osso.parent!.getWorldQuaternion(GIRO).invert();
  osso.quaternion.copy(GIRO).multiply(giro);
}
