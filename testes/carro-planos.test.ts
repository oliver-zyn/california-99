import { readFileSync } from 'node:fs';
import { DoubleSide, type Material, type Mesh, MeshPhongMaterial, type Object3D, Quaternion, Raycaster, ShaderLib, Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { sortearEstrelas } from '../src/fases/carro/alvos';
import { type Plano, Perseguidora, Planos, vistaDeCorrida } from '../src/fases/carro/camera';
import { Carro, CARRO } from '../src/fases/carro/carro';
import { erguerCidade } from '../src/fases/carro/cenario/cidade';
import { BAIRRO, RUA_DA_CIDADE } from '../src/fases/carro/cenario/bairro';
import { erguerColina, terreno } from '../src/fases/carro/cenario/colina';
import { criarMateriais } from '../src/fases/carro/cenario/materiais';
import { erguerParque, erguerRio } from '../src/fases/carro/cenario/rio';
import { materiaisDoCarro } from '../src/fases/carro/modelos';
import { ALTURA_DA_VIGA, ESQUINA, LADEIRAS, MIRANTE, naAgua, NIVEL_DO_RIO, PARQUE, PEDRAS_DO_LEITO, Percurso, RIO, SAIDA, SALTO, SEM_SAIDA, VIGA_DA_RUA } from '../src/fases/carro/percurso';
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

  it.each([1, 3, 7, 11])('no salto por baixo, a traseira do carro nunca sai do quadro, na semente %i', semente => {
    const salto = filmar(semente).filter(q => q.plano === 'salto');
    expect(salto.length).toBeGreaterThan(40);
    for (const q of salto) {
      // Da lente até a altura das lanternas; a tela abre 32 graus para cima e para baixo.
      const lanternas = q.solta.clone().negate().setY(0.55 - q.solta.y);
      lanternas.addScaledVector(lanternas.clone().setY(0).normalize(), -CARRO.meioComprimento);
      const sobe = (v: Vector3) => Math.atan2(v.y, Math.hypot(v.x, v.z));
      expect(Math.abs(sobe(lanternas) - sobe(q.olha)), `s=${q.s.toFixed(0)}`).toBeLessThan(0.56);
    }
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

describe('carro: do paredão ao rio', () => {
  const rio = erguerRio(pista, criarMateriais(), 1).grupo;
  rio.updateMatrixWorld(true);
  const barcos = rio.getObjectByName('barcos')!;
  const pedras = rio.getObjectByName('pedras') as Mesh;
  (pedras.material as Material).side = DoubleSide;
  const raio = new Raycaster();
  const cruza = (a: Vector3, b: Vector3, ...quais: Object3D[]) => {
    const d = b.clone().sub(a);
    raio.far = d.length();
    raio.set(a, d.normalize());
    return raio.far > 1e-4 && raio.intersectObjects(quais, true).length > 0;
  };

  const ritmos = [['devagar', 0.35, false], ['de pé embaixo', 1, false], ['com turbo', 1, true]] as const;
  it.each(ritmos.flatMap(r => [-11, -6, -3.4, -3, -2.6, -2.2, 0, 2.4, 3.4, 5, 8, 11].map(faixa => [...r, faixa] as const)))('%s (gás %f, turbo %s), pela faixa %f: vê a pedra a tempo e a câmera não entra em nada', (_, gas, turbo, faixa) => {
    const [carro, planos, tela, camera] = [new Carro(pista), new Planos(pista), new Perseguidora(pista), new CameraJogo()];
    const piloto = new Piloto(pista, { perto: [] } as unknown as Transito);
    carro.por(ESQUINA.de - 60, 2, 34);
    tela.cortar(carro, vistaDeCorrida(carro));
    const [lente, corpo, agora, pedra] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    let noFundo = -1;
    for (let i = 0; i < 60 * 40 && carro.lugar.s < SAIDA - 45; i++) {
      const { s, u } = carro.lugar;
      const falta = (faixa - u) * 0.25;
      carro.passo(1 / 60, s < SEM_SAIDA ? piloto.guiar(carro) : { x: Math.abs(falta) < 0.06 ? 0 : Math.max(-0.5, Math.min(0.5, falta)), y: gas, freioDeMao: false, turbo });
      const { vista, taxa, corte, piso } = planos.escolher(carro, 1 / 60);
      if (corte) tela.cortar(carro, corte);
      if (corte && planos.atual === 'fundo') noFundo = i;
      tela.mirar(camera, carro.posicao, carro, vista, taxa, 1 / 60, piso);
      agora.copy(carro.posicao).setY(carro.posicao.y + 0.8);
      const onde = `s=RIO+${(carro.lugar.s - RIO).toFixed(0)} u=${carro.lugar.u.toFixed(1)}`;
      if (s > RIO) {
        if (!corte) expect(cruza(lente, camera.three.position, barcos, pedras), `lente no casco ou na pedra em ${onde}`).toBe(false);
        expect(cruza(corpo, agora, barcos), `carro no casco em ${onde}`).toBe(false);
      }
      lente.copy(camera.three.position);
      corpo.copy(agora);
      // Do corte até 8 m dela, o topo da primeira pedra está no quadro de quem vai bater nela.
      const [primeira] = PEDRAS_DO_LEITO;
      if (planos.atual === 'fundo' && Math.abs(carro.lugar.u - primeira.u) < primeira.raio + CARRO.meiaLargura && i > noFundo + 20 && carro.lugar.s < primeira.s - 8) {
        camera.three.updateMatrixWorld();
        pista.ponto(primeira.s, primeira.u, pedra);
        pedra.setY(pedra.y + primeira.alto).project(camera.three);
        expect(Math.max(Math.abs(pedra.x), Math.abs(pedra.y)), `pedra fora do quadro em ${onde}`).toBeLessThan(0.97);
      }
      for (const p of PEDRAS_DO_LEITO) {
        pista.ponto(p.s, p.u, pedra);
        const encosta = [-1.4, 0, 1.42].some(a => Math.hypot(carro.posicao.x + Math.sin(carro.rumo) * a - pedra.x, carro.posicao.z + Math.cos(carro.rumo) * a - pedra.z) < p.raio + CARRO.meiaLargura);
        if (!encosta) continue;
        expect(noFundo, `pedra antes do corte em ${onde}`).toBeGreaterThan(0);
        expect((i - noFundo) / 60, `aviso da pedra em ${onde}`).toBeGreaterThan(1.2);
      }
    }
    expect(noFundo).toBeGreaterThan(0);
  });
});

describe('carro: tremor', () => {
  it('acima de 100 mph a tela treme, e a opção do jogador desliga', () => {
    const balanco = (intensidade: number) => {
      const [carro, tela, camera] = [new Carro(pista), new Perseguidora(pista), new CameraJogo()];
      camera.intensidade = intensidade;
      carro.por(100, 5.65, 60);
      tela.cortar(carro, vistaDeCorrida(carro));
      const alturas: number[] = [];
      for (let i = 0; i < 120; i++) {
        tela.mirar(camera, carro.posicao, carro, vistaDeCorrida(carro), 4, 1 / 60);
        alturas.push(camera.three.getWorldDirection(new Vector3()).y);
      }
      // O carro está parado no lugar: só o tremor muda a direção depois de a câmera assentar.
      const fim = alturas.slice(60);
      return Math.max(...fim) - Math.min(...fim);
    };
    expect(balanco(1)).toBeGreaterThan(0.002);
    expect(balanco(0)).toBeLessThan(balanco(1) / 5);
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

  it('onde um trecho de asfalto emenda no outro não fica fresta', () => {
    const m = criarMateriais();
    const chao = [erguerCidade(pista, m, 1, []), erguerParque(pista, m, 1, []), erguerColina(pista, m, 1, [])]
      .flatMap(g => g.children).filter(o => 'pista' in ((o as Mesh).geometry?.attributes ?? {}));
    const raio = new Raycaster();
    const [p, baixo] = [new Vector3(), new Vector3(0, -1, 0)];
    const altura = (s: number, u: number) => {
      pista.ponto(s, u, p).y += 3;
      raio.set(p, baixo);
      return raio.intersectObjects(chao, false)[0]?.point.y ?? NaN;
    };
    for (const emenda of [LADEIRAS + 184, LADEIRAS + 368, PARQUE + 26]) {
      for (let u = -7; u <= 7; u += 0.5) expect(Math.abs(altura(emenda - 0.01, u) - altura(emenda + 0.01, u)), `s=${emenda} u=${u}`).toBeLessThan(0.004);
    }
  });

  it('cada pedra do rio deixa um caminho largo ao lado', () => {
    for (const { s, u, raio } of PEDRAS_DO_LEITO) {
      expect(naAgua(s)).toBe(true);
      const maior = pista.meia(s) + Math.abs(u) - raio;
      expect(maior, `pedra em s=${s}`).toBeGreaterThan(CARRO.meiaLargura * 2 * 3);
    }
    // Pela direita dá para passar pelas duas sem trocar de lado.
    const direita = Math.max(...PEDRAS_DO_LEITO.map(p => p.u + p.raio));
    expect(pista.meia(PEDRAS_DO_LEITO[0].s) - direita).toBeGreaterThan(CARRO.meiaLargura * 2 * 3);
    // E quem vem reto pelo meio tem de desviar.
    expect(PEDRAS_DO_LEITO.some(p => Math.abs(p.u) < p.raio)).toBe(true);
  });

  it('a pedra desenhada tem a altura da batida', () => {
    const pedras = erguerRio(pista, criarMateriais(), 1).grupo.getObjectByName('pedras') as Mesh;
    pedras.updateMatrixWorld(true);
    (pedras.material as Material).side = DoubleSide;
    for (const p of PEDRAS_DO_LEITO) {
      const meio = pista.ponto(p.s, p.u, new Vector3());
      const [topo] = new Raycaster(meio.clone().setY(meio.y + 6), new Vector3(0, -1, 0)).intersectObject(pedras, false);
      expect(topo!.point.y - meio.y, `pedra em s=${p.s}`).toBeCloseTo(p.alto, 1);
    }
  });

  it('a estrela do rio nunca fica em cima de uma pedra', () => {
    for (let semente = 1; semente <= 60; semente++) {
      const estrela = sortearEstrelas(pista, semente).find(e => e.y < NIVEL_DO_RIO)!;
      for (const p of PEDRAS_DO_LEITO) {
        const d = pista.ponto(p.s, p.u, new Vector3()).sub(estrela);
        expect(Math.hypot(d.x, d.z), `semente ${semente}`).toBeGreaterThan(p.raio + CARRO.meiaLargura);
      }
    }
  });

  it('a esquina do paredão vira para a direita, como mandam as setas', () => {
    const [chega, sai] = [pista.rumo(ESQUINA.de - 2), pista.rumo(ESQUINA.ate + 2)];
    // Direita de quem chega: (-cos, sen).
    const paraDireita = -Math.sin(sai) * Math.cos(chega) + Math.cos(sai) * Math.sin(chega);
    expect(paraDireita).toBeGreaterThan(0.95);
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
    const lataria = materiaisDoCarro(new Texture(), null, { value: 0.5 });
    for (const nome of ['pintura', 'cromo', 'cores'] as const) {
      const { fragmentShader } = remendar(lataria[nome]);
      expect(fragmentShader).toContain('uniform float claro;');
      expect(fragmentShader).toContain('max(outgoingLight, diffuseColor.rgb * claro');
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

  it('a beirada de baixo da lataria não dobra para cima, onde pegaria o brilho do céu', () => {
    const { json, ler } = abrir('public/modelos/carro/conversivel.glb');
    const corpo = json.nodes.find(n => n.name === 'corpo')!;
    let [certa, dobrada] = [0, 0];
    for (const p of json.meshes[corpo.mesh!]!.primitives) {
      if (json.materials[p.material]!.name !== 'pintura') continue;
      const pontos = ler(p.attributes['POSITION']!).map(q => new Vector3(...q));
      const indices = ler(p.indices).flat();
      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map(k => pontos[indices[i + k]!]!) as [Vector3, Vector3, Vector3];
        if (Math.max(a.y, b.y, c.y) > 0.42) continue;
        const n = b.clone().sub(a).cross(c.clone().sub(a));
        if (n.y > n.length() * 0.3) dobrada += n.length();
        else certa += n.length();
      }
    }
    expect(certa).toBeGreaterThan(0);
    expect(dobrada / certa).toBeLessThan(0.002);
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

describe('carro: colina', () => {
  it('da última curva até o salto, nada do chão tapa o pé das letras', () => {
    const colina = erguerColina(pista, criarMateriais(), 1, []);
    colina.updateMatrixWorld(true);
    const pes = colina.getObjectByName('letreiro')!.userData['pes'] as Vector3[];
    expect(pes).toHaveLength(30);
    const chao = colina.children.filter(o => o.name === 'terra');
    expect(chao.length).toBeGreaterThan(1);
    const raio = new Raycaster();
    const [olho, alvo] = [new Vector3(), new Vector3()];
    const tapados: string[] = [];
    for (let s = MIRANTE - 140; s <= MIRANTE; s += 10) {
      pista.ponto(s, 2.7, olho).y += 2.6;
      pes.forEach((pe, i) => {
        alvo.copy(pe).setY(pe.y + 1).sub(olho);
        raio.far = alvo.length() - 0.5;
        raio.set(olho, alvo.normalize());
        if (raio.intersectObjects(chao, false).length) tapados.push(`${s - MIRANTE}:${i}`);
      });
    }
    expect(tapados).toEqual([]);
  });

  it('a cidade do fim fica inteira acima da terra', () => {
    for (let s = MIRANTE + BAIRRO.de; s < MIRANTE + 400; s += 9) {
      for (let u = s < MIRANTE + 285 ? 15 : -72; u < 200; u += 9) {
        // O morro das letras fica à esquerda, e os paredões do salto entram pela beira da direita.
        if (u > 60 && s < MIRANTE + 200) continue;
        expect(terreno(pista, s, u), `${s - MIRANTE} ${u}`).toBeLessThan(RUA_DA_CIDADE);
      }
    }
  });
});
