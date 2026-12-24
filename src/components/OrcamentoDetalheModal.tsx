import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CopyPlus,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  MessageCircle,
  PackageCheck,
  X,
  XCircle,
} from 'lucide-react';
import {motion} from 'motion/react';
import {useState} from 'react';
import {
  agruparOrcamentoPorCategoria,
  formatarCategoriasDoOrcamentoTexto,
} from '../lib/dynamicFields';
import {
  buildPublicQuoteUrl,
  buildWhatsAppUrl,
  formatCurrency,
  formatDateTimeBR,
  formatNumber,
  formatQuoteCode,
  formatValidityDateBR,
} from '../lib/format';
import {gerarOrcamentoPDF} from '../lib/pdfGenerator';
import {getCachedRuntimeConfig} from '../lib/supabase';
import {DynamicCategoryIcon} from './DynamicCategoryIcon';
import type {
  Categoria,
  ItemOrcamento,
  Orcamento,
  Perfil,
  ResponsavelMateriais,
} from '../types/orcamento';

interface OrcamentoDetalheModalProps {
  orcamento: Orcamento;
  itens: ItemOrcamento[];
  perfil: Perfil | null;
  categorias: Categoria[];
  onClose: () => void;
  onDuplicarOrcamento: (orcamento: Orcamento) => void;
  onAtualizarResponsavelMateriais: (
    orcamentoId: string,
    responsavel: ResponsavelMateriais,
  ) => Promise<void>;
  onAlternarMostrarPrecosMateriais: (orcamentoId: string, mostrar: boolean) => Promise<void>;
}

export function OrcamentoDetalheModal({
  orcamento,
  itens,
  perfil,
  categorias,
  onClose,
  onDuplicarOrcamento,
  onAtualizarResponsavelMateriais,
  onAlternarMostrarPrecosMateriais,
}: OrcamentoDetalheModalProps) {
  const [linkCopiado, setLinkCopiado] = useState(false);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [salvandoResponsavel, setSalvandoResponsavel] = useState(false);
  const [salvandoVisibilidade, setSalvandoVisibilidade] = useState(false);

  const runtimeAppUrl = getCachedRuntimeConfig()?.appUrl || '';
  const publicUrl = buildPublicQuoteUrl(orcamento.token_publico, runtimeAppUrl);
  const whatsappUrl = buildWhatsAppUrl(orcamento, perfil, runtimeAppUrl);

  const categoriaNomeResumo = formatarCategoriasDoOrcamentoTexto(
    orcamento.categoria,
    orcamento.dados_categoria,
    itens,
    categorias,
  );
  const grupos = agruparOrcamentoPorCategoria(
    orcamento.categoria,
    orcamento.dados_categoria,
    itens,
    categorias,
  );
  const mostrarPrecosMateriais = orcamento.mostrar_precos_materiais !== false;

  const handleCopiarLink = async () => {
    await navigator.clipboard.writeText(publicUrl);
    setLinkCopiado(true);
    setTimeout(() => setLinkCopiado(false), 2500);
  };

  const handleGerarPdf = async () => {
    setGerandoPdf(true);
    try {
      await gerarOrcamentoPDF(orcamento, itens, perfil, categorias, runtimeAppUrl);
    } finally {
      setGerandoPdf(false);
    }
  };

  const handleSelecionarResponsavel = async (resp: ResponsavelMateriais) => {
    setSalvandoResponsavel(true);
    try {
      await onAtualizarResponsavelMateriais(orcamento.id, resp);
    } finally {
      setSalvandoResponsavel(false);
    }
  };

  const handleToggleMostrarPrecos = async () => {
    setSalvandoVisibilidade(true);
    try {
      await onAlternarMostrarPrecosMateriais(orcamento.id, !mostrarPrecosMateriais);
    } finally {
      setSalvandoVisibilidade(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{opacity: 0, y: 20}}
        animate={{opacity: 1, y: 0}}
        exit={{opacity: 0, y: 12}}
        transition={{duration: 0.22, ease: 'easeOut'}}
        className="w-full sm:max-w-2xl max-h-[92vh] bg-white dark:bg-[#131924] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />

        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                {formatQuoteCode(orcamento.id)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{categoriaNomeResumo}</span>
              <span aria-hidden="true">·</span>
              <span>{formatDateTimeBR(orcamento.criado_em)}</span>
            </div>
            <h2 className="text-xl font-bold text-[#111827] dark:text-slate-100 truncate mt-0.5">
              {orcamento.cliente_nome}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">
              {orcamento.cliente_telefone} · Válido até {formatValidityDateBR(orcamento.criado_em)}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhes"
            className="min-h-[48px] min-w-[48px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              {orcamento.status === 'aprovado' && (
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  Orçamento Aprovado
                </span>
              )}
              {orcamento.status === 'recusado' && (
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-rose-700 dark:text-rose-400">
                  <XCircle className="w-4 h-4" />
                  Orçamento Recusado
                </span>
              )}
              {orcamento.status === 'pendente' && (
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700 dark:text-amber-400">
                  <Clock className="w-4 h-4" />
                  Aguardando resposta do cliente
                </span>
              )}
            </div>

            <div className="text-right">
              <div className="text-xs text-slate-500 dark:text-slate-400">Valor total</div>
              <div className="text-2xl font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                {formatCurrency(orcamento.valor_total)}
              </div>
            </div>
          </div>

          {/* Interruptor: Mostrar preços dos materiais ao cliente */}
          <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              {mostrarPrecosMateriais ? (
                <Eye className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              ) : (
                <EyeOff className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#111827] dark:text-slate-100">
                  Mostrar preços dos materiais ao cliente
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {mostrarPrecosMateriais
                    ? 'Preços visíveis na página pública e no PDF'
                    : 'Preços ocultos para o cliente (somente lista e quantidades)'}
                </div>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={mostrarPrecosMateriais}
              disabled={salvandoVisibilidade}
              onClick={handleToggleMostrarPrecos}
              className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                mostrarPrecosMateriais ? 'bg-teal-700 dark:bg-teal-500' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-6 w-6 transform rounded-full bg-white transition-transform ${
                  mostrarPrecosMateriais ? 'translate-x-7' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {orcamento.status === 'aprovado' && (
            <div className="bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#111827] dark:text-slate-100">
                <PackageCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>Quem compra os materiais?</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={salvandoResponsavel}
                  onClick={() => handleSelecionarResponsavel('profissional')}
                  className={`min-h-[48px] px-4 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                    orcamento.responsavel_materiais === 'profissional'
                      ? 'bg-teal-700 dark:bg-teal-600 border-teal-700 dark:border-teal-600 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  Profissional compra
                </button>
                <button
                  type="button"
                  disabled={salvandoResponsavel}
                  onClick={() => handleSelecionarResponsavel('cliente')}
                  className={`min-h-[48px] px-4 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                    orcamento.responsavel_materiais === 'cliente'
                      ? 'bg-teal-700 dark:bg-teal-600 border-teal-700 dark:border-teal-600 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  Cliente compra
                </button>
              </div>
            </div>
          )}

          {/* Ações de envio e duplicação */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[#111827] dark:text-slate-100">
              Enviar e gerenciar
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>WhatsApp</span>
              </a>

              <button
                type="button"
                disabled={gerandoPdf}
                onClick={handleGerarPdf}
                className="min-h-[48px] px-3 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileDown className="w-4 h-4 shrink-0" />
                <span>{gerandoPdf ? 'Gerando...' : 'Gerar PDF'}</span>
              </button>

              <button
                type="button"
                onClick={handleCopiarLink}
                className="min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                {linkCopiado ? (
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <Copy className="w-4 h-4 shrink-0" />
                )}
                <span>{linkCopiado ? 'Copiado!' : 'Copiar link'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDuplicarOrcamento(orcamento);
                }}
                className="min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <CopyPlus className="w-4 h-4 shrink-0" />
                <span>Duplicar</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-400">
              <span className="truncate font-mono">{publicUrl}</span>
              <a
                href={`/orcamento/${orcamento.token_publico}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 font-semibold hover:underline shrink-0"
              >
                <span>Abrir</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Seções agrupadas por categoria com subtotal */}
          <div className="space-y-5">
            {grupos.map((grupo) => (
              <div
                key={grupo.categoriaId}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
              >
                <div className="px-4 py-3.5 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-teal-700 dark:bg-teal-600 text-white flex items-center justify-center shrink-0">
                      <DynamicCategoryIcon icone={grupo.icone} className="w-4 h-4" />
                    </span>
                    <span className="text-sm font-bold text-[#111827] dark:text-slate-100 truncate">
                      {grupo.nome}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-semibold">
                      Subtotal
                    </div>
                    <div className="text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                      {formatCurrency(grupo.subtotalTotal)}
                    </div>
                  </div>
                </div>

                <div className="p-4 space-y-4">
                  {/* Especificações da categoria */}
                  {grupo.camposResumo.length > 0 && (
                    <div className="space-y-2 text-sm">
                      <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Especificações
                      </h4>
                      <div className="bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 rounded-xl p-3 space-y-2">
                        {grupo.camposResumo.map((campo, idx) => (
                          <div key={idx} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="text-slate-500 dark:text-slate-400">
                                {campo.label}
                              </span>
                              <span className="font-semibold text-[#111827] dark:text-slate-100 tabular-nums">
                                {campo.valorFormatado}
                              </span>
                            </div>
                            {campo.linhasGrupo && (
                              <div className="pl-2.5 border-l border-slate-200 dark:border-slate-700 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                                {campo.linhasGrupo.map((linha, lIdx) => (
                                  <div key={lIdx}>{linha}</div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Mão de Obra da categoria */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-[#111827] dark:text-slate-200">Mão de Obra</span>
                      <span className="text-[#111827] dark:text-slate-200 tabular-nums">
                        {formatCurrency(grupo.subtotalMaoObra)}
                      </span>
                    </div>
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
                      {grupo.maoDeObra.length === 0 ? (
                        <div className="px-3.5 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                          Nenhum item de mão de obra adicionado.
                        </div>
                      ) : (
                        grupo.maoDeObra.map((item, idx) => {
                          const unit = Number(item.preco_unitario || 0);
                          const sub =
                            item.subtotal !== null && item.subtotal !== undefined
                              ? Number(item.subtotal)
                              : Number(item.quantidade || 0) * unit;
                          return (
                            <div
                              key={item.id || idx}
                              className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-[#111827] dark:text-slate-100 truncate">
                                  {item.descricao}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                  {formatNumber(
                                    item.quantidade,
                                    item.quantidade % 1 === 0 ? 0 : 2,
                                  )}{' '}
                                  {item.unidade} × {formatCurrency(unit)}
                                </div>
                              </div>
                              <div className="font-semibold text-[#111827] dark:text-slate-100 tabular-nums shrink-0">
                                {formatCurrency(sub)}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Materiais da categoria */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-[#111827] dark:text-slate-200">Materiais</span>
                      <span className="text-[#111827] dark:text-slate-200 tabular-nums">
                        {formatCurrency(grupo.subtotalMateriais)}
                      </span>
                    </div>
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
                      {grupo.materiais.length === 0 ? (
                        <div className="px-3.5 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                          Nenhum material adicionado.
                        </div>
                      ) : (
                        grupo.materiais.map((item, idx) => {
                          const semPreco =
                            item.preco_unitario === null || item.preco_unitario === undefined;
                          const sub =
                            item.subtotal !== null && item.subtotal !== undefined
                              ? Number(item.subtotal)
                              : Number(item.quantidade || 0) * Number(item.preco_unitario || 0);
                          return (
                            <div
                              key={item.id || idx}
                              className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-[#111827] dark:text-slate-100 truncate">
                                  {item.descricao}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                  {formatNumber(
                                    item.quantidade,
                                    item.quantidade % 1 === 0 ? 0 : 2,
                                  )}{' '}
                                  {item.unidade} ×{' '}
                                  {semPreco
                                    ? 'preço a consultar'
                                    : formatCurrency(Number(item.preco_unitario))}
                                </div>
                              </div>
                              <div
                                className={`font-semibold tabular-nums shrink-0 ${
                                  semPreco
                                    ? 'text-amber-700 dark:text-amber-400 text-xs'
                                    : 'text-[#111827] dark:text-slate-100'
                                }`}
                              >
                                {semPreco ? 'Preço a consultar' : formatCurrency(sub)}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {orcamento.observacoes && (
            <div className="text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="font-semibold text-[#111827] dark:text-slate-100 mb-1">
                Observações e condições
              </div>
              <p className="whitespace-pre-line">{orcamento.observacoes}</p>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
