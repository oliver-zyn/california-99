// Leitor mínimo de GLB para os testes: acessores, poses de animação e malha com a pele aplicada.
import { readFileSync } from 'node:fs'

const VETOR = {
  5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array,
}
const TAMANHO = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
const MAXIMO = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }

export class Glb {
  constructor(caminho) {
    const b = readFileSync(caminho)
    this.bytes = b.length
    if (b.readUInt32LE(0) !== 0x46546c67) throw new Error(`${caminho} não é GLB`)
    const n = b.readUInt32LE(12)
    this.json = JSON.parse(b.subarray(20, 20 + n).toString('utf8'))
    this.bin = b.subarray(28 + n)
    this.nos = this.json.nodes
    this.indice = Object.fromEntries(this.nos.map((x, i) => [x.name, i]))
    this.pai = this.nos.map(() => -1)
    this.nos.forEach((x, i) => x.children?.forEach((f) => { this.pai[f] = i }))
  }

  ler(i) {
    const a = this.json.accessors[i]
    const v = this.json.bufferViews[a.bufferView]
    const T = VETOR[a.componentType]
    const k = TAMANHO[a.type]
    const inicio = (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
    const passo = v.byteStride ?? k * T.BYTES_PER_ELEMENT
    const saida = new Float64Array(a.count * k)
    for (let e = 0; e < a.count; e++) {
      const p = inicio + e * passo
      const x = new T(this.bin.buffer.slice(this.bin.byteOffset + p, this.bin.byteOffset + p + k * T.BYTES_PER_ELEMENT))
      for (let c = 0; c < k; c++) saida[e * k + c] = a.normalized ? Math.max(x[c] / MAXIMO[a.componentType], -1) : x[c]
    }
    return saida
  }

  /** Canais de uma animação: { duracao, extras, canais: { osso: { rotation, translation } } }. */
  animacao(nome) {
    const a = this.json.animations.find((x) => x.name === nome)
    const canais = {}
    let duracao = 0
    for (const c of a.channels) {
      const s = a.samplers[c.sampler]
      const t = this.ler(s.input)
      duracao = Math.max(duracao, t.at(-1))
      const osso = this.nos[c.target.node].name
      ;(canais[osso] ??= {})[c.target.path] = { t, x: this.ler(s.output), k: c.target.path === 'rotation' ? 4 : 3 }
    }
    return { duracao, extras: a.extras ?? {}, canais }
  }

  /** Matriz no mundo de cada nó (linha a linha, 3x4), com a pose da animação no tempo dado. */
  mundo(animacao, tempo = 0) {
    const feitos = new Map()
    const no = (i) => {
      if (feitos.has(i)) return feitos.get(i)
      const x = this.nos[i]
      const c = animacao?.canais[x.name]
      const q = c?.rotation ? amostra(c.rotation, tempo) : x.rotation ?? [0, 0, 0, 1]
      const p = c?.translation ? amostra(c.translation, tempo) : x.translation ?? [0, 0, 0]
      let m = matriz(q, p)
      if (this.pai[i] >= 0) m = vezes(no(this.pai[i]), m)
      feitos.set(i, m)
      return m
    }
    return (nome) => no(typeof nome === 'number' ? nome : this.indice[nome])
  }

  /** Malhas do personagem prontas para `posar`. */
  pecas() {
    return this.nos.filter((n) => n.mesh !== undefined).map((n) => {
      const malha = this.json.meshes[n.mesh]
      const pr = malha.primitives[0]
      const skin = this.json.skins[n.skin]
      const inv = this.ler(skin.inverseBindMatrices)
      return {
        nome: malha.name, primitivas: malha.primitives.length, ossos: skin.joints.map((j) => this.nos[j].name),
        v: this.ler(pr.attributes.POSITION), j: this.ler(pr.attributes.JOINTS_0), w: this.ler(pr.attributes.WEIGHTS_0),
        indices: this.ler(pr.indices), material: this.json.materials[pr.material],
        inv: skin.joints.map((_, k) => {
          const m = inv.subarray(k * 16, k * 16 + 16)
          return [m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14]]
        }),
      }
    })
  }
}

/** Vértices da peça na pose. Os nomes dos ossos ligam a peça a qualquer arquivo com o mesmo esqueleto. */
export function posar(peca, mundo) {
  const ms = peca.ossos.map((n, k) => vezes(mundo(n), peca.inv[k]))
  const saida = new Float64Array(peca.v.length)
  const { v, w, j } = peca
  for (let i = 0; i < v.length / 3; i++) {
    const [a, b, c] = [i * 3, i * 3 + 1, i * 3 + 2]
    for (let k = i * 4; k < i * 4 + 4; k++) {
      const p = w[k]
      if (!p) continue
      const m = ms[j[k]]
      saida[a] += p * (m[0] * v[a] + m[1] * v[b] + m[2] * v[c] + m[3])
      saida[b] += p * (m[4] * v[a] + m[5] * v[b] + m[6] * v[c] + m[7])
      saida[c] += p * (m[8] * v[a] + m[9] * v[b] + m[10] * v[c] + m[11])
    }
  }
  return saida
}

export function amostra({ t, x, k }, tempo) {
  const n = t.length
  if (n === 1) return [...x.subarray(0, k)]
  let i = 0
  while (i < n - 2 && t[i + 1] <= tempo) i++
  const u = Math.min(Math.max((tempo - t[i]) / (t[i + 1] - t[i]), 0), 1)
  const a = x.subarray(i * k, i * k + k)
  const b = x.subarray(i * k + k, i * k + 2 * k)
  const s = k === 4 && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1
  const r = Array.from(a, (p, c) => p * (1 - u) + s * b[c] * u)
  if (k === 3) return r
  const m = Math.hypot(...r)
  return r.map((c) => c / m)
}

export function angulo(a, b) {
  const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) / Math.hypot(...a) / Math.hypot(...b)
  return (2 * Math.acos(Math.min(d, 1)) * 180) / Math.PI
}

function matriz([x, y, z, w], [a, b, c]) {
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), a,
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), b,
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), c,
  ]
}

function vezes(a, b) {
  const r = new Array(12)
  for (let l = 0; l < 3; l++) {
    for (let c = 0; c < 4; c++) {
      r[l * 4 + c] = a[l * 4] * b[c] + a[l * 4 + 1] * b[4 + c] + a[l * 4 + 2] * b[8 + c] + (c === 3 ? a[l * 4 + 3] : 0)
    }
  }
  return r
}
