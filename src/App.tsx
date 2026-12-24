import type {Session} from '@supabase/supabase-js';
import {
  Bell,
  Briefcase,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  Home,
  User,
  X,
  XCircle,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AuthScreen} from './components/AuthScreen';
import {ConfigMissingView} from './components/ConfigMissingView';
import {DashboardView} from './components/DashboardView';
import {OrcamentoDetalheModal} from './components/OrcamentoDetalheModal';
import {
  OrcamentoFormView,
  type OrcamentoFormExitController,
} from './components/OrcamentoFormView';
import {OrcamentosListView} from './components/OrcamentosListView';
import {PerfilView} from './components/PerfilView';
import {PublicOrcamentoPage} from './components/PublicOrcamentoPage';
import {AppBootstrapSkeleton} from './components/Skeletons';
import {round2} from './lib/dynamicFields';
import {formatCurrency, formatDateTimeBR} from './lib/format';
import {
  limparRascunhoLocal,
  limparTodosRascunhosLocais,
  selecionarRascunhoMaisRecente,
  type RascunhoRecuperavel,
} from './lib/localDraft';
import {getSupabase, loadSupabaseRuntimeConfig} from './lib/supabase';
import type {
  Categoria,
  FormaPagamento,
  ItemOrcamento,
  Notificacao,
  Orcamento,
  PagamentoStatus,
  Perfil,
  ResponsavelMateriais,
  StatusOrcamento,
} from './types/orcamento';

type AbaApp = 'inicio' | 'orcamentos' | 'novo' | 'perfil';

function normalizarTotaisOrcamento(raw: Orcamento): Orcamento {
  const itens = Array.isArray(raw.itens_orcamento) ? raw.itens_orcamento : [];
  let sumMat = 0;
  let sumMO = 0;
  for (const item of itens) {
    const qty = Number(item.quantidade || 0);
    const hasPrice =
      item.preco_unitario !== null &&
      item.preco_unitario !== undefined &&
      Number.isFinite(Number(item.preco_unitario));
    if (!hasPrice) continue;
    const sub = qty * Number(item.preco_unitario);
    if (item.tipo === 'mao_de_obra') sumMO += sub;
    else sumMat += sub;
  }
  const calcMat = round2(sumMat);
  const calcMO = round2(sumMO);
  const calcTotal = round2(calcMat + calcMO);

  const totalMateriais =
    raw.total_materiais !== null &&
    raw.total_materiais !== undefined &&
    Number.isFinite(Number(raw.total_materiais))
      ? Number(raw.total_materiais)
      : calcMat;
  const totalMaoDeObra =
    raw.total_mao_de_obra !== null &&
    raw.total_mao_de_obra !== undefined &&
    Number.isFinite(Number(raw.total_mao_de_obra))
      ? Number(raw.total_mao_de_obra)
      : calcMO;
  const total =
    raw.total !== null &&
    raw.total !== undefined &&
    Number.isFinite(Number(raw.total))
      ? Number(raw.total)
      : round2(totalMateriais + totalMaoDeObra || calcTotal);

  return {
    ...raw,
    total_materiais: totalMateriais,
    total_mao_de_obra: totalMaoDeObra,
    total,
  };
}

function extrairTokenPublicoDaUrl(): string | null {
  const match = window.location.pathname.match(/^\/orcamento\/([^/]+)\/?$/);
  if (match && match[1]) {
    return decodeURIComponent(match[1]);
  }
  return null;
}

export default function App() {
  const [tokenPublico] = useState<string | null>(() => extrairTokenPublicoDaUrl());
  const [inicializando, setInicializando] = useState(true);
  const [configurado, setConfigurado] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [aba, setAba] = useState<AbaApp>('inicio');

  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [formasPagamento, setFormasPagamento] = useState<FormaPagamento[]>([]);
  const [orcamentos, setOrcamentos] = useState<Orcamento[]>([]);
  const [notificacoes, setNotificacoes] = useState<Notificacao[]>([]);
  const [carregandoDados, setCarregandoDados] = useState(false);
  const [erroOrcamentos, setErroOrcamentos] = useState<string | null>(null);
  const [orcamentoAberto, setOrcamentoAberto] = useState<Orcamento | null>(null);
  const [orcamentoParaDuplicar, setOrcamentoParaDuplicar] = useState<Orcamento | null>(null);
  const [rascunhoParaContinuar, setRascunhoParaContinuar] = useState<Orcamento | null>(null);
  const [rascunhoInicialTemAlteracoesLocais, setRascunhoInicialTemAlteracoesLocais] =
    useState(false);
  const [rascunhoRecuperavel, setRascunhoRecuperavel] = useState<RascunhoRecuperavel | null>(null);
  const [descartandoRascunho, setDescartandoRascunho] = useState(false);
  const [erroDescartarRascunho, setErroDescartarRascunho] = useState<string | null>(null);
  const [filtroOrcamentosInicial, setFiltroOrcamentosInicial] = useState<
    'todos' | StatusOrcamento
  >('todos');
  const [notificacoesAbertas, setNotificacoesAbertas] = useState(false);
  const [toastNotif, setToastNotif] = useState<Notificacao | null>(null);
  const [avisoSessao, setAvisoSessao] = useState<string | null>(null);

  const estavaLogadoRef = useRef(false);
  const logoutManualRef = useRef(false);
  const promptRascunhoExibidoRef = useRef<string | null>(null);
  const formExitControllerRef = useRef<OrcamentoFormExitController | null>(null);

  const resetarEstadoLocal = useCallback(() => {
    setPerfil(null);
    setFormasPagamento([]);
    setOrcamentos([]);
    setNotificacoes([]);
    setErroOrcamentos(null);
    setOrcamentoAberto(null);
    setOrcamentoParaDuplicar(null);
    setRascunhoParaContinuar(null);
    setRascunhoInicialTemAlteracoesLocais(false);
    setRascunhoRecuperavel(null);
    setErroDescartarRascunho(null);
    promptRascunhoExibidoRef.current = null;
    setFiltroOrcamentosInicial('todos');
    setNotificacoesAbertas(false);
    setToastNotif(null);
    setAba('inicio');
  }, []);

  const navegarComGuarda = useCallback(
    (acao: () => void) => {
      if (aba === 'novo' && formExitControllerRef.current) {
        formExitControllerRef.current.requestExit(acao);
        return;
      }
      acao();
    },
    [aba],
  );

  const carregarDadosProfissional = useCallback(
    async (userId: string, userMeta?: Record<string, unknown>) => {
      setCarregandoDados(true);
      try {
        const supabase = getSupabase();

        const [categoriasRes, perfilRes, orcamentosRes, notifRes, formasRes] = await Promise.all([
          supabase.from('categorias').select('id, nome, icone, campos').order('nome'),
          supabase.from('perfis').select('*').eq('id', userId).maybeSingle(),
          supabase
            .from('orcamentos')
            .select('*, itens_orcamento(*)')
            .eq('profissional_id', userId)
            .order('created_at', {ascending: false}),
          supabase
            .from('notificacoes')
            .select('*')
            .eq('profissional_id', userId)
            .order('criado_em', {ascending: false})
            .limit(30),
          supabase.from('formas_pagamento').select('*').eq('profissional_id', userId),
        ]);

        if (categoriasRes.data) {
          setCategorias(categoriasRes.data as Categoria[]);
        }

        if (perfilRes.data) {
          setPerfil(perfilRes.data as Perfil);
        } else if (userMeta && (userMeta.nome_empresa || userMeta.documento || userMeta.telefone)) {
          const catsMeta = Array.isArray(userMeta.categorias_habilitadas)
            ? userMeta.categorias_habilitadas.map((c) => String(c))
            : [];
          const {data: criado} = await supabase
            .from('perfis')
            .upsert(
              {
                id: userId,
                nome_empresa: String(userMeta.nome_empresa || 'Meu Negócio'),
                documento: String(userMeta.documento || 'Não informado'),
                telefone: String(userMeta.telefone || 'Não informado'),
                categorias_habilitadas: catsMeta,
              },
              {onConflict: 'id'},
            )
            .select()
            .single();
          if (criado) setPerfil(criado as Perfil);
        } else {
          setPerfil(null);
        }

        if (orcamentosRes.error) {
          setErroOrcamentos(orcamentosRes.error.message);
          setOrcamentos([]);
        } else {
          setErroOrcamentos(null);
          const normalizados = orcamentosRes.data
            ? (orcamentosRes.data as Orcamento[]).map((o) => normalizarTotaisOrcamento(o))
            : [];
          setOrcamentos(normalizados);
          if (promptRascunhoExibidoRef.current !== userId) {
            promptRascunhoExibidoRef.current = userId;
            const candidato = selecionarRascunhoMaisRecente(userId, normalizados);
            if (candidato) {
              setRascunhoRecuperavel(candidato);
            }
          }
        }

        if (notifRes.data) {
          setNotificacoes(notifRes.data as Notificacao[]);
        }
        if (formasRes.data) {
          setFormasPagamento(formasRes.data as FormaPagamento[]);
        }
      } finally {
        setCarregandoDados(false);
      }
    },
    [],
  );

  const handleMudarAba = useCallback(
    (novaAba: AbaApp) => {
      navegarComGuarda(() => {
        setAba(novaAba);
        if (novaAba === 'inicio' && session?.user?.id) {
          void carregarDadosProfissional(session.user.id);
        }
      });
    },
    [navegarComGuarda, session?.user?.id, carregarDadosProfissional],
  );

  useEffect(() => {
    let ativo = true;
    let unsubscribe: (() => void) | undefined;

    (async () => {
      try {
        const config = await loadSupabaseRuntimeConfig();
        if (!ativo) return;

        setConfigurado(config.configured);
        if (!config.configured) {
          setInicializando(false);
          return;
        }

        if (tokenPublico) {
          setInicializando(false);
          return;
        }

        const supabase = getSupabase();
        const {data} = await supabase.auth.getSession();
        if (!ativo) return;
        if (data.session) {
          estavaLogadoRef.current = true;
        }
        setSession(data.session);

        const {data: listener} = supabase.auth.onAuthStateChange((_event, nextSession) => {
          if (nextSession) {
            estavaLogadoRef.current = true;
            logoutManualRef.current = false;
            setAvisoSessao(null);
            setSession(nextSession);
            return;
          }

          if (estavaLogadoRef.current && !logoutManualRef.current) {
            resetarEstadoLocal();
            setAvisoSessao('Sua sessão expirou. Entre novamente para continuar.');
          }
          estavaLogadoRef.current = false;
          setSession(null);
        });
        unsubscribe = () => listener.subscription.unsubscribe();
      } finally {
        if (ativo) setInicializando(false);
      }
    })();

    return () => {
      ativo = false;
      if (unsubscribe) unsubscribe();
    };
  }, [tokenPublico, resetarEstadoLocal]);



  useEffect(() => {
    if (!session?.user || tokenPublico) return;
    carregarDadosProfissional(session.user.id, session.user.user_metadata);
  }, [session?.user, tokenPublico, carregarDadosProfissional]);

  useEffect(() => {
    if (!session?.user || tokenPublico || !configurado) return;
    const supabase = getSupabase();
    const userId = session.user.id;

    const channel = supabase
      .channel(`pro-realtime-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notificacoes',
          filter: `profissional_id=eq.${userId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const nova = payload.new as Notificacao;
            setToastNotif(nova);
            setTimeout(() => {
              setToastNotif((curr) => (curr?.id === nova.id ? null : curr));
            }, 6000);
          }
          void carregarDadosProfissional(userId);
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orcamentos',
          filter: `profissional_id=eq.${userId}`,
        },
        () => {
          void carregarDadosProfissional(userId);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.user, tokenPublico, configurado, carregarDadosProfissional]);

  const naoLidasCount = useMemo(
    () => notificacoes.filter((n) => !n.lida).length,
    [notificacoes],
  );

  const handleRascunhoAtualizado = useCallback((rascunho: Orcamento) => {
    setOrcamentos((prev) => {
      const existe = prev.some((o) => o.id === rascunho.id);
      if (existe) {
        return prev.map((o) => (o.id === rascunho.id ? rascunho : o));
      }
      return [rascunho, ...prev];
    });
  }, []);

  const handleOrcamentoSalvo = (novoOrcamento: Orcamento, itens: ItemOrcamento[]) => {
    if (session?.user?.id) {
      limparRascunhoLocal(session.user.id);
    }
    const completo: Orcamento = {...novoOrcamento, itens_orcamento: itens};
    setOrcamentos((prev) => {
      const semAntigo = prev.filter((o) => o.id !== completo.id);
      return [completo, ...semAntigo];
    });
    setOrcamentoParaDuplicar(null);
    setRascunhoParaContinuar(null);
    setRascunhoInicialTemAlteracoesLocais(false);
    setFiltroOrcamentosInicial('todos');
    setAba('orcamentos');
    setOrcamentoAberto(completo);
  };

  const handleDuplicarOrcamento = (orcamento: Orcamento) => {
    setRascunhoParaContinuar(null);
    setRascunhoInicialTemAlteracoesLocais(false);
    setOrcamentoParaDuplicar(orcamento);
    setAba('novo');
  };

  const handleContinuarRascunho = (orcamento: Orcamento, temAlteracoesLocais = false) => {
    setOrcamentoParaDuplicar(null);
    setRascunhoInicialTemAlteracoesLocais(temAlteracoesLocais);
    setRascunhoParaContinuar(orcamento);
    setAba('novo');
  };

  const handleAceitarRecuperarRascunho = () => {
    if (!rascunhoRecuperavel) return;
    const {orcamento, hasLocalNewer} = rascunhoRecuperavel;
    setErroDescartarRascunho(null);
    setRascunhoRecuperavel(null);
    handleContinuarRascunho(orcamento, hasLocalNewer);
  };

  const handleDescartarRascunhoRecuperavel = async () => {
    if (!rascunhoRecuperavel || !session?.user?.id) return;
    setDescartandoRascunho(true);
    setErroDescartarRascunho(null);
    try {
      const {dbDraftId} = rascunhoRecuperavel;
      if (dbDraftId) {
        const supabase = getSupabase();
        const {error} = await supabase.from('orcamentos').delete().eq('id', dbDraftId);
        if (error) {
          setErroDescartarRascunho(error.message || 'Não foi possível descartar o rascunho no servidor.');
          return;
        }
        setOrcamentos((prev) => prev.filter((o) => o.id !== dbDraftId));
      }
      limparRascunhoLocal(session.user.id);
      setRascunhoRecuperavel(null);
    } finally {
      setDescartandoRascunho(false);
    }
  };

  const handleExcluirOrcamento = async (orcamentoId: string) => {
    const supabase = getSupabase();
    const {error} = await supabase.from('orcamentos').delete().eq('id', orcamentoId);
    if (error) {
      setErroOrcamentos(error.message);
      return;
    }
    setErroOrcamentos(null);
    setOrcamentos((prev) => prev.filter((o) => o.id !== orcamentoId));
    if (orcamentoAberto?.id === orcamentoId) setOrcamentoAberto(null);
  };

  const handleAtualizarResponsavelMateriais = async (
    orcamentoId: string,
    responsavel: ResponsavelMateriais,
  ) => {
    const supabase = getSupabase();
    const {error} = await supabase
      .from('orcamentos')
      .update({responsavel_materiais: responsavel})
      .eq('id', orcamentoId);

    if (error) {
      setErroOrcamentos(error.message);
      return;
    }
    setErroOrcamentos(null);
    setOrcamentos((prev) =>
      prev.map((o) =>
        o.id === orcamentoId ? {...o, responsavel_materiais: responsavel} : o,
      ),
    );
    setOrcamentoAberto((curr) =>
      curr?.id === orcamentoId ? {...curr, responsavel_materiais: responsavel} : curr,
    );
  };

  const handleAlternarMostrarPrecosMateriais = async (
    orcamentoId: string,
    mostrar: boolean,
  ) => {
    const supabase = getSupabase();
    const {error} = await supabase
      .from('orcamentos')
      .update({mostrar_precos_materiais: mostrar})
      .eq('id', orcamentoId);

    if (error) {
      setErroOrcamentos(error.message);
      return;
    }
    setErroOrcamentos(null);
    setOrcamentos((prev) =>
      prev.map((o) =>
        o.id === orcamentoId ? {...o, mostrar_precos_materiais: mostrar} : o,
      ),
    );
    setOrcamentoAberto((curr) =>
      curr?.id === orcamentoId ? {...curr, mostrar_precos_materiais: mostrar} : curr,
    );
  };

  const handleAtualizarPagamentoStatus = async (
    orcamentoId: string,
    pagamentoStatus: PagamentoStatus,
  ) => {
    const supabase = getSupabase();
    const {error} = await supabase
      .from('orcamentos')
      .update({pagamento_status: pagamentoStatus})
      .eq('id', orcamentoId);

    if (error) {
      setErroOrcamentos(error.message);
      return;
    }
    setErroOrcamentos(null);
    setOrcamentos((prev) =>
      prev.map((o) =>
        o.id === orcamentoId ? {...o, pagamento_status: pagamentoStatus} : o,
      ),
    );
    setOrcamentoAberto((curr) =>
      curr?.id === orcamentoId ? {...curr, pagamento_status: pagamentoStatus} : curr,
    );
  };

  const handleMarcarNotificacaoLida = async (id: string) => {
    const supabase = getSupabase();
    await supabase.from('notificacoes').update({lida: true}).eq('id', id);
    setNotificacoes((prev) => prev.map((n) => (n.id === id ? {...n, lida: true} : n)));
  };

  const handleMarcarTodasLidas = async () => {
    if (!session?.user) return;
    const supabase = getSupabase();
    await supabase
      .from('notificacoes')
      .update({lida: true})
      .eq('profissional_id', session.user.id)
      .eq('lida', false);
    setNotificacoes((prev) => prev.map((n) => ({...n, lida: true})));
  };

  const handleAbrirNotificacao = async (notif: Notificacao) => {
    if (!notif.lida) {
      void handleMarcarNotificacaoLida(notif.id);
    }
    const alvo = orcamentos.find((o) => o.id === notif.orcamento_id);
    if (alvo) {
      setNotificacoesAbertas(false);
      setOrcamentoAberto(alvo);
    }
  };

  const handleLogout = async () => {
    logoutManualRef.current = true;
    try {
      const supabase = getSupabase();
      await supabase.auth.signOut();
    } finally {
      limparTodosRascunhosLocais();
      estavaLogadoRef.current = false;
      setSession(null);
      setAvisoSessao(null);
      resetarEstadoLocal();
    }
  };

  if (inicializando) {
    return <AppBootstrapSkeleton />;
  }

  if (!configurado) {
    return <ConfigMissingView />;
  }

  if (tokenPublico) {
    return <PublicOrcamentoPage token={tokenPublico} />;
  }

  if (!session?.user) {
    return (
      <AuthScreen
        avisoSessao={avisoSessao}
        onSuccess={async () => {
          const supabase = getSupabase();
          const {data} = await supabase.auth.getSession();
          setAvisoSessao(null);
          logoutManualRef.current = false;
          if (data.session) {
            estavaLogadoRef.current = true;
          }
          setSession(data.session);
        }}
      />
    );
  }

  const perfilIncompleto =
    !perfil || !(perfil.categorias_habilitadas && perfil.categorias_habilitadas.length > 0);

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#0B0F17] flex flex-col md:flex-row">
      {/* Toast em tempo real */}
      <AnimatePresence>
        {toastNotif && (
          <motion.div
            initial={{opacity: 0, y: -16, scale: 0.97}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={{opacity: 0, y: -12, scale: 0.97}}
            transition={{duration: 0.2}}
            className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-50 bg-[#111827] dark:bg-slate-900 border border-slate-800 text-white rounded-2xl p-4 shadow-xl flex items-start gap-3"
          >
            {toastNotif.tipo === 'aprovado' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-teal-300">Resposta recebida agora</div>
              <p className="text-sm font-medium mt-0.5">{toastNotif.mensagem}</p>
            </div>
            <button
              type="button"
              onClick={() => setToastNotif(null)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Fechar
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Barra lateral Desktop */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white dark:bg-[#131924] border-r border-slate-200 dark:border-slate-800 px-4 py-6 justify-between">
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-2 px-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-teal-700 dark:bg-teal-600 text-white flex items-center justify-center shrink-0">
                <Briefcase className="w-5 h-5" />
              </div>
              <span className="text-xl font-bold text-[#111827] dark:text-slate-100 tracking-tight whitespace-nowrap">
                OrçaObra
              </span>
            </div>

            <button
              type="button"
              onClick={() => setNotificacoesAbertas(true)}
              aria-label={`Notificações${naoLidasCount > 0 ? `, ${naoLidasCount} não lidas` : ''}`}
              className={`relative min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                naoLidasCount > 0
                  ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Bell className="w-5 h-5" />
              {naoLidasCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-teal-700 dark:bg-teal-500 text-white text-[11px] font-bold tabular-nums flex items-center justify-center">
                  {naoLidasCount > 9 ? '9+' : naoLidasCount}
                </span>
              )}
            </button>
          </div>

          <nav className="space-y-1.5" aria-label="Menu principal">
            <button
              type="button"
              onClick={() => handleMudarAba('inicio')}
              className={`w-full min-h-[48px] px-3.5 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                aba === 'inicio'
                  ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>Início</span>
            </button>

            <button
              type="button"
              onClick={() =>
                navegarComGuarda(() => {
                  setFiltroOrcamentosInicial('todos');
                  setAba('orcamentos');
                })
              }
              className={`w-full min-h-[48px] px-3.5 rounded-xl text-sm font-semibold flex items-center justify-between gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                aba === 'orcamentos'
                  ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <ClipboardList className="w-4 h-4 shrink-0" />
                <span>Orçamentos</span>
              </span>
              {orcamentos.filter((o) => o.status !== 'rascunho').length > 0 && (
                <span className="text-xs font-semibold tabular-nums text-slate-400 dark:text-slate-500">
                  {orcamentos.filter((o) => o.status !== 'rascunho').length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                navegarComGuarda(() => {
                  setOrcamentoParaDuplicar(null);
                  setRascunhoParaContinuar(null);
                  setAba('novo');
                })
              }
              className={`w-full min-h-[48px] px-3.5 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                aba === 'novo'
                  ? 'bg-teal-700 dark:bg-teal-600 text-white'
                  : 'bg-teal-700/10 dark:bg-teal-900/30 text-teal-800 dark:text-teal-300 hover:bg-teal-700/15 dark:hover:bg-teal-900/50'
              }`}
            >
              <FilePlus2 className="w-4 h-4 shrink-0" />
              <span>Novo orçamento</span>
            </button>

            <button
              type="button"
              onClick={() => navegarComGuarda(() => setAba('perfil'))}
              className={`w-full min-h-[48px] px-3.5 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                aba === 'perfil'
                  ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <User className="w-4 h-4 shrink-0" />
              <span>Perfil</span>
            </button>
          </nav>
        </div>

        <div className="px-2 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="text-xs font-semibold text-[#111827] dark:text-slate-100 truncate">
            {perfil?.nome_empresa || 'Complete seu perfil'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {session.user.email}
          </div>
        </div>
      </aside>

      {/* Cabeçalho Mobile compacto com sino de notificações */}
      <header className="md:hidden sticky top-0 z-30 h-14 bg-white/95 dark:bg-[#131924]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-teal-700 dark:bg-teal-600 text-white flex items-center justify-center shrink-0">
            <Briefcase className="w-4 h-4" />
          </div>
          <span className="text-lg font-bold text-[#111827] dark:text-slate-100 tracking-tight whitespace-nowrap truncate">
            {perfil?.nome_empresa || 'OrçaObra'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setNotificacoesAbertas(true)}
          aria-label={`Abrir notificações${naoLidasCount > 0 ? `, ${naoLidasCount} não lidas` : ''}`}
          className={`relative min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
            naoLidasCount > 0
              ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Bell className="w-5 h-5" />
          {naoLidasCount > 0 && (
            <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-teal-700 dark:bg-teal-500 text-white text-[10px] font-bold tabular-nums flex items-center justify-center">
              {naoLidasCount > 9 ? '9+' : naoLidasCount}
            </span>
          )}
        </button>
      </header>

      <main className={`flex-1 md:pl-64 ${aba === 'novo' ? 'pb-8' : 'pb-24 md:pb-10'}`}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {!carregandoDados && perfilIncompleto && aba !== 'perfil' && (
            <div className="mb-6 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-sm text-amber-900 dark:text-amber-200">
                <strong>Complete seu perfil profissional:</strong> informe seus dados e marque quais
                categorias de serviço você atende.
              </div>
              <button
                type="button"
                onClick={() => setAba('perfil')}
                className="min-h-[48px] px-4 rounded-xl bg-amber-900 dark:bg-amber-600 hover:bg-amber-950 dark:hover:bg-amber-500 text-white text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap self-start sm:self-auto"
              >
                Configurar perfil
              </button>
            </div>
          )}

          {aba === 'inicio' && (
            <DashboardView
              perfil={perfil}
              orcamentos={orcamentos}
              categorias={categorias}
              formasPagamento={formasPagamento}
              notificacoes={notificacoes}
              carregando={carregandoDados}
              erroOrcamentos={erroOrcamentos}
              onTentarNovamente={() => session?.user?.id && carregarDadosProfissional(session.user.id)}
              onNovoOrcamento={() => {
                setOrcamentoParaDuplicar(null);
                setRascunhoParaContinuar(null);
                setAba('novo');
              }}
              onVerTodosOrcamentos={() => {
                setFiltroOrcamentosInicial('todos');
                setAba('orcamentos');
              }}
              onVerRascunhos={() => {
                setFiltroOrcamentosInicial('rascunho');
                setAba('orcamentos');
              }}
              onAbrirOrcamento={(orc) => setOrcamentoAberto(orc)}
              onDuplicarOrcamento={handleDuplicarOrcamento}
              onContinuarRascunho={handleContinuarRascunho}
              onExcluirOrcamento={handleExcluirOrcamento}
              onAtualizarResponsavelMateriais={handleAtualizarResponsavelMateriais}
              onAtualizarPagamentoStatus={handleAtualizarPagamentoStatus}
              onMarcarNotificacaoLida={handleMarcarNotificacaoLida}
              onMarcarTodasLidas={handleMarcarTodasLidas}
            />
          )}

          {aba === 'orcamentos' && (
            <OrcamentosListView
              orcamentos={orcamentos}
              perfil={perfil}
              categorias={categorias}
              formasPagamento={formasPagamento}
              carregando={carregandoDados}
              erro={erroOrcamentos}
              onTentarNovamente={() => session?.user?.id && carregarDadosProfissional(session.user.id)}
              filtroInicial={filtroOrcamentosInicial}
              onNovoOrcamento={() => {
                setOrcamentoParaDuplicar(null);
                setRascunhoParaContinuar(null);
                setAba('novo');
              }}
              onAbrirOrcamento={(orc) => setOrcamentoAberto(orc)}
              onDuplicarOrcamento={handleDuplicarOrcamento}
              onContinuarRascunho={handleContinuarRascunho}
              onExcluirOrcamento={handleExcluirOrcamento}
              onAtualizarResponsavelMateriais={handleAtualizarResponsavelMateriais}
              onAtualizarPagamentoStatus={handleAtualizarPagamentoStatus}
            />
          )}

          {aba === 'novo' && (
            <OrcamentoFormView
              userId={session.user.id}
              perfil={perfil}
              categorias={categorias}
              formasPagamento={formasPagamento}
              orcamentosExistentes={orcamentos}
              orcamentoInicialParaDuplicar={orcamentoParaDuplicar}
              rascunhoInicial={rascunhoParaContinuar}
              rascunhoInicialTemAlteracoesLocais={rascunhoInicialTemAlteracoesLocais}
              exitControllerRef={formExitControllerRef}
              onLimparDuplicacao={() => setOrcamentoParaDuplicar(null)}
              onLimparRascunhoInicial={() => {
                setRascunhoParaContinuar(null);
                setRascunhoInicialTemAlteracoesLocais(false);
              }}
              onVoltar={() => {
                setOrcamentoParaDuplicar(null);
                setRascunhoParaContinuar(null);
                setRascunhoInicialTemAlteracoesLocais(false);
                setAba('inicio');
              }}
              onIrParaPerfil={() => navegarComGuarda(() => setAba('perfil'))}
              onRascunhoAtualizado={handleRascunhoAtualizado}
              onOrcamentoSalvo={handleOrcamentoSalvo}
            />
          )}

          {aba === 'perfil' && (
            <PerfilView
              userId={session.user.id}
              userEmail={session.user.email || ''}
              perfil={perfil}
              categorias={categorias}
              formasPagamento={formasPagamento}
              onPerfilAtualizado={(novoPerfil) => setPerfil(novoPerfil)}
              onFormasAtualizadas={setFormasPagamento}
              onLogout={handleLogout}
            />
          )}
        </div>
      </main>

      {/* Navegação Inferior Fixa Mobile com 4 abas: Início, Orçamentos, Novo (destaque), Perfil */}
      {aba !== 'novo' && (
        <nav
          aria-label="Navegação inferior"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#131924]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-2 pt-1.5 pb-safe shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
        >
          <div className="grid grid-cols-4 items-center h-16 max-w-lg mx-auto">
            <button
              type="button"
              onClick={() => handleMudarAba('inicio')}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                aba === 'inicio'
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Home className="w-5 h-5" />
              <span className="text-[11px] font-semibold">Início</span>
            </button>

            <button
              type="button"
              onClick={() => setAba('orcamentos')}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                aba === 'orcamentos'
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <ClipboardList className="w-5 h-5" />
              <span className="text-[11px] font-semibold">Orçamentos</span>
            </button>

            <div className="flex items-center justify-center px-1">
              <button
                type="button"
                onClick={() => {
                  setOrcamentoParaDuplicar(null);
                  setAba('novo');
                }}
                aria-label="Criar novo orçamento"
                className="w-full min-h-[48px] px-3 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white shadow-md flex items-center justify-center gap-1.5 cursor-pointer transition-transform active:scale-95"
              >
                <FilePlus2 className="w-5 h-5 shrink-0" />
                <span className="text-xs font-bold">Novo</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setAba('perfil')}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                aba === 'perfil'
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <User className="w-5 h-5" />
              <span className="text-[11px] font-semibold">Perfil</span>
            </button>
          </div>
        </nav>
      )}

      {/* Drawer / Popover do Sino de Notificações */}
      <AnimatePresence>
        {notificacoesAbertas && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex justify-end"
            onClick={() => setNotificacoesAbertas(false)}
          >
            <motion.aside
              initial={{x: '100%'}}
              animate={{x: 0}}
              exit={{x: '100%'}}
              transition={{duration: 0.22, ease: 'easeOut'}}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md h-full bg-white dark:bg-[#131924] border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl"
              aria-label="Central de notificações"
            >
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#111827] dark:text-slate-100">
                    Notificações
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Respostas de clientes em tempo real
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNotificacoesAbertas(false)}
                  aria-label="Fechar notificações"
                  className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {naoLidasCount > 0 && (
                <div className="px-5 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex justify-end">
                  <button
                    type="button"
                    onClick={handleMarcarTodasLidas}
                    className="min-h-[38px] px-3 rounded-xl text-xs font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCheck className="w-4 h-4" />
                    <span>Marcar todas como lidas</span>
                  </button>
                </div>
              )}

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {notificacoes.length === 0 ? (
                  <div className="p-8 text-center">
                    <Bell className="w-9 h-9 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
                    <h3 className="text-base font-semibold text-[#111827] dark:text-slate-100">
                      Nenhuma notificação ainda
                    </h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                      Quando um cliente aprovar ou recusar um orçamento pelo link público, você verá
                      aqui instantaneamente.
                    </p>
                  </div>
                ) : (
                  notificacoes.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => handleAbrirNotificacao(n)}
                      className={`p-4 sm:p-5 flex items-start justify-between gap-3 cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-900/60 ${
                        n.lida
                          ? 'bg-white dark:bg-[#131924]'
                          : 'bg-teal-50/60 dark:bg-teal-950/30'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {n.tipo === 'aprovado' ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] dark:text-slate-100">
                            {n.mensagem}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {formatDateTimeBR(n.criado_em)}
                          </p>
                        </div>
                      </div>
                      {!n.lida && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleMarcarNotificacaoLida(n.id);
                          }}
                          className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline shrink-0 cursor-pointer"
                        >
                          Lida
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Modal de Detalhes / PDF / WhatsApp */}
      <AnimatePresence>
        {orcamentoAberto && (
          <OrcamentoDetalheModal
            orcamento={orcamentoAberto}
            itens={orcamentoAberto.itens_orcamento || []}
            perfil={perfil}
            categorias={categorias}
            formasPagamento={formasPagamento}
            onClose={() => setOrcamentoAberto(null)}
            onDuplicarOrcamento={handleDuplicarOrcamento}
            onAtualizarResponsavelMateriais={handleAtualizarResponsavelMateriais}
            onAlternarMostrarPrecosMateriais={handleAlternarMostrarPrecosMateriais}
            onAtualizarPagamentoStatus={handleAtualizarPagamentoStatus}
          />
        )}
      </AnimatePresence>

      {/* Prompt de recuperação de rascunho ao abrir o app */}
      <AnimatePresence>
        {rascunhoRecuperavel && (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
            <motion.div
              initial={{opacity: 0, scale: 0.96, y: 12}}
              animate={{opacity: 1, scale: 1, y: 0}}
              exit={{opacity: 0, scale: 0.96, y: 12}}
              transition={{duration: 0.18, ease: 'easeOut'}}
              role="dialog"
              aria-modal="true"
              aria-labelledby="titulo-continuar-rascunho"
              className="w-full max-w-md bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5"
            >
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0">
                  <FilePlus2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="titulo-continuar-rascunho"
                    className="text-lg font-bold text-[#111827] dark:text-slate-100 leading-snug"
                  >
                    Continuar orçamento de{' '}
                    {rascunhoRecuperavel.orcamento.cliente_nome?.trim() || 'cliente sem nome'}?
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    {rascunhoRecuperavel.hasLocalNewer
                      ? 'Encontramos uma cópia local mais recente com suas últimas alterações.'
                      : 'Você deixou um rascunho em andamento.'}
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Etapa salva</span>
                  <span className="font-semibold text-[#111827] dark:text-slate-100">
                    Etapa {Math.min(4, Math.max(1, rascunhoRecuperavel.orcamento.etapa_atual || 1))}{' '}
                    de 4
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Total parcial</span>
                  <span className="font-bold text-teal-700 dark:text-teal-300 tabular-nums">
                    {formatCurrency(rascunhoRecuperavel.orcamento.total || 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Última atualização</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                    {formatDateTimeBR(rascunhoRecuperavel.updatedAtIso)}
                  </span>
                </div>
              </div>

              {erroDescartarRascunho && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 rounded-xl px-3.5 py-2.5">
                  {erroDescartarRascunho}
                </p>
              )}

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5">
                <button
                  type="button"
                  disabled={descartandoRascunho}
                  onClick={() => void handleDescartarRascunhoRecuperavel()}
                  className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:border-rose-200 dark:hover:border-rose-900/60 text-slate-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-300 text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60 sm:flex-1"
                >
                  {descartandoRascunho ? 'Descartando...' : 'Descartar'}
                </button>
                <button
                  type="button"
                  disabled={descartandoRascunho}
                  onClick={handleAceitarRecuperarRascunho}
                  className="min-h-[48px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60 sm:flex-[1.4]"
                >
                  Continuar
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
