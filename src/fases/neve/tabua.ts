import { BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial, type Object3D, Vector3 } from 'three';
import { limitar, TAU } from '../../motor/contas';

/** Medidas da prancha, em metros a partir do meio dela. */
export const TABUA = { meio: 0.82, meia: 0.172, grossura: 0.028, ponta: 0.2, curva: 0.05 };
const FILEIRAS_DA_PONTA = 16;
const FILEIRAS_DO_CORPO = 20;
const FATIAS = 6;
const VOLTAS_DA_BORDA = 6;

const sobe = (z: number) => TABUA.curva * limitar((Math.abs(z) / TABUA.meio - 0.66) / 0.34, 0, 1) ** 2;
const inclina = (z: number) => (sobe(z + 1e-3) - sobe(z - 1e-3)) / 2e-3;
const cintura = (z: number) => TABUA.meia - 0.014 * (1 - (z / TABUA.meio) ** 2);

/** Metade do contorno visto de cima, da cauda ao bico: distância do eixo e posição ao longo dele. */
function contorno(): [meia: number, z: number][] {
  const { meio, ponta } = TABUA;
  const arco = (a: number) => [Math.cos(a), Math.sin(a)].map(n => Math.max(0, n) ** (2 / 2.5)) as [number, number];
  const bico = Array.from({ length: FILEIRAS_DA_PONTA + 1 }, (_, i): [number, number] => {
    const [lado, frente] = arco((i / FILEIRAS_DA_PONTA) * (Math.PI / 2));
    const z = meio - ponta + ponta * frente;
    return [i === FILEIRAS_DA_PONTA ? 0 : cintura(z) * lado, z];
  });
  const corpo = Array.from({ length: FILEIRAS_DO_CORPO - 1 }, (_, i): [number, number] => {
    const z = ((i + 1) / FILEIRAS_DO_CORPO - 0.5) * 2 * (meio - ponta);
    return [cintura(z), z];
  });
  return [...bico.map(([x, z]): [number, number] => [x, -z]).reverse(), ...corpo, ...bico];
}

/** Prancha amarela: comprimento em Z, topo em Y = 0, pontas redondas e um pouco viradas para cima. */
export function criarPrancha(): Mesh<BufferGeometry, MeshLambertMaterial> {
  const posicoes: number[] = [];
  const normais: number[] = [];
  const cores: number[] = [];
  const indices: number[] = [];
  const n = new Vector3();
  const ponto = (x: number, y: number, z: number, nx: number, ny: number, nz: number, cor: readonly number[]) => {
    posicoes.push(x, y + sobe(z), z);
    // A curva da ponta tomba a normal junto com a tábua.
    normais.push(...n.set(nx, ny, nz - ny * inclina(z)).normalize().toArray());
    cores.push(...cor);
    return posicoes.length / 3 - 1;
  };
  const linha = contorno();
  const raio = TABUA.grossura / 2;
  const topo = [0.95, 0.88, 0.05];
  const borda = [0.8, 0.73, 0.04];
  const fundo = [0.74, 0.69, 0.05];

  /** Para que lado o contorno olha em cada ponto. */
  const olha = linha.map(([, z], i): [number, number] => {
    if (i === 0 || i === linha.length - 1) return [0, Math.sign(z)];
    const [a, b] = [linha[i - 1]!, linha[i + 1]!];
    const d = Math.hypot(b[1] - a[1], b[0] - a[0]);
    return [(b[1] - a[1]) / d, -(b[0] - a[0]) / d];
  });
  const dentro = linha.map(([x, z], i): [number, number] => [Math.max(0, x - olha[i]![0] * raio), z - olha[i]![1] * raio]);

  for (const lado of [1, -1]) {
    const cor = lado > 0 ? topo : fundo;
    const de = posicoes.length / 3;
    dentro.forEach(([meia, z], i) => {
      for (let j = 0; j <= FATIAS; j++) ponto(((j / FATIAS) * 2 - 1) * meia, lado > 0 ? 0 : -TABUA.grossura, z, 0, lado, 0, cor);
      if (!i) return;
      for (let j = 0; j < FATIAS; j++) {
        const l = de + i * (FATIAS + 1) + j;
        const k = l - FATIAS - 1;
        if (lado > 0) indices.push(k, l, k + 1, k + 1, l, l + 1);
        else indices.push(k, k + 1, l, k + 1, l + 1, l);
      }
    });
  }
  // A volta inteira da borda, arredondada de cima para baixo.
  const volta = [
    ...linha.map((_, i) => ({ i, lado: 1 })),
    ...linha.map((_, i) => ({ i, lado: -1 })).slice(1, -1).reverse(),
  ];
  const de = posicoes.length / 3;
  for (const { i, lado } of volta) {
    const [ox, oz] = olha[i]!;
    for (let k = 0; k <= VOLTAS_DA_BORDA; k++) {
      const a = (k / VOLTAS_DA_BORDA) * (TAU / 2);
      const [s, c] = [Math.sin(a), Math.cos(a)];
      ponto(lado * (dentro[i]![0] + ox * s * raio), -raio + c * raio, dentro[i]![1] + oz * s * raio, lado * ox * s, c, oz * s, borda);
    }
  }
  const passo = VOLTAS_DA_BORDA + 1;
  volta.forEach((_, i) => {
    const outro = (i + 1) % volta.length;
    for (let k = 0; k < VOLTAS_DA_BORDA; k++) {
      const [a, b] = [de + i * passo + k, de + outro * passo + k];
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  });

  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(posicoes), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normais), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(cores), 3));
  g.setIndex(indices);
  const prancha = new Mesh(g, new MeshLambertMaterial({ vertexColors: true }));
  prancha.name = 'prancha';
  prancha.castShadow = prancha.receiveShadow = true;
  return prancha;
}

/** Pontos da sola que podem encostar: o eixo e as duas bordas, de ponta a ponta. */
const SOLA = [-1, -0.92, -0.78, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.78, 0.92, 1].flatMap(t => {
  const z = t * TABUA.meio;
  const fora = limitar((Math.abs(z) - TABUA.meio + TABUA.ponta) / TABUA.ponta, 0, 1);
  const meia = cintura(z) * (1 - fora ** 2.5) ** (1 / 2.5);
  return (meia > 0.01 ? [-meia, 0, meia] : [0]).map(x => new Vector3(x, sobe(z) - TABUA.grossura, z));
});

const p = new Vector3();

/**
 * Quanto a prancha tem de subir para a sola inteira sair do chão. `falta` recebe um ponto da sola no mundo e
 * diz quanto falta para ele encostar por cima: positivo é ponto enterrado.
 */
export function enterrada(prancha: Object3D, falta: (ponto: Vector3) => number): number {
  prancha.updateWorldMatrix(true, false);
  let maior = -Infinity;
  for (const ponto of SOLA) maior = Math.max(maior, falta(p.copy(ponto).applyMatrix4(prancha.matrixWorld)));
  return maior;
}
