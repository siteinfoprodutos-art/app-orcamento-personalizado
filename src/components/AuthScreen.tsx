import {ArrowRight, Briefcase, Lock, Mail, UserPlus} from 'lucide-react';
import {useState, type FormEvent} from 'react';
import {maskDocumentBR, maskPhoneBR} from '../lib/format';
import {getSupabase} from '../lib/supabase';

interface AuthScreenProps {
  onSuccess: () => void;
}

export function AuthScreen({onSuccess}: AuthScreenProps) {
  const [modo, setModo] = useState<'login' | 'cadastro'>('login');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [nomeEmpresa, setNomeEmpresa] = useState('');
  const [documento, setDocumento] = useState('');
  const [telefone, setTelefone] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);

  const traduzirErroAuth = (msg: string): string => {
    const lower = msg.toLowerCase();
    if (lower.includes('invalid login credentials')) {
      return 'E-mail ou senha incorretos. Confira seus dados e tente novamente.';
    }
    if (lower.includes('already registered') || lower.includes('user already registered')) {
      return 'Este e-mail já tem cadastro. Entre na sua conta para continuar.';
    }
    if (lower.includes('password') && lower.includes('6')) {
      return 'A senha precisa ter pelo menos 6 caracteres.';
    }
    if (lower.includes('email not confirmed')) {
      return 'Confirme seu e-mail pelo link enviado na caixa de entrada antes de entrar.';
    }
    return 'Não foi possível concluir o acesso agora. Tente novamente em instantes.';
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    setMensagemSucesso(null);

    if (!email.trim() || !senha) {
      setErro('Informe seu e-mail e sua senha.');
      return;
    }

    if (modo === 'cadastro') {
      if (!nomeEmpresa.trim() || !documento.trim() || !telefone.trim()) {
        setErro('Preencha o nome da empresa/profissional, CPF ou CNPJ e WhatsApp.');
        return;
      }
    }

    setCarregando(true);
    try {
      const supabase = getSupabase();

      if (modo === 'login') {
        const {error} = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password: senha,
        });
        if (error) {
          setErro(traduzirErroAuth(error.message));
          return;
        }
        onSuccess();
      } else {
        const {data, error} = await supabase.auth.signUp({
          email: email.trim(),
          password: senha,
          options: {
            data: {
              nome_empresa: nomeEmpresa.trim(),
              documento: documento.trim(),
              telefone: telefone.trim(),
            },
          },
        });

        if (error) {
          setErro(traduzirErroAuth(error.message));
          return;
        }

        if (data.session && data.user) {
          await supabase.from('perfis').upsert(
            {
              id: data.user.id,
              nome_empresa: nomeEmpresa.trim(),
              documento: documento.trim(),
              telefone: telefone.trim(),
            },
            {onConflict: 'id'},
          );
          onSuccess();
        } else {
          setMensagemSucesso(
            'Cadastro realizado! Verifique seu e-mail para confirmar a conta e depois faça login.',
          );
          setModo('login');
        }
      }
    } catch {
      setErro('Erro inesperado ao conectar. Verifique sua internet e tente novamente.');
    } finally {
      setCarregando(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#0B0F17] flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-teal-700 dark:bg-teal-600 text-white flex items-center justify-center mx-auto mb-3 shadow-sm">
            <Briefcase className="w-6 h-6" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#111827] dark:text-slate-100 tracking-tight">
            OrçaObra
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Orçamentos profissionais de serviços residenciais no seu celular
          </p>
        </div>

        <div className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setModo('login');
                setErro(null);
              }}
              className={`min-h-[48px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                modo === 'login'
                  ? 'bg-white dark:bg-[#131924] text-[#111827] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111827] dark:hover:text-slate-100'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setModo('cadastro');
                setErro(null);
              }}
              className={`min-h-[48px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                modo === 'cadastro'
                  ? 'bg-white dark:bg-[#131924] text-[#111827] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111827] dark:hover:text-slate-100'
              }`}
            >
              Criar conta
            </button>
          </div>

          {erro && (
            <div className="mb-4 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-sm text-rose-800 dark:text-rose-200">
              {erro}
            </div>
          )}

          {mensagemSucesso && (
            <div className="mb-4 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-sm text-emerald-800 dark:text-emerald-200">
              {mensagemSucesso}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {modo === 'cadastro' && (
              <>
                <div>
                  <label
                    htmlFor="auth-empresa"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Nome da empresa ou profissional
                  </label>
                  <input
                    id="auth-empresa"
                    type="text"
                    value={nomeEmpresa}
                    onChange={(e) => setNomeEmpresa(e.target.value)}
                    placeholder="Ex: Silva Serviços Residenciais"
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#111827] dark:text-slate-100 text-base focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-transparent"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="auth-doc"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      CPF ou CNPJ
                    </label>
                    <input
                      id="auth-doc"
                      type="text"
                      inputMode="numeric"
                      value={documento}
                      onChange={(e) => setDocumento(maskDocumentBR(e.target.value))}
                      placeholder="000.000.000-00"
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#111827] dark:text-slate-100 text-base tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-transparent"
                      required
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="auth-tel"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      WhatsApp / Telefone
                    </label>
                    <input
                      id="auth-tel"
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
              </>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                E-mail
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="w-full min-h-[48px] pl-10 pr-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#111827] dark:text-slate-100 text-base focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-transparent"
                  required
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-senha"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Senha
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-senha"
                  type="password"
                  autoComplete={modo === 'login' ? 'current-password' : 'new-password'}
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  minLength={6}
                  className="w-full min-h-[48px] pl-10 pr-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#111827] dark:text-slate-100 text-base focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-transparent"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={carregando}
              className="w-full min-h-[52px] rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white font-semibold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {carregando ? (
                'Processando...'
              ) : modo === 'login' ? (
                <>
                  <span>Acessar minha conta</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>Cadastrar profissional</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
