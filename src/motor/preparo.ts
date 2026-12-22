import type { Camera, InstancedMesh, Light, Mesh, Object3D, WebGLRenderer, WebGLRenderTarget } from 'three';

/** Objetos por vez: cada leva é um quadro curto, e a barra do carregamento continua andando. */
const POR_VEZ = 48;
const NENHUMA = 0;

const aparece = (o: Object3D) => {
  const { isMesh, isPoints, isLine, isSprite } = o as Mesh & { isPoints?: true; isLine?: true; isSprite?: true };
  return !!(isMesh || isPoints || isLine || isSprite);
};

/**
 * Mostra tudo o que está embaixo de `raiz`, inclusive o que a fase esconde ou o que está fora do
 * quadro, uma leva por vez, e no fim devolve cada objeto como estava. As luzes ficam como a fase
 * deixou: a quantidade delas faz parte do programa de cada material.
 */
export async function porLevas(raiz: Object3D, mostrar: () => void, descansar: () => Promise<void>): Promise<void> {
  const desfazer: (() => void)[] = [];
  const objetos: { objeto: Object3D; camadas: number }[] = [];
  const guardar = (o: Object3D, acesa: boolean) => {
    const { visible, frustumCulled } = o;
    const camadas = o.layers.mask;
    desfazer.push(() => {
      o.visible = visible;
      o.frustumCulled = frustumCulled;
      o.layers.mask = camadas;
    });
    acesa &&= visible;
    o.visible = true;
    if ((o as Light).isLight) {
      if (!acesa) o.layers.mask = NENHUMA;
    } else if (aparece(o)) {
      o.frustumCulled = false;
      o.layers.mask = NENHUMA;
      objetos.push({ objeto: o, camadas });
      const instancias = o as InstancedMesh;
      // Sem nenhuma cópia o Three.js nem chama a placa.
      if (instancias.isInstancedMesh && instancias.count === 0 && instancias.instanceMatrix.count > 0) {
        instancias.count = 1;
        desfazer.push(() => (instancias.count = 0));
      }
    }
    for (const filho of o.children) guardar(filho, acesa);
  };
  guardar(raiz, true);
  try {
    for (let i = 0; i < objetos.length; i += POR_VEZ) {
      const leva = objetos.slice(i, i + POR_VEZ);
      for (const { objeto, camadas } of leva) objeto.layers.mask = camadas;
      mostrar();
      for (const { objeto } of leva) objeto.layers.mask = NENHUMA;
      await descansar();
    }
  } finally {
    for (const f of desfazer.reverse()) f();
  }
}

/**
 * Compila os programas e manda para a placa de vídeo as malhas e texturas da cena, na tela de
 * carregamento. O navegador só termina de montar um programa quando algo é desenhado com ele: por
 * isso a cena é desenhada de verdade, atrás do menu. Sem isto, cada coisa que aparece pela
 * primeira vez segura o jogo por 50 a 400 ms.
 *
 * `alvo` é onde a cena vai ser desenhada no jogo: o programa muda com ele.
 */
export async function prepararCena(
  renderer: WebGLRenderer,
  cena: Object3D,
  camera: Camera,
  alvo: WebGLRenderTarget | null = null,
): Promise<void> {
  const noAlvo = <T>(fazer: () => T): T => {
    const antes = renderer.getRenderTarget();
    renderer.setRenderTarget(alvo);
    try {
      return fazer();
    } finally {
      renderer.setRenderTarget(antes);
    }
  };
  await noAlvo(() => renderer.compileAsync(cena, camera));
  await porLevas(
    cena,
    () => noAlvo(() => renderer.render(cena, camera)),
    () => new Promise(pronto => setTimeout(pronto, 0)),
  );
  await esperarPlaca(renderer.getContext() as WebGL2RenderingContext);
}

/** Espera a placa terminar a fila de desenho: senão o atraso cai nos primeiros quadros da fase. */
async function esperarPlaca(gl: WebGL2RenderingContext): Promise<void> {
  const fim = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fim) return;
  gl.flush();
  // Com limite: placa perdida no meio não pode prender o carregamento.
  for (let i = 0; i < 400 && gl.clientWaitSync(fim, 0, 0) === gl.TIMEOUT_EXPIRED; i++) await new Promise(r => setTimeout(r, 4));
  gl.deleteSync(fim);
}
