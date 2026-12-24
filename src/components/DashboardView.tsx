import {
  ArrowRight,
  Bell,
  CheckCheck,
  CheckCircle2,
  Clock,
  FilePlus2,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {useMemo} from 'react';
import {EmptyStateIllustration} from './EmptyStateIllustration';
import {OrcamentoCard} from './OrcamentosListView';
import {DashboardSkeleton} from './Skeletons';
import {formatCurrency, formatDateTimeBR} from '../lib/format';
import type {
  Categoria,
  Notificacao,
  Orcamento,
  Perfil,
  ResponsavelMateriais,
} from '../types/orcamento';

interface DashboardViewProps {
  perfil: Perfil | null;
  orcamentos: Orcamento[];
  categorias: Categoria[];
  notificacoes: Notificacao[];
  carregando: boolean;
  onNovoOrcamento: () => void;
  onVerTodosOrcamentos: () => void;
  onAbrirOrcamento: (orcamento: Orcamento) => void;
  onDuplicarOrcamento: (orcamento: Orcamento) => void;
  onExcluirOrcamento: (orcamentoId: string) => Promise<void>;
  onAtualizarResponsavelMateriais: (
    orcamentoId: string,
    responsavel: ResponsavelMateriais,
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
  notificacoes,
  carregando,
  onNovoOrcamento,
  onVerTodosOrcamentos,
  onAbrirOrcamento,
  onDuplicarOrcamento,
  onExcluirOrcamento,
  onAtualizarResponsavelMateriais,
  onMarcarNotificacaoLida,
  onMarcarTodasLidas,
}: DashboardViewProps) {
  const {resumo, variacoes, grafico} = useMemo(() => {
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

    for (const orc of orcamentos) {
      const val = Number(orc.valor_total || 0);
      const dt = new Date(orc.criado_em);
      const ehMesAtual =
        !Number.isNaN(dt.getTime()) &&
        dt.getFullYear() === anoAtual &&
        dt.getMonth() === mesAtual;
      const ehMesAnterior =
        !Number.isNaN(dt.getTime()) &&
        dt.getFullYear() === anoAnterior &&
        dt.getMonth() === mesAnterior;

      acc.total.qtd += 1;
      acc.total.valor += val;
      if (ehMesAtual) acc.total.mesAtual += 1;
      if (ehMesAnterior) acc.total.mesAnterior += 1;

      if (orc.status === 'aprovado') {
        acc.aprovados.qtd += 1;
        acc.aprovados.valor += val;
        if (ehMesAtual) acc.aprovados.mesAtual += 1;
        if (ehMesAnterior) acc.aprovados.mesAnterior += 1;
      } else if (orc.status === 'recusado') {
        acc.recusados.qtd += 1;
        acc.recusados.valor += val;
        if (ehMesAtual) acc.recusados.mesAtual += 1;
        if (ehMesAnterior) acc.recusados.mesAnterior += 1;
      } else {
        acc.pendentes.qtd += 1;
        acc.pendentes.valor += val;
        if (ehMesAtual) acc.pendentes.mesAtual += 1;
        if (ehMesAnterior) acc.pendentes.mesAnterior += 1;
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
    };
  }, [orcamentos]);

  const naoLidas = useMemo(() => notificacoes.filter((n) => !n.lida), [notificacoes]);
  const recentes = useMemo(() => orcamentos.slice(0, 5), [orcamentos]);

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

      {/* Orçamentos Recentes */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-[#111827] dark:text-slate-100">
            Orçamentos recentes
          </h2>
          {orcamentos.length > 0 && (
            <button
              type="button"
              onClick={onVerTodosOrcamentos}
              className="min-h-[40px] px-3 rounded-xl text-sm font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span>Ver todos ({orcamentos.length})</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {orcamentos.length === 0 ? (
          <div className="bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-8 sm:p-12 text-center shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <EmptyStateIllustration />
            <h3 className="text-lg font-bold text-[#111827] dark:text-slate-100 mt-4">
              Nenhum orçamento criado ainda
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
              Crie seu primeiro orçamento guiado para calcular materiais, gerar PDF e enviar pelo
              WhatsApp em menos de 1 minuto.
            </p>
            <button
              type="button"
              onClick={onNovoOrcamento}
              className="mt-5 min-h-[48px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>Crie seu primeiro orçamento</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {recentes.map((orc) => (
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
