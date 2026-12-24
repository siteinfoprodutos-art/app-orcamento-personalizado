export type StatusOrcamento = 'pendente' | 'aprovado' | 'recusado';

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

export interface Perfil {
  id: string;
  nome_empresa: string;
  documento: string;
  telefone: string;
  logo_url: string | null;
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
  subtotal: number | null;
  ordem: number;
}

export interface Orcamento {
  id: string;
  profissional_id: string;
  categoria: string;
  token_publico: string;
  cliente_nome: string;
  cliente_telefone: string;
  status: StatusOrcamento;
  responsavel_materiais: ResponsavelMateriais | null;
  dados_categoria: Record<string, unknown> | null;
  mostrar_precos_materiais: boolean;
  total_materiais: number;
  total_mao_obra: number;
  valor_total: number;
  observacoes: string | null;
  respondido_em: string | null;
  criado_em: string;
  atualizado_em: string;
  itens_orcamento?: ItemOrcamento[];
}

export interface OrcamentoPublico {
  id: string;
  categoria: string;
  categoria_nome?: string;
  categorias_nomes?: Record<string, string>;
  token_publico: string;
  cliente_nome: string;
  cliente_telefone: string;
  status: StatusOrcamento;
  responsavel_materiais: ResponsavelMateriais | null;
  dados_categoria: Record<string, unknown> | null;
  mostrar_precos_materiais?: boolean;
  total_materiais: number;
  total_mao_obra: number;
  valor_total: number;
  observacoes: string | null;
  respondido_em: string | null;
  criado_em: string;
  perfil: {
    nome_empresa: string;
    documento: string;
    telefone: string;
    logo_url: string | null;
  };
  itens: ItemOrcamento[];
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
