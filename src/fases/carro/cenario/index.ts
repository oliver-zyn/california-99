import { Group, type Mesh, type Object3D, type PerspectiveCamera, type Scene, Vector3 } from 'three';
import type { CameraJogo } from '../../../motor/camera';
import { degrau, Mola } from '../../../motor/contas';
import type { Carro } from '../carro';
import { COLINA, LADEIRAS, PARQUE, type Percurso, SAIDA, SALTO } from '../percurso';
import type { Transito } from '../transito';
import { Ambiente } from './ambiente';
import { materiaisDeArvore, plantar, type Planta } from './arvores';
import { erguerCidade } from './cidade';
import { erguerColina } from './colina';
import { criarMateriais } from './materiais';
import { erguerPonte } from './ponte';
import { erguerParque, erguerRio, erguerRosquinha, type LuzDoFundo } from './rio';
import { erguerViaduto } from './viaduto';
import { Pedestres, Quebraveis } from './vida';

/** Malha que a placa de vídeo ainda não recebeu. `corta`: some quando sai do quadro. */
interface Fria {
  malha: Object3D;
  grupo: Group;
  corta: boolean;
}

/** Tudo o que não é o carro do jogador, do primeiro cabo da ponte ao letreiro da colina. */
export class Cenario extends Group {
  readonly #ambiente: Ambiente;
  readonly #trechos: { grupo: Group; de: number; ate: number }[] = [];
  readonly #amassa = new Mola(40, 3);
  readonly #frente = new Vector3();
  #quebraveis!: Quebraveis;
  #pedestres!: Pedestres;
  #rosquinha!: Mesh;
  #camera!: PerspectiveCamera;
  readonly #frias: Fria[] = [];
  #mornas: Fria[] = [];
  #luzDoFundo!: LuzDoFundo;
  #embalo = { value: 0 };

  constructor(
    readonly pista: Percurso,
    readonly transito: Transito,
    readonly semente: number,
  ) {
    super();
    this.#ambiente = new Ambiente(pista.ponto(SAIDA - 14, 0, new Vector3()));
  }

  set aoQuebrar(ouvir: Quebraveis['aoQuebrar']) {
    this.#quebraveis.aoQuebrar = ouvir;
  }

  async montar(cena: Scene, camera: CameraJogo, pausa: (parte: number) => Promise<void>): Promise<void> {
    const { pista, semente } = this;
    this.#camera = camera.three;
    this.#ambiente.ligar(cena);
    this.add(this.#ambiente);
    await pausa(0.25);
    const m = criarMateriais();
    this.#embalo = m.embalo;
    await pausa(0.5);
    const folhas = materiaisDeArvore();
    const plantas: Planta[] = [];
    /** `de` e `ate`: de onde a onde o jogador consegue ver o trecho. */
    const trecho = (de: number, ate: number, ...partes: Group[]) => {
      const grupo = new Group().add(...partes);
      this.#trechos.push({ grupo, de, ate });
      this.add(grupo);
    };
    trecho(-200, 1150, erguerPonte(pista, m));
    await pausa(0.55);
    trecho(-200, LADEIRAS + 60, erguerViaduto(pista, m, semente));
    await pausa(0.62);
    trecho(1150, COLINA + 900, erguerCidade(pista, m, semente, plantas));
    await pausa(0.7);
    const { grupo, malha } = erguerRosquinha(pista, m);
    this.#rosquinha = malha;
    const rio = erguerRio(pista, m, semente);
    this.#luzDoFundo = rio.luz;
    trecho(LADEIRAS - 120, COLINA + 260, erguerParque(pista, m, semente, plantas), rio.grupo, grupo);
    await pausa(0.78);
    trecho(PARQUE - 200, 9999, erguerColina(pista, m, semente, plantas));
    await pausa(0.88);
    const mata = plantar(plantas, semente, folhas);
    this.add(mata);
    this.#quebraveis = new Quebraveis(pista, this.transito, m, semente);
    this.#pedestres = new Pedestres(pista, semente);
    trecho(-200, COLINA + 60, this.#quebraveis);
    trecho(SALTO - 200, COLINA + 60, this.#pedestres);
    for (const grupo of [mata, ...this.#trechos.map(t => t.grupo)]) {
      grupo.traverse(o => {
        if ((o as Mesh).isMesh) this.#frias.push({ malha: o, grupo, corta: o.frustumCulled });
      });
    }
    await pausa(0.95);
  }

  /** Desenha umas poucas malhas por quadro logo no começo: a placa recebe tudo antes, e nenhum trecho engasga ao aparecer. */
  #aquecer(): void {
    for (const { malha, corta } of this.#mornas) malha.frustumCulled = corta;
    this.#mornas = this.#frias.splice(-4);
    for (const { malha, grupo } of this.#mornas) {
      grupo.visible = malha.visible = true;
      malha.frustumCulled = false;
    }
  }

  quebrarCancela(s: number, u: number, velocidade: Vector3): void {
    this.#quebraveis.quebrarCancela(s, u, velocidade);
  }

  amassarRosquinha(_u: number, alto: number): void {
    this.#amassa.velocidade = alto > 0 ? 3 : -3;
  }

  get claroDoCarro(): number {
    return this.#ambiente.claroDoCarro;
  }

  espumar(onde: Vector3): void {
    this.#ambiente.espumar(onde);
  }

  passo(dt: number, carro: Carro): void {
    this.#quebraveis.passo(dt, carro);
    this.#pedestres.passo(dt, carro);
    this.#amassa.passo(0, dt);
  }

  desenhar(carro: Carro, visto: Vector3, alfa: number, dt: number): void {
    const { s } = carro.lugar;
    for (const { grupo, de, ate } of this.#trechos) grupo.visible = s >= de && s < ate;
    this.#quebraveis.desenhar(alfa);
    this.#pedestres.desenhar(s);
    this.#rosquinha.rotation.x = this.#amassa.valor * 0.4;
    this.#frente.set(Math.sin(carro.rumo), 0, Math.cos(carro.rumo));
    this.#embalo.value = degrau(14, 46, carro.rapidez);
    this.#luzDoFundo.tempo.value += dt;
    this.#luzDoFundo.carro.value.copy(visto);
    this.#luzDoFundo.rumo.value.set(this.#frente.x, this.#frente.z);
    this.#ambiente.atualizar(s, visto, this.#frente, this.#camera, dt);
    this.#aquecer();
  }
}
