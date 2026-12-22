import { type DataTexture, type Material, type Mesh, MeshLambertMaterial, MeshPhongMaterial, ShaderLib, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Ruas } from '../src/fases/libelula/ambiente';
import { escurecer } from '../src/fases/libelula/elenco';
import { materialDaFachada, materialDoAco, SOL } from '../src/fases/libelula/fachadas';
import { Libelula } from '../src/fases/libelula/libelula';
import { corposDo, type Predio, sortearPercurso } from '../src/fases/libelula/percurso';
import { SombraDaCidade } from '../src/fases/libelula/sombra';
import { Trajeto } from '../src/fases/libelula/trajeto';
import { Personagem } from '../src/motor/personagem';

const semPanorama = null as unknown as DataTexture;

function compilar(material: Material, base: keyof typeof ShaderLib): string {
  const programa = { uniforms: {}, vertexShader: ShaderLib[base].vertexShader, fragmentShader: ShaderLib[base].fragmentShader };
  material.onBeforeCompile(programa as never, null as never);
  return programa.fragmentShader;
}

describe('sombra da cidade', () => {
  const t = new Trajeto(1);
  const predio: Predio = { s: 600, u: -40, largura: 40, fundo: 30, altura: 160, forma: 'caixa', estilo: 'faixas', giro: 0, longe: false, sorte: 0.5 };
  const sombra = new SombraDaCidade([predio], t, SOL);
  const centro = t.ponto(predio.s, predio.u, 0, new Vector3());
  /** Altura da sombra a tantos metros do prédio, para longe do sol (ou, negativo, na direção dele). */
  const longeDoSol = (m: number) => {
    const plano = Math.hypot(SOL.x, SOL.z);
    return sombra.em(centro.x - (SOL.x / plano) * m, centro.z - (SOL.z / plano) * m);
  };

  it('cai do lado contrário ao sol, encurta com a distância e acaba', () => {
    expect(longeDoSol(-45)).toBe(0);
    const [perto, longe] = [longeDoSol(30), longeDoSol(50)];
    expect(perto).toBeGreaterThan(longe);
    expect(longe).toBeGreaterThan(0);
    // Desce na inclinação do sol.
    expect((perto - longe) / 20).toBeCloseTo(SOL.y / Math.hypot(SOL.x, SOL.z), 0);
    expect(perto).toBeLessThan(Math.max(...corposDo(predio).map(c => c.y1)));
  });
});

describe('luz nos programas da placa', () => {
  // `replace` que não acha o trecho não avisa: lê o programa pronto.
  const sombra = new SombraDaCidade(sortearPercurso(new Trajeto(1), 1).predios, new Trajeto(1), SOL);

  it.each(['vidro', 'persianas', 'preto'] as const)('a fachada %s usa a sombra da cidade e guarda a textura para soltar no fim', estilo => {
    const m = materialDaFachada(estilo, semPanorama, sombra);
    const f = compilar(m, 'lambert');
    expect(f).toContain('uniform sampler2D sombraDaCidade');
    expect(f).toContain('float claro = solNaCidade(vMundo, nM)');
    expect(m.userData['texturas']).toContain(sombra.textura);
  });

  it('o aço também', () => {
    expect(compilar(materialDoAco(sombra), 'phong')).toContain('float claro = solNaCidade(');
  });

  it('o chão da avenida e dos quarteirões também', () => {
    const chaos: string[] = [];
    new Ruas(new Trajeto(1), sombra).traverse(o => {
      const m = (o as Mesh).material;
      if (m instanceof MeshLambertMaterial && m.customProgramCacheKey() === 'libelula-chao') chaos.push(compilar(m, 'lambert'));
    });
    expect(chaos.length).toBeGreaterThan(1);
    for (const f of chaos) expect(f).toContain('directDiffuse * solNaCidade(vMundo');
  });

  it('a silhueta escurece a casca da libélula e as roupas de quem monta', () => {
    const bicho = new Libelula(semPanorama);
    const cascas: string[] = [];
    bicho.traverse(o => {
      const m = (o as Mesh).material;
      if (m instanceof MeshPhongMaterial) cascas.push(compilar(m, 'phong'));
    });
    expect(cascas.filter(f => f.includes('outgoingLight *= claroDoGrupo')).length).toBeGreaterThan(0);

    const quem = new Personagem('ray');
    const materiais = () => {
      const lista: Material[] = [];
      quem.raiz.traverse(o => {
        const m = (o as Mesh).material;
        if (m) lista.push(...(Array.isArray(m) ? m : [m]));
      });
      return lista;
    };
    const originais = materiais();
    const devolver = escurecer(quem, bicho.claro);
    const copias = materiais();
    let soltas = 0;
    for (const m of new Set(copias)) {
      expect(originais).not.toContain(m);
      expect(compilar(m, 'phong')).toContain('outgoingLight *= claroDoGrupo');
      m.addEventListener('dispose', () => soltas++);
    }
    // O cubo do painel usa os mesmos materiais: no fim da fase eles voltam, e as cópias saem da placa.
    devolver();
    expect(materiais()).toEqual(originais);
    expect(soltas).toBe(new Set(copias).size);
  });
});

describe('fachadas', () => {
  it('na avenida e nos telhados, dois prédios seguidos não têm a mesma fachada', () => {
    const iguais: string[] = [];
    for (let semente = 1; semente <= 20; semente++) {
      const { predios } = sortearPercurso(new Trajeto(semente), semente);
      const frente = (lado: number) => predios.filter(p => !p.longe && Math.sign(p.u) === lado);
      const telhados = predios.filter(p => p.longe && Math.abs(p.u) <= 16);
      for (const fila of [frente(1), frente(-1), telhados]) {
        expect(new Set(fila.map(p => p.estilo)).size).toBeGreaterThan(4);
        fila.forEach((p, i) => {
          // As três torres azuis do clipe são iguais de propósito.
          if (i && p.estilo === fila[i - 1]!.estilo && p.estilo !== 'persianas') iguais.push(`semente ${semente} s ${Math.round(p.s)} ${p.estilo}`);
        });
      }
    }
    expect(iguais).toEqual([]);
  });
});
