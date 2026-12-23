import { InstancedMesh, type Material, Matrix4, Mesh, type MeshPhongMaterial, PointLight, Quaternion, ShaderLib, Vector2, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { Campo } from '../src/fases/flores/campo';
import { DIRIGIVEL, livre, PLANOS, sortearCeu, TOPO } from '../src/fases/flores/ceu';
import { caminho, FIM, LIMITES, SOSSEGO, sortearMata } from '../src/fases/flores/mata';
import { Petalas } from '../src/fases/flores/petalas';
import { criarCanteiro, pontoDaPetala, pontoDaSolta } from '../src/fases/flores/planta';
import { PASSO } from '../src/motor/laco';
import type { Radar } from '../src/motor/painel/instrumentos';
import { Placar } from '../src/motor/placar';
import { Sorteio } from '../src/motor/sorteio';
import { correr, type Partida } from './robo';

const SEMENTES = Array.from({ length: 40 }, (_, i) => i + 1);

/** Comando que leva o personagem direto a um ponto da mata, com a câmera atrás dele. */
function rumoA({ personagem, instrumento }: Partida, alvo: { x: number; z: number }) {
  const { x, z } = personagem.raiz.position;
  const [dx, dz] = [alvo.x - x, alvo.z - z];
  const d = Math.hypot(dx, dz) || 1;
  const olha = (-(instrumento as Radar).rumo * Math.PI) / 180;
  const [s, c] = [Math.sin(olha), Math.cos(olha)];
  return { x: (-dx * c + dz * s) / d, y: (dx * s + dz * c) / d };
}

it('sempre há por onde passar entre os troncos, até a última estrela', () => {
  for (const semente of SEMENTES) {
    const arvores = sortearMata(semente).arvores.filter(a => !a.broto);
    for (let z = 0; z <= FIM; z += 0.5) {
      const x = caminho(z, semente);
      const folga = Math.min(...arvores.map(a => Math.hypot(a.x - x, a.z - z) - a.raio));
      expect(folga).toBeGreaterThan(0.8);
    }
  }
});

it('nenhum dirigível, avião ou bando nasce no caminho livre do céu', () => {
  const p = new Vector2();
  for (const semente of SEMENTES) {
    const { perigos } = sortearCeu(semente);
    expect(new Set(perigos.map(o => o.tipo)).size).toBe(4);
    expect(perigos.filter(o => o.tipo === 'dirigivel')).toHaveLength(1);
    for (const o of perigos) {
      livre(o.y, semente, p);
      // Distância até o eixo, para o lado: é onde o dirigível é fino.
      const lado = Math.abs((p.x - o.x) * Math.cos(o.rumo) - (p.y - o.z) * Math.sin(o.rumo));
      if (o.tipo === 'dirigivel') expect(lado).toBeGreaterThan(DIRIGIVEL.raio + 1);
      else expect(Math.hypot(p.x - o.x, p.y - o.z)).toBeGreaterThan(6);
    }
  }
});

it('broto e espinheiro sempre deixam um lado livre no caminho', () => {
  for (const semente of SEMENTES) {
    const { arvores, espinheiros } = sortearMata(semente);
    const brotos = arvores.filter(a => a.broto);
    expect(brotos.length).toBeGreaterThanOrEqual(3);
    expect(espinheiros.length).toBeGreaterThanOrEqual(3);
    for (const o of [...brotos, ...espinheiros]) {
      const doMeio = o.x - caminho(o.z, semente);
      // Do lado oposto cabe o corpo, com folga, antes do primeiro tronco.
      const x = caminho(o.z, semente) - Math.sign(doMeio) * 1.6;
      expect(Math.abs(x - o.x) - o.raio).toBeGreaterThan(0.6);
      const fixas = arvores.filter(a => !a.broto).map(a => Math.hypot(a.x - x, a.z - o.z) - a.raio);
      expect(Math.min(...fixas)).toBeGreaterThan(0.4);
    }
  }
});

it('nenhuma estrela da mata chama o jogador para cima de um perigo', () => {
  for (const semente of SEMENTES) {
    const { arvores, espinheiros, estrelas } = sortearMata(semente);
    for (const e of estrelas) {
      for (const o of [...arvores.filter(a => a.broto), ...espinheiros]) expect(Math.hypot(o.x - e.x, o.z - e.z) - o.raio).toBeGreaterThan(0.75);
    }
  }
});

it('a câmera só sai das costas onde não há perigo por perto', () => {
  for (const semente of SEMENTES) {
    const { perigos } = sortearCeu(semente);
    // Um segundo de aviso até no mergulho mais rápido, também para o primeiro perigo da queda.
    for (const { y } of perigos) {
      expect(TOPO - y).toBeGreaterThan(62);
      for (const { de, ate } of Object.values(PLANOS)) expect(y < ate - 46 || y > de).toBe(true);
    }
    const { arvores, espinheiros } = sortearMata(semente);
    for (const { z } of [...arvores.filter(a => a.broto), ...espinheiros]) {
      expect(z).toBeGreaterThan(30);
      expect(z < SOSSEGO.de - 3 || z > SOSSEGO.ate + 12).toBe(true);
    }
  }
});

it('dura o combinado', async () => {
  const { fim, segundos, placar } = await correr('flores', 3);
  expect(fim).toBe('concluir');
  // Sem os três segundos da abertura filmada.
  expect(segundos).toBeGreaterThan(42);
  expect(segundos).toBeLessThan(70);
  expect(placar.estrelas).toBeGreaterThanOrEqual(3);
}, 60_000);

it('comando à toa não tira ninguém do mapa nem põe dentro de um tronco', async () => {
  const s = new Sorteio(5);
  const { arvores } = sortearMata(2);
  let comando = {};
  const { trilha } = await correr('flores', 2, (passo, { fase }) => {
    if (passo > 60 * 75) return fase.piloto();
    if (passo % 40 === 0) comando = { x: s.entre(-1, 1), y: s.entre(-0.4, 1), pular: s.chance(0.3), especial: s.chance(0.4) };
    return comando;
  });
  const fora = trilha.filter(p => (p.y > 20 ? Math.hypot(p.x, p.z) > 45 : !(Math.abs(p.x) < LIMITES.x + 1 && p.z > LIMITES.z0 - 1 && p.z < LIMITES.z1 + 1 && p.y > -1)));
  const dentro = trilha.filter(p => p.y === 0 && arvores.filter(a => !a.broto).some(a => Math.hypot(a.x - p.x, a.z - p.z) < a.raio + 0.2));
  expect(fora).toEqual([]);
  expect(dentro).toEqual([]);
}, 60_000);

it('quem não desvia se machuca na queda, mas sempre chega ao campo', async () => {
  for (const semente of [1, 2, 3]) {
    const { fim, placar } = await correr('flores', semente, (passo, { fase }) => (passo < 60 * 18 ? {} : fase.piloto()));
    expect(fim).toBe('concluir');
    // Quem não encosta em nada chega à estrela já recuperado do pouso.
    expect(placar.vida).toBeLessThan(0.9);
  }
}, 60_000);

it('sem vida, a queda acaba o jogo', async () => {
  const placar = new Placar();
  placar.vida = 0.05;
  const { fim, segundos } = await correr('flores', 3, () => ({}), { placar });
  expect(fim).toBe('falhar');
  expect(placar.vida).toBe(0);
  expect(segundos).toBeLessThan(40);
}, 60_000);

it('o pouso cansa, mas não acaba com quem está quase sem vida', async () => {
  const placar = new Placar();
  let noChao = 0;
  let floriu = 0;
  const { fim } = await correr('flores', 1, (passo, { fase, cena, personagem }) => {
    const { y } = personagem.raiz.position;
    if (y > 110) placar.vida = 0.1;
    if (!noChao && passo > 60 && y === 0) {
      noChao = placar.vida;
      floriu = (cena.children.find(o => o instanceof Campo) as Campo).uniformes.florada.value;
    }
    return fase.piloto();
  }, { placar });
  expect(noChao).toBeCloseTo(0.1);
  expect(floriu).toBe(1);
  expect(fim).toBe('concluir');
}, 60_000);

it('o espinheiro derruba e tira vida', async () => {
  const placar = new Placar();
  const [espinho] = sortearMata(1).espinheiros;
  let perda = 0;
  let antes = 1;
  await correr('flores', 1, (_, { fase, personagem }) => {
    const { x, y, z } = personagem.raiz.position;
    if (y === 0 && z > 5 && antes - placar.vida > 0.01) {
      perda = antes - placar.vida;
      placar.tempo = 0;
    }
    antes = placar.vida;
    if (y > 0 || z > espinho!.z) return fase.piloto();
    const d = Math.hypot(espinho!.x - x, espinho!.z - z);
    return { x: (x - espinho!.x) / d, y: (espinho!.z - z) / d };
  }, { placar });
  expect(perda).toBeCloseTo(0.08, 1);
}, 60_000);

it('quem pula na última estrela cai no chão antes do fim', async () => {
  const { ultima } = sortearMata(1);
  const { fim, trilha } = await correr('flores', 1, (_, { fase, personagem }) => {
    const { x, z } = personagem.raiz.position;
    const falta = Math.hypot(ultima.x - x, ultima.z - z);
    return falta > 1.8 && falta < 4.5 ? { ...fase.piloto(), pular: true } : fase.piloto();
  });
  expect(fim).toBe('concluir');
  expect(Math.max(...trilha.slice(-30).map(p => p.y))).toBeGreaterThan(0.3);
  expect(trilha.at(-1)!.y).toBe(0);
}, 60_000);

/** Leva o robô até perto do primeiro broto e entrega o comando a `perto`, que sabe há quantos passos o chão avisou. */
async function noBroto(semente: number, perto: (partida: Partida, avisou: number, falta: number) => object) {
  const { arvores } = sortearMata(semente);
  const broto = arvores.filter(a => a.broto).sort((a, b) => a.z - b.z)[0]!;
  const placar = new Placar();
  let avisou = -1;
  let antes = 1;
  const visto = { perda: 0, passos: -1, chegou: 99 };
  await correr('flores', semente, (_, partida) => {
    const { x, y, z } = partida.personagem.raiz.position;
    if (y > 0 || z < broto.z - 11 || visto.passos >= 0) {
      antes = placar.vida;
      return partida.fase.piloto();
    }
    const falta = Math.hypot(broto.x - x, broto.z - z);
    // O radar mostra o broto no instante em que o chão começa a estufar.
    const { contatos } = partida.instrumento as Radar;
    if (avisou < 0) avisou = contatos.some(c => Math.abs(c.raio - broto.raio * 1.6) < 1e-6 && Math.abs(Math.hypot(c.x, c.z) - falta) < 0.3) ? 0 : -1;
    else avisou++;
    if (avisou >= 0) visto.chegou = Math.min(visto.chegou, avisou < 34 ? falta : 99);
    if (antes - placar.vida > 0.05 || avisou > 90) {
      Object.assign(visto, { perda: antes - placar.vida, passos: avisou });
      placar.tempo = 0;
    }
    antes = placar.vida;
    return perto(partida, avisou, falta);
  }, { placar });
  return { ...visto, broto };
}

it('o broto avisa antes de furar e derruba quem segue reto, andando ou em disparada', async () => {
  for (const [semente, especial] of [[1, true], [2, false], [3, true]] as const) {
    const alvo = sortearMata(semente).arvores.filter(a => a.broto).sort((a, b) => a.z - b.z)[0]!;
    const { perda, passos } = await noBroto(semente, p => ({ ...rumoA(p, alvo), especial }));
    expect(perda).toBeCloseTo(0.1, 1);
    expect(passos).toBeGreaterThanOrEqual(36);
  }
}, 60_000);

it('quem desvia um terço de segundo depois do aviso passa ileso pelo broto', async () => {
  for (const semente of [1, 2, 3]) {
    const alvo = sortearMata(semente).arvores.filter(a => a.broto).sort((a, b) => a.z - b.z)[0]!;
    const lado = -Math.sign(alvo.x - caminho(alvo.z, semente));
    const { perda } = await noBroto(semente, (p, avisou) => ({ ...rumoA(p, avisou > 20 ? { x: alvo.x + lado * 3, z: alvo.z } : alvo), especial: true }));
    expect(perda).toBeLessThan(0.01);
  }
}, 60_000);

it('antes de furar, o broto não segura ninguém', async () => {
  const alvo = sortearMata(1).arvores.filter(a => a.broto).sort((a, b) => a.z - b.z)[0]!;
  const { chegou } = await noBroto(1, (p, avisou) => {
    const { x, y } = rumoA(p, alvo);
    return avisou < 0 ? { x: x * 0.3, y: y * 0.3 } : { x, y, especial: true };
  });
  expect(chegou).toBeLessThan(0.45);
}, 60_000);

it('pular encurta o tombo', async () => {
  const comeca = async (pular: boolean) => {
    const placar = new Placar();
    let caiu = 0;
    let andou = 0;
    await correr('flores', 1, (passo, { fase, personagem }) => {
      const { y, z } = personagem.raiz.position;
      if (!caiu && passo > 60 && y <= 0) caiu = passo;
      if (caiu && !andou && z > 1) {
        andou = passo;
        placar.tempo = 0;
      }
      return caiu ? { y: 1, pular: pular && passo - caiu > 30 } : fase.piloto();
    }, { placar });
    return andou - caiu;
  };
  expect(await comeca(false) - (await comeca(true))).toBeGreaterThan(90);
}, 60_000);

it('de frente para ele, direita ainda é a direita da tela', async () => {
  const placar = new Placar();
  let parado = 0;
  let de = 0;
  let ate = 0;
  await correr('flores', 7, (passo, { fase, personagem }) => {
    const { x, y, z } = personagem.raiz.position;
    if (y > 0 || passo < 60) return fase.piloto();
    if (z < 0.6) {
      de = x;
      return { y: 1 };
    }
    if (++parado > 60) {
      ate = x;
      placar.tempo = 0;
    }
    return { x: 1, y: 0.3 };
  }, { placar });
  // A câmera está na frente, olhando para trás: a direita dela é o lado de x crescente.
  expect(ate - de).toBeGreaterThan(0.5);
}, 60_000);

it('desmaiar na mata não abre os braços de um quadro para o outro', async () => {
  const placar = new Placar();
  const espinho = sortearMata(1).espinheiros[0]!;
  let morreu = 0;
  let salto = 0;
  let antes: Quaternion | undefined;
  await correr('flores', 1, (_, partida) => {
    const { fase, personagem } = partida;
    const { y, z } = personagem.raiz.position;
    if (y > 0 || z < 5) return fase.piloto();
    if (placar.vida > 0) placar.vida = 0.05;
    else morreu++;
    fase.desenhar(1, 1 / 60);
    const agora = personagem.osso('braco_E')!.quaternion.clone();
    if (morreu === 1) salto = antes!.angleTo(agora);
    antes = agora;
    return morreu ? {} : rumoA(partida, espinho);
  }, { placar });
  expect(morreu).toBeGreaterThan(0);
  expect(salto).toBeLessThan(0.2);
}, 60_000);

it('desmaiar no céu não pinta o campo de laranja de uma vez', async () => {
  const placar = new Placar();
  const valores: number[] = [];
  const { fim } = await correr('flores', 2, (_, { fase, cena, personagem }) => {
    placar.vida = personagem.raiz.position.y > 300 ? 1 : Math.min(placar.vida, 0.01);
    fase.desenhar(1, 0);
    if (personagem.raiz.position.y < 300) valores.push((cena.children.find(o => o instanceof Campo) as Campo).uniformes.florada.value);
    return {};
  }, { placar });
  expect(fim).toBe('falhar');
  expect(valores.length).toBeGreaterThan(20);
  expect(Math.max(...valores.slice(1).map((v, i) => v - valores[i]!))).toBeLessThan(0.1);
}, 60_000);

it('a pétala da papoula é lisa: uma barriga só de um lado ao outro, e a ponta redonda', () => {
  const us = Array.from({ length: 41 }, (_, i) => i / 20 - 1);
  for (const abre of [0, 0.35, 0.7, 1]) {
    for (const acaso of [0, 1.5, 3, 4.5]) {
      const petala = { raio: 1, alto: 1.7, abre, meio: 0, dentro: false, acaso };
      for (const v of [0.5, 0.8, 1]) {
        const raios = us.map(u => { const { p } = pontoDaPetala(petala, u, v); return Math.hypot(p[0], p[2]); });
        const cristas = raios.filter((r, i) => i > 0 && i < 40 && r > raios[i - 1]! && r > raios[i + 1]!).length;
        expect(cristas, `abre ${abre} v ${v}`).toBeLessThanOrEqual(1);
      }
      const altura = (u: number) => pontoDaPetala(petala, u, 1).p[1];
      expect(altura(0)).toBeGreaterThan(Math.max(altura(-1), altura(1)) * 1.2);
    }
  }
});

it('a pétala caída é curva e afina na ponta', () => {
  const largura = (v: number) => pontoDaSolta(1, 1.2, 1, v).p[0] * 2;
  expect(pontoDaSolta(1, 1.2, 1, 0.6).p[1] - pontoDaSolta(1, 1.2, 0, 0.6).p[1]).toBeGreaterThan(0.2);
  expect(largura(0)).toBeLessThan(largura(0.8) * 0.75);
  expect(pontoDaSolta(1, 1.2, 1, 1).p[2]).toBeLessThan(pontoDaSolta(1, 1.2, 0, 1).p[2] - 0.5);
});

it('o canteiro não passa dos triângulos que a placa aguenta', () => {
  [124_000, 16_500, 4_400].forEach((limite, detalhe) => {
    for (const semente of [1, 2]) expect(criarCanteiro(semente, 4, detalhe as 0 | 1 | 2).index!.count / 3).toBeLessThan(limite);
  });
});

it('todo trecho do three.js que o campo troca foi trocado de verdade', () => {
  const malhas = new Campo().children as Mesh[];
  const pronto = (m: Material) => {
    const p = { uniforms: {}, vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader };
    m.onBeforeCompile(p as never, null as never);
    return p;
  };
  const planta = pronto(malhas.find(m => m instanceof InstancedMesh)!.material as Material);
  // A menos de meio metro da lente não há flor; longe da clareira, sobram poucas.
  expect(planta.vertexShader).toContain('float naLente = smoothstep(0.5,');
  expect(planta.vertexShader).toContain('float falta = rala(pe);');
  for (const trecho of ['diffuseColor.rgb *= vSombra;', 'vPetala * (', 'nonPerturbedNormal = normal;']) expect(planta.fragmentShader).toContain(trecho);
  const chao = pronto(malhas.find(m => !(m instanceof InstancedMesh))!.material as Material);
  expect(chao.vertexShader).toContain('vChao = ');
  expect(chao.fragmentShader).toContain('(1.0 - rala(vChao))');
});

it('pétala no ar some antes de tapar a lente', () => {
  const petalas = new Petalas(2);
  petalas.emitir(new Vector3(0, 0, 0.3), new Vector3(), 5);
  petalas.emitir(new Vector3(0, 0, 3), new Vector3(), 5);
  petalas.atualizar(1e-4, 0, new Vector3());
  const tamanho = (i: number) => {
    const m = new Matrix4();
    petalas.getMatrixAt(i, m);
    return m.getMaxScaleOnAxis();
  };
  expect(tamanho(0)).toBeLessThan(0.01);
  expect(tamanho(1)).toBeCloseTo(1, 1);
});

it('as pétalas no ar somem perto da lente contando de onde ela está agora, também no quadro do corte', async () => {
  let olho = new Vector3();
  const { atualizar } = Petalas.prototype;
  const espia = vi.spyOn(Petalas.prototype, 'atualizar').mockImplementation(function (this: Petalas, dt, breu, de) {
    olho = de.clone();
    atualizar.call(this, dt, breu, de);
  });
  await correr('flores', 1, (_, { fase, camera }) => {
    fase.desenhar(1, PASSO);
    expect(olho.distanceTo(camera.three.position)).toBe(0);
    return fase.piloto();
  });
  expect(espia).toHaveBeenCalled();
  espia.mockRestore();
}, 60_000);

it.each([1, 2, 3])('a última estrela tem o tamanho da cabeça, ilumina só em volta e não fica atrás dele, na semente %i', async semente => {
  const { ultima } = sortearMata(semente);
  const lugar = new Vector3(ultima.x, ultima.altura, ultima.z);
  let noFim = 0;
  let perto = 9;
  let vistos = 0;
  await correr('flores', semente, (_, partida) => {
    const { cena, camera, personagem, fase, placar } = partida;
    // Os 1250 pontos dela só vêm no fim.
    const { x, z } = personagem.raiz.position;
    if (Math.hypot(x - ultima.x, z - ultima.z) < 1.75) noFim++;
    if (noFim < 75) return fase.piloto();
    if (!vistos++) {
      const [estrela] = cena.children.filter(o => o instanceof Mesh && o.position.distanceTo(lugar) < 0.01) as Mesh[];
      estrela!.geometry.computeBoundingBox();
      const { min, max } = estrela!.geometry.boundingBox!;
      expect((max.y - min.y) * estrela!.scale.y).toBeLessThan(0.4);
      const luz = cena.children.find(o => o instanceof PointLight && o.position.distanceTo(lugar) < 0.01) as PointLight;
      expect(luz.distance).toBeLessThanOrEqual(3);
      expect((estrela!.material as MeshPhongMaterial).specular.getHex()).toBe(0);
      expect(placar.pontos).toBeGreaterThan(0);
    }
    camera.three.updateMatrixWorld();
    const naTela = (p: Vector3) => p.clone().project(camera.three);
    const [e, c] = [naTela(lugar), naTela(personagem.posicaoDoOsso('cabeca'))];
    perto = Math.min(perto, Math.hypot((e.x - c.x) * (4 / 3), e.y - c.y));
    return fase.piloto();
  });
  expect(vistos).toBeGreaterThan(20);
  // Meia cabeça mais meia estrela.
  expect(perto).toBeGreaterThan(0.22);
}, 60_000);
