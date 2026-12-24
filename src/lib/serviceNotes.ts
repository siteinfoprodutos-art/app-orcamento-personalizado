export const ATALHOS_OBSERVACOES_SERVICO = [
  'Inclui limpeza da obra',
  'Material por conta do cliente',
  'Não inclui acabamento',
  'Garantia de 90 dias',
  'Prazo a combinar',
] as const;

export function obterPlaceholderDetalhamento(categoriaNome: string): string {
  const norm = categoriaNome.toLowerCase().trim();
  if (norm.includes('eletr')) {
    return 'Ex: Trocar a fiação da cozinha, instalar 6 tomadas e 2 pontos de luz no teto.';
  }
  if (norm.includes('hidraul') || norm.includes('encan')) {
    return 'Ex: Instalar tubulação de esgoto, vaso sanitário e ponto de chuveiro no banheiro.';
  }
  if (norm.includes('pint')) {
    return 'Ex: Lixar paredes, aplicar fundo preparador e 2 demãos de tinta acrílica.';
  }
  if (norm.includes('alven') || norm.includes('pedreir')) {
    return 'Ex: Erguer parede de alvenaria de 12 m² com blocos cerâmicos e chapisco.';
  }
  if (norm.includes('gesso') || norm.includes('drywall')) {
    return 'Ex: Montar estrutura metálica, fixar placas de gesso acartonado e fazer o rejunte.';
  }
  return `Ex: Execução de ${categoriaNome.toLowerCase()}, instalação, acabamento e ajustes finais.`;
}
