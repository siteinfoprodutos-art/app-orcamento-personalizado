import {
  Check,
  Copy,
  Download,
  Eye,
  FileText,
  Link2,
  Loader2,
  MessageCircle,
  QrCode,
  Wallet,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {agruparOrcamentoPorCategoria, round2} from '../lib/dynamicFields';
import {
  buildPublicQuoteUrl,
  buildWhatsAppUrl,
  formatCurrency,
  formatDateBR,
  formatItemCalculo,
  formatNumeroOrcamento,
  formatOrcamentoPdfFilename,
  formatQuantidadeBR,
  formatSubtotalMateriais,
  formatValidityDateBR,
} from '../lib/format';
import {formatarContaMaoObraItem} from '../lib/serviceCalculator';
import {
  baixarBlobPdf,
  gerarOrcamentoPdfBlob,
  type OpcoesPdfOrcamento,
  type ResultadoPdfOrcamento,
} from '../lib/pdfGenerator';
import {
  formatarChavePixExibicao,
  labelTipoChavePix,
} from '../lib/pix';
import {getCachedRuntimeConfig} from '../lib/supabase';
import type {
  Categoria,
  FormaPagamento,
  ItemOrcamento,
  Orcamento,
  Perfil,
  TipoChavePix,
} from '../types/orcamento';

interface PdfPreviewModalProps {
  aberto: boolean;
  orcamento: Orcamento;
  itens: ItemOrcamento[];
  perfil: Perfil | null;
  categorias: Categoria[];
  formasPagamento: FormaPagamento[];
  onClose: () => void;
}

export function PdfPreviewModal({
  aberto,
  orcamento,
  itens,
  perfil,
  categorias,
  formasPagamento,
  onClose,
}: PdfPreviewModalProps) {
  const temFormasAtivas = useMemo(
    () => (formasPagamento || []).some((f) => f.ativo),
    [formasPagamento],
  );
  const temLinkPublico = Boolean(orcamento.token_publico);

  const [mostrarPrecos, setMostrarPrecos] = useState(
    orcamento.mostrar_precos_materiais !== false,
  );
  const [incluirPagamentoPix, setIncluirPagamentoPix] = useState(temFormasAtivas);
  const [incluirLinkAprovacao, setIncluirLinkAprovacao] = useState(temLinkPublico);

  const [modoVisualizacao, setModoVisualizacao] = useState<'resumo' | 'pdf'>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 768 ? 'pdf' : 'resumo',
  );

  const [gerando, setGerando] = useState(false);
  const [erroPdf, setErroPdf] = useState<string | null>(null);
  const [resultadoPdf, setResultadoPdf] = useState<ResultadoPdfOrcamento | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [avisoCompartilhamento, setAvisoCompartilhamento] = useState<string | null>(null);
  const [compartilhando, setCompartilhando] = useState(false);

  const whatsappFallbackRef = useRef<HTMLAnchorElement | null>(null);
  const runtimeAppUrl = getCachedRuntimeConfig()?.appUrl || '';

  useEffect(() => {
    if (!aberto) return;
    setMostrarPrecos(orcamento.mostrar_precos_materiais !== false);
    setIncluirPagamentoPix(temFormasAtivas);
    setIncluirLinkAprovacao(temLinkPublico);
    setAvisoCompartilhamento(null);
    setErroPdf(null);
  }, [aberto, orcamento.id, orcamento.mostrar_precos_materiais, temFormasAtivas, temLinkPublico]);

  const opcoesPdf: OpcoesPdfOrcamento = useMemo(
    () => ({
      mostrarPrecosMateriais: mostrarPrecos,
      incluirFormasPagamentoPix: incluirPagamentoPix,
      incluirLinkAprovacaoOnline: incluirLinkAprovacao && temLinkPublico,
    }),
    [mostrarPrecos, incluirPagamentoPix, incluirLinkAprovacao, temLinkPublico],
  );

  useEffect(() => {
    if (!aberto) return;
    let cancelado = false;
    let urlCriada: string | null = null;

    setGerando(true);
    setErroPdf(null);

    const timer = window.setTimeout(async () => {
      try {
        const res = await gerarOrcamentoPdfBlob(
          orcamento,
          itens,
          perfil,
          categorias,
          runtimeAppUrl,
          formasPagamento,
          opcoesPdf,
        );
        if (cancelado) return;
        urlCriada = URL.createObjectURL(res.blob);
        setResultadoPdf(res);
        setBlobUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return urlCriada;
        });
      } catch (err) {
        if (cancelado) return;
        setErroPdf(
          err instanceof Error
            ? err.message
            : 'Não foi possível gerar a pré-visualização do PDF.',
        );
      } finally {
        if (!cancelado) setGerando(false);
      }
    }, 120);

    return () => {
      cancelado = true;
      window.clearTimeout(timer);
    };
  }, [aberto, orcamento, itens, perfil, categorias, formasPagamento, runtimeAppUrl, opcoesPdf]);

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fileName = useMemo(() => formatOrcamentoPdfFilename(orcamento), [orcamento]);
  const publicUrl = useMemo(
    () => (temLinkPublico ? buildPublicQuoteUrl(orcamento.token_publico, runtimeAppUrl) : ''),
    [orcamento.token_publico, runtimeAppUrl, temLinkPublico],
  );
  const whatsappUrl = useMemo(
    () =>
      buildWhatsAppUrl(orcamento, perfil, runtimeAppUrl, {
        mostrarPrecosMateriais: mostrarPrecos,
        incluirLink: incluirLinkAprovacao && temLinkPublico,
      }),
    [orcamento, perfil, runtimeAppUrl, mostrarPrecos, incluirLinkAprovacao, temLinkPublico],
  );

  const grupos = useMemo(
    () =>
      agruparOrcamentoPorCategoria(
        orcamento.categoria,
        orcamento.dados_categoria,
        itens,
        categorias,
      ),
    [orcamento.categoria, orcamento.dados_categoria, itens, categorias],
  );

  const totalMateriais = useMemo(
    () => round2(grupos.reduce((acc, g) => acc + g.subtotalMateriais, 0)),
    [grupos],
  );
  const totalMaoObra = useMemo(
    () => round2(grupos.reduce((acc, g) => acc + g.subtotalMaoObra, 0)),
    [grupos],
  );
  const totalGeral = round2(totalMateriais + totalMaoObra);
  const totalVisivel = mostrarPrecos ? totalGeral : totalMaoObra;
  const qtdMatComPreco = grupos.reduce((acc, g) => acc + g.qtdMateriaisComPreco, 0);
  const qtdMatSemPreco = grupos.reduce((acc, g) => acc + g.qtdMateriaisSemPreco, 0);
  const totalMatInfo = formatSubtotalMateriais(totalMateriais, qtdMatComPreco, qtdMatSemPreco);

  const temEntrada =
    typeof orcamento.entrada_percentual === 'number' &&
    orcamento.entrada_percentual > 0 &&
    orcamento.entrada_percentual < 100;
  const valorEntrada = temEntrada
    ? round2(totalVisivel * ((orcamento.entrada_percentual as number) / 100))
    : 0;
  const valorRestante = temEntrada ? round2(totalVisivel - valorEntrada) : 0;

  const validadeDias =
    typeof orcamento.validade_dias === 'number' && orcamento.validade_dias > 0
      ? Math.floor(orcamento.validade_dias)
      : null;

  const temNumeroReal =
    typeof orcamento.numero === 'number' &&
    Number.isFinite(orcamento.numero) &&
    orcamento.numero > 0;
  const numStr = formatNumeroOrcamento(orcamento.numero, orcamento.id);
  const accentHex =
    perfil?.cor_destaque && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(perfil.cor_destaque.trim())
      ? perfil.cor_destaque.trim()
      : '#0F766E';

  const formasAtivas = (formasPagamento || []).filter((f) => f.ativo);
  const pixForma = formasAtivas.find((f) => f.tipo === 'pix');

  const handleBaixarPdf = () => {
    if (!resultadoPdf) return;
    baixarBlobPdf(resultadoPdf.blob, resultadoPdf.fileName);
  };

  const handleCopiarLink = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2400);
    } catch {
      // Ignora bloqueio do navegador
    }
  };

  const handleEnviarWhatsApp = async () => {
    if (!resultadoPdf) return;
    setCompartilhando(true);
    setAvisoCompartilhamento(null);

    const textoShare = [
      `Olá, ${orcamento.cliente_nome}!`,
      `Segue o orçamento${temNumeroReal ? ` Nº ${numStr}` : ''}${perfil?.nome_empresa ? ` de ${perfil.nome_empresa}` : ''}.`,
      `${mostrarPrecos ? 'Valor total' : 'Valor da mão de obra'}: ${formatCurrency(totalVisivel)}`,
      ...(incluirLinkAprovacao && publicUrl ? [`Aprovar online: ${publicUrl}`] : []),
    ].join('\n');

    try {
      const pdfFile = new File([resultadoPdf.blob], resultadoPdf.fileName, {
        type: 'application/pdf',
      });

      const canShareFile =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({files: [pdfFile]});

      if (canShareFile) {
        await navigator.share({
          files: [pdfFile],
          title: resultadoPdf.fileName.replace(/\.pdf$/i, ''),
          text: textoShare,
        });
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setCompartilhando(false);
        return;
      }
    }

    // Fallback: baixa o PDF e abre WhatsApp com a mensagem pronta
    baixarBlobPdf(resultadoPdf.blob, resultadoPdf.fileName);
    setAvisoCompartilhamento(
      'PDF baixado no aparelho. Anexe o arquivo na conversa do WhatsApp que será aberta.',
    );
    whatsappFallbackRef.current?.click();
    setCompartilhando(false);
  };

  return (
    <AnimatePresence>
      {aberto && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{opacity: 0, y: 24}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: 16}}
            transition={{duration: 0.22, ease: 'easeOut'}}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-4xl h-[94vh] sm:h-[90vh] bg-white dark:bg-[#131924] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Barra superior */}
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 shrink-0" />
            <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  <h2 className="text-base sm:text-lg font-bold text-[#111827] dark:text-slate-100 truncate">
                    Exportar PDF
                  </h2>
                  {resultadoPdf && !gerando && (
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-lg shrink-0">
                      {resultadoPdf.pageCount}{' '}
                      {resultadoPdf.pageCount === 1 ? 'página' : 'páginas'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5">
                  {fileName}
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar pré-visualização do PDF"
                className="min-h-[48px] min-w-[48px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Opções do PDF */}
            <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2.5 shrink-0">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={mostrarPrecos}
                  onClick={() => setMostrarPrecos((v) => !v)}
                  className={`min-h-[46px] px-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    mostrarPrecos
                      ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-300 dark:border-teal-700 text-teal-900 dark:text-teal-200'
                      : 'bg-white dark:bg-[#131924] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-2 text-xs font-semibold leading-tight">
                    <Eye className="w-4 h-4 shrink-0" />
                    <span>Mostrar preços dos materiais</span>
                  </span>
                  <span
                    className={`w-9 h-5 rounded-full relative shrink-0 transition-colors ${
                      mostrarPrecos ? 'bg-teal-700 dark:bg-teal-500' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                        mostrarPrecos ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={incluirPagamentoPix}
                  onClick={() => setIncluirPagamentoPix((v) => !v)}
                  className={`min-h-[46px] px-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    incluirPagamentoPix
                      ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-300 dark:border-teal-700 text-teal-900 dark:text-teal-200'
                      : 'bg-white dark:bg-[#131924] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-2 text-xs font-semibold leading-tight">
                    <Wallet className="w-4 h-4 shrink-0" />
                    <span>Incluir formas de pagamento e Pix</span>
                  </span>
                  <span
                    className={`w-9 h-5 rounded-full relative shrink-0 transition-colors ${
                      incluirPagamentoPix
                        ? 'bg-teal-700 dark:bg-teal-500'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                        incluirPagamentoPix ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={incluirLinkAprovacao}
                  disabled={!temLinkPublico}
                  onClick={() => setIncluirLinkAprovacao((v) => !v)}
                  className={`min-h-[46px] px-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
                    incluirLinkAprovacao && temLinkPublico
                      ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-300 dark:border-teal-700 text-teal-900 dark:text-teal-200'
                      : 'bg-white dark:bg-[#131924] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-2 text-xs font-semibold leading-tight">
                    <Link2 className="w-4 h-4 shrink-0" />
                    <span>Incluir link para aprovar online</span>
                  </span>
                  <span
                    className={`w-9 h-5 rounded-full relative shrink-0 transition-colors ${
                      incluirLinkAprovacao && temLinkPublico
                        ? 'bg-teal-700 dark:bg-teal-500'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                        incluirLinkAprovacao && temLinkPublico
                          ? 'translate-x-4'
                          : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-800 p-0.5">
                  <button
                    type="button"
                    onClick={() => setModoVisualizacao('resumo')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      modoVisualizacao === 'resumo'
                        ? 'bg-white dark:bg-[#131924] text-[#111827] dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Prévia visual
                  </button>
                  <button
                    type="button"
                    onClick={() => setModoVisualizacao('pdf')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      modoVisualizacao === 'pdf'
                        ? 'bg-white dark:bg-[#131924] text-[#111827] dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Arquivo PDF (A4)
                  </button>
                </div>

                {gerando && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Atualizando PDF...</span>
                  </span>
                )}
              </div>
            </div>

            {/* Área de pré-visualização */}
            <div className="flex-1 overflow-y-auto bg-slate-200/70 dark:bg-[#0B0F17] p-3 sm:p-5">
              {erroPdf && (
                <div className="mb-3 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs sm:text-sm text-rose-800 dark:text-rose-200">
                  {erroPdf}
                </div>
              )}

              {avisoCompartilhamento && (
                <div className="mb-3 p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-xs sm:text-sm text-teal-900 dark:text-teal-200">
                  {avisoCompartilhamento}
                </div>
              )}

              {modoVisualizacao === 'pdf' && blobUrl ? (
                <div className="w-full h-full min-h-[420px] bg-white rounded-xl overflow-hidden shadow-md border border-slate-300 dark:border-slate-700">
                  <iframe
                    src={`${blobUrl}#toolbar=0&navpanes=0`}
                    title="Pré-visualização do orçamento em PDF"
                    className="w-full h-full min-h-[420px] border-0"
                  />
                </div>
              ) : (
                <div className="max-w-2xl mx-auto bg-white text-[#111827] rounded-xl shadow-md border border-slate-200 overflow-hidden">
                  {/* Faixa topo na cor de destaque */}
                  <div className="h-1.5 w-full" style={{backgroundColor: accentHex}} />

                  <div className="p-5 sm:p-7 space-y-5 text-xs sm:text-sm">
                    {/* Cabeçalho */}
                    <div
                      className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b-2"
                      style={{borderColor: accentHex}}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {perfil?.logo_url && (
                          <img
                            src={perfil.logo_url}
                            alt={perfil.nome_empresa || 'Logo'}
                            className="w-12 h-12 object-contain rounded-lg border border-slate-200 shrink-0"
                          />
                        )}
                        {perfil?.nome_empresa && (
                          <div className="text-base sm:text-lg font-bold text-[#111827] leading-tight">
                            {perfil.nome_empresa}
                          </div>
                        )}
                      </div>

                      <div className="text-right ml-auto">
                        <div
                          className="text-xs sm:text-sm font-bold tracking-wide"
                          style={{color: accentHex}}
                        >
                          {temNumeroReal ? `ORÇAMENTO Nº ${numStr}` : `ORÇAMENTO ${numStr}`}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          Emissão: {formatDateBR(orcamento.created_at)}
                        </div>
                        {validadeDias && (
                          <div className="text-[11px] text-slate-600">
                            Validade: {formatValidityDateBR(orcamento.created_at, validadeDias)} (
                            {validadeDias} {validadeDias === 1 ? 'dia' : 'dias'})
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Prestador e Cliente */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-0.5">
                        <div
                          className="text-[10px] font-bold uppercase tracking-wider"
                          style={{color: accentHex}}
                        >
                          Prestador
                        </div>
                        {perfil?.nome_empresa && (
                          <div className="font-bold text-[#111827]">{perfil.nome_empresa}</div>
                        )}
                        {perfil?.documento && (
                          <div className="text-[11px] text-slate-600">
                            CNPJ/CPF: {perfil.documento}
                          </div>
                        )}
                        {perfil?.telefone && (
                          <div className="text-[11px] text-slate-600">
                            WhatsApp: {perfil.telefone}
                          </div>
                        )}
                        {perfil?.cidade && (
                          <div className="text-[11px] text-slate-600">Cidade: {perfil.cidade}</div>
                        )}
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-0.5">
                        <div
                          className="text-[10px] font-bold uppercase tracking-wider"
                          style={{color: accentHex}}
                        >
                          Cliente
                        </div>
                        <div className="font-bold text-[#111827]">{orcamento.cliente_nome}</div>
                        {orcamento.cliente_telefone && (
                          <div className="text-[11px] text-slate-600">
                            Telefone: {orcamento.cliente_telefone}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Seções */}
                    {grupos.map((grupo) => {
                      const subVisivel = mostrarPrecos ? grupo.subtotalTotal : grupo.subtotalMaoObra;
                      const matSub = formatSubtotalMateriais(
                        grupo.subtotalMateriais,
                        grupo.qtdMateriaisComPreco,
                        grupo.qtdMateriaisSemPreco,
                      );
                      return (
                        <div key={grupo.categoriaId} className="space-y-2">
                          <div
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50"
                          >
                            <span className="font-bold text-xs uppercase tracking-wide text-[#111827]">
                              {grupo.nome}
                            </span>
                            <span
                              className="text-xs font-bold tabular-nums"
                              style={{color: accentHex}}
                            >
                              Subtotal: {formatCurrency(subVisivel)}
                            </span>
                          </div>

                          {grupo.camposResumo.length > 0 && (
                            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 px-2 text-[11px] border border-slate-100 rounded-lg py-2">
                              {grupo.camposResumo.map((c, idx) => (
                                <div key={`${c.label}-${idx}`}>
                                  <div className="text-slate-500 font-semibold">{c.label}</div>
                                  <div className="text-slate-800 whitespace-pre-line">
                                    {c.linhasGrupo ? c.linhasGrupo.join('\n') : c.valorFormatado}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {grupo.materiais.length > 0 && (
                            <div className="overflow-x-auto border border-slate-200 rounded-lg">
                              <table className="w-full text-[11px]">
                                <thead style={{backgroundColor: accentHex}} className="text-white">
                                  <tr>
                                    <th className="text-left px-2.5 py-1.5 font-semibold">
                                      Material
                                    </th>
                                    <th className="text-right px-2 py-1.5 font-semibold">Qtd</th>
                                    <th className="text-center px-2 py-1.5 font-semibold">Unid.</th>
                                    {mostrarPrecos && (
                                      <>
                                        <th className="text-right px-2 py-1.5 font-semibold">
                                          Unit.
                                        </th>
                                        <th className="text-right px-2.5 py-1.5 font-semibold">
                                          Subtotal
                                        </th>
                                      </>
                                    )}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {grupo.materiais.map((item, idx) => {
                                    const semPreco =
                                      item.preco_unitario === null ||
                                      item.preco_unitario === undefined ||
                                      !Number.isFinite(Number(item.preco_unitario));
                                    const qtd = Number(item.quantidade || 0);
                                    const unit = semPreco ? 0 : Number(item.preco_unitario);
                                    const sub = semPreco ? 0 : round2(qtd * unit);
                                    return (
                                      <tr
                                        key={item.id || idx}
                                        className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}
                                      >
                                        <td className="px-2.5 py-1.5 text-slate-800">
                                          {item.descricao}
                                        </td>
                                        <td className="px-2 py-1.5 text-right tabular-nums">
                                          {formatQuantidadeBR(qtd)}
                                        </td>
                                        <td className="px-2 py-1.5 text-center text-slate-600">
                                          {item.unidade || 'un'}
                                        </td>
                                        {mostrarPrecos && (
                                          <>
                                            <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">
                                              {semPreco ? '—' : formatCurrency(unit)}
                                            </td>
                                            <td
                                              className={`px-2.5 py-1.5 text-right tabular-nums font-semibold ${
                                                semPreco ? 'text-amber-700 italic' : 'text-slate-900'
                                              }`}
                                            >
                                              {semPreco ? 'A consultar' : formatCurrency(sub)}
                                            </td>
                                          </>
                                        )}
                                      </tr>
                                    );
                                  })}
                                </tbody>
                                {mostrarPrecos && (
                                  <tfoot className="bg-slate-50 font-semibold text-slate-800 border-t border-slate-200">
                                    <tr>
                                      <td colSpan={3} className="px-2.5 py-1.5">
                                        Subtotal Materiais
                                      </td>
                                      <td colSpan={2} className="px-2.5 py-1.5 text-right tabular-nums">
                                        {matSub.texto}
                                        {matSub.complemento ? ` (${matSub.complemento})` : ''}
                                      </td>
                                    </tr>
                                  </tfoot>
                                )}
                              </table>
                            </div>
                          )}

                          {grupo.maoDeObra.length > 0 && (
                            <div className="overflow-x-auto border border-slate-200 rounded-lg">
                              <table className="w-full text-[11px]">
                                <thead className="bg-slate-800 text-white">
                                  <tr>
                                    <th className="text-left px-2.5 py-1.5 font-semibold">
                                      Mão de obra
                                    </th>
                                    <th className="text-right px-2 py-1.5 font-semibold">Cálculo</th>
                                    <th className="text-right px-2.5 py-1.5 font-semibold">
                                      Subtotal
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {grupo.maoDeObra.map((item, idx) => {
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
                                      <tr
                                        key={item.id || idx}
                                        className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}
                                      >
                                        <td className="px-2.5 py-1.5 text-slate-800">
                                          {item.descricao}
                                        </td>
                                        <td className="px-2 py-1.5 text-right text-slate-600 tabular-nums">
                                          {contaMO || calc.contaCompleta}
                                        </td>
                                        <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums">
                                          {calc.subtotalFormatado}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                                <tfoot className="bg-slate-50 font-semibold border-t border-slate-200">
                                  <tr>
                                    <td colSpan={2} className="px-2.5 py-1.5">
                                      Subtotal Mão de obra
                                    </td>
                                    <td className="px-2.5 py-1.5 text-right tabular-nums">
                                      {formatCurrency(grupo.subtotalMaoObra)}
                                    </td>
                                  </tr>
                                </tfoot>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Resumo final */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 tabular-nums">
                      {mostrarPrecos && (
                        <div className="flex items-center justify-between text-xs text-slate-700">
                          <span>Total de materiais</span>
                          <span className="font-semibold">
                            {totalMatInfo.texto}
                            {totalMatInfo.complemento ? ` (${totalMatInfo.complemento})` : ''}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-xs text-slate-700">
                        <span>Total de mão de obra</span>
                        <span className="font-semibold">{formatCurrency(totalMaoObra)}</span>
                      </div>
                      <div
                        className="rounded-lg px-3.5 py-2.5 text-white flex items-center justify-between"
                        style={{backgroundColor: accentHex}}
                      >
                        <span className="font-bold text-xs sm:text-sm">
                          {mostrarPrecos ? 'TOTAL GERAL' : 'TOTAL GERAL (MÃO DE OBRA)'}
                        </span>
                        <span className="font-bold text-lg sm:text-xl">
                          {formatCurrency(totalVisivel)}
                        </span>
                      </div>
                      {temEntrada && (
                        <div className="flex items-center justify-between text-xs font-semibold text-slate-800 pt-0.5">
                          <span>
                            Entrada ({formatQuantidadeBR(orcamento.entrada_percentual as number)}%):{' '}
                            {formatCurrency(valorEntrada)}
                          </span>
                          <span>Restante: {formatCurrency(valorRestante)}</span>
                        </div>
                      )}
                    </div>

                    {/* Formas de pagamento */}
                    {incluirPagamentoPix && formasAtivas.length > 0 && (
                      <div className="rounded-lg border border-slate-200 p-3 space-y-1.5 text-[11px]">
                        <div className="font-bold text-slate-800 uppercase text-[10px] tracking-wider">
                          Formas de pagamento
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {formasAtivas.map((f, idx) => (
                            <span
                              key={f.id || idx}
                              className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium"
                            >
                              {f.tipo === 'pix'
                                ? 'Pix'
                                : f.tipo === 'dinheiro'
                                  ? 'Dinheiro'
                                  : f.tipo === 'cartao_credito'
                                    ? 'Cartão de crédito'
                                    : f.tipo === 'cartao_debito'
                                      ? 'Cartão de débito'
                                      : f.tipo === 'transferencia'
                                        ? 'Transferência'
                                        : f.tipo === 'boleto'
                                          ? 'Boleto'
                                          : 'Outro'}
                            </span>
                          ))}
                        </div>
                        {pixForma?.detalhes && (
                          <div className="pt-1.5 text-slate-600 flex items-center gap-2">
                            <QrCode className="w-4 h-4 shrink-0" style={{color: accentHex}} />
                            <span>
                              Pix com QR Code e copia e cola no PDF ·{' '}
                              {labelTipoChavePix(
                                String(pixForma.detalhes.tipo_chave || 'cpf') as TipoChavePix,
                              )}
                              :{' '}
                              {formatarChavePixExibicao(
                                String(pixForma.detalhes.tipo_chave || 'cpf') as TipoChavePix,
                                String(pixForma.detalhes.chave || ''),
                              )}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Condições e observações reais */}
                    {(orcamento.condicoes_pagamento?.trim() || orcamento.observacoes?.trim()) && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1.5 text-[11px] text-slate-700">
                        {orcamento.condicoes_pagamento?.trim() && (
                          <div>
                            <strong className="text-[#111827]">Condições de pagamento: </strong>
                            {orcamento.condicoes_pagamento.trim()}
                          </div>
                        )}
                        {orcamento.observacoes?.trim() && (
                          <div>
                            <strong className="text-[#111827]">Observações: </strong>
                            {orcamento.observacoes.trim()}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Rodapé visual */}
                    {(incluirLinkAprovacao && publicUrl) || perfil?.nome_empresa ? (
                      <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600">
                        {incluirLinkAprovacao && publicUrl && (
                          <div className="flex items-center gap-2 min-w-0">
                            <QrCode className="w-5 h-5 shrink-0" style={{color: accentHex}} />
                            <div className="min-w-0">
                              <div className="font-bold" style={{color: accentHex}}>
                                Aprovar este orçamento online
                              </div>
                              <div className="truncate font-mono text-[10px]">{publicUrl}</div>
                            </div>
                          </div>
                        )}
                        {perfil?.nome_empresa && (
                          <div className="text-center ml-auto pt-3 border-t border-slate-400 min-w-[140px] font-semibold text-slate-800">
                            {perfil.nome_empresa}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>
              )}
            </div>

            {/* Botões de ação */}
            <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] grid grid-cols-1 sm:grid-cols-3 gap-2.5 shrink-0 pb-safe">
              <button
                type="button"
                disabled={gerando || !resultadoPdf || compartilhando}
                onClick={() => void handleEnviarWhatsApp()}
                className="min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                {compartilhando ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <MessageCircle className="w-4 h-4 shrink-0" />
                )}
                <span>Enviar pelo WhatsApp</span>
              </button>

              <button
                type="button"
                disabled={gerando || !resultadoPdf}
                onClick={handleBaixarPdf}
                className="min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Baixar PDF</span>
              </button>

              <button
                type="button"
                disabled={!publicUrl}
                onClick={() => void handleCopiarLink()}
                className="min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-[#111827] dark:text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiado ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Link copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" />
                    <span>Copiar link</span>
                  </>
                )}
              </button>

              {/* Anchor oculto para fallback seguro do WhatsApp sem window.open */}
              <a
                ref={whatsappFallbackRef}
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden"
                tabIndex={-1}
                aria-hidden="true"
              >
                Abrir WhatsApp
              </a>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
