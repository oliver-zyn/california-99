// Confere os GLB dos personagens contra o contrato. Rodar: node --test blender/personagens/conferir.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { amostra, angulo, Glb, posar } from './leitor.mjs'

const PASTA = fileURLToPath(new URL('../../public/modelos/personagens/', import.meta.url))
const FPS = 30
const NOMES = ['ray', 'dutch', 'milo', 'buck']
const PAIS = {
  quadril: null, coluna: 'quadril', peito: 'coluna', pescoco: 'peito', cabeca: 'pescoco', encaixe_pes: null,
  queixo: 'cabeca', palpebras: 'cabeca',
}
for (const l of ['E', 'D']) {
  Object.assign(PAIS, {
    [`ombro_${l}`]: 'peito', [`braco_${l}`]: `ombro_${l}`, [`antebraco_${l}`]: `braco_${l}`, [`mao_${l}`]: `antebraco_${l}`,
    [`encaixe_mao_${l}`]: `mao_${l}`, [`coxa_${l}`]: 'quadril', [`canela_${l}`]: `coxa_${l}`, [`pe_${l}`]: `canela_${l}`,
    [`dedos_${l}`]: `pe_${l}`, [`falange_${l}`]: `mao_${l}`, [`ponta_${l}`]: `falange_${l}`, [`polegar_${l}`]: `mao_${l}`,
  })
}
const REPETEM = [
  'parado', 'andar', 'correr', 'correr_rapido', 'ar', 'empurrar', 'prancha_base', 'prancha_esquerda', 'prancha_direita',
  'prancha_agachar', 'prancha_ar', 'prancha_pegada', 'nadar', 'nadar_rapido', 'nadar_parado', 'surfar', 'dirigir', 'montar',
  'montar_garupa', 'escalar', 'queda_livre', 'caido', 'olhar_em_volta', 'vitoria', 'tocar_guitarra', 'tocar_baixo',
  'tocar_bateria', 'cantar', 'girar_baquetas',
]
const UMA_VEZ = ['pular', 'cair_no_chao', 'rolar', 'tropecar', 'prancha_giro', 'levantar']
const NO_CHAO = [
  'parado', 'andar', 'correr', 'correr_rapido', 'pular', 'cair_no_chao', 'rolar', 'tropecar', 'empurrar', 'caido',
  'levantar', 'olhar_em_volta', 'vitoria', 'tocar_guitarra', 'tocar_baixo', 'tocar_bateria', 'cantar', 'girar_baquetas', 'dirigir',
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
    assert.ok(tris <= 14000, `${tris} triângulos`)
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
  assert.equal(animacoes.json.animations.length, 35)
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

/** Vértices da pele que são quase só dos ossos dados. */
function parte(pele, ossos, minimo = 0.8) {
  const quais = []
  for (let i = 0; i < pele.v.length / 3; i++) {
    let soma = 0
    for (let k = 0; k < 4; k++) if (ossos.includes(pele.ossos[pele.j[i * 4 + k]])) soma += pele.w[i * 4 + k]
    if (soma > minimo) quais.push(i)
  }
  assert.ok(quais.length > 5, `ninguém segue ${ossos}`)
  return quais
}

/** A peça só com os vértices pedidos. */
const recorte = (peca, quais) => ({
  ...peca, v: Float64Array.from(quais.flatMap((i) => [0, 1, 2].map((c) => peca.v[i * 3 + c]))),
  j: quais.flatMap((i) => [0, 1, 2, 3].map((k) => peca.j[i * 4 + k])), w: quais.flatMap((i) => [0, 1, 2, 3].map((k) => peca.w[i * 4 + k])),
})

/** Centímetros que a ponta dos dedos passa do encaixe, no rumo dos dedos esticados: 5 na mão aberta, 0 ou menos no punho. */
function alcance(ponta, m, l) {
  const e = m(`encaixe_mao_${l}`)
  const v = posar(ponta, m)
  let maior = -Infinity
  for (let i = 0; i < v.length; i += 3) {
    maior = Math.max(maior, (v[i] - e[3]) * e[2] + (v[i + 1] - e[7]) * e[6] + (v[i + 2] - e[11]) * e[10])
  }
  return maior * 100
}

// Quem dá a volta num cabo não fecha tanto quanto o punho cerrado: [mãos, alcance máximo da ponta dos dedos].
const PEGAM = {
  dirigir: ['ED', 3.4], montar: ['ED', 3.4], escalar: ['ED', 3.4], cantar: ['D', 3.2], prancha_pegada: ['D', 2], tocar_bateria: ['ED', 2], girar_baquetas: ['ED', 2],
  tocar_guitarra: ['D', 2.2], tocar_baixo: ['D', 2.2], empurrar: ['ED', 1.2],
}

test('dedos fechados em quem segura, meio fechados em quem corre, soltos em repouso', () => {
  for (const nome of NOMES) {
    const pele = pecas[nome].find((p) => p.nome === 'pele')
    for (const l of ['E', 'D']) {
      const ponta = recorte(pele, parte(pele, [`ponta_${l}`]))
      const mede = (n) => [0, 0.3, 0.7].map((t) => alcance(ponta, animacoes.mundo(clipes[n], clipes[n].duracao * t), l))
      const aberta = mede('parado')
      for (const x of aberta) assert.ok(x > 3.8 && x < 7, `${nome}: mão ${l} em repouso ${x}`)
      for (const [n, [lados, limite]] of Object.entries(PEGAM)) {
        if (lados.includes(l)) assert.ok(Math.max(...mede(n)) < limite, `${nome} em ${n}: mão ${l} aberta (${mede(n)})`)
      }
      for (const n of ['correr', 'correr_rapido']) {
        for (const x of mede(n)) assert.ok(x > 1.5 && x < aberta[0] - 1, `${nome} em ${n}: mão ${l} ${x}`)
      }
    }
  }
})

test('dedo nenhum fura a palma', () => {
  for (const nome of NOMES) {
    const pele = pecas[nome].find((p) => p.nome === 'pele')
    for (const l of ['E', 'D']) {
      const ponta = recorte(pele, parte(pele, [`ponta_${l}`]))
      for (const [n, c] of Object.entries(clipes)) {
        const m = animacoes.mundo(c, c.duracao * 0.3)
        const [e, dorso] = [m(`encaixe_mao_${l}`), l === 'E' ? 1 : -1]
        const v = posar(ponta, m)
        for (let i = 0; i < v.length; i += 3) {
          const d = [3, 7, 11].map((k, c) => v[i + c] - e[k])
          const [fundo, longe] = [0, 2].map((x) => (d[0] * e[x] + d[1] * e[4 + x] + d[2] * e[8 + x]) * 100)
          // A palma está a 1,5 cm do encaixe e as costas da mão a 5,5.
          assert.ok(longe > 0 || fundo * dorso < 3.8, `${nome} em ${n}: dedo ${l} atravessa a mão (${fundo.toFixed(1)})`)
        }
      }
    }
  }
})

/** Osso que manda em cada vértice. */
const donos = (peca) => Array.from({ length: peca.v.length / 3 }, (_, i) => {
  const k = [0, 1, 2, 3].reduce((a, b) => (peca.w[i * 4 + b] > peca.w[i * 4 + a] ? b : a))
  return peca.ossos[peca.j[i * 4 + k]]
})

/** Maior distância, em metros, entre a superfície e um dos pontos que estão dentro dela. */
function fundo(pontos, v, faces) {
  const caixa = [Infinity, -Infinity, Infinity, -Infinity]
  for (let i = 0; i < pontos.length; i += 3) {
    for (const e of [0, 1]) {
      caixa[e * 2] = Math.min(caixa[e * 2], pontos[i + e])
      caixa[e * 2 + 1] = Math.max(caixa[e * 2 + 1], pontos[i + e])
    }
  }
  const perto = []
  for (let f = 0; f < faces.length; f += 3) {
    const [a, b, c] = [faces[f] * 3, faces[f + 1] * 3, faces[f + 2] * 3]
    if (Math.max(v[a], v[b], v[c]) < caixa[0] || Math.min(v[a], v[b], v[c]) > caixa[1]) continue
    if (Math.max(v[a + 1], v[b + 1], v[c + 1]) < caixa[2] || Math.min(v[a + 1], v[b + 1], v[c + 1]) > caixa[3]) continue
    perto.push(a, b, c)
  }
  let maior = 0
  for (let i = 0; i < pontos.length; i += 3) {
    const [x, y, z] = [pontos[i], pontos[i + 1], pontos[i + 2]]
    let [frente, tras] = [0, 0]
    for (let f = 0; f < perto.length; f += 3) {
      const [a, b, c] = [perto[f], perto[f + 1], perto[f + 2]]
      const area = (v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[c] - v[a]) * (v[b + 1] - v[a + 1])
      if (Math.abs(area) < 1e-12) continue
      const u = ((x - v[a]) * (v[c + 1] - v[a + 1]) - (v[c] - v[a]) * (y - v[a + 1])) / area
      const w = ((v[b] - v[a]) * (y - v[a + 1]) - (x - v[a]) * (v[b + 1] - v[a + 1])) / area
      if (u < 0 || w < 0 || u + w > 1) continue
      if (v[a + 2] + u * (v[b + 2] - v[a + 2]) + w * (v[c + 2] - v[a + 2]) > z) frente++
      else tras++
    }
    if (frente % 2 === 0 || tras % 2 === 0) continue
    let longe = Infinity
    for (const k of faces) longe = Math.min(longe, Math.hypot(v[k * 3] - x, v[k * 3 + 1] - y, v[k * 3 + 2] - z))
    maior = Math.max(maior, longe)
  }
  return maior
}

for (const nome of NOMES) {
  test(`${nome}: mão e antebraço não entram na calça nem no tronco`, () => {
    const [pele, calca] = ['pele', 'calca'].map((x) => pecas[nome].find((p) => p.nome === x))
    const dono = donos(pele)
    const tronco = []
    for (let i = 0; i < pele.indices.length; i += 3) {
      const f = [0, 1, 2].map((k) => pele.indices[i + k])
      if (f.every((k) => /^(quadril|coluna|peito)/.test(dono[k]))) tronco.push(...f)
    }
    const maos = ['E', 'D'].map((l) => {
      const quais = dono.flatMap((osso, i) => (new RegExp(`^(mao|falange|ponta|polegar|antebraco)_${l}`).test(osso) ? [i] : []))
      return recorte(pele, quais.filter((_, i) => i % 2 === 0))
    })
    for (const [n, c] of Object.entries(clipes)) {
      let raspa = 0
      for (let i = 0; i <= quadros(c); i++) {
        const m = animacoes.mundo(c, i / FPS)
        const corpo = [[posar(calca, m), calca.indices], [posar(pele, m), tronco]]
        for (const mao of maos) {
          const pontos = posar(mao, m)
          for (const [v, faces] of corpo) {
            const x = fundo(pontos, v, faces)
            assert.ok(x < 0.025, `${nome} em ${n}, quadro ${i}: mão ou antebraço ${(x * 100).toFixed(1)} cm dentro do corpo`)
            if (x > 0.01) raspa++
          }
        }
      }
      assert.ok(raspa <= 2, `${nome} em ${n}: a mão raspa por dentro do corpo em ${raspa} quadros`)
    }
  })
}

/** Uma peça da pele vista do referencial de um osso, com o lugar e o giro dados nele. Metros, um trio por vértice. */
function visaoDe(peca, m, osso, lugar, giro) {
  const v = posar(peca, m)
  const o = m(osso)
  const pontos = []
  for (let i = 0; i < v.length; i += 3) {
    const d = [v[i] - o[3], v[i + 1] - o[7], v[i + 2] - o[11]]
    const local = [0, 1, 2].map((c) => d[0] * o[c] + d[1] * o[4 + c] + d[2] * o[8 + c] - lugar[c])
    pontos.push(giro.map((e) => e[0] * local[0] + e[1] * local[1] + e[2] * local[2]))
  }
  return pontos
}

/** Distância de um ponto a uma caixa; negativa por dentro. */
function ateCaixa(p, centro, lados) {
  const d = p.map((x, i) => Math.abs(x - centro[i]) - lados[i] / 2)
  return Math.hypot(...d.map((x) => Math.max(x, 0))) + Math.min(Math.max(...d), 0)
}

test('as mãos seguram a guitarra e o baixo onde o painel os põe', () => {
  const cubo = readFileSync(new URL('../../src/motor/painel/cubo.ts', import.meta.url), 'utf8')
  const numeros = (x) => x.split(',').map(Number)
  const [, grosso] = /new BoxGeometry\(comprimento, ([\d., ]+)\), madeira/.exec(cubo)
  const [, comeco, meio] = /braco\.position\.set\(comprimento \/ 2 \+ ([\d.]+), ([\d., -]+)\)/.exec(cubo)
  const tampo = Number(/depth: ([\d.]+)/.exec(cubo)[1]) + Number(/bevelThickness: ([\d.]+)/.exec(cubo)[1])
  const coluna = animacoes.mundo()('coluna')
  for (const [nome, n] of [['milo', 'tocar_guitarra'], ['dutch', 'tocar_baixo']]) {
    const posto = new RegExp(`'${nome}'\\) prender\\('coluna', guitarra\\('#\\w+', ([\\d.]+)\\), new Vector3\\(([^)]+)\\), \\[([^\\]]+)\\]`).exec(cubo)
    assert.ok(posto, `não achei o instrumento de ${nome} em cubo.ts`)
    const [longo, lugar, [gx, gy, gz]] = [Number(posto[1]), numeros(posto[2]), numeros(posto[3])]
    assert.equal(gx, 0, 'a conta abaixo só sabe girar em Y e Z')
    const [cy, sy, cz, sz] = [Math.cos(gy), Math.sin(gy), Math.cos(gz), Math.sin(gz)]
    const giro = [[cy * cz, sz, -sy * cz], [-cy * sz, cz, sy * sz], [sy, 0, cy]]
    const solto = lugar.map((x, i) => x - coluna[3 + 4 * i])
    const [centro, lados] = [[longo / 2 + Number(comeco), ...numeros(meio)], [longo, ...numeros(grosso)]]
    const pele = pecas[nome].find((p) => p.nome === 'pele')
    const peca = (...ossos) => recorte(pele, parte(pele, ossos))
    const [palma, dedos, polegar] = [peca('mao_E'), peca('falange_E', 'ponta_E'), peca('polegar_E')]
    const direita = peca('falange_D', 'ponta_D', 'polegar_D')
    for (let i = 0; i <= quadros(clipes[n]); i += 5) {
      const m = animacoes.mundo(clipes[n], i / FPS)
      const ve = (x) => visaoDe(x, m, 'coluna', solto, giro)
      const madeira = (p) => ateCaixa(p, centro, lados)
      const onde = `${nome}, quadro ${i}`
      const [a, b, c] = [palma, dedos, polegar].map((x) => Math.min(...ve(x).map(madeira)))
      assert.ok(a > -0.004 && a < 0.01, `${onde}: palma a ${a.toFixed(3)} do braço do instrumento`)
      assert.ok(b > -0.004 && c > -0.004, `${onde}: dedo dentro da madeira (${b.toFixed(3)}, ${c.toFixed(3)})`)
      const nasCordas = ve(dedos).filter((p) => p[2] > centro[2] && Math.abs(p[1]) < lados[1] / 2 && madeira(p) < 0.012)
      assert.ok(nasCordas.length > 20, `${onde}: os dedos não passam pela frente do braço`)
      const alto = ve(direita).filter((p) => Math.abs(p[0]) < 0.17 && Math.abs(p[1]) < 0.13).map((p) => p[2] - tampo)
      assert.ok(Math.min(...alto) > 0 && Math.min(...alto) < 0.03, `${onde}: mão direita a ${Math.min(...alto).toFixed(3)} do tampo`)
    }
  }
})

test('na pegada a mão direita segura a borda da prancha', () => {
  // Prancha de 28 cm por 2,5 cm, com o topo na altura do encaixe.
  const [centro, lados, reto] = [[0, -0.0125, 0], [0.28, 0.025, 1.5], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]]
  for (const nome of NOMES) {
    const pele = pecas[nome].find((p) => p.nome === 'pele')
    const [dedos, polegar, mao] = [['falange_D', 'ponta_D'], ['polegar_D'], ['mao_D']].map((x) => recorte(pele, parte(pele, x)))
    for (let i = 0; i <= quadros(clipes.prancha_pegada); i += 4) {
      const m = animacoes.mundo(clipes.prancha_pegada, i / FPS)
      const [a, b, c] = [dedos, polegar, mao].map((x) => visaoDe(x, m, 'encaixe_pes', [0, 0, 0], reto))
      const perto = [...a, ...b, ...c].map((p) => ateCaixa(p, centro, lados))
      const onde = `${nome}, quadro ${i}`
      assert.ok(Math.min(...perto) < 0.008, `${onde}: mão a ${Math.min(...perto).toFixed(3)} da prancha`)
      assert.ok(Math.min(...perto) > -0.008, `${onde}: mão ${Math.min(...perto).toFixed(3)} dentro da prancha`)
      assert.ok(a.some((p) => p[0] > -0.14 && p[1] < -0.025), `${onde}: os dedos não passam por baixo da borda`)
      assert.ok(b.some((p) => p[0] > -0.14 && p[1] > 0), `${onde}: o polegar não fica por cima`)
    }
  }
})

test('corrida ereta, de braços abertos', () => {
  for (const [n, limite] of [['correr', 16], ['correr_rapido', 31]]) {
    let [inclina, abre] = [0, 0]
    const fim = quadros(clipes[n])
    for (let i = 0; i < fim; i++) {
      const m = animacoes.mundo(clipes[n], i / FPS)
      const [q, p] = [m('quadril'), m('pescoco')]
      inclina += (Math.atan2(p[11] - q[11], p[7] - q[7]) * 180) / Math.PI / fim
      abre += (m('mao_E')[3] - m('mao_D')[3]) / fim
    }
    assert.ok(inclina > 3 && inclina < limite, `${n}: tronco a ${inclina.toFixed(0)} graus`)
    assert.ok(abre > 0.76, `${n}: mãos a ${abre.toFixed(2)} m uma da outra`)
  }
})

test('o aro do volante passa por dentro da mão', () => {
  const [centro, raio, aro] = [clipes.dirigir.extras.volante, 0.17, 0.014]
  const [cima, longe] = [[0, 0.8820, 0.4711], [0, -0.4711, 0.8820]]
  for (const nome of NOMES) {
    const pele = pecas[nome].find((p) => p.nome === 'pele')
    for (const l of ['E', 'D']) {
      // Quanto falta de cada parte até o centro do aro, e de que lado dele ela fica.
      const mede = (ossos, m) => {
        const v = posar(recorte(pele, parte(pele, ossos)), m)
        const saida = []
        for (let i = 0; i < v.length; i += 3) {
          const d = [0, 1, 2].map((c) => v[i + c] - centro[c])
          const [fora, fundo] = [Math.hypot(d[0], d[1] * cima[1] + d[2] * cima[2]) - raio, d[1] * longe[1] + d[2] * longe[2]]
          saida.push([Math.hypot(fora, fundo), fora, fundo])
        }
        return saida.sort((a, b) => a[0] - b[0])
      }
      for (const t of [0, 0.5, 1.2]) {
        const m = animacoes.mundo(clipes.dirigir, t)
        const [mao, dedos] = [mede([`mao_${l}`], m), mede([`falange_${l}`, `ponta_${l}`], m)]
        const onde = `${nome} mão ${l} em ${t} s`
        assert.ok(mao[0][0] < aro + 0.012, `${onde}: palma a ${mao[0][0]} do aro`)
        assert.ok(mao[0][0] > aro - 0.008 && dedos[0][0] > aro - 0.010, `${onde}: aro dentro da carne (${mao[0][0]}, ${dedos[0][0]})`)
        assert.ok(mao[0][1] > 0, `${onde}: a palma fica por fora do aro`)
        assert.ok(dedos.some((d) => d[0] < 0.035 && d[1] < 0), `${onde}: os dedos não dão a volta`)
      }
    }
  }
})

const BOCA = { x: [-0.016, 0.016], y: [1.545, 1.61], passo: [0.004, 0.0004] }

/** Quais peças um raio de frente encontra primeiro, numa grade sobre os lábios ou o olho. */
function visto(nome, m, { x: [x0, x1], y: [y0, y1], passo }) {
  const cabeca = m('cabeca')
  // Sem o giro da cabeça: a grade é sempre a mesma.
  const parado = animacoes.mundo()
  const solto = (n) => (n === 'queixo' || n === 'palpebras' ? sobre(parado('cabeca'), cabeca, m(n)) : parado(n))
  const tris = pecas[nome].filter((p) => p.nome === 'pele' || p.nome === 'olhos').flatMap((p) => {
    const v = posar(p, solto)
    const saida = []
    for (let i = 0; i < p.indices.length; i += 3) {
      const t = [0, 1, 2].map((k) => v.subarray(p.indices[i + k] * 3, p.indices[i + k] * 3 + 3))
      if (t.some((q) => Math.abs(q[0]) < 0.05 && q[1] > y0 - 0.05 && q[1] < y1 + 0.05 && q[2] > 0)) saida.push([p.nome, t])
    }
    return saida
  })
  const vistos = []
  for (let x = x0; x <= x1 + 1e-6; x += passo[0]) {
    for (let y = y0; y < y1; y += passo[1]) {
      let [frente, quem] = [-Infinity, 'nada']
      for (const [n, [a, b, c]] of tris) {
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if (Math.abs(area) < 1e-12) continue
        const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area
        const w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area
        if (u < 0 || w < 0 || u + w > 1) continue
        const z = a[2] + u * (b[2] - a[2]) + w * (c[2] - a[2])
        if (z > frente) [frente, quem] = [z, n]
      }
      vistos.push(quem)
    }
  }
  return vistos
}

/** base · de⁻¹ · m, com matrizes 3x4 sem escala. */
function sobre(base, de, m) {
  const mul = (a, b) => [0, 1, 2].flatMap((l) => [0, 1, 2, 3].map((c) => a[l * 4] * b[c] + a[l * 4 + 1] * b[4 + c] + a[l * 4 + 2] * b[8 + c]
    + (c === 3 ? a[l * 4 + 3] : 0)))
  const t = [de[3], de[7], de[11]]
  const inv = [0, 1, 2].flatMap((c) => [de[c], de[4 + c], de[8 + c], -(de[c] * t[0] + de[4 + c] * t[1] + de[8 + c] * t[2])])
  return mul(base, mul(inv, m))
}

test('boca fechada em repouso e aberta no canto, sem ver através da cabeça', () => {
  const giro = (n, t) => angulo(amostra(clipes[n].canais.queixo.rotation, t), [0, 0, 0, 1])
  const silabas = Array.from({ length: quadros(clipes.cantar) + 1 }, (_, i) => giro('cantar', i / FPS))
  assert.ok(Math.max(...silabas) > 10, 'cantar mal abre a boca')
  assert.ok(silabas.filter((g) => g < 2).length > 5, 'cantar nunca fecha a boca')
  for (const n of ['parado', 'andar', 'correr', 'dirigir', 'prancha_base', 'nadar', 'tocar_guitarra']) assert.ok(giro(n, 0) < 2, `${n} de boca aberta`)
  const aberta = silabas.indexOf(Math.max(...silabas)) / FPS
  for (const nome of NOMES) {
    const conta = (vistos, quem) => vistos.filter((q) => q === quem).length
    const [fechada, cantando] = [visto(nome, animacoes.mundo(clipes.parado, 0), BOCA), visto(nome, animacoes.mundo(clipes.cantar, aberta), BOCA)]
    assert.equal(conta(fechada, 'olhos'), 0, `${nome}: dentes à vista com a boca fechada`)
    assert.ok(conta(cantando, 'olhos') > 40, `${nome}: a boca não abre (${conta(cantando, 'olhos')})`)
    assert.equal(conta(cantando, 'nada') + conta(fechada, 'nada'), 0, `${nome}: dá para ver através da boca`)
  }
})

test('a pálpebra fecha o olho e só ela mexe com o osso', () => {
  for (const c of Object.values(clipes)) assert.ok(!c.canais.palpebras, 'quem pisca é o motor')
  const motor = readFileSync(new URL('../../src/motor/personagem.ts', import.meta.url), 'utf8')
  const graus = Number(/PALPEBRA = \((\d+) \* Math\.PI\) \/ 180/.exec(motor)?.[1])
  for (const nome of NOMES) {
    const pele = pecas[nome].find((p) => p.nome === 'pele')
    const quais = parte(pele, ['palpebras'], 0.5)
    const olho = animacoes.mundo()('palpebras')
    for (const i of quais) {
      const longe = Math.hypot(Math.abs(pele.v[i * 3]) - 0.032, pele.v[i * 3 + 1] - olho[7])
      assert.ok(longe < 0.03, `${nome}: pálpebra a ${longe} do olho`)
    }
    const conta = (giro) => {
      const s = Math.sin((giro * Math.PI) / 360)
      const canais = { palpebras: { rotation: { t: [0], x: Float64Array.of(s, 0, 0, Math.sqrt(1 - s * s)), k: 4 } } }
      const area = { x: [0.018, 0.046], y: [olho[7] - 0.012, olho[7] + 0.012], passo: [0.002, 0.0005] }
      return visto(nome, animacoes.mundo({ canais }, 0), area).filter((q) => q !== 'pele').length
    }
    assert.ok(conta(0) > 100, `${nome}: olho fechado em repouso (${conta(0)})`)
    assert.ok(conta(graus) <= 5, `${nome}: a pálpebra não cobre o olho com ${graus} graus (${conta(graus)})`)
  }
})

test('peso total até 4 MB', () => {
  const total = [...Object.values(elenco), animacoes].reduce((s, g) => s + g.bytes, 0)
  assert.ok(total <= 4 * 1024 * 1024, `${(total / 1048576).toFixed(2)} MB`)
})

/** Distância de um ponto a um tronco de cone deitado em Y, centrado na origem; negativa por dentro. */
function ateCabo([x, y, z], [topo, base, comprimento]) {
  const raio = base + (topo - base) * Math.min(Math.max(y / comprimento + 0.5, 0), 1)
  const [lado, ponta] = [Math.hypot(x, z) - raio, Math.abs(y) - comprimento / 2]
  return ponta > 0 ? Math.hypot(Math.max(lado, 0), ponta) : Math.max(lado, ponta)
}

test('o microfone fica dentro da mão sem entrar nela', () => {
  const cubo = readFileSync(new URL('../../src/motor/painel/cubo.ts', import.meta.url), 'utf8')
  const ler = (re) => {
    const achado = re.exec(cubo)
    assert.ok(achado, `não achei ${re} em cubo.ts`)
    return achado.slice(1).flatMap((x) => x.split(',').map(Number))
  }
  const [mx, my, mz, gx, gy, gz] = ler(/microfone\(\), mao\.add\(new Vector3\(([^)]+)\)\), \[([^\]]+)\]/)
  assert.equal(gy, 0, 'a conta abaixo só sabe girar em X e Z')
  const medidas = ler(/const cabo = new Mesh\(new CylinderGeometry\(([\d., ]+), \d+\)/)
  const [raio, altura] = [...ler(/SphereGeometry\(([\d.]+),/), ...ler(/bola\.position\.y = ([\d.]+)/)]
  const pele = pecas.ray.find((p) => p.nome === 'pele')
  const repouso = elenco.ray.mundo()
  // O painel prende o microfone no repouso, quando os eixos da mão são os do mundo.
  const lugar = [mx, my, mz]
  const centro = [3, 7, 11].map((k, i) => repouso('encaixe_mao_D')[k] - repouso('mao_D')[k] + lugar[i])
  const [cx, sx, cz, sz] = [Math.cos(gx), Math.sin(gx), Math.cos(gz), Math.sin(gz)]
  // Do referencial da mão para o do microfone: desfaz o giro em X e depois em Z, como o three os compõe.
  const volta = [[cz, cx * sz, sx * sz], [-sz, cx * cz, sx * cz], [0, -sx, cx]]
  // Altura, no cabo, do ponto em que a palma o segura.
  const pega = volta[1].reduce((s, v, i) => s - v * lugar[i], 0)
  const grupos = [['mao_D'], ['falange_D', 'ponta_D'], ['polegar_D']].map((g) => recorte(pele, parte(pele, g)))
  for (let i = 0; i <= quadros(clipes.cantar); i += 3) {
    const m = animacoes.mundo(clipes.cantar, i / FPS)
    const emVolta = []
    const [palma, dedos, polegar] = grupos.map((g) => Math.min(...visaoDe(g, m, 'mao_D', centro, volta).map((p) => {
      const cabo = ateCabo(p, medidas)
      if (Math.abs(p[1] - pega) < 0.045 && cabo < 0.02) emVolta.push(Math.atan2(p[2], p[0]))
      return Math.min(cabo, Math.hypot(p[0], p[1] - altura, p[2]) - raio)
    })))
    const vao = `quadro ${i}: palma ${palma.toFixed(4)}, dedos ${dedos.toFixed(4)}, polegar ${polegar.toFixed(4)}`
    assert.ok(Math.min(palma, dedos, polegar) > -0.002, `entra na mão no ${vao}`)
    assert.ok(palma < 0.008 && dedos < 0.006 && polegar < 0.006, `solto no ${vao}`)
    // Entre um vértice e outro o cabo poderia furar a pele: nenhum ponto do eixo fica dentro dela.
    const o = m('mao_D')
    const eixo = []
    for (let y = -medidas[2] / 2; y <= medidas[2] / 2; y += 0.004) {
      const local = [0, 1, 2].map((k) => centro[k] + volta[1][k] * y)
      eixo.push(...[0, 1, 2].map((k) => o[k * 4] * local[0] + o[k * 4 + 1] * local[1] + o[k * 4 + 2] * local[2] + o[k * 4 + 3]))
    }
    assert.equal(fundo(eixo, posar(pele, m), pele.indices), 0, `o cabo atravessa a pele no quadro ${i}`)
    // Encostar por fora dos dedos não é segurar: há pele em toda a volta do cabo.
    emVolta.sort((a, b) => a - b)
    const buraco = Math.max(0, ...emVolta.map((a, k) => (emVolta[(k + 1) % emVolta.length] - a + 2 * Math.PI) % (2 * Math.PI)))
    assert.ok(emVolta.length > 1 && buraco < (2 * Math.PI) / 3, `a mão não dá a volta no cabo no quadro ${i}`)
  }
})

test('as baquetas passam pelo vão do punho sem entrar nos dedos', () => {
  const cubo = readFileSync(new URL('../../src/motor/painel/cubo.ts', import.meta.url), 'utf8')
  const ler = (re) => {
    const achado = re.exec(cubo)
    assert.ok(achado, `não achei ${re} em cubo.ts`)
    return achado.slice(1).flatMap((x) => x.split(',').map(Number))
  }
  const v = ler(/VAO = \{ ponto: \[([^\]]+)\], rumo: \[([^\]]+)\]/)
  const [topo, base, comprimento] = ler(/const b = new Mesh\(new CylinderGeometry\(([\d., ]+), \d+\)/)
  const [avanco] = ler(/addScaledVector\(rumo, ([\d.]+)\)/)
  const pele = pecas.buck.find((p) => p.nome === 'pele')
  const repouso = elenco.buck.mundo()
  for (const l of ['E', 'D']) {
    const s = l === 'D' ? 1 : -1
    const y = [v[3] * s, v[4], v[5]].map((x) => x / Math.hypot(...v.slice(3)))
    const lugar = [v[0] * s, v[1], v[2]].map((x, k) => x + y[k] * avanco)
    const centro = [3, 7, 11].map((k, i) => repouso(`encaixe_mao_${l}`)[k] - repouso(`mao_${l}`)[k] + lugar[i])
    const n = Math.hypot(y[1], y[2])
    const x = [0, y[2] / n, -y[1] / n]
    const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]
    const grupos = [[`mao_${l}`], [`falange_${l}`, `ponta_${l}`], [`polegar_${l}`]].map((g) => recorte(pele, parte(pele, g)))
    const outro = l === 'E' ? 'D' : 'E'
    const braco = recorte(pele, parte(pele, ['antebraco', 'mao', 'falange', 'ponta', 'polegar'].map((o) => `${o}_${outro}`)))
    let maisBaixo = Infinity
    for (const clipe of ['tocar_bateria', 'girar_baquetas']) for (let i = 0; i <= quadros(clipes[clipe]); i += 3) {
      const m = animacoes.mundo(clipes[clipe], i / FPS)
      const emVolta = []
      const [palma, dedos, polegar] = grupos.map((g) => Math.min(...visaoDe(g, m, `mao_${l}`, centro, [x, y, z]).map((p) => {
        const cabo = ateCabo(p, [topo, base, comprimento])
        if (Math.abs(p[1] + avanco) < 0.045 && cabo < 0.02) emVolta.push(Math.atan2(p[2], p[0]))
        return cabo
      })))
      const onde = `mão ${l} em ${clipe}, quadro ${i}: palma ${palma.toFixed(4)}, dedos ${dedos.toFixed(4)}, polegar ${polegar.toFixed(4)}`
      assert.ok(Math.min(palma, dedos, polegar) > -0.002, `entra na ${onde}`)
      assert.ok(palma < 0.008 && dedos < 0.006 && polegar < 0.008, `solta na ${onde}`)
      const o = m(`mao_${l}`)
      const eixo = []
      for (let h = -comprimento / 2; h <= comprimento / 2; h += 0.004) {
        const local = [0, 1, 2].map((k) => centro[k] + y[k] * h)
        eixo.push(...[0, 1, 2].map((k) => o[k * 4] * local[0] + o[k * 4 + 1] * local[1] + o[k * 4 + 2] * local[2] + o[k * 4 + 3]))
      }
      assert.equal(fundo(eixo, posar(pele, m), pele.indices), 0, `a baqueta atravessa a pele da mão ${l} no quadro ${i}`)
      if (clipe === 'tocar_bateria') maisBaixo = Math.min(maisBaixo, eixo.at(-2))
      const alheio = Math.min(...visaoDe(braco, m, `mao_${l}`, centro, [x, y, z]).map((p) => ateCabo(p, [topo, base, comprimento])))
      assert.ok(alheio > 0.01, `a baqueta ${l} encosta no outro braço no quadro ${i} (${alheio.toFixed(3)})`)
      emVolta.sort((a, b) => a - b)
      const buraco = Math.max(0, ...emVolta.map((a, k) => (emVolta[(k + 1) % emVolta.length] - a + 2 * Math.PI) % (2 * Math.PI)))
      assert.ok(emVolta.length > 1 && buraco < (2 * Math.PI) / 3, `a mão ${l} não dá a volta na baqueta no quadro ${i}`)
    }
    // A pele do tambor do meio está a 0,97 m, inclinada para ele.
    assert.ok(maisBaixo > 0.92 && maisBaixo < 1, `a ponta da baqueta ${l} desce até ${maisBaixo.toFixed(2)} m`)
  }
})

test('a barra da calça deixa o calçado à vista, parado e na passada', () => {
  for (const nome of NOMES) {
    const [calca, sapato] = ['calca', 'calcados'].map((x) => pecas[nome].find((p) => p.nome === x))
    assert.ok(limites([calca], 1)[0] > 0.06, `${nome}: a barra cobre o calçado`)
    // De costas, como a câmera das fases: a parte do calçado que nenhum pano tapa.
    const n = sapato.v.length / 3
    let [visto, total] = [0, 0]
    for (let i = 0; i < quadros(clipes.correr); i += 2) {
      const m = animacoes.mundo(clipes.correr, i / FPS)
      const [pe, pano] = [posar(sapato, m), posar(calca, m)]
      for (const lado of [0, 1]) {
        const meu = Array.from({ length: n / 2 }, (_, k) => k + (lado * n) / 2)
        const alto = Math.min(...meu.map((k) => pe[k * 3 + 1]))
        for (const k of meu.filter((q) => pe[q * 3 + 1] < alto + 0.09)) {
          total++
          if (!tapado(pe[k * 3], pe[k * 3 + 1], pe[k * 3 + 2], pano, calca.indices)) visto++
        }
      }
    }
    assert.ok(visto / total > 0.75, `${nome}: só ${Math.round((visto / total) * 100)}% do calçado aparece correndo, visto de trás`)
  }
})

/** Se alguma face fica entre o ponto e quem olha de trás (de -Z). */
function tapado(x, y, z, v, faces) {
  for (let f = 0; f < faces.length; f += 3) {
    const [a, b, c] = [faces[f] * 3, faces[f + 1] * 3, faces[f + 2] * 3]
    const area = (v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[c] - v[a]) * (v[b + 1] - v[a + 1])
    if (Math.abs(area) < 1e-12) continue
    const u = ((x - v[a]) * (v[c + 1] - v[a + 1]) - (v[c] - v[a]) * (y - v[a + 1])) / area
    const w = ((v[b] - v[a]) * (y - v[a + 1]) - (x - v[a]) * (v[b + 1] - v[a + 1])) / area
    if (u < 0 || w < 0 || u + w > 1) continue
    if (v[a + 2] + u * (v[b + 2] - v[a + 2]) + w * (v[c + 2] - v[a + 2]) < z) return true
  }
  return false
}

test('a boca aberta mostra dentes e língua, não um buraco preto', () => {
  for (const nome of NOMES) {
    const olhos = pecas[nome].find((p) => p.nome === 'olhos')
    const dono = donos(olhos)
    assert.ok(dono.filter((o) => o === 'queixo').length > 30, `${nome}: dentes de baixo e língua não descem com o queixo`)
    const globo = [...dono.keys()].filter((i) => Math.abs(olhos.v[i * 3]) > 0.028 && Math.abs(olhos.v[i * 3]) < 0.036).map((i) => olhos.v[i * 3 + 1])
    const linha = (Math.max(...globo) + Math.min(...globo)) / 2 - 0.0737
    const deCima = [...dono.keys()].filter((i) => dono[i] === 'cabeca' && Math.abs(olhos.v[i * 3]) < 0.004
      && olhos.v[i * 3 + 1] > linha - 0.008 && olhos.v[i * 3 + 1] < linha)
    assert.ok(deCima.length, `${nome}: os dentes de cima ficam escondidos atrás do lábio`)
  }
})

test('na seleção, os quatro juntos não encostam um no outro', () => {
  const selecao = readFileSync(new URL('../../src/motor/menus/selecao.ts', import.meta.url), 'utf8')
  const lugares = [.../const JUNTOS.*= \[(.*)\];/.exec(selecao)[1].matchAll(/\[(-?[\d.]+), (-?[\d.]+), '(\w+)'\]/g)]
  assert.equal(lugares.length, 4)
  const tamanho = Number(/por\(id, x, z, ([\d.]+)\)/.exec(selecao)[1])
  const noMenu = /gestoNaSelecao = .*? === 'buck' \? '(\w+)'/.exec(selecao)[1]
  const gesto = { ray: 'cantar', dutch: 'tocar_baixo', milo: 'tocar_guitarra', buck: noMenu }
  assert.match(selecao, /id === 'buck'\) darInstrumento\(p, \{ emPe: true \}\)/, 'BUCK sem as baquetas, ou com a bateria')
  const cubo = readFileSync(new URL('../../src/motor/painel/cubo.ts', import.meta.url), 'utf8')
  const [ponto, rumo] = /const VAO = \{ ponto: \[(.*?)\], rumo: \[(.*?)\]/.exec(cubo).slice(1).map((x) => x.split(',').map(Number))
  const repouso = elenco.buck.mundo()
  const baquetas = (m) => ['D', 'E'].flatMap((l) => {
    const s = l === 'D' ? 1 : -1
    const o = m(`mao_${l}`)
    const r = rumo.map((x, k) => (x * (k ? 1 : s)) / Math.hypot(...rumo))
    const punho = [3, 7, 11].map((k, i) => repouso(`encaixe_mao_${l}`)[k] - repouso(`mao_${l}`)[k] + ponto[i] * (i ? 1 : s))
    // O cabo de 40 cm, com o meio 12,5 cm à frente do punho.
    return Array.from({ length: 81 }, (_, q) => {
      const a = punho.map((x, k) => x + r[k] * (q * 0.005 - 0.075))
      return [0, 1, 2].map((k) => o[k * 4] * a[0] + o[k * 4 + 1] * a[1] + o[k * 4 + 2] * a[2] + o[k * 4 + 3])
    })
  })
  const CASA = 0.02
  const casa = (p, a = 0, b = 0, c = 0) => `${Math.floor(p[0] / CASA) + a},${Math.floor(p[1] / CASA) + b},${Math.floor(p[2] / CASA) + c}`
  const corpos = lugares.map(([, x, z, nome]) => {
    const pele = pecas[nome].find((p) => p.nome === 'pele')
    return { nome, em: (t) => {
      const m = animacoes.mundo(clipes[gesto[nome]], t)
      const v = posar(pele, m)
      const pontos = Array.from({ length: v.length / 3 }, (_, i) => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]])
      if (nome === 'buck') pontos.push(...baquetas(m))
      return pontos.map((p) => [p[0] * tamanho + Number(x), p[1] * tamanho, p[2] * tamanho + Number(z)])
    } }
  })
  for (let q = 0; q < 75; q++) {
    const t = q / 30
    const agora = corpos.map((c) => c.em(t))
    for (let i = 0; i < 3; i++) {
      const cheias = new Set(agora[i].map((p) => casa(p)))
      const toque = agora[i + 1].find((p) => [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => [-1, 0, 1].some((c) => cheias.has(casa(p, a, b, c))
        && agora[i].some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.01)))))
      assert.ok(!toque, `${corpos[i].nome} encosta em ${corpos[i + 1].nome} aos ${t.toFixed(2)} s`)
    }
  }
})

/** O pano da cintura: a calça e, em quem a tem, a cueca que aparece acima dela. */
const panos = (nome) => pecas[nome].filter((p) => p.nome === 'calca' || p.nome === 'cueca')

test('o cós cobre o começo das nádegas, atrás e dos lados', () => {
  // O sulco vai sumindo na coluna entre 1,04 e 1,07 m. Em MILO a borda é a da cueca, mais baixa que a das calças.
  const LIMITES = { ray: 1.05, dutch: 1.05, buck: 1.05, milo: 1.035 }
  for (const nome of NOMES) {
    // A borda de cima do pano em cada fatia de 15 graus, de um lado ao outro por trás.
    const borda = new Array(12).fill(0)
    for (const { v } of panos(nome)) {
      for (let i = 0; i < v.length; i += 3) {
        const graus = (Math.atan2(v[i], v[i + 2]) * 180) / Math.PI
        if (Math.abs(graus) < 90) continue
        const fatia = Math.min(Math.floor(((graus + 360) % 360 - 90) / 15), 11)
        borda[fatia] = Math.max(borda[fatia], v[i + 1])
      }
    }
    const baixo = Math.min(...borda)
    assert.ok(baixo >= LIMITES[nome], `${nome}: o cós desce até ${baixo.toFixed(3)} m, abaixo de ${LIMITES[nome]}`)
  }
})

/** A que distância a semirreta que sai de `o` na direção `d` encontra a primeira face; `Infinity` se não encontra. */
function ateFace(o, d, v, faces) {
  let perto = Infinity
  for (let f = 0; f < faces.length; f += 3) {
    const [a, b, c] = [faces[f] * 3, faces[f + 1] * 3, faces[f + 2] * 3]
    const e1 = [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]]
    const e2 = [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]]
    const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]]
    const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]
    if (Math.abs(det) < 1e-12) continue
    const s = [o[0] - v[a], o[1] - v[a + 1], o[2] - v[a + 2]]
    const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det
    if (u < -1e-6 || u > 1 + 1e-6) continue
    const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]]
    const w = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det
    if (w < -1e-6 || u + w > 1 + 1e-6) continue
    const longe = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det
    if (longe > 3e-4) perto = Math.min(perto, longe)
  }
  return perto
}

test('a pele das costas não fura o cós quando o tronco dobra', () => {
  for (const nome of NOMES) {
    const pele = pecas[nome].find((p) => p.nome === 'pele')
    const topo = limites(panos(nome), 1)[1]
    // As faces de pele atrás, junto da borda do pano e logo abaixo dela.
    const faixa = []
    for (let i = 0; i < pele.indices.length; i += 3) {
      const f = [0, 1, 2].map((k) => pele.indices[i + k])
      const meio = [0, 1, 2].map((e) => f.reduce((soma, k) => soma + pele.v[k * 3 + e], 0) / 3)
      if (Math.abs(meio[0]) < 0.16 && meio[2] < 0 && meio[1] < topo && meio[1] > topo - 0.07) faixa.push(f)
    }
    assert.ok(faixa.length > 5, `${nome}: sem pele para conferir sob o cós`)
    // Só o pano da cintura: as pernas não passam na frente desta pele.
    const cintura = panos(nome).map((p) => ({
      p, faces: [...p.indices].flatMap((k, i, t) => i % 3 === 0 && p.v[k * 3 + 1] > topo - 0.16 ? [k, t[i + 1], t[i + 2]] : []),
    }))
    for (const n of ['parado', 'correr', 'prancha_agachar', 'escalar']) {
      const c = clipes[n]
      for (let q = 0; q <= quadros(c); q += 2) {
        const m = animacoes.mundo(c, q / FPS)
        const v = posar(pele, m)
        const pano = cintura.map(({ p, faces }) => [posar(p, m), faces])
        // Quem olha está atrás e um pouco acima, no referencial do quadril, que é quem leva o cós.
        const eixo = m('quadril')
        const d = [0, 4, 8].map((l) => eixo[l + 1] * 0.14 - eixo[l + 2] * 0.99)
        const volta = d.map((x) => -x)
        for (const f of faixa) {
          for (let s = 0; s <= 4; s++) {
            for (let t = 0; s + t <= 4; t++) {
              const o = [0, 1, 2].map((e) => (v[f[0] * 3 + e] * s + v[f[1] * 3 + e] * t + v[f[2] * 3 + e] * (4 - s - t)) / 4)
              // Furou: nada de pano entre o ponto e quem olha, e pano logo atrás dele.
              if (pano.some(([p, faces]) => ateFace(o, d, p, faces) < Infinity)) continue
              // Menos de 1 mm não aparece na tela.
              assert.ok(!pano.some(([p, faces]) => { const l = ateFace(o, volta, p, faces); return l > 0.001 && l < 0.012 }),
                `${nome} em ${n}, quadro ${q}: a pele fura o cós`)
            }
          }
        }
      }
    }
  }
})
