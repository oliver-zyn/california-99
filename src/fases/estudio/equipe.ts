import { type PerspectiveCamera, type Scene, Vector3 } from 'three';
import { aproximar, giroCurto, limitar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';
import { type Corredor, RAIO } from '../calcada/corredor';
import { Pessoa, POR_CIMA } from '../calcada/multidao';
import type { Mundo } from '../calcada/mundo';
import type { Elenco } from './elenco';
import { type Alguem, type IdSala, PORTAS, salaEm, type Trilho } from './mapa';
import { POSES, type Postura } from './poses';

const ALCANCE = 0.92;
const APERTOS = 4;
/** Depois disso sem se soltar, o jogador é posto para fora. */
const PACIENCIA = 2.8;
const VIGIA = 13;
const olhar = new Vector3();

export interface AvisosDaEquipe {
  esbarrou(p: Membro): void;
  agarrou(p: Membro): void;
  soltou(p: Membro): void;
  expulsou(p: Membro): void;
  derrubou(p: Membro): void;
  saltou(p: Membro): void;
}

export class Membro extends Pessoa {
  sala: IdSala;
  /** Já viu o jogador: agora corre atrás. */
  alerta = false;
  /** Quanto do trilho já andou. */
  s = 0;
  /** Ponto do trilho perto de onde vigia. */
  origem = 0;

  constructor(
    readonly alguem: Alguem,
    figura: Pessoa['figura'],
    sorteio: Sorteio,
    readonly postura: Postura | null = null,
  ) {
    super({ papel: alguem.papel === 'figurante' ? 'parado' : 'agente', x: alguem.x, z: alguem.z, sentido: 1, rapidez: alguem.papel === 'perseguidor' ? 5.75 : 4.9 }, figura, sorteio);
    this.rumo = this.rumoAntes = alguem.rumo;
    this.sala = alguem.sala;
  }

  get persegue(): boolean {
    return this.alguem.papel !== 'figurante';
  }
}

/** Seguranças e equipe do estúdio: uns vigiam, outros correm atrás pelo mesmo caminho do jogador. */
export class Equipe {
  readonly pessoas: Membro[] = [];
  readonly ativas: Membro[] = [];
  #segurando: Membro | null = null;
  #apertos = 0;
  #tempoPreso = 0;
  /** O jogador acabou de voltar e ainda não andou: ninguém vai até ele. */
  #espera = false;

  constructor(
    private readonly mundo: Mundo,
    private readonly trilho: Trilho,
    private readonly avisos: AvisosDaEquipe,
  ) {}

  povoar(cena: Scene, elenco: Elenco, lista: readonly Alguem[], semente: number): void {
    const s = new Sorteio(semente * 23 + 9);
    for (const a of lista) {
      const { figura, postura } = elenco.criar(a, s);
      const p = new Membro(a, figura, s, postura);
      p.origem = this.trilho.onde(a.x, a.z, 0, this.trilho.fim);
      p.figura.raiz.visible = false;
      cena.add(p.figura.raiz);
      this.pessoas.push(p);
    }
  }

  passo(dt: number, jogador: Corredor, sala: IdSala, s: number, apertou: boolean): void {
    const { posicao: j } = jogador;
    if (jogador.rapidez > 1.5) this.#espera = false;
    this.ativas.length = 0;
    for (const p of this.pessoas) {
      p.antes.copy(p.posicao);
      p.rumoAntes = p.rumo;
      const longe = Math.hypot(j.x - p.posicao.x, j.z - p.posicao.z);
      p.acordada = longe < 48 && (p.sala === sala || PORTAS.some(q => (q.de === sala && q.para === p.sala) || (q.para === sala && q.de === p.sala)));
      if (!p.acordada) continue;
      this.ativas.push(p);
      this.#mover(p, dt, jogador, s, longe);
    }
    this.#separar();
    for (const p of this.ativas) this.#encostar(p, jogador);
    this.#segurar(dt, jogador, apertou);
  }

  #mover(p: Membro, dt: number, jogador: Corredor, s: number, longe: number): void {
    p.tempo += dt;
    const { posicao: q, velocidade: v } = p;
    if (p.fora || p.estado === 'empurrado') {
      v.multiplyScalar(Math.exp(-3.5 * dt));
      q.addScaledVector(v, dt);
      if (p.estado === 'empurrado') {
        p.tocar('tropecar', 0.08, 1.3);
        if (p.tempo > 0.8) p.mudar('normal');
      } else if (p.estado === 'caido') {
        p.tocar('caido', 0.18);
        if (p.tempo > 2.4) p.mudar('levantando');
      } else {
        p.tocar('levantar', 0.15);
        if (p.tempo > 1.5) p.mudar('normal');
      }
      this.mundo.resolver(q, 0.28);
      q.y = 0;
      return;
    }
    if (p.estado === 'segurando') return;
    if (!p.persegue) {
      const faz = p.alguem.faz ?? 'parado';
      p.tocar(POSES[faz]?.clipe ?? faz);
      return;
    }
    const { posicao: j } = jogador;
    if (!this.#espera && !p.alerta && longe < VIGIA && p.sala === salaEm(j.x, j.z, p.sala)) p.alerta = true;
    let [vx, vz] = [0, 0];
    if (p.alerta && !this.#espera && p.estado !== 'desistiu' && jogador.estado !== 'caido') {
      p.s = this.trilho.onde(q.x, q.z, p.s || s);
      const atras = s - p.s;
      // Perto, vai direto; longe, segue o trilho, que contorna parede e porta.
      const [ax, az] = longe < 6 ? [j.x, j.z] : this.trilho.ponto(p.s + 3.5);
      const d = Math.hypot(ax - q.x, az - q.z) || 1;
      const vigia = p.alguem.papel === 'pega' && atras < 0.5;
      const rapidez = vigia ? Math.min(3.1, 1.2 + longe) : longe > 11 ? p.dados.rapidez + 1.3 : p.dados.rapidez;
      [vx, vz] = [((ax - q.x) / d) * rapidez, ((az - q.z) / d) * rapidez];
      if (vigia && longe > 6) {
        // Ainda não passou por ele: fecha o caminho e espera.
        const quer = limitar(j.x - q.x, -1, 1);
        [vx, vz] = [Math.abs(Math.sin(this.trilho.rumo(s))) < 0.7 ? quer * 2 : 0, Math.abs(Math.sin(this.trilho.rumo(s))) < 0.7 ? 0 : limitar(j.z - q.z, -1, 1) * 2];
      }
      // Cansa: quem só vigia persegue por pouco tempo e não sai da sala.
      if (p.alguem.papel === 'pega' && (atras > 13 || p.sala !== salaEm(q.x, q.z, p.sala))) p.mudar('desistiu');
      if (atras > 40) p.mudar('desistiu');
    }
    v.x = aproximar(v.x, vx, 6, dt);
    v.z = aproximar(v.z, vz, 6, dt);
    q.addScaledVector(v, dt);
    const batida = this.mundo.resolver(q, 0.32);
    if (batida && batida.solido.topo < 1.2 && p.alerta && p.estado === 'normal') {
      // Barreira baixa ele passa por cima com a mão: sem isso, ficaria marchando contra ela.
      q.x -= batida.nx * 3.2 * dt;
      q.z -= batida.nz * 3.2 * dt;
    }
    q.y = aproximar(q.y, this.mundo.chao(q.x, q.z, q.y + 1), 14, dt);
    p.sala = p.alguem.papel === 'perseguidor' ? salaEm(q.x, q.z, p.sala) : p.sala;
    const rapidez = Math.hypot(v.x, v.z);
    if (p.alerta) p.rumo += giroCurto(p.rumo, Math.atan2(j.x - q.x, j.z - q.z)) * (1 - Math.exp(-7 * dt));
    if (rapidez > 0.5) p.andar(rapidez);
    // De longe, quem vigia já acena com os dois braços: dá para ver onde está o perigo.
    else p.tocar(p.alerta && longe > 3 && p.estado === 'normal' ? 'vitoria' : 'parado');
  }

  #separar(): void {
    const { ativas } = this;
    for (let i = 0; i < ativas.length; i++) {
      for (let k = i + 1; k < ativas.length; k++) {
        const [a, b] = [ativas[i]!, ativas[k]!];
        const [dx, dz] = [b.posicao.x - a.posicao.x, b.posicao.z - a.posicao.z];
        const d = Math.hypot(dx, dz);
        if (d >= 0.66 || d < 1e-5) continue;
        const meio = ((0.66 - d) / d) * 0.5;
        if (a.persegue) a.posicao.set(a.posicao.x - dx * meio, a.posicao.y, a.posicao.z - dz * meio);
        if (b.persegue) b.posicao.set(b.posicao.x + dx * meio, b.posicao.y, b.posicao.z + dz * meio);
      }
    }
  }

  #encostar(p: Membro, jogador: Corredor): void {
    if (p.fora || p.estado === 'segurando') return;
    const { posicao: j, velocidade: v } = jogador;
    const [dx, dz] = [j.x - p.posicao.x, j.z - p.posicao.z];
    const d = Math.hypot(dx, dz);
    if (Math.abs(j.y - p.posicao.y) >= POR_CIMA) {
      if (d < 0.85 && p.persegue && !p.saltada) {
        p.saltada = true;
        this.avisos.saltou(p);
      }
      return;
    }
    if (jogador.estado === 'caido' || jogador.estado === 'levantando' || d < 1e-5) return;
    const [nx, nz] = [dx / d, dz / d];
    if (p.persegue && p.estado === 'normal' && jogador.estado !== 'preso' && d < ALCANCE) {
      if (jogador.empurrando > 0) {
        p.velocidade.set(-nx * 3.4 + v.x * 0.25, 0, -nz * 3.4 + v.z * 0.25);
        p.mudar('caido');
        this.avisos.derrubou(p);
        return;
      }
      if (jogador.protegido <= 0) {
        this.#segurando = p;
        this.#apertos = this.#tempoPreso = 0;
        p.mudar('segurando');
        jogador.prender();
        this.avisos.agarrou(p);
        return;
      }
    }
    const junto = p.raio + RAIO;
    if (d >= junto) return;
    const contra = -(v.x * nx + v.z * nz);
    j.x += nx * (junto - d);
    j.z += nz * (junto - d);
    if (contra > 0) {
      v.x += nx * contra * 0.9;
      v.z += nz * contra * 0.9;
    }
    if (contra > 3.4 && jogador.protegido <= 0) {
      if (p.persegue) p.mudar('empurrado');
      this.avisos.esbarrou(p);
    }
  }

  #segurar(dt: number, jogador: Corredor, apertou: boolean): void {
    const p = this.#segurando;
    if (!p) return;
    this.#tempoPreso += dt;
    if (apertou) this.#apertos++;
    const { posicao: j } = jogador;
    const giro = Math.atan2(j.x - p.posicao.x, j.z - p.posicao.z);
    p.rumo += giroCurto(p.rumo, giro) * (1 - Math.exp(-10 * dt));
    jogador.rumo += giroCurto(jogador.rumo, giro + Math.PI) * (1 - Math.exp(-10 * dt));
    const k = 1 - Math.exp(-12 * dt);
    p.posicao.x += (j.x - Math.sin(giro) * 0.86 - p.posicao.x) * k;
    p.posicao.z += (j.z - Math.cos(giro) * 0.86 - p.posicao.z) * k;
    p.velocidade.set(0, 0, 0);
    p.tocar('empurrar', 0.15);
    if (jogador.estado !== 'preso') {
      this.#segurando = null;
      p.mudar('normal');
    } else if (this.#apertos >= APERTOS) {
      this.#segurando = null;
      p.mudar('caido');
      p.velocidade.set(-Math.sin(giro) * 2.6, 0, -Math.cos(giro) * 2.6);
      jogador.soltar();
      this.avisos.soltou(p);
    } else if (this.#tempoPreso > PACIENCIA) {
      this.#segurando = null;
      p.mudar('normal');
      this.avisos.expulsou(p);
    }
  }

  /** Um passo em que ninguém persegue: quem corria para e olha. */
  assistir(): void {
    for (const p of this.ativas) {
      p.antes.copy(p.posicao);
      p.rumoAntes = p.rumo;
      if (p.persegue) p.tocar('parado');
    }
  }

  /** Solta o jogador, se alguém o segura. */
  largar(jogador: Corredor): void {
    if (!this.#segurando) return;
    this.#segurando.mudar('normal');
    this.#segurando = null;
    jogador.soltar();
  }

  /** O jogador voltou para uma porta: quem estava em cima dele volta para o lugar. */
  recuar(s: number): void {
    this.#segurando = null;
    this.#espera = true;
    for (const p of this.pessoas) {
      if (!p.persegue) continue;
      p.mudar('normal');
      p.velocidade.set(0, 0, 0);
      // Quem persegue recomeça atrás do jogador, mas nunca antes de onde vigiava.
      const atras = Math.max(0, s - 11);
      if (p.alguem.papel === 'pega' || atras < p.origem) {
        p.posicao.set(p.alguem.x, 0, p.alguem.z);
        p.sala = p.alguem.sala;
        p.alerta = false;
      } else {
        const [x, z] = this.trilho.ponto(atras);
        p.posicao.set(x + p.fase * 0.2 - 0.6, 0, z);
        p.sala = salaEm(x, z, p.sala);
      }
      p.antes.copy(p.posicao);
      p.s = 0;
    }
  }

  desenhar(alfa: number, dt: number): void {
    for (const p of this.pessoas) {
      const { raiz, corpo } = p.figura;
      raiz.visible = p.acordada;
      if (!p.acordada) continue;
      raiz.position.lerpVectors(p.antes, p.posicao, alfa);
      raiz.rotation.y = p.rumoAntes + giroCurto(p.rumoAntes, p.rumo) * alfa;
      corpo?.atualizar(dt);
      p.postura?.vestir();
    }
  }

  /** Tira do desenho quem está atrás da câmera e quem ficaria com a lente dentro do corpo. */
  enquadrar(camera: PerspectiveCamera): void {
    camera.getWorldDirection(olhar);
    for (const { figura, persegue } of this.ativas) {
      const { x, z } = figura.raiz.position;
      const [dx, dz] = [x - camera.position.x, z - camera.position.z];
      if (dx * olhar.x + dz * olhar.z < -1.5 || Math.hypot(dx, dz) < (persegue ? 1.25 : 0.6)) figura.raiz.visible = false;
    }
  }
}
