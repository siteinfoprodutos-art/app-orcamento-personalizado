import {
  Banknote,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Copy,
  CreditCard,
  Download,
  Hammer,
  Landmark,
  MessageCircle,
  Package,
  Phone,
  QrCode,
  Receipt,
  ThumbsDown,
  ThumbsUp,
  Wallet,
  XCircle,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useEffect, useMemo, useState} from 'react';
import {PublicQuoteSkeleton} from './Skeletons';
import {agruparOrcamentoPorCategoria, round2} from '../lib/dynamicFields';
import {copyMaterialsList, downloadMaterialsList} from '../lib/exportMaterials';
import {
  formatarQuantidadeComUnidade,
  formatCurrency,
  formatDateBR,
  formatItemCalculo,
  formatNumeroOrcamento,
  formatQuoteCode,
  formatSubtotalMateriais,
  formatValidityDateBR,
  onlyDigits,
} from '../lib/format';
import {formatarContaMaoObraItem} from '../lib/serviceCalculator';
import {
  formatarChavePixExibicao,
  gerarCodigoPixEMV,
  gerarQrCodeDataUrl,
  labelTipoChavePix,
} from '../lib/pix';
import {getSupabase} from '../lib/supabase';
import type {
  FormaPagamento,
  OrcamentoPublico,
  PagamentoStatus,
  TipoChavePix,
} from '../types/orcamento';

interface PublicOrcamentoPageProps {
  token: string;
}

export function PublicOrcamentoPage({token}: PublicOrcamentoPageProps) {
  const [orcamento, setOrcamento] = useState<OrcamentoPublico | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState<'aprovado' | 'recusado' | null>(null);
  const [respondendo, setRespondendo] = useState(false);
  const [copiadoLista, setCopiadoLista] = useState(false);
  const [copiadoPix, setCopiadoPix] = useState(false);
  const [recemAprovado, setRecemAprovado] = useState(false);
  const [modoValorPix, setModoValorPix] = useState<'entrada' | 'total'>('entrada');
  const [pixQrUrl, setPixQrUrl] = useState<string | null>(null);

  const carregarOrcamento = async () => {
    setCarregando(true);
    setErro(null);
    try {
      const supabase = getSupabase();
      const {data, error} = await supabase.rpc('obter_orcamento_publico', {
        p_token: token,
      });

      if (error) throw error;
      const raw = Array.isArray(data) ? data[0] : data;
      if (!raw) {
        setErro('Este orçamento não foi encontrado ou o link expirou.');
        setOrcamento(null);
        return;
      }

      const normalized: OrcamentoPublico = raw.orcamento
        ? {
            ...raw.orcamento,
            perfil: raw.perfil ?? raw.orcamento.perfil,
            itens: raw.itens ?? raw.itens_orcamento ?? raw.orcamento.itens ?? [],
            formas_pagamento:
              raw.formas_pagamento ?? raw.orcamento.formas_pagamento ?? [],
          }
        : {
            ...raw,
            itens: raw.itens ?? raw.itens_orcamento ?? [],
            formas_pagamento: raw.formas_pagamento ?? [],
          };

      setOrcamento(normalized);
      if (
        typeof normalized.entrada_percentual === 'number' &&
        normalized.entrada_percentual > 0 &&
        normalized.entrada_percentual < 100
      ) {
        setModoValorPix('entrada');
      } else {
        setModoValorPix('total');
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as {message: unknown}).message)
            : 'Não foi possível carregar este orçamento agora. Tente atualizar a página.';
      setErro(msg);
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarOrcamento();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const pixCalculado = useMemo(() => {
    if (!orcamento || orcamento.status !== 'aprovado') return null;
    const formasAtivas = (orcamento.formas_pagamento || []).filter((f) => f.ativo);
    const pixForma = formasAtivas.find((f) => f.tipo === 'pix');
    if (!pixForma || !pixForma.detalhes) return null;

    const d = pixForma.detalhes;
    const tipoChave = (String(d.tipo_chave || 'cpf') as TipoChavePix);
    const chave = String(d.chave || '');
    const nomeBeneficiario = String(
      d.nome_beneficiario || orcamento.perfil?.nome_empresa || '',
    );
    const cidade = String(d.cidade || orcamento.perfil?.cidade || '');

    const mostrarPrecos = orcamento.mostrar_precos_materiais !== false;
    const baseTotal = mostrarPrecos ? orcamento.total : orcamento.total_mao_de_obra;
    const temEntrada =
      typeof orcamento.entrada_percentual === 'number' &&
      orcamento.entrada_percentual > 0 &&
      orcamento.entrada_percentual < 100;
    const valEntrada = temEntrada
      ? round2(baseTotal * ((orcamento.entrada_percentual as number) / 100))
      : baseTotal;

    const valorCobrado =
      temEntrada && modoValorPix === 'entrada' ? valEntrada : baseTotal;

    const payload = gerarCodigoPixEMV({
      tipoChave,
      chave,
      nomeBeneficiario,
      cidade,
      valor: valorCobrado > 0 ? valorCobrado : null,
      txid: formatQuoteCode(orcamento.id),
    });

    if (!payload) return null;

    return {
      payload,
      tipoChave,
      chave,
      nomeBeneficiario,
      cidade,
      valorCobrado,
      temEntrada,
      percentualEntrada: orcamento.entrada_percentual as number,
      valEntrada,
      baseTotal,
    };
  }, [orcamento, modoValorPix]);

  useEffect(() => {
    let ativo = true;
    if (!pixCalculado?.payload) {
      setPixQrUrl(null);
      return;
    }
    gerarQrCodeDataUrl(pixCalculado.payload, 240)
      .then((url) => {
        if (ativo) setPixQrUrl(url);
      })
      .catch(() => {
        if (ativo) setPixQrUrl(null);
      });
    return () => {
      ativo = false;
    };
  }, [pixCalculado?.payload]);

  const handleResponder = async (decisao: 'aprovado' | 'recusado') => {
    setRespondendo(true);
    setErro(null);
    try {
      const supabase = getSupabase();
      const {data, error} = await supabase.rpc('responder_orcamento', {
        p_token: token,
        p_status: decisao,
      });

      if (error) throw error;
      const res = (Array.isArray(data) ? data[0] : data) as
        | {status?: 'aprovado' | 'recusado'; respondido_em?: string}
        | null
        | undefined;
      const statusFinal = res?.status || decisao;
      setOrcamento((prev) =>
        prev
          ? {
              ...prev,
              status: statusFinal,
              respondido_em: res?.respondido_em || new Date().toISOString(),
            }
          : prev,
      );
      setConfirmando(null);
      if (statusFinal === 'aprovado') {
        setRecemAprovado(true);
        window.scrollTo({top: 0, behavior: 'smooth'});
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as {message: unknown}).message)
            : 'Não conseguimos registrar sua resposta. Verifique sua conexão e tente novamente.';
      setErro(msg);
    } finally {
      setRespondendo(false);
    }
  };

  if (carregando) {
    return <PublicQuoteSkeleton />;
  }

  if (erro || !orcamento) {
    return (
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#0B0F17] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <XCircle className="w-11 h-11 text-rose-600 dark:text-rose-400 mx-auto" />
          <h1 className="text-xl font-bold text-[#111827] dark:text-slate-100">
            Link indisponível
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {erro || 'Este orçamento não foi encontrado. Solicite um novo link ao profissional.'}
          </p>
        </div>
      </div>
    );
  }

  const todosItens = orcamento.itens || [];
  const mostrarPrecosMateriais = orcamento.mostrar_precos_materiais !== false;
  const totalVisivel = mostrarPrecosMateriais
    ? orcamento.total
    : orcamento.total_mao_de_obra;
  const validadeDias =
    typeof orcamento.validade_dias === 'number' && orcamento.validade_dias > 0
      ? orcamento.validade_dias
      : 15;
  const temEntrada =
    typeof orcamento.entrada_percentual === 'number' &&
    orcamento.entrada_percentual > 0 &&
    orcamento.entrada_percentual < 100;
  const valorEntrada = temEntrada
    ? round2(totalVisivel * ((orcamento.entrada_percentual as number) / 100))
    : 0;
  const valorRestante = temEntrada ? round2(totalVisivel - valorEntrada) : 0;
  const formasAtivas: FormaPagamento[] = (orcamento.formas_pagamento || []).filter(
    (f) => f.ativo,
  );
  const pagamentoStatus: PagamentoStatus = orcamento.pagamento_status || 'pendente';

  const empresaNome = orcamento.perfil?.nome_empresa || 'Profissional Responsável';

  const grupos = agruparOrcamentoPorCategoria(
    orcamento.categoria,
    orcamento.dados_categoria,
    todosItens,
    [],
    orcamento.categorias_nomes,
    orcamento.categoria_nome,
  );

  const nomesCategoriasMap: Record<string, string> = {};
  for (const g of grupos) {
    nomesCategoriasMap[g.categoriaId] = g.nome;
  }

  const categoriaLabel = grupos.map((g) => g.nome).join(' + ');
  const temMateriais = todosItens.some((i) => i.tipo === 'material');

  const proPhoneDigits = onlyDigits(orcamento.perfil?.telefone || '');
  const proWhatsApp =
    proPhoneDigits.length >= 10
      ? `https://wa.me/${proPhoneDigits.startsWith('55') ? proPhoneDigits : `55${proPhoneDigits}`}`
      : null;

  const handleCopiarMateriais = async () => {
    const ok = await copyMaterialsList(
      orcamento.cliente_nome,
      empresaNome,
      todosItens,
      mostrarPrecosMateriais,
      nomesCategoriasMap,
    );
    if (ok) {
      setCopiadoLista(true);
      setTimeout(() => setCopiadoLista(false), 2500);
    }
  };

  const handleBaixarMateriais = () => {
    downloadMaterialsList(
      orcamento.cliente_nome,
      empresaNome,
      todosItens,
      mostrarPrecosMateriais,
      nomesCategoriasMap,
    );
  };

  const handleCopiarPix = async (payload: string) => {
    try {
      await navigator.clipboard.writeText(payload);
      setCopiadoPix(true);
      setTimeout(() => setCopiadoPix(false), 2500);
    } catch {
      // Silencioso caso bloqueado
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#0B0F17] py-5 sm:py-10 px-4 pb-32">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Cabeçalho com a marca do profissional */}
        <header className="bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <div className="h-1.5 bg-teal-700 dark:bg-teal-500" />
          <div className="p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
                {orcamento.perfil?.logo_url ? (
                  <img
                    src={orcamento.perfil.logo_url}
                    alt={`Logo de ${empresaNome}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain p-1.5"
                  />
                ) : (
                  <Building2 className="w-7 h-7 text-slate-400" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-teal-700 dark:text-teal-400">
                  <span>
                    Orçamento{' '}
                    {typeof orcamento.numero === 'number' && orcamento.numero > 0
                      ? `Nº ${formatNumeroOrcamento(orcamento.numero)}`
                      : formatQuoteCode(orcamento.id)}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-bold text-[#111827] dark:text-slate-100 truncate">
                  {empresaNome}
                </h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
                  {orcamento.perfil?.documento && (
                    <span>CPF/CNPJ: {orcamento.perfil.documento}</span>
                  )}
                  {orcamento.perfil?.telefone && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5" />
                      {orcamento.perfil.telefone}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Emitido em {formatDateBR(orcamento.created_at)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Válido até {formatValidityDateBR(orcamento.created_at, validadeDias)}
              </div>
              <div className="text-sm font-semibold text-[#111827] dark:text-slate-100 mt-1 flex sm:justify-end items-center gap-1.5">
                <Briefcase className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>{categoriaLabel}</span>
              </div>
            </div>
          </div>
        </header>

        {/* Tela/Cartão animado de sucesso após aprovar */}
        <AnimatePresence>
          {orcamento.status === 'aprovado' && (
            <motion.div
              initial={recemAprovado ? {opacity: 0, scale: 0.96, y: -10} : false}
              animate={{opacity: 1, scale: 1, y: 0}}
              transition={{duration: 0.28, ease: 'easeOut'}}
              className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/80 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3.5">
                <motion.div
                  initial={recemAprovado ? {scale: 0.5, rotate: -15} : false}
                  animate={{scale: 1, rotate: 0}}
                  transition={{type: 'spring', stiffness: 280, damping: 18}}
                  className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0"
                >
                  <CheckCircle2 className="w-6 h-6" />
                </motion.div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-emerald-200">
                    {recemAprovado ? 'Orçamento aprovado com sucesso!' : 'Orçamento aprovado'}
                  </h2>
                  <p className="text-sm text-emerald-800 dark:text-emerald-300 mt-0.5">
                    O profissional já recebeu sua confirmação. A lista de materiais abaixo está
                    liberada para copiar ou baixar.
                  </p>
                  {orcamento.responsavel_materiais && (
                    <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 mt-1.5">
                      Responsável pela compra dos materiais:{' '}
                      {orcamento.responsavel_materiais === 'profissional'
                        ? 'Profissional'
                        : 'Cliente'}
                    </p>
                  )}
                  <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-emerald-200/80 dark:border-emerald-800/70 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                    <Wallet className="w-3.5 h-3.5" />
                    <span>
                      Status do pagamento:{' '}
                      {pagamentoStatus === 'pago'
                        ? 'Pago'
                        : pagamentoStatus === 'parcial'
                          ? 'Parcial'
                          : 'Pendente'}
                    </span>
                  </div>
                </div>
              </div>
              {proWhatsApp && (
                <a
                  href={proWhatsApp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Falar no WhatsApp</span>
                </a>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {orcamento.status === 'recusado' && (
          <motion.div
            initial={{opacity: 0, y: -6}}
            animate={{opacity: 1, y: 0}}
            className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/80 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <XCircle className="w-6 h-6 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-bold text-rose-950 dark:text-rose-200">
                  Orçamento recusado
                </h2>
                <p className="text-sm text-rose-800 dark:text-rose-300 mt-0.5">
                  Sua resposta foi registrada. Se desejar ajustar valores ou detalhes do serviço,
                  fale diretamente com o profissional.
                </p>
              </div>
            </div>
            {proWhatsApp && (
              <a
                href={proWhatsApp}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-4 rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-900 dark:text-rose-200 text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Conversar no WhatsApp</span>
              </a>
            )}
          </motion.div>
        )}

        {/* Valor total em destaque + Cliente */}
        <section className="bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Preparado para
              </div>
              <div className="text-xl font-bold text-[#111827] dark:text-slate-100">
                {orcamento.cliente_nome}
              </div>
              {grupos.length > 1 && (
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Inclui {grupos.length} categorias de serviço com subtotais detalhados abaixo
                </div>
              )}
            </div>
            <div className="sm:text-right bg-teal-50/70 dark:bg-teal-950/40 border border-teal-200/70 dark:border-teal-800/70 rounded-2xl px-4 py-3 shrink-0">
              <div className="text-xs font-semibold text-teal-800 dark:text-teal-300">
                {mostrarPrecosMateriais ? 'Valor Total Estimado' : 'Total de Mão de Obra'}
              </div>
              <div className="text-3xl font-bold text-teal-700 dark:text-teal-300 tabular-nums mt-0.5">
                {formatCurrency(totalVisivel)}
              </div>
            </div>
          </div>
        </section>

        {/* Seções agrupadas por categoria (Ordem: Serviço → Materiais → Mão de obra → Subtotal) */}
        {grupos.map((grupo) => {
          const subtotalCategoriaVisivel = mostrarPrecosMateriais
            ? grupo.subtotalTotal
            : grupo.subtotalMaoObra;
          const matSub = formatSubtotalMateriais(
            grupo.subtotalMateriais,
            grupo.qtdMateriaisComPreco,
            grupo.qtdMateriaisSemPreco,
          );

          return (
            <section
              key={grupo.categoriaId}
              className="bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
            >
              {/* Cabeçalho da categoria com subtotal */}
              <div className="px-5 py-4 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-teal-700 dark:bg-teal-600 text-white flex items-center justify-center shrink-0">
                    <Briefcase className="w-4 h-4" />
                  </span>
                  <h2 className="text-base sm:text-lg font-bold text-[#111827] dark:text-slate-100 truncate">
                    {grupo.nome}
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Subtotal {grupo.nome}
                  </div>
                  <div className="text-base sm:text-lg font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                    {formatCurrency(subtotalCategoriaVisivel)}
                  </div>
                </div>
              </div>

              <div className="p-5 space-y-5">
                {/* 1. Dados do serviço / Especificações */}
                {grupo.camposResumo.length > 0 && (
                  <div className="space-y-2 text-sm pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      Dados do serviço
                    </div>
                    {grupo.camposResumo.map((campo, idx) => (
                      <div key={idx} className="space-y-1">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {campo.label}
                          </span>
                          <span className="font-semibold text-[#111827] dark:text-slate-100 tabular-nums">
                            {campo.valorFormatado}
                          </span>
                        </div>
                        {campo.linhasGrupo && (
                          <div className="pl-3 border-l border-slate-200 dark:border-slate-700 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                            {campo.linhasGrupo.map((linha, lIdx) => (
                              <div key={lIdx}>{linha}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* 2. Materiais da categoria */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#111827] dark:text-slate-100">
                      <Package className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                      <span>Materiais</span>
                    </div>
                    {mostrarPrecosMateriais && (
                      <span
                        className={`text-sm font-bold tabular-nums text-right ${
                          matSub.apenasAConsultar
                            ? 'text-amber-700 dark:text-amber-400 text-xs sm:text-sm'
                            : 'text-[#111827] dark:text-slate-100'
                        }`}
                      >
                        {matSub.texto}
                        {matSub.complemento && (
                          <span className="block text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            {matSub.complemento}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
                    {grupo.materiais.length === 0 ? (
                      <div className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
                        Nenhum material listado.
                      </div>
                    ) : (
                      grupo.materiais.map((item, idx) => {
                        const calc = formatItemCalculo(
                          item.quantidade,
                          item.unidade,
                          item.preco_unitario,
                        );
                        return (
                          <div
                            key={item.id || idx}
                            className="px-4 py-3 flex items-center justify-between gap-4 text-sm"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-[#111827] dark:text-slate-100">
                                {item.descricao}
                              </div>
                              <div
                                className={`text-xs tabular-nums ${
                                  mostrarPrecosMateriais && calc.semPreco
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {mostrarPrecosMateriais
                                  ? calc.semPreco
                                    ? calc.contaCompleta
                                    : `${calc.contaSemResultado} =`
                                  : formatarQuantidadeComUnidade(item.quantidade, item.unidade)}
                              </div>
                            </div>
                            {mostrarPrecosMateriais && !calc.semPreco && (
                              <div className="font-bold text-[#111827] dark:text-slate-100 tabular-nums shrink-0">
                                {calc.subtotalFormatado}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* 3. Mão de Obra da categoria (por último) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#111827] dark:text-slate-100">
                      <Hammer className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                      <span>Mão de Obra</span>
                    </div>
                    <span className="text-sm font-bold text-[#111827] dark:text-slate-100 tabular-nums">
                      {formatCurrency(grupo.subtotalMaoObra)}
                    </span>
                  </div>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
                    {grupo.maoDeObra.length === 0 ? (
                      <div className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
                        Nenhum item de mão de obra listado.
                      </div>
                    ) : (
                      grupo.maoDeObra.map((item, idx) => {
                        const contaMO = formatarContaMaoObraItem(
                          grupo.dados,
                          item.quantidade,
                          item.unidade,
                          Number(item.preco_unitario || 0),
                        );
                        const calc = formatItemCalculo(
                          item.quantidade,
                          item.unidade,
                          Number(item.preco_unitario || 0),
                        );
                        return (
                          <div
                            key={item.id || idx}
                            className="px-4 py-3 flex items-center justify-between gap-4 text-sm"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-[#111827] dark:text-slate-100">
                                {item.descricao}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                {contaMO || `${calc.contaSemResultado} =`}
                              </div>
                            </div>
                            <div className="font-bold text-[#111827] dark:text-slate-100 tabular-nums shrink-0">
                              {calc.subtotalFormatado}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* 4. Subtotal da categoria */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-sm sm:text-base tabular-nums">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">
                    Subtotal {grupo.nome}
                  </span>
                  <span className="font-bold text-teal-700 dark:text-teal-400">
                    {formatCurrency(subtotalCategoriaVisivel)}
                  </span>
                </div>
              </div>
            </section>
          );
        })}

        {/* Resumo final logo após todas as seções: Materiais → Mão de Obra → Total Geral */}
        {(() => {
          const qtdMatComPreco = grupos.reduce((acc, g) => acc + g.qtdMateriaisComPreco, 0);
          const qtdMatSemPreco = grupos.reduce((acc, g) => acc + g.qtdMateriaisSemPreco, 0);
          const totalMatInfo = formatSubtotalMateriais(
            orcamento.total_materiais,
            qtdMatComPreco,
            qtdMatSemPreco,
          );
          return (
            <section className="bg-teal-50/70 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/80 rounded-2xl p-5 sm:p-6 space-y-2.5 tabular-nums shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
              {mostrarPrecosMateriais && (
                <div className="flex items-center justify-between text-sm text-slate-700 dark:text-slate-300">
                  <span>Total Materiais</span>
                  <span
                    className={`font-semibold ${
                      totalMatInfo.apenasAConsultar ? 'text-amber-700 dark:text-amber-400' : ''
                    }`}
                  >
                    {totalMatInfo.texto}
                    {totalMatInfo.complemento && (
                      <span className="text-amber-700 dark:text-amber-400 ml-1">
                        ({totalMatInfo.complemento})
                      </span>
                    )}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-sm text-slate-700 dark:text-slate-300">
                <span>Total Mão de Obra</span>
                <span className="font-semibold">
                  {formatCurrency(orcamento.total_mao_de_obra)}
                </span>
              </div>
              <div className="pt-3 border-t border-teal-200/80 dark:border-teal-800/80 flex items-center justify-between gap-3">
                <span className="text-base font-bold text-teal-950 dark:text-teal-100">
                  {mostrarPrecosMateriais ? 'Total Geral' : 'Total de Mão de Obra'}
                </span>
                <span className="text-2xl sm:text-3xl font-bold text-teal-700 dark:text-teal-300">
                  {formatCurrency(totalVisivel)}
                </span>
              </div>
            </section>
          );
        })()}

        {/* Exportar lista completa de materiais quando aprovado */}
        {orcamento.status === 'aprovado' && temMateriais && (
          <section className="bg-white dark:bg-[#131924] border border-emerald-200 dark:border-emerald-800/70 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <div>
              <div className="text-sm font-bold text-[#111827] dark:text-slate-100">
                Exportar lista completa de materiais
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {grupos.length > 1
                  ? 'Itens organizados por categoria para facilitar a compra'
                  : 'Copie ou baixe a lista para consultar na loja'}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleCopiarMateriais}
                className="min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                {copiadoLista ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <ClipboardCopy className="w-4 h-4" />
                )}
                <span>{copiadoLista ? 'Lista copiada!' : 'Copiar lista'}</span>
              </button>
              <button
                type="button"
                onClick={handleBaixarMateriais}
                className="min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Baixar (.txt)</span>
              </button>
            </div>
          </section>
        )}

        {/* Formas de pagamento ativas (liberadas após aprovação) */}
        {orcamento.status === 'aprovado' && formasAtivas.length > 0 && (
          <section className="bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <div className="flex items-center gap-2.5">
              <Wallet className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#111827] dark:text-slate-100">
                  Formas de pagamento
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Escolha a opção mais prática para efetuar o pagamento com o profissional
                </p>
              </div>
            </div>

            {/* Bloco Pix com QR Code e Copia e Cola */}
            {pixCalculado && (
              <div className="rounded-2xl border border-teal-200 dark:border-teal-800/80 bg-teal-50/50 dark:bg-teal-950/25 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-teal-950 dark:text-teal-100">
                    <QrCode className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                    <span>Pagar com Pix</span>
                  </div>
                  <span className="text-lg font-bold text-teal-700 dark:text-teal-300 tabular-nums">
                    {formatCurrency(pixCalculado.valorCobrado)}
                  </span>
                </div>

                {pixCalculado.temEntrada && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setModoValorPix('entrada')}
                      className={`min-h-[46px] px-3 rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer tabular-nums ${
                        modoValorPix === 'entrada'
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      Entrada ({pixCalculado.percentualEntrada}%) ·{' '}
                      {formatCurrency(pixCalculado.valEntrada)}
                    </button>
                    <button
                      type="button"
                      onClick={() => setModoValorPix('total')}
                      className={`min-h-[46px] px-3 rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer tabular-nums ${
                        modoValorPix === 'total'
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      Valor total · {formatCurrency(pixCalculado.baseTotal)}
                    </button>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-center gap-5">
                  {pixQrUrl && (
                    <div className="p-2.5 bg-white rounded-2xl border border-slate-200 shadow-xs shrink-0">
                      <img
                        src={pixQrUrl}
                        alt="QR Code Pix para pagamento"
                        className="w-44 h-44 object-contain"
                      />
                    </div>
                  )}

                  <div className="flex-1 w-full space-y-3">
                    <div className="space-y-1 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Beneficiário: </span>
                        <strong>{pixCalculado.nomeBeneficiario}</strong>
                      </div>
                      {pixCalculado.cidade && (
                        <div>
                          <span className="text-slate-500 dark:text-slate-400">Cidade: </span>
                          <strong>{pixCalculado.cidade}</strong>
                        </div>
                      )}
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">
                          Chave ({labelTipoChavePix(pixCalculado.tipoChave)}):{' '}
                        </span>
                        <strong className="break-all">
                          {formatarChavePixExibicao(
                            pixCalculado.tipoChave,
                            pixCalculado.chave,
                          )}
                        </strong>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopiarPix(pixCalculado.payload)}
                      className="w-full min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      {copiadoPix ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Código Pix copiado!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>Copiar código Pix</span>
                        </>
                      )}
                    </button>

                    <div className="text-[11px] font-mono break-all bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 text-slate-600 dark:text-slate-400 max-h-20 overflow-y-auto">
                      {pixCalculado.payload}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Demais formas ativas */}
            {formasAtivas.some((f) => f.tipo !== 'pix') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {formasAtivas
                  .filter((f) => f.tipo !== 'pix')
                  .map((forma) => {
                    const d = forma.detalhes || {};
                    if (forma.tipo === 'cartao_credito') {
                      const maxP = Number(d.max_parcelas) || 0;
                      const juros = String(d.observacao_juros || '').trim();
                      return (
                        <div
                          key={forma.tipo}
                          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1"
                        >
                          <div className="flex items-center gap-2 text-sm font-bold text-[#111827] dark:text-slate-100">
                            <CreditCard className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                            <span>Cartão de crédito</span>
                          </div>
                          {maxP > 0 && (
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                              Até <strong>{maxP}x</strong>
                              {juros ? ` · ${juros}` : ''}
                            </p>
                          )}
                          {!maxP && juros && (
                            <p className="text-xs text-slate-600 dark:text-slate-400">{juros}</p>
                          )}
                        </div>
                      );
                    }
                    if (forma.tipo === 'transferencia') {
                      const banco = String(d.banco || '').trim();
                      const agencia = String(d.agencia || '').trim();
                      const conta = String(d.conta || '').trim();
                      const titular = String(d.titular || '').trim();
                      const documento = String(d.documento || '').trim();
                      return (
                        <div
                          key={forma.tipo}
                          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1 sm:col-span-2"
                        >
                          <div className="flex items-center gap-2 text-sm font-bold text-[#111827] dark:text-slate-100">
                            <Landmark className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                            <span>Transferência bancária</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400 pt-1">
                            {banco && <div>Banco: <strong>{banco}</strong></div>}
                            {agencia && <div>Agência: <strong>{agencia}</strong></div>}
                            {conta && <div>Conta: <strong>{conta}</strong></div>}
                            {titular && <div>Titular: <strong>{titular}</strong></div>}
                            {documento && <div>CPF/CNPJ: <strong>{documento}</strong></div>}
                          </div>
                        </div>
                      );
                    }
                    if (forma.tipo === 'outro') {
                      const desc = String(d.descricao || '').trim();
                      return (
                        <div
                          key={forma.tipo}
                          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1"
                        >
                          <div className="flex items-center gap-2 text-sm font-bold text-[#111827] dark:text-slate-100">
                            <Wallet className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                            <span>Outra forma</span>
                          </div>
                          {desc && (
                            <p className="text-xs text-slate-600 dark:text-slate-400">{desc}</p>
                          )}
                        </div>
                      );
                    }

                    const meta =
                      forma.tipo === 'dinheiro'
                        ? {label: 'Dinheiro', Icon: Banknote}
                        : forma.tipo === 'cartao_debito'
                          ? {label: 'Cartão de débito', Icon: CreditCard}
                          : {label: 'Boleto bancário', Icon: Receipt};
                    const FormaIcon = meta.Icon;
                    return (
                      <div
                        key={forma.tipo}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-center gap-2 text-sm font-bold text-[#111827] dark:text-slate-100"
                      >
                        <FormaIcon className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                        <span>{meta.label}</span>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>
        )}

        {(temEntrada || orcamento.condicoes_pagamento || orcamento.observacoes) && (
          <section className="bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-2.5">
            <h2 className="text-sm font-bold text-[#111827] dark:text-slate-100">
              Observações e Condições
            </h2>
            {temEntrada && (
              <p className="text-sm text-teal-800 dark:text-teal-300 tabular-nums">
                Entrada de <strong>{orcamento.entrada_percentual}%</strong>:{' '}
                <strong>{formatCurrency(valorEntrada)}</strong> · Saldo restante:{' '}
                <strong>{formatCurrency(valorRestante)}</strong>
              </p>
            )}
            {orcamento.condicoes_pagamento && (
              <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line">
                {orcamento.condicoes_pagamento}
              </p>
            )}
            {orcamento.observacoes && (
              <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line">
                {orcamento.observacoes}
              </p>
            )}
          </section>
        )}
      </div>

      {/* Rodapé fixo sempre visível com o total (e botões Aprovar/Recusar quando pendente) */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#131924]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-4 py-3 pb-safe shadow-[0_-6px_24px_rgba(15,23,42,0.08)]">
        <div className="max-w-3xl mx-auto space-y-2.5">
          {orcamento.status === 'pendente' ? (
            confirmando ? (
              <div className="space-y-2.5">
                <p className="text-sm font-semibold text-[#111827] dark:text-slate-100 text-center">
                  {confirmando === 'aprovado'
                    ? 'Confirmar aprovação deste orçamento?'
                    : 'Confirmar recusa deste orçamento?'}
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={respondendo}
                    onClick={() => setConfirmando(null)}
                    className="min-h-[50px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-sm cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    disabled={respondendo}
                    onClick={() => handleResponder(confirmando)}
                    className={`min-h-[50px] rounded-xl text-white font-semibold text-sm cursor-pointer ${
                      confirmando === 'aprovado'
                        ? 'bg-emerald-600 hover:bg-emerald-700'
                        : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                  >
                    {respondendo
                      ? 'Enviando...'
                      : confirmando === 'aprovado'
                        ? 'Sim, aprovar'
                        : 'Sim, recusar'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between text-xs sm:text-sm tabular-nums px-0.5">
                  <span className="font-medium text-slate-500 dark:text-slate-400">
                    {mostrarPrecosMateriais ? 'Total Geral' : 'Total de Mão de Obra'}
                  </span>
                  <span className="text-base sm:text-lg font-bold text-teal-700 dark:text-teal-300">
                    {formatCurrency(totalVisivel)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setConfirmando('recusado')}
                    className="min-h-[52px] px-4 rounded-xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ThumbsDown className="w-5 h-5 shrink-0" />
                    <span>Recusar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmando('aprovado')}
                    className="min-h-[52px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shadow-sm"
                  >
                    <ThumbsUp className="w-5 h-5 shrink-0" />
                    <span>Aprovar</span>
                  </button>
                </div>
              </>
            )
          ) : (
            <div className="flex items-center justify-between gap-3 py-0.5 tabular-nums">
              <span className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300">
                {mostrarPrecosMateriais ? 'Total Geral' : 'Total de Mão de Obra'}
              </span>
              <span className="text-lg sm:text-xl font-bold text-teal-700 dark:text-teal-300">
                {formatCurrency(totalVisivel)}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
