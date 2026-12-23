import { Euler, Group, type Material, Mesh, Object3D, Quaternion, ShaderLib, Sprite, Texture, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Alto } from '../src/fases/floresta/alto';
import { Perseguidora } from '../src/fases/floresta/camera';
import { CAIXA, VIGA } from '../src/fases/floresta/carrinho';
import { Cenario } from '../src/fases/floresta/cenario';
import { Escalada, type Queda, TOPO, raioDaGigante } from '../src/fases/floresta/escalada';
import { fecharDedos } from '../src/fases/floresta/gente';
import { BOCA, CERCO, LONGE, MORRO, Mapa } from '../src/fases/floresta/mapa';
import { type Texturas, comum, material, materialDeFolha, materialDeGalho, materialDoChao } from '../src/fases/floresta/materiais';
import { criarCarrinho } from '../src/fases/floresta/mina';
import { NO_CARRINHO, VISTA, planoDaMina } from '../src/fases/floresta/planos';
import { Poses } from '../src/fases/floresta/poses';
import { CameraJogo } from '../src/motor/camera';
import type { Comandos } from '../src/motor/entrada';
import { PASSO } from '../src/motor/laco';
import { Personagem } from '../src/motor/personagem';
import { Placar } from '../src/motor/placar';
import { Sorteio } from '../src/motor/sorteio';
import { type Partida, correr, vigiarTremida } from './robo';

afterEach(() => void vi.restoreAllMocks());

/** O que a fase mostrou no último desenho, sem o tremor da câmera. */
function espiar() {
  const visto = { momento: '', camera: new Vector3(), corpo: new Vector3(), s: 0, viga: 9, trilho: new Mapa(1).trilho, cenario: null as Cenario | null };
  const { mirar } = CameraJogo.prototype;
  vi.spyOn(CameraJogo.prototype, 'mirar').mockImplementation(function (this: CameraJogo, ...a) {
    mirar.apply(this, a);
    visto.camera.copy(this.posicao);
  });
  const { desenhar } = Cenario.prototype;
  vi.spyOn(Cenario.prototype, 'desenhar').mockImplementation(function (this: Cenario, ...a) {
    desenhar.apply(this, a);
    visto.corpo.copy(a[3]);
    const { proximo } = a[5].carrinho;
    Object.assign(visto, { momento: a[4], viga: proximo?.tipo === 'viga' ? proximo.falta : 9, s: a[5].carrinho.s, trilho: this.mapa.trilho, cenario: this });
  });
  return visto;
}

/** Pilota desenhando a cada passo, sem o quadro extra do robô, que apressaria o que só anda no desenho. */
const aCadaPasso = (olhar: (partida: Partida, n: number) => Partial<Comandos> | void) => {
  let desenhar: Partida['fase']['desenhar'] | undefined;
  return (n: number, partida: Partida) => {
    const { fase } = partida;
    if (!desenhar) {
      desenhar = fase.desenhar.bind(fase);
      fase.desenhar = () => undefined;
    }
    desenhar(1, PASSO);
    return { ...fase.piloto(), ...olhar(partida, n) };
  };
};

describe('floresta: câmera e corpo na mina', () => {
  it.each([1, 2, 3])('pulando em qualquer plano a câmera fica abaixo do teto, na semente %i', async semente => {
    const visto = espiar();
    const planos = new Set<string>();
    await correr('floresta', semente, aCadaPasso((_, n) => {
      if (visto.momento !== 'mina') return;
      const { trilho, s, camera } = visto;
      const plano = planoDaMina(trilho, s);
      const noSalao = Math.abs(s - trilho.vao - 8) < 26;
      const atras = plano === 'dentro' || plano === 'rente' ? NO_CARRINHO[plano].de[2] : -3;
      const alto = camera.y - trilho.em(s + atras, 1).posicao.y;
      const noRamo = s > trilho.bifurca - 4 && s < trilho.junta + 4;
      if (plano in NO_CARRINHO) {
        planos.add(plano);
        // As escoras começam a 2,64 m do trilho.
        expect(alto, `${plano} em s=${s.toFixed(1)}`).toBeLessThan(2.6);
        return { pular: n % 2 === 0 };
      }
      if (!noSalao && !noRamo) expect(alto, `${plano} em s=${s.toFixed(1)}`).toBeLessThan(3.25);
    }));
    expect([...planos].sort()).toEqual(['dentro', 'rente']);
  });

  it.each(['inteira', 'capotando'])('nada treme nem salta de um passo para o outro, na fase %s', async como => {
    const vigia = vigiarTremida();
    let solto = 0;
    const { fim } = await correr('floresta', 1, (_, partida) => {
      vigia.olhar(partida);
      const { z, y } = partida.personagem.raiz.position;
      if (como === 'capotando' && z > BOCA && y < -2 && solto < 150) return void solto++, {};
      return partida.fase.piloto();
    });
    expect(fim).toBe('concluir');
    expect(vigia.tremidas).toBe(0);
  });

  it.each([1, 2, 3])('as mãos ficam na borda do carrinho e a tábua de trás não o esconde, na semente %i', async semente => {
    const visto = espiar();
    let olhados = 0;
    await correr('floresta', semente, aCadaPasso(({ personagem }) => {
      if (visto.momento !== 'mina') return;
      olhados++;
      // Agachado, a cabeça passa por baixo da viga.
      if (visto.viga < 0.3) expect(personagem.posicaoDoOsso('cabeca').y - visto.trilho.em(visto.s, 1).posicao.y, `s=${visto.s.toFixed(1)}`).toBeLessThan(VIGA - 0.12);
      const carrinho = visto.cenario!.raiz.getObjectByName('carrinho')!;
      carrinho.updateMatrixWorld();
      for (const [lado, sinal] of [['E', 1], ['D', -1]] as const) {
        const mao = carrinho.worldToLocal(personagem.posicaoDoOsso(`encaixe_mao_${lado}`));
        const fora = Math.hypot(mao.x - sinal * (CAIXA.largura / 2 + CAIXA.abre), mao.y - CAIXA.piso - CAIXA.altura);
        expect(fora, `mão ${lado} em s=${visto.s.toFixed(1)}`).toBeLessThan(0.1);
      }
      if (planoDaMina(visto.trilho, visto.s) in NO_CARRINHO) return;
      // A linha da câmera até a nuca passa por cima da borda de trás: o osso fica 10 cm abaixo dela.
      const [olho, nuca] = [carrinho.worldToLocal(visto.camera.clone()), carrinho.worldToLocal(personagem.posicaoDoOsso('cabeca'))];
      const atras = -CAIXA.comprimento / 2 - CAIXA.abre;
      if (olho.z > atras || nuca.y < CAIXA.piso + 1.3) return;
      nuca.y += 0.1;
      const y = olho.y + ((nuca.y - olho.y) * (atras - olho.z)) / (nuca.z - olho.z);
      expect(y, `s=${visto.s.toFixed(1)}`).toBeGreaterThan(CAIXA.piso + CAIXA.altura - 0.08);
    }));
    expect(olhados).toBeGreaterThan(600);
  });

  it('a viga some antes de encostar na lente, e a madeira da mina não vira pontinhos', async () => {
    const visto = espiar();
    let sumiu = 0;
    await correr('floresta', 1, aCadaPasso(({ camera }) => {
      if (visto.momento !== 'mina') return;
      const mina = visto.cenario!.raiz.getObjectByName('mina') as Group;
      const vigas = mina.children.filter(o => o instanceof Mesh && (o.material as Material).transparent && o.name === 'viga') as Mesh[];
      expect(vigas.length).toBeGreaterThan(1);
      for (const viga of vigas) {
        viga.geometry.computeBoundingBox();
        const meio = viga.geometry.boundingBox!.getCenter(new Vector3());
        const adiante = meio.sub(camera.three.position).setY(0).dot(camera.three.getWorldDirection(new Vector3()).setY(0).normalize());
        if (adiante > 1.8 || adiante < -5) continue;
        expect(viga.visible).toBe(false);
        sumiu++;
      }
      for (const o of mina.children) if (o instanceof Mesh && 'normalScale' in o.material) expect(o.material.customProgramCacheKey().split(' ')[5]).toBe('undefined');
    }));
    expect(sumiu).toBeGreaterThan(5);
  });

  it.each([1, 2, 3])('no fim da linha o carrinho sai para o lado e não tapa quem voa, na semente %i', async semente => {
    const visto = espiar();
    let voo = 0;
    await correr('floresta', semente, aCadaPasso(({ personagem }) => {
      // Nos primeiros instantes ele ainda está saindo de dentro da caixa.
      if (visto.momento !== 'voo' || ++voo < 16) return;
      const carrinho = visto.cenario!.raiz.getObjectByName('carrinho')!;
      carrinho.updateMatrixWorld();
      const [olho, peito] = [carrinho.worldToLocal(visto.camera.clone()), carrinho.worldToLocal(personagem.posicaoDoOsso('peito'))];
      const p = new Vector3();
      for (let k = 0; k <= 40; k++) {
        p.lerpVectors(olho, peito, k / 40);
        const dentro = Math.abs(p.x) < CAIXA.largura / 2 && Math.abs(p.z) < CAIXA.comprimento / 2 && p.y > CAIXA.piso && p.y < CAIXA.piso + CAIXA.altura;
        expect(dentro, `aos ${voo} passos`).toBe(false);
      }
    }));
    expect(voo).toBeGreaterThan(60);
  });

  it.each([1, 2, 3])('ao subir no carrinho e ao sair voando a câmera desliza, sem soluço, na semente %i', async semente => {
    const visto = espiar();
    const trocas = new Set<string>();
    // Sem o tremor do solavanco, que é de propósito.
    let antes = { momento: '', camera: NaN };
    await correr('floresta', semente, aCadaPasso(({ camera, personagem }) => {
      const agora = { momento: visto.momento, camera: camera.posicao.y - personagem.raiz.position.y };
      if (agora.momento !== antes.momento && (agora.momento === 'embarque' || agora.momento === 'voo')) {
        trocas.add(agora.momento);
        expect(Math.abs(agora.camera - antes.camera), agora.momento).toBeLessThan(0.07);
      }
      antes = agora;
    }));
    expect([...trocas].sort()).toEqual(['embarque', 'voo']);
  });

  it.each([1, 4])('na subida as duas mãos ficam na casca, por mais que o tronco afine, na semente %i', async semente => {
    const visto = espiar();
    const maos: { folga: number; h: number }[] = [];
    let passos = 0;
    await correr('floresta', semente, aCadaPasso(({ personagem }) => {
      // O primeiro segundo é o salto até o tronco.
      if (visto.momento !== 'escalada' || passos++ < 60) return;
      const { mapa } = visto.cenario!;
      const { gigante } = mapa;
      for (const lado of ['E', 'D']) {
        const mao = personagem.posicaoDoOsso(`encaixe_mao_${lado}`);
        const h = mao.y - mapa.altura(gigante.x, gigante.z);
        maos.push({ folga: Math.hypot(mao.x - gigante.x, mao.z - gigante.z) - raioDaGigante(h), h });
      }
    }));
    expect(maos.length).toBeGreaterThan(600);
    expect(Math.max(...maos.map(m => m.h))).toBeGreaterThan(TOPO);
    expect(Math.min(...maos.map(m => m.folga))).toBeGreaterThan(-0.01);
    expect(Math.max(...maos.map(m => m.folga))).toBeLessThan(0.08);
  }, 60_000);

  it('no topo a palma encosta na casca, sem entrar no tronco', async () => {
    const visto = espiar();
    let olhados = 0;
    await correr('floresta', 1, aCadaPasso(({ personagem }) => {
      if (visto.momento !== 'topo') return;
      olhados++;
      const { mapa } = visto.cenario!;
      const { gigante } = mapa;
      const mao = personagem.posicaoDoOsso('encaixe_mao_E');
      const casca = raioDaGigante(mao.y - mapa.altura(gigante.x, gigante.z));
      const longe = Math.hypot(mao.x - gigante.x, mao.z - gigante.z) - casca;
      expect(longe).toBeGreaterThan(-0.01);
      expect(longe).toBeLessThan(0.05);
      // O punho fica entre ele e o tronco, perto da casca.
      const punho = personagem.posicaoDoOsso('mao_E').setY(0).sub(new Vector3(gigante.x, 0, gigante.z));
      const corpo = personagem.raiz.position.clone().setY(0).sub(new Vector3(gigante.x, 0, gigante.z));
      expect(punho.length() - casca).toBeLessThan(0.1);
      expect(punho.dot(corpo)).toBeGreaterThan(0);
    }));
    expect(olhados).toBeGreaterThan(200);
  });

  it('o galho que avisa está preso no tronco, e só se solta quando cai', () => {
    const mapa = new Mapa(1);
    const quedas = [{ h: 12, a: 0.4, aviso: 0.5, velocidade: 0, lado: 1 }, { h: 9, a: -0.3, aviso: 0, velocidade: 6, lado: -1 }];
    const alto = new Alto(mapa, { tocos: [], quedas } as unknown as Escalada, new Proxy({}, { get: () => new Texture() }) as Texturas);
    alto.desenhar({ quedas } as unknown as Escalada, true, true, true);
    const [preso, solto] = alto.raiz.children.filter(o => o.name === 'galho_que_cai');
    const longe = (o: { position: Vector3 }, h: number) => Math.hypot(o.position.x - mapa.gigante.x, o.position.z - mapa.gigante.z) - raioDaGigante(h);
    expect(longe(preso!, 12)).toBeLessThan(0);
    expect(longe(solto!, 9)).toBeGreaterThan(0.1);
  });

  it.each([16, 19])('quando o galho mais antigo sai de cena, o que ainda cai não muda de giro, a %i m', h => {
    const mapa = new Mapa(1);
    const escalada = new Escalada(mapa, new Sorteio(1));
    const alto = new Alto(mapa, escalada, new Proxy({}, { get: () => new Texture() }) as Texturas);
    const galhos = alto.raiz.children.filter(o => o.name === 'galho_que_cai');
    let antes = new Map<Queda, Quaternion>();
    let saidas = 0;
    for (let i = 0; i < 1200; i++) {
      escalada.h = h;
      escalada.passo(PASSO, { x: 0, y: 0, pular: false });
      alto.desenhar(escalada, true, true, true);
      const agora = new Map(escalada.quedas.map((q, k) => [q, galhos[k]!.quaternion.clone()]));
      if (antes.size && !agora.has([...antes.keys()][0]!)) saidas++;
      for (const [q, giro] of agora) if (antes.has(q)) expect(giro.angleTo(antes.get(q)!), `passo ${i}`).toBeLessThan(0.12);
      antes = agora;
    }
    expect(saidas).toBeGreaterThan(2);
  });

  it('os joelhos dobram aos poucos ao entrar e ao sair do carrinho', async () => {
    const visto = espiar();
    const passagens = new Set<string>();
    let [momento, desceu] = ['', 0];
    await correr('floresta', 1, aCadaPasso(({ personagem }) => {
      const agora = visto.corpo.distanceTo(personagem.raiz.position);
      if (visto.momento !== momento && (visto.momento === 'mina' || momento === 'mina')) {
        passagens.add(`${momento} ${visto.momento}`);
        expect(Math.abs(agora - desceu), `${momento} ${visto.momento}`).toBeLessThan(0.05);
      }
      [momento, desceu] = [visto.momento, agora];
    }));
    expect([...passagens]).toEqual(['embarque mina', 'mina voo']);
  });

  it('desenhar duas vezes o mesmo instante não acumula giro nos ossos', async () => {
    const visto = espiar();
    const ossos = ['coluna', 'pescoco', 'coxa_E', 'braco_D'];
    const giros = (p: Partida) => ossos.map(nome => p.personagem.osso(nome)!.quaternion.clone());
    let comparados = 0;
    await correr('floresta', 1, (n, partida) => {
      if (n % 30 === 0 && visto.momento === 'mina') {
        partida.fase.desenhar(1, 0);
        const antes: Quaternion[] = giros(partida);
        partida.fase.desenhar(1, 0);
        giros(partida).forEach((q, i) => expect(q.angleTo(antes[i]!), ossos[i]).toBeLessThan(1e-3));
        comparados++;
      }
      return partida.fase.piloto();
    });
    expect(comparados).toBeGreaterThan(20);
  });
});

describe('floresta: cenas sem comando', () => {
  it('o relógio espera na abertura, no embarque, na capotagem, no voo e no topo', async () => {
    const visto = espiar();
    const placar = new Placar();
    const gasto = new Map<string, number>();
    const cenas = new Set<string>();
    let [antes, momento] = [placar.tempo, ''];
    let solto = 0;
    const { fim } = await correr('floresta', 1, aCadaPasso(({ placar: p }) => {
      cenas.add(visto.momento);
      // A devolução vale no passo em que a cena roda.
      if (visto.momento === momento && p.tempo < antes) gasto.set(momento, (gasto.get(momento) ?? 0) + antes - p.tempo);
      [antes, momento] = [p.tempo, visto.momento];
      // Larga o corpo na primeira curva da mina, para capotar uma vez.
      if (visto.momento === 'mina' && visto.s > 20 && solto < 150) return void solto++, { x: 0 };
    }), { quieto: false, placar });
    expect(fim).toBe('concluir');
    for (const cena of ['abertura', 'embarque', 'capotou', 'voo', 'topo']) {
      expect(cenas, cena).toContain(cena);
      expect(gasto.get(cena) ?? 0, cena).toBeLessThan(0.05);
    }
    expect(gasto.get('mata')).toBeGreaterThan(10);
  });

  it('quem chega ao topo com meio segundo no relógio conclui a fase', async () => {
    const visto = espiar();
    let mexeu = false;
    const { fim } = await correr('floresta', 1, aCadaPasso(({ placar }) => {
      if (visto.momento === 'topo' && !mexeu) [placar.tempo, mexeu] = [0.5, true];
    }));
    expect(mexeu).toBe(true);
    expect(fim).toBe('concluir');
  });

  it('no topo o morro de tocos só aparece depois que a câmera começa a virar', async () => {
    const visto = espiar();
    const morros: boolean[] = [];
    const { desenhar } = Alto.prototype;
    vi.spyOn(Alto.prototype, 'desenhar').mockImplementation(function (this: Alto, ...a) {
      desenhar.apply(this, a);
      morros.push(a[3]);
    });
    let rumo = 0;
    const noTopo: boolean[] = [];
    await correr('floresta', 1, aCadaPasso(({ personagem }) => {
      if (visto.momento !== 'topo') return;
      noTopo.push(morros.at(-1)!);
      const { x, z } = personagem.raiz.position;
      rumo = Math.atan2(x - visto.camera.x, z - visto.camera.z);
    }));
    expect(noTopo[0]).toBe(false);
    expect(noTopo.at(-1)).toBe(true);
    expect(Math.abs(rumo - MORRO)).toBeLessThan(0.4);
  });
});

describe('floresta: planos a pé', () => {
  it('a câmera troca de plano e de rumo sem arrancar de um quadro para o outro', () => {
    const [tela, camera, alvo, olho] = [new Perseguidora(), new CameraJogo(), new Vector3(), new Vector3()];
    tela.cortar(alvo, 0, VISTA.trilha);
    let [andou, tranco] = [0, 0];
    for (let i = 0; i < 720; i++) {
      olho.copy(camera.posicao);
      tela.mirar(camera, alvo, i < 240 ? 0 : 0.5, i < 240 ? VISTA.trilha : VISTA.lado, { taxa: 2.8, taxaDoRumo: 3 }, 1 / 240);
      const agora = camera.posicao.distanceTo(olho);
      if (i > 1) tranco = Math.max(tranco, Math.abs(agora - andou));
      andou = agora;
    }
    expect(tranco).toBeLessThan(0.003);
    expect(tela.rumo).toBeCloseTo(0.5, 2);
    expect(tela.vista.distancia).toBeCloseTo(VISTA.lado.distancia, 2);
  });

  it('a corrida passa por todos os planos, na ordem dos encontros', async () => {
    const nomes = Object.keys(VISTA) as (keyof typeof VISTA)[];
    const vistos: string[] = [];
    const { mirar } = Perseguidora.prototype;
    vi.spyOn(Perseguidora.prototype, 'mirar').mockImplementation(function (this: Perseguidora, ...a) {
      mirar.apply(this, a);
      const nome = nomes.find(n => VISTA[n].distancia === a[3].distancia && VISTA[n].volta === Math.abs(a[3].volta) * Math.sign(VISTA[n].volta || 1));
      if (nome && vistos.at(-1) !== nome) vistos.push(nome);
    });
    await correr('floresta', 1, aCadaPasso(() => undefined));
    const aPe = ['trilha', 'lado', 'urso', 'fuga', 'cacador', 'chute', 'roda'];
    expect(new Set(vistos)).toEqual(new Set([...aPe, 'mina', 'entrada', 'curva', 'voo']));
    expect(vistos.indexOf('lado')).toBeLessThan(vistos.indexOf('urso'));
    expect(vistos.indexOf('urso')).toBeLessThan(vistos.indexOf('fuga'));
    expect(vistos.indexOf('cacador')).toBeLessThan(vistos.indexOf('chute'));
    expect(vistos.lastIndexOf('lado')).toBeGreaterThan(vistos.indexOf('voo'));
  });
});

describe('floresta: dedos', () => {
  /** Uma mão como a dos modelos: o encaixe diz para onde vão o polegar (Y) e os dedos (Z). */
  const criarMao = (lado: 'E' | 'D') => {
    const ossos = new Map(['encaixe_mao', 'braco', 'antebraco', 'mao', 'falange', 'ponta', 'polegar'].map(n => [`${n}_${lado}`, new Object3D()]));
    ossos.get(`encaixe_mao_${lado}`)!.quaternion.setFromEuler(new Euler(0.4, -0.7, 0.2));
    return { ossos, p: { osso: (n: string) => ossos.get(n) ?? null } as unknown as Personagem };
  };

  it.each(['E', 'D'] as const)('fecham para dentro da palma, com o polegar na direção deles, na mão %s', lado => {
    const { ossos, p } = criarMao(lado);
    const noEncaixe = (v: Vector3) => v.applyQuaternion(ossos.get(`encaixe_mao_${lado}`)!.quaternion);
    const [polegar, dedos] = [noEncaixe(new Vector3(0, 1, 0)), noEncaixe(new Vector3(0, 0, 1))];
    const palma = polegar.clone().cross(dedos).multiplyScalar(lado === 'D' ? 1 : -1);
    const girado = (osso: string, v: Vector3) => v.clone().applyQuaternion(ossos.get(`${osso}_${lado}`)!.quaternion);
    fecharDedos(p, lado, [40, 50, 0, 30]);
    expect(girado('falange', dedos).dot(palma)).toBeCloseTo(Math.sin((40 * Math.PI) / 180), 3);
    expect(girado('ponta', dedos).dot(palma)).toBeCloseTo(Math.sin((50 * Math.PI) / 180), 3);
    const ponta = polegar.clone().add(dedos).normalize();
    expect(girado('polegar', ponta).dot(dedos)).toBeGreaterThan(ponta.dot(dedos) + 0.1);
    ossos.get(`polegar_${lado}`)!.quaternion.identity();
    fecharDedos(p, lado, [0, 0, 30, 0]);
    expect(girado('polegar', ponta).dot(palma)).toBeGreaterThan(0.2);
  });

  it('o quadro seguinte começa com os dedos como a animação os deixou', () => {
    const { ossos, p } = criarMao('E');
    const poses = new Poses(p);
    poses.braco('E');
    fecharDedos(p, 'E', [40, 50, 10, 20]);
    expect(ossos.get('falange_E')!.quaternion.angleTo(new Quaternion())).toBeGreaterThan(0.5);
    poses.desfazer();
    for (const n of ['falange_E', 'ponta_E', 'polegar_E']) expect(ossos.get(n)!.quaternion.angleTo(new Quaternion())).toBeLessThan(1e-6);
  });

  it.each([1, 2])('no jogo eles se fecham no carrinho e no topo, na semente %i', async semente => {
    const visto = espiar();
    // O boneco dos testes não tem dedos.
    const dedos = new Map(['falange_E', 'falange_D'].map(n => [n, new Object3D()]));
    const { osso } = Personagem.prototype;
    vi.spyOn(Personagem.prototype, 'osso').mockImplementation(function (this: Personagem, nome) {
      return dedos.get(nome) ?? osso.call(this, nome);
    });
    const graus = (n: string) => Math.round((dedos.get(n)!.quaternion.angleTo(new Quaternion()) * 180) / Math.PI);
    let olhados = 0;
    await correr('floresta', semente, aCadaPasso(() => {
      if (visto.momento === 'mina') expect([graus('falange_E'), graus('falange_D')]).toEqual([44, 44]);
      else if (visto.momento === 'topo') expect([graus('falange_E'), graus('falange_D')]).toEqual([34, 0]);
      else return;
      olhados++;
    }));
    expect(olhados).toBeGreaterThan(800);
  });
});

describe('floresta: luz e materiais', () => {
  it('recomeçar devolve a sombra da mata, mesmo depois do topo', async () => {
    comum.sombra.value.set(-2, -1);
    let sombra: number[] = [];
    await correr('floresta', 1, (n, { fase, placar }) => {
      if (n === 0) sombra = comum.sombra.value.toArray();
      placar.tempo = 0;
      return fase.piloto();
    });
    expect(sombra).toEqual([5, 13]);
  });

  it('o farol da mina não aparece aos pés de quem começa', async () => {
    const perto: number[] = [];
    await correr('floresta', 1, (n, { fase, cena, placar }) => {
      if (n === 0) {
        fase.desenhar(1, PASSO);
        cena.traverse(o => {
          if (o instanceof Sprite && o.visible) perto.push(o.position.length());
        });
      }
      placar.tempo = 0;
      return fase.piloto();
    });
    expect(perto.length).toBeGreaterThan(0);
    expect(Math.min(...perto)).toBeGreaterThan(60);
  });

  it('todo trecho do three.js que a mata troca foi trocado de verdade', () => {
    const compilar = (m: Material) => {
      const p = { uniforms: {}, vertexShader: ShaderLib.phong.vertexShader, fragmentShader: ShaderLib.phong.fragmentShader };
      m.onBeforeCompile(p as never, null as never);
      return p;
    };
    const cheio = compilar(material({ triplanar: 2, vento: 0.1, assada: true, preenche: 0.5, perto: true, map: new Texture() }));
    expect(cheio.vertexShader).toContain('varying vec3 vMundo;');
    expect(cheio.vertexShader).toContain('attribute vec3 luz;');
    expect(cheio.vertexShader).toContain('float sopro =');
    expect(cheio.vertexShader).toContain('vec4 worldPosition = noMundo;');
    for (const trecho of [
      'float solFiltrado(vec3 p)', 'directLight.color *= UNROLLED_LOOP_INDEX == 0 ? solFiltrado(vMundo)', 'texture2D(map, lugar.zy)',
      'vec3 torta =', 'float forcaDaLampada', 'totalEmissiveRadiance += diffuseColor.rgb * 0.500', 'float daCamera',
    ]) expect(cheio.fragmentShader).toContain(trecho);
    const chao = compilar(materialDoChao({ musgo: new Texture(), musgo_relevo: new Texture(), terra: new Texture() } as Texturas));
    expect(chao.vertexShader).toContain('vSeco = seco;');
    expect(chao.fragmentShader).toContain('float troca =');
    expect(compilar(materialDeGalho(new Texture(), '#ffffff')).fragmentShader).toContain('diffuseColor.a *= 1.0 + 0.3 * log2(');
    const carrinho = criarCarrinho(new Proxy({}, { get: () => new Texture() }) as Texturas);
    const doCarrinho = new Set<Material>();
    carrinho.traverse(o => o instanceof Mesh && doCarrinho.add(o.material as Material));
    expect(doCarrinho.size).toBeGreaterThan(1);
    for (const m of doCarrinho) {
      const { fragmentShader } = compilar(m);
      expect(fragmentShader).toContain('diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb');
      expect(fragmentShader).toContain('mix(mix(corDaLampada, vec3(0.5, 0.42, 0.42), 0.8)');
    }
    expect(compilar(materialDeFolha(new Texture(), '#ffffff', 0.1)).fragmentShader).toContain('normal = normalize(vNormal);');
  });
});

describe('floresta: entrada da roda', () => {
  it.each([[1, 1], [1, -1], [2, 1], [3, -1]])('pela beirada da clareira ele já chega dentro da roda, na semente %i, lado %i', async (semente, lado) => {
    const visto = espiar();
    const mapa = new Mapa(semente);
    let fora = -1;
    await correr('floresta', semente, aCadaPasso(({ personagem }) => {
      const { x, z } = personagem.raiz.position;
      if (visto.momento === 'cerco' && fora < 0) fora = Math.abs(x - mapa.gigante.x);
      if (visto.momento !== 'mata' || z < mapa.saida.z + LONGE.clareira - 6 || z > mapa.gigante.z) return;
      // Contra a beirada e para a frente, sem atacar nem desviar.
      const r = Math.max(-1, Math.min(1, Math.atan2(mapa.gigante.x - x, Math.max(2, mapa.gigante.z - z))));
      const [dx, dz] = z < mapa.gigante.z - CERCO - 14 ? [lado, 0.5] : [lado * 0.5, 1];
      return { x: -dx * Math.cos(r) + dz * Math.sin(r), y: dx * Math.sin(r) + dz * Math.cos(r), especial: false, pular: false };
    }));
    expect(fora).toBeGreaterThan(0);
    expect(fora).toBeLessThan(3.9);
  });
});
