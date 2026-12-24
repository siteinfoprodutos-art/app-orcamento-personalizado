import {
  Banknote,
  Building,
  CheckCircle2,
  CreditCard,
  Landmark,
  MoreHorizontal,
  QrCode,
  Receipt,
  Save,
} from 'lucide-react';
import {useEffect, useMemo, useState, type ReactNode} from 'react';
import {maskDocumentBR, maskPhoneBR} from '../lib/format';
import {
  gerarCodigoPixEMV,
  gerarQrCodeDataUrl,
  sanitizarTextoPix,
  validarChavePix,
} from '../lib/pix';
import {getSupabase} from '../lib/supabase';
import type {
  FormaPagamento,
  Perfil,
  TipoChavePix,
  TipoFormaPagamento,
} from '../types/orcamento';

interface FormasPagamentoViewProps {
  userId: string;
  perfil: Perfil | null;
  formasPagamento: FormaPagamento[];
  onFormasAtualizadas: (formas: FormaPagamento[]) => void;
  onCidadeAtualizada?: (cidade: string) => void;
}

const TIPOS_CONFIG: {
  tipo: TipoFormaPagamento;
  titulo: string;
  descricao: string;
  icone: ReactNode;
}[] = [
  {
    tipo: 'pix',
    titulo: 'Pix',
    descricao: 'Gera código Copia e Cola e QR Code automaticamente',
    icone: <QrCode className="w-5 h-5" />,
  },
  {
    tipo: 'dinheiro',
    titulo: 'Dinheiro',
    descricao: 'Pagamento em espécie na entrega ou por etapa',
    icone: <Banknote className="w-5 h-5" />,
  },
  {
    tipo: 'cartao_credito',
    titulo: 'Cartão de crédito',
    descricao: 'Informe parcelas máximas e condições de juros',
    icone: <CreditCard className="w-5 h-5" />,
  },
  {
    tipo: 'cartao_debito',
    titulo: 'Cartão de débito',
    descricao: 'Pagamento à vista no débito',
    icone: <CreditCard className="w-5 h-5" />,
  },
  {
    tipo: 'transferencia',
    titulo: 'Transferência bancária',
    descricao: 'TED/DOC com dados da sua conta',
    icone: <Landmark className="w-5 h-5" />,
  },
  {
    tipo: 'boleto',
    titulo: 'Boleto bancário',
    descricao: 'Emissão de boleto após aprovação',
    icone: <Receipt className="w-5 h-5" />,
  },
  {
    tipo: 'outro',
    titulo: 'Outro',
    descricao: 'Cheque, permuta ou outra condição combinada',
    icone: <MoreHorizontal className="w-5 h-5" />,
  },
];

export function FormasPagamentoView({
  userId,
  perfil,
  formasPagamento,
  onFormasAtualizadas,
  onCidadeAtualizada,
}: FormasPagamentoViewProps) {
  const mapAtual = useMemo(() => {
    const m = new Map<TipoFormaPagamento, FormaPagamento>();
    for (const f of formasPagamento) m.set(f.tipo, f);
    return m;
  }, [formasPagamento]);

  const [ativos, setAtivos] = useState<Record<TipoFormaPagamento, boolean>>({
    pix: false,
    dinheiro: false,
    cartao_credito: false,
    cartao_debito: false,
    transferencia: false,
    boleto: false,
    outro: false,
  });

  // Pix
  const [pixTipoChave, setPixTipoChave] = useState<TipoChavePix>('cpf');
  const [pixChave, setPixChave] = useState('');
  const [pixNome, setPixNome] = useState(
    sanitizarTextoPix(perfil?.nome_empresa || '', 25),
  );
  const [pixCidade, setPixCidade] = useState(sanitizarTextoPix(perfil?.cidade || '', 15));
  const [previewQr, setPreviewQr] = useState<string | null>(null);

  // Cartão de crédito
  const [creditoParcelas, setCreditoParcelas] = useState(12);
  const [creditoJuros, setCreditoJuros] = useState('');

  // Transferência
  const [transfBanco, setTransfBanco] = useState('');
  const [transfAgencia, setTransfAgencia] = useState('');
  const [transfConta, setTransfConta] = useState('');
  const [transfTitular, setTransfTitular] = useState(perfil?.nome_empresa || '');
  const [transfDoc, setTransfDoc] = useState(perfil?.documento || '');

  // Outro
  const [outroDesc, setOutroDesc] = useState('');

  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<{tipo: 'sucesso' | 'erro'; texto: string} | null>(
    null,
  );

  // Sincroniza estado ao carregar formas_pagamento do banco
  useEffect(() => {
    const nextAtivos: Record<TipoFormaPagamento, boolean> = {
      pix: false,
      dinheiro: false,
      cartao_credito: false,
      cartao_debito: false,
      transferencia: false,
      boleto: false,
      outro: false,
    };

    for (const cfg of TIPOS_CONFIG) {
      const f = mapAtual.get(cfg.tipo);
      if (f) {
        nextAtivos[cfg.tipo] = Boolean(f.ativo);
        const det = (f.detalhes || {}) as Record<string, unknown>;
        if (cfg.tipo === 'pix') {
          if (det.tipo_chave) setPixTipoChave(det.tipo_chave as TipoChavePix);
          if (typeof det.chave === 'string') setPixChave(det.chave);
          if (typeof det.nome_beneficiario === 'string' && det.nome_beneficiario.trim()) {
            setPixNome(det.nome_beneficiario);
          } else if (perfil?.nome_empresa) {
            setPixNome(sanitizarTextoPix(perfil.nome_empresa, 25));
          }
          if (typeof det.cidade === 'string' && det.cidade.trim()) {
            setPixCidade(det.cidade);
          } else if (perfil?.cidade) {
            setPixCidade(sanitizarTextoPix(perfil.cidade, 15));
          }
        }
        if (cfg.tipo === 'cartao_credito') {
          if (det.max_parcelas) setCreditoParcelas(Number(det.max_parcelas) || 1);
          if (typeof det.observacao_juros === 'string') setCreditoJuros(det.observacao_juros);
        }
        if (cfg.tipo === 'transferencia') {
          if (typeof det.banco === 'string') setTransfBanco(det.banco);
          if (typeof det.agencia === 'string') setTransfAgencia(det.agencia);
          if (typeof det.conta === 'string') setTransfConta(det.conta);
          if (typeof det.titular === 'string') setTransfTitular(det.titular);
          if (typeof det.documento === 'string') setTransfDoc(det.documento);
        }
        if (cfg.tipo === 'outro') {
          if (typeof det.descricao === 'string') setOutroDesc(det.descricao);
        }
      }
    }

    setAtivos(nextAtivos);
  }, [mapAtual, perfil?.nome_empresa, perfil?.cidade]);

  const validacaoPix = useMemo(
    () => validarChavePix(pixTipoChave, pixChave),
    [pixTipoChave, pixChave],
  );

  // Atualiza preview do QR Code Pix quando chave válida
  useEffect(() => {
    let cancelado = false;
    if (!ativos.pix || !validacaoPix.valido || !pixNome.trim() || !pixCidade.trim()) {
      setPreviewQr(null);
      return;
    }

    const code = gerarCodigoPixEMV({
      tipoChave: pixTipoChave,
      chave: pixChave,
      nomeBeneficiario: pixNome,
      cidade: pixCidade,
      txid: 'TESTE',
    });
    if (!code) {
      setPreviewQr(null);
      return;
    }

    gerarQrCodeDataUrl(code, 180)
      .then((url) => {
        if (!cancelado) setPreviewQr(url);
      })
      .catch(() => {
        if (!cancelado) setPreviewQr(null);
      });

    return () => {
      cancelado = true;
    };
  }, [ativos.pix, validacaoPix.valido, pixTipoChave, pixChave, pixNome, pixCidade]);

  const handlePixChaveChange = (val: string) => {
    if (pixTipoChave === 'cpf' || pixTipoChave === 'cnpj') {
      setPixChave(maskDocumentBR(val));
    } else if (pixTipoChave === 'telefone') {
      setPixChave(maskPhoneBR(val));
    } else {
      setPixChave(val);
    }
  };

  const handleTrocarTipoChavePix = (novoTipo: TipoChavePix) => {
    setPixTipoChave(novoTipo);
    setPixChave('');
    setMensagem(null);
  };

  const handleSalvar = async () => {
    setMensagem(null);

    if (ativos.pix) {
      if (!validacaoPix.valido) {
        setMensagem({
          tipo: 'erro',
          texto: `Pix: ${validacaoPix.erro || 'chave inválida.'}`,
        });
        return;
      }
      if (!pixNome.trim()) {
        setMensagem({tipo: 'erro', texto: 'Pix: informe o nome do beneficiário.'});
        return;
      }
      if (!pixCidade.trim()) {
        setMensagem({
          tipo: 'erro',
          texto: 'Pix: informe a cidade (máx. 15 caracteres).',
        });
        return;
      }
    }

    setSalvando(true);
    try {
      const supabase = getSupabase();
      const cidadeLimpa = sanitizarTextoPix(pixCidade, 15);
      const nomeLimpo = sanitizarTextoPix(pixNome, 25);

      const registrosParaSalvar: {
        tipo: TipoFormaPagamento;
        ativo: boolean;
        detalhes: Record<string, unknown>;
      }[] = [
        {
          tipo: 'pix',
          ativo: ativos.pix,
          detalhes: {
            tipo_chave: pixTipoChave,
            chave: pixChave.trim(),
            nome_beneficiario: nomeLimpo,
            cidade: cidadeLimpa,
          },
        },
        {tipo: 'dinheiro', ativo: ativos.dinheiro, detalhes: {}},
        {
          tipo: 'cartao_credito',
          ativo: ativos.cartao_credito,
          detalhes: {
            max_parcelas: Math.max(1, Math.min(24, Number(creditoParcelas) || 1)),
            observacao_juros: creditoJuros.trim(),
          },
        },
        {tipo: 'cartao_debito', ativo: ativos.cartao_debito, detalhes: {}},
        {
          tipo: 'transferencia',
          ativo: ativos.transferencia,
          detalhes: {
            banco: transfBanco.trim(),
            agencia: transfAgencia.trim(),
            conta: transfConta.trim(),
            titular: transfTitular.trim(),
            documento: transfDoc.trim(),
          },
        },
        {tipo: 'boleto', ativo: ativos.boleto, detalhes: {}},
        {
          tipo: 'outro',
          ativo: ativos.outro,
          detalhes: {
            descricao: outroDesc.trim(),
          },
        },
      ];

      const salvos: FormaPagamento[] = [];

      for (const reg of registrosParaSalvar) {
        const existente = mapAtual.get(reg.tipo);
        if (existente?.id) {
          const {data, error} = await supabase
            .from('formas_pagamento')
            .update({
              ativo: reg.ativo,
              detalhes: reg.detalhes,
            })
            .eq('id', existente.id)
            .select()
            .single();
          if (error) throw error;
          salvos.push(data as FormaPagamento);
        } else {
          const {data, error} = await supabase
            .from('formas_pagamento')
            .insert({
              profissional_id: userId,
              tipo: reg.tipo,
              ativo: reg.ativo,
              detalhes: reg.detalhes,
            })
            .select()
            .single();
          if (error) throw error;
          salvos.push(data as FormaPagamento);
        }
      }

      // Mantém perfis.cidade atualizado se a cidade do Pix foi preenchida
      if (cidadeLimpa && perfil) {
        const {error: cidErr} = await supabase
          .from('perfis')
          .update({cidade: pixCidade.trim().slice(0, 15)})
          .eq('id', userId);
        if (!cidErr && onCidadeAtualizada) {
          onCidadeAtualizada(pixCidade.trim().slice(0, 15));
        }
      }

      onFormasAtualizadas(salvos);
      setMensagem({
        tipo: 'sucesso',
        texto: 'Formas de pagamento salvas com sucesso!',
      });
    } catch {
      setMensagem({
        tipo: 'erro',
        texto:
          'Não foi possível salvar as formas de pagamento. Verifique sua conexão e tente novamente.',
      });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="space-y-5">
      {mensagem && (
        <div
          role="alert"
          className={`p-4 rounded-xl border text-sm ${
            mensagem.tipo === 'sucesso'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          {mensagem.texto}
        </div>
      )}

      <div className="space-y-3">
        {TIPOS_CONFIG.map((cfg) => {
          const ligado = ativos[cfg.tipo];
          return (
            <div
              key={cfg.tipo}
              className="bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-colors"
            >
              <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      ligado
                        ? 'bg-teal-700 dark:bg-teal-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {cfg.icone}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-bold text-[#111827] dark:text-slate-100">
                      {cfg.titulo}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {cfg.descricao}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={ligado}
                  aria-label={`Ativar ou desativar ${cfg.titulo}`}
                  onClick={() =>
                    setAtivos((prev) => ({...prev, [cfg.tipo]: !prev[cfg.tipo]}))
                  }
                  className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    ligado
                      ? 'bg-teal-700 dark:bg-teal-500'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-6 w-6 transform rounded-full bg-white transition-transform ${
                      ligado ? 'translate-x-7' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* Detalhes específicos: PIX */}
              {cfg.tipo === 'pix' && ligado && (
                <div className="px-4 sm:px-5 pb-5 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4 bg-slate-50/50 dark:bg-slate-900/40">
                  <div>
                    <label
                      htmlFor="pix-tipo"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Tipo da chave Pix
                    </label>
                    <select
                      id="pix-tipo"
                      value={pixTipoChave}
                      onChange={(e) =>
                        handleTrocarTipoChavePix(e.target.value as TipoChavePix)
                      }
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      <option value="cpf">CPF</option>
                      <option value="cnpj">CNPJ</option>
                      <option value="telefone">Telefone (com DDD)</option>
                      <option value="email">E-mail</option>
                      <option value="aleatoria">Chave aleatória (EVP)</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="pix-chave"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Chave Pix
                    </label>
                    <input
                      id="pix-chave"
                      type={pixTipoChave === 'email' ? 'email' : 'text'}
                      inputMode={
                        pixTipoChave === 'cpf' ||
                        pixTipoChave === 'cnpj' ||
                        pixTipoChave === 'telefone'
                          ? 'numeric'
                          : 'text'
                      }
                      value={pixChave}
                      onChange={(e) => handlePixChaveChange(e.target.value)}
                      placeholder={
                        pixTipoChave === 'cpf'
                          ? '000.000.000-00'
                          : pixTipoChave === 'cnpj'
                            ? '00.000.000/0001-00'
                            : pixTipoChave === 'telefone'
                              ? '(11) 99999-9999'
                              : pixTipoChave === 'email'
                                ? 'contato@suaempresa.com.br'
                                : 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'
                      }
                      className={`w-full min-h-[48px] px-3.5 rounded-xl border bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 ${
                        pixChave && !validacaoPix.valido
                          ? 'border-rose-400 focus:ring-rose-500'
                          : pixChave && validacaoPix.valido
                            ? 'border-emerald-500 focus:ring-emerald-600'
                            : 'border-slate-300 dark:border-slate-700 focus:ring-teal-600'
                      }`}
                    />
                    {pixChave && !validacaoPix.valido && (
                      <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                        {validacaoPix.erro}
                      </p>
                    )}
                    {pixChave && validacaoPix.valido && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Formato de chave válido</span>
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="pix-nome"
                          className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Nome do beneficiário
                        </label>
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          {pixNome.length}/25
                        </span>
                      </div>
                      <input
                        id="pix-nome"
                        type="text"
                        maxLength={25}
                        value={pixNome}
                        onChange={(e) => setPixNome(e.target.value.slice(0, 25))}
                        placeholder="Ex: SILVA SERVICOS"
                        className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 uppercase focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="pix-cidade"
                          className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Cidade
                        </label>
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          {pixCidade.length}/15
                        </span>
                      </div>
                      <input
                        id="pix-cidade"
                        type="text"
                        maxLength={15}
                        value={pixCidade}
                        onChange={(e) => setPixCidade(e.target.value.slice(0, 15))}
                        placeholder="Ex: SAO PAULO"
                        className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 uppercase focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                  </div>

                  {previewQr && (
                    <div className="flex items-center gap-4 p-3.5 rounded-xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800">
                      <img
                        src={previewQr}
                        alt="Prévia do QR Code Pix"
                        className="w-20 h-20 rounded-lg border border-slate-200 shrink-0 bg-white p-1"
                      />
                      <div className="min-w-0 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                        <div className="font-semibold text-[#111827] dark:text-slate-100">
                          Prévia do QR Code Pix pronta
                        </div>
                        <p>
                          Na página do cliente e no PDF, o QR Code e o código Copia e Cola já
                          sairão preenchidos com o valor do orçamento ou da entrada.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Detalhes específicos: Cartão de crédito */}
              {cfg.tipo === 'cartao_credito' && ligado && (
                <div className="px-4 sm:px-5 pb-5 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4 bg-slate-50/50 dark:bg-slate-900/40">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="credito-parcelas"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Número máximo de parcelas
                      </label>
                      <input
                        id="credito-parcelas"
                        type="number"
                        min={1}
                        max={24}
                        inputMode="numeric"
                        value={creditoParcelas}
                        onChange={(e) =>
                          setCreditoParcelas(
                            Math.max(1, Math.min(24, parseInt(e.target.value, 10) || 1)),
                          )
                        }
                        className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="credito-juros"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Observação sobre juros
                      </label>
                      <input
                        id="credito-juros"
                        type="text"
                        value={creditoJuros}
                        onChange={(e) => setCreditoJuros(e.target.value)}
                        placeholder="Ex: Sem juros até 3x, demais com taxa da maquininha"
                        className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Detalhes específicos: Transferência */}
              {cfg.tipo === 'transferencia' && ligado && (
                <div className="px-4 sm:px-5 pb-5 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3.5 bg-slate-50/50 dark:bg-slate-900/40">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label
                        htmlFor="transf-banco"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Banco
                      </label>
                      <input
                        id="transf-banco"
                        type="text"
                        value={transfBanco}
                        onChange={(e) => setTransfBanco(e.target.value)}
                        placeholder="Ex: 001 - Banco do Brasil"
                        className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="transf-ag"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Agência
                      </label>
                      <input
                        id="transf-ag"
                        type="text"
                        value={transfAgencia}
                        onChange={(e) => setTransfAgencia(e.target.value)}
                        placeholder="0001"
                        className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="transf-conta"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Conta
                      </label>
                      <input
                        id="transf-conta"
                        type="text"
                        value={transfConta}
                        onChange={(e) => setTransfConta(e.target.value)}
                        placeholder="12345-6"
                        className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="transf-titular"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Titular da conta
                      </label>
                      <input
                        id="transf-titular"
                        type="text"
                        value={transfTitular}
                        onChange={(e) => setTransfTitular(e.target.value)}
                        placeholder="Nome completo ou razão social"
                        className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="transf-doc"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        CPF ou CNPJ
                      </label>
                      <input
                        id="transf-doc"
                        type="text"
                        inputMode="numeric"
                        value={transfDoc}
                        onChange={(e) => setTransfDoc(maskDocumentBR(e.target.value))}
                        placeholder="000.000.000-00"
                        className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Detalhes específicos: Outro */}
              {cfg.tipo === 'outro' && ligado && (
                <div className="px-4 sm:px-5 pb-5 pt-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
                  <label
                    htmlFor="outro-desc"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Descrição ou instrução
                  </label>
                  <input
                    id="outro-desc"
                    type="text"
                    value={outroDesc}
                    onChange={(e) => setOutroDesc(e.target.value)}
                    placeholder="Ex: Cheque sob consulta, link de pagamento..."
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-3 pt-1">
        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Building className="w-4 h-4 shrink-0" />
          <span>As formas ativas aparecem ao cliente após a aprovação e no PDF.</span>
        </div>
        <button
          type="button"
          disabled={salvando}
          onClick={handleSalvar}
          className="w-full sm:w-auto min-h-[52px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white font-semibold text-base inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{salvando ? 'Salvando...' : 'Salvar formas de pagamento'}</span>
        </button>
      </div>
    </div>
  );
}
