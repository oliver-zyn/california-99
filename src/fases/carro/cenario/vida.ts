import { BoxGeometry, type BufferGeometry, BufferAttribute, Color, CylinderGeometry, DynamicDrawUsage, Euler, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { aproximar, limitar } from '../../../motor/contas';
import { Sorteio } from '../../../motor/sorteio';
import { type Carro, CARRO } from '../carro';
import { CANCELAS, CRUZAMENTO, CRUZAMENTOS, LADEIRAS, naRua, PARQUE, type Percurso, ROSQUINHA, SAIDA, SALTO, SEM_SAIDA } from '../percurso';
import { TRAVESSA, type Transito } from '../transito';
import type { Materiais } from './materiais';

const [m, q, e, v, w, um] = [new Matrix4(), new Quaternion(), new Euler(0, 0, 0, 'YXZ'), new Vector3(), new Vector3(), new Vector3(1, 1, 1)];
const cor = new Color();

function pintada(g: BufferGeometry, hex: string): BufferGeometry {
  const c = new Color(hex);
  const n = g.attributes['position']!.count;
  const cores = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(cores, i * 3);
  g.setAttribute('color', new BufferAttribute(cores, 3));
  return g;
}
const caixa = (l: number, a: number, f: number, x: number, y: number, z: number, hex: string) => pintada(new BoxGeometry(l, a, f).translate(x, y, z), hex);
const cano = (r0: number, r1: number, a: number, x: number, y: number, z: number, hex: string, lados = 10) => pintada(new CylinderGeometry(r1, r0, a, lados).translate(x, y, z), hex);
const bola = (r: number, x: number, y: number, z: number, hex: string) => pintada(new SphereGeometry(r, 9, 7).translate(x, y, z), hex);

/** Coisas de rua que voam quando o carro passa. A frente olha para a rua, em -X do lado direito. */
const MODELOS = {
  correio: () => mergeGeometries([caixa(0.52, 0.85, 0.58, 0, 0.66, 0, '#1c3a96'), pintada(new CylinderGeometry(0.29, 0.29, 0.52, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).translate(0, 1.08, 0), '#1c3a96'), caixa(0.1, 0.24, 0.1, 0.18, 0.12, 0.2, '#141c40'), caixa(0.1, 0.24, 0.1, -0.18, 0.12, 0.2, '#141c40'), caixa(0.1, 0.24, 0.1, 0.18, 0.12, -0.2, '#141c40'), caixa(0.1, 0.24, 0.1, -0.18, 0.12, -0.2, '#141c40'), caixa(0.02, 0.2, 0.4, 0.27, 0.86, 0, '#dfe3f2')]),
  hidrante: () => mergeGeometries([cano(0.17, 0.17, 0.1, 0, 0.05, 0, '#a81f16'), cano(0.12, 0.12, 0.5, 0, 0.34, 0, '#c4281c'), bola(0.14, 0, 0.62, 0, '#c4281c'), cano(0.05, 0.05, 0.1, 0, 0.79, 0, '#d8d8de', 6), pintada(new CylinderGeometry(0.07, 0.07, 0.42, 8).rotateX(Math.PI / 2).translate(0, 0.44, 0), '#d8d8de')]),
  cone: () => mergeGeometries([caixa(0.4, 0.05, 0.4, 0, 0.025, 0, '#c2410c'), cano(0.15, 0.03, 0.68, 0, 0.39, 0, '#e8590c', 12), cano(0.112, 0.084, 0.14, 0, 0.42, 0, '#f1f1f1', 12)]),
  tambor: () => mergeGeometries([cano(0.3, 0.27, 1, 0, 0.5, 0, '#e2560e', 14), cano(0.297, 0.29, 0.16, 0, 0.42, 0, '#f1f1f1', 14), cano(0.288, 0.282, 0.16, 0, 0.74, 0, '#f1f1f1', 14)]),
  lixeira: () => mergeGeometries([cano(0.24, 0.29, 0.86, 0, 0.43, 0, '#3c4a40', 12), cano(0.31, 0.2, 0.14, 0, 0.93, 0, '#2a332c', 12)]),
  jornal: () => mergeGeometries([caixa(0.46, 0.62, 0.42, 0, 0.72, 0, '#c9a21a'), caixa(0.02, 0.3, 0.32, 0.235, 0.8, 0, '#cfd6e6'), cano(0.04, 0.04, 0.42, 0, 0.21, 0, '#2a2a32', 6), caixa(0.36, 0.04, 0.34, 0, 0.02, 0, '#2a2a32')]),
  parquimetro: () => mergeGeometries([cano(0.035, 0.035, 1.1, 0, 0.55, 0, '#6c7080', 7), caixa(0.14, 0.26, 0.18, 0, 1.2, 0, '#565a68'), pintada(new CylinderGeometry(0.09, 0.09, 0.14, 10).rotateZ(Math.PI / 2).translate(0, 1.34, 0), '#565a68')]),
  poste: () => mergeGeometries([cano(0.1, 0.06, 6.4, 0, 3.2, 0, '#2c3038', 8), cano(0.17, 0.13, 0.5, 0, 0.25, 0, '#2c3038', 8), pintada(new CylinderGeometry(0.04, 0.045, 1.6, 6).rotateZ(-1.35).translate(0.78, 6.52, 0), '#2c3038'), caixa(0.7, 0.13, 0.24, 1.7, 6.66, 0, '#454b58'), caixa(0.56, 0.04, 0.18, 1.7, 6.58, 0, '#fff6d0')]),
  banco: () => mergeGeometries([caixa(0.5, 0.06, 1.7, 0, 0.44, 0, '#7a5230'), caixa(0.06, 0.36, 1.7, -0.27, 0.72, 0, '#7a5230'), caixa(0.46, 0.42, 0.07, 0, 0.21, 0.66, '#2c3038'), caixa(0.46, 0.42, 0.07, 0, 0.21, -0.66, '#2c3038')]),
} as const;
type Coisa = keyof typeof MODELOS;
const PESO: Record<Coisa, number> = { correio: 0.8, hidrante: 0.7, cone: 0.25, tambor: 0.35, lixeira: 0.45, jornal: 0.6, parquimetro: 0.5, poste: 1.5, banco: 0.8 };

interface Solta {
  tipo: Coisa | 'cavalete' | 'braco';
  i: number;
  antes: Vector3;
  posicao: Vector3;
  giro: Quaternion;
  velocidade: Vector3;
  gira: Vector3;
  eixo: Vector3;
  tempo: number;
  chao: number;
}

const DO_GIRO = new Quaternion();

/** Mobília da rua, cancelas e a barreira de rua sem saída: tudo quebra. */
export class Quebraveis extends Group {
  readonly #malhas = new Map<Solta['tipo'], InstancedMesh>();
  readonly #inteiras: { tipo: Solta['tipo']; i: number; s: number; u: number; raio: number }[] = [];
  readonly #soltas: Solta[] = [];
  readonly #bracos: { s: number; u: number; lado: number; sobe: number; quebrado: boolean }[] = [];
  aoQuebrar: (tipo: Solta['tipo']) => void = () => undefined;

  constructor(private readonly pista: Percurso, private readonly transito: Transito, m0: Materiais, semente: number) {
    super();
    const s = new Sorteio(semente * 29 + 13);
    const lugares = new Map<Coisa, [s: number, u: number, giro: number][]>();
    const por = (tipo: Coisa, onde: number, u: number, giro = 0) => lugares.set(tipo, [...(lugares.get(tipo) ?? []), [onde, u, giro]]);
    const quadras: [number, number][] = [[SALTO + 44, LADEIRAS - 4]];
    CRUZAMENTOS.forEach((c, i) => quadras.push([c + CRUZAMENTO + 3, (CRUZAMENTOS[i + 1] ?? PARQUE + 20) - 3]));
    quadras.push([SAIDA + 6, ROSQUINHA - 12], [ROSQUINHA + 14, TRAVESSA - 3], [TRAVESSA + CRUZAMENTO + 3, TRAVESSA + 60]);
    for (const [de, ate] of quadras) {
      for (const lado of [-1, 1]) {
        for (let z = de + 6 + (lado > 0 ? 0 : 9); z < ate; z += 24) por('poste', z, lado * 8.1);
        for (let z = de + s.entre(1, 5); z < ate; z += s.entre(5, 11)) {
          const tipo = s.escolher(['correio', 'hidrante', 'lixeira', 'jornal', 'parquimetro', 'parquimetro', 'cone', 'jornal'] as const);
          por(tipo, z, lado * s.entre(8.3, 8.9));
        }
      }
    }
    // Cones que fecham a obra do salto e a chegada à rua sem saída.
    for (let i = 0; i < 9; i++) por('tambor', 1446 + i * 5.6, (i % 2 ? 1 : -1) * 6.4);
    for (const u of [-9.5, -8, 8, 9.5]) por('tambor', SEM_SAIDA - 3, u);
    for (let i = 0; i < 6; i++) por('banco', PARQUE + 34 + i * 9, (i % 2 ? 1 : -1) * 9.4);

    const material = new MeshLambertMaterial({ vertexColors: true });
    for (const [tipo, lista] of lugares) {
      const malha = this.#criar(tipo, MODELOS[tipo](), material, lista.length);
      lista.forEach(([onde, u, giro], i) => {
        pista.ponto(onde, u, v);
        malha.setMatrixAt(i, m.compose(v, q.setFromEuler(e.set(0, pista.rumo(onde) + (u > 0 ? 0 : Math.PI) + giro, 0)), um));
        this.#inteiras.push({ tipo, i, s: onde, u, raio: tipo === 'banco' ? 0.8 : 0.32 });
      });
      malha.computeBoundingSphere();
    }

    // DEAD END: cavaletes atravessados na rua, de tábuas listradas.
    const tabua = mergeGeometries([new BoxGeometry(2.6, 0.26, 0.05).translate(0, 1.05, 0), new BoxGeometry(2.6, 0.26, 0.05).translate(0, 0.62, 0), new BoxGeometry(0.07, 1.3, 0.5).translate(-1.05, 0.62, 0.06), new BoxGeometry(0.07, 1.3, 0.5).translate(1.05, 0.62, 0.06)]);
    pintada(tabua, '#d8ff50');
    const uv = tabua.attributes['uv']!;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 4);
    const cavaletes = this.#criar('cavalete', tabua, m0.listras, 5);
    for (let i = 0; i < 5; i++) {
      const u = (i - 2) * 2.75;
      pista.ponto(SEM_SAIDA, u, v);
      cavaletes.setMatrixAt(i, m.compose(v, q.setFromEuler(e.set(0, pista.rumo(SEM_SAIDA), 0)), um));
      this.#inteiras.push({ tipo: 'cavalete', i, s: SEM_SAIDA, u, raio: 1.3 });
    }

    // Cancelas do pedágio: um braço por faixa, preso no pilar.
    const braco = new BoxGeometry(4.35, 0.3, 0.07).translate(2.175, 0, 0);
    pintada(braco, '#ffffff');
    const uvb = braco.attributes['uv']!;
    for (let i = 0; i < uvb.count; i++) uvb.setX(i, uvb.getX(i) * 9);
    for (const c of CANCELAS) for (const [u, lado] of [[-11.3, -1], [-5.7, -1], [0, -1], [0, 1], [5.7, 1], [11.3, 1]] as const) this.#bracos.push({ s: c, u, lado, sobe: 0, quebrado: false });
    this.#criar('braco', braco, m0.listras, this.#bracos.length).frustumCulled = false;
    this.#moverBracos(0);
  }

  #criar(tipo: Solta['tipo'], g: BufferGeometry, material: MeshLambertMaterial, n: number): InstancedMesh {
    const malha = new InstancedMesh(g, material, n);
    malha.instanceMatrix.setUsage(DynamicDrawUsage);
    malha.castShadow = malha.receiveShadow = true;
    malha.frustumCulled = false;
    this.#malhas.set(tipo, malha);
    this.add(malha);
    return malha;
  }

  #soltar(tipo: Solta['tipo'], i: number, leva: Vector3, forte: number): void {
    this.#malhas.get(tipo)!.getMatrixAt(i, m);
    const posicao = new Vector3();
    const giro = new Quaternion();
    m.decompose(posicao, giro, w);
    const sorte = ((i * 37 + tipo.length * 11) % 17) / 17 - 0.5;
    this.#soltas.push({
      tipo, i, antes: posicao.clone(), posicao, giro, tempo: 0, chao: posicao.y - (tipo === 'braco' ? 1 : 0),
      velocidade: leva.clone().multiplyScalar(0.72 * forte).add(w.set(sorte * 5, 4.5 + Math.abs(sorte) * 5, sorte * 3)),
      gira: new Vector3(sorte * 9, sorte * 12, 6 + sorte * 8), eixo: new Vector3(),
    });
    this.aoQuebrar(tipo);
  }

  /** O braço que estava na faixa do carro sai voando. */
  quebrarCancela(s: number, u: number, velocidade: Vector3): void {
    this.#bracos.forEach((b, i) => {
      if (b.quebrado || Math.abs(b.s - s) > 0.1) return;
      const centro = b.u + b.lado * 2.9;
      if (Math.abs(centro - u) > 3.2) return;
      b.quebrado = true;
      this.#soltar('braco', i, velocidade, 0.8);
    });
  }

  #moverBracos(dt: number): void {
    const malha = this.#malhas.get('braco')!;
    let mexeu = dt === 0;
    this.#bracos.forEach((b, i) => {
      if (b.quebrado) return;
      const centro = b.u + b.lado * 2.9;
      const vem = this.transito.perto.some(c => Math.abs(c.u - centro) < 2.4 && Math.abs(b.s - c.s) < 17);
      const antes = b.sobe;
      b.sobe = aproximar(b.sobe, vem ? 1.35 : 0, vem ? 7 : 3, dt);
      if (dt && Math.abs(b.sobe - antes) < 1e-4) return;
      mexeu = true;
      this.pista.ponto(b.s, b.u + b.lado * 0.75, v);
      v.y += 1.05;
      q.setFromEuler(e.set(0, this.pista.rumo(b.s) + (b.lado > 0 ? Math.PI : 0), b.sobe));
      malha.setMatrixAt(i, m.compose(v, q, um));
    });
    if (mexeu) malha.instanceMatrix.needsUpdate = true;
  }

  passo(dt: number, carro: Carro): void {
    const { s, u } = carro.lugar;
    if (s > CANCELAS[0] - 460 && s < CANCELAS[1] + 90) this.#moverBracos(dt);
    const cs = Math.abs(Math.cos(carro.rumo - this.pista.rumo(s)));
    const [alcanceS, alcanceU] = [CARRO.meioComprimento * cs + CARRO.meiaLargura * (1 - cs), CARRO.meiaLargura + CARRO.meioComprimento * Math.sqrt(1 - Math.min(1, cs * cs)) * 0.8];
    for (let k = this.#inteiras.length - 1; k >= 0; k--) {
      const c = this.#inteiras[k]!;
      if (Math.abs(c.s - s) > alcanceS + c.raio || Math.abs(c.u - u) > alcanceU + c.raio) continue;
      if (carro.posicao.y > this.pista.chao(c.s, c.u) + 1.1) continue;
      this.#inteiras.splice(k, 1);
      this.#soltar(c.tipo, c.i, carro.velocidade, 1.25 - 0.3 * (PESO[c.tipo as Coisa] ?? 0.6));
      const freio = 1 - 0.022 * (PESO[c.tipo as Coisa] ?? 0.5);
      carro.velocidade.x *= freio;
      carro.velocidade.z *= freio;
    }
    for (let k = this.#soltas.length - 1; k >= 0; k--) {
      const c = this.#soltas[k]!;
      c.tempo += dt;
      c.antes.copy(c.posicao);
      c.velocidade.y -= 16 * dt;
      c.posicao.addScaledVector(c.velocidade, dt);
      const chao = c.chao + 0.12;
      if (c.posicao.y < chao && c.velocidade.y < 0 && c.tempo < 2.2) {
        c.posicao.y = chao;
        c.velocidade.y *= -0.32;
        c.velocidade.x *= 0.62;
        c.velocidade.z *= 0.62;
        c.gira.multiplyScalar(0.55);
      }
      const roda = c.gira.length();
      if (roda > 0.01) c.giro.premultiply(DO_GIRO.setFromAxisAngle(c.eixo.copy(c.gira).divideScalar(roda), roda * dt));
      if (c.tempo <= 5) continue;
      this.#mostrar(c, w.setScalar(0), 1);
      this.#soltas.splice(k, 1);
    }
  }

  #mostrar(c: Solta, tamanho: Vector3, alfa: number): void {
    const malha = this.#malhas.get(c.tipo)!;
    malha.setMatrixAt(c.i, m.compose(v.lerpVectors(c.antes, c.posicao, alfa), c.giro, tamanho));
    malha.instanceMatrix.needsUpdate = true;
  }

  desenhar(alfa: number): void {
    for (const c of this.#soltas) this.#mostrar(c, um, alfa);
  }
}

interface Pedestre {
  s: number;
  u: number;
  casa: number;
  sentido: number;
  v: number;
  passeio: number;
  fase: number;
  foge: number;
  alto: number;
}

/** Gente na calçada: anda, e pula para a parede quando o carro sobe no meio-fio. */
export class Pedestres extends Group {
  readonly #gente: Pedestre[] = [];
  readonly #malha: InstancedMesh;
  readonly #ritmo: InstancedBufferAttribute;

  constructor(private readonly pista: Percurso, semente: number) {
    super();
    const s = new Sorteio(semente * 43 + 1);
    const quadras: [number, number][] = [[SALTO + 48, LADEIRAS - 3]];
    CRUZAMENTOS.forEach((c, i) => quadras.push([c + CRUZAMENTO + 3, (CRUZAMENTOS[i + 1] ?? PARQUE + 24) - 3]));
    quadras.push([TRAVESSA - 50, TRAVESSA - 4]);
    for (const [de, ate] of quadras) {
      for (const lado of [-1, 1]) {
        for (let k = 0; k < 6; k++) {
          const u = lado * s.entre(9.3, 11);
          const passeio = s.chance(0.2) ? 0 : s.entre(1, 1.6);
          this.#gente.push({ s: s.entre(de, ate), u, casa: u, sentido: s.chance(0.5) ? 1 : -1, v: passeio, passeio, fase: s.valor() * 6.28, foge: 0, alto: s.entre(0.92, 1.06) });
        }
      }
    }
    const n = this.#gente.length;
    const g = pessoa();
    this.#ritmo = new InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(DynamicDrawUsage);
    g.setAttribute('ritmo', this.#ritmo);
    const [camisas, calcas, peles, cabelos] = [['#b8242a', '#e8e6e0', '#2c4a9a', '#3a8a5a', '#d8a020', '#7a3a8a', '#202028'], ['#23283c', '#2c2c30', '#6a5a48', '#4a5a7a'], ['#c98d68', '#8a5a3c', '#e2b08c', '#5a3a28'], ['#2a1c14', '#1a1416', '#8a5a2a', '#c8a04a', '#8a2a1a']];
    for (const [nome, lista] of [['camisa', camisas], ['calca', calcas], ['pele', peles], ['cabelo', cabelos]] as const) {
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) cor.set(s.escolher(lista!)).toArray(a, i * 3);
      g.setAttribute(nome, new InstancedBufferAttribute(a, 3));
    }
    const material = new MeshLambertMaterial();
    material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          attribute vec2 ritmo; attribute float membro; attribute float peca; attribute vec3 camisa, calca, pele, cabelo;
          varying vec3 vTinta;
          vec3 dobrar(vec3 p, float eixo, float a) { float c = cos(a), s = sin(a); p.y -= eixo; return vec3(p.x, p.y * c - p.z * s + eixo, p.y * s + p.z * c); }`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `#include <beginnormal_vertex>
          float balanca = sin(ritmo.x) * ritmo.y;
          float giro = membro == 1.0 ? balanca : membro == 2.0 ? -balanca : membro == 3.0 ? -balanca * 0.8 : membro == 4.0 ? balanca * 0.8 : 0.0;
          float quadril = membro > 2.5 ? 1.42 : 0.9;
          objectNormal = dobrar(objectNormal + vec3(0.0, quadril, 0.0), quadril, giro) - vec3(0.0, quadril, 0.0);`)
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          transformed = dobrar(transformed, quadril, giro);
          // A canela dobra atrás na volta do passo.
          if (membro > 0.5 && membro < 2.5 && position.y < 0.48) transformed = transformed + vec3(0.0, 0.1, -0.2) * ritmo.y * max(0.0, cos(ritmo.x + (membro == 1.0 ? 0.0 : 3.1416))) * (0.48 - position.y) * 2.0;
          transformed.y += abs(cos(ritmo.x)) * 0.035 * ritmo.y;
          vTinta = peca < 0.5 ? camisa : peca < 1.5 ? calca : peca < 2.5 ? pele : peca < 3.5 ? cabelo : vec3(0.08);`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTinta;').replace('#include <color_fragment>', 'diffuseColor.rgb = vTinta;');
    };
    this.#malha = new InstancedMesh(g, material, n);
    this.#malha.instanceMatrix.setUsage(DynamicDrawUsage);
    this.#malha.castShadow = true;
    this.#malha.frustumCulled = false;
    this.add(this.#malha);
  }

  passo(dt: number, carro: Carro): void {
    const eu = carro.lugar;
    for (const p of this.#gente) {
      const d = p.s - eu.s;
      if (d < -30 || d > 190) continue;
      const lado = Math.sign(p.casa);
      const tempo = d / Math.max(4, carro.rapidez);
      const perigo = eu.u * lado > 5.2 && tempo > -0.1 && tempo < 1.1;
      p.foge = aproximar(p.foge, perigo ? 1 : 0, perigo ? 9 : 1.2, dt);
      // Encosta na parede, fora do alcance do carro.
      p.u = aproximar(p.u, lado * Math.max(Math.abs(p.casa), 11.25 * p.foge), 8, dt);
      p.v = aproximar(p.v, p.passeio * (1 - p.foge), 4, dt);
      p.s += p.sentido * p.v * dt;
      p.fase += (p.v * 4.2 + p.foge * 12) * dt;
      const q0 = p.s - LADEIRAS;
      if (naRua(p.s) && q0 > 0 && p.s < PARQUE && ((q0 % 92) < CRUZAMENTO + 1.5 || (q0 % 92) > 90.5)) {
        p.sentido *= -1;
        p.s += p.sentido * 0.2;
      }
    }
  }

  desenhar(s: number): void {
    let n = 0;
    this.#gente.forEach((p, i) => {
      if (p.s < s - 40 || p.s > s + 200) {
        this.#malha.setMatrixAt(i, m.makeScale(0, 0, 0));
        return;
      }
      n++;
      this.pista.ponto(p.s, p.u, v);
      v.y += 0.02 + Math.sin(limitar(p.foge, 0, 1) * Math.PI) * 0.35;
      q.setFromEuler(e.set(0, this.pista.rumo(p.s) + (p.sentido < 0 ? Math.PI : 0) + p.foge * 1.2, 0));
      this.#malha.setMatrixAt(i, m.compose(v, q, w.setScalar(p.alto)));
      this.#ritmo.setXY(i, p.fase, limitar(p.v * 0.5 + p.foge * 0.7, 0, 0.8));
    });
    this.#malha.visible = n > 0;
    this.#malha.instanceMatrix.needsUpdate = this.#ritmo.needsUpdate = true;
  }
}

/** Corpo simples com volume: tronco afilado, braços, pernas, tênis e cabelo. `membro` diz o que balança; `peca`, a cor. */
function pessoa(): BufferGeometry {
  const parte = (g: BufferGeometry, membro: number, peca: number) => {
    const n = g.attributes['position']!.count;
    g.setAttribute('membro', new BufferAttribute(new Float32Array(n).fill(membro), 1));
    g.setAttribute('peca', new BufferAttribute(new Float32Array(n).fill(peca), 1));
    return g;
  };
  const osso = (r0: number, r1: number, a: number, x: number, y: number, z = 0) => new CylinderGeometry(r1, r0, a, 8).translate(x, y, z);
  const lista = [
    parte(osso(0.15, 0.2, 0.5, 0, 1.22).scale(1, 1, 0.66), 0, 0),
    parte(new SphereGeometry(0.2, 10, 6).scale(1, 0.4, 0.66).translate(0, 1.47, 0), 0, 0),
    parte(osso(0.16, 0.155, 0.16, 0, 0.93).scale(1, 1, 0.72), 0, 1),
    parte(osso(0.055, 0.055, 0.1, 0, 1.56), 0, 2),
    parte(new SphereGeometry(0.105, 10, 8).scale(0.92, 1.18, 1).translate(0, 1.69, 0.01), 0, 2),
    parte(new SphereGeometry(0.115, 10, 7, 0, Math.PI * 2, 0, 1.75).scale(0.96, 1.12, 1.02).translate(0, 1.715, -0.018), 0, 3),
  ];
  for (const [i, x] of [[1, 0.085], [2, -0.085]] as const) {
    lista.push(parte(osso(0.06, 0.085, 0.45, x, 0.67), i, 1), parte(osso(0.045, 0.062, 0.42, x, 0.27), i, 1), parte(new BoxGeometry(0.09, 0.08, 0.25).translate(x, 0.04, 0.05), i, 4));
  }
  for (const [i, x] of [[3, 0.225], [4, -0.225]] as const) {
    lista.push(parte(osso(0.045, 0.055, 0.3, x, 1.32), i, 0), parte(osso(0.034, 0.042, 0.3, x * 1.05, 1.03), i, 2));
  }
  return mergeGeometries(lista);
}
