import { Quaternion, Vector3 } from 'three';
import { degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import { criarEstrela } from '../../motor/estrela';
import type { Contato } from '../../motor/painel/instrumentos';
import type { Comandos } from '../../motor/entrada';
import type { Contexto, Fase } from '../../motor/tipos';
import { Andarilho, type ComandosAPe } from './andar';
import { type Livre, Perseguidora, type Vista } from './camera';
import { CAIXA, type Batida, Carrinho } from './carrinho';
import { Cenario } from './cenario';
import { Escalada, TOPO, VOLTA, raioDaGigante } from './escalada';
import { giroDoPunho, segurar } from './gente';
import { Turma } from './lenhadores';
import { EMBARQUE, LONGE, Mapa, RAIO_DA_CLAREIRA, URSO, ehMuro, ehTora } from './mapa';
import { RadarDaMata } from './radar';
import { ensinarSons, ouvir } from './sons';
import { direitaDe, giroNoTrilho } from './trilho';
import { ERGUER, Urso } from './urso';

type Momento = 'abertura' | 'mata' | 'embarque' | 'mina' | 'capotou' | 'voo' | 'escalada' | 'topo';

const LONGITUDE = -118.77;
const LATITUDE = 36.57;
const ABERTURA = 4.2;
const EMBARCAR = 0.62;
const CAPOTAR = 1.35;
const VOO = 1.35;
const NO_TOPO = 4.6;
const CIMA = new Vector3(0, 1, 0);
const FRENTE = new Vector3(0, 0, 1);
const ESQUERDA = new Vector3(1, 0, 0);

const VISTA = {
  trilha: { volta: 0.12, distancia: 3, altura: 1.8, mira: 1.2, desvio: 0.4, campo: 54 },
  fuga: { volta: 0.52, distancia: 5.4, altura: 2.6, mira: 1.05, desvio: 0.2, campo: 60 },
  roda: { volta: 0.3, distancia: 3.9, altura: 2.1, mira: 1.1, desvio: 0.3, campo: 58 },
  mina: { volta: 0, distancia: 4.3, altura: 2.3, mira: 1.25, desvio: 0.25, campo: 62 },
  voo: { volta: 0.25, distancia: 5.6, altura: 1.4, mira: 1.7, desvio: 0.3, campo: 60 },
} satisfies Record<string, Vista>;

/** Sequoias, urso, carrinho na mina, cabana, lenhadores e a subida até a copa. */
export default function floresta(ctx: Contexto): Fase {
  const { cena, camera, entrada, painel, placar, som, personagem, semente, sorteio } = ctx;
  const mapa = new Mapa(semente);
  const { trilho } = mapa;
  const andar = new Andarilho(mapa, personagem);
  const urso = new Urso(mapa);
  const carrinho = new Carrinho(trilho);
  const turma = new Turma(mapa, sorteio);
  const escalada = new Escalada(mapa, sorteio);
  const tela = new Perseguidora();
  const radar = new RadarDaMata();
  const cenario = new Cenario(mapa, personagem, escalada);
  const estrelas = mapa.estrelas.map(lugar => {
    const e = criarEstrela();
    e.position.copy(lugar);
    return e;
  });
  let sons: ReturnType<typeof ouvir>;

  let momento: Momento = 'abertura';
  let tempo = 0;
  let parado = 0;
  let acabou = false;
  let segunda = false;
  let avisos = 0;
  let cumprimentou = false;
  let pisca = 0;
  const antes = { posicao: new Vector3(), giro: new Quaternion(), carro: new Vector3(), giroDoCarro: new Quaternion() };
  const agora = { posicao: new Vector3(), giro: new Quaternion(), carro: new Vector3(), giroDoCarro: new Quaternion() };
  const de = new Vector3();
  const visto = new Vector3();
  const v = new Vector3();
  const w = new Vector3();
  const q = new Quaternion();

  const chao = (x: number, z: number) => mapa.altura(x, z);

  /** Tronco entre a câmera e o jogador: até onde dá para recuar. */
  const livre: Livre = (a, b) => {
    let perto = 1;
    for (let i = 1; i <= 8; i++) {
      const [x, z] = [misturar(a.x, b.x, i / 8), misturar(a.z, b.z, i / 8)];
      for (const c of mapa.perto(x, z)) {
        if (ehTora(c) || ehMuro(c) || c.topo < 1.5) continue;
        if (Math.hypot(x - c.x, z - c.z) < c.raio * 1.12 + 0.3) return Math.min(perto, (i - 1) / 8);
      }
    }
    return perto;
  };

  andar.aoPular = () => som.tocar('pulo', { volume: 0.45 });
  andar.aoRolar = () => som.tocar('folhas', { volume: 0.7 });
  andar.aoPousar = forca => {
    som.tocar('folhas', { volume: 0.4 + forca * 0.5 });
    if (andar.estado === 'solto' && forca > 0.8) camera.tremer(0.15);
    cenario.levantarFolhas(andar.posicao, 6 + forca * 10);
  };
  andar.aoTropecar = () => {
    som.tocar('batida', { volume: 0.45, tom: 1.4 });
    camera.tremer(0.25);
    entrada.vibrar(0.4, 0.12);
  };

  function machucar(quanto: number, tremor: number): void {
    som.tocar('batida', { volume: 0.9 });
    camera.tremer(tremor);
    entrada.vibrar(1, 0.25);
    ctx.congelar(0.07);
    if (!placar.ferir(quanto)) acabou = true;
  }

  urso.aoMudar = estado => {
    if (estado === 'erguendo') {
      som.tocar('rugido');
      camera.tremer(0.35);
      if (avisos === 0) painel.aviso('BEAR!');
      avisos++;
    } else if (estado === 'avisando') som.tocar('rosnado');
    else if (estado === 'bote') som.tocar('zunido', { volume: 0.6, tom: 0.6 });
  };
  urso.aoAcertar = (dx, dz) => {
    andar.derrubar(dx, dz, 7);
    machucar(0.24, 0.7);
  };
  turma.aoAvisar = () => som.tocar('acelera');
  turma.aoAcertar = (dx, dz) => {
    andar.derrubar(dx, dz, 6);
    turma.recuar();
    machucar(0.2, 0.6);
  };

  carrinho.aoSaltar = hop => som.tocar(hop ? 'pulo' : 'zunido', { volume: 0.7, tom: hop ? 0.7 : 0.8 });
  carrinho.aoPousar = forca => {
    som.tocar('lataria', { volume: 0.35 + forca * 0.6, tom: 0.8 });
    camera.tremer(0.15 + forca * 0.35);
    entrada.vibrar(0.3 + forca * 0.6, 0.15);
    cenario.faiscar(agora.carro, carrinho.ponto.rumo, 10 + forca * 26);
    if (forca > 0.75) {
      placar.somar(150);
      painel.bonus('JUMP +150');
    }
  };
  carrinho.aoBater = batida => bateu(batida);

  function bateu(batida: Batida): void {
    if (batida === 'viga') {
      // A viga acerta a cabeça, mas o carrinho segue.
      machucar(0.12, 0.6);
      carrinho.velocidade *= 0.75;
      return;
    }
    if (batida === 'pedra' && carrinho.velocidade < 12) {
      machucar(0.08, 0.5);
      carrinho.velocidade *= 0.6;
      return;
    }
    machucar(0.17, 0.85);
    som.tocar('lataria');
    ir('capotou');
    de.copy(agora.carro);
    cenario.faiscar(agora.carro, carrinho.ponto.rumo, 40);
  }

  function ir(novo: Momento): void {
    momento = novo;
    tempo = 0;
  }

  function guardar(): void {
    antes.posicao.copy(agora.posicao);
    antes.giro.copy(agora.giro);
    antes.carro.copy(agora.carro);
    antes.giroDoCarro.copy(agora.giroDoCarro);
  }

  // ---------------------------------------------------------------- a pé

  /** Direção do controle no mundo: para cima é sempre para o fundo da tela. */
  function comandosAPe(): ComandosAPe {
    const { x, y } = entrada.mover;
    const r = rumoDaTela();
    const [seno, cosseno] = [Math.sin(r), Math.cos(r)];
    return {
      x: seno * y - cosseno * x,
      z: cosseno * y + seno * x,
      pular: entrada.apertou('pular'),
      rolar: entrada.apertou('acao') || entrada.apertou('especial'),
    };
  }

  /** A trilha manda na câmera; na clareira, a árvore gigante. */
  function rumoDaTela(): number {
    const { x, z } = andar.posicao;
    if (segunda && z > mapa.saida.z + LONGE.clareira - RAIO_DA_CLAREIRA) {
      const { gigante } = mapa;
      return limitar(Math.atan2(gigante.x - x, Math.max(2, gigante.z - z)), -1, 1);
    }
    return mapa.rumo(z + 3);
  }

  function posarAPe(): void {
    agora.posicao.copy(andar.posicao);
    agora.giro.setFromAxisAngle(CIMA, andar.rumo);
    if (andar.estado === 'solto') agora.giro.multiply(q.setFromAxisAngle(FRENTE, -andar.inclina));
  }

  function passoNaMata(dt: number): void {
    const p = andar.posicao;
    andar.ritmo = segunda && Math.abs(p.z - mapa.moradora.z) < 6 ? 0.8 : 1;
    andar.passo(dt, comandosAPe());
    posarAPe();
    pegarEstrelas(p, 1);
    parado = andar.rapidez < 0.4 ? parado + dt : 0;
    if (!segunda) {
      urso.passo(dt, andar);
      if (p.z > EMBARQUE - 2.3 && andar.firme && !andar.noAr) embarcar();
      return;
    }
    turma.passo(dt, andar);
    if (!cumprimentou && Math.hypot(p.x - mapa.moradora.x, p.z - mapa.moradora.z) < 4.5) {
      cumprimentou = true;
      cenario.acenar();
      placar.curar(0.35);
      placar.somar(200);
      placar.devolverTempo(15);
      som.tocar('bonus');
      painel.bonus('LUNCH +200');
    }
    const { gigante } = mapa;
    if (andar.firme && Math.hypot(p.x - gigante.x, p.z - gigante.z) < raioDaGigante(1) + 1.05) agarrar();
  }

  function embarcar(): void {
    ir('embarque');
    urso.mudar('desistiu');
    de.copy(andar.posicao);
    personagem.tocar('pular', { transicao: 0.08 });
    som.tocar('pulo');
  }

  function passoDoEmbarque(dt: number): void {
    urso.passo(dt, andar);
    const t = limitar(tempo / EMBARCAR, 0, 1);
    assento(v);
    agora.posicao.lerpVectors(de, v, t);
    agora.posicao.y += Math.sin(t * Math.PI) * 1.25;
    agora.giro.slerp(q.setFromAxisAngle(CIMA, carrinho.ponto.rumo), 1 - Math.exp(-10 * dt));
    if (t < 1) return;
    ir('mina');
    carrinho.velocidade = 4;
    carrinho.balanco.velocidade = -2.6;
    som.tocar('lataria', { volume: 0.6, tom: 0.85 });
    camera.tremer(0.25);
    painel.aviso('HOLD ON!');
  }

  // ---------------------------------------------------------------- na mina

  /** Onde os pés ficam dentro do carrinho. */
  function assento(saida: Vector3): Vector3 {
    return saida.set(0, CAIXA.piso, -0.25).applyQuaternion(agora.giroDoCarro).add(agora.carro);
  }

  function porCarrinho(): void {
    const { ponto, altura, tombo, balanco } = carrinho;
    // O trilho se inclina para dentro da curva; o tombo soma por cima, na roda de fora.
    const inclina = -limitar(ponto.curva * 9, -0.3, 0.3);
    giroNoTrilho(ponto.rumo, ponto.subida, inclina + tombo, agora.giroDoCarro);
    direitaDe(ponto.rumo, v);
    const roda = Math.sign(tombo) * CAIXA.bitola * 0.5;
    agora.carro.copy(ponto.posicao).addScaledVector(v, roda * (1 - Math.cos(tombo)));
    agora.carro.y += altura + Math.abs(Math.sin(tombo)) * CAIXA.bitola * 0.5 + balanco.valor * 0.35;
  }

  function passoNaMina(dt: number): void {
    const { x, y } = entrada.mover;
    carrinho.passo(dt, {
      x,
      y,
      pular: entrada.apertou('pular'),
      abaixar: entrada.segurando('especial') || entrada.segurando('acao') || y < -0.5,
    });
    if (momento !== 'mina') return;
    porCarrinho();
    posarNoCarrinho();
    pegarEstrelas(v.copy(agora.posicao), 1);
    for (let n = carrinho.colher(); n > 0; n--) placar.somar(100);
    const { proximo } = carrinho;
    if (proximo && proximo.falta < 26 && proximo.falta > 24.5) {
      painel.aviso({ viga: 'DUCK!', pedra: 'JUMP!', vao: 'HOLD ON!' }[proximo.tipo], 1);
      som.tocar('mover', { volume: 0.8 });
    }
    const falta = trilho.bifurca - carrinho.s;
    if (falta < 40 && falta + carrinho.velocidade * dt >= 40) painel.aviso('LEFT OR RIGHT?', 1.8);
    if (carrinho.risco > 0.45 && sorteio.chance(0.7)) cenario.faiscar(agora.carro, carrinho.ponto.rumo, 2);
    if (carrinho.s > trilho.fim - 0.5) voar();
  }

  function posarNoCarrinho(): void {
    assento(agora.posicao);
    giroNoTrilho(carrinho.ponto.rumo, carrinho.ponto.subida * 0.6, carrinho.pende * 0.34 + carrinho.tombo * 0.6, agora.giro);
    const baixo = carrinho.abaixado;
    personagem.misturar({ parado: 1 - baixo + 0.001, prancha_agachar: baixo + 0.001 }, 0.06);
  }

  /** Mãos na borda do carrinho; pendurado na curva, a de fora se solta e vai para o alto. */
  function agarrarABorda(carro: Vector3, giro: Quaternion): void {
    for (const [lado, sinal] of [['E', 1], ['D', -1]] as const) {
      const solta = degrau(0.45, 0.95, carrinho.pende * sinal) * (1 - carrinho.abaixado);
      const lugar = new Vector3(sinal * misturar(CAIXA.largura / 2 + 0.12, 1, solta), misturar(CAIXA.piso + CAIXA.altura + 0.05, 2.35, solta), misturar(0.12, 0, solta));
      const punho = giroDoPunho({ lugar, polegar: new Vector3(0, 0.25, 1), dedos: new Vector3(sinal * 0.8, misturar(-0.6, 0.7, solta), 0.1) });
      const polo = new Vector3(sinal * 0.4, misturar(-0.2, -1, solta), -0.9).applyQuaternion(giro);
      segurar(personagem, lado, lugar.applyQuaternion(giro).add(carro), giro.clone().multiply(punho), polo);
    }
  }

  const corpo = trilho.em(0, 1);
  let ladoDaFuga = 1;

  function passoDaCapotagem(): void {
    const t = tempo;
    // Sai do trilho rodando, raspa na parede e a poeira cobre a volta. Segue a curva: reto, sairia do túnel.
    const anda = carrinho.velocidade * 0.42 * (1 - Math.exp(-2.4 * t));
    const lado = Math.sign(carrinho.tombo || 1);
    const noVao = trilho.noVao(carrinho.s);
    const ponto = trilho.em(carrinho.s + anda, carrinho.ramo);
    direitaDe(ponto.rumo, w);
    agora.carro.copy(ponto.posicao).addScaledVector(w, lado * Math.min(0.75, t * 1.6));
    agora.carro.y = (noVao ? de.y : ponto.posicao.y + (de.y - carrinho.ponto.posicao.y) * Math.exp(-4 * t)) + Math.max(0, 2.6 * t - 5 * t * t) + Math.min(0, -(noVao ? 5 * t * t : 0));
    giroNoTrilho(ponto.rumo + lado * -t * 0.5, ponto.subida, carrinho.tombo + lado * 1.5 * (1 - Math.exp(-3.5 * t)), agora.giroDoCarro);
    trilho.em(carrinho.s + 1 + anda * 1.35, carrinho.ramo, corpo);
    direitaDe(corpo.rumo, w);
    agora.posicao.copy(corpo.posicao).addScaledVector(w, lado * Math.min(0.5, t)).setY(Math.max(agora.carro.y, noVao ? -Infinity : corpo.posicao.y));
    agora.posicao.y += 0.3 * (1 - degrau(0.4, 0.62, t)) + Math.max(0, 2.2 * t - 3 * t * t);
    const voa = 1 - degrau(0.4, 0.62, t);
    agora.giro.setFromAxisAngle(CIMA, corpo.rumo).multiply(q.setFromAxisAngle(ESQUERDA, Math.min(1.1, t * 4) * voa));
    personagem.misturar({ queda_livre: voa + 0.001, caido: 1.001 - voa }, 0.1);
    if (sorteio.chance(0.5)) cenario.faiscar(agora.carro, ponto.rumo, 2);
    if (t < CAPOTAR) return;
    if (acabou) return ctx.falhar();
    carrinho.por(carrinho.volta(), 9);
    ir('mina');
    pisca = 1.4;
    porCarrinho();
    posarNoCarrinho();
    guardar();
    guardar();
    tela.cortar(agora.posicao, carrinho.ponto.rumo);
  }

  /** O trilho acaba num batente: o carrinho empina e joga o jogador na mata. */
  function voar(): void {
    ir('voo');
    segunda = true;
    de.copy(agora.posicao);
    cenario.empinar(agora.carro, carrinho.ponto.rumo);
    som.tocar('lataria', { tom: 0.7 });
    som.tocar('zunido', { volume: 0.8 });
    camera.tremer(0.8);
    entrada.vibrar(1, 0.3);
    ctx.congelar(0.08);
    personagem.tocar('queda_livre', { transicao: 0.15 });
    placar.somar(500);
    painel.bonus('RIDE +500');
  }

  function passoDoVoo(): void {
    const t = limitar(tempo / VOO, 0, 1);
    const z = mapa.saida.z + LONGE.queda;
    const x = mapa.centro(z);
    agora.posicao.set(misturar(de.x, x, t), misturar(de.y, chao(x, z), t) + Math.sin(t * Math.PI) * 2.5, misturar(de.z, z, t));
    agora.giro.setFromAxisAngle(CIMA, mapa.rumo(z)).multiply(q.setFromAxisAngle(ESQUERDA, Math.sin(t * Math.PI) * 0.35));
    if (t < 1) return;
    andar.por(x, z, mapa.rumo(z), 5.5);
    andar.protegido = 1;
    ir('mata');
    personagem.tocar('cair_no_chao', { transicao: 0.08, velocidade: 1.4 });
    som.tocar('pouso');
    camera.tremer(0.35);
    cenario.levantarFolhas(andar.posicao, 26);
  }

  // ---------------------------------------------------------------- na árvore

  function agarrar(): void {
    ir('escalada');
    escalada.agarrar(andar.posicao);
    de.copy(andar.posicao);
    turma.rodear();
    personagem.tocar('escalar', { transicao: 0.18 });
    som.tocar('pulo');
    placar.somar(300);
    painel.bonus('ESCAPE +300');
  }

  escalada.aoSaltar = () => som.tocar('pulo', { volume: 0.5, tom: 1.15 });
  escalada.aoAvisar = () => som.tocar('estalo');
  escalada.aoAcertar = () => {
    som.tocar('batida', { volume: 0.7 });
    camera.tremer(0.5);
    entrada.vibrar(0.8, 0.2);
    if (!placar.ferir(0.1)) acabou = true;
  };

  function passoDaEscalada(dt: number): void {
    const { x, y } = entrada.mover;
    turma.passo(dt, andar);
    escalada.passo(dt, { x, y, pular: entrada.apertou('pular') });
    escalada.ponto(v);
    const chega = degrau(0, 0.35, tempo);
    agora.posicao.lerpVectors(de, v, chega);
    if (chega >= 1) agora.posicao.copy(v);
    andar.posicao.copy(agora.posicao);
    agora.giro.setFromAxisAngle(CIMA, escalada.a);
    personagem.acompanhar(limitar(Math.abs(escalada.ritmo) * 0.62, 0, 1.9) * Math.sign(escalada.ritmo || 1));
    pegarEstrelas(agora.posicao, 1);
    parado = Math.abs(escalada.ritmo) < 0.1 ? parado + dt : 0;
    if (escalada.h < TOPO) return;
    ir('topo');
    de.copy(agora.posicao);
    personagem.tocar('pular', { transicao: 0.12 });
    som.tocar('pulo');
  }

  function passoDoTopo(dt: number): void {
    const { gigante } = mapa;
    const base = chao(gigante.x, gigante.z);
    v.set(gigante.x, base + TOPO + 2.3, gigante.z);
    const t = degrau(0, 0.7, tempo);
    agora.posicao.lerpVectors(de, v, t);
    agora.posicao.y += Math.sin(t * Math.PI) * 0.5;
    agora.giro.slerp(q.setFromAxisAngle(CIMA, 0), 1 - Math.exp(-5 * dt));
    if (tempo > 0.75 && tempo - dt <= 0.75) {
      personagem.tocar('olhar_em_volta', { transicao: 0.35 });
      placar.devolverTempo(15);
      placar.somar(1000);
      painel.bonus('TREE TOP +1000');
      som.tocar('bonus');
      painel.cabecas(personagem.id);
    }
    if (tempo > NO_TOPO) ctx.concluir();
  }

  // ---------------------------------------------------------------- comum

  function pegarEstrelas(p: Vector3, meio: number): void {
    for (const e of estrelas) {
      if (!e.visible || Math.hypot(p.x - e.position.x, p.y + meio - e.position.y, p.z - e.position.z) > 1.75) continue;
      e.visible = false;
      placar.estrela();
      som.tocar('estrela');
      painel.bonus('STAR +250');
    }
  }

  function linhas(): void {
    const p = agora.posicao;
    const f = (n: number) => {
      const [inteiro, resto] = Math.abs(n % 1000).toFixed(1).split('.');
      return `${inteiro!.padStart(3, '0')}.${resto}`;
    };
    // Como no clipe: a abertura mostra o lugar no estado; depois, o lugar na mata.
    const inicio = momento === 'abertura';
    painel.linhas([
      [f((inicio ? 448.8 : 181) + (inicio ? tempo * 6 : p.x * 0.3)), 'X-COORD'],
      [f((inicio ? 367.6 : 94) + p.z * 0.1 + (inicio ? tempo * 4 : 0)), 'Y-COORD'],
      [f(Math.max(0, (inicio ? 111.1 : 2.3 + (p.y - (segunda ? mapa.saida.y : 0)) * 1))), 'Z-COORD'],
    ]);
  }

  function atualizarRadar(): void {
    const r = tela.rumo;
    radar.rumo = (((180 - (r * 180) / Math.PI) % 360) + 360) % 360;
    const { x, z } = agora.posicao;
    const [seno, cosseno] = [Math.sin(r), Math.cos(r)];
    const noRadar = (px: number, pz: number): [number, number] => {
      const [dx, dz] = [px - x, pz - z];
      return [-dx * cosseno + dz * seno, dx * seno + dz * cosseno];
    };
    const contatos: Contato[] = [];
    const por = (px: number, pz: number, raio: number, tipo: Contato['tipo']) => {
      const [a, b] = noRadar(px, pz);
      if (Math.hypot(a, b) < radar.alcance + raio) contatos.push({ x: a, z: b, raio, tipo: tipo! });
    };
    const naMina = momento === 'mina' || momento === 'capotou';
    radar.alcance = naMina ? 34 : 24;
    if (!naMina) for (const a of mapa.arvores[segunda ? 'segunda' : 'primeira']) por(a.x, a.z, a.raio * 1.1, 'obstaculo');
    if (!segunda && !naMina) por(urso.x, urso.z, 0.8, 'pessoa');
    if (segunda) {
      for (const l of turma.todos) por(l.x, l.z, 0.7, 'pessoa');
      por(mapa.moradora.x, mapa.moradora.z, 0.7, 'pessoa');
    }
    const s0 = naMina ? carrinho.s : segunda ? trilho.fim : 0;
    const perto = naMina || z > EMBARQUE - 30 && !segunda || (segunda && z < mapa.saida.z + 26);
    const lados: [number, number][][] = [[], []];
    if (perto) {
      for (let s = s0 - 32; s < s0 + 34; s += 2.5) {
        if (s < -2 || s > trilho.fim || trilho.noVao(s)) continue;
        const ponto = trilho.em(s, carrinho.ramo);
        direitaDe(ponto.rumo, w);
        lados.forEach((lista, i) => lista.push(noRadar(ponto.posicao.x + w.x * (i * 1.8 - 0.9), ponto.posicao.z + w.z * (i * 1.8 - 0.9))));
      }
    }
    radar.trilhos = perto ? lados : [];
    radar.contatos = contatos;
  }

  function filmarAbertura(dt: number): void {
    const t = tempo;
    if (t < 2.6) {
      // De frente, da cintura para cima, como no clipe.
      const k = degrau(0, 2.6, t);
      v.set(visto.x + misturar(0.5, -0.35, k), visto.y + 1.42, visto.z + misturar(2.15, 1.9, k));
      w.set(visto.x + misturar(0.25, 0.1, k), visto.y + 1.28, visto.z);
      camera.mirar({ posicao: v, olhar: w, campo: 46, taxa: Infinity }, dt);
      return;
    }
    // Dá a volta por ele até as costas.
    const k = degrau(2.6, ABERTURA, t);
    const a = misturar(0, Math.PI - 0.12, k);
    const d = misturar(1.95, 3.7, k);
    v.set(visto.x - Math.sin(a) * d - (1 - k) * 0.35, visto.y + misturar(1.42, 1.95, k), visto.z + Math.cos(a) * d);
    w.set(visto.x + misturar(0.1, 0.45, k), visto.y + misturar(1.28, 1.2, k), visto.z);
    camera.mirar({ posicao: v, olhar: w, campo: misturar(46, 54, k), taxa: Infinity }, dt);
  }

  function filmar(dt: number): void {
    switch (momento) {
      case 'abertura':
        return filmarAbertura(dt);
      case 'mina':
      case 'embarque':
      case 'capotou':
        return filmarMina(dt);
      case 'voo':
        return tela.mirar(camera, visto, mapa.rumo(mapa.saida.z + 10), VISTA.voo, { chao, taxa: 5, taxaDaAltura: 5 }, dt);
      case 'escalada':
        return filmarEscalada(dt);
      case 'topo':
        return filmarTopo(dt);
      case 'mata': {
        const fuga = !segunda && urso.estado !== 'pastando';
        if (fuga) {
          // A câmera fica do lado em que o urso não está: ele nunca tapa o jogador.
          const r = rumoDaTela();
          const lado = (urso.x - visto.x) * Math.cos(r) - (urso.z - visto.z) * Math.sin(r);
          if (Math.abs(lado) > 0.5) ladoDaFuga = Math.sign(lado);
        }
        const vista = fuga ? { ...VISTA.fuga, volta: VISTA.fuga.volta * ladoDaFuga } : turma.ativa ? VISTA.roda : VISTA.trilha;
        const rolagem = andar.inclina * 0.12;
        const abre = degrau(5, 8, andar.rapidez) * 3;
        const olha = olharOUrso();
        // Virada para ele, a câmera sai para o outro lado: o jogador não tapa o urso.
        const abreLado = olha ? -Math.sign(olha) * Math.min(1, Math.abs(olha) * 4) * 1.9 : 0;
        return tela.mirar(camera, visto, rumoDaTela() + olha, { ...vista, campo: vista.campo + abre - Math.min(1, Math.abs(olha) * 4) * 15, desvio: vista.desvio + abreLado }, { chao, livre, rolagem, taxa: 2.4, taxaDoRumo: 3 }, dt);
      }
    }
  }

  /** Enquanto o urso se ergue, a câmera vira um pouco para ele. */
  function olharOUrso(): number {
    if (segunda || urso.estado !== 'erguendo' || urso.tempo < 0) return 0;
    const para = giroCurto(rumoDaTela(), Math.atan2(urso.x - visto.x, urso.z - visto.z));
    return limitar(para, -1.3, 1.3) * 0.8 * (1 - degrau(ERGUER - 0.5, ERGUER, urso.tempo));
  }

  function filmarMina(dt: number): void {
    const vista = { ...VISTA.mina, campo: VISTA.mina.campo + limitar(carrinho.velocidade - 14, 0, 7) * 1.3 };
    if (momento === 'capotou') {
      // Fica no eixo do túnel, atrás do carrinho: perseguindo o corpo, a câmera sairia pela parede na curva.
      const { posicao } = trilho.em(carrinho.s - 4.6 + 2.6 * degrau(0, CAPOTAR, tempo), carrinho.ramo, corpo);
      return camera.mirar({ posicao: v.copy(posicao).setY(posicao.y + 2.1), olhar: w.copy(visto).setY(visto.y + 0.3), campo: vista.campo, taxa: 7 }, dt);
    }
    // Olha um pouco para dentro da curva: dá para ver o que vem.
    const adiante = trilho.em(carrinho.s + 7, carrinho.ramo).rumo;
    if (carrinho.altura > 0.8) vista.altura += 0.5;
    vista.altura -= limitar(carrinho.ponto.subida, -0.3, 0.2) * 1.6;
    const treme = limitar((carrinho.velocidade - 12) / 9, 0, 1) * 0.02;
    if (momento === 'mina' && carrinho.altura <= 0) camera.tremer(treme * dt * 60 * 0.4);
    // Num salto a câmera não sobe pela pedra: o teto é o do trecho em que ela está. No salão do vão há folga.
    const onde = carrinho.s - vista.distancia;
    const teto = trilho.em(onde, carrinho.ramo).posicao.y + 2.95 + 5 * Math.exp(-(((onde - trilho.vao - 8.5) / 14) ** 4));
    tela.mirar(camera, visto, adiante, vista, { teto, rolagem: -carrinho.ponto.curva * 3.2 - carrinho.tombo * 0.25, taxa: 4, taxaDoRumo: 6, taxaDaAltura: 14 }, dt);
  }

  function filmarEscalada(dt: number): void {
    const { gigante } = mapa;
    const base = chao(gigante.x, gigante.z);
    const { h, a } = escalada;
    const r = raioDaGigante(h);
    // Começa de cima, com a roda de lenhadores ficando lá embaixo; depois passa para as costas.
    const k = degrau(6.5, 11, h);
    const cx = gigante.x - Math.sin(a) * (r + misturar(1.7, 4.6, k));
    const cz = gigante.z - Math.cos(a) * (r + misturar(1.7, 4.6, k));
    v.set(cx - Math.cos(a) * misturar(0.9, 0.9, k), base + h + misturar(5.6, 1.5, k), cz + Math.sin(a) * misturar(0.9, 0.9, k));
    w.set(gigante.x - Math.sin(a) * (r + misturar(0.9, 0.3, k)), base + h + misturar(0.2, 2.1, k), gigante.z - Math.cos(a) * (r + misturar(0.9, 0.3, k)));
    camera.mirar({ posicao: v, olhar: w, campo: misturar(60, 62, k), taxa: 5, taxaOlhar: 7 }, dt);
  }

  function filmarTopo(dt: number): void {
    const k = degrau(0, 3.6, tempo);
    v.set(visto.x + misturar(0.9, -0.55, k), visto.y + misturar(2.6, 1.7, k), visto.z - misturar(4.4, 2.35, k));
    w.set(visto.x + misturar(0.2, 0.35, k), visto.y + 1.25, visto.z + 1);
    camera.mirar({ posicao: v, olhar: w, campo: 54, taxa: 3.2 }, dt);
  }

  function ajustarSons(): void {
    const naMina = momento === 'mina';
    const v01 = limitar(carrinho.velocidade / 22, 0, 1);
    sons.trilho.ajustar(naMina && carrinho.altura <= 0 ? 0.1 + v01 * 0.4 : 0, 0.6 + v01 * 0.7);
    sons.vento.ajustar(naMina ? v01 * 0.18 : momento === 'topo' || momento === 'escalada' ? degrau(6, TOPO, escalada.h) * 0.3 : 0.06, naMina ? 1 : 0.7);
    let perto = 0;
    let gira = 1;
    if (segunda) {
      for (const l of turma.todos) {
        const d = Math.hypot(l.x - agora.posicao.x, l.z - agora.posicao.z, l.y - agora.posicao.y);
        perto = Math.max(perto, 1 / (1 + (d / 6) ** 2));
        if (l.estado === 'avisando' || l.estado === 'investindo') gira = 1.7;
      }
    }
    sons.serra.ajustar(turma.ativa ? perto * 0.4 : perto * 0.2, gira);
  }

  return {
    async carregar(progresso) {
      await cenario.carregar(progresso);
      cena.add(cenario.raiz, ...estrelas, personagem.raiz);
      cena.fog = cenario.nevoa;
      ensinarSons(som);
      sons = ouvir(som);
      progresso(1);
    },

    iniciar() {
      andar.por(0, 0, 0);
      posarAPe();
      carrinho.por(0, 0);
      porCarrinho();
      const vivos = { urso, turma, escalada, carrinho };
      // Duas vezes: a tela de abertura já desenha, e o desenho mistura a posição de antes com a de agora.
      for (let i = 0; i < 2; i++) {
        guardar();
        cenario.passo(0, vivos);
      }
      visto.copy(agora.posicao);
      tela.cortar(agora.posicao, 0, VISTA.trilha);
      momento = ctx.quieto ? 'mata' : 'abertura';
      painel.localizar(LONGITUDE, LATITUDE, radar);
    },

    passo(dt) {
      guardar();
      tempo += dt;
      pisca = Math.max(0, pisca - dt);
      switch (momento) {
        case 'abertura': {
          personagem.misturar({ parado: 1 }, 0.2);
          const pular = tempo > 0.4 && (entrada.apertou('pular') || entrada.apertou('acao'));
          if (tempo > ABERTURA || pular) {
            ir('mata');
            painel.aviso('GO!');
            tela.cortar(agora.posicao, mapa.rumo(3), VISTA.trilha);
          }
          break;
        }
        case 'mata':
          passoNaMata(dt);
          break;
        case 'embarque':
          passoDoEmbarque(dt);
          break;
        case 'mina':
          passoNaMina(dt);
          break;
        case 'capotou':
          passoDaCapotagem();
          break;
        case 'voo':
          passoDoVoo();
          break;
        case 'escalada':
          passoDaEscalada(dt);
          break;
        case 'topo':
          passoDoTopo(dt);
          break;
      }
      // Quem cai de vez aparece no chão antes do fim de jogo.
      if (acabou && momento !== 'capotou' && (momento !== 'mata' || (andar.estado !== 'caido' && andar.estado !== 'solto') || andar.firme)) ctx.falhar();
      linhas();
      atualizarRadar();
      ajustarSons();
      for (const e of estrelas) e.rotation.y += dt * 2.6;
      cenario.passo(dt, { urso, turma, escalada, carrinho });
    },

    desenhar(alfa, dt) {
      const { raiz } = personagem;
      raiz.position.lerpVectors(antes.posicao, agora.posicao, alfa);
      raiz.quaternion.slerpQuaternions(antes.giro, agora.giro, alfa);
      const protegido = Math.max(pisca, momento === 'mata' && andar.firme ? andar.protegido : 0);
      raiz.visible = !(protegido > 0.2 && Math.floor(protegido * 12) % 3 === 2);
      visto.copy(raiz.position);
      v.lerpVectors(antes.carro, agora.carro, alfa);
      q.slerpQuaternions(antes.giroDoCarro, agora.giroDoCarro, alfa);
      cenario.porCarrinho(v, q);
      personagem.atualizar(dt);
      if (momento === 'mina') {
        personagem.girarOsso('coluna', FRENTE, carrinho.pende * 0.25);
        agarrarABorda(v, q);
      }
      filmar(dt);
      cenario.desenhar(alfa, dt, camera.three, visto, momento, { urso, turma, escalada, carrinho });
    },

    encerrar() {
      for (const s of Object.values(sons ?? {})) s.parar();
      cenario.encerrar();
    },

    piloto,
  };

  // ---------------------------------------------------------------- robô

  /** Desvia de pilares no caminho e devolve o comando de tela. */
  function pilotoAPe(alvoX: number, alvoZ: number): Partial<Comandos> {
    const p = andar.posicao;
    let [dx, dz] = [alvoX - p.x, alvoZ - p.z];
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    let pular = false;
    for (const k of [1.6, 3.2]) {
      for (const c of mapa.perto(p.x + dx * k, p.z + dz * k)) {
        if (ehTora(c)) {
          if (k < 2 && Math.abs(p.z - (c.z1 + ((p.x - c.x1) / (c.x2 - c.x1)) * (c.z2 - c.z1))) < 2.3 && p.z < c.z1 + 1.5) pular = true;
          continue;
        }
        if (c === mapa.gigante || ehMuro(c)) continue;
        const [ex, ez] = [p.x - c.x, p.z - c.z];
        const longe = Math.hypot(ex, ez) || 1;
        const folga = longe - c.raio;
        if (folga > 2.4 || ex * dx + ez * dz > 0) continue;
        // Contorna pelo lado em que já está.
        const lado = Math.sign(ex * dz - ez * dx) || 1;
        dx += dz * lado * (2.4 - folga) * 0.7;
        dz += -dx * lado * (2.4 - folga) * 0.15;
      }
    }
    const n = Math.hypot(dx, dz) || 1;
    const r = rumoDaTela();
    const [seno, cosseno] = [Math.sin(r), Math.cos(r)];
    return { x: limitar((-dx * cosseno + dz * seno) / n, -1, 1), y: limitar((dx * seno + dz * cosseno) / n, -1, 1), pular };
  }

  function piloto(): Partial<Comandos> {
    const p = andar.posicao;
    if (momento === 'mata') {
      if (parado > 2.5) return { x: Math.floor(tempo) % 2 ? 1 : -1, y: -0.5 };
      const z = p.z + 5;
      let x = mapa.centro(z);
      if (!segunda && Math.abs(z - URSO.z) < 16) x -= mapa.urso.lado * 4;
      if (segunda && Math.abs(z - mapa.moradora.z) < 9) x = mapa.moradora.x - 1.6;
      for (const e of estrelas) {
        const falta = e.position.z - p.z;
        if (e.visible && falta > 0.3 && falta < 11 && Math.abs(e.position.x - p.x) < 6) x = e.position.x;
      }
      const comandos = segunda && z > mapa.saida.z + LONGE.clareira - RAIO_DA_CLAREIRA
        ? pilotoAPe(mapa.gigante.x, mapa.gigante.z)
        : pilotoAPe(x, z);
      const bote = !segunda && urso.estado === 'bote' && Math.hypot(urso.x - p.x, urso.z - p.z) < 4.2;
      const serra = turma.todos.some(l => l.estado === 'investindo' && Math.hypot(l.x - p.x, l.z - p.z) < 3.4);
      return { ...comandos, especial: (bote || serra) && andar.estado === 'solto' };
    }
    if (momento === 'mina') {
      const { proximo, ponto, velocidade } = carrinho;
      const forca = velocidade * velocidade * ponto.curva * 0.5;
      let x = limitar(-forca / 3.3 - carrinho.tombo * 2.5, -1, 1);
      if (Math.abs(trilho.bifurca - carrinho.s) < 6) x = trilho.ramoDaEstrela * 0.5;
      return {
        x,
        especial: proximo?.tipo === 'viga' && proximo.falta < 9,
        pular: proximo?.tipo === 'pedra' && proximo.falta < 5.2,
      };
    }
    if (momento === 'escalada') {
      const raio = raioDaGigante(escalada.h) + 0.4;
      const perigosos = [
        ...escalada.tocos.filter(t => t.h > escalada.h - 0.2 && t.h < escalada.h + 4.2),
        ...escalada.quedas.filter(c => !c.passou),
      ];
      const passa = (a: number) => perigosos.every(t => Math.abs(a - t.a) * raio > 0.72);
      let alvo = escalada.a;
      for (let k = 0; k < 26 && !passa(alvo); k++) {
        const a = escalada.a + Math.ceil(k / 2) * 0.1 * (k % 2 ? 1 : -1);
        // Toco na altura do corpo não se atravessa: só vale o lado em que já está.
        const barrado = escalada.tocos.some(t => t.h > escalada.h && t.h < escalada.h + 1.8 && (t.a - escalada.a) * (t.a - a) < 0);
        if (Math.abs(a) <= VOLTA && !barrado) alvo = a;
      }
      const falta = alvo - escalada.a;
      const livre = passa(escalada.a);
      return { x: limitar(falta * 12, -1, 1), y: livre ? 1 : 0.1, pular: livre && Math.floor(tempo * 6) % 8 === 0 };
    }
    return {};
  }
}
