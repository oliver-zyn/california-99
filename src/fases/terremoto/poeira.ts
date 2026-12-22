import { BufferAttribute, BufferGeometry, Color, type ColorRepresentation, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, type Texture, type Vector3 } from 'three';
import { Sorteio } from '../../motor/sorteio';

/** Rolos de poeira de prédio caindo: cada um cresce, gira e se desfaz. A textura é o grão da rua. */
export class Poeira extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  readonly #quantos: number;
  readonly #lugar: Float32Array;
  readonly #dados: Float32Array;
  readonly #v: Float32Array;
  readonly #vida: Float32Array;
  readonly #sorteio = new Sorteio(41);
  #proximo = 0;
  #vivos = 0;

  constructor(quantos: number, grao: Texture, cor: ColorRepresentation = '#a9a7ae') {
    const plano = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.setIndex(plano.index);
    g.setAttribute('position', plano.attributes['position']!);
    const lugar = new Float32Array(quantos * 3);
    const dados = new Float32Array(quantos * 4);
    g.setAttribute('lugar', new InstancedBufferAttribute(lugar, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('dados', new InstancedBufferAttribute(dados, 4).setUsage(DynamicDrawUsage));
    super(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { grao: { value: grao }, cor: { value: new Color(cor) } },
        vertexShader: /* glsl */ `
          attribute vec3 lugar;
          attribute vec4 dados; // tamanho, giro, alfa, sorte
          varying vec2 vP;
          varying vec2 vDados;
          void main() {
            vP = position.xy * 2.0;
            vec4 visao = viewMatrix * vec4(lugar, 1.0);
            float c = cos(dados.y), s = sin(dados.y);
            visao.xy += mat2(c, s, -s, c) * position.xy * dados.x;
            // Colado na câmera ele some, em vez de tapar a tela.
            vDados = vec2(dados.z * smoothstep(1.2, 4.5, -visao.z), dados.w);
            gl_Position = projectionMatrix * visao;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D grao;
          uniform vec3 cor;
          varying vec2 vP;
          varying vec2 vDados;
          void main() {
            float r = length(vP);
            float rolo = texture2D(grao, vP * 0.13 + vDados.y).g * 0.7 + texture2D(grao, vP * 0.31 - vDados.y).g * 0.3;
            float a = smoothstep(1.0, 0.25, r + (rolo - 0.5) * 0.9) * vDados.x;
            if (a < 0.004) discard;
            float luz = 0.72 + 0.42 * rolo + 0.12 * vP.y;
            gl_FragColor = vec4(cor * luz, a);
          }`,
      }),
    );
    this.#quantos = quantos;
    this.#lugar = lugar;
    this.#dados = dados;
    this.#v = new Float32Array(quantos * 3);
    this.#vida = new Float32Array(quantos * 4);
    this.frustumCulled = false;
    this.renderOrder = 5;
  }

  soltar(em: Vector3, vx: number, vy: number, vz: number, tamanho: number, vida: number, alfa = 0.5, espalhar = 1): void {
    const i = this.#proximo;
    this.#proximo = (i + 1) % this.#quantos;
    const s = this.#sorteio;
    const solto = () => (s.valor() + s.valor() - 1) * espalhar;
    this.#lugar.set([em.x + solto() * 0.4, em.y + solto() * 0.2, em.z + solto() * 0.4], i * 3);
    this.#v.set([vx + solto(), vy + solto() * 0.5, vz + solto()], i * 3);
    const v = vida * s.entre(0.7, 1.3);
    this.#vida.set([v, v, tamanho * s.entre(0.7, 1.3), alfa], i * 4);
    this.#dados[i * 4 + 1] = s.entre(0, 6.28);
    this.#dados[i * 4 + 3] = s.valor();
    this.#vivos = Math.max(this.#vivos, v);
  }

  /** Um baque: anel de poeira que se espalha rente ao chão. */
  baque(em: Vector3, forca: number, quantos = 14): void {
    for (let i = 0; i < quantos; i++) {
      const a = (i / quantos) * Math.PI * 2 + this.#sorteio.valor();
      const v = forca * this.#sorteio.entre(1.4, 3.6);
      this.soltar(em, Math.sin(a) * v, this.#sorteio.entre(0.4, 1.8) * forca, Math.cos(a) * v, 1.1 + forca * 1.2, 1.5 + forca * 0.5, 0.42);
    }
  }

  atualizar(dt: number): void {
    this.visible = this.#vivos > 0;
    if (!this.visible) return;
    this.#vivos -= dt;
    const freio = Math.exp(-1.9 * dt);
    const [p, d, v, vida] = [this.#lugar, this.#dados, this.#v, this.#vida];
    for (let i = 0; i < this.#quantos; i++) {
      const resta = (vida[i * 4]! -= dt);
      if (resta <= 0) {
        d[i * 4] = d[i * 4 + 2] = 0;
        continue;
      }
      const k = i * 3;
      for (let e = 0; e < 3; e++) {
        v[k + e]! *= freio;
        p[k + e]! += v[k + e]! * dt;
      }
      p[k + 1]! += 0.18 * dt;
      const t = 1 - resta / vida[i * 4 + 1]!;
      d[i * 4] = vida[i * 4 + 2]! * (0.45 + 1.55 * Math.sqrt(t));
      d[i * 4 + 1]! += (i % 2 ? 0.25 : -0.25) * dt;
      d[i * 4 + 2] = vida[i * 4 + 3]! * Math.min(1, t * 9) * (1 - t) ** 1.3;
    }
    this.geometry.attributes['lugar']!.needsUpdate = true;
    this.geometry.attributes['dados']!.needsUpdate = true;
  }
}

/** Cacos de vidro que caem girando e piscam contra a luz. Só desenho: caem e quicam no chão. */
export class Cacos extends Mesh<BufferGeometry, ShaderMaterial> {
  readonly #quantos: number;
  readonly #p: Float32Array;
  readonly #v: Float32Array;
  readonly #giro: Float32Array;
  readonly #estado: Float32Array;
  readonly #sorteio = new Sorteio(97);
  #proximo = 0;

  constructor(quantos: number) {
    const g = new BufferGeometry();
    const cantos = new Float32Array(quantos * 9);
    const quem = new Float32Array(quantos * 9);
    const giros = new Float32Array(quantos * 9);
    const s = new Sorteio(5);
    for (let i = 0; i < quantos; i++) {
      const t = s.entre(0.07, 0.26);
      cantos.set([-t, -t * 0.5, 0, t * s.entre(0.4, 1), -t * s.entre(0, 0.9), 0, t * s.entre(-0.5, 0.6), t, 0], i * 9);
    }
    g.setAttribute('position', new BufferAttribute(cantos, 3));
    g.setAttribute('lugar', new BufferAttribute(quem, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('giro', new BufferAttribute(giros, 3).setUsage(DynamicDrawUsage));
    super(
      g,
      new ShaderMaterial({
        side: 2,
        transparent: true,
        vertexShader: /* glsl */ `
          attribute vec3 lugar;
          attribute vec3 giro;
          varying float vLuz;
          void main() {
            float a = length(giro);
            vec3 e = giro / max(a, 0.001);
            vec3 p = position * cos(a) + cross(e, position) * sin(a) + e * dot(e, position) * (1.0 - cos(a));
            vec3 n0 = vec3(0.0, 0.0, 1.0);
            vec3 n = n0 * cos(a) + cross(e, n0) * sin(a) + e * dot(e, n0) * (1.0 - cos(a));
            vLuz = pow(abs(dot(n, normalize(vec3(-0.5, 0.74, -0.45)))), 5.0);
            gl_Position = projectionMatrix * viewMatrix * vec4(lugar + p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying float vLuz;
          void main() {
            gl_FragColor = vec4(mix(vec3(0.36, 0.47, 0.72), vec3(0.95, 0.98, 1.0), vLuz), 0.55 + 0.45 * vLuz);
          }`,
      }),
    );
    this.#quantos = quantos;
    this.#p = quem;
    this.#giro = giros;
    this.#v = new Float32Array(quantos * 6);
    this.#estado = new Float32Array(quantos);
    this.frustumCulled = false;
    this.visible = false;
  }

  soltar(em: Vector3, vx: number, vy: number, vz: number, espalhar: number): void {
    const i = this.#proximo;
    this.#proximo = (i + 1) % this.#quantos;
    const s = this.#sorteio;
    const solto = () => (s.valor() + s.valor() - 1) * espalhar;
    const p = [em.x + solto() * 0.5, em.y + solto() * 0.5, em.z + solto() * 0.5];
    for (let k = 0; k < 3; k++) this.#p.set(p, i * 9 + k * 3);
    this.#v.set([vx + solto(), vy + solto(), vz + solto(), s.entre(-9, 9), s.entre(-9, 9), s.entre(-9, 9)], i * 6);
    this.#estado[i] = 6;
    this.visible = true;
  }

  atualizar(dt: number): void {
    if (!this.visible) return;
    let vivos = false;
    for (let i = 0; i < this.#quantos; i++) {
      if (this.#estado[i]! <= 0) continue;
      vivos = true;
      const resta = (this.#estado[i]! -= dt);
      const [a, b] = [i * 9, i * 6];
      const v = this.#v;
      v[b + 1]! -= 11 * dt;
      for (let e = 0; e < 3; e++) {
        this.#p[a + e]! += v[b + e]! * dt;
        this.#giro[a + e]! += v[b + 3 + e]! * dt;
      }
      if (this.#p[a + 1]! < 0.04) {
        this.#p[a + 1] = 0.04;
        v[b + 1] = Math.abs(v[b + 1]!) > 3 ? Math.abs(v[b + 1]!) * 0.22 : 0;
        for (const e of [0, 2, 3, 4, 5]) v[b + e]! *= 0.35;
      }
      if (resta <= 0) this.#p[a + 1] = -50;
      for (let k = 1; k < 3; k++) {
        this.#p.copyWithin(a + k * 3, a, a + 3);
        this.#giro.copyWithin(a + k * 3, a, a + 3);
      }
    }
    this.visible = vivos;
    this.geometry.attributes['lugar']!.needsUpdate = true;
    this.geometry.attributes['giro']!.needsUpdate = true;
  }
}
