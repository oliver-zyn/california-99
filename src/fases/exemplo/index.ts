import { Mesh, MeshPhongMaterial, PlaneGeometry, Vector3 } from 'three';
import { limitar, misturar } from '../../motor/contas';
import { criarCeu } from '../../motor/efeitos/ceu';
import { pintarTextura, repetir } from '../../motor/efeitos/texturas';
import { criarEstrela } from '../../motor/estrela';
import { luzAmbiente, Sol } from '../../motor/luz';
import { Radar } from '../../motor/painel/instrumentos';
import { ruido } from '../../motor/sorteio';
import type { Contexto, Fase } from '../../motor/tipos';

const FIM = 60;

/** Fase mínima: corra até o fim da pista e pegue a estrela no caminho. Copie esta pasta para começar. */
export default function exemplo(ctx: Contexto): Fase {
  const { cena, personagem, camera, entrada, controles, painel, placar, som, sorteio } = ctx;
  const antes = new Vector3();
  const agora = new Vector3();
  const olho = new Vector3();
  const alvo = new Vector3();
  const radar = new Radar();
  const sol = new Sol({ direcao: new Vector3(0.5, 1, 0.4), sombra: 40 });
  const estrela = criarEstrela();
  let velocidade = 0;

  return {
    async carregar() {
      const areia = pintarTextura(128, 128, (u, v) => {
        const g = 0.55 + ruido(u * 32, v * 32, 1, 32) * 0.12;
        return [g * 1.2, g, g * 0.7];
      });
      const chao = new Mesh(new PlaneGeometry(200, 200), new MeshPhongMaterial({ map: repetir(areia, 50) }));
      chao.rotation.x = -Math.PI / 2;
      chao.receiveShadow = true;
      cena.add(criarCeu({ topo: '#2a35a0', horizonte: '#8fa0f0', sol: sol.direcao }), chao, sol, sol.target);
      cena.add(luzAmbiente('#8fa0f0', 0.25));
      estrela.position.set(sorteio.entre(-3, 3), 1.2, FIM / 2);
      cena.add(estrela, personagem.raiz);
    },

    iniciar() {
      personagem.tocar('correr');
      painel.localizar(-118.33, 34.1, radar);
      controles.modo('a pé');
    },

    passo(dt) {
      antes.copy(agora);
      velocidade = misturar(velocidade, 7 + entrada.mover.y * 3, dt * 4);
      agora.x = limitar(agora.x - entrada.mover.x * 5 * dt, -8, 8);
      agora.z += velocidade * dt;
      personagem.acompanhar(velocidade);
      estrela.rotation.y += dt * 3;
      if (estrela.visible && agora.distanceTo(estrela.position) < 1.6) {
        estrela.visible = false;
        placar.estrela();
        som.tocar('estrela');
        painel.bonus();
      }
      radar.contatos = estrela.visible
        ? [{ x: agora.x - estrela.position.x, z: estrela.position.z - agora.z, raio: 1, tipo: 'pessoa' }]
        : [];
      painel.linhas([
        [agora.x.toFixed(1), 'X-COORD'],
        [agora.z.toFixed(1), 'Y-COORD'],
      ]);
      if (agora.z > FIM) ctx.concluir();
    },

    desenhar(alfa, dt) {
      personagem.raiz.position.lerpVectors(antes, agora, alfa);
      personagem.atualizar(dt);
      sol.seguir(personagem.raiz.position);
      alvo.copy(personagem.raiz.position);
      olho.set(alvo.x * 0.6, 2.2, alvo.z - 5);
      alvo.y = 1.2;
      camera.mirar({ posicao: olho, olhar: alvo, taxa: Infinity }, dt);
    },

    encerrar() {},

    piloto: () => ({ x: limitar(agora.x - estrela.position.x, -1, 1), y: 1 }),
  };
}
