import type { Vector3 } from 'three';
import { giroCurto, limitar } from './contas';

/** Quanto do meio quadro em 4:3 o personagem pode andar para o lado. */
export const BORDA = 0.85;
/** Metros de lado por metro de distância até a borda do quadro em 4:3. */
export const meioQuadro = (campo: number) => Math.tan((campo * Math.PI) / 360) * (4 / 3);

/** A câmera saiu de `antes` para `olho`: a mira vai junto de lado, senão ela viraria. */
export function manterRumo(olho: Vector3, mira: Vector3, antes: Vector3): void {
  const [x, z] = [mira.x - antes.x, mira.z - antes.z];
  const comprimento = Math.hypot(x, z) || 1;
  const [lx, lz] = [-z / comprimento, x / comprimento];
  const lado = (olho.x - antes.x) * lx + (olho.z - antes.z) * lz;
  mira.x += lx * lado;
  mira.z += lz * lado;
}

/** Girada e bem perto, um salto ou uma quina tirariam `alvo` (os pés dele) do quadro: ela vira só o que falta. */
export function manterMirado(olho: Vector3, mira: Vector3, alvo: Vector3, campo: number): void {
  const [mx, mz, ax, az] = [mira.x - olho.x, mira.z - olho.z, alvo.x - olho.x, alvo.z - olho.z];
  const longe = Math.hypot(mx, mz);
  const lado = Math.atan(meioQuadro(campo) * BORDA);
  const falta = giroCurto(Math.atan2(mx, mz), Math.atan2(ax, az));
  const rumo = Math.atan2(mx, mz) + falta - limitar(falta, -lado, lado);
  mira.x = olho.x + Math.sin(rumo) * longe;
  mira.z = olho.z + Math.cos(rumo) * longe;
  const inclina = Math.atan2(mira.y - olho.y, longe);
  const ate = Math.atan2(alvo.y + 1.2 - olho.y, Math.hypot(ax, az));
  const cabe = (campo * Math.PI * 0.6) / 360;
  const quer = limitar(inclina, ate - cabe, ate + cabe);
  if (quer !== inclina) mira.y = olho.y + Math.tan(quer) * longe;
}
