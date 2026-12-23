import type { FichaFase } from '../../motor/tipos';

export default {
  id: 'calcada', nome: 'BOULEVARD', ordem: 1, personagem: 'milo',
  controles: {
    'a pé': [
      ['mover', 'CORRER'],
      ['pular', 'SALTAR'],
      ['acao', 'EMPURRAR'],
      ['especial', 'DISPARAR'],
    ],
    preso: [
      ['pular', 'APERTE SEM PARAR'],
    ],
  },
} satisfies FichaFase;
