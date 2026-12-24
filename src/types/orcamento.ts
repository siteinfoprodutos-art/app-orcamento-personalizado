export type StatusOrcamento = 'rascunho' | 'pendente' | 'aprovado' | 'recusado';

export type ResponsavelMateriais = 'profissional' | 'cliente';

export type TipoItemOrcamento = 'material' | 'mao_de_obra';

export type TipoCampoDinamico =
  | 'numero'
  | 'moeda'
  | 'texto'
  | 'selecao'
  | 'grupo_repetivel';

export interface OpcaoSelecao {
  valor: string;
  label: string;
}

export interface CampoDefinicao {
  chave: string;
  label: string;
  tipo: TipoCampoDinamico;
  obrigatorio: boolean;
  placeholder?: string;
  unidade?: string;
  dica?: string;
  padrao?: unknown;
  min?: number;
  max?: number;
  passo?: number;
  opcoes?: OpcaoSelecao[];
  subcampos?: CampoDefinicao[];
  botaoAdicionar?: string;
}

export interface Categoria {
  id: string;
  nome: string;
  icone: string | null;
  campos: unknown;
}

export type PagamentoStatus = 'pendente' | 'parcial' | 'pago';

export type TipoFormaPagamento =
  | 'pix'
  | 'dinheiro'
  | 'cartao_credito'
  | 'cartao_debito'
  | 'transferencia'
  | 'boleto'
  | 'outro';

export type TipoChavePix = 'cpf' | 'cnpj' | 'telefone' | 'email' | 'aleatoria';

export interface DetalhesPix {
  tipo_chave: TipoChavePix;
  chave: string;
  nome_beneficiario: string;
  cidade: string;
}

export interface DetalhesCredito {
  max_parcelas: number;
  observacao_juros: string;
}

export interface DetalhesTransferencia {
  banco: string;
  agencia: string;
  conta: string;
  titular: string;
  documento: string;
}

export interface DetalhesOutro {
  descricao: string;
}

export interface FormaPagamento {
  id?: string;
  profissional_id?: string;
  tipo: TipoFormaPagamento;
  ativo: boolean;
  detalhes: Record<string, unknown> | null;
}

export interface Perfil {
  id: string;
  nome_empresa: string;
  documento: string;
  telefone: string;
  cidade?: string | null;
  logo_url: string | null;
  cor_destaque?: string | null;
  categorias_habilitadas?: string[] | null;
  criado_em?: string;
  atualizado_em?: string;
}

export interface ItemOrcamento {
  id?: string;
  orcamento_id?: string;
  profissional_id?: string;
  categoria?: string | null;
  tipo: TipoItemOrcamento;
  descricao: string;
  unidade: string;
  quantidade: number;
  preco_unitario: number | null;
  subtotal?: number | null;
  ordem?: number;
}

export interface Orcamento {
  id: string;
  numero?: number | null;
  profissional_id: string;
  categoria: string;
  token_publico: string;
  cliente_nome: string;
  cliente_telefone: string;
  status: StatusOrcamento;
  etapa_atual?: number | null;
  secoes_salvas?: string[] | null;
  pagamento_status?: PagamentoStatus | null;
  responsavel_materiais: ResponsavelMateriais | null;
  dados_categoria: Record<string, unknown> | null;
  mostrar_precos_materiais: boolean;
  entrada_percentual?: number | null;
  condicoes_pagamento?: string | null;
  validade_dias?: number | null;
  total_materiais: number;
  total_mao_de_obra: number;
  total: number;
  observacoes: string | null;
  respondido_em: string | null;
  created_at: string;
  atualizado_em: string;
  itens_orcamento?: ItemOrcamento[];
}

export interface OrcamentoPublico {
  id: string;
  numero?: number | null;
  categoria: string;
  categoria_nome?: string;
  categorias_nomes?: Record<string, string>;
  token_publico: string;
  cliente_nome: string;
  cliente_telefone: string;
  status: StatusOrcamento;
  pagamento_status?: PagamentoStatus | null;
  responsavel_materiais: ResponsavelMateriais | null;
  dados_categoria: Record<string, unknown> | null;
  mostrar_precos_materiais?: boolean;
  entrada_percentual?: number | null;
  condicoes_pagamento?: string | null;
  validade_dias?: number | null;
  total_materiais: number;
  total_mao_de_obra: number;
  total: number;
  observacoes: string | null;
  respondido_em: string | null;
  created_at: string;
  perfil: {
    nome_empresa: string;
    documento: string;
    telefone: string;
    cidade?: string | null;
    logo_url: string | null;
    cor_destaque?: string | null;
  };
  itens: ItemOrcamento[];
  formas_pagamento?: FormaPagamento[];
}

export interface Notificacao {
  id: string;
  profissional_id: string;
  orcamento_id: string;
  tipo: 'aprovado' | 'recusado';
  mensagem: string;
  lida: boolean;
  criado_em: string;
}
