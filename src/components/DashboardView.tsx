import {
  ArrowRight,
  Bell,
  CheckCheck,
  CheckCircle2,
  Clock,
  FileEdit,
  FilePlus2,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  XCircle,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import {EmptyStateIllustration} from './EmptyStateIllustration';
import {OrcamentoCard} from './OrcamentosListView';
import {DashboardSkeleton} from './Skeletons';
import {formatCurrency, formatDateTimeBR} from '../lib/format';
import type {
  Categoria,
  FormaPagamento,
  Notificacao,
  Orcamento,
  PagamentoStatus,
  Perfil,
  ResponsavelMateriais,
} from '../types/orcamento';

interface DashboardViewProps {
  perfil: Perfil | null;
  orcamentos: Orcamento[];
  categorias: Categoria[];
  formasPagamento?: FormaPagamento[];
  notificacoes: Notificacao[];
  carregando: boolean;
  erroOrcamentos?: string | null;
  onTentarNovamente?: () => void;
  onNovoOrcamento: () => void;
  onVerTodosOrcamentos: () => void;
  onVerRascunhos: () => void;
  onAbrirOrcamento: (orcamento: Orcamento) => void;
  onDuplicarOrcamento: (orcamento: Orcamento) => void;
  onContinuarRascunho: (orcamento: Orcamento) => void;
  onExcluirOrcamento: (orcamentoId: string) => Promise<void>;
  onAtualizarResponsavelMateriais: (
    orcamentoId: string,
    responsavel: ResponsavelMateriais,
  ) => Promise<void>;
  onAtualizarPagamentoStatus: (
    orcamentoId: string,
    status: PagamentoStatus,
  ) => Promise<void>;
  onMarcarNotificacaoLida: (id: string) => Promise<void>;
  onMarcarTodasLidas: () => Promise<void>;
}

interface VariacaoMes {
  texto: string;
  positiva: boolean | null;
}

function calcularVariacaoMes(atual: number, anterior: number): VariacaoMes {
  if (atual === 0 && anterior === 0) {
    return {texto: 'Sem movimento no mês', positiva: null};
  }
  if (anterior === 0) {
    return {
      texto: `+${atual} ${atual === 1 ? 'novo neste mês' : 'novos neste mês'}`,
      positiva: true,
    };
  }
  const diffPct = Math.round(((atual - anterior) / anterior) * 100);
  if (diffPct === 0) {
    return {texto: 'Igual ao mês anterior', positiva: null};
  }
  return {
    texto: `${diffPct > 0 ? '+' : ''}${diffPct}% vs mês anterior`,
    positiva: diffPct > 0,
  };
}

export function DashboardView({
  perfil,
  orcamentos,
  categorias,
  formasPagamento = [],
  notificacoes,
  carregando,
  erroOrcamentos,
  onTentarNovamente,
  onNovoOrcamento,
  onVerTodosOrcamentos,
  onVerRascunhos,
  onAbrirOrcamento,
  onDuplicarOrcamento,
  onContinuarRascunho,
  onExcluirOrcamento,
  onAtualizarResponsavelMateriais,
  onAtualizarPagamentoStatus,
  onMarcarNotificacaoLida,
  onMarcarTodasLidas,
}: DashboardViewProps) {
  const [filtroRecentes, setFiltroRecentes] = useState<'enviados' | 'rascunhos'>('enviados');
  const [confirmandoExcluirRascunho, setConfirmandoExcluirRascunho] = useState<string | null>(
    null,
  );
  const [excluindoRascunhoId, setExcluindoRascunhoId] = useState<string | null>(null);

  const rascunhos = useMemo(
    () =>
      orcamentos
        .filter((o) => o.status === 'rascunho')
        .sort((a, b) => {
          const ta = new Date(a.atualizado_em || a.created_at).getTime() || 0;
          const tb = new Date(b.atualizado_em || b.created_at).getTime() || 0;
          return tb - ta;
        }),
    [orcamentos],
  );

  const orcamentosEnviados = useMemo(
    () => orcamentos.filter((o) => o.status !== 'rascunho'),
    [orcamentos],
  );

  const {resumo, variacoes, grafico, pagamentos} = useMemo(() => {
    const agora = new Date();
    const anoAtual = agora.getFullYear();
    const mesAtual = agora.getMonth();
    const mesAnteriorDate = new Date(anoAtual, mesAtual - 1, 1);
    const anoAnterior = mesAnteriorDate.getFullYear();
    const mesAnterior = mesAnteriorDate.getMonth();

    const acc = {
      total: {qtd: 0, valor: 0, mesAtual: 0, mesAnterior: 0},
      aprovados: {qtd: 0, valor: 0, mesAtual: 0, mesAnterior: 0},
      pendentes: {qtd: 0, valor: 0, mesAtual: 0, mesAnterior: 0},
      recusados: {qtd: 0, valor: 0, mesAtual: 0, mesAnterior: 0},
    };
    const pagAcc = {
      pago: {qtd: 0, valor: 0},
      parcial: {qtd: 0, valor: 0},
      pendente: {qtd: 0, valor: 0},
    };

    // Rascunhos NÃO entram nos cards de total, aprovados, pendentes, recusados nem nos gráficos
    for (const orc of orcamentosEnviados) {
      const val = Number(orc.total || 0);

      // Total e Pendentes usam created_at
      const dtCreated = new Date(orc.created_at);
      const ehMesAtualCreated =
        !Number.isNaN(dtCreated.getTime()) &&
        dtCreated.getFullYear() === anoAtual &&
        dtCreated.getMonth() === mesAtual;
      const ehMesAnteriorCreated =
        !Number.isNaN(dtCreated.getTime()) &&
        dtCreated.getFullYear() === anoAnterior &&
        dtCreated.getMonth() === mesAnterior;

      // Aprovados e Recusados usam respondido_em
      const dtResp = orc.respondido_em ? new Date(orc.respondido_em) : null;
      const ehMesAtualResp =
        dtResp &&
        !Number.isNaN(dtResp.getTime()) &&
        dtResp.getFullYear() === anoAtual &&
        dtResp.getMonth() === mesAtual;
      const ehMesAnteriorResp =
        dtResp &&
        !Number.isNaN(dtResp.getTime()) &&
        dtResp.getFullYear() === anoAnterior &&
        dtResp.getMonth() === mesAnterior;

      acc.total.qtd += 1;
      acc.total.valor += val;
      if (ehMesAtualCreated) acc.total.mesAtual += 1;
      if (ehMesAnteriorCreated) acc.total.mesAnterior += 1;

      if (orc.status === 'aprovado') {
        acc.aprovados.qtd += 1;
        acc.aprovados.valor += val;
        if (ehMesAtualResp) acc.aprovados.mesAtual += 1;
        if (ehMesAnteriorResp) acc.aprovados.mesAnterior += 1;

        const stPag: PagamentoStatus = orc.pagamento_status || 'pendente';
        pagAcc[stPag].qtd += 1;
        pagAcc[stPag].valor += val;
      } else if (orc.status === 'recusado') {
        acc.recusados.qtd += 1;
        acc.recusados.valor += val;
        if (ehMesAtualResp) acc.recusados.mesAtual += 1;
        if (ehMesAnteriorResp) acc.recusados.mesAnterior += 1;
      } else {
        acc.pendentes.qtd += 1;
        acc.pendentes.valor += val;
        if (ehMesAtualCreated) acc.pendentes.mesAtual += 1;
        if (ehMesAnteriorCreated) acc.pendentes.mesAnterior += 1;
      }
    }

    const totalRespondidos = acc.aprovados.qtd + acc.recusados.qtd;
    const pctAprovados =
      totalRespondidos > 0 ? Math.round((acc.aprovados.qtd / totalRespondidos) * 100) : 0;
    const pctRecusados = totalRespondidos > 0 ? 100 - pctAprovados : 0;

    return {
      resumo: acc,
      variacoes: {
        total: calcularVariacaoMes(acc.total.mesAtual, acc.total.mesAnterior),
        aprovados: calcularVariacaoMes(acc.aprovados.mesAtual, acc.aprovados.mesAnterior),
        pendentes: calcularVariacaoMes(acc.pendentes.mesAtual, acc.pendentes.mesAnterior),
        recusados: calcularVariacaoMes(acc.recusados.mesAtual, acc.recusados.mesAnterior),
      },
      grafico: {
        totalRespondidos,
        pctAprovados,
        pctRecusados,
      },
      pagamentos: pagAcc,
    };
  }, [orcamentosEnviados]);

  const naoLidas = useMemo(() => notificacoes.filter((n) => !n.lida), [notificacoes]);
  const listaRecentes = useMemo(
    () => (filtroRecentes === 'rascunhos' ? rascunhos : orcamentosEnviados).slice(0, 5),
    [filtroRecentes, rascunhos, orcamentosEnviados],
  );

  const handleExcluirRascunho = async (id: string) => {
    setExcluindoRascunhoId(id);
    try {
      await onExcluirOrcamento(id);
      setConfirmandoExcluirRascunho(null);
    } finally {
      setExcluindoRascunhoId(null);
    }
  };

  const saudacaoEmpresa = perfil?.nome_empresa?.trim()
    ? `Olá, ${perfil.nome_empresa}`
    : 'Painel de Orçamentos';

  if (carregando) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="h-8 w-56 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-4 w-72 rounded-lg bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
        </div>
        <DashboardSkeleton />
      </div>
    );
  }

  if (erroOrcamentos) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#111827] dark:text-slate-100 tracking-tight">
              {saudacaoEmpresa}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Painel de Orçamentos
            </p>
          </div>
        </div>

        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/80 rounded-2xl p-8 text-center space-y-4">
          <XCircle className="w-10 h-10 text-rose-600 dark:text-rose-400 mx-auto" />
          <h2 className="text-lg font-bold text-rose-900 dark:text-rose-200">
            Erro ao carregar orçamentos
          </h2>
          <p className="text-sm font-mono text-rose-700 dark:text-rose-300 max-w-xl mx-auto bg-white/90 dark:bg-slate-900/90 p-4 rounded-xl border border-rose-200 dark:border-rose-900">
            {erroOrcamentos}
          </p>
          {onTentarNovamente && (
            <button
              type="button"
              onClick={onTentarNovamente}
              className="min-h-[48px] px-6 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              Tentar novamente
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Saudação com nome da empresa */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#111827] dark:text-slate-100 tracking-tight">
            {saudacaoEmpresa}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Acompanhe seus resultados do mês e aprovações em tempo real
          </p>
        </div>

        <button
          type="button"
          onClick={onNovoOrcamento}
          className="min-h-[48px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
        >
          <FilePlus2 className="w-4 h-4" />
          <span>Novo orçamento</span>
        </button>
      </div>

      {/* Bloco "Continuar de onde parou" no topo quando há rascunhos */}
      {rascunhos.length > 0 && (
        <section className="bg-white dark:bg-[#131924] border border-teal-200 dark:border-teal-800/70 rounded-2xl p-4 sm:p-5 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#111827] dark:text-slate-100">
              <FileEdit className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <span>Continuar de onde parou</span>
              <span className="text-xs font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                ({rascunhos.length})
              </span>
            </div>
            {rascunhos.length > 2 && (
              <button
                type="button"
                onClick={onVerRascunhos}
                className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                Ver rascunhos
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {rascunhos.slice(0, 3).map((rasc) => {
              const confirmando = confirmandoExcluirRascunho === rasc.id;
              const excluindo = excluindoRascunhoId === rasc.id;
              const etapaLabel = Math.min(4, Math.max(1, rasc.etapa_atual || 2));
              return (
                <div
                  key={rasc.id}
                  onClick={() => {
                    if (!confirmando) onContinuarRascunho(rasc);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !confirmando) {
                      e.preventDefault();
                      onContinuarRascunho(rasc);
                    }
                  }}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 hover:border-teal-300 dark:hover:border-teal-700 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-bold text-[#111827] dark:text-slate-100 truncate">
                      {rasc.cliente_nome || 'Rascunho sem nome'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      Etapa {etapaLabel} de 4 · Editado em{' '}
                      {formatDateTimeBR(rasc.atualizado_em || rasc.created_at)}
                    </div>
                  </div>

                  <div
                    className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="sm:text-right mr-1">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Total parcial
                      </div>
                      <div className="text-sm sm:text-base font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                        {formatCurrency(rasc.total)}
                      </div>
                    </div>

                    {confirmando ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={excluindo}
                          onClick={() => void handleExcluirRascunho(rasc.id)}
                          className="min-h-[42px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          {excluindo ? '...' : 'Excluir'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmandoExcluirRascunho(null)}
                          className="min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                        >
                          Não
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onContinuarRascunho(rasc)}
                          className="min-h-[44px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Continuar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmandoExcluirRascunho(rasc.id)}
                          aria-label={`Excluir rascunho de ${rasc.cliente_nome}`}
                          title="Excluir rascunho"
                          className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-500 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Alertas recentes não lidos */}
      {naoLidas.length > 0 && (
        <div className="bg-white dark:bg-[#131924] border border-teal-200 dark:border-teal-800/70 rounded-2xl p-4 sm:p-5 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#111827] dark:text-slate-100">
              <Bell className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>
                {naoLidas.length === 1
                  ? '1 nova resposta de cliente'
                  : `${naoLidas.length} novas respostas de clientes`}
              </span>
            </div>
            <button
              type="button"
              onClick={onMarcarTodasLidas}
              className="min-h-[40px] px-3 rounded-xl text-xs font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Marcar todas como lidas</span>
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {naoLidas.slice(0, 3).map((notif) => (
              <div
                key={notif.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {notif.tipo === 'aprovado' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-slate-800 dark:text-slate-200 font-medium">{notif.mensagem}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDateTimeBR(notif.criado_em)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onMarcarNotificacaoLida(notif.id)}
                  className="min-h-[36px] px-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white self-end sm:self-center cursor-pointer whitespace-nowrap"
                >
                  Dispensar
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4 Cards de Resumo com número grande e variação do mês */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <SummaryCard
          titulo="Total de orçamentos"
          quantidade={resumo.total.qtd}
          valor={resumo.total.valor}
          variacao={variacoes.total}
          corTitulo="text-slate-500 dark:text-slate-400"
        />
        <SummaryCard
          titulo="Aprovados"
          quantidade={resumo.aprovados.qtd}
          valor={resumo.aprovados.valor}
          variacao={variacoes.aprovados}
          corTitulo="text-emerald-700 dark:text-emerald-400"
          icone={<CheckCircle2 className="w-4 h-4" />}
        />
        <SummaryCard
          titulo="Pendentes"
          quantidade={resumo.pendentes.qtd}
          valor={resumo.pendentes.valor}
          variacao={variacoes.pendentes}
          corTitulo="text-amber-700 dark:text-amber-400"
          icone={<Clock className="w-4 h-4" />}
        />
        <SummaryCard
          titulo="Recusados"
          quantidade={resumo.recusados.qtd}
          valor={resumo.recusados.valor}
          variacao={variacoes.recusados}
          corTitulo="text-rose-700 dark:text-rose-400"
          icone={<XCircle className="w-4 h-4" />}
        />
      </div>

      {/* Gráfico simples de Aprovados x Recusados */}
      <section className="bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-[#111827] dark:text-slate-100">
              Aprovados × Recusados
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Taxa de conversão sobre orçamentos respondidos pelos clientes
            </p>
          </div>
          <div className="text-left sm:text-right">
            <span className="text-2xl font-bold text-teal-700 dark:text-teal-400 tabular-nums">
              {grafico.pctAprovados}%
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 block">
              de aprovação ({resumo.aprovados.qtd} de {grafico.totalRespondidos})
            </span>
          </div>
        </div>

        {/* SVG Bar Comparison */}
        <div className="space-y-3">
          <svg
            viewBox="0 0 600 22"
            className="w-full h-5 rounded-full overflow-hidden"
            role="img"
            aria-label={`Gráfico de barras: ${grafico.pctAprovados}% aprovados e ${grafico.pctRecusados}% recusados`}
          >
            <rect
              x="0"
              y="0"
              width="600"
              height="22"
              rx="11"
              className="fill-slate-100 dark:fill-slate-800"
            />
            {grafico.totalRespondidos > 0 && (
              <>
                <rect
                  x="0"
                  y="0"
                  width={(600 * grafico.pctAprovados) / 100}
                  height="22"
                  className="fill-emerald-600 dark:fill-emerald-500 transition-all duration-300"
                />
                <rect
                  x={(600 * grafico.pctAprovados) / 100}
                  y="0"
                  width={(600 * grafico.pctRecusados) / 100}
                  height="22"
                  className="fill-rose-500 dark:fill-rose-500/80 transition-all duration-300"
                />
              </>
            )}
          </svg>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
            <div className="flex items-center justify-between sm:justify-start gap-2.5 p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/60">
              <span className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-300">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 dark:bg-emerald-400 shrink-0" />
                Aprovados
              </span>
              <span className="font-bold tabular-nums text-emerald-900 dark:text-emerald-200">
                {resumo.aprovados.qtd} ({formatCurrency(resumo.aprovados.valor)})
              </span>
            </div>

            <div className="flex items-center justify-between sm:justify-start gap-2.5 p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/60">
              <span className="flex items-center gap-2 font-semibold text-rose-800 dark:text-rose-300">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                Recusados
              </span>
              <span className="font-bold tabular-nums text-rose-900 dark:text-rose-200">
                {resumo.recusados.qtd} ({formatCurrency(resumo.recusados.valor)})
              </span>
            </div>

            <div className="flex items-center justify-between sm:justify-start gap-2.5 p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60">
              <span className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                Pendentes
              </span>
              <span className="font-bold tabular-nums text-amber-900 dark:text-amber-200">
                {resumo.pendentes.qtd} ({formatCurrency(resumo.pendentes.valor)})
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Status de pagamento dos orçamentos aprovados */}
      {resumo.aprovados.qtd > 0 && (
        <section className="bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-4">
          <div className="flex items-center gap-2.5">
            <Wallet className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
            <div>
              <h2 className="text-base font-bold text-[#111827] dark:text-slate-100">
                Status de pagamento (aprovados)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Controle manual de recebimentos dos {resumo.aprovados.qtd}{' '}
                {resumo.aprovados.qtd === 1 ? 'orçamento aprovado' : 'orçamentos aprovados'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/60">
              <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                Pago
              </div>
              <div className="text-2xl font-bold text-emerald-950 dark:text-emerald-100 tabular-nums mt-1">
                {pagamentos.pago.qtd}
              </div>
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
                {formatCurrency(pagamentos.pago.valor)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-900/60">
              <div className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                Parcial
              </div>
              <div className="text-2xl font-bold text-sky-950 dark:text-sky-100 tabular-nums mt-1">
                {pagamentos.parcial.qtd}
              </div>
              <div className="text-xs font-semibold text-sky-700 dark:text-sky-300 tabular-nums mt-0.5">
                {formatCurrency(pagamentos.parcial.valor)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60">
              <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                Aguardando pagamento
              </div>
              <div className="text-2xl font-bold text-amber-950 dark:text-amber-100 tabular-nums mt-1">
                {pagamentos.pendente.qtd}
              </div>
              <div className="text-xs font-semibold text-amber-700 dark:text-amber-300 tabular-nums mt-0.5">
                {formatCurrency(pagamentos.pendente.valor)}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Orçamentos Recentes / Filtro Rascunhos */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-[#111827] dark:text-slate-100">
              {filtroRecentes === 'rascunhos' ? 'Rascunhos' : 'Orçamentos recentes'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-1">
              <button
                type="button"
                onClick={() => setFiltroRecentes('enviados')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  filtroRecentes === 'enviados'
                    ? 'bg-teal-700 dark:bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#111827] dark:hover:text-white'
                }`}
              >
                Enviados ({orcamentosEnviados.length})
              </button>
              <button
                type="button"
                onClick={() => setFiltroRecentes('rascunhos')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  filtroRecentes === 'rascunhos'
                    ? 'bg-teal-700 dark:bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#111827] dark:hover:text-white'
                }`}
              >
                Rascunhos ({rascunhos.length})
              </button>
            </div>

            {orcamentos.length > 0 && (
              <button
                type="button"
                onClick={filtroRecentes === 'rascunhos' ? onVerRascunhos : onVerTodosOrcamentos}
                className="min-h-[40px] px-3 rounded-xl text-sm font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span>Ver todos</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {listaRecentes.length === 0 ? (
          <div className="bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-8 sm:p-12 text-center shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <EmptyStateIllustration />
            <h3 className="text-lg font-bold text-[#111827] dark:text-slate-100 mt-4">
              {filtroRecentes === 'rascunhos'
                ? 'Nenhum rascunho em andamento'
                : 'Nenhum orçamento criado ainda'}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
              {filtroRecentes === 'rascunhos'
                ? 'Ao começar um novo orçamento e concluir o passo 1, ele fica salvo aqui automaticamente.'
                : 'Crie seu primeiro orçamento guiado para calcular materiais, gerar PDF e enviar pelo WhatsApp em menos de 1 minuto.'}
            </p>
            <button
              type="button"
              onClick={onNovoOrcamento}
              className="mt-5 min-h-[48px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>Novo orçamento</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {listaRecentes.map((orc) => (
              <OrcamentoCard
                key={orc.id}
                orcamento={orc}
                perfil={perfil}
                categorias={categorias}
                formasPagamento={formasPagamento}
                onAbrirOrcamento={onAbrirOrcamento}
                onDuplicarOrcamento={onDuplicarOrcamento}
                onContinuarRascunho={onContinuarRascunho}
                onExcluirOrcamento={onExcluirOrcamento}
                onAtualizarResponsavelMateriais={onAtualizarResponsavelMateriais}
                onAtualizarPagamentoStatus={onAtualizarPagamentoStatus}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

interface SummaryCardProps {
  titulo: string;
  quantidade: number;
  valor: number;
  variacao: VariacaoMes;
  corTitulo: string;
  icone?: React.ReactNode;
}

function SummaryCard({
  titulo,
  quantidade,
  valor,
  variacao,
  corTitulo,
  icone,
}: SummaryCardProps) {
  return (
    <div className="bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-2">
      <div>
        <div className={`flex items-center gap-1.5 text-xs font-semibold ${corTitulo}`}>
          {icone}
          <span>{titulo}</span>
        </div>
        <div className="text-3xl sm:text-4xl font-bold text-[#111827] dark:text-slate-100 tabular-nums mt-1.5 tracking-tight">
          {quantidade}
        </div>
        <div className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 tabular-nums mt-0.5">
          {formatCurrency(valor)}
        </div>
      </div>

      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-1 text-[11px] font-medium">
        {variacao.positiva === true && (
          <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
        )}
        {variacao.positiva === false && (
          <TrendingDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
        )}
        <span
          className={
            variacao.positiva === true
              ? 'text-emerald-700 dark:text-emerald-400'
              : variacao.positiva === false
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-500 dark:text-slate-400'
          }
        >
          {variacao.texto}
        </span>
      </div>
    </div>
  );
}
