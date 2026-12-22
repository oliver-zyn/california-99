import { ColorManagement } from 'three';

/**
 * As contas de luz são feitas direto nos valores da tela, como nos programas de 1999: a sombra
 * cai rápido para o preto e a cor escrita no código é a que aparece. Importe antes de tudo.
 */
ColorManagement.enabled = false;
