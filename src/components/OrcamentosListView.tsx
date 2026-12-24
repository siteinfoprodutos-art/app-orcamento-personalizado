import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CopyPlus,
  Eye,
  EyeOff,
  FilePlus2,
  MessageCircle,
  PackageCheck,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import {EmptyStateIllustration} from './EmptyStateIllustration';
import {formatarCategoriasDoOrcamentoTexto} from '../lib/dynamicFields';
import {
  buildPublicQuoteUrl,
  buildWhatsAppUrl,
  formatCurrency,
  formatDateBR,
  formatQuoteCode,
} from '../lib/format';
import {getCachedRuntimeConfig} from '../lib/supabase';
import type {
  Categoria,
  Orcamento,
  Perfil,
  ResponsavelMateriais,
  StatusOrcamento,
} from '../types/orcamento';

interface OrcamentoCardProps {
  orcamento: Orcamento;
  perfil: Perfil | null;
  categorias: Categoria[];
  onAbrirOrcamento: (orcamento: Orcamento) => void;
  onDuplicarOrcamento: (orcamento: Orcamento) => void;
  onExcluirOrcamento: (orcamentoId: string) => Promise<void>;
  onAtualizarResponsavelMateriais: (
    orcamentoId: string,
    responsavel: ResponsavelMateriais,
  ) => Promise<void>;
}

export function OrcamentoCard({
  orcamento,
  perfil,
  categorias,
  onAbrirOrcamento,
  onDuplicarOrcamento,
  onExcluirOrcamento,
  onAtualizarResponsavelMateriais,
}: OrcamentoCardProps) {
  const [copiado, setCopiado] = useState(false);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const [excluindo, setExcluindo] = useState(false);

  const runtimeAppUrl = getCachedRuntimeConfig()?.appUrl || '';
  const publicUrl = buildPublicQuoteUrl(orcamento.token_publico, runtimeAppUrl);
  const whatsappUrl = buildWhatsAppUrl(orcamento, perfil, runtimeAppUrl);
  const nomeCategoria = formatarCategoriasDoOrcamentoTexto(
    orcamento.categoria,
    orcamento.dados_categoria,
    orcamento.itens_orcamento || [],
    categorias,
  );

  const statusConfig =
    orcamento.status === 'aprovado'
      ? {
          label: 'Aprovado',
          textClass: 'text-emerald-700 dark:text-emerald-300',
          surfaceClass:
            'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70',
          Icon: CheckCircle2,
        }
      : orcamento.status === 'recusado'
        ? {
            label: 'Recusado',
            textClass: 'text-rose-700 dark:text-rose-300',
            surfaceClass:
              'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70',
            Icon: XCircle,
          }
        : {
            label: 'Pendente',
            textClass: 'text-amber-700 dark:text-amber-300',
            surfaceClass:
              'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70',
            Icon: Clock,
          };

  const StatusIcon = statusConfig.Icon;

  const handleCopiarLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2200);
    } catch {
      // Silencioso caso bloqueado pelo navegador
    }
  };

  const handleConfirmarExclusao = async () => {
    setExcluindo(true);
    try {
      await onExcluirOrcamento(orcamento.id);
      setConfirmandoExclusao(false);
    } finally {
      setExcluindo(false);
    }
  };

  return (
    <article className="bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all duration-200 hover:border-slate-300 dark:hover:border-slate-700">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
              {formatQuoteCode(orcamento.id)}
            </span>
            <span aria-hidden="true">·</span>
            <span>{nomeCategoria}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDateBR(orcamento.criado_em)}</span>
            <span
              className={`inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded-lg border ${statusConfig.surfaceClass} ${statusConfig.textClass}`}
            >
              <StatusIcon className="w-3.5 h-3.5" />
              <span>{statusConfig.label}</span>
            </span>
          </div>

          <h3 className="text-lg font-bold text-[#111827] dark:text-slate-100 truncate">
            {orcamento.cliente_nome}
          </h3>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 tabular-nums">
            <span>{orcamento.cliente_telefone}</span>
            {orcamento.mostrar_precos_materiais === false && (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                <EyeOff className="w-3.5 h-3.5" />
                <span>Preços de materiais ocultos p/ cliente</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between lg:justify-end gap-3 lg:shrink-0">
          <div className="sm:text-right sm:mr-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">Valor total</div>
            <div className="text-xl sm:text-2xl font-bold text-[#111827] dark:text-slate-100 tabular-nums">
              {formatCurrency(orcamento.valor_total)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Reenviar orçamento de ${orcamento.cliente_nome} no WhatsApp`}
              title="Reenviar no WhatsApp"
              className="min-h-[48px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={handleCopiarLink}
              aria-label={`Copiar link do orçamento de ${orcamento.cliente_nome}`}
              title="Copiar link público"
              className="min-h-[48px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiado ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Link</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onDuplicarOrcamento(orcamento)}
              aria-label={`Duplicar orçamento de ${orcamento.cliente_nome}`}
              title="Duplicar orçamento"
              className="min-h-[48px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <CopyPlus className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Duplicar</span>
            </button>

            <button
              type="button"
              onClick={() => onAbrirOrcamento(orcamento)}
              className="flex-1 sm:flex-none min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-4 h-4 shrink-0" />
              <span>Abrir / PDF</span>
            </button>

            {confirmandoExclusao ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={excluindo}
                  onClick={handleConfirmarExclusao}
                  className="min-h-[48px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  {excluindo ? '...' : 'Confirmar'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmandoExclusao(false)}
                  className="min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Não
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmandoExclusao(true)}
                aria-label={`Excluir orçamento de ${orcamento.cliente_nome}`}
                title="Excluir orçamento"
                className="min-h-[48px] min-w-[48px] rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-200 dark:hover:border-rose-800 text-slate-500 dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-300 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {orcamento.status === 'aprovado' && (
        <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300">
            <PackageCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
            <span>Quem compra os materiais?</span>
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              onClick={() => onAtualizarResponsavelMateriais(orcamento.id, 'profissional')}
              className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                orcamento.responsavel_materiais === 'profissional'
                  ? 'bg-teal-700 dark:bg-teal-600 border-teal-700 dark:border-teal-600 text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Profissional
            </button>
            <button
              type="button"
              onClick={() => onAtualizarResponsavelMateriais(orcamento.id, 'cliente')}
              className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                orcamento.responsavel_materiais === 'cliente'
                  ? 'bg-teal-700 dark:bg-teal-600 border-teal-700 dark:border-teal-600 text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Cliente
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

interface OrcamentosListViewProps {
  orcamentos: Orcamento[];
  perfil: Perfil | null;
  categorias: Categoria[];
  carregando: boolean;
  onNovoOrcamento: () => void;
  onAbrirOrcamento: (orcamento: Orcamento) => void;
  onDuplicarOrcamento: (orcamento: Orcamento) => void;
  onExcluirOrcamento: (orcamentoId: string) => Promise<void>;
  onAtualizarResponsavelMateriais: (
    orcamentoId: string,
    responsavel: ResponsavelMateriais,
  ) => Promise<void>;
}

export function OrcamentosListView({
  orcamentos,
  perfil,
  categorias,
  carregando,
  onNovoOrcamento,
  onAbrirOrcamento,
  onDuplicarOrcamento,
  onExcluirOrcamento,
  onAtualizarResponsavelMateriais,
}: OrcamentosListViewProps) {
  const [filtroStatus, setFiltroStatus] = useState<'todos' | StatusOrcamento>('todos');
  const [busca, setBusca] = useState('');

  const contadores = useMemo(() => {
    return {
      todos: orcamentos.length,
      pendente: orcamentos.filter((o) => o.status === 'pendente').length,
      aprovado: orcamentos.filter((o) => o.status === 'aprovado').length,
      recusado: orcamentos.filter((o) => o.status === 'recusado').length,
    };
  }, [orcamentos]);

  const orcamentosFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return orcamentos.filter((orc) => {
      if (filtroStatus !== 'todos' && orc.status !== filtroStatus) return false;
      if (!termo) return true;
      const nomeCat = formatarCategoriasDoOrcamentoTexto(
        orc.categoria,
        orc.dados_categoria,
        orc.itens_orcamento || [],
        categorias,
      ).toLowerCase();
      return (
        orc.cliente_nome.toLowerCase().includes(termo) ||
        orc.cliente_telefone.toLowerCase().includes(termo) ||
        formatQuoteCode(orc.id).toLowerCase().includes(termo) ||
        nomeCat.includes(termo)
      );
    });
  }, [orcamentos, filtroStatus, busca, categorias]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#111827] dark:text-slate-100 tracking-tight">
            Orçamentos
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Busque, filtre por status, duplique ou reenvie pelo WhatsApp
          </p>
        </div>

        <button
          type="button"
          onClick={onNovoOrcamento}
          className="min-h-[48px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <FilePlus2 className="w-4 h-4" />
          <span>Novo orçamento</span>
        </button>
      </div>

      {/* Filtros e Busca */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0"
          role="tablist"
          aria-label="Filtrar orçamentos por status"
        >
          {(
            [
              {id: 'todos', label: 'Todos', count: contadores.todos},
              {id: 'pendente', label: 'Pendentes', count: contadores.pendente},
              {id: 'aprovado', label: 'Aprovados', count: contadores.aprovado},
              {id: 'recusado', label: 'Recusados', count: contadores.recusado},
            ] as const
          ).map((chip) => {
            const ativo = filtroStatus === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                role="tab"
                aria-selected={ativo}
                onClick={() => setFiltroStatus(chip.id)}
                className={`min-h-[44px] px-3.5 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  ativo
                    ? 'bg-teal-700 dark:bg-teal-600 border-teal-700 dark:border-teal-600 text-white'
                    : 'bg-white dark:bg-[#131924] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`text-xs tabular-nums ${
                    ativo ? 'text-teal-100' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {chip.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Buscar orçamento por cliente, telefone ou código"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar cliente, telefone ou código..."
            className="w-full min-h-[48px] pl-10 pr-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131924] text-sm text-[#111827] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-transparent"
          />
          {busca && (
            <button
              type="button"
              onClick={() => setBusca('')}
              aria-label="Limpar busca"
              className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Lista */}
      {carregando ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((item) => (
            <div
              key={item}
              className="h-32 bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 rounded-2xl animate-pulse"
            />
          ))}
        </div>
      ) : orcamentosFiltrados.length === 0 ? (
        <div className="bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-8 sm:p-12 text-center shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <EmptyStateIllustration />
          <h2 className="text-lg font-bold text-[#111827] dark:text-slate-100 mt-4">
            {orcamentos.length === 0
              ? 'Nenhum orçamento criado ainda'
              : 'Nenhum orçamento encontrado com este filtro'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            {orcamentos.length === 0
              ? 'Crie seu primeiro orçamento em poucos passos para enviar pelo WhatsApp e gerar PDF.'
              : 'Tente limpar a busca ou escolher outro filtro de status.'}
          </p>
          {orcamentos.length === 0 ? (
            <button
              type="button"
              onClick={onNovoOrcamento}
              className="mt-5 min-h-[48px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>Crie seu primeiro orçamento</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setFiltroStatus('todos');
                setBusca('');
              }}
              className="mt-5 min-h-[48px] px-5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Limpar filtros</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {orcamentosFiltrados.map((orc) => (
            <OrcamentoCard
              key={orc.id}
              orcamento={orc}
              perfil={perfil}
              categorias={categorias}
              onAbrirOrcamento={onAbrirOrcamento}
              onDuplicarOrcamento={onDuplicarOrcamento}
              onExcluirOrcamento={onExcluirOrcamento}
              onAtualizarResponsavelMateriais={onAtualizarResponsavelMateriais}
            />
          ))}
        </div>
      )}
    </div>
  );
}
