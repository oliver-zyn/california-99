import { readFileSync } from 'node:fs';
import { type Material, MeshPhongMaterial, Quaternion, ShaderLib, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { type Plano, Perseguidora, Planos, vistaDeCorrida } from '../src/fases/carro/camera';
import { Carro, CARRO } from '../src/fases/carro/carro';
import { criarMateriais } from '../src/fases/carro/cenario/materiais';
import { ALTURA_DA_VIGA, ESQUINA, LADEIRAS, MIRANTE, naAgua, NIVEL_DO_RIO, PEDRAS_DO_LEITO, Percurso, RIO, SAIDA, SALTO, SEM_SAIDA, VIGA_DA_RUA } from '../src/fases/carro/percurso';
import { Piloto } from '../src/fases/carro/piloto';
import { Transito } from '../src/fases/carro/transito';
import { CameraJogo } from '../src/motor/camera';

const pista = new Percurso();

interface Quadro {
  t: number;
  s: number;
  plano: Plano;
  corte: boolean;
  /** Câmera vista do carro: esquerda, cima e frente dele, em metros. */
  onde: Vector3;
  /** A mesma distância sem girar com o carro. */
  solta: Vector3;
  /** Quanto a câmera olha para onde o carro aponta, de -1 a 1. */
  aFavor: number;
  olha: Vector3;
  /** Altura da lente no mundo. */
  alto: number;
}

/** A corrida do piloto como a fase a filma, sem abertura nem fim. */
function filmar(semente: number): Quadro[] {
  const transito = new Transito(pista, semente);
  const carro = new Carro(pista);
  const piloto = new Piloto(pista, transito);
  const planos = new Planos(pista);
  const tela = new Perseguidora(pista);
  const camera = new CameraJogo();
  transito.abrir(8, 5.65);
  carro.por(8, 5.65, 40);
  tela.cortar(carro, vistaDeCorrida(carro));
  const quadros: Quadro[] = [];
  const q = new Quaternion();
  for (let i = 0; i < 60 * 150 && carro.lugar.s < MIRANTE; i++) {
    carro.passo(1 / 60, piloto.guiar(carro));
    transito.passo(1 / 60, carro);
    const { vista, taxa, corte, piso } = planos.escolher(carro, 1 / 60);
    if (corte) {
      tela.cortar(carro, corte);
      camera.cortar();
    }
    tela.mirar(camera, carro.posicao, carro, vista, taxa, 1 / 60, piso);
    const olha = camera.three.getWorldDirection(new Vector3());
    quadros.push({
      t: i / 60, s: carro.lugar.s, plano: planos.atual, corte: !!corte, olha, alto: camera.three.position.y,
      onde: camera.three.position.clone().sub(carro.posicao).applyQuaternion(q.copy(carro.giro).invert()),
      solta: camera.three.position.clone().sub(carro.posicao),
      aFavor: (olha.x * Math.sin(carro.rumo) + olha.z * Math.cos(carro.rumo)) / Math.hypot(olha.x, olha.z),
    });
  }
  return quadros;
}

describe('carro: planos de câmera', () => {
  it.each([1, 2, 3, 7, 11, 19])('na semente %i, cada corte dura, olha a favor do volante e não atravessa o carro', semente => {
    const quadros = filmar(semente);
    const cortes = quadros.filter(q => q.corte);
    expect(cortes.map(q => q.plano)).toEqual(expect.arrayContaining(['salto', 'roda', 'agua', 'fundo']));
    for (let i = 1; i < cortes.length; i++) expect(cortes[i]!.t - cortes[i - 1]!.t, `corte em s=${cortes[i]!.s.toFixed(0)}`).toBeGreaterThan(0.7);
    quadros.forEach((q, i) => {
      const onde = `${q.plano} em s=${q.s.toFixed(0)}`;
      // Contra o rumo, a direita do volante viraria a esquerda da tela.
      expect(q.aFavor, onde).toBeGreaterThan(0.3);
      const dentro = Math.abs(q.onde.x) < CARRO.meiaLargura + 0.1 && Math.abs(q.onde.z) < CARRO.meioComprimento + 0.1 && q.onde.y > -0.2 && q.onde.y < 1.4;
      expect(dentro, `lente dentro do carro: ${onde}`).toBe(false);
      if (!i || q.corte) return;
      // Batida empurra o carro de uma vez; fora isso a câmera desliza.
      const antes = quadros[i - 1]!;
      expect(q.solta.distanceTo(antes.solta), `tranco: ${onde}`).toBeLessThan(0.45);
      expect(q.olha.angleTo(antes.olha), `giro: ${onde}`).toBeLessThan(0.09);
    });
  });

  it('no plano rente à roda, nada que quebra passa pela lente', () => {
    // Os cavaletes ficam para trás antes do corte.
    for (const semente of [1, 7]) for (const q of filmar(semente)) if (q.plano === 'roda') expect(q.s).toBeGreaterThan(SEM_SAIDA + 5);
  });

  it('a água só engole a lente no corte para o fundo', () => {
    const quadros = filmar(7);
    const cai = quadros.filter(q => q.plano === 'agua');
    expect(cai.length).toBeGreaterThan(50);
    for (const q of cai) expect(q.alto).toBeGreaterThan(NIVEL_DO_RIO + 0.2);
    // E lá embaixo ela não volta a encostar na superfície até o carro subir a rampa.
    for (const q of quadros.filter(({ plano, s }) => plano === 'fundo' && s < SAIDA - 45)) expect(q.alto, `s=${q.s.toFixed(0)}`).toBeLessThan(NIVEL_DO_RIO - 0.4);
  });

  it('volta à câmera de corrida quando o jogador volta para a pista', () => {
    const carro = new Carro(pista);
    const planos = new Planos(pista);
    carro.por(RIO + 60, 0, 10);
    expect(planos.escolher(carro, 1 / 60).corte).not.toBeNull();
    expect(planos.atual).toBe('fundo');
    planos.voltar();
    carro.por(RIO - 60, 0, 10);
    expect(planos.escolher(carro, 1 / 60).corte).toBeNull();
    expect(planos.atual).toBe('corrida');
  });
});

describe('carro: saltos', () => {
  it.each([30, 45, 62])('a %i m/s, quem salta do viaduto passa por baixo da viga da rua', velocidade => {
    const carro = new Carro(pista);
    carro.por(SALTO - 30, 0, velocidade);
    let folga = Infinity;
    for (let i = 0; i < 60 * 8 && carro.lugar.s < VIGA_DA_RUA + 5; i++) {
      carro.passo(1 / 60, { x: 0, y: velocidade > 50 ? 1 : 0.2, freioDeMao: false, turbo: velocidade > 50 });
      const { s } = carro.lugar;
      if (Math.abs(s - VIGA_DA_RUA) < 4.2 + CARRO.meioComprimento) folga = Math.min(folga, pista.chao(LADEIRAS) + ALTURA_DA_VIGA - carro.posicao.y);
    }
    // A câmera vai até 2,7 m acima do carro.
    expect(folga).toBeGreaterThan(3);
    expect(folga).toBeLessThan(ALTURA_DA_VIGA + 1);
  });

  it('entorta no ar e chega ao chão nivelado', () => {
    const carro = new Carro(pista);
    const piloto = new Piloto(pista, { perto: [] } as unknown as Transito);
    const lado = new Vector3();
    /** Quanto o eixo da esquerda do carro sai do horizonte, em radianos. */
    const torto = () => Math.abs(Math.asin(lado.set(1, 0, 0).applyQuaternion(carro.giro).y));
    const [picos, pousos] = [[] as number[], [] as number[]];
    let pico = 0;
    let voou = 0;
    carro.por(LADEIRAS - 60, 0, 34);
    for (let i = 0; i < 60 * 30 && carro.lugar.s < ESQUINA.de - 5; i++) {
      carro.passo(1 / 60, piloto.guiar(carro));
      if (carro.noAr) {
        pico = Math.max(pico, torto());
        voou = carro.tempoNoAr;
      } else if (voou) {
        if (voou > 0.9) {
          picos.push(pico);
          pousos.push(torto());
        }
        pico = voou = 0;
      }
    }
    expect(picos.length).toBeGreaterThanOrEqual(4);
    expect(Math.min(...picos)).toBeGreaterThan(0.15);
    expect(Math.max(...picos)).toBeLessThan(0.3);
    expect(Math.max(...pousos)).toBeLessThan(0.09);
  });
});

describe('carro: chão e desvios', () => {
  it('na esquina o chão não se dobra sobre si mesmo', () => {
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    for (let s = ESQUINA.de - 40; s < ESQUINA.ate + 40; s += 2) {
      for (let u = -21; u < 21; u += 3) {
        pista.ponto(s, u, a);
        pista.ponto(s, u + 3, b).sub(a);
        pista.ponto(s + 2, u, c).sub(a);
        expect(b.cross(c).y, `s=${s} u=${u}`).toBeGreaterThan(0);
      }
    }
  });

  it('cada pedra do rio deixa um caminho largo ao lado', () => {
    for (const { s, u, raio } of PEDRAS_DO_LEITO) {
      expect(naAgua(s)).toBe(true);
      const maior = pista.meia(s) + Math.abs(u) - raio;
      expect(maior, `pedra em s=${s}`).toBeGreaterThan(CARRO.meiaLargura * 2 * 3);
    }
    const [a, b] = PEDRAS_DO_LEITO;
    expect(Math.abs(a.s - b.s)).toBeGreaterThan(20);
  });
});

describe('carro: materiais', () => {
  /** Roda o remendo do material sobre o shader de verdade do three.js. */
  function remendar(m: Material): { vertexShader: string; fragmentShader: string } {
    const tipo = m instanceof MeshPhongMaterial ? ShaderLib.phong : ShaderLib.lambert;
    const shader = { uniforms: {}, vertexShader: tipo.vertexShader, fragmentShader: tipo.fragmentShader };
    m.onBeforeCompile(shader as never, null as never);
    return shader;
  }

  it('os remendos do shader entram de verdade', () => {
    const m = criarMateriais();
    for (const nome of ['ponte', 'rua', 'estrada', 'travessa'] as const) {
      const { vertexShader, fragmentShader } = remendar(m[nome]);
      expect(vertexShader).toContain('vPista = pista;');
      expect(fragmentShader).toContain('uniform float embalo;');
      expect(fragmentShader).toContain('embalo * 0.75');
      expect(fragmentShader).toContain('amarelo * (');
    }
    expect(remendar(m.ponteAcima).fragmentShader).toContain('smoothstep(18.0, 150.0, vFogDepth)');
  });

  interface Gltf {
    nodes: { name: string; mesh?: number }[];
    meshes: { primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[];
    materials: { name: string }[];
    accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string }[];
    bufferViews: { byteOffset?: number; byteStride?: number }[];
  }

  function abrir(arquivo: string) {
    const dados = readFileSync(arquivo);
    const fim = 20 + dados.readUInt32LE(12);
    const json = JSON.parse(dados.subarray(20, fim).toString()) as Gltf;
    const bin = dados.subarray(fim + 8);
    const ler = (i: number): number[][] => {
      const a = json.accessors[i]!;
      const v = json.bufferViews[a.bufferView]!;
      const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]!;
      const [bytes, le] = {
        5121: [1, (o: number) => bin.readUInt8(o) / 255], 5123: [2, (o: number) => bin.readUInt16LE(o)],
        5125: [4, (o: number) => bin.readUInt32LE(o)], 5126: [4, (o: number) => bin.readFloatLE(o)],
      }[a.componentType] as [number, (o: number) => number];
      const inicio = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
      return Array.from({ length: a.count }, (_, k) => Array.from({ length: n }, (_, c) => le(inicio + k * (v.byteStride ?? bytes * n) + c * bytes)));
    };
    return { json, ler };
  }

  it('a banda do pneu olha para fora', () => {
    const { json, ler } = abrir('public/modelos/carro/conversivel.glb');
    const roda = json.nodes.find(n => n.name === 'roda')!;
    let [fora, dentro] = [0, 0];
    for (const p of json.meshes[roda.mesh!]!.primitives) {
      const pontos = ler(p.attributes['POSITION']!).map(q => new Vector3(...q));
      const indices = ler(p.indices).flat();
      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map(k => pontos[indices[i + k]!]!) as [Vector3, Vector3, Vector3];
        const meio = a.clone().add(b).add(c).divideScalar(3).setX(0);
        // Só a volta de fora do pneu.
        if (meio.length() < CARRO.raio * 0.93) continue;
        const lado = b.clone().sub(a).cross(c.clone().sub(a)).dot(meio);
        if (lado > 0) fora += lado;
        else dentro -= lado;
      }
    }
    expect(fora).toBeGreaterThan(0);
    expect(dentro / fora).toBeLessThan(0.02);
  });

  it('o vidro do trânsito é quase preto e reflete', () => {
    const { json, ler } = abrir('public/modelos/carro/transito.glb');
    for (const no of json.nodes.filter(n => n.name.endsWith('_detalhe') && n.name !== 'roda_detalhe')) {
      const cores = json.meshes[no.mesh!]!.primitives.flatMap(p => ler(p.attributes['COLOR_0']!)).map(c => c.map(x => (x > 1 ? x / 65535 : x)));
      const vidro = cores.filter(([r, g, b, brilho]) => Math.max(r!, g!, b!) < 0.06 && brilho! > 0.3);
      expect(vidro.length, no.name).toBeGreaterThan(8);
      // O erro antigo: cor que faltava na lista saía cinza médio.
      expect(cores.filter(([r, g, b]) => [r!, g!, b!].every(x => Math.abs(x - 0.5) < 0.004)), no.name).toEqual([]);
    }
  });
});
