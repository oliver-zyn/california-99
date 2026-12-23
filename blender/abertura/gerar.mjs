// Versões leves, para a subida da abertura, do que as fases já têm: a primeira tela não pode passar de 5 MB.
// Rodar: node blender/abertura/gerar.mjs [caminho do ffmpeg] [caminho do blender]
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Glb } from '../personagens/leitor.mjs'

const MODELOS = fileURLToPath(new URL('../../public/modelos/', import.meta.url))
const SAIDA = `${MODELOS}abertura/`
const [ffmpeg = 'ffmpeg', blender = 'blender'] = process.argv.slice(2)
mkdirSync(SAIDA, { recursive: true })

for (const [nome, lado, qualidade] of [['musgo', 640, 62], ['terra', 512, 60], ['pedra', 320, 60]]) {
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', `${MODELOS}floresta/${nome}.webp`, '-vf', `scale=${lado}:${lado}:flags=lanczos`,
    '-c:v', 'libwebp', '-quality', String(qualidade), '-compression_level', '6', `${SAIDA}${nome}.webp`])
}

// Carros vistos de cima: sem o que olha para baixo, com a posição em milímetros inteiros.
const transito = new Glb(`${MODELOS}carro/transito.glb`)
// O conversível só existe na abertura, e sai do Blender na hora.
const pasta = mkdtempSync(join(tmpdir(), 'abertura-'))
execFileSync(blender, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', fileURLToPath(new URL('conversivel.py', import.meta.url)), '--', join(pasta, 'c.glb')], { stdio: ['ignore', 'ignore', 'inherit'] })
const conversivel = new Glb(join(pasta, 'c.glb'))
rmSync(pasta, { recursive: true })
const materiais = transito.json.materials
const TIPOS = [...['sedan', 'cupe', 'compacto', 'perua', 'picape', 'policia'].map(tipo => [tipo, transito]), ['conversivel', conversivel]]
const pedacos = []
let tamanho = 0
const acessores = []
const vistas = []
const guardar = (dados, extra, vista = {}) => {
  const b = Buffer.from(dados.buffer, dados.byteOffset, dados.byteLength)
  vistas.push({ buffer: 0, byteOffset: tamanho, byteLength: b.length, ...vista })
  pedacos.push(b, Buffer.alloc((4 - (b.length % 4)) % 4))
  tamanho += b.length + ((4 - (b.length % 4)) % 4)
  acessores.push({ bufferView: vistas.length - 1, ...extra })
  return acessores.length - 1
}
const malhas = []
for (const [tipo, g] of TIPOS) {
  const { eixos, raio, bitola } = g.json.nodes[g.indice[`${tipo}_pintura`]].extras
  for (const parte of ['detalhe', 'pintura']) {
    const { attributes, indices, material } = g.json.meshes[g.nos[g.indice[`${tipo}_${parte}`]].mesh].primitives[0]
    const [v, n, lista] = [g.ler(attributes.POSITION), g.ler(attributes.NORMAL), g.ler(indices)]
    const cor = attributes.COLOR_0 === undefined ? null : g.ler(attributes.COLOR_0)
    const porVertice = cor && cor.length / (v.length / 3)
    const novo = new Map()
    const ids = []
    for (let i = 0; i < lista.length; i += 3) {
      const t = [...lista.subarray(i, i + 3)]
      const [a, b, c] = t.map(k => [...v.subarray(k * 3, k * 3 + 3)])
      const [ux, uz, vx, vz] = [b[0] - a[0], b[2] - a[2], c[0] - a[0], c[2] - a[2]]
      const [uy, vy] = [b[1] - a[1], c[1] - a[1]]
      const face = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
      if (face[1] < -0.15 * Math.hypot(...face) || Math.hypot(...face) < 1e-9) continue
      for (const k of t) {
        if (!novo.has(k)) novo.set(k, novo.size)
        ids.push(novo.get(k))
      }
    }
    // De cima, do pneu só se vê a borracha escura no vão da lataria: uma caixa por roda basta.
    const pneus = parte === 'pintura' ? [] : eixos.flatMap(z => [1, -1].map(lado => [(lado * bitola) / 2, z]))
    const soltos = novo.size
    const quantos = soltos + pneus.length * 8
    const [pos, nor, tinta] = [new Int16Array(quantos * 4), new Int8Array(quantos * 4), new Uint8Array(quantos * 4).fill(255)]
    const [de, ate] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]
    for (const [k, i] of novo) {
      for (let e = 0; e < 3; e++) {
        const mm = Math.round(v[k * 3 + e] * 1000)
        pos[i * 4 + e] = mm
        de[e] = Math.min(de[e], mm)
        ate[e] = Math.max(ate[e], mm)
        nor[i * 4 + e] = Math.round(n[k * 3 + e] * 127)
        if (cor) tinta[i * 4 + e] = Math.round(Math.min(1, cor[k * porVertice + e]) * 255)
      }
    }
    pneus.forEach(([x, z], r) => {
      for (let c = 0; c < 8; c++) {
        const i = soltos + r * 8 + c
        const canto = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1]
        // Em cima a caixa é mais curta, como a roda.
        const mm = [x + canto[0] * 0.1, raio + canto[1] * raio * 0.92, z + canto[2] * raio * (c & 2 ? 0.55 : 0.9)].map(k => Math.round(k * 1000))
        mm.forEach((k, e) => {
          pos[i * 4 + e] = k
          de[e] = Math.min(de[e], k)
          ate[e] = Math.max(ate[e], k)
          tinta[i * 4 + e] = 14
        })
        // Virada para o lado: para cima, o brilho do sol deixaria a borracha branca.
        nor[i * 4] = Math.sign(x) * 127
      }
      for (const q of [[2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5], [4, 5, 7, 6], [0, 2, 3, 1]]) {
        ids.push(...[q[0], q[1], q[2], q[0], q[2], q[3]].map(c => soltos + r * 8 + c))
      }
    })
    const atributos = {
      POSITION: guardar(pos, { componentType: 5122, count: quantos, type: 'VEC3', min: de, max: ate }, { byteStride: 8, target: 34962 }),
      NORMAL: guardar(nor, { componentType: 5120, normalized: true, count: quantos, type: 'VEC3' }, { byteStride: 4, target: 34962 }),
    }
    if (cor) atributos.COLOR_0 = guardar(tinta, { componentType: 5121, normalized: true, count: quantos, type: 'VEC3' }, { byteStride: 4, target: 34962 })
    malhas.push({
      name: `${tipo}_${parte}`,
      primitives: [{ attributes: atributos, indices: guardar(new Uint16Array(ids), { componentType: 5123, count: ids.length, type: 'SCALAR' }, { target: 34963 }), material: materiais.findIndex(m => m.name === g.json.materials[material].name) }],
    })
  }
}
const nos = malhas.map((m, i) => ({ name: m.name, mesh: i }))
const json = JSON.stringify({
  asset: { version: '2.0' }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'],
  scene: 0, scenes: [{ nodes: nos.map((_, i) => i) }], nodes: nos, meshes: malhas, materials: materiais,
  accessors: acessores, bufferViews: vistas, buffers: [{ byteLength: tamanho }],
})
const texto = Buffer.from(json + ' '.repeat((4 - (Buffer.byteLength(json) % 4)) % 4))
const cabeca = (...n) => Buffer.from(new Uint32Array(n).buffer)
writeFileSync(`${SAIDA}carros.glb`, Buffer.concat([
  cabeca(0x46546c67, 2, 28 + texto.length + tamanho), cabeca(texto.length, 0x4e4f534a), texto, cabeca(tamanho, 0x004e4942), ...pedacos,
]))
console.log(malhas.map(m => `${m.name} ${acessores[m.primitives[0].indices].count / 3}`).join(', '))
