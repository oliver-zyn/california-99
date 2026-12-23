import type RAPIER from '@dimforge/rapier3d-compat';

/** O navegador só compila cada parte da física quando ela é usada, e o primeiro passo leva 100 ms. Aqui todas são usadas uma vez. */
export function aquecerFisica(rapier: typeof RAPIER): void {
  const mundo = new rapier.World({ x: 0, y: -9.81, z: 0 });
  const { ColliderDesc, RigidBodyDesc } = rapier;
  mundo.createCollider(ColliderDesc.cuboid(9, 0.1, 9));
  const cubo = new Float32Array([-1, -1, -1, 1, -1, -1, -1, 1, -1, -1, -1, 1, 1, 1, -1, 1, -1, 1, -1, 1, 1, 1, 1, 1].map(v => v * 0.5));
  const formas = [ColliderDesc.ball(0.5), ColliderDesc.cuboid(0.5, 0.5, 0.5), ColliderDesc.cylinder(0.5, 0.5), ColliderDesc.convexHull(cubo)!];
  // Já encostadas no chão e umas nas outras, para o contato entrar na conta.
  formas.forEach((forma, i) => mundo.createCollider(forma, mundo.createRigidBody(RigidBodyDesc.dynamic().setTranslation(i * 0.95, 0.55, 0))));
  for (let i = 0; i < 4; i++) mundo.step();
  mundo.intersectionsWithShape({ x: 0, y: 0.5, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, new rapier.Ball(0.5), () => true);
  mundo.free();
}
