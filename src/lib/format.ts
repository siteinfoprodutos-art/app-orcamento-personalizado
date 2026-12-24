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

export function buildPublicQuoteUrl(token: string, baseOverride?: string): string {
  const origin =
    baseOverride && baseOverride.startsWith('http')
      ? baseOverride.replace(/\/$/, '')
      : window.location.origin;
  return `${origin}/orcamento/${encodeURIComponent(token)}`;
}

export function buildWhatsAppUrl(
  orcamento: Pick<
    Orcamento,
    | 'cliente_nome'
    | 'cliente_telefone'
    | 'valor_total'
    | 'total_mao_obra'
    | 'mostrar_precos_materiais'
    | 'token_publico'
  >,
  perfil: Pick<Perfil, 'nome_empresa'> | null,
  baseOverride?: string,
): string {
  const link = buildPublicQuoteUrl(orcamento.token_publico, baseOverride);
  const empresa = perfil?.nome_empresa ? `*${perfil.nome_empresa}*` : 'nossa equipe';
  const mostrarMateriais = orcamento.mostrar_precos_materiais !== false;
  const valor = formatCurrency(
    mostrarMateriais ? orcamento.valor_total : orcamento.total_mao_obra,
  );
  const mensagem = [
    `Olá, ${orcamento.cliente_nome}! Tudo bem?`,
    `Segue o seu orçamento preparado por ${empresa}.`,
    ``,
    `${mostrarMateriais ? 'Valor total estimado' : 'Valor da mão de obra'}: *${valor}*`,
    `Visualize os detalhes, materiais e aprove diretamente pelo link:`,
    link,
  ].join('\n');

  const digits = onlyDigits(orcamento.cliente_telefone);
  const phoneWithCountry = digits.length >= 10 && !digits.startsWith('55') ? `55${digits}` : digits;

  if (phoneWithCountry.length >= 12) {
    return `https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(mensagem)}`;
  }
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(mensagem)}`;
}
