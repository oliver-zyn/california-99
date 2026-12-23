import type { FichaFase } from '../../motor/tipos';

export default {
  id: 'estudio', nome: 'STUDIO', ordem: 5, personagem: 'milo',
  controles: {
    'a pé': [
      ['mover', 'CORRER'],
      ['pular', 'SALTAR'],
      ['acao', 'EMPURRAR'],
      ['especial', 'DISPARAR'],
    ],
    preso: [
      ['pular', 'SE SOLTAR'],
    ],
  },
} satisfies FichaFase;
