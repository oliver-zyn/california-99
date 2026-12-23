import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshPhongMaterial, ShaderLib, Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { distanciaDaBorda } from '../src/motor/california';
import { chaoDaMata, Cidade, PISTAS } from '../src/motor/menus/cidade';
import { alturaDaSubida, CAMPO, SUBIR, texturaDaIlha } from '../src/motor/menus/subida';

const instantes = Array.from({ length: Math.round(SUBIR * 240) + 1 }, (_, i) => i / 240);

describe('câmera da subida', () => {
  it('só sobe, sem tranco de um quadro para o outro', () => {
    const passo = instantes.slice(1).map((t, i) => Math.log(alturaDaSubida(t) / alturaDaSubida(instantes[i]!)));
    expect(Math.min(...passo)).toBeGreaterThan(0);
    for (let i = 1; i < passo.length; i++) expect(Math.abs(passo[i]! - passo[i - 1]!), `${instantes[i]} s`).toBeLessThan(0.0012);
  });

  it('segura mais de um segundo em cima dos viadutos com carros', () => {
    const alto = Math.max(...PISTAS.slice(0, 4).map(p => p.altura));
    const em = instantes.filter(t => alturaDaSubida(t) > alto + 5 && alturaDaSubida(t) < alto + 35);
    expect(em.length / 240).toBeGreaterThan(1.2);
  });

  it('passa pelo vão, longe da beira de toda pista', () => {
    for (const { desvio, largura } of PISTAS) expect(Math.abs(desvio) - largura / 2).toBeGreaterThan(3);
  });
});

function cidadeDeCaixas(): Cidade {
  const carros = new Group();
  for (const tipo of ['sedan', 'cupe', 'compacto', 'perua', 'picape', 'policia', 'conversivel']) {
    for (const parte of ['pintura', 'detalhe']) {
      const malha = new Mesh(new BoxGeometry(1800, 1400, 5000), new MeshPhongMaterial());
      malha.name = `${tipo}_${parte}`;
      carros.add(malha);
    }
  }
  const t = new Texture();
  return new Cidade({ musgo: t, terra: t, pedra: t, samambaia: t, carros });
}

it('cada carro da subida fica na sua pista e longe do da frente', () => {
  const cidade = cidadeDeCaixas();
  for (const tempo of [0, 2, 4]) {
    cidade.andar(tempo);
    const lugares: Vector3[] = [];
    const m = new Matrix4();
    for (const o of cidade.children) {
      if (!(o instanceof InstancedMesh) || !o.castShadow || !(o.geometry instanceof BoxGeometry)) continue;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        lugares.push(new Vector3().setFromMatrixPosition(m));
      }
    }
    expect(lugares.length).toBeGreaterThan(120);
    for (const p of lugares) {
      const pista = PISTAS.find(({ altura, angulo, desvio, largura }) =>
        Math.abs(p.y - altura) < 0.1 && Math.abs(p.x * Math.cos(angulo) - p.z * Math.sin(angulo) - desvio) < largura / 2 - 1);
      expect(pista, `${p.toArray()}`).toBeDefined();
      for (const q of lugares) if (q !== p && Math.abs(q.y - p.y) < 1 && q.distanceTo(p) < 5) expect(q.distanceTo(p)).toBeGreaterThan(2.5);
    }
  }
});

it('o conversível é um só e passa no quadro antes de a câmera subir acima da ponte', () => {
  const cidade = cidadeDeCaixas();
  const [malha, outra] = cidade.children.filter(o => o instanceof InstancedMesh && o.name.startsWith('conversivel')) as InstancedMesh[];
  expect([malha!.count, outra!.count]).toEqual([1, 1]);
  const m = new Matrix4();
  for (const t of [1.85, 2, 2.15]) {
    cidade.andar(t);
    malha!.getMatrixAt(0, m);
    const p = new Vector3().setFromMatrixPosition(m);
    // Metade do que a câmera alcança na altura da pista, na tela mais estreita (4:3), com sobra para o meio carro.
    const alcance = (alturaDaSubida(t) - p.y) * Math.tan((CAMPO * Math.PI) / 360);
    expect(Math.hypot(p.x, p.z), `${t} s`).toBeLessThan(alcance);
  }
});

it('o chão da mata mistura musgo, terra e a luz do canto', () => {
  const p = { uniforms: {} as Record<string, unknown>, vertexShader: ShaderLib.phong.vertexShader, fragmentShader: ShaderLib.phong.fragmentShader };
  chaoDaMata({ musgo: new Texture(), terra: new Texture() }).onBeforeCompile(p as never, null as never);
  expect(p.vertexShader).toContain('vChao = position.xy;');
  expect(p.fragmentShader).toContain('float luzDoChao(');
  expect(p.fragmentShader).toContain('* luzDoChao(vChao, acaso.g)');
  expect(Object.keys(p.uniforms)).toEqual(['terra', 'mancha']);
});

describe('ilha da Califórnia', () => {
  const LADO = 256;
  const { data } = texturaDaIlha(LADO).image as { data: Uint8Array };
  const pontos = Array.from({ length: LADO * LADO }, (_, k) => {
    const [x, y] = [((k % LADO) / LADO) * 2.9 - 1.45, (Math.floor(k / LADO) / LADO) * 2.9 - 1.45];
    return { d: distanciaDaBorda(x, y), x, y, r: data[k * 4]!, g: data[k * 4 + 1]!, b: data[k * 4 + 2]! };
  });

  it('tem relevo: vale escuro e crista clara', () => {
    const terra = pontos.filter(p => p.d > 0.08).map(p => p.g).sort((a, b) => a - b);
    expect(terra[Math.floor(terra.length * 0.9)]! / Math.max(1, terra[Math.floor(terra.length * 0.1)]!)).toBeGreaterThan(2.5);
  });

  it('o contorno na água não acompanha a costa', () => {
    // À mesma distância da costa há trecho aceso e trecho apagado, em toda a faixa das correntes.
    for (const longe of [0.14, 0.2, 0.26]) {
      const faixa = pontos.filter(p => Math.abs(-p.d - longe) < 0.012).map(p => p.b);
      const media = faixa.reduce((a, b) => a + b, 0) / faixa.length;
      const desvio = Math.sqrt(faixa.reduce((a, b) => a + (b - media) ** 2, 0) / faixa.length);
      expect(desvio, `a ${longe}`).toBeGreaterThan(9);
    }
  });
});
