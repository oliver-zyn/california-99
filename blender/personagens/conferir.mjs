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
  dirigir: ['ED', 3.4], montar: ['ED', 3.4], escalar: ['ED', 3.4], cantar: ['D', 3.2], prancha_pegada: ['D', 2], tocar_bateria: ['ED', 2],
  tocar_guitarra: ['D', 2.2], tocar_baixo: ['D', 2.2], empurrar: ['ED', 1.2], correr_rapido: ['ED', 1.2],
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
      for (const x of mede('correr')) assert.ok(x > 1.5 && x < aberta[0] - 1, `${nome}: mão ${l} na corrida ${x}`)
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

test('mão e antebraço não entram no tronco', () => {
  const partes = (pele, qual) => {
    const dono = Array.from({ length: pele.v.length / 3 }, (_, i) => {
      const k = [0, 1, 2, 3].reduce((a, b) => (pele.w[i * 4 + b] > pele.w[i * 4 + a] ? b : a))
      return pele.ossos[pele.j[i * 4 + k]]
    })
    return dono.flatMap((osso, i) => (qual.test(osso) ? [i] : []))
  }
  for (const nome of NOMES) {
    const pele = pecas[nome].find((p) => p.nome === 'pele')
    const tronco = new Set(partes(pele, /^(quadril|coluna|peito)/))
    const maos = partes(pele, /^(mao|falange|ponta|polegar|antebraco)/).filter((_, i) => i % 3 === 0)
    const faces = []
    for (let i = 0; i < pele.indices.length; i += 3) {
      const f = [0, 1, 2].map((k) => pele.indices[i + k])
      if (f.every((k) => tronco.has(k))) faces.push(f.map((k) => k * 3))
    }
    for (const [n, c] of Object.entries(clipes)) {
      for (const t of [0, 0.35, 0.7]) {
        const v = posar(pele, animacoes.mundo(c, c.duracao * t))
        const caixa = [0, 1, 2].map((e) => {
          const x = [...tronco].map((i) => v[i * 3 + e])
          return [Math.min(...x), Math.max(...x)]
        })
        for (const i of maos) {
          const q = [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]]
          if (q.some((x, e) => x < caixa[e][0] || x > caixa[e][1])) continue
          let [frente, tras] = [0, 0]
          for (const [a, b, d] of faces) {
            const area = (v[b] - v[a]) * (v[d + 1] - v[a + 1]) - (v[d] - v[a]) * (v[b + 1] - v[a + 1])
            if (Math.abs(area) < 1e-12) continue
            const u = ((q[0] - v[a]) * (v[d + 1] - v[a + 1]) - (v[d] - v[a]) * (q[1] - v[a + 1])) / area
            const w = ((v[b] - v[a]) * (q[1] - v[a + 1]) - (q[0] - v[a]) * (v[b + 1] - v[a + 1])) / area
            if (u < 0 || w < 0 || u + w > 1) continue
            if (v[a + 2] + u * (v[b + 2] - v[a + 2]) + w * (v[d + 2] - v[a + 2]) > q[2]) frente++
            else tras++
          }
          if (frente % 2 === 0 || tras % 2 === 0) continue
          const fundo = Math.min(...[...tronco].map((k) => Math.hypot(v[k * 3] - q[0], v[k * 3 + 1] - q[1], v[k * 3 + 2] - q[2])))
          assert.ok(fundo < 0.02, `${nome} em ${n} (${t}): mão ${(fundo * 100).toFixed(1)} cm dentro do tronco`)
        }
      }
    }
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
  for (const nome of NOMES) {
    const pele = pecas[nome].find((p) => p.nome === 'pele')
    const quais = parte(pele, ['palpebras'], 0.5)
    const olho = animacoes.mundo()('palpebras')
    for (const i of quais) {
      const longe = Math.hypot(Math.abs(pele.v[i * 3]) - 0.032, pele.v[i * 3 + 1] - olho[7])
      assert.ok(longe < 0.03, `${nome}: pálpebra a ${longe} do olho`)
    }
    // 30 graus é o giro da piscada em `src/motor/personagem.ts`.
    const conta = (graus) => {
      const s = Math.sin((graus * Math.PI) / 360)
      const canais = { palpebras: { rotation: { t: [0], x: Float64Array.of(s, 0, 0, Math.sqrt(1 - s * s)), k: 4 } } }
      const area = { x: [0.018, 0.046], y: [olho[7] - 0.012, olho[7] + 0.012], passo: [0.002, 0.0005] }
      return visto(nome, animacoes.mundo({ canais }, 0), area).filter((q) => q !== 'pele').length
    }
    assert.ok(conta(0) > 100, `${nome}: olho fechado em repouso (${conta(0)})`)
    assert.ok(conta(30) <= 5, `${nome}: a pálpebra não cobre o olho (${conta(30)})`)
  }
})

test('peso total até 4 MB', () => {
  const total = [...Object.values(elenco), animacoes].reduce((s, g) => s + g.bytes, 0)
  assert.ok(total <= 4 * 1024 * 1024, `${(total / 1048576).toFixed(2)} MB`)
})
