import { AdditiveBlending, ConeGeometry, Group, InstancedMesh, type IUniform, Matrix4, Mesh, NormalBlending, type PerspectiveCamera, PlaneGeometry, Quaternion, ShaderMaterial, Sprite, SpriteMaterial, Vector3, Vector4 } from 'three';
import { degrau, TAU } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { Sorteio } from '../../motor/sorteio';
import { cristalino } from './rocha';

const ESPINHOS = 90;
const LASCAS = 130;

/** Véu na frente da câmera: borrão branco e roxo esticado de lado, colunas laranja e o clarão. */
function criarVeu(tempo: IUniform<number>): Mesh<PlaneGeometry, ShaderMaterial> {
  const m = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: NormalBlending,
      uniforms: { tempo, centro: { value: new Vector3() }, corpos: { value: [0, 1, 2, 3].map(() => new Vector4(9, 0, 0, 0.1)) }, brilho: { value: 0 }, colunas: { value: 0 }, clarao: { value: 0 }, aspecto: { value: 1.6 } },
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() {
          vP = position.xy;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 centro;
        uniform vec4 corpos[4];
        uniform float tempo, brilho, colunas, clarao, aspecto;
        varying vec2 vP;
        float acaso(float n) { return fract(sin(n * 91.7) * 4375.5); }
        void main() {
          // O brilho tem a forma dos corpos, da cintura para cima, arrastada de lado como fita ruim.
          float faixa = floor(vP.y * 70.0);
          float puxa = mix(0.5, 1.7, acaso(faixa + floor(tempo * 15.0) * 0.13)) * mix(acaso(floor(vP.y * 13.0) + floor(tempo * 9.0) * 0.7), 1.0, 0.45);
          float luz = 0.0;
          float perna = 0.0;
          for (int i = 0; i < 4; i++) {
            vec4 c = corpos[i];
            float x = abs(vP.x - c.x);
            float alto = smoothstep(c.y - 0.012, c.y + 0.012, vP.y) * smoothstep(c.z + 0.07, c.z - 0.05, vP.y);
            // Cabeça mais fina que os ombros.
            float meia = c.w * mix(1.0, 0.45, smoothstep(mix(c.y, c.z, 0.7), mix(c.y, c.z, 0.86), vP.y));
            float rastro = 1.0 - smoothstep(meia * 0.75, meia * (1.05 + puxa * 1.0 * brilho), x);
            luz += rastro * alto;
            perna += (1.0 - smoothstep(c.w * 0.3, c.w * 1.25, x)) * smoothstep(c.y - (c.z - c.y) * 1.5, c.y, vP.y) * step(vP.y, c.y);
          }
          vec2 p = (vP - centro.xy) * vec2(aspecto, 1.0);
          float miolo = exp(-pow(p.x / (0.16 + 0.3 * brilho * puxa), 2.0)) * exp(-pow(p.y / (0.1 + 0.13 * brilho), 2.0));
          luz = (luz * 0.72 + miolo * 1.25) * brilho;
          vec3 roxo = mix(vec3(0.42, 0.3, 1.0), vec3(1.0, 0.66, 0.95), acaso(faixa * 1.7 + floor(tempo * 6.0)));
          vec3 cor = mix(roxo, vec3(1.0), smoothstep(0.3, 0.8, luz));
          float a = clamp(luz * 1.3, 0.0, 1.0);
          float pe = clamp(perna, 0.0, 1.0) * 0.5 * brilho * (1.0 - a);
          cor = mix(cor, mix(vec3(0.3, 0.12, 0.9), vec3(0.95, 0.3, 0.6), acaso(floor(vP.x * 26.0))), pe / max(pe + a, 1e-4));
          a = max(a, pe);
          // Colunas de fogo que cruzam a tela.
          float onde = vP.x * 1.4 + sin(tempo * 1.9) * 0.7;
          float coluna = smoothstep(0.2, 0.05, abs(onde - 0.25)) + smoothstep(0.13, 0.03, abs(onde + 0.72 - tempo * 0.07)) * 0.8;
          coluna *= colunas * (0.55 + 0.45 * smoothstep(1.0, -0.6, vP.y));
          cor = mix(cor, vec3(1.0, 0.33, 0.05), clamp(coluna * (1.0 - a), 0.0, 1.0));
          a = max(a, coluna * 0.78);
          cor = mix(cor, vec3(1.0, 0.98, 1.0), clarao);
          gl_FragColor = vec4(cor, max(a, clarao));
        }`,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 50;
  return m;
}

const NADA = new Matrix4().makeScale(0, 0, 0);
const CIMA = new Vector3(0, 1, 0);

/** Da luz do cubo à explosão: espinhos de cristal que nascem dos corpos, lascas que voam e o véu de luz. */
export class Explosao extends Group {
  readonly veu: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly #espinhos: InstancedMesh;
  readonly #lascas: InstancedMesh;
  readonly #dosEspinhos: { quem: number; altura: number; dir: Vector3; tamanho: number; quando: number }[] = [];
  readonly #dasLascas: { dir: Vector3; v: number; gira: Vector3; tamanho: number }[] = [];
  readonly #halo: Sprite;
  readonly #m = new Matrix4();
  readonly #q = new Quaternion();
  readonly #p = new Vector3();
  readonly #e = new Vector3();

  constructor(tempo: IUniform<number>, private readonly centro: Vector3) {
    super();
    const s = new Sorteio(64);
    this.veu = criarVeu(tempo);
    const forma = new ConeGeometry(0.11, 1, 5).translate(0, 0.5, 0).toNonIndexed();
    forma.computeVertexNormals();
    const vidro = cristalino('#c3b2ff');
    this.#espinhos = new InstancedMesh(forma, vidro, ESPINHOS);
    this.#lascas = new InstancedMesh(forma, vidro, LASCAS);
    for (let i = 0; i < ESPINHOS; i++) {
      const a = s.entre(0, TAU);
      this.#dosEspinhos.push({ quem: i % 4, altura: s.entre(0.1, 1.75), dir: new Vector3(Math.sin(a), s.entre(-0.3, 1.1), Math.cos(a)).normalize(), tamanho: s.entre(0.16, 0.5), quando: s.entre(0, 0.6) });
    }
    for (let i = 0; i < LASCAS; i++) {
      const a = s.entre(0, TAU);
      this.#dasLascas.push({ dir: new Vector3(Math.sin(a), s.entre(-0.25, 1), Math.cos(a)).normalize(), v: s.entre(4, 15), gira: new Vector3(s.entre(-6, 6), s.entre(-6, 6), s.entre(-6, 6)), tamanho: s.entre(0.2, 0.8) });
    }
    const halo = pintarTextura(64, 64, (u, v) => {
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      const k = Math.max(0, 1 - r);
      return [0.75 + k * 0.25, 0.62 + k * 0.38, 1, k ** 2.4];
    });
    this.#halo = new Sprite(new SpriteMaterial({ map: halo, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }));
    this.#halo.position.copy(centro);
    for (const m of [this.#espinhos, this.#lascas]) {
      m.frustumCulled = false;
      this.add(m);
    }
    this.add(this.#halo, this.veu);
    this.desenhar(0, 0, []);
  }

  /** Põe tudo na placa de vídeo sem mostrar nada, para o estouro não engasgar na primeira vez. */
  aquecer(): void {
    this.desenhar(1e-6, 0, []);
    this.#halo.scale.setScalar(1e-3);
  }

  /** Diz ao véu onde cada corpo está na tela, da cintura ao alto da cabeça. */
  enquadrar(camera: PerspectiveCamera, corpos: readonly Vector3[]): void {
    const u = this.veu.material.uniforms;
    u['centro']!.value.copy(this.centro).project(camera);
    u['aspecto']!.value = camera.aspect;
    corpos.forEach((corpo, i) => {
      const cintura = this.#p.copy(corpo).setY(1.0).project(camera).y;
      const cabeca = this.#p.copy(corpo).setY(1.84).project(camera);
      (u['corpos']!.value as Vector4[])[i]!.set(cabeca.x, cintura, cabeca.y, ((cabeca.y - cintura) * 0.36) / camera.aspect);
    });
  }

  /** `carga` de 0 a 1 enquanto o cubo acende; `depois`, segundos desde a explosão (0 antes dela). */
  desenhar(carga: number, depois: number, corpos: readonly Vector3[]): void {
    const some = depois > 0 ? degrau(1.7, 0, depois) : 1;
    this.visible = carga > 0 && some > 0;
    if (!this.visible) return;
    this.#dosEspinhos.forEach((e, i) => {
      const corpo = corpos[e.quem];
      const k = degrau(0.45 + e.quando * 0.4, 0.62 + e.quando * 0.4, carga) * degrau(0.35, 0, depois);
      if (!corpo || k <= 0) return this.#espinhos.setMatrixAt(i, NADA);
      this.#q.setFromUnitVectors(CIMA, e.dir);
      this.#p.set(corpo.x + e.dir.x * 0.12, corpo.y + e.altura, corpo.z + e.dir.z * 0.12);
      this.#espinhos.setMatrixAt(i, this.#m.compose(this.#p, this.#q, this.#e.set(e.tamanho * 1.3, e.tamanho * k * 1.25, e.tamanho * 1.3)));
    });
    this.#dasLascas.forEach((l, i) => {
      if (depois <= 0) return this.#lascas.setMatrixAt(i, NADA);
      const d = l.v * (1 - Math.exp(-1.6 * depois)) * 0.75;
      this.#p.copy(this.centro).addScaledVector(l.dir, 0.4 + d).y -= 1.6 * depois ** 2;
      this.#q.setFromUnitVectors(CIMA, l.dir);
      this.#q.multiply(QG.setFromAxisAngle(this.#e.copy(l.gira).normalize(), l.gira.length() * depois));
      this.#lascas.setMatrixAt(i, this.#m.compose(this.#p, this.#q, this.#e.setScalar(l.tamanho * some)));
    });
    this.#espinhos.instanceMatrix.needsUpdate = this.#lascas.instanceMatrix.needsUpdate = true;
    this.#halo.scale.setScalar(0.5 + carga * 3.2 * some);
    this.#halo.material.opacity = Math.min(1, carga * 1.2) * some;
    const u = this.veu.material.uniforms;
    u['brilho']!.value = degrau(0.3, 1, carga) * (depois > 0 ? degrau(1.3, 0.1, depois) : 1);
    u['colunas']!.value = degrau(0.4, 0.7, carga) * degrau(1.7, 0.7, depois);
    u['clarao']!.value = depois > 0 ? degrau(0.75, 0.05, depois) : degrau(0.93, 1, carga) * 0.9;
  }
}
const QG = new Quaternion();
