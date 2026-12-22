// Confere os GLB dos personagens contra o contrato. Rodar: node --test blender/personagens/conferir.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { amostra, angulo, Glb, posar } from './leitor.mjs'

const PASTA = fileURLToPath(new URL('../../public/modelos/personagens/', import.meta.url))
const FPS = 30
const NOMES = ['ray', 'dutch', 'milo', 'buck']
const PAIS = {
  quadril: null, coluna: 'quadril', peito: 'coluna', pescoco: 'peito', cabeca: 'pescoco', encaixe_pes: null,
}
for (const l of ['E', 'D']) {
  Object.assign(PAIS, {
    [`ombro_${l}`]: 'peito', [`braco_${l}`]: `ombro_${l}`, [`antebraco_${l}`]: `braco_${l}`, [`mao_${l}`]: `antebraco_${l}`,
    [`encaixe_mao_${l}`]: `mao_${l}`, [`coxa_${l}`]: 'quadril', [`canela_${l}`]: `coxa_${l}`, [`pe_${l}`]: `canela_${l}`,
    [`dedos_${l}`]: `pe_${l}`,
  })
}
const REPETEM = [
  'parado', 'andar', 'correr', 'correr_rapido', 'ar', 'empurrar', 'prancha_base', 'prancha_esquerda', 'prancha_direita',
  'prancha_agachar', 'prancha_ar', 'prancha_pegada', 'nadar', 'nadar_rapido', 'nadar_parado', 'surfar', 'dirigir', 'montar',
  'montar_garupa', 'escalar', 'queda_livre', 'caido', 'olhar_em_volta', 'vitoria', 'tocar_guitarra', 'tocar_baixo',
  'tocar_bateria', 'cantar',
]
const UMA_VEZ = ['pular', 'cair_no_chao', 'rolar', 'tropecar', 'prancha_giro', 'levantar']
const NO_CHAO = [
  'parado', 'andar', 'correr', 'correr_rapido', 'pular', 'cair_no_chao', 'rolar', 'tropecar', 'empurrar', 'caido',
  'levantar', 'olhar_em_volta', 'vitoria', 'tocar_guitarra', 'tocar_baixo', 'tocar_bateria', 'cantar', 'dirigir',
]

const elenco = Object.fromEntries(NOMES.map((n) => [n, new Glb(`${PASTA}${n}.glb`)]))
const pecas = Object.fromEntries(NOMES.map((n) => [n, elenco[n].pecas()]))
const animacoes = new Glb(`${PASTA}animacoes.glb`)
const clipes = Object.fromEntries(animacoes.json.animations.map((a) => [a.name, animacoes.animacao(a.name)]))
const perto = (a, b, folga, onde) => assert.ok(Math.abs(a - b) <= folga, `${onde}: ${a} longe de ${b}`)
const quadros = (c) => Math.round(c.duracao * FPS)

function limites(lista, eixo) {
  let [de, ate] = [Infinity, -Infinity]
  for (const p of lista) {
    for (let i = eixo; i < p.v.length; i += 3) {
      de = Math.min(de, p.v[i])
      ate = Math.max(ate, p.v[i])
    }
  }
  return [de, ate]
}

for (const [nome, g] of [...Object.entries(elenco), ['animacoes', animacoes]]) {
  test(`${nome}: esqueleto do contrato`, () => {
    for (const [osso, pai] of Object.entries(PAIS)) {
      const i = g.indice[osso]
      assert.notEqual(i, undefined, `falta ${osso}`)
      const acima = g.nos[g.pai[i]]?.name
      if (pai) assert.equal(acima, pai, `pai de ${osso}`)
      else assert.ok(!(acima in PAIS), `${osso} deveria estar na raiz`)
      const ref = animacoes.nos[animacoes.indice[osso]]
      for (let c = 0; c < 3; c++) {
        perto(g.nos[i].translation?.[c] ?? 0, ref.translation?.[c] ?? 0, 1e-4, `posição de ${osso}`)
      }
      const giro = g.nos[i].rotation ?? [0, 0, 0, 1]
      const esperado = osso.startsWith('encaixe_mao') ? ref.rotation : [0, 0, 0, 1]
      assert.ok(angulo(giro, esperado) < 0.1, `repouso de ${osso} girado`)
    }
    assert.equal(new Set(g.nos.map((n) => n.name)).size, g.nos.length, 'nome de nó repetido')
  })
}

for (const nome of NOMES) {
  const g = elenco[nome]
  const ps = pecas[nome]

  test(`${nome}: altura, origem e frente`, () => {
    const corpo = ps.filter((p) => p.nome !== 'chapeu')
    const [baixo, alto] = limites(corpo, 1)
    perto(baixo, 0, 0.003, 'sola')
    perto(alto, 1.8, 0.02, 'altura')
    if (nome === 'buck') assert.ok(limites(ps, 1)[1] < 1.9, 'chapéu alto demais')
    const m = g.mundo()
    const [pe, bico] = [m('pe_E'), m('dedos_E')]
    assert.ok(bico[11] > pe[11] + 0.05, 'os pés não apontam para +Z')
    assert.ok(m('mao_E')[3] > 0.2 && m('mao_D')[3] < -0.2, 'esquerda deve ficar em +X')
    perto(m('pe_E')[3] + m('pe_D')[3], 0, 0.002, 'origem no meio dos pés')
    const calcados = ps.find((p) => p.nome === 'calcados')
    const [atras, frente] = limites([calcados], 2)
    assert.ok(atras < 0 && frente > 0, 'origem fora dos pés')
  })

  test(`${nome}: malha, materiais e pesos`, () => {
    const tris = ps.reduce((s, p) => s + p.indices.length / 3, 0)
    assert.ok(tris <= 12000, `${tris} triângulos`)
    assert.equal(new Set(ps.map((p) => p.material.name)).size, ps.length, 'um material por peça')
    for (const p of ps) {
      assert.equal(p.primitivas, 1, `${p.nome} tem mais de um material`)
      for (let i = 0; i < p.w.length; i += 4) {
        perto(p.w[i] + p.w[i + 1] + p.w[i + 2] + p.w[i + 3], 1, 1e-3, `pesos de ${p.nome}`)
      }
    }
    assert.equal(g.json.animations, undefined, 'as animações moram em animacoes.glb')
    for (const img of g.json.images) assert.ok(img.bufferView !== undefined, 'textura fora do arquivo')
  })
}

test('nomes, duração e repetição das animações', () => {
  assert.deepEqual(Object.keys(clipes).sort(), [...REPETEM, ...UMA_VEZ].sort())
  assert.equal(animacoes.json.animations.length, 34)
  for (const [n, c] of Object.entries(clipes)) {
    assert.equal(c.extras.repete, REPETEM.includes(n), `repete de ${n}`)
    assert.ok(c.duracao >= 0.3 && c.duracao <= 5, `${n} dura ${c.duracao}`)
    for (const [osso, canal] of Object.entries(c.canais)) {
      assert.ok(osso in PAIS, `${n} mexe em ${osso}`)
      if (osso !== 'quadril' && osso !== 'encaixe_pes') assert.ok(!canal.translation, `${n} desloca ${osso}`)
    }
  }
})

test('repetições emendam sem salto', () => {
  for (const n of REPETEM) {
    const c = clipes[n]
    for (const [osso, canal] of Object.entries(c.canais)) {
      for (const [tipo, x] of Object.entries(canal)) {
        const mede = (a, b) => tipo === 'rotation'
          ? angulo(amostra(x, a / FPS), amostra(x, b / FPS))
          : Math.hypot(...amostra(x, a / FPS).map((v, i) => v - amostra(x, b / FPS)[i])) * 100
        assert.ok(mede(0, quadros(c)) < 0.1, `${n}: ${osso} termina diferente de como começa`)
      }
    }
  }
})

test('nenhum osso dá um salto de um quadro para o outro', () => {
  // A perna que corre ou rola passa rápido de verdade; nos outros clipes, um passo muito maior que os vizinhos é defeito.
  const rapidos = ['correr', 'correr_rapido', 'rolar']
  for (const [n, c] of Object.entries(clipes)) {
    const fim = quadros(c)
    for (const [osso, canal] of Object.entries(c.canais)) {
      for (const [tipo, x] of Object.entries(canal)) {
        const quadro = Array.from({ length: fim + 1 }, (_, i) => amostra(x, i / FPS))
        const passo = quadro.slice(1).map((q, i) => tipo === 'rotation'
          ? angulo(quadro[i], q)
          : Math.hypot(...q.map((v, k) => v - quadro[i][k])) * 100)
        const limite = tipo === 'translation' ? 2 : rapidos.includes(n) ? 42 : 8
        for (let i = 0; i < fim; i++) {
          if (!c.extras.repete && (i === 0 || i === fim - 1)) continue
          // Numa repetição o vizinho do último passo é o primeiro: a emenda entra na conta.
          const vizinho = Math.max(passo[(i + fim - 1) % fim], passo[(i + 1) % fim])
          const salto = passo[i] - 1.5 * vizinho
          assert.ok(salto < limite, `${n}: ${osso} salta ${passo[i].toFixed(1)} do quadro ${i} ao ${i + 1}`)
        }
      }
    }
  }
})

test('joelhos e cotovelos dobram para o lado certo, sem torcer', () => {
  const repouso = animacoes.mundo()
  const eixo = Object.fromEntries(['E', 'D'].map((l) => [l, eixoDoCotovelo(repouso, l)]))
  for (const [n, c] of Object.entries(clipes)) {
    for (let i = 0; i <= quadros(c); i++) {
      const m = animacoes.mundo(c, i / FPS)
      for (const l of ['E', 'D']) {
        const [coxa, canela, pe] = [m(`coxa_${l}`), m(`canela_${l}`), m(`pe_${l}`)]
        const d = [3, 7, 11].map((k) => (coxa[k] + pe[k]) / 2 - canela[k])
        const frente = [2, 6, 10].map((k) => coxa[k])
        const dobra = -(d[0] * frente[0] + d[1] * frente[1] + d[2] * frente[2])
        assert.ok(dobra > -0.02, `${n} quadro ${i}: joelho ${l} para trás`)
        const b = m(`braco_${l}`)
        const certo = [0, 4, 8].map((k) => b[k] * eixo[l][0] + b[k + 1] * eixo[l][1] + b[k + 2] * eixo[l][2])
        const lado = eixoDoCotovelo(m, l).reduce((s, v, k) => s + v * certo[k], 0) / Math.hypot(...certo)
        assert.ok(lado > -0.05, `${n} quadro ${i}: cotovelo ${l} para trás`)
        for (const osso of [`coxa_${l}`, `canela_${l}`, `braco_${l}`, `antebraco_${l}`]) {
          const t = torcao(amostra(c.canais[osso].rotation, i / FPS))
          assert.ok(Math.abs(t) < 125, `${n} quadro ${i}: ${osso} torcido ${t.toFixed(0)} graus`)
        }
      }
    }
  }
})

/** Eixo em que o cotovelo está dobrado; o tamanho é o seno do ângulo. */
function eixoDoCotovelo(m, l) {
  const [ombro, cotovelo, punho] = ['braco', 'antebraco', 'mao'].map((o) => [3, 7, 11].map((k) => m(`${o}_${l}`)[k]))
  const direcao = (a, b) => {
    const d = b.map((v, k) => v - a[k])
    return d.map((v) => v / Math.hypot(...d))
  }
  const [a, b] = [direcao(ombro, cotovelo), direcao(cotovelo, punho)]
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

/** Giro em torno do próprio osso, que no repouso desce pelo eixo Y. */
function torcao([, y, , w]) {
  const g = (2 * Math.atan2(y, w) * 180) / Math.PI
  return ((g + 540) % 360) - 180
}

test('ninguém afunda no chão nem flutua', () => {
  // Cabelo e chapéu são rígidos e podem amassar no rolamento; o corpo, não.
  for (const nome of NOMES) {
    const corpo = pecas[nome].filter((p) => p.nome !== 'cabelo' && p.nome !== 'chapeu')
    for (const n of NO_CHAO) {
      let menor = Infinity
      for (let i = 0; i <= quadros(clipes[n]); i++) {
        const m = animacoes.mundo(clipes[n], i / FPS)
        for (const p of corpo) {
          const v = posar(p, m)
          for (let k = 1; k < v.length; k += 3) menor = Math.min(menor, v[k])
        }
      }
      assert.ok(menor > -0.03, `${nome} em ${n} afunda ${menor.toFixed(3)}`)
      assert.ok(menor < 0.04, `${nome} em ${n} nunca encosta: ${menor.toFixed(3)}`)
    }
  }
})

test('pé apoiado não escorrega na velocidade do clipe', () => {
  const sapato = pecas.dutch.find((p) => p.nome === 'calcados')
  const n = sapato.v.length / 3
  for (const nome of ['andar', 'correr', 'correr_rapido', 'empurrar']) {
    const c = clipes[nome]
    const v = [...Array(quadros(c) + 1).keys()].map((i) => posar(sapato, animacoes.mundo(c, i / FPS)))
    let [apoios, erro] = [0, 0]
    for (let i = 1; i < v.length; i++) {
      for (const lado of [0, 1]) {
        let k = -1
        for (let j = (lado * n) / 2; j < ((lado + 1) * n) / 2; j++) {
          if (k < 0 || v[i][j * 3 + 1] + v[i - 1][j * 3 + 1] < v[i][k * 3 + 1] + v[i - 1][k * 3 + 1]) k = j
        }
        if (v[i][k * 3 + 1] > 0.02 || v[i - 1][k * 3 + 1] > 0.02) continue
        apoios++
        erro += Math.abs((v[i][k * 3 + 2] - v[i - 1][k * 3 + 2]) * FPS + c.extras.velocidade)
      }
    }
    assert.ok(apoios >= 2, `${nome}: nenhum pé apoiado`)
    assert.ok(erro / apoios < 0.03 * c.extras.velocidade + 0.03, `${nome}: escorrega ${(erro / apoios).toFixed(2)} m/s`)
  }
})

test('na prancha os pés ficam colados no encaixe', () => {
  const sapato = pecas.dutch.find((p) => p.nome === 'calcados')
  for (const n of [...REPETEM, ...UMA_VEZ].filter((x) => x.startsWith('prancha_') || x === 'surfar')) {
    const c = clipes[n]
    assert.equal(c.extras.encaixe, 'pes')
    const alturas = { E: [], D: [] }
    for (let i = 0; i <= quadros(c); i++) {
      const m = animacoes.mundo(c, i / FPS)
      const b = m('encaixe_pes')
      const v = posar(sapato, m)
      const sola = { E: Infinity, D: Infinity }
      for (let k = 0; k < v.length; k += 3) {
        const alto = (v[k] - b[3]) * b[1] + (v[k + 1] - b[7]) * b[5] + (v[k + 2] - b[11]) * b[9]
        const l = k < v.length / 2 ? 'E' : 'D'
        sola[l] = Math.min(sola[l], alto)
      }
      for (const l of ['E', 'D']) perto(sola[l], 0, 0.015, `${n} quadro ${i}: sola ${l} na prancha`)
      for (const l of ['E', 'D']) {
        const pe = m(`pe_${l}`)
        const d = [3, 7, 11].map((k) => pe[k] - b[k])
        alturas[l].push([0, 1, 2].map((e) => d[0] * b[e] + d[1] * b[4 + e] + d[2] * b[8 + e]))
      }
    }
    for (const l of ['E', 'D']) {
      for (const eixo of [0, 1, 2]) {
        const x = alturas[l].map((a) => a[eixo])
        assert.ok(Math.max(...x) - Math.min(...x) < 0.02, `${n}: pé ${l} solto da prancha`)
      }
      assert.ok(l === 'E' ? alturas[l][0][2] > 0.15 : alturas[l][0][2] < -0.15, `${n}: pé esquerdo vai na frente`)
    }
  }
})

test('peso total até 6 MB', () => {
  const total = [...Object.values(elenco), animacoes].reduce((s, g) => s + g.bytes, 0)
  assert.ok(total <= 6 * 1024 * 1024, `${(total / 1048576).toFixed(2)} MB`)
})
