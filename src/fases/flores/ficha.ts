import type { FichaFase } from '../../motor/tipos';

export default {
  id: 'flores', nome: 'FREE FALL', ordem: 9, personagem: 'ray',
  controles: {
    queda: [
      ['mover', 'DESVIAR'],
      ['pular', 'FREAR'],
      ['especial', 'MERGULHAR'],
    ],
    'a pé': [
      ['mover', 'CORRER'],
      ['pular', 'SALTAR'],
      ['especial', 'DISPARAR'],
    ],
  },
} satisfies FichaFase;
