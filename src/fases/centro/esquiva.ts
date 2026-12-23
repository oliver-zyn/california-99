import { Vector3 } from 'three';
import { degrau } from '../../motor/contas';
import type { Personagem } from '../../motor/personagem';
import { alturaDe, ateBater, CORPO, type Perigo, RAIO_DO_CRISTAL } from './roteiro';

const PONTAS = ['cabeca', 'braco_E', 'braco_D', 'antebraco_E', 'antebraco_D', 'mao_E', 'mao_D', 'canela_E', 'canela_D', 'pe_E', 'pe_D'] as const;
/** Entre a junta e a pele, mais os bojos da pedra. */
const FOLGA = 0.3;
/** Metros de altura em que ele já se afasta, antes de a peça chegar e depois de passar. */
const ANTES = 7;
/** Do quadril à ponta dos dedos ou dos pés, na altura. */
const ALCANCE = 1.3;
/** Mais longe do meio do poço que isto, a mão encostaria na parede. */
const PAREDE = 7.3;

const meiaAltura = (o: Perigo) => ('raio' in o ? o.raio : o.tipo === 'cristal' ? RAIO_DO_CRISTAL : 1.2);
const pontos = PONTAS.map(() => new Vector3());
const fora = { x: 0, y: 0 };
const nada = { x: 0, y: 0 };

/**
 * O choque só olha o quadril. Quando a peça passa rente, isto diz quanto o corpo desenhado se afasta para nenhum
 * braço, perna ou cabeça entrar nela. Escreve em `saida`, no plano; `quadril` é o ponto do choque.
 */
export function esquivar(p: Personagem, perigos: readonly Perigo[], quadril: Vector3, saida: Vector3): Vector3 {
  saida.set(0, 0, 0);
  let medido = false;
  for (const o of perigos) {
    const alto = alturaDe(o, quadril.y);
    const peso = degrau(ANTES, 0, Math.abs(alto - quadril.y) - meiaAltura(o) - ALCANCE);
    if (peso <= 0) continue;
    // Quem vai bater não foge: a peça acerta o corpo onde ele está.
    const livre = degrau(0, 0.15, ateBater(o, quadril.x, alto, quadril.z, fora, alto));
    if (livre <= 0) continue;
    if (!medido) {
      medido = true;
      p.raiz.updateWorldMatrix(true, true);
      PONTAS.forEach((nome, i) => p.osso(nome)?.getWorldPosition(pontos[i]!));
    }
    let anda = 0;
    for (let volta = 0; volta < 3; volta++) {
      let falta = 0;
      for (const { x, z } of pontos) falta = Math.max(falta, FOLGA - CORPO - ateBater(o, x + fora.x * anda, alto, z + fora.y * anda, nada, alto));
      anda += falta;
    }
    saida.x += fora.x * anda * peso * livre;
    saida.z += fora.y * anda * peso * livre;
  }
  const r = Math.hypot(quadril.x + saida.x, quadril.z + saida.z);
  const antes = Math.max(PAREDE, Math.hypot(quadril.x, quadril.z));
  if (r > antes) {
    saida.x = ((quadril.x + saida.x) * antes) / r - quadril.x;
    saida.z = ((quadril.z + saida.z) * antes) / r - quadril.z;
  }
  return saida;
}
