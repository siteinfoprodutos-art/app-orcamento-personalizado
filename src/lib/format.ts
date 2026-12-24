import type {Orcamento, Perfil} from '../types/orcamento';

export function formatCurrency(valor: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(valor) ? valor : 0);
}

export function formatNumber(valor: number, casas = 2): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  }).format(Number.isFinite(valor) ? valor : 0);
}

export function formatQuantidadeBR(valor: number): string {
  const num = Number.isFinite(valor) ? valor : 0;
  const arredondado = Math.round((num + Number.EPSILON) * 10000) / 10000;
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  }).format(arredondado);
}

export function parseQuantidadeDecimal(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return 0;
  // Suporta digitação em pt-BR ("2,5", "1.250,5") e com ponto ("2.5")
  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    normalized =
      cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
        ? cleaned.replace(/\./g, '').replace(',', '.')
        : cleaned.replace(/,/g, '');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }
  const parsed = parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

const PLURAIS_UNIDADE: Record<string, string> = {
  lata: 'latas',
  saco: 'sacos',
  balde: 'baldes',
  galao: 'galões',
  'galão': 'galões',
  rolo: 'rolos',
  caixa: 'caixas',
  pacote: 'pacotes',
  peca: 'peças',
  'peça': 'peças',
  barra: 'barras',
  tubo: 'tubos',
  folha: 'folhas',
  hora: 'horas',
  dia: 'dias',
  diaria: 'diárias',
  'diária': 'diárias',
  litro: 'litros',
  metro: 'metros',
  servico: 'serviços',
  'serviço': 'serviços',
  ponto: 'pontos',
  comodo: 'cômodos',
  'cômodo': 'cômodos',
};

export function formatarQuantidadeComUnidade(
  quantidade: number,
  unidade?: string | null,
): string {
  const qtdStr = formatQuantidadeBR(quantidade);
  const un = (unidade || '').trim();
  if (!un) return qtdStr;
  const unLower = un.toLowerCase();
  if (unLower === 'un' || unLower === 'un.' || unLower === 'unidade' || unLower === 'unidades') {
    return qtdStr;
  }
  if (quantidade !== 1 && PLURAIS_UNIDADE[unLower]) {
    return `${qtdStr} ${PLURAIS_UNIDADE[unLower]}`;
  }
  return `${qtdStr} ${un}`;
}

export interface ItemCalculoFormatado {
  semPreco: boolean;
  qtdLabel: string;
  precoLabel: string;
  contaSemResultado: string;
  contaCompleta: string;
  subtotalExato: number | null;
  subtotalFormatado: string;
}

export function formatItemCalculo(
  quantidade: number,
  unidade: string | null | undefined,
  precoUnitario: number | null | undefined,
): ItemCalculoFormatado {
  const qtd = Number.isFinite(Number(quantidade)) ? Math.max(0, Number(quantidade)) : 0;
  const qtdLabel = formatarQuantidadeComUnidade(qtd, unidade);
  const semPreco = precoUnitario === null || precoUnitario === undefined || Number.isNaN(Number(precoUnitario));

  if (semPreco) {
    return {
      semPreco: true,
      qtdLabel,
      precoLabel: 'preço a consultar',
      contaSemResultado: `${qtdLabel} × preço a consultar`,
      contaCompleta: `${qtdLabel} × preço a consultar`,
      subtotalExato: null,
      subtotalFormatado: 'Preço a consultar',
    };
  }

  const unit = Math.max(0, Number(precoUnitario));
  const subtotalExato = qtd * unit;
  const precoLabel = formatCurrency(unit);
  const subtotalFormatado = formatCurrency(subtotalExato);

  return {
    semPreco: false,
    qtdLabel,
    precoLabel,
    contaSemResultado: `${qtdLabel} × ${precoLabel}`,
    contaCompleta: `${qtdLabel} × ${precoLabel} = ${subtotalFormatado}`,
    subtotalExato,
    subtotalFormatado,
  };
}

export function formatSubtotalMateriais(
  subtotal: number,
  qtdComPreco: number,
  qtdSemPreco: number,
): {texto: string; apenasAConsultar: boolean; complemento: string | null} {
  if (qtdComPreco === 0 && qtdSemPreco > 0) {
    return {
      texto: 'A consultar',
      apenasAConsultar: true,
      complemento: null,
    };
  }
  return {
    texto: formatCurrency(subtotal),
    apenasAConsultar: false,
    complemento:
      qtdSemPreco > 0
        ? `+ ${qtdSemPreco} ${qtdSemPreco === 1 ? 'item' : 'itens'} a consultar`
        : null,
  };
}

export function formatCurrencyInput(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return '';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(valor);
}

export function parseCurrencyDigits(raw: string, allowEmpty: boolean): number | null {
  const digits = raw.replace(/\D/g, '');
  if (!digits) {
    return allowEmpty ? null : 0;
  }
  const cents = parseInt(digits, 10);
  if (!Number.isFinite(cents)) return allowEmpty ? null : 0;
  return Math.round(cents) / 100;
}

export function formatDateBR(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatDateTimeBR(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatQuoteCode(id: string): string {
  return `#${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

export function formatNumeroOrcamento(numero?: number | null, fallbackId?: string): string {
  if (typeof numero === 'number' && Number.isFinite(numero) && numero > 0) {
    return String(Math.floor(numero)).padStart(4, '0');
  }
  if (fallbackId) {
    return fallbackId.replace(/-/g, '').slice(0, 6).toUpperCase();
  }
  return '0000';
}

export function formatOrcamentoPdfFilename(
  orcamento: Pick<Orcamento, 'id' | 'numero' | 'cliente_nome'>,
): string {
  const numStr = formatNumeroOrcamento(orcamento.numero, orcamento.id);
  const nomeLimpo = (orcamento.cliente_nome || 'Cliente')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join('');

  return `Orcamento-${numStr}-${nomeLimpo || 'Cliente'}.pdf`;
}

export function parseHexColorRgb(hex?: string | null, fallback: [number, number, number] = [15, 118, 110]): [number, number, number] {
  if (!hex || typeof hex !== 'string') return fallback;
  const clean = hex.trim().replace(/^#/, '');
  const expanded =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) return fallback;
  return [
    parseInt(expanded.slice(0, 2), 16),
    parseInt(expanded.slice(2, 4), 16),
    parseInt(expanded.slice(4, 6), 16),
  ];
}

export function formatValidityDateBR(iso?: string | null, days = 15): string {
  const base = iso ? new Date(iso) : new Date();
  if (Number.isNaN(base.getTime())) return '15 dias';
  const exp = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
  return formatDateBR(exp.toISOString());
}

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

export function maskPhoneBR(value: string): string {
  const digits = onlyDigits(value).slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function maskDocumentBR(value: string): string {
  const digits = onlyDigits(value).slice(0, 14);
  if (digits.length <= 11) {
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
    if (digits.length <= 9) {
      return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
    }
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  if (digits.length <= 12) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
  }
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

export function generatePublicToken(): string {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getAppBaseUrl(): string {
  const envUrl = typeof import.meta !== 'undefined' && import.meta.env?.VITE_APP_URL
    ? String(import.meta.env.VITE_APP_URL).trim().replace(/\/$/, '')
    : '';
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const isRestricted =
    currentHost.includes('aistudio.google.com') ||
    currentHost.includes('googleusercontent.com');

  if (!envUrl || isRestricted) {
    return '';
  }
  return envUrl;
}

export function buildPublicQuoteUrl(token: string, baseOverride?: string): string {
  const base =
    baseOverride && baseOverride.startsWith('http')
      ? baseOverride.replace(/\/$/, '')
      : getAppBaseUrl();

  if (!base) {
    return '';
  }
  return `${base}/orcamento/${encodeURIComponent(token)}`;
}

export function buildWhatsAppUrl(
  orcamento: Pick<
    Orcamento,
    | 'id'
    | 'numero'
    | 'cliente_nome'
    | 'cliente_telefone'
    | 'total'
    | 'total_mao_de_obra'
    | 'mostrar_precos_materiais'
    | 'token_publico'
  >,
  perfil: Pick<Perfil, 'nome_empresa'> | null,
  baseOverride?: string,
  opcoes?: {
    mostrarPrecosMateriais?: boolean;
    incluirLink?: boolean;
  },
): string {
  const link = buildPublicQuoteUrl(orcamento.token_publico, baseOverride);
  const empresa = perfil?.nome_empresa ? `*${perfil.nome_empresa}*` : 'nossa equipe';
  const mostrarMateriais =
    opcoes?.mostrarPrecosMateriais ?? orcamento.mostrar_precos_materiais !== false;
  const incluirLink = opcoes?.incluirLink ?? true;
  const valor = formatCurrency(
    mostrarMateriais ? orcamento.total : orcamento.total_mao_de_obra,
  );
  const numLabel =
    typeof orcamento.numero === 'number' && orcamento.numero > 0
      ? ` Nº ${formatNumeroOrcamento(orcamento.numero)}`
      : '';
  const linhas = [
    `Olá, ${orcamento.cliente_nome}! Tudo bem?`,
    `Segue o seu orçamento${numLabel} preparado por ${empresa}.`,
    ``,
    `${mostrarMateriais ? 'Valor total' : 'Valor da mão de obra'}: *${valor}*`,
  ];
  if (incluirLink && orcamento.token_publico) {
    linhas.push(`Visualize os detalhes e aprove diretamente pelo link:`, link);
  }
  const mensagem = linhas.join('\n');

  const digits = onlyDigits(orcamento.cliente_telefone);
  const phoneWithCountry = digits.length >= 10 && !digits.startsWith('55') ? `55${digits}` : digits;

  if (phoneWithCountry.length >= 12) {
    return `https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(mensagem)}`;
  }
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(mensagem)}`;
}
