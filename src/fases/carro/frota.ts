import {
  BoxGeometry, BufferAttribute, type BufferGeometry, Color, CylinderGeometry, DynamicDrawUsage, Euler, Group, InstancedMesh, type Material, Matrix4,
  type Mesh, MeshBasicMaterial, MeshPhongMaterial, MixOperation, PlaneGeometry, Quaternion, type Texture, Vector3,
} from 'three';
import type { Percurso } from './percurso';
import { aproximar, degrau } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { abrirModelo, semTela } from './modelos';
import { TIPOS, type Tipo, type Transito, type Veiculo } from './transito';

/** Tintas do clipe: amarelo, vermelho, verde-água, roxo, creme e os cinzas de sempre. */
const TINTAS = ['#c41410', '#e3d21a', '#8a0f16', '#6fb3ab', '#8f1fae', '#d8cf96', '#8b929f', '#1c1e26', '#2f5fae', '#e6e6ea', '#d8541a', '#7f9a2a', '#5a7fb8', '#c98fae'];
const DOS_GRANDES = ['#e8e8ec', '#c9ccd6', '#d7d2c0', '#b9c6dc'];

interface Peca {
  pintura: InstancedMesh;
  detalhe: InstancedMesh | null;
  eixos: number[];
  raio: number;
  bitola: number;
}

type Lugar = Pick<Veiculo, 's' | 'u' | 'rumo' | 'rola'> & { rodado: number; freando: number };

const m = new Matrix4();
const local = new Matrix4();
const q = new Quaternion();
const e = new Euler(0, 0, 0, 'YXZ');
const p = new Vector3();
const escala = new Vector3();
const cor = new Color();

/** Desenha o trânsito: uma malha instanciada por modelo, e uma só para todas as rodas. */
export class Frota extends Group {
  readonly #pecas = new Map<Tipo, Peca>();
  #rodas!: InstancedMesh;
  #manchas!: InstancedMesh;
  readonly #poses = new Map<Veiculo, { antes: Lugar; agora: Lugar; passo: number }>();
  #passo = 0;

  constructor(
    private readonly transito: Transito,
    private readonly pista: Percurso,
  ) {
    super();
  }

  async montar(reflexo: Texture): Promise<void> {
    const modelo = await abrirModelo('transito');
    const tinta = new MeshPhongMaterial({ specular: '#c4c8dc', shininess: 130, envMap: reflexo, combine: MixOperation, reflectivity: 0.16 });
    const cores = materialDosDetalhes(reflexo);
    const quantos = new Map<Tipo, number>();
    for (const v of this.transito.veiculos) quantos.set(v.tipo, (quantos.get(v.tipo) ?? 0) + 1);
    const criar = (g: BufferGeometry, material: Material, n: number) => {
      const malha = new InstancedMesh(g, material, n);
      malha.instanceMatrix.setUsage(DynamicDrawUsage);
      malha.castShadow = malha.receiveShadow = true;
      malha.frustumCulled = false;
      malha.count = 0;
      this.add(malha);
      return malha;
    };
    let total = 0;
    for (const [tipo, n] of quantos) {
      const { comprimento, largura, altura } = TIPOS[tipo];
      const pintada = modelo?.getObjectByName(`${tipo}_pintura`) as Mesh | undefined;
      const detalhe = modelo?.getObjectByName(`${tipo}_detalhe`) as Mesh | undefined;
      const notas = (pintada?.userData ?? {}) as { eixos?: number[]; raio?: number; bitola?: number };
      const caixa = () => new BoxGeometry(largura, altura - 0.3, comprimento).translate(0, altura / 2 + 0.15, 0);
      const pintura = criar(pintada?.geometry ?? caixa(), tinta, n);
      // A cor por carro muda o programa da placa: já nasce com ela, para não compilar no meio da corrida.
      pintura.setColorAt(0, cor.set('#ffffff'));
      this.#pecas.set(tipo, {
        pintura,
        detalhe: detalhe ? criar(detalhe.geometry, cores, n) : null,
        eixos: notas.eixos ?? [-comprimento * 0.3, comprimento * 0.3],
        raio: notas.raio ?? 0.33,
        bitola: notas.bitola ?? largura * 0.83,
      });
      total += n;
    }
    const roda = modelo?.getObjectByName('roda_detalhe') as Mesh | undefined;
    this.#rodas = criar(roda?.geometry ?? rodaSimples(), cores, total * 4);
    // Escuro macio embaixo de cada carro: na rua à sombra é ele que põe o carro no chão. O último é o do jogador.
    this.#manchas = criar(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), materialDaMancha(), total + 1);
    this.#manchas.castShadow = this.#manchas.receiveShadow = false;
    this.#manchas.renderOrder = 1;
  }

  /** Fim de um passo: guarda onde cada carro está, para desenhar entre este e o anterior. */
  guardar(dt: number): void {
    this.#passo++;
    for (const v of this.transito.perto) {
      const ultima = this.#poses.get(v);
      const { s, u, rumo, rola } = v;
      const agora = { s, u, rumo, rola, rodado: (ultima?.agora.rodado ?? 0) + v.v * dt, freando: aproximar(ultima?.agora.freando ?? 0, v.freia ? 0.014 : 0, 8, dt) };
      this.#poses.set(v, { antes: ultima?.passo === this.#passo - 1 ? ultima.agora : agora, agora, passo: this.#passo });
    }
  }

  desenhar(alfa: number, jogador: { s: number; u: number; rumo: number; alto: number }): void {
    for (const { pintura, detalhe } of this.#pecas.values()) {
      pintura.count = 0;
      if (detalhe) detalhe.count = 0;
    }
    let rodas = 0;
    let manchas = 0;
    const manchar = (s: number, u: number, rumo: number, largura: number, comprimento: number) => {
      const altura = (a: number) => this.transito.altura(s + a, u);
      this.pista.ponto(s, u, p);
      p.y = altura(0) + 0.035;
      q.setFromEuler(e.set(-Math.atan2(altura(1.5) - altura(-1.5), 3), rumo, 0, 'YXZ'));
      this.#manchas.setMatrixAt(manchas++, local.compose(p, q, escala.set(largura, 1, comprimento)));
    };
    for (const v of this.transito.perto) {
      const peca = this.#pecas.get(v.tipo);
      if (!peca || v.s < -900) continue;
      const pose = this.#poses.get(v);
      if (!pose) continue;
      const entre = (k: keyof Lugar) => pose.antes[k] + (pose.agora[k] - pose.antes[k]) * alfa;
      const [s, u, rumo, rodado] = [entre('s'), entre('u'), entre('rumo'), entre('rodado')];
      this.#matriz(v, s, u, rumo, entre('rola'), entre('freando'));
      const i = peca.pintura.count++;
      peca.pintura.setMatrixAt(i, m);
      peca.pintura.setColorAt(i, this.#tinta(v));
      if (peca.detalhe) peca.detalhe.setMatrixAt(peca.detalhe.count++, m);
      manchar(s, u, this.pista.rumo(s) - rumo, TIPOS[v.tipo].largura * 1.45, TIPOS[v.tipo].comprimento * 1.16);
      const { raio, bitola, eixos } = peca;
      for (const z of eixos) {
        for (const lado of [1, -1]) {
          q.setFromEuler(e.set(((rodado * lado) / raio) % 6.2831853, lado > 0 ? 0 : Math.PI, 0, 'YXZ'));
          local.compose(p.set((lado * bitola) / 2, raio, z), q, escala.setScalar(raio)).premultiply(m);
          this.#rodas.setMatrixAt(rodas++, local);
        }
      }
    }
    // A do jogador encolhe e some quando ele voa.
    const k = 1 - jogador.alto / 2.6;
    if (k > 0) manchar(jogador.s, jogador.u, jogador.rumo, 2.75 * k, 5.4 * k);
    this.#manchas.count = manchas;
    this.#manchas.instanceMatrix.needsUpdate = true;
    this.#rodas.count = rodas;
    this.#rodas.instanceMatrix.needsUpdate = true;
    for (const { pintura, detalhe } of this.#pecas.values()) {
      pintura.visible = pintura.count > 0;
      pintura.instanceMatrix.needsUpdate = true;
      if (pintura.instanceColor) pintura.instanceColor.needsUpdate = true;
      if (!detalhe) continue;
      detalhe.visible = detalhe.count > 0;
      detalhe.instanceMatrix.needsUpdate = true;
    }
  }

  #tinta(v: Veiculo): Color {
    if (v.tipo === 'policia') return cor.set('#15161c');
    const lista = v.tipo === 'onibus' || v.tipo === 'caminhao' ? DOS_GRANDES : TINTAS;
    return cor.set(lista[Math.floor(v.cor * lista.length)]!);
  }

  #matriz(v: Veiculo, s: number, u: number, rumo: number, rola: number, freando: number): void {
    this.pista.ponto(s, u, p);
    const altura = (a: number) => this.transito.altura(s + Math.cos(rumo) * a, u + Math.sin(rumo) * a);
    const meio = TIPOS[v.tipo].comprimento * 0.3;
    const [f, t] = [altura(meio), altura(-meio)];
    p.y = (f + t) / 2;
    const arfa = Math.abs(f - t) > 3 ? 0 : -Math.atan2(f - t, meio * 2);
    q.setFromEuler(e.set(arfa + freando, this.pista.rumo(s) - rumo, rola, 'YXZ'));
    m.compose(p, q, escala.setScalar(1));
  }
}

/** Cromado, vidro e borracha numa malha só: o quarto canal da cor do vértice diz quanto cada peça reflete. */
function materialDosDetalhes(reflexo: Texture): MeshPhongMaterial {
  const m = new MeshPhongMaterial({ vertexColors: true, specular: '#d8dcf0', shininess: 140, envMap: reflexo, combine: MixOperation, reflectivity: 0.7 });
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <specularmap_fragment>', `
      #ifdef USE_COLOR_ALPHA
        float specularStrength = vColor.a;
      #else
        float specularStrength = 0.1;
      #endif`);
  };
  m.customProgramCacheKey = () => 'detalhes-do-transito';
  return m;
}

function materialDaMancha(): MeshBasicMaterial {
  const n = semTela ? 4 : 64;
  const mapa = pintarTextura(n, n, (u, v) => {
    const borda = (t: number) => degrau(0, 0.3, t) * degrau(0, 0.3, 1 - t);
    return [0.02, 0.02, 0.05, borda(u) * borda(v) * 0.86];
  });
  return new MeshBasicMaterial({ map: mapa, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
}

function rodaSimples(): BufferGeometry {
  const g = new CylinderGeometry(1, 1, 0.66, 12).rotateZ(Math.PI / 2);
  g.setAttribute('color', new BufferAttribute(new Float32Array(g.attributes['position']!.count * 3).fill(0.05), 3));
  return g;
}
