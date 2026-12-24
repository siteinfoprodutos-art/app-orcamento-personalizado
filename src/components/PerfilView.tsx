import {
  Building2,
  Check,
  CreditCard,
  LogOut,
  Save,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import {useEffect, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {DynamicCategoryIcon} from './DynamicCategoryIcon';
import {FormasPagamentoView} from './FormasPagamentoView';
import {maskDocumentBR, maskPhoneBR} from '../lib/format';
import {getSupabase} from '../lib/supabase';
import type {Categoria, FormaPagamento, Perfil} from '../types/orcamento';

interface PerfilViewProps {
  userId: string;
  userEmail: string;
  perfil: Perfil | null;
  categorias: Categoria[];
  formasPagamento: FormaPagamento[];
  onPerfilAtualizado: (perfil: Perfil) => void;
  onFormasAtualizadas: (formas: FormaPagamento[]) => void;
  onLogout: () => Promise<void>;
}

export function PerfilView({
  userId,
  userEmail,
  perfil,
  categorias,
  formasPagamento,
  onPerfilAtualizado,
  onFormasAtualizadas,
  onLogout,
}: PerfilViewProps) {
  const [subAba, setSubAba] = useState<'dados' | 'pagamento'>('dados');
  const [nomeEmpresa, setNomeEmpresa] = useState(perfil?.nome_empresa || '');
  const [documento, setDocumento] = useState(perfil?.documento || '');
  const [telefone, setTelefone] = useState(perfil?.telefone || '');
  const [cidade, setCidade] = useState(perfil?.cidade || '');
  const [logoUrl, setLogoUrl] = useState<string | null>(perfil?.logo_url || null);
  const [categoriasHabilitadas, setCategoriasHabilitadas] = useState<string[]>(
    perfil?.categorias_habilitadas || [],
  );
  const [salvando, setSalvando] = useState(false);
  const [enviandoLogo, setEnviandoLogo] = useState(false);
  const [confirmandoSaida, setConfirmandoSaida] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const [mensagem, setMensagem] = useState<{tipo: 'sucesso' | 'erro'; texto: string} | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (perfil) {
      setNomeEmpresa(perfil.nome_empresa);
      setDocumento(perfil.documento);
      setTelefone(perfil.telefone);
      setCidade(perfil.cidade || '');
      setLogoUrl(perfil.logo_url);
      setCategoriasHabilitadas(perfil.categorias_habilitadas || []);
    }
  }, [perfil]);

  const toggleCategoria = (catId: string) => {
    setCategoriasHabilitadas((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId],
    );
  };

  const handleUploadLogo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setMensagem({tipo: 'erro', texto: 'A logo deve ter no máximo 2 MB.'});
      return;
    }

    setEnviandoLogo(true);
    setMensagem(null);
    try {
      const supabase = getSupabase();
      const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
      const safeExt = ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(ext) ? ext : 'png';
      const filePath = `${userId}/logo-${Date.now()}.${safeExt}`;

      const {error: uploadError} = await supabase.storage.from('logos').upload(filePath, file, {
        upsert: true,
        contentType: file.type,
      });

      if (uploadError) {
        throw uploadError;
      }

      const {data: publicData} = supabase.storage.from('logos').getPublicUrl(filePath);
      const novaLogoUrl = publicData.publicUrl;
      setLogoUrl(novaLogoUrl);

      if (perfil) {
        const {data: updated, error: updateErr} = await supabase
          .from('perfis')
          .update({logo_url: novaLogoUrl})
          .eq('id', userId)
          .select()
          .single();

        if (!updateErr && updated) {
          onPerfilAtualizado(updated as Perfil);
        }
      }

      setMensagem({
        tipo: 'sucesso',
        texto: 'Logo enviada! Ela já aparecerá nos seus PDFs e na página do cliente.',
      });
    } catch {
      setMensagem({
        tipo: 'erro',
        texto: 'Não foi possível enviar a logo agora. Verifique o arquivo e tente novamente.',
      });
    } finally {
      setEnviandoLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSalvarPerfil = async (e: FormEvent) => {
    e.preventDefault();
    setMensagem(null);

    if (!nomeEmpresa.trim() || !documento.trim() || !telefone.trim()) {
      setMensagem({tipo: 'erro', texto: 'Preencha nome da empresa, CPF/CNPJ e WhatsApp.'});
      return;
    }

    setSalvando(true);
    try {
      const supabase = getSupabase();
      const payload = {
        id: userId,
        nome_empresa: nomeEmpresa.trim(),
        documento: documento.trim(),
        telefone: telefone.trim(),
        cidade: cidade.trim() || null,
        logo_url: logoUrl,
        categorias_habilitadas: categoriasHabilitadas,
      };

      const {data, error} = await supabase
        .from('perfis')
        .upsert(payload, {onConflict: 'id'})
        .select()
        .single();

      if (error) throw error;

      onPerfilAtualizado(data as Perfil);
      setMensagem({tipo: 'sucesso', texto: 'Dados do profissional salvos com sucesso!'});
    } catch {
      setMensagem({
        tipo: 'erro',
        texto: 'Não foi possível salvar os dados do perfil. Tente novamente.',
      });
    } finally {
      setSalvando(false);
    }
  };

  const handleConfirmarLogout = async () => {
    setSaindo(true);
    try {
      await onLogout();
    } finally {
      setSaindo(false);
      setConfirmandoSaida(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#111827] dark:text-slate-100 tracking-tight">
          Perfil do Profissional
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Conta: {userEmail} · Dados exibidos no PDF e no link do cliente
        </p>
      </div>

      {/* Sub-abas: Dados e Categorias | Formas de pagamento */}
      <div
        className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-2xl"
        role="tablist"
        aria-label="Seções do perfil"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subAba === 'dados'}
          onClick={() => {
            setSubAba('dados');
            setMensagem(null);
          }}
          className={`min-h-[48px] px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            subAba === 'dados'
              ? 'bg-white dark:bg-[#131924] text-[#111827] dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-[#111827] dark:hover:text-slate-100'
          }`}
        >
          <User className="w-4 h-4 shrink-0" />
          <span className="truncate">Dados e Categorias</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subAba === 'pagamento'}
          onClick={() => {
            setSubAba('pagamento');
            setMensagem(null);
          }}
          className={`min-h-[48px] px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            subAba === 'pagamento'
              ? 'bg-white dark:bg-[#131924] text-[#111827] dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-[#111827] dark:hover:text-slate-100'
          }`}
        >
          <CreditCard className="w-4 h-4 shrink-0" />
          <span className="truncate">Formas de pagamento</span>
        </button>
      </div>

      {subAba === 'dados' ? (
        <>
          {mensagem && (
            <div
              className={`p-4 rounded-xl border text-sm ${
                mensagem.tipo === 'sucesso'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              }`}
            >
              {mensagem.texto}
            </div>
          )}

          <div className="bg-white dark:bg-[#131924] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 sm:p-7 space-y-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            {/* Logo da empresa */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-slate-200 dark:border-slate-800">
              <div className="w-24 h-24 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt="Logo da empresa"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain p-1.5"
                  />
                ) : (
                  <Building2 className="w-9 h-9 text-slate-400" />
                )}
              </div>

              <div className="space-y-2 flex-1">
                <h2 className="text-base font-semibold text-[#111827] dark:text-slate-100">
                  Logotipo da empresa
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  PNG, JPG, WEBP ou SVG até 2 MB. Aparece no cabeçalho do orçamento e no PDF.
                </p>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleUploadLogo}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={enviandoLogo}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[48px] px-4 py-2 rounded-xl bg-[#111827] dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-60 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4" />
                    <span>
                      {enviandoLogo ? 'Enviando...' : logoUrl ? 'Alterar logo' : 'Enviar logo'}
                    </span>
                  </button>

                  {logoUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoUrl(null)}
                      className="min-h-[48px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Remover</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <form onSubmit={handleSalvarPerfil} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="perfil-empresa"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Nome da loja / empresa
                  </label>
                  <input
                    id="perfil-empresa"
                    type="text"
                    value={nomeEmpresa}
                    onChange={(e) => setNomeEmpresa(e.target.value)}
                    placeholder="Ex: Serviços Residenciais Silva"
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#111827] dark:text-slate-100 text-base focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-transparent"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="perfil-cidade"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Cidade <span className="text-xs font-normal text-slate-400">usada no Pix</span>
                  </label>
                  <input
                    id="perfil-cidade"
                    type="text"
                    maxLength={15}
                    value={cidade}
                    onChange={(e) => setCidade(e.target.value.slice(0, 15))}
                    placeholder="Ex: São Paulo"
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#111827] dark:text-slate-100 text-base focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-transparent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="perfil-doc"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    CNPJ ou CPF
                  </label>
                  <input
                    id="perfil-doc"
                    type="text"
                    inputMode="numeric"
                    value={documento}
                    onChange={(e) => setDocumento(maskDocumentBR(e.target.value))}
                    placeholder="00.000.000/0001-00"
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#111827] dark:text-slate-100 text-base tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-transparent"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="perfil-tel"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Telefone / WhatsApp
                  </label>
                  <input
                    id="perfil-tel"
                    type="tel"
                    inputMode="tel"
                    value={telefone}
                    onChange={(e) => setTelefone(maskPhoneBR(e.target.value))}
                    placeholder="(11) 99999-9999"
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#111827] dark:text-slate-100 text-base tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-transparent"
                    required
                  />
                </div>
              </div>

              {/* Categorias atendidas pelo profissional */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#111827] dark:text-slate-100">
                      Categorias que você atende
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Marque uma ou mais opções. Apenas as categorias marcadas aparecerão ao criar
                      um novo orçamento.
                    </p>
                  </div>
                  {categoriasHabilitadas.length > 0 && (
                    <span className="text-xs font-semibold text-teal-700 dark:text-teal-400 tabular-nums shrink-0 pt-0.5">
                      {categoriasHabilitadas.length}{' '}
                      {categoriasHabilitadas.length === 1 ? 'selecionada' : 'selecionadas'}
                    </span>
                  )}
                </div>

                {categorias.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400">
                    Nenhuma categoria cadastrada no sistema ainda.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {categorias.map((cat) => {
                      const ativa = categoriasHabilitadas.includes(cat.id);
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => toggleCategoria(cat.id)}
                          aria-pressed={ativa}
                          className={`min-h-[54px] px-4 py-3 rounded-xl border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                            ativa
                              ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-700 dark:border-teal-500 text-teal-950 dark:text-teal-200'
                              : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                ativa
                                  ? 'bg-teal-700 dark:bg-teal-600 text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              <DynamicCategoryIcon icone={cat.icone} className="w-4 h-4" />
                            </span>
                            <span className="font-semibold text-sm truncate">{cat.nome}</span>
                          </span>

                          <span
                            className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${
                              ativa
                                ? 'bg-teal-700 dark:bg-teal-600 border-teal-700 dark:border-teal-600 text-white'
                                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                            }`}
                          >
                            {ativa && <Check className="w-4 h-4" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={salvando}
                  className="w-full sm:w-auto min-h-[52px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white font-semibold text-base inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{salvando ? 'Salvando...' : 'Salvar dados do perfil'}</span>
                </button>
              </div>
            </form>
          </div>
        </>
      ) : (
        <FormasPagamentoView
          userId={userId}
          perfil={perfil}
          formasPagamento={formasPagamento}
          onFormasAtualizadas={onFormasAtualizadas}
          onCidadeAtualizada={(novaCidade) => {
            setCidade(novaCidade);
            if (perfil) {
              onPerfilAtualizado({...perfil, cidade: novaCidade});
            }
          }}
        />
      )}

      {/* Botão Sair da conta em destaque no final da tela com confirmação */}
      <section className="pt-4 border-t border-slate-200 dark:border-slate-800">
        {confirmandoSaida ? (
          <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/80 rounded-2xl p-5 space-y-3.5">
            <div>
              <h2 className="text-base font-bold text-rose-950 dark:text-rose-200">
                Deseja realmente sair?
              </h2>
              <p className="text-xs sm:text-sm text-rose-800 dark:text-rose-300 mt-0.5">
                Sua sessão será encerrada e os rascunhos locais deste dispositivo serão limpos.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={saindo}
                onClick={() => setConfirmandoSaida(false)}
                className="min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saindo}
                onClick={handleConfirmarLogout}
                className="min-h-[48px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>{saindo ? 'Saindo...' : 'Sim, sair'}</span>
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmandoSaida(true)}
            className="w-full min-h-[52px] px-6 rounded-2xl border-2 border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-bold text-base inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-5 h-5" />
            <span>Sair da conta</span>
          </button>
        )}
      </section>
    </div>
  );
}
