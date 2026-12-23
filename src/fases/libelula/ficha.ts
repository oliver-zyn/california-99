import type { FichaFase } from '../../motor/tipos';

export default {
  id: 'libelula', nome: 'DRAGONFLY', ordem: 8, personagem: 'dutch',
  controles: {
    voo: [
      ['mover', 'VOAR'],
      ['pular', 'VOAR DE LADO'],
      ['especial', 'ACELERAR'],
      ['acao', 'OLHAR DE FRENTE'],
    ],
  },
} satisfies FichaFase;
