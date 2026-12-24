import {round2} from './dynamicFields';
import type {ItemOrcamento, Orcamento} from '../types/orcamento';

export const LOCAL_DRAFT_PREFIX = 'orcaobra_rascunho_';

export function getLocalDraftKey(userId: string): string {
  return `${LOCAL_DRAFT_PREFIX}${userId}`;
}

export interface LocalDraftItem {
  categoria: string;
  tipo: 'material' | 'mao_de_obra';
  descricao: string;
  unidade: string;
  quantidade: number;
  preco_unitario: number | null;
  sugerido?: boolean;
  sugeridoOrigemKey?: string;
  editadoManualmente?: boolean;
}

export interface LocalDraftSnapshot {
  version: 1;
  userId: string;
  rascunhoId: string | null;
  rascunhoToken: string | null;
  rascunhoNumero: number | null;
  etapa: number;
  categoriaIds: string[];
  clienteNome: string;
  clienteTelefone: string;
  dadosPorCategoria: Record<string, Record<string, unknown>>;
  materiais: LocalDraftItem[];
  maoDeObra: LocalDraftItem[];
  sugeridosRemovidos?: Record<string, string[]>;
  mostrarPrecosMateriais: boolean;
  percentualEntrada: number | null;
  condicoesPagamento: string;
  validadeDias: number;
  observacoes: string;
  secoesSalvas: string[];
  secoesSalvasHora: Record<string, string>;
  totalMateriais: number;
  totalMaoDeObra: number;
  total: number;
  updatedAtIso: string;
}

export function salvarRascunhoLocal(snapshot: LocalDraftSnapshot): boolean {
  if (!snapshot.userId) return false;
  try {
    const key = getLocalDraftKey(snapshot.userId);
    window.localStorage.setItem(key, JSON.stringify(snapshot));
    return true;
  } catch (err) {
    console.warn('[OrçaObra] Não foi possível salvar cópia local:', err);
    return false;
  }
}

export function lerRascunhoLocal(userId: string): LocalDraftSnapshot | null {
  if (!userId) return null;
  try {
    const key = getLocalDraftKey(userId);
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalDraftSnapshot>;
    if (!parsed || typeof parsed !== 'object' || parsed.userId !== userId) {
      return null;
    }
    if (!Array.isArray(parsed.categoriaIds)) {
      return null;
    }
    return {
      version: 1,
      userId,
      rascunhoId: typeof parsed.rascunhoId === 'string' && parsed.rascunhoId ? parsed.rascunhoId : null,
      rascunhoToken:
        typeof parsed.rascunhoToken === 'string' && parsed.rascunhoToken ? parsed.rascunhoToken : null,
      rascunhoNumero: typeof parsed.rascunhoNumero === 'number' ? parsed.rascunhoNumero : null,
      etapa:
        typeof parsed.etapa === 'number' && Number.isFinite(parsed.etapa)
          ? Math.min(4, Math.max(1, Math.round(parsed.etapa)))
          : 1,
      categoriaIds: parsed.categoriaIds.map((id) => String(id)).filter(Boolean),
      clienteNome: typeof parsed.clienteNome === 'string' ? parsed.clienteNome : '',
      clienteTelefone: typeof parsed.clienteTelefone === 'string' ? parsed.clienteTelefone : '',
      dadosPorCategoria:
        parsed.dadosPorCategoria && typeof parsed.dadosPorCategoria === 'object'
          ? parsed.dadosPorCategoria
          : {},
      materiais: Array.isArray(parsed.materiais) ? parsed.materiais : [],
      maoDeObra: Array.isArray(parsed.maoDeObra) ? parsed.maoDeObra : [],
      sugeridosRemovidos:
        parsed.sugeridosRemovidos && typeof parsed.sugeridosRemovidos === 'object'
          ? parsed.sugeridosRemovidos
          : undefined,
      mostrarPrecosMateriais: parsed.mostrarPrecosMateriais !== false,
      percentualEntrada:
        typeof parsed.percentualEntrada === 'number' && Number.isFinite(parsed.percentualEntrada)
          ? parsed.percentualEntrada
          : null,
      condicoesPagamento:
        typeof parsed.condicoesPagamento === 'string' ? parsed.condicoesPagamento : '',
      validadeDias:
        typeof parsed.validadeDias === 'number' && parsed.validadeDias >= 1
          ? Math.round(parsed.validadeDias)
          : 15,
      observacoes: typeof parsed.observacoes === 'string' ? parsed.observacoes : '',
      secoesSalvas: Array.isArray(parsed.secoesSalvas)
        ? parsed.secoesSalvas.map((id) => String(id))
        : [],
      secoesSalvasHora:
        parsed.secoesSalvasHora && typeof parsed.secoesSalvasHora === 'object'
          ? parsed.secoesSalvasHora
          : {},
      totalMateriais:
        typeof parsed.totalMateriais === 'number' && Number.isFinite(parsed.totalMateriais)
          ? round2(parsed.totalMateriais)
          : 0,
      totalMaoDeObra:
        typeof parsed.totalMaoDeObra === 'number' && Number.isFinite(parsed.totalMaoDeObra)
          ? round2(parsed.totalMaoDeObra)
          : 0,
      total:
        typeof parsed.total === 'number' && Number.isFinite(parsed.total)
          ? round2(parsed.total)
          : 0,
      updatedAtIso:
        typeof parsed.updatedAtIso === 'string' && parsed.updatedAtIso
          ? parsed.updatedAtIso
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function limparRascunhoLocal(userId: string): void {
  if (!userId) return;
  try {
    window.localStorage.removeItem(getLocalDraftKey(userId));
  } catch {
    // Ignora erro de acesso ao localStorage
  }
}

export function limparTodosRascunhosLocais(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(LOCAL_DRAFT_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignora erro de acesso ao localStorage
  }
}

export function temConteudoRelevanteRascunhoLocal(draft: LocalDraftSnapshot): boolean {
  if (draft.rascunhoId) return true;
  if (draft.etapa > 1) return true;
  if (draft.clienteNome.trim() || draft.clienteTelefone.trim()) return true;
  if (draft.observacoes.trim() || draft.condicoesPagamento.trim()) return true;
  if (
    draft.materiais.some(
      (m) =>
        m.descricao.trim() !== '' ||
        (m.preco_unitario !== null && m.preco_unitario !== undefined && Number(m.preco_unitario) > 0),
    )
  ) {
    return true;
  }
  if (
    draft.maoDeObra.some(
      (s) => s.descricao.trim() !== '' || (s.preco_unitario !== null && Number(s.preco_unitario) > 0),
    )
  ) {
    return true;
  }
  for (const val of Object.values(draft.dadosPorCategoria)) {
    if (!val || typeof val !== 'object') continue;
    for (const v of Object.values(val)) {
      if (typeof v === 'string' && v.trim() !== '') return true;
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) return true;
      if (Array.isArray(v) && v.length > 0) return true;
    }
  }
  return false;
}

export function converterRascunhoLocalParaOrcamento(local: LocalDraftSnapshot): Orcamento {
  const itens: ItemOrcamento[] = [
    ...local.materiais.map((m) => {
      const qtd = Number.isFinite(Number(m.quantidade)) ? Number(m.quantidade) : 0;
      const preco =
        m.preco_unitario === null ||
        m.preco_unitario === undefined ||
        !Number.isFinite(Number(m.preco_unitario))
          ? null
          : Number(m.preco_unitario);
      return {
        orcamento_id: local.rascunhoId || '',
        categoria: m.categoria,
        tipo: 'material' as const,
        descricao: m.descricao,
        unidade: m.unidade || 'un',
        quantidade: qtd,
        preco_unitario: preco,
      };
    }),
    ...local.maoDeObra.map((s) => {
      const qtd = Number.isFinite(Number(s.quantidade)) ? Number(s.quantidade) : 0;
      const preco =
        s.preco_unitario === null ||
        s.preco_unitario === undefined ||
        !Number.isFinite(Number(s.preco_unitario))
          ? 0
          : Number(s.preco_unitario);
      return {
        orcamento_id: local.rascunhoId || '',
        categoria: s.categoria,
        tipo: 'mao_de_obra' as const,
        descricao: s.descricao,
        unidade: s.unidade || 'serviço',
        quantidade: qtd,
        preco_unitario: preco,
      };
    }),
  ];

  const dadosAgrupados: Record<string, unknown> = {};
  for (const catId of local.categoriaIds) {
    const baseSecao =
      local.dadosPorCategoria[catId] && typeof local.dadosPorCategoria[catId] === 'object'
        ? {...local.dadosPorCategoria[catId]}
        : {};
    const removidos = local.sugeridosRemovidos?.[catId];
    if (Array.isArray(removidos) && removidos.length > 0) {
      baseSecao._sugeridos_removidos = removidos;
    }
    dadosAgrupados[catId] = baseSecao;
  }
  const matsSugeridosMeta = local.materiais
    .filter((m) => m.sugerido && m.sugeridoOrigemKey)
    .map((m) => ({
      categoria: m.categoria,
      origemKey: m.sugeridoOrigemKey,
      editadoManualmente: Boolean(m.editadoManualmente),
    }));
  if (matsSugeridosMeta.length > 0) {
    for (const catId of local.categoriaIds) {
      const daCat = matsSugeridosMeta.filter((x) => x.categoria === catId);
      if (daCat.length > 0) {
        const sec = (dadosAgrupados[catId] as Record<string, unknown>) || {};
        sec._materiais_sugeridos = daCat.map((x) => ({
          origemKey: x.origemKey,
          editadoManualmente: x.editadoManualmente,
        }));
        dadosAgrupados[catId] = sec;
      }
    }
  }

  return {
    id: local.rascunhoId || '',
    numero: local.rascunhoNumero,
    profissional_id: local.userId,
    categoria: local.categoriaIds[0] || '',
    token_publico: local.rascunhoToken || '',
    cliente_nome: local.clienteNome,
    cliente_telefone: local.clienteTelefone,
    status: 'rascunho',
    etapa_atual: local.etapa,
    secoes_salvas: local.secoesSalvas,
    pagamento_status: 'pendente',
    responsavel_materiais: 'profissional',
    dados_categoria: dadosAgrupados,
    mostrar_precos_materiais: local.mostrarPrecosMateriais,
    entrada_percentual: local.percentualEntrada ?? 0,
    condicoes_pagamento: local.condicoesPagamento || null,
    validade_dias: local.validadeDias || 15,
    total_materiais: local.totalMateriais,
    total_mao_de_obra: local.totalMaoDeObra,
    total: local.total,
    observacoes: local.observacoes || null,
    respondido_em: null,
    created_at: local.updatedAtIso,
    atualizado_em: local.updatedAtIso,
    itens_orcamento: itens,
  };
}

export interface RascunhoRecuperavel {
  origem: 'local' | 'db';
  orcamento: Orcamento;
  updatedAtIso: string;
  hasLocalNewer: boolean;
  dbDraftId: string | null;
}

function parseTimestampMs(iso?: string | null): number {
  if (!iso) return 0;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export function selecionarRascunhoMaisRecente(
  userId: string,
  todosOrcamentos: Orcamento[],
): RascunhoRecuperavel | null {
  const rawLocal = lerRascunhoLocal(userId);
  let local = rawLocal;

  // Se o rascunho local se refere a um orçamento já enviado/finalizado no banco, descarta a cópia local obsoleta
  if (local?.rascunhoId) {
    const noBanco = todosOrcamentos.find((o) => o.id === local?.rascunhoId);
    if (noBanco && noBanco.status !== 'rascunho') {
      limparRascunhoLocal(userId);
      local = null;
    }
  }

  const localRelevante = local && temConteudoRelevanteRascunhoLocal(local) ? local : null;

  const rascunhosDb = todosOrcamentos
    .filter((o) => o.status === 'rascunho')
    .sort((a, b) => {
      const tb = parseTimestampMs(b.atualizado_em || b.created_at);
      const ta = parseTimestampMs(a.atualizado_em || a.created_at);
      return tb - ta;
    });

  const dbMaisRecente = rascunhosDb[0] || null;

  if (!localRelevante && !dbMaisRecente) return null;

  if (localRelevante && !dbMaisRecente) {
    return {
      origem: 'local',
      orcamento: converterRascunhoLocalParaOrcamento(localRelevante),
      updatedAtIso: localRelevante.updatedAtIso,
      hasLocalNewer: true,
      dbDraftId: null,
    };
  }

  if (!localRelevante && dbMaisRecente) {
    return {
      origem: 'db',
      orcamento: dbMaisRecente,
      updatedAtIso: dbMaisRecente.atualizado_em || dbMaisRecente.created_at,
      hasLocalNewer: false,
      dbDraftId: dbMaisRecente.id,
    };
  }

  // Ambos existem: compara qual é mais recente
  const localObj = localRelevante!;
  const dbObj = dbMaisRecente!;
  const dbMatchPorId = localObj.rascunhoId
    ? rascunhosDb.find((o) => o.id === localObj.rascunhoId) || null
    : null;
  const dbComparar = dbMatchPorId || dbObj;

  const localMs = parseTimestampMs(localObj.updatedAtIso);
  const dbMs = parseTimestampMs(dbComparar.atualizado_em || dbComparar.created_at);

  if (localMs >= dbMs) {
    const orcLocal = converterRascunhoLocalParaOrcamento(localObj);
    // Preserva metadados do banco se for o mesmo rascunho
    if (dbMatchPorId) {
      orcLocal.numero = orcLocal.numero ?? dbMatchPorId.numero;
      orcLocal.token_publico = orcLocal.token_publico || dbMatchPorId.token_publico;
    }
    return {
      origem: 'local',
      orcamento: orcLocal,
      updatedAtIso: localObj.updatedAtIso,
      hasLocalNewer: localMs > dbMs,
      dbDraftId: dbMatchPorId?.id || dbObj.id,
    };
  }

  return {
    origem: 'db',
    orcamento: dbComparar,
    updatedAtIso: dbComparar.atualizado_em || dbComparar.created_at,
    hasLocalNewer: false,
    dbDraftId: dbComparar.id,
  };
}
