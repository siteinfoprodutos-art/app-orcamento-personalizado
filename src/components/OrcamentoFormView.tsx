import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CopyPlus,
  Eye,
  EyeOff,
  FileDown,
  Hammer,
  Loader2,
  Package,
  Plus,
  RotateCcw,
  Save,
  Send,
  Settings,
  Trash2,
  Undo2,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {CurrencyInput} from './CurrencyInput';
import {DynamicCategoryIcon} from './DynamicCategoryIcon';
import {DynamicFieldsRenderer} from './DynamicFieldsRenderer';
import {PdfPreviewModal} from './PdfPreviewModal';
import {QuantityInput} from './QuantityInput';
import {
  criarEstadoInicialDadosCategoria,
  encontrarPrimeiroErroCampo,
  extrairDadosPorCategoria,
  extrairIdsCategoriasDoOrcamento,
  formatarDadosCategoriaParaExibicao,
  normalizarCamposJson,
  round2,
  type ErroCampoValidacao,
} from '../lib/dynamicFields';
import {
  formatCurrency,
  formatItemCalculo,
  formatSubtotalMateriais,
  generatePublicToken,
  maskPhoneBR,
} from '../lib/format';
import {
  limparRascunhoLocal,
  salvarRascunhoLocal,
  temConteudoRelevanteRascunhoLocal,
  type LocalDraftSnapshot,
} from '../lib/localDraft';
import {
  calcularMaoObraSecao,
  criarConfigMaoObraInicial,
  extrairMedidasDaSecao,
  gerarMateriaisSugeridosDaSecao,
  type ConfigMaoObraSecao,
  type ModoCobrancaMaoObra,
  type TipoUnidadeMaoObra,
} from '../lib/serviceCalculator';
import {getSupabase} from '../lib/supabase';
import {
  ATALHOS_OBSERVACOES_SERVICO,
  obterPlaceholderDetalhamento,
} from '../lib/serviceNotes';
import type {
  Categoria,
  FormaPagamento,
  ItemOrcamento,
  Orcamento,
  Perfil,
} from '../types/orcamento';

export interface OrcamentoFormExitController {
  requestExit: (onProceed: () => void) => void;
}

interface OrcamentoFormViewProps {
  userId: string;
  perfil: Perfil | null;
  categorias: Categoria[];
  formasPagamento?: FormaPagamento[];
  orcamentosExistentes: Orcamento[];
  orcamentoInicialParaDuplicar: Orcamento | null;
  rascunhoInicial: Orcamento | null;
  rascunhoInicialTemAlteracoesLocais?: boolean;
  exitControllerRef?: React.MutableRefObject<OrcamentoFormExitController | null>;
  onLimparDuplicacao: () => void;
  onLimparRascunhoInicial: () => void;
  onVoltar: () => void;
  onIrParaPerfil: () => void;
  onRascunhoAtualizado: (orcamento: Orcamento) => void;
  onOrcamentoSalvo: (orcamento: Orcamento, itens: ItemOrcamento[]) => void;
}

interface MaterialEditavel {
  localId: string;
  categoria: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  preco_unitario: number | null;
  sugerido?: boolean;
  sugeridoOrigemKey?: string;
  editadoManualmente?: boolean;
}

interface MaoObraEditavel {
  localId: string;
  categoria: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  preco_unitario: number | null;
}

interface SecaoRemovidaUndo {
  catId: string;
  nome: string;
  dados: Record<string, unknown>;
  materiaisCat: MaterialEditavel[];
  maoObraCat: MaoObraEditavel[];
  maoObraConfig?: ConfigMaoObraSecao;
  removidosCat?: string[];
  estavaSalva: boolean;
  horaSalva?: string;
}

interface ErroCampoSecao extends ErroCampoValidacao {
  categoriaId: string;
  categoriaNome: string;
}

type EstadoSalvamento = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error';

const ETAPAS = [
  {numero: 1, titulo: 'Cliente'},
  {numero: 2, titulo: 'Serviço'},
  {numero: 3, titulo: 'Itens'},
  {numero: 4, titulo: 'Revisão'},
] as const;

function formatHoraHHMM(date: Date = new Date()): string {
  return date.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'});
}

function criarMaterialVazio(categoria: string): MaterialEditavel {
  return {
    localId: crypto.randomUUID(),
    categoria,
    descricao: '',
    unidade: 'un',
    quantidade: 1,
    preco_unitario: null,
  };
}

function criarMaoObraVazia(categoria: string): MaoObraEditavel {
  return {
    localId: crypto.randomUUID(),
    categoria,
    descricao: '',
    unidade: 'serviço',
    quantidade: 1,
    preco_unitario: 0,
  };
}

function sincronizarMateriaisSugeridos(
  catObj: Categoria,
  novosDados: Record<string, unknown>,
  prevMateriais: MaterialEditavel[],
  removidosCat: string[],
): MaterialEditavel[] {
  const gerados = gerarMateriaisSugeridosDaSecao(catObj, novosDados);
  const removidosSet = new Set(removidosCat);
  const geradosMap = new Map(gerados.map((g) => [g.origemKey, g]));

  const daCategoria = prevMateriais.filter((m) => m.categoria === catObj.id);
  const outros = prevMateriais.filter((m) => m.categoria !== catObj.id);

  // Atualiza sugestões existentes (quando NÃO foram editadas manualmente) e remove sugestões limpas
  const atualizados: MaterialEditavel[] = [];
  const chavesPresentes = new Set<string>();

  for (const m of daCategoria) {
    if (m.sugerido && m.sugeridoOrigemKey) {
      const correspondente = geradosMap.get(m.sugeridoOrigemKey);
      if (correspondente) {
        chavesPresentes.add(m.sugeridoOrigemKey);
        if (m.editadoManualmente) {
          atualizados.push(m);
        } else {
          atualizados.push({
            ...m,
            descricao: correspondente.descricao,
            unidade: correspondente.unidade,
            quantidade: correspondente.quantidade,
          });
        }
      } else if (m.editadoManualmente || m.preco_unitario !== null) {
        atualizados.push(m);
      }
      // Se não foi editada e o usuário zerou o campo na etapa 2, remove a sugestão
      continue;
    }
    atualizados.push(m);
  }

  // Adiciona novas sugestões que ainda não existem e não foram excluídas pelo usuário
  const novas: MaterialEditavel[] = [];
  for (const g of gerados) {
    if (chavesPresentes.has(g.origemKey) || removidosSet.has(g.origemKey)) continue;
    novas.push({
      localId: crypto.randomUUID(),
      categoria: catObj.id,
      descricao: g.descricao,
      unidade: g.unidade,
      quantidade: g.quantidade,
      preco_unitario: null,
      sugerido: true,
      sugeridoOrigemKey: g.origemKey,
      editadoManualmente: false,
    });
  }

  let combinados = [...atualizados, ...novas];

  // Se há ao menos um material sugerido ou preenchido, remove a linha totalmente em branco inicial
  const temItemReal = combinados.some(
    (m) => m.sugerido || m.descricao.trim() !== '' || m.preco_unitario !== null,
  );
  if (temItemReal) {
    combinados = combinados.filter(
      (m) => m.sugerido || m.descricao.trim() !== '' || m.preco_unitario !== null,
    );
  } else if (combinados.length === 0) {
    combinados = [criarMaterialVazio(catObj.id)];
  }

  return [...outros, ...combinados];
}

function extrairConfigMaoObraDoBanco(
  catObj: Categoria,
  dadosSecao: Record<string, unknown> | undefined,
  itensMO: ItemOrcamento[],
): ConfigMaoObraSecao {
  const meta =
    dadosSecao && typeof dadosSecao._mao_de_obra === 'object' && dadosSecao._mao_de_obra !== null
      ? (dadosSecao._mao_de_obra as Record<string, unknown>)
      : null;

  if (meta && (meta.modo === 'valor_fechado' || meta.modo === 'por_unidade')) {
    const un: TipoUnidadeMaoObra =
      meta.unidade === 'm2' || meta.unidade === 'ponto' || meta.unidade === 'hora'
        ? meta.unidade
        : 'm2';
    const valRaw = Number(meta.valor_unitario);
    return {
      modo: meta.modo,
      unidade: un,
      valorUnitario:
        meta.valor_unitario !== null &&
        meta.valor_unitario !== undefined &&
        Number.isFinite(valRaw)
          ? valRaw
          : null,
      descricao:
        typeof meta.descricao === 'string' && meta.descricao.trim()
          ? meta.descricao
          : `Mão de obra — ${catObj.nome}`,
    };
  }

  // Compatibilidade com rascunhos/orçamentos antigos sem metadado _mao_de_obra
  if (itensMO.length > 0) {
    const soma = itensMO.reduce(
      (acc, i) => acc + (Number(i.quantidade) || 0) * (Number(i.preco_unitario) || 0),
      0,
    );
    return {
      modo: 'valor_fechado',
      unidade: criarConfigMaoObraInicial(catObj).unidade,
      valorUnitario: soma > 0 ? round2(soma) : null,
      descricao: itensMO[0].descricao || `Mão de obra — ${catObj.nome}`,
    };
  }

  return criarConfigMaoObraInicial(catObj);
}

interface SupabaseErroShape {
  code?: string;
  message?: string;
  details?: string | null;
}

function extrairCamposErro(err: unknown): SupabaseErroShape {
  if (!err || typeof err !== 'object') {
    return {message: typeof err === 'string' ? err : ''};
  }
  const e = err as Record<string, unknown>;
  return {
    code: typeof e.code === 'string' ? e.code : undefined,
    message: typeof e.message === 'string' ? e.message : '',
    details: typeof e.details === 'string' ? e.details : null,
  };
}

function formatarErroSupabase(err: unknown): string {
  const {code, message, details} = extrairCamposErro(err);
  if (message) {
    const sufixo = code ? ` (${code})` : '';
    const extra = details && !message.includes(details) ? ` — ${details}` : '';
    return `${message}${sufixo}${extra}`;
  }
  return 'Erro desconhecido ao salvar no Supabase. Tente novamente.';
}

export function OrcamentoFormView({
  userId,
  perfil,
  categorias,
  formasPagamento = [],
  orcamentosExistentes,
  orcamentoInicialParaDuplicar,
  rascunhoInicial,
  rascunhoInicialTemAlteracoesLocais = false,
  exitControllerRef,
  onLimparDuplicacao,
  onLimparRascunhoInicial,
  onVoltar,
  onIrParaPerfil,
  onRascunhoAtualizado,
  onOrcamentoSalvo,
}: OrcamentoFormViewProps) {
  const categoriasHabilitadas = useMemo(() => {
    const ids = perfil?.categorias_habilitadas || [];
    return categorias.filter((c) => ids.includes(c.id));
  }, [categorias, perfil?.categorias_habilitadas]);

  const apenasUmaCategoria = categoriasHabilitadas.length === 1;

  // Estado do rascunho no banco
  const [rascunhoId, setRascunhoId] = useState<string | null>(null);
  const [rascunhoToken, setRascunhoToken] = useState<string | null>(null);
  const [rascunhoNumero, setRascunhoNumero] = useState<number | null>(null);
  const [pdfPreviewAberto, setPdfPreviewAberto] = useState(false);
  const [secoesSalvas, setSecoesSalvas] = useState<string[]>([]);
  const [secoesSalvasHora, setSecoesSalvasHora] = useState<Record<string, string>>({});
  const [dirtySecoes, setDirtySecoes] = useState<Record<string, boolean>>({});
  const [salvandoSecao, setSalvandoSecao] = useState<Record<string, boolean>>({});
  const [erroSecao, setErroSecao] = useState<Record<string, string>>({});
  const [estadoSalvamento, setEstadoSalvamento] = useState<EstadoSalvamento>('idle');
  const [ultimaHoraSalva, setUltimaHoraSalva] = useState<string | null>(null);
  const [dirtyGlobal, setDirtyGlobal] = useState(false);

  // Estado do formulário
  const [etapa, setEtapa] = useState(1);
  const [categoriaIds, setCategoriaIds] = useState<string[]>(() =>
    categoriasHabilitadas[0] ? [categoriasHabilitadas[0].id] : [],
  );
  const [clienteNome, setClienteNome] = useState('');
  const [clienteTelefone, setClienteTelefone] = useState('');
  const [dadosPorCategoria, setDadosPorCategoria] = useState<
    Record<string, Record<string, unknown>>
  >({});
  const [mostrarPrecosMateriais, setMostrarPrecosMateriais] = useState(true);
  const [percentualEntrada, setPercentualEntrada] = useState<number | null>(null);
  const [condicoesPagamento, setCondicoesPagamento] = useState('');
  const [validadeDias, setValidadeDias] = useState<number>(15);
  const [observacoes, setObservacoes] = useState('');
  const [materiais, setMateriais] = useState<MaterialEditavel[]>(() =>
    categoriasHabilitadas[0] ? [criarMaterialVazio(categoriasHabilitadas[0].id)] : [],
  );
  const [maoDeObra, setMaoDeObra] = useState<MaoObraEditavel[]>(() =>
    categoriasHabilitadas[0] ? [criarMaoObraVazia(categoriasHabilitadas[0].id)] : [],
  );
  const [maoObraConfigs, setMaoObraConfigs] = useState<Record<string, ConfigMaoObraSecao>>(() => {
    const inicial: Record<string, ConfigMaoObraSecao> = {};
    if (categoriasHabilitadas[0]) {
      inicial[categoriasHabilitadas[0].id] = criarConfigMaoObraInicial(categoriasHabilitadas[0]);
    }
    return inicial;
  });
  const [sugeridosRemovidos, setSugeridosRemovidos] = useState<Record<string, string[]>>({});

  // Controles de UI
  const [inicializado, setInicializado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [confirmandoEnvio, setConfirmandoEnvio] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [erroClienteCampo, setErroClienteCampo] = useState<'nome' | 'telefone' | null>(null);
  const [campoErroSecao, setCampoErroSecao] = useState<ErroCampoSecao | null>(null);
  const [duplicarMenuAberto, setDuplicarMenuAberto] = useState(false);

  // Confirmação de saída com alterações não salvas
  const [modalSaidaAberto, setModalSaidaAberto] = useState(false);
  const [salvandoParaSair, setSalvandoParaSair] = useState(false);
  const pendingExitActionRef = useRef<(() => void) | null>(null);

  // Confirmação e Desfazer ao remover seção
  const [secaoConfirmarRemocao, setSecaoConfirmarRemocao] = useState<{
    catId: string;
    nome: string;
  } | null>(null);
  const [secaoRemovidaUndo, setSecaoRemovidaUndo] = useState<SecaoRemovidaUndo | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  // Fila sequencial para evitar race conditions em gravações paralelas no Supabase
  const saveChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const autosaveTimerRef = useRef<number | null>(null);
  const latestRef = useRef({
    rascunhoId,
    rascunhoToken,
    rascunhoNumero,
    secoesSalvas,
    secoesSalvasHora,
    etapa,
    categoriaIds,
    clienteNome,
    clienteTelefone,
    dadosPorCategoria,
    materiais,
    maoDeObra,
    maoObraConfigs,
    sugeridosRemovidos,
    mostrarPrecosMateriais,
    percentualEntrada,
    condicoesPagamento,
    validadeDias,
    observacoes,
    dirtyGlobal,
    dirtySecoes,
    enviando,
    inicializado,
    categoriasHabilitadas,
  });

  useEffect(() => {
    latestRef.current = {
      rascunhoId,
      rascunhoToken,
      rascunhoNumero,
      secoesSalvas,
      secoesSalvasHora,
      etapa,
      categoriaIds,
      clienteNome,
      clienteTelefone,
      dadosPorCategoria,
      materiais,
      maoDeObra,
      maoObraConfigs,
      sugeridosRemovidos,
      mostrarPrecosMateriais,
      percentualEntrada,
      condicoesPagamento,
      validadeDias,
      observacoes,
      dirtyGlobal,
      dirtySecoes,
      enviando,
      inicializado,
      categoriasHabilitadas,
    };
  }, [
    rascunhoId,
    rascunhoToken,
    rascunhoNumero,
    secoesSalvas,
    secoesSalvasHora,
    etapa,
    categoriaIds,
    clienteNome,
    clienteTelefone,
    dadosPorCategoria,
    materiais,
    maoDeObra,
    maoObraConfigs,
    sugeridosRemovidos,
    mostrarPrecosMateriais,
    percentualEntrada,
    condicoesPagamento,
    validadeDias,
    observacoes,
    dirtyGlobal,
    dirtySecoes,
    enviando,
    inicializado,
    categoriasHabilitadas,
  ]);

  const enfileirarEscrita = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const proximo = saveChainRef.current.then(fn, fn);
    saveChainRef.current = proximo.catch(() => undefined);
    return proximo;
  }, []);

  const marcarAlterado = useCallback((catId?: string) => {
    setDirtyGlobal(true);
    setEstadoSalvamento((prev) => (prev === 'saving' ? prev : 'unsaved'));
    if (catId) {
      setDirtySecoes((prev) => (prev[catId] ? prev : {...prev, [catId]: true}));
    }
  }, []);

  const garantirEstruturaCategoria = (
    catId: string,
    estadoDados: Record<string, Record<string, unknown>>,
    estadoMats: MaterialEditavel[],
    estadoServs: MaoObraEditavel[],
  ) => {
    const cat = categoriasHabilitadas.find((c) => c.id === catId);
    const campos = cat ? normalizarCamposJson(cat.campos) : [];
    const nextDados = {...estadoDados};
    if (!nextDados[catId]) {
      nextDados[catId] = criarEstadoInicialDadosCategoria(campos);
    }
    const nextMats = estadoMats.some((m) => m.categoria === catId)
      ? estadoMats
      : [...estadoMats, criarMaterialVazio(catId)];
    const nextServs = estadoServs.some((s) => s.categoria === catId)
      ? estadoServs
      : [...estadoServs, criarMaoObraVazia(catId)];
    return {nextDados, nextMats, nextServs};
  };

  const aplicarDadosDeOrcamento = useCallback(
    (
      base: Orcamento,
      iniciarNaEtapa = 1,
      preservarComoRascunho = false,
      temAlteracoesLocais = false,
    ) => {
      const itens = base.itens_orcamento || [];
      const idsOriginais = extrairIdsCategoriasDoOrcamento(
        base.categoria,
        base.dados_categoria,
        itens,
        categorias,
      );
      const validIds = idsOriginais.filter((id) =>
        categoriasHabilitadas.some((c) => c.id === id),
      );
      const finaisIds =
        validIds.length > 0
          ? validIds
          : categoriasHabilitadas[0]
            ? [categoriasHabilitadas[0].id]
            : [];

      const dadosExtraidos = extrairDadosPorCategoria(
        base.dados_categoria,
        base.categoria,
        categorias.map((c) => c.id),
      );

      const nextDados: Record<string, Record<string, unknown>> = {};
      for (const id of finaisIds) {
        const catObj = categoriasHabilitadas.find((c) => c.id === id);
        const campos = catObj ? normalizarCamposJson(catObj.campos) : [];
        nextDados[id] = dadosExtraidos[id]
          ? {...dadosExtraidos[id]}
          : criarEstadoInicialDadosCategoria(campos);
      }

      const defaultCat = finaisIds[0] || '';
      const nextRemovidos: Record<string, string[]> = {};
      const nextConfigsMO: Record<string, ConfigMaoObraSecao> = {};

      for (const id of finaisIds) {
        const rawSecao = nextDados[id];
        if (rawSecao && Array.isArray(rawSecao._sugeridos_removidos)) {
          nextRemovidos[id] = rawSecao._sugeridos_removidos.map((k) => String(k));
        }
        const catObj = categoriasHabilitadas.find((c) => c.id === id);
        if (catObj) {
          const itensMOCat = itens.filter(
            (i) => i.tipo === 'mao_de_obra' && (i.categoria || defaultCat) === id,
          );
          nextConfigsMO[id] = extrairConfigMaoObraDoBanco(catObj, rawSecao, itensMOCat);
        }
      }

      const mats: MaterialEditavel[] = itens
        .filter((i) => i.tipo === 'material')
        .map((i) => {
          const catItem =
            i.categoria && finaisIds.includes(i.categoria) ? i.categoria : defaultCat;
          const rawSecao = nextDados[catItem];
          const metaSugeridos = Array.isArray(rawSecao?._materiais_sugeridos)
            ? (rawSecao._materiais_sugeridos as Array<Record<string, unknown>>)
            : [];
          const matchMeta = metaSugeridos.find(
            (ms) =>
              typeof ms.descricao === 'string' &&
              ms.descricao.trim().toLowerCase() === i.descricao.trim().toLowerCase(),
          );
          return {
            localId: crypto.randomUUID(),
            categoria: catItem,
            descricao: i.descricao,
            unidade: i.unidade || 'un',
            quantidade: Number(i.quantidade) || 1,
            preco_unitario:
              i.preco_unitario === null || i.preco_unitario === undefined
                ? null
                : Number(i.preco_unitario),
            sugerido: Boolean(matchMeta),
            sugeridoOrigemKey:
              typeof matchMeta?.origemKey === 'string' ? matchMeta.origemKey : undefined,
            editadoManualmente: Boolean(matchMeta?.editadoManualmente),
          };
        });

      const servs: MaoObraEditavel[] = itens
        .filter((i) => i.tipo === 'mao_de_obra')
        .map((i) => {
          const catItem =
            i.categoria && finaisIds.includes(i.categoria) ? i.categoria : defaultCat;
          return {
            localId: crypto.randomUUID(),
            categoria: catItem,
            descricao: i.descricao,
            unidade: i.unidade || 'serviço',
            quantidade: Number(i.quantidade) || 1,
            preco_unitario: Number(i.preco_unitario) || 0,
          };
        });

      let filledMats = mats;
      let filledServs = servs;
      for (const id of finaisIds) {
        if (!filledMats.some((m) => m.categoria === id)) {
          filledMats = [...filledMats, criarMaterialVazio(id)];
        }
        if (!filledServs.some((s) => s.categoria === id)) {
          filledServs = [...filledServs, criarMaoObraVazia(id)];
        }
      }

      setEtapa(Math.min(4, Math.max(1, iniciarNaEtapa)));
      setCategoriaIds(finaisIds);
      setClienteNome(base.cliente_nome || '');
      setClienteTelefone(base.cliente_telefone || '');
      setDadosPorCategoria(nextDados);
      setMaoObraConfigs(nextConfigsMO);
      setSugeridosRemovidos(nextRemovidos);
      setMostrarPrecosMateriais(base.mostrar_precos_materiais !== false);
      setPercentualEntrada(
        typeof base.entrada_percentual === 'number' && base.entrada_percentual > 0
          ? base.entrada_percentual
          : null,
      );
      setCondicoesPagamento(base.condicoes_pagamento || '');
      setValidadeDias(
        typeof base.validade_dias === 'number' && base.validade_dias > 0
          ? base.validade_dias
          : 15,
      );
      setObservacoes(base.observacoes || '');
      setMateriais(filledMats);
      setMaoDeObra(filledServs);
      setDuplicarMenuAberto(false);
      setErro(null);
      setErroClienteCampo(null);
      setCampoErroSecao(null);

      if (preservarComoRascunho) {
        const salvas = Array.isArray(base.secoes_salvas)
          ? base.secoes_salvas.filter((id) => finaisIds.includes(id))
          : [];
        const dt = base.atualizado_em ? new Date(base.atualizado_em) : new Date();
        const hora = !Number.isNaN(dt.getTime()) ? formatHoraHHMM(dt) : formatHoraHHMM();
        const horasMap: Record<string, string> = {};
        for (const id of salvas) {
          horasMap[id] = hora;
        }
        setRascunhoId(base.id ? base.id : null);
        setRascunhoToken(base.token_publico ? base.token_publico : null);
        setRascunhoNumero(typeof base.numero === 'number' ? base.numero : null);
        setSecoesSalvas(salvas);
        setSecoesSalvasHora(horasMap);
        setErroSecao({});
        setDirtySecoes({});
        setDirtyGlobal(temAlteracoesLocais);
        setEstadoSalvamento(temAlteracoesLocais ? 'unsaved' : 'saved');
        setUltimaHoraSalva(hora);
      } else {
        setRascunhoId(null);
        setRascunhoToken(null);
        setRascunhoNumero(null);
        setSecoesSalvas([]);
        setSecoesSalvasHora({});
        setDirtySecoes({});
        setDirtyGlobal(true);
        setEstadoSalvamento('unsaved');
        setUltimaHoraSalva(null);
      }
    },
    [categorias, categoriasHabilitadas],
  );

  // Inicialização: retoma rascunho do Supabase OU duplica orçamento existente
  useEffect(() => {
    if (rascunhoInicial) {
      const etapaSalva =
        typeof rascunhoInicial.etapa_atual === 'number' && rascunhoInicial.etapa_atual >= 1
          ? rascunhoInicial.etapa_atual
          : 2;
      aplicarDadosDeOrcamento(
        rascunhoInicial,
        etapaSalva,
        true,
        rascunhoInicialTemAlteracoesLocais,
      );
      onLimparRascunhoInicial();
      setInicializado(true);
      return;
    }

    if (orcamentoInicialParaDuplicar) {
      aplicarDadosDeOrcamento(orcamentoInicialParaDuplicar, 1, false);
      onLimparDuplicacao();
      setInicializado(true);
      return;
    }

    setInicializado(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rascunhoInicial, orcamentoInicialParaDuplicar]);

  // Mantém seleção sincronizada com categorias habilitadas do perfil
  useEffect(() => {
    if (categoriasHabilitadas.length === 0) {
      setCategoriaIds([]);
      return;
    }
    if (apenasUmaCategoria) {
      const unicaId = categoriasHabilitadas[0].id;
      if (categoriaIds.length !== 1 || categoriaIds[0] !== unicaId) {
        setCategoriaIds([unicaId]);
      }
      return;
    }
    const validos = categoriaIds.filter((id) =>
      categoriasHabilitadas.some((c) => c.id === id),
    );
    if (validos.length === 0) {
      setCategoriaIds([categoriasHabilitadas[0].id]);
    } else if (validos.length !== categoriaIds.length) {
      setCategoriaIds(validos);
    }
  }, [categoriasHabilitadas, apenasUmaCategoria, categoriaIds]);

  const categoriasSelecionadas = useMemo(
    () =>
      categoriaIds
        .map((id) => categoriasHabilitadas.find((c) => c.id === id))
        .filter((c): c is Categoria => Boolean(c)),
    [categoriaIds, categoriasHabilitadas],
  );

  // Garante campos padrão e ao menos 1 linha de mão de obra/material por categoria selecionada
  useEffect(() => {
    if (!inicializado || categoriasSelecionadas.length === 0) return;

    let alterouDados = false;
    const nextDados = {...dadosPorCategoria};
    let nextMats = materiais;
    let nextServs = maoDeObra;
    let alterouMats = false;
    let alterouServs = false;

    let alterouConfigsMO = false;
    const nextConfigsMO = {...maoObraConfigs};

    for (const cat of categoriasSelecionadas) {
      if (!nextDados[cat.id]) {
        const campos = normalizarCamposJson(cat.campos);
        nextDados[cat.id] = criarEstadoInicialDadosCategoria(campos);
        alterouDados = true;
      }
      if (!nextMats.some((m) => m.categoria === cat.id)) {
        nextMats = [...nextMats, criarMaterialVazio(cat.id)];
        alterouMats = true;
      }
      if (!nextServs.some((s) => s.categoria === cat.id)) {
        nextServs = [...nextServs, criarMaoObraVazia(cat.id)];
        alterouServs = true;
      }
      if (!nextConfigsMO[cat.id]) {
        nextConfigsMO[cat.id] = criarConfigMaoObraInicial(cat);
        alterouConfigsMO = true;
      }
    }

    if (alterouDados) setDadosPorCategoria(nextDados);
    if (alterouMats) setMateriais(nextMats);
    if (alterouServs) setMaoDeObra(nextServs);
    if (alterouConfigsMO) setMaoObraConfigs(nextConfigsMO);
  }, [inicializado, categoriasSelecionadas, dadosPorCategoria, materiais, maoDeObra, maoObraConfigs]);

  // Cálculos por categoria (soma exata; arredonda para 2 casas apenas na exibição/gravação)
  const resumosPorCategoria = useMemo(() => {
    return categoriasSelecionadas.map((cat) => {
      const matsCat = materiais.filter((m) => m.categoria === cat.id);
      const servsCat = maoDeObra.filter((s) => s.categoria === cat.id);

      let materiaisComPreco = 0;
      let materiaisSemPreco = 0;
      const somaMateriaisExata = matsCat.reduce((acc, item) => {
        if (item.preco_unitario === null || item.preco_unitario === undefined) {
          if (item.descricao.trim() !== '') {
            materiaisSemPreco += 1;
          }
          return acc;
        }
        if (item.descricao.trim() !== '' || item.preco_unitario > 0) {
          materiaisComPreco += 1;
        }
        return acc + (Number(item.quantidade) || 0) * item.preco_unitario;
      }, 0);

      const medidas = extrairMedidasDaSecao(cat, dadosPorCategoria[cat.id] || {});
      const configMO = maoObraConfigs[cat.id] || criarConfigMaoObraInicial(cat);
      const calcMO = calcularMaoObraSecao(configMO, medidas);
      const somaMaoObraExata = calcMO.total;

      // Para exibição do subtotal de materiais, conta também se há algum material com preço preenchido
      const qtdComPrecoQualquer = matsCat.filter(
        (m) => m.preco_unitario !== null && m.preco_unitario !== undefined,
      ).length;
      const qtdSemPrecoQualquer = matsCat.filter(
        (m) =>
          m.descricao.trim() !== '' &&
          (m.preco_unitario === null || m.preco_unitario === undefined),
      ).length;

      return {
        categoria: cat,
        materiais: matsCat,
        maoDeObra: servsCat,
        medidas,
        configMO,
        calcMO,
        materiaisPreenchidos: matsCat.filter((m) => m.descricao.trim() !== ''),
        maoDeObraPreenchida:
          calcMO.total > 0 || (configMO.valorUnitario !== null && configMO.valorUnitario > 0)
            ? [
                {
                  localId: `mo-${cat.id}`,
                  categoria: cat.id,
                  descricao: configMO.descricao.trim() || `Mão de obra — ${cat.nome}`,
                  unidade: 'serviço',
                  quantidade: 1,
                  preco_unitario: calcMO.total,
                },
              ]
            : [],
        somaMateriaisExata,
        somaMaoObraExata,
        subtotalMateriais: round2(somaMateriaisExata),
        subtotalMaoObra: round2(somaMaoObraExata),
        subtotalTotal: round2(somaMateriaisExata + somaMaoObraExata),
        materiaisComPreco: Math.max(materiaisComPreco, qtdComPrecoQualquer),
        materiaisSemPreco: Math.max(materiaisSemPreco, qtdSemPrecoQualquer),
        camposResumo: formatarDadosCategoriaParaExibicao(dadosPorCategoria[cat.id] || {}, cat),
      };
    });
  }, [categoriasSelecionadas, materiais, maoDeObra, maoObraConfigs, dadosPorCategoria]);

  const somaTotalMateriaisExata = useMemo(
    () => resumosPorCategoria.reduce((acc, r) => acc + r.somaMateriaisExata, 0),
    [resumosPorCategoria],
  );

  const somaTotalMaoObraExata = useMemo(
    () => resumosPorCategoria.reduce((acc, r) => acc + r.somaMaoObraExata, 0),
    [resumosPorCategoria],
  );

  const totalMateriaisComPreco = useMemo(
    () => resumosPorCategoria.reduce((acc, r) => acc + r.materiaisComPreco, 0),
    [resumosPorCategoria],
  );

  const totalMateriaisSemPreco = useMemo(
    () => resumosPorCategoria.reduce((acc, r) => acc + r.materiaisSemPreco, 0),
    [resumosPorCategoria],
  );

  const totalMateriais = round2(somaTotalMateriaisExata);
  const totalMaoObra = round2(somaTotalMaoObraExata);
  const valorTotal = round2(somaTotalMateriaisExata + somaTotalMaoObraExata);

  // Calcula payload a partir de latestRef para evitar stale closures
  const montarDadosSnapshot = useCallback(() => {
    const s = latestRef.current;
    const catIds = s.categoriaIds;
    const dadosAgrupados: Record<string, Record<string, unknown>> = {};
    let somaMO = 0;

    for (const id of catIds) {
      const catObj = s.categoriasHabilitadas.find((c) => c.id === id);
      const baseDados = s.dadosPorCategoria[id] ? {...s.dadosPorCategoria[id]} : {};
      const removidosCat = s.sugeridosRemovidos[id];
      if (Array.isArray(removidosCat) && removidosCat.length > 0) {
        baseDados._sugeridos_removidos = removidosCat;
      } else {
        delete baseDados._sugeridos_removidos;
      }
      const sugeridosMeta = s.materiais
        .filter((m) => m.categoria === id && m.sugerido && m.sugeridoOrigemKey && m.descricao.trim())
        .map((m) => ({
          origemKey: m.sugeridoOrigemKey,
          descricao: m.descricao.trim(),
          editadoManualmente: Boolean(m.editadoManualmente),
        }));
      if (sugeridosMeta.length > 0) {
        baseDados._materiais_sugeridos = sugeridosMeta;
      } else {
        delete baseDados._materiais_sugeridos;
      }
      if (catObj) {
        const medidas = extrairMedidasDaSecao(catObj, baseDados);
        const configMO = s.maoObraConfigs[id] || criarConfigMaoObraInicial(catObj);
        const calcMO = calcularMaoObraSecao(configMO, medidas);
        somaMO += calcMO.total;
        baseDados._mao_de_obra = {
          modo: configMO.modo,
          unidade: configMO.unidade,
          valor_unitario:
            configMO.valorUnitario !== null && Number.isFinite(Number(configMO.valorUnitario))
              ? Number(configMO.valorUnitario)
              : 0,
          medida: calcMO.medidaUsada,
          descricao: configMO.descricao.trim() || `Mão de obra — ${catObj.nome}`,
        };
      }
      dadosAgrupados[id] = baseDados;
    }

    const somaMat = s.materiais
      .filter((m) => catIds.includes(m.categoria))
      .reduce((acc, item) => {
        if (item.preco_unitario === null || item.preco_unitario === undefined) return acc;
        return acc + (Number(item.quantidade) || 0) * item.preco_unitario;
      }, 0);
    const totalMat = Number.isFinite(somaMat) ? round2(somaMat) : 0;
    const totalMO = Number.isFinite(somaMO) ? round2(somaMO) : 0;
    const totalGeral = Number.isFinite(somaMat + somaMO) ? round2(somaMat + somaMO) : 0;

    const pctEntradaValido =
      s.percentualEntrada !== null && Number.isFinite(s.percentualEntrada)
        ? Math.min(100, Math.max(0, round2(s.percentualEntrada)))
        : 0;
    const validadeFinal =
      Number.isFinite(s.validadeDias) && s.validadeDias >= 1 ? Math.round(s.validadeDias) : 15;

    return {
      s,
      dadosAgrupados,
      totalMat,
      totalMO,
      totalGeral,
      pctEntradaValido,
      validadeFinal,
    };
  }, []);

  const persistirCopiaLocal = useCallback(
    (overrides?: {
      rascunhoId?: string | null;
      rascunhoToken?: string | null;
      rascunhoNumero?: number | null;
      secoesSalvas?: string[];
      secoesSalvasHora?: Record<string, string>;
      etapa?: number;
      updatedAtIso?: string;
      forcar?: boolean;
    }) => {
      const snap = montarDadosSnapshot();
      const {s, dadosAgrupados, totalMat, totalMO, totalGeral, pctEntradaValido, validadeFinal} =
        snap;
      const snapshot: LocalDraftSnapshot = {
        version: 1,
        userId,
        rascunhoId: overrides?.rascunhoId !== undefined ? overrides.rascunhoId : s.rascunhoId,
        rascunhoToken:
          overrides?.rascunhoToken !== undefined ? overrides.rascunhoToken : s.rascunhoToken,
        rascunhoNumero:
          overrides?.rascunhoNumero !== undefined ? overrides.rascunhoNumero : s.rascunhoNumero,
        etapa: overrides?.etapa !== undefined ? overrides.etapa : s.etapa,
        categoriaIds: s.categoriaIds,
        clienteNome: s.clienteNome,
        clienteTelefone: s.clienteTelefone,
        dadosPorCategoria: dadosAgrupados,
        materiais: s.materiais.map((m) => ({
          categoria: m.categoria,
          tipo: 'material' as const,
          descricao: m.descricao,
          unidade: m.unidade,
          quantidade: m.quantidade,
          preco_unitario: m.preco_unitario,
          sugerido: m.sugerido,
          sugeridoOrigemKey: m.sugeridoOrigemKey,
          editadoManualmente: m.editadoManualmente,
        })),
        maoDeObra: s.maoDeObra.map((serv) => ({
          categoria: serv.categoria,
          tipo: 'mao_de_obra' as const,
          descricao: serv.descricao,
          unidade: serv.unidade,
          quantidade: serv.quantidade,
          preco_unitario: serv.preco_unitario,
        })),
        sugeridosRemovidos: s.sugeridosRemovidos,
        mostrarPrecosMateriais: s.mostrarPrecosMateriais,
        percentualEntrada: pctEntradaValido > 0 ? pctEntradaValido : null,
        condicoesPagamento: s.condicoesPagamento,
        validadeDias: validadeFinal,
        observacoes: s.observacoes,
        secoesSalvas:
          overrides?.secoesSalvas !== undefined ? overrides.secoesSalvas : s.secoesSalvas,
        secoesSalvasHora:
          overrides?.secoesSalvasHora !== undefined
            ? overrides.secoesSalvasHora
            : s.secoesSalvasHora,
        totalMateriais: totalMat,
        totalMaoDeObra: totalMO,
        total: totalGeral,
        updatedAtIso: overrides?.updatedAtIso || new Date().toISOString(),
      };
      if (overrides?.forcar || temConteudoRelevanteRascunhoLocal(snapshot)) {
        salvarRascunhoLocal(snapshot);
      }
      return snapshot;
    },
    [montarDadosSnapshot, userId],
  );

  const construirItensParaCategoria = useCallback(
    (orcId: string, catId: string, mats: MaterialEditavel[], _servs?: MaoObraEditavel[]) => {
      const itens: Omit<ItemOrcamento, 'id'>[] = [];
      const s = latestRef.current;

      for (const m of mats) {
        if (m.categoria !== catId || !m.descricao.trim()) continue;
        const qtd = Math.max(0, Number(m.quantidade) || 0);
        const preco =
          m.preco_unitario === null || m.preco_unitario === undefined
            ? null
            : Math.max(0, Number(m.preco_unitario));
        itens.push({
          orcamento_id: orcId,
          categoria: catId,
          tipo: 'material',
          descricao: m.descricao.trim(),
          unidade: m.unidade.trim() || 'un',
          quantidade: qtd,
          preco_unitario: preco,
        });
      }

      // Mão de obra gravada sempre com tipo "mao_de_obra", quantidade 1 e preco_unitario = total calculado
      const catObj = s.categoriasHabilitadas.find((c) => c.id === catId);
      if (catObj) {
        const configMO = s.maoObraConfigs[catId] || criarConfigMaoObraInicial(catObj);
        const medidas = extrairMedidasDaSecao(catObj, s.dadosPorCategoria[catId] || {});
        const calcMO = calcularMaoObraSecao(configMO, medidas);
        if (calcMO.total > 0 || (configMO.valorUnitario !== null && configMO.valorUnitario > 0)) {
          itens.push({
            orcamento_id: orcId,
            categoria: catId,
            tipo: 'mao_de_obra',
            descricao: configMO.descricao.trim() || `Mão de obra — ${catObj.nome}`,
            unidade: 'serviço',
            quantidade: 1,
            preco_unitario: calcMO.total,
          });
        }
      }

      return itens;
    },
    [],
  );

  // Salva rascunho completo (cria se ainda não existir) + todos os itens
  const salvarRascunhoCompleto = useCallback(
    async (opcoes?: {
      etapaAlvo?: number;
      novoStatus?: 'rascunho' | 'pendente';
      silencioso?: boolean;
      adicionarSecoesSalvas?: string[];
    }): Promise<{orcamento: Orcamento; itens: ItemOrcamento[]} | null> => {
      return enfileirarEscrita(async () => {
        const snap = montarDadosSnapshot();
        const {s, dadosAgrupados, totalMat, totalMO, totalGeral, pctEntradaValido, validadeFinal} =
          snap;

        if (s.categoriaIds.length === 0) return null;

        setEstadoSalvamento('saving');
        const supabase = getSupabase();
        const etapaPersistida = opcoes?.etapaAlvo ?? s.etapa;
        const statusFinal = opcoes?.novoStatus ?? 'rascunho';

        const secoesSet = new Set(
          s.secoesSalvas.filter((id) => s.categoriaIds.includes(id)),
        );
        if (opcoes?.adicionarSecoesSalvas) {
          for (const id of opcoes.adicionarSecoesSalvas) {
            if (s.categoriaIds.includes(id)) secoesSet.add(id);
          }
        }
        const secoesArray = Array.from(secoesSet);

        try {
          let orcData: Orcamento | null = null;
          const jaExistiaRascunho = Boolean(s.rascunhoId);
          const condicoesLimpa = s.condicoesPagamento.trim();
          const observacoesLimpa = s.observacoes.trim();

          const payloadBase: Record<string, unknown> = {
            categoria: s.categoriaIds[0],
            cliente_nome: s.clienteNome.trim() || 'Rascunho sem nome',
            cliente_telefone: s.clienteTelefone.trim() || '',
            status: statusFinal,
            etapa_atual: Number.isFinite(etapaPersistida) ? etapaPersistida : 1,
            secoes_salvas: secoesArray,
            dados_categoria: dadosAgrupados,
            mostrar_precos_materiais: s.mostrarPrecosMateriais,
            entrada_percentual: Number.isFinite(pctEntradaValido) ? pctEntradaValido : 0,
            validade_dias: Number.isFinite(validadeFinal) && validadeFinal >= 1 ? validadeFinal : 15,
            total_materiais: Number.isFinite(totalMat) ? totalMat : 0,
            total_mao_de_obra: Number.isFinite(totalMO) ? totalMO : 0,
            total: Number.isFinite(totalGeral) ? totalGeral : 0,
          };
          if (condicoesLimpa) payloadBase.condicoes_pagamento = condicoesLimpa;
          if (observacoesLimpa) payloadBase.observacoes = observacoesLimpa;

          if (!s.rascunhoId) {
            const novoToken = s.rascunhoToken || generatePublicToken();
            const {data, error: insertError} = await supabase
              .from('orcamentos')
              .insert({
                ...payloadBase,
                profissional_id: userId,
                token_publico: novoToken,
                pagamento_status: 'pendente',
              })
              .select()
              .single();

            if (insertError) throw insertError;

            orcData = data as Orcamento;
            const numCriado = typeof orcData.numero === 'number' ? orcData.numero : null;
            setRascunhoId(orcData.id);
            setRascunhoToken(orcData.token_publico);
            setRascunhoNumero(numCriado);
            latestRef.current.rascunhoId = orcData.id;
            latestRef.current.rascunhoToken = orcData.token_publico;
            latestRef.current.rascunhoNumero = numCriado;
          } else {
            const {data, error: updateError} = await supabase
              .from('orcamentos')
              .update(payloadBase)
              .eq('id', s.rascunhoId)
              .select()
              .single();

            if (updateError) throw updateError;

            orcData = data as Orcamento;
          }

          // Sincroniza itens de todas as categorias ativas (remove órfãos ao atualizar)
          const todosItens: Omit<ItemOrcamento, 'id'>[] = [];
          for (const catId of s.categoriaIds) {
            todosItens.push(
              ...construirItensParaCategoria(orcData.id, catId, s.materiais, s.maoDeObra),
            );
          }

          if (jaExistiaRascunho) {
            const {error: deleteErr} = await supabase
              .from('itens_orcamento')
              .delete()
              .eq('orcamento_id', orcData.id);
            if (deleteErr) throw deleteErr;
          }

          let itensSalvos: ItemOrcamento[] = [];
          if (todosItens.length > 0) {
            const payloadItens = todosItens.map((item) => {
              const row: Record<string, unknown> = {
                orcamento_id: item.orcamento_id,
                categoria: item.categoria,
                tipo: item.tipo,
                descricao: item.descricao,
                unidade: item.unidade,
                quantidade: Number.isFinite(Number(item.quantidade)) ? Number(item.quantidade) : 0,
              };
              if (item.tipo === 'mao_de_obra') {
                const preco = Number.isFinite(Number(item.preco_unitario))
                  ? Number(item.preco_unitario)
                  : 0;
                row.preco_unitario = preco;
              } else if (
                item.preco_unitario !== null &&
                item.preco_unitario !== undefined &&
                Number.isFinite(Number(item.preco_unitario))
              ) {
                const preco = Number(item.preco_unitario);
                row.preco_unitario = preco;
              }
              return row;
            });

            const {data: inserted, error: itensErr} = await supabase
              .from('itens_orcamento')
              .insert(payloadItens)
              .select();
            if (itensErr) throw itensErr;
            itensSalvos = (inserted || []) as ItemOrcamento[];
          }

          const hora = formatHoraHHMM();
          const orcCompleto: Orcamento = {
            ...orcData,
            total_materiais: totalMat,
            total_mao_de_obra: totalMO,
            total: totalGeral,
            itens_orcamento: itensSalvos,
          };

          const nextHorasMap = {...s.secoesSalvasHora};
          if (opcoes?.adicionarSecoesSalvas) {
            for (const id of opcoes.adicionarSecoesSalvas) {
              nextHorasMap[id] = hora;
            }
            setSecoesSalvasHora(nextHorasMap);
          }
          setSecoesSalvas(secoesArray);
          setDirtyGlobal(false);
          setDirtySecoes({});
          setUltimaHoraSalva(hora);
          setEstadoSalvamento('saved');

          if (statusFinal === 'pendente') {
            // Somente limpa o rascunho local quando o envio ao cliente concluir com sucesso
            limparRascunhoLocal(userId);
          } else {
            persistirCopiaLocal({
              rascunhoId: orcData.id,
              rascunhoToken: orcData.token_publico,
              rascunhoNumero: typeof orcData.numero === 'number' ? orcData.numero : s.rascunhoNumero,
              secoesSalvas: secoesArray,
              secoesSalvasHora: nextHorasMap,
              etapa: etapaPersistida,
              updatedAtIso: orcData.atualizado_em || new Date().toISOString(),
              forcar: true,
            });
            onRascunhoAtualizado(orcCompleto);
          }

          return {orcamento: orcCompleto, itens: itensSalvos};
        } catch (err) {
          console.error('[OrçaObra] Falha ao salvar rascunho no Supabase:', err);
          setEstadoSalvamento('error');
          persistirCopiaLocal();
          if (!opcoes?.silencioso) {
            setErro(formatarErroSupabase(err));
          }
          return null;
        }
      });
    },
    [
      enfileirarEscrita,
      montarDadosSnapshot,
      construirItensParaCategoria,
      persistirCopiaLocal,
      userId,
      onRascunhoAtualizado,
    ],
  );

  // Salva uma seção específica, confirma relendo do banco e só então exibe "Seção salva"
  const salvarSecao = useCallback(
    async (catId: string) => {
      setErro(null);
      setErroSecao((prev) => {
        if (!prev[catId]) return prev;
        const next = {...prev};
        delete next[catId];
        return next;
      });
      setSalvandoSecao((prev) => ({...prev, [catId]: true}));

      // Garante cópia local atualizada antes de enviar ao Supabase
      persistirCopiaLocal({forcar: true});

      try {
        await enfileirarEscrita(async () => {
          const snap = montarDadosSnapshot();
          const {
            s,
            dadosAgrupados,
            totalMat,
            totalMO,
            totalGeral,
            pctEntradaValido,
            validadeFinal,
          } = snap;

          setEstadoSalvamento('saving');
          const supabase = getSupabase();

          const secoesSet = new Set(
            s.secoesSalvas.filter((id) => s.categoriaIds.includes(id)),
          );
          secoesSet.add(catId);
          const secoesArray = Array.from(secoesSet);

          const condicoesLimpa = s.condicoesPagamento.trim();
          const observacoesLimpa = s.observacoes.trim();
          const payloadSecao: Record<string, unknown> = {
            categoria: s.categoriaIds[0],
            cliente_nome: s.clienteNome.trim() || 'Rascunho sem nome',
            cliente_telefone: s.clienteTelefone.trim() || '',
            etapa_atual: Number.isFinite(s.etapa) ? s.etapa : 1,
            secoes_salvas: secoesArray,
            dados_categoria: dadosAgrupados,
            mostrar_precos_materiais: s.mostrarPrecosMateriais,
            entrada_percentual: Number.isFinite(pctEntradaValido) ? pctEntradaValido : 0,
            validade_dias: Number.isFinite(validadeFinal) && validadeFinal >= 1 ? validadeFinal : 15,
            total_materiais: Number.isFinite(totalMat) ? totalMat : 0,
            total_mao_de_obra: Number.isFinite(totalMO) ? totalMO : 0,
            total: Number.isFinite(totalGeral) ? totalGeral : 0,
          };
          if (condicoesLimpa) payloadSecao.condicoes_pagamento = condicoesLimpa;
          if (observacoesLimpa) payloadSecao.observacoes = observacoesLimpa;

          let orcData: Orcamento | null = null;
          if (!s.rascunhoId) {
            const novoToken = s.rascunhoToken || generatePublicToken();
            const {data: insertedOrc, error: insertErr} = await supabase
              .from('orcamentos')
              .insert({
                ...payloadSecao,
                status: 'rascunho',
                profissional_id: userId,
                token_publico: novoToken,
                pagamento_status: 'pendente',
              })
              .select()
              .single();
            if (insertErr) throw insertErr;
            orcData = insertedOrc as Orcamento;
            const numCriado = typeof orcData.numero === 'number' ? orcData.numero : null;
            setRascunhoId(orcData.id);
            setRascunhoToken(orcData.token_publico);
            setRascunhoNumero(numCriado);
            latestRef.current.rascunhoId = orcData.id;
            latestRef.current.rascunhoToken = orcData.token_publico;
            latestRef.current.rascunhoNumero = numCriado;
          } else {
            const {data: updatedOrc, error: updateErr} = await supabase
              .from('orcamentos')
              .update(payloadSecao)
              .eq('id', s.rascunhoId)
              .select()
              .single();
            if (updateErr) throw updateErr;
            orcData = updatedOrc as Orcamento;
          }

          const targetOrcId = orcData.id;

          // Atualiza somente os itens desta categoria no banco
          const {error: deleteErr} = await supabase
            .from('itens_orcamento')
            .delete()
            .eq('orcamento_id', targetOrcId)
            .eq('categoria', catId);
          if (deleteErr) throw deleteErr;

          const itensCat = construirItensParaCategoria(
            targetOrcId,
            catId,
            s.materiais,
            s.maoDeObra,
          );
          if (itensCat.length > 0) {
            const payloadItensCat = itensCat.map((item) => {
              const row: Record<string, unknown> = {
                orcamento_id: item.orcamento_id,
                categoria: item.categoria,
                tipo: item.tipo,
                descricao: item.descricao,
                unidade: item.unidade,
                quantidade: Number.isFinite(Number(item.quantidade)) ? Number(item.quantidade) : 0,
              };
              if (item.tipo === 'mao_de_obra') {
                const preco = Number.isFinite(Number(item.preco_unitario))
                  ? Number(item.preco_unitario)
                  : 0;
                row.preco_unitario = preco;
              } else if (
                item.preco_unitario !== null &&
                item.preco_unitario !== undefined &&
                Number.isFinite(Number(item.preco_unitario))
              ) {
                const preco = Number(item.preco_unitario);
                row.preco_unitario = preco;
              }
              return row;
            });

            const {error: insErr} = await supabase.from('itens_orcamento').insert(payloadItensCat);
            if (insErr) throw insErr;
          }

          // Releitura obrigatória do banco para confirmar gravação real antes de exibir "Seção salva"
          const [reReadOrcRes, reReadItensRes] = await Promise.all([
            supabase
              .from('orcamentos')
              .select('id, dados_categoria, secoes_salvas, etapa_atual, atualizado_em, numero, token_publico')
              .eq('id', targetOrcId)
              .single(),
            supabase
              .from('itens_orcamento')
              .select('*')
              .eq('orcamento_id', targetOrcId)
              .eq('categoria', catId),
          ]);

          if (reReadOrcRes.error) throw reReadOrcRes.error;
          if (reReadItensRes.error) throw reReadItensRes.error;

          const reReadOrc = reReadOrcRes.data as Partial<Orcamento>;
          const reReadItens = (reReadItensRes.data || []) as ItemOrcamento[];
          if (reReadItens.length !== itensCat.length) {
            throw new Error(
              `Confirmação divergente ao reler a seção no banco (${reReadItens.length} de ${itensCat.length} itens encontrados).`,
            );
          }

          const salvasNoBanco = Array.isArray(reReadOrc.secoes_salvas)
            ? reReadOrc.secoes_salvas.map((id) => String(id))
            : secoesArray;
          const dadosNoBanco =
            reReadOrc.dados_categoria && typeof reReadOrc.dados_categoria === 'object'
              ? (reReadOrc.dados_categoria as Record<string, unknown>)
              : {};
          const secoesNoBanco =
            dadosNoBanco._secoes && typeof dadosNoBanco._secoes === 'object'
              ? (dadosNoBanco._secoes as Record<string, unknown>)
              : dadosNoBanco;
          if (!salvasNoBanco.includes(catId) || !(catId in secoesNoBanco)) {
            throw new Error(
              'A seção não apareceu na leitura de confirmação do servidor. Tente salvar novamente.',
            );
          }

          const {data: todosItensData} = await supabase
            .from('itens_orcamento')
            .select('*')
            .eq('orcamento_id', targetOrcId);

          const hora = formatHoraHHMM();
          const nextHoras = {...s.secoesSalvasHora, [catId]: hora};
          setSecoesSalvas(salvasNoBanco);
          setSecoesSalvasHora(nextHoras);
          setErroSecao((prev) => {
            if (!prev[catId]) return prev;
            const next = {...prev};
            delete next[catId];
            return next;
          });
          setDirtySecoes((prev) => {
            const next = {...prev};
            delete next[catId];
            if (Object.keys(next).length === 0) {
              setDirtyGlobal(false);
              setEstadoSalvamento('saved');
              setUltimaHoraSalva(hora);
            }
            return next;
          });

          persistirCopiaLocal({
            rascunhoId: targetOrcId,
            rascunhoToken: reReadOrc.token_publico || orcData.token_publico,
            rascunhoNumero:
              typeof reReadOrc.numero === 'number'
                ? reReadOrc.numero
                : typeof orcData.numero === 'number'
                  ? orcData.numero
                  : s.rascunhoNumero,
            secoesSalvas: salvasNoBanco,
            secoesSalvasHora: nextHoras,
            updatedAtIso: reReadOrc.atualizado_em || new Date().toISOString(),
            forcar: true,
          });

          onRascunhoAtualizado({
            ...orcData,
            dados_categoria: reReadOrc.dados_categoria ?? orcData.dados_categoria,
            secoes_salvas: salvasNoBanco,
            atualizado_em: reReadOrc.atualizado_em || orcData.atualizado_em,
            total_materiais: totalMat,
            total_mao_de_obra: totalMO,
            total: totalGeral,
            itens_orcamento: (todosItensData || []) as ItemOrcamento[],
          });
        });
      } catch (err) {
        const msgReal = formatarErroSupabase(err);
        console.error('[OrçaObra] Falha ao salvar/confirmar seção no Supabase:', err);
        persistirCopiaLocal({forcar: true});
        setEstadoSalvamento('error');
        setErroSecao((prev) => ({...prev, [catId]: msgReal}));
        setErro(msgReal);
      } finally {
        setSalvandoSecao((prev) => ({...prev, [catId]: false}));
      }
    },
    [
      enfileirarEscrita,
      montarDadosSnapshot,
      construirItensParaCategoria,
      persistirCopiaLocal,
      userId,
      onRascunhoAtualizado,
    ],
  );

  // Espelha cópia local imediatamente a cada alteração após a inicialização
  useEffect(() => {
    if (!inicializado || enviando) return;
    persistirCopiaLocal();
  }, [
    inicializado,
    enviando,
    rascunhoId,
    rascunhoToken,
    rascunhoNumero,
    etapa,
    categoriaIds,
    clienteNome,
    clienteTelefone,
    dadosPorCategoria,
    materiais,
    maoDeObra,
    maoObraConfigs,
    sugeridosRemovidos,
    mostrarPrecosMateriais,
    percentualEntrada,
    condicoesPagamento,
    validadeDias,
    observacoes,
    secoesSalvas,
    secoesSalvasHora,
    persistirCopiaLocal,
  ]);

  // Salvamento automático 5 segundos após parar de digitar (quando já existe rascunho no banco)
  useEffect(() => {
    if (!inicializado || !rascunhoId || !dirtyGlobal || enviando) return;

    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }

    autosaveTimerRef.current = window.setTimeout(() => {
      void salvarRascunhoCompleto({silencioso: true});
    }, 5000);

    return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }
    };
  }, [
    inicializado,
    rascunhoId,
    dirtyGlobal,
    enviando,
    clienteNome,
    clienteTelefone,
    categoriaIds,
    dadosPorCategoria,
    materiais,
    maoDeObra,
    maoObraConfigs,
    sugeridosRemovidos,
    mostrarPrecosMateriais,
    percentualEntrada,
    condicoesPagamento,
    validadeDias,
    observacoes,
    salvarRascunhoCompleto,
  ]);

  // Salva imediatamente (sem esperar 5s) ao ir para segundo plano ou fechar a aba
  useEffect(() => {
    const dispararSalvamentoImediato = () => {
      if (!latestRef.current.inicializado || latestRef.current.enviando) return;
      persistirCopiaLocal();
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      if (latestRef.current.dirtyGlobal && latestRef.current.rascunhoId) {
        void salvarRascunhoCompleto({silencioso: true});
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        dispararSalvamentoImediato();
      }
    };

    const handlePageHide = () => {
      dispararSalvamentoImediato();
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      dispararSalvamentoImediato();
      if (latestRef.current.dirtyGlobal) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [persistirCopiaLocal, salvarRascunhoCompleto]);

  // Expõe controle de saída para o App.tsx interceptar trocas de aba com alterações não salvas
  const requestExit = useCallback(
    (onProceed: () => void) => {
      if (latestRef.current.dirtyGlobal) {
        pendingExitActionRef.current = onProceed;
        setModalSaidaAberto(true);
        return;
      }
      onProceed();
    },
    [],
  );

  useEffect(() => {
    if (!exitControllerRef) return;
    exitControllerRef.current = {requestExit};
    return () => {
      exitControllerRef.current = null;
    };
  }, [exitControllerRef, requestExit]);

  const handleConfirmarSalvarESair = async () => {
    setSalvandoParaSair(true);
    try {
      const ok = await salvarRascunhoCompleto({etapaAlvo: etapa});
      if (ok) {
        setModalSaidaAberto(false);
        const fn = pendingExitActionRef.current;
        pendingExitActionRef.current = null;
        fn?.();
      }
    } finally {
      setSalvandoParaSair(false);
    }
  };

  const handleDescartarESair = () => {
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    setDirtyGlobal(false);
    setDirtySecoes({});
    setModalSaidaAberto(false);
    const fn = pendingExitActionRef.current;
    pendingExitActionRef.current = null;
    fn?.();
  };

  // Alternar categoria na Etapa 1 (pedindo confirmação ao remover)
  const solicitarRemocaoSecao = (catId: string) => {
    if (categoriaIds.length <= 1) {
      setErro('O orçamento precisa ter pelo menos uma categoria.');
      return;
    }
    const cat = categoriasHabilitadas.find((c) => c.id === catId);
    setSecaoConfirmarRemocao({catId, nome: cat?.nome || catId});
  };

  const confirmarRemocaoSecao = () => {
    if (!secaoConfirmarRemocao) return;
    const {catId, nome} = secaoConfirmarRemocao;

    const snapshot: SecaoRemovidaUndo = {
      catId,
      nome,
      dados: dadosPorCategoria[catId] ? {...dadosPorCategoria[catId]} : {},
      materiaisCat: materiais.filter((m) => m.categoria === catId),
      maoObraCat: maoDeObra.filter((s) => s.categoria === catId),
      maoObraConfig: maoObraConfigs[catId],
      removidosCat: sugeridosRemovidos[catId],
      estavaSalva: secoesSalvas.includes(catId),
      horaSalva: secoesSalvasHora[catId],
    };

    setCategoriaIds((prev) => prev.filter((id) => id !== catId));
    setSecoesSalvas((prev) => prev.filter((id) => id !== catId));
    setDirtySecoes((prev) => {
      const next = {...prev};
      delete next[catId];
      return next;
    });
    if (campoErroSecao?.categoriaId === catId) {
      setCampoErroSecao(null);
    }
    setSecaoConfirmarRemocao(null);
    marcarAlterado();

    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setSecaoRemovidaUndo(snapshot);
    undoTimerRef.current = window.setTimeout(() => {
      setSecaoRemovidaUndo(null);
    }, 6000);
  };

  const desfazerRemocaoSecao = () => {
    if (!secaoRemovidaUndo) return;
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);

    const {
      catId,
      dados,
      materiaisCat,
      maoObraCat,
      maoObraConfig,
      removidosCat,
      estavaSalva,
      horaSalva,
    } = secaoRemovidaUndo;
    setCategoriaIds((prev) => (prev.includes(catId) ? prev : [...prev, catId]));
    setDadosPorCategoria((prev) => ({...prev, [catId]: dados}));
    if (maoObraConfig) {
      setMaoObraConfigs((prev) => ({...prev, [catId]: maoObraConfig}));
    }
    if (removidosCat) {
      setSugeridosRemovidos((prev) => ({...prev, [catId]: removidosCat}));
    }
    setMateriais((prev) => {
      const semEssa = prev.filter((m) => m.categoria !== catId);
      return [...semEssa, ...materiaisCat];
    });
    setMaoDeObra((prev) => {
      const semEssa = prev.filter((s) => s.categoria !== catId);
      return [...semEssa, ...maoObraCat];
    });
    if (estavaSalva) {
      setSecoesSalvas((prev) => (prev.includes(catId) ? prev : [...prev, catId]));
      if (horaSalva) {
        setSecoesSalvasHora((prev) => ({...prev, [catId]: horaSalva}));
      }
    }
    setSecaoRemovidaUndo(null);
    marcarAlterado(catId);
  };

  const handleToggleCategoria = (catId: string) => {
    setErro(null);
    if (categoriaIds.includes(catId)) {
      solicitarRemocaoSecao(catId);
      return;
    }
    const {nextDados, nextMats, nextServs} = garantirEstruturaCategoria(
      catId,
      dadosPorCategoria,
      materiais,
      maoDeObra,
    );
    setDadosPorCategoria(nextDados);
    setMateriais(nextMats);
    setMaoDeObra(nextServs);
    setCategoriaIds((prev) => [...prev, catId]);
    marcarAlterado(catId);
  };

  // Navegação guiada entre etapas + salvamento no banco
  const focarElementoPorId = (id: string) => {
    window.setTimeout(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({behavior: 'smooth', block: 'center'});
        if (
          el instanceof HTMLInputElement ||
          el instanceof HTMLSelectElement ||
          el instanceof HTMLTextAreaElement
        ) {
          el.focus({preventScroll: true});
        }
      }
    }, 160);
  };

  const validarEtapa1 = (): boolean => {
    if (categoriasSelecionadas.length === 0) {
      setErro('Escolha pelo menos uma categoria de serviço.');
      return false;
    }
    if (!clienteNome.trim()) {
      setErro('Informe o nome do cliente para continuar.');
      setErroClienteCampo('nome');
      focarElementoPorId('cliente-nome');
      return false;
    }
    if (!clienteTelefone.trim()) {
      setErro('Informe o telefone ou WhatsApp do cliente para continuar.');
      setErroClienteCampo('telefone');
      focarElementoPorId('cliente-telefone');
      return false;
    }
    setErroClienteCampo(null);
    return true;
  };

  const encontrarPrimeiroErroNasSecoes = (): ErroCampoSecao | null => {
    for (const cat of categoriasSelecionadas) {
      const campos = normalizarCamposJson(cat.campos);
      const dados = dadosPorCategoria[cat.id] || {};
      const err = encontrarPrimeiroErroCampo(campos, dados, `${cat.id}-`);
      if (err) {
        return {
          ...err,
          categoriaId: cat.id,
          categoriaNome: cat.nome,
        };
      }
    }
    return null;
  };

  const irParaEtapa = async (novaEtapa: number) => {
    setErro(null);
    setConfirmandoEnvio(false);
    setEtapa(novaEtapa);
    window.scrollTo({top: 0, behavior: 'smooth'});
    if (rascunhoId) {
      await salvarRascunhoCompleto({etapaAlvo: novaEtapa, silencioso: true});
    }
  };

  const avancarEtapa = async () => {
    setErro(null);
    if (etapa === 1) {
      if (!validarEtapa1()) return;
      // Ao terminar a etapa 1, cria (ou atualiza) o orçamento no Supabase com status "rascunho"
      const salvo = await salvarRascunhoCompleto({etapaAlvo: 2});
      if (!salvo) return;
      setEtapa(2);
      window.scrollTo({top: 0, behavior: 'smooth'});
      return;
    }

    const proxima = Math.min(4, etapa + 1);
    setEtapa(proxima);
    window.scrollTo({top: 0, behavior: 'smooth'});
    if (rascunhoId) {
      await salvarRascunhoCompleto({etapaAlvo: proxima, silencioso: true});
    }
  };

  const voltarEtapa = async () => {
    setErro(null);
    setConfirmandoEnvio(false);
    const anterior = Math.max(1, etapa - 1);
    setEtapa(anterior);
    window.scrollTo({top: 0, behavior: 'smooth'});
    if (rascunhoId) {
      await salvarRascunhoCompleto({etapaAlvo: anterior, silencioso: true});
    }
  };

  // Validar e preparar envio ao cliente (leva até o campo obrigatório vazio e destaca)
  const tentarEnviarAoCliente = () => {
    setErro(null);
    setCampoErroSecao(null);

    if (!validarEtapa1()) {
      setEtapa(1);
      return;
    }

    const erroSecao = encontrarPrimeiroErroNasSecoes();
    if (erroSecao) {
      setCampoErroSecao(erroSecao);
      setErro(
        `Campo obrigatório vazio em "${erroSecao.categoriaNome}": ${erroSecao.mensagem}`,
      );
      setEtapa(2);
      focarElementoPorId(erroSecao.inputId);
      return;
    }

    setConfirmandoEnvio(true);
  };

  const confirmarEnvioAoCliente = async () => {
    setErro(null);
    if (!validarEtapa1()) {
      setEtapa(1);
      setConfirmandoEnvio(false);
      return;
    }
    const erroSecao = encontrarPrimeiroErroNasSecoes();
    if (erroSecao) {
      setCampoErroSecao(erroSecao);
      setErro(
        `Campo obrigatório vazio em "${erroSecao.categoriaNome}": ${erroSecao.mensagem}`,
      );
      setEtapa(2);
      setConfirmandoEnvio(false);
      focarElementoPorId(erroSecao.inputId);
      return;
    }

    setEnviando(true);
    try {
      const resultado = await salvarRascunhoCompleto({
        etapaAlvo: 4,
        novoStatus: 'pendente',
        adicionarSecoesSalvas: categoriaIds,
      });
      if (resultado) {
        onOrcamentoSalvo(resultado.orcamento, resultado.itens);
      }
    } finally {
      setEnviando(false);
      setConfirmandoEnvio(false);
    }
  };

  if (categoriasHabilitadas.length === 0) {
    return (
      <div className="max-w-2xl mx-auto space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onVoltar}
            aria-label="Voltar ao início"
            className="min-h-[48px] min-w-[48px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-slate-100">Novo Orçamento</h1>
        </div>

        <div className="bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 sm:p-8 text-center space-y-4 shadow-[0_1px_3px_rgba(17,24,39,0.04)]">
          <h2 className="text-lg font-bold text-[#111827] dark:text-slate-100">
            Nenhuma categoria habilitada no seu perfil
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Antes de criar um orçamento, acesse o seu perfil e marque quais categorias de serviço
            você atende.
          </p>
          <button
            type="button"
            onClick={onIrParaPerfil}
            className="min-h-[48px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-sm inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Settings className="w-4 h-4" />
            <span>Configurar categorias no Perfil</span>
          </button>
        </div>
      </div>
    );
  }

  const indicadorSalvamento = () => {
    if (estadoSalvamento === 'saving') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span>Salvando...</span>
        </span>
      );
    }
    if (estadoSalvamento === 'unsaved' || dirtyGlobal) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400">
          <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0" />
          <span>Alterações não salvas</span>
        </span>
      );
    }
    if (estadoSalvamento === 'saved' || (rascunhoId && !dirtyGlobal)) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>
            Salvo{ultimaHoraSalva ? ` às ${ultimaHoraSalva}` : ''}
          </span>
        </span>
      );
    }
    if (estadoSalvamento === 'error') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Erro ao salvar</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <span>Rascunho salvo no passo 1</span>
      </span>
    );
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5 pb-36 md:pb-32">
      {/* Cabeçalho do Wizard com indicador sempre visível */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => requestExit(onVoltar)}
            aria-label="Voltar ao início"
            className="min-h-[48px] min-w-[48px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#111827] dark:text-slate-100 truncate">
              {rascunhoId ? 'Continuar Rascunho' : 'Novo Orçamento'}
            </h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              {indicadorSalvamento()}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {orcamentosExistentes.some((o) => o.status !== 'rascunho') &&
            etapa === 1 &&
            !rascunhoId && (
              <button
                type="button"
                onClick={() => setDuplicarMenuAberto((prev) => !prev)}
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131924] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
              >
                <CopyPlus className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span className="hidden sm:inline">Duplicar anterior</span>
              </button>
            )}
          {rascunhoId && (
            <button
              type="button"
              disabled={estadoSalvamento === 'saving'}
              onClick={() => void salvarRascunhoCompleto({etapaAlvo: etapa})}
              title="Salvar rascunho agora"
              aria-label="Salvar rascunho agora"
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131924] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
            >
              <Save className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span className="hidden sm:inline">Salvar</span>
            </button>
          )}
        </div>
      </div>

      {/* Menu rápido para duplicar orçamento anterior */}
      {duplicarMenuAberto && (
        <div className="bg-white dark:bg-[#131924] border border-teal-200 dark:border-teal-800 rounded-2xl p-4 space-y-2.5 shadow-[0_1px_3px_rgba(17,24,39,0.05)]">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[#111827] dark:text-slate-100">
              Escolha um orçamento para duplicar
            </span>
            <button
              type="button"
              onClick={() => setDuplicarMenuAberto(false)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              Fechar
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto">
            {orcamentosExistentes
              .filter((o) => o.status !== 'rascunho')
              .slice(0, 6)
              .map((orc) => (
                <button
                  key={orc.id}
                  type="button"
                  onClick={() => aplicarDadosDeOrcamento(orc, 1, false)}
                  className="w-full py-2.5 px-2 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-lg cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#111827] dark:text-slate-100 truncate">
                      {orc.cliente_nome}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {orc.cliente_telefone}
                    </div>
                  </div>
                  <span className="text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums shrink-0">
                    {formatCurrency(orc.total)}
                  </span>
                </button>
              ))}
          </div>
        </div>
      )}

      {/* Barra de Progresso em 4 Passos */}
      <div className="bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 shadow-[0_1px_3px_rgba(17,24,39,0.04)]">
        <div className="grid grid-cols-4 gap-2">
          {ETAPAS.map((item) => {
            const ativo = item.numero === etapa;
            const concluido = item.numero < etapa;
            const liberado = Boolean(rascunhoId) || item.numero <= etapa;
            return (
              <button
                key={item.numero}
                type="button"
                onClick={() => {
                  if (liberado) {
                    void irParaEtapa(item.numero);
                  }
                }}
                disabled={!liberado}
                className={`flex flex-col items-start gap-1.5 text-left transition-opacity ${
                  liberado ? 'cursor-pointer' : 'cursor-default opacity-60'
                }`}
              >
                <div
                  className={`h-1.5 w-full rounded-full transition-colors duration-200 ${
                    ativo || concluido
                      ? 'bg-teal-700 dark:bg-teal-500'
                      : 'bg-slate-200 dark:bg-slate-800'
                  }`}
                />
                <span
                  className={`text-[11px] sm:text-xs font-semibold truncate w-full ${
                    ativo
                      ? 'text-teal-700 dark:text-teal-400'
                      : concluido || liberado
                        ? 'text-[#111827] dark:text-slate-200'
                        : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {item.numero}. {item.titulo}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {erro && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-sm text-rose-800 dark:text-rose-200 flex items-start gap-2.5 break-words"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{erro}</span>
        </div>
      )}

      {/* Conteúdo animado da Etapa */}
      <AnimatePresence mode="wait">
        <motion.div
          key={etapa}
          initial={{opacity: 0, y: 8}}
          animate={{opacity: 1, y: 0}}
          exit={{opacity: 0, y: -8}}
          transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
          className="space-y-5"
        >
          {/* PASSO 1: CLIENTE */}
          {etapa === 1 && (
            <>
              <section className="bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_1px_3px_rgba(17,24,39,0.04)]">
                <h2 className="text-base font-bold text-[#111827] dark:text-slate-100">
                  Dados do cliente
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="cliente-nome"
                      className={`block text-sm font-medium mb-1.5 ${
                        erroClienteCampo === 'nome'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Nome do cliente
                    </label>
                    <input
                      id="cliente-nome"
                      type="text"
                      value={clienteNome}
                      aria-invalid={erroClienteCampo === 'nome'}
                      onChange={(e) => {
                        setClienteNome(e.target.value);
                        if (erroClienteCampo === 'nome') setErroClienteCampo(null);
                        marcarAlterado();
                      }}
                      placeholder="Ex: Maria Oliveira"
                      className={`w-full min-h-[48px] px-3.5 rounded-xl border text-base text-[#111827] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:border-transparent ${
                        erroClienteCampo === 'nome'
                          ? 'border-rose-500 ring-2 ring-rose-500/30 bg-rose-50/40 dark:bg-rose-950/20 focus:ring-rose-500'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:ring-teal-600'
                      }`}
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cliente-telefone"
                      className={`block text-sm font-medium mb-1.5 ${
                        erroClienteCampo === 'telefone'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Telefone / WhatsApp
                    </label>
                    <input
                      id="cliente-telefone"
                      type="tel"
                      inputMode="tel"
                      value={clienteTelefone}
                      aria-invalid={erroClienteCampo === 'telefone'}
                      onChange={(e) => {
                        setClienteTelefone(maskPhoneBR(e.target.value));
                        if (erroClienteCampo === 'telefone') setErroClienteCampo(null);
                        marcarAlterado();
                      }}
                      placeholder="(11) 99999-9999"
                      className={`w-full min-h-[48px] px-3.5 rounded-xl border text-base text-[#111827] dark:text-slate-100 tabular-nums placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:border-transparent ${
                        erroClienteCampo === 'telefone'
                          ? 'border-rose-500 ring-2 ring-rose-500/30 bg-rose-50/40 dark:bg-rose-950/20 focus:ring-rose-500'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:ring-teal-600'
                      }`}
                      required
                    />
                  </div>
                </div>
                {!rascunhoId && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ao avançar para o próximo passo, o rascunho é criado automaticamente na sua conta.
                  </p>
                )}
              </section>

              {!apenasUmaCategoria && (
                <section className="bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_1px_3px_rgba(17,24,39,0.04)]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-[#111827] dark:text-slate-100">
                        Categorias deste orçamento
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Escolha uma ou mais categorias habilitadas no seu perfil
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-teal-700 dark:text-teal-400 tabular-nums shrink-0 pt-0.5">
                      {categoriaIds.length} {categoriaIds.length === 1 ? 'marcada' : 'marcadas'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {categoriasHabilitadas.map((cat) => {
                      const selecionada = categoriaIds.includes(cat.id);
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          aria-pressed={selecionada}
                          onClick={() => handleToggleCategoria(cat.id)}
                          className={`min-h-[56px] px-4 py-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-all active:scale-[0.99] cursor-pointer ${
                            selecionada
                              ? 'bg-teal-50 dark:bg-teal-950/40 border-teal-700 dark:border-teal-500 text-teal-950 dark:text-teal-100'
                              : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-[#111827] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                selecionada
                                  ? 'bg-teal-700 dark:bg-teal-500 text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <DynamicCategoryIcon icone={cat.icone} className="w-4 h-4" />
                            </span>
                            <span className="text-sm font-semibold truncate">{cat.nome}</span>
                          </span>
                          <span
                            className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${
                              selecionada
                                ? 'bg-teal-700 dark:bg-teal-500 border-teal-700 dark:border-teal-500 text-white'
                                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                            }`}
                          >
                            {selecionada && <Check className="w-4 h-4" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}

          {/* PASSO 2: DADOS DO SERVIÇO POR SEÇÃO */}
          {etapa === 2 && (
            <div className="space-y-5">
              {resumosPorCategoria.map((grupo) => {
                const cat = grupo.categoria;
                const camposCat = normalizarCamposJson(cat.campos);
                const dadosCat = dadosPorCategoria[cat.id] || {};
                const temMudancaPendente = Boolean(dirtySecoes[cat.id]);
                const horaSalva = secoesSalvasHora[cat.id];
                const estaSalva = secoesSalvas.includes(cat.id) && !temMudancaPendente;
                const salvandoEsta = Boolean(salvandoSecao[cat.id]);
                const erroDestaSecao =
                  campoErroSecao?.categoriaId === cat.id ? campoErroSecao : null;

                return (
                  <section
                    key={cat.id}
                    id={`secao-${cat.id}`}
                    className={`bg-white dark:bg-[#131924] border rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(17,24,39,0.04)] ${
                      erroDestaSecao
                        ? 'border-rose-400 dark:border-rose-700'
                        : 'border-slate-200/80 dark:border-slate-800'
                    }`}
                  >
                    {/* Cabeçalho da seção da categoria com ponto laranja quando há mudanças pendentes */}
                    <div className="px-5 py-4 bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-teal-700 dark:bg-teal-600 text-white flex items-center justify-center shrink-0">
                          <DynamicCategoryIcon icone={cat.icone} className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h2 className="text-base font-bold text-[#111827] dark:text-slate-100 truncate">
                              {cat.nome}
                            </h2>
                            {temMudancaPendente && (
                              <span
                                title="Alterações não salvas nesta seção"
                                aria-label="Alterações não salvas nesta seção"
                                className="w-2.5 h-2.5 rounded-full bg-orange-500 shrink-0"
                              />
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                            {estaSalva && horaSalva ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Seção salva às {horaSalva}</span>
                              </span>
                            ) : temMudancaPendente ? (
                              <span className="text-orange-600 dark:text-orange-400 font-medium">
                                Alterações pendentes
                              </span>
                            ) : (
                              <span>Dados do serviço</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right mr-1">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Subtotal
                          </div>
                          <div className="text-sm sm:text-base font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                            {formatCurrency(grupo.subtotalTotal)}
                          </div>
                        </div>

                        {categoriaIds.length > 1 && (
                          <button
                            type="button"
                            onClick={() => solicitarRemocaoSecao(cat.id)}
                            aria-label={`Remover seção ${cat.nome}`}
                            title={`Remover seção ${cat.nome}`}
                            className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-500 hover:text-rose-600 flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="p-5 sm:p-6 space-y-6">
                      {camposCat.length > 0 ? (
                        <div className="space-y-3">
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Preencha os dados técnicos. Campos opcionais podem ficar em branco.
                          </p>
                          <DynamicFieldsRenderer
                            campos={camposCat}
                            dados={dadosCat}
                            idPrefix={`${cat.id}-`}
                            campoErro={erroDestaSecao}
                            onChange={(novosDados) => {
                              setDadosPorCategoria((prev) => ({
                                ...prev,
                                [cat.id]: novosDados,
                              }));
                              setMateriais((prev) =>
                                sincronizarMateriaisSugeridos(
                                  cat,
                                  novosDados,
                                  prev,
                                  sugeridosRemovidos[cat.id] || [],
                                ),
                              );
                              if (erroDestaSecao) setCampoErroSecao(null);
                              marcarAlterado(cat.id);
                            }}
                          />
                        </div>
                      ) : (
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          Esta categoria não possui campos técnicos adicionais. Avance para informar
                          os materiais e a mão de obra.
                        </p>
                      )}

                      {/* Descrição detalhada do serviço e Observações por seção */}
                      <div className="space-y-5 pt-4 border-t border-slate-100 dark:border-slate-800">
                        {/* 1) Descrição detalhada do serviço */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor={`detalhamento-${cat.id}`}
                              className="block text-xs sm:text-sm font-semibold text-[#111827] dark:text-slate-200"
                            >
                              Descrição detalhada do serviço{' '}
                              <span className="font-normal text-slate-400">opcional</span>
                            </label>
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {String(dadosCat._detalhamento || '').length}/1000
                            </span>
                          </div>
                          <textarea
                            id={`detalhamento-${cat.id}`}
                            rows={3}
                            maxLength={1000}
                            value={String(dadosCat._detalhamento || '')}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDadosPorCategoria((prev) => ({
                                ...prev,
                                [cat.id]: {...(prev[cat.id] || {}), _detalhamento: val},
                              }));
                              marcarAlterado(cat.id);
                            }}
                            placeholder={obterPlaceholderDetalhamento(cat.nome)}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm text-[#111827] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 resize-y min-h-[96px]"
                          />
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            O que será feito, onde e como. Utilize o microfone do teclado para ditar por voz.
                          </p>
                        </div>

                        {/* 2) Observações da seção com chips de atalho rápido */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor={`obs-secao-${cat.id}`}
                              className="block text-xs sm:text-sm font-semibold text-[#111827] dark:text-slate-200"
                            >
                              Observações da seção{' '}
                              <span className="font-normal text-slate-400">opcional</span>
                            </label>
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {String(dadosCat._observacoes || '').length}/1000
                            </span>
                          </div>

                          {/* Chips de atalho rápido */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {ATALHOS_OBSERVACOES_SERVICO.map((atalho) => (
                              <button
                                key={atalho}
                                type="button"
                                onClick={() => {
                                  const atual = String(dadosCat._observacoes || '').trim();
                                  const novo = atual ? `${atual}. ${atalho}` : atalho;
                                  setDadosPorCategoria((prev) => ({
                                    ...prev,
                                    [cat.id]: {...(prev[cat.id] || {}), _observacoes: novo},
                                  }));
                                  marcarAlterado(cat.id);
                                }}
                                className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 hover:bg-teal-50 dark:hover:bg-teal-950/40 hover:border-teal-300 text-slate-700 dark:text-slate-300 text-[11px] font-medium transition-colors cursor-pointer"
                              >
                                + {atalho}
                              </button>
                            ))}
                          </div>

                          <textarea
                            id={`obs-secao-${cat.id}`}
                            rows={3}
                            maxLength={1000}
                            value={String(dadosCat._observacoes || '')}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDadosPorCategoria((prev) => ({
                                ...prev,
                                [cat.id]: {...(prev[cat.id] || {}), _observacoes: val},
                              }));
                              marcarAlterado(cat.id);
                            }}
                            placeholder="Condições, avisos, acesso ao local, prazo ou garantia..."
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm text-[#111827] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 resize-y min-h-[96px]"
                          />
                        </div>
                      </div>

                      {/* Rodapé da seção com botão "Salvar seção" + erro real com retry + feedback confirmado */}
                      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                        {erroSecao[cat.id] && (
                          <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-rose-800 dark:text-rose-200">
                            <div className="flex items-start gap-2 min-w-0 flex-1">
                              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                              <span className="break-words">{erroSecao[cat.id]}</span>
                            </div>
                            <button
                              type="button"
                              disabled={salvandoEsta}
                              onClick={() => void salvarSecao(cat.id)}
                              className="min-h-[36px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Tentar novamente</span>
                            </button>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="text-xs sm:text-sm">
                            {estaSalva && horaSalva ? (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                                <span>Seção salva às {horaSalva}</span>
                              </span>
                            ) : erroSecao[cat.id] ? (
                              <span className="inline-flex items-center gap-1.5 font-medium text-rose-600 dark:text-rose-400">
                                <AlertCircle className="w-4 h-4 shrink-0" />
                                <span>Falha ao confirmar. Cópia local mantida.</span>
                              </span>
                            ) : temMudancaPendente ? (
                              <span className="inline-flex items-center gap-1.5 font-medium text-orange-600 dark:text-orange-400">
                                <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0" />
                                <span>Há alterações não salvas nesta seção</span>
                              </span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400">
                                Na próxima etapa: materiais e mão de obra
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={salvandoEsta}
                            onClick={() => void salvarSecao(cat.id)}
                            className="min-h-[48px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                          >
                            {salvandoEsta ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Salvando...</span>
                              </>
                            ) : (
                              <>
                                <Save className="w-4 h-4" />
                                <span>Salvar seção</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {/* PASSO 3: MATERIAIS E MÃO DE OBRA (MÃO DE OBRA SEMPRE POR ÚLTIMO) */}
          {etapa === 3 && (
            <div className="space-y-5">
              <div className="bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-4 shadow-[0_1px_3px_rgba(17,24,39,0.04)]">
                <div className="flex items-center gap-3 min-w-0">
                  {mostrarPrecosMateriais ? (
                    <Eye className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
                  ) : (
                    <EyeOff className="w-5 h-5 text-slate-500 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#111827] dark:text-slate-100">
                      Mostrar preços dos materiais ao cliente
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {mostrarPrecosMateriais
                        ? 'O cliente verá os preços informados (ou "preço a consultar")'
                        : 'O cliente verá apenas os nomes e quantidades dos materiais'}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={mostrarPrecosMateriais}
                  onClick={() => {
                    setMostrarPrecosMateriais((prev) => !prev);
                    marcarAlterado();
                  }}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    mostrarPrecosMateriais
                      ? 'bg-teal-700 dark:bg-teal-500'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                      mostrarPrecosMateriais ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {resumosPorCategoria.map((grupo) => {
                const cat = grupo.categoria;
                const matsCat = grupo.materiais;
                const servsCat = grupo.maoDeObra;
                const temMudancaPendente = Boolean(dirtySecoes[cat.id]);
                const horaSalva = secoesSalvasHora[cat.id];
                const estaSalva = secoesSalvas.includes(cat.id) && !temMudancaPendente;
                const salvandoEsta = Boolean(salvandoSecao[cat.id]);
                const matSubtotalInfo = formatSubtotalMateriais(
                  grupo.subtotalMateriais,
                  grupo.materiaisComPreco,
                  grupo.materiaisSemPreco,
                );

                return (
                  <section
                    key={cat.id}
                    className="bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(17,24,39,0.04)]"
                  >
                    {/* Cabeçalho da seção */}
                    <div className="px-5 py-4 bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-teal-700 dark:bg-teal-600 text-white flex items-center justify-center shrink-0">
                          <DynamicCategoryIcon icone={cat.icone} className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h2 className="text-base font-bold text-[#111827] dark:text-slate-100 truncate">
                              {cat.nome}
                            </h2>
                            {temMudancaPendente && (
                              <span
                                title="Alterações não salvas nesta seção"
                                className="w-2.5 h-2.5 rounded-full bg-orange-500 shrink-0"
                              />
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Materiais primeiro, mão de obra por último
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Subtotal da seção
                        </div>
                        <div className="text-sm sm:text-base font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                          {formatCurrency(grupo.subtotalTotal)}
                        </div>
                      </div>
                    </div>

                    <div className="p-5 sm:p-6 space-y-6">
                      {/* 1. BLOCO MATERIAIS */}
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Package className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                            <div>
                              <h3 className="text-sm font-bold text-[#111827] dark:text-slate-100">
                                Materiais
                              </h3>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Preço opcional (vazio = &quot;preço a consultar&quot;)
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setMateriais((prev) => [...prev, criarMaterialVazio(cat.id)]);
                              marcarAlterado(cat.id);
                            }}
                            className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-[#111827] dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Adicionar material</span>
                          </button>
                        </div>

                        <div className="space-y-3">
                          {matsCat.map((item, idx) => {
                            const calc = formatItemCalculo(
                              item.quantidade,
                              item.unidade,
                              item.preco_unitario,
                            );
                            return (
                              <div
                                key={item.localId}
                                className={`border rounded-xl p-3.5 space-y-3 ${
                                  item.sugerido
                                    ? 'border-teal-200 dark:border-teal-800/70 bg-teal-50/40 dark:bg-teal-950/20'
                                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50'
                                }`}
                              >
                                {item.sugerido && (
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-teal-800 dark:text-teal-300 bg-teal-100/80 dark:bg-teal-900/50 px-2 py-0.5 rounded-md">
                                      Sugerido
                                    </span>
                                    {item.editadoManualmente && (
                                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                        Editado manualmente
                                      </span>
                                    )}
                                  </div>
                                )}

                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    aria-label={`Descrição do material ${idx + 1} de ${cat.nome}`}
                                    value={item.descricao}
                                    onChange={(e) => {
                                      setMateriais((prev) =>
                                        prev.map((m) =>
                                          m.localId === item.localId
                                            ? {
                                                ...m,
                                                descricao: e.target.value,
                                                editadoManualmente: m.sugerido ? true : m.editadoManualmente,
                                              }
                                            : m,
                                        ),
                                      );
                                      marcarAlterado(cat.id);
                                    }}
                                    placeholder="Descrição do material (opcional)"
                                    className="flex-1 min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                                  />
                                  {(matsCat.length > 1 || item.sugerido) && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (item.sugerido && item.sugeridoOrigemKey) {
                                          const chaveRem = item.sugeridoOrigemKey;
                                          setSugeridosRemovidos((prev) => {
                                            const atual = prev[cat.id] || [];
                                            if (atual.includes(chaveRem)) return prev;
                                            return {...prev, [cat.id]: [...atual, chaveRem]};
                                          });
                                        }
                                        setMateriais((prev) => {
                                          const rest = prev.filter((m) => m.localId !== item.localId);
                                          if (!rest.some((m) => m.categoria === cat.id)) {
                                            return [...rest, criarMaterialVazio(cat.id)];
                                          }
                                          return rest;
                                        });
                                        marcarAlterado(cat.id);
                                      }}
                                      aria-label="Remover material"
                                      className="min-h-[48px] min-w-[48px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-500 hover:text-rose-600 flex items-center justify-center cursor-pointer transition-colors"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>

                                <div className="grid grid-cols-12 gap-2.5 items-end">
                                  <div className="col-span-7 sm:col-span-5">
                                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                      Quantidade
                                    </label>
                                    <QuantityInput
                                      value={item.quantidade}
                                      ariaLabel={`Quantidade do material ${idx + 1}`}
                                      onChange={(val) => {
                                        setMateriais((prev) =>
                                          prev.map((m) =>
                                            m.localId === item.localId
                                              ? {
                                                  ...m,
                                                  quantidade: val,
                                                  editadoManualmente: m.sugerido ? true : m.editadoManualmente,
                                                }
                                              : m,
                                          ),
                                        );
                                        marcarAlterado(cat.id);
                                      }}
                                    />
                                  </div>
                                  <div className="col-span-5 sm:col-span-3">
                                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                      Unidade
                                    </label>
                                    <input
                                      type="text"
                                      value={item.unidade}
                                      placeholder="un, lata, m²..."
                                      onChange={(e) => {
                                        setMateriais((prev) =>
                                          prev.map((m) =>
                                            m.localId === item.localId
                                              ? {
                                                  ...m,
                                                  unidade: e.target.value,
                                                  editadoManualmente: m.sugerido ? true : m.editadoManualmente,
                                                }
                                              : m,
                                          ),
                                        );
                                        marcarAlterado(cat.id);
                                      }}
                                      className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                                    />
                                  </div>
                                  <div className="col-span-12 sm:col-span-4">
                                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                      Preço unit.{' '}
                                      <span className="font-normal opacity-75">opcional</span>
                                    </label>
                                    <CurrencyInput
                                      optional
                                      value={item.preco_unitario}
                                      placeholder="A consultar"
                                      onChange={(val) => {
                                        setMateriais((prev) =>
                                          prev.map((m) =>
                                            m.localId === item.localId
                                              ? {
                                                  ...m,
                                                  preco_unitario: val,
                                                  editadoManualmente: m.sugerido ? true : m.editadoManualmente,
                                                }
                                              : m,
                                          ),
                                        );
                                        marcarAlterado(cat.id);
                                      }}
                                    />
                                  </div>
                                </div>

                                {/* Conta ao vivo do item */}
                                <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 tabular-nums">
                                  {calc.semPreco ? (
                                    <span className="text-xs sm:text-sm font-medium text-amber-700 dark:text-amber-400">
                                      {calc.contaCompleta}
                                    </span>
                                  ) : (
                                    <>
                                      <span className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                                        {calc.contaSemResultado} =
                                      </span>
                                      <span className="text-sm sm:text-base font-bold text-[#111827] dark:text-slate-100 shrink-0">
                                        {calc.subtotalFormatado}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Subtotal Materiais */}
                        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 text-sm tabular-nums">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            Subtotal Materiais
                          </span>
                          <div className="text-right">
                            <span
                              className={`font-bold ${
                                matSubtotalInfo.apenasAConsultar
                                  ? 'text-amber-700 dark:text-amber-400 text-xs sm:text-sm'
                                  : 'text-[#111827] dark:text-slate-100'
                              }`}
                            >
                              {matSubtotalInfo.texto}
                            </span>
                            {matSubtotalInfo.complemento && (
                              <span className="block text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                {matSubtotalInfo.complemento}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* 2. BLOCO MÃO DE OBRA (SEM QUANTIDADE, POR ÚLTIMO) */}
                      <div className="space-y-3 pt-5 border-t border-slate-200 dark:border-slate-800">
                        <div className="flex items-center gap-2">
                          <Hammer className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                          <div>
                            <h3 className="text-sm font-bold text-[#111827] dark:text-slate-100">
                              Mão de obra — {cat.nome}
                            </h3>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Escolha valor fechado ou por unidade medida na etapa 2
                            </p>
                          </div>
                        </div>

                        <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 bg-slate-50/70 dark:bg-slate-900/50">
                          {/* Modo de cobrança: Valor fechado | Por unidade do serviço */}
                          <div className="grid grid-cols-2 gap-2">
                            {(
                              [
                                {modo: 'valor_fechado', label: 'Valor fechado'},
                                {modo: 'por_unidade', label: 'Por unidade do serviço'},
                              ] as Array<{modo: ModoCobrancaMaoObra; label: string}>
                            ).map((opcao) => {
                              const ativo = grupo.configMO.modo === opcao.modo;
                              return (
                                <button
                                  key={opcao.modo}
                                  type="button"
                                  onClick={() => {
                                    setMaoObraConfigs((prev) => ({
                                      ...prev,
                                      [cat.id]: {
                                        ...grupo.configMO,
                                        modo: opcao.modo,
                                      },
                                    }));
                                    marcarAlterado(cat.id);
                                  }}
                                  className={`min-h-[46px] px-3 rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                                    ativo
                                      ? 'bg-teal-700 dark:bg-teal-600 border-teal-700 dark:border-teal-500 text-white'
                                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  {opcao.label}
                                </button>
                              );
                            })}
                          </div>

                          {/* Seletor de unidade quando "Por unidade do serviço" */}
                          {grupo.configMO.modo === 'por_unidade' && (
                            <div className="space-y-2">
                              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Cobrar com base na medida já informada na etapa 2
                              </label>
                              <div className="grid grid-cols-3 gap-2">
                                {(
                                  [
                                    {id: 'm2', label: 'm²'},
                                    {id: 'ponto', label: 'ponto'},
                                    {id: 'hora', label: 'hora'},
                                  ] as Array<{id: TipoUnidadeMaoObra; label: string}>
                                ).map((un) => {
                                  const ativo = grupo.configMO.unidade === un.id;
                                  const medida = grupo.medidas[un.id];
                                  return (
                                    <button
                                      key={un.id}
                                      type="button"
                                      onClick={() => {
                                        setMaoObraConfigs((prev) => ({
                                          ...prev,
                                          [cat.id]: {
                                            ...grupo.configMO,
                                            unidade: un.id,
                                          },
                                        }));
                                        marcarAlterado(cat.id);
                                      }}
                                      className={`min-h-[46px] px-2.5 py-2 rounded-xl border text-center transition-colors cursor-pointer ${
                                        ativo
                                          ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-700 dark:border-teal-500 text-teal-900 dark:text-teal-100'
                                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                      }`}
                                    >
                                      <div className="text-xs font-bold">Por {un.label}</div>
                                      <div className="text-[11px] opacity-80 tabular-nums">
                                        {medida
                                          ? `${String(medida.quantidade).replace('.', ',')} ${un.label}${medida.quantidade !== 1 && un.id !== 'm2' ? 's' : ''}`
                                          : 'não informado'}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Descrição opcional + Campo único em R$ (sem quantidade) */}
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                            <div className="sm:col-span-7">
                              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                Descrição da mão de obra
                              </label>
                              <input
                                type="text"
                                aria-label={`Descrição da mão de obra de ${cat.nome}`}
                                value={grupo.configMO.descricao}
                                onChange={(e) => {
                                  setMaoObraConfigs((prev) => ({
                                    ...prev,
                                    [cat.id]: {
                                      ...grupo.configMO,
                                      descricao: e.target.value,
                                    },
                                  }));
                                  marcarAlterado(cat.id);
                                }}
                                placeholder={`Mão de obra — ${cat.nome}`}
                                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                              />
                            </div>
                            <div className="sm:col-span-5">
                              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                {grupo.configMO.modo === 'valor_fechado'
                                  ? 'Valor fechado (R$)'
                                  : `Valor por ${grupo.configMO.unidade === 'm2' ? 'm²' : grupo.configMO.unidade} (R$)`}
                              </label>
                              <CurrencyInput
                                value={grupo.configMO.valorUnitario}
                                onChange={(val) => {
                                  setMaoObraConfigs((prev) => ({
                                    ...prev,
                                    [cat.id]: {
                                      ...grupo.configMO,
                                      valorUnitario: val,
                                    },
                                  }));
                                  marcarAlterado(cat.id);
                                }}
                              />
                            </div>
                          </div>

                          {/* Conta ao vivo da mão de obra */}
                          <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                            {grupo.calcMO.semMedida ? (
                              <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                                <span className="text-xs sm:text-sm font-medium text-amber-700 dark:text-amber-400">
                                  {grupo.calcMO.contaCompleta}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void irParaEtapa(2)}
                                  className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                                >
                                  Ir para etapa 2
                                </button>
                              </div>
                            ) : (
                              <>
                                <span className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                                  {grupo.configMO.modo === 'valor_fechado'
                                    ? 'Valor fechado'
                                    : `${grupo.calcMO.contaSemResultado} =`}
                                </span>
                                <span className="text-sm sm:text-base font-bold text-[#111827] dark:text-slate-100 shrink-0">
                                  {formatCurrency(grupo.calcMO.total)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Subtotal Mão de obra */}
                        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-teal-50/80 dark:bg-teal-950/40 border border-teal-200/70 dark:border-teal-800/60 text-sm tabular-nums">
                          <span className="font-semibold text-teal-900 dark:text-teal-200">
                            Mão de obra — {cat.nome}
                          </span>
                          <span className="font-bold text-teal-800 dark:text-teal-300">
                            {formatCurrency(grupo.subtotalMaoObra)}
                          </span>
                        </div>
                      </div>

                      {/* Subtotal da seção + botão Salvar seção */}
                      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-900 dark:bg-slate-800 text-white tabular-nums">
                          <span className="text-xs sm:text-sm font-semibold text-slate-200">
                            Subtotal {cat.nome}
                          </span>
                          <span className="text-base sm:text-lg font-bold">
                            {formatCurrency(grupo.subtotalTotal)}
                          </span>
                        </div>

                        {erroSecao[cat.id] && (
                          <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-rose-800 dark:text-rose-200">
                            <div className="flex items-start gap-2 min-w-0 flex-1">
                              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                              <span className="break-words">{erroSecao[cat.id]}</span>
                            </div>
                            <button
                              type="button"
                              disabled={salvandoEsta}
                              onClick={() => void salvarSecao(cat.id)}
                              className="min-h-[36px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Tentar novamente</span>
                            </button>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="text-xs sm:text-sm">
                            {estaSalva && horaSalva ? (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                                <span>Seção salva às {horaSalva}</span>
                              </span>
                            ) : erroSecao[cat.id] ? (
                              <span className="inline-flex items-center gap-1.5 font-medium text-rose-600 dark:text-rose-400">
                                <AlertCircle className="w-4 h-4 shrink-0" />
                                <span>Falha ao confirmar. Cópia local mantida.</span>
                              </span>
                            ) : temMudancaPendente ? (
                              <span className="inline-flex items-center gap-1.5 font-medium text-orange-600 dark:text-orange-400">
                                <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0" />
                                <span>Alterações pendentes nesta seção</span>
                              </span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400">
                                Salve os itens vinculados a {cat.nome}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={salvandoEsta}
                            onClick={() => void salvarSecao(cat.id)}
                            className="min-h-[46px] px-4 rounded-xl border border-teal-700/30 dark:border-teal-500/40 bg-teal-50 dark:bg-teal-950/40 hover:bg-teal-100 dark:hover:bg-teal-900/50 text-teal-800 dark:text-teal-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
                          >
                            {salvandoEsta ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Save className="w-4 h-4" />
                            )}
                            <span>Salvar seção</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {/* PASSO 4: REVISÃO E ENVIO (Ordem: Serviço → Materiais → Mão de obra → Total) */}
          {etapa === 4 && (
            <div className="space-y-5">
              <section className="bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 shadow-[0_1px_3px_rgba(17,24,39,0.04)]">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                      {categoriasSelecionadas.map((c) => c.nome).join(' + ')}
                    </div>
                    <h2 className="text-lg font-bold text-[#111827] dark:text-slate-100 mt-0.5 truncate">
                      {clienteNome}
                    </h2>
                    <div className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">
                      {clienteTelefone}
                    </div>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 text-right shrink-0">
                    Preços de materiais ao cliente:{' '}
                    <strong className="block text-[#111827] dark:text-slate-200">
                      {mostrarPrecosMateriais ? 'Visíveis' : 'Ocultos'}
                    </strong>
                  </div>
                </div>

                <div className="space-y-5">
                  {resumosPorCategoria.map((grupo) => {
                    const matSub = formatSubtotalMateriais(
                      grupo.subtotalMateriais,
                      grupo.materiaisComPreco,
                      grupo.materiaisSemPreco,
                    );
                    return (
                      <div
                        key={grupo.categoria.id}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                      >
                        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-teal-700 dark:bg-teal-600 text-white flex items-center justify-center shrink-0">
                              <DynamicCategoryIcon
                                icone={grupo.categoria.icone}
                                className="w-4 h-4"
                              />
                            </span>
                            <span className="text-sm font-bold text-[#111827] dark:text-slate-100 truncate">
                              {grupo.categoria.nome}
                            </span>
                            {dirtySecoes[grupo.categoria.id] && (
                              <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0" />
                            )}
                          </div>
                          <span className="text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums shrink-0">
                            {formatCurrency(grupo.subtotalTotal)}
                          </span>
                        </div>

                        <div className="p-4 space-y-4">
                          {/* 1. Dados do serviço */}
                          {grupo.camposResumo.length > 0 && (
                            <div className="space-y-2 text-xs pb-3 border-b border-slate-100 dark:border-slate-800">
                              <div className="font-bold text-slate-700 dark:text-slate-200">
                                Dados do serviço
                              </div>
                              {grupo.camposResumo.map((c, idx) => (
                                <div key={idx} className="space-y-0.5">
                                  <div className="flex items-center justify-between gap-3">
                                    <span className="text-slate-600 dark:text-slate-400">
                                      {c.label}
                                    </span>
                                    <span className="font-semibold text-[#111827] dark:text-slate-100 tabular-nums">
                                      {c.valorFormatado}
                                    </span>
                                  </div>
                                  {c.linhasGrupo && (
                                    <div className="pl-2.5 border-l border-slate-300 dark:border-slate-700 space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                      {c.linhasGrupo.map((l, lIdx) => (
                                        <div key={lIdx}>{l}</div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {/* 2. Materiais */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 text-xs font-bold">
                              <span className="inline-flex items-center gap-1.5 text-[#111827] dark:text-slate-100">
                                <Package className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                                <span>Materiais ({grupo.materiaisPreenchidos.length})</span>
                              </span>
                              <span
                                className={`tabular-nums ${
                                  matSub.apenasAConsultar
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-[#111827] dark:text-slate-100'
                                }`}
                              >
                                {matSub.texto}
                                {matSub.complemento && (
                                  <span className="font-medium text-amber-700 dark:text-amber-400 ml-1">
                                    ({matSub.complemento})
                                  </span>
                                )}
                              </span>
                            </div>

                            {grupo.materiaisPreenchidos.length === 0 ? (
                              <div className="text-xs text-slate-500 dark:text-slate-400 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800">
                                Nenhum material listado.
                              </div>
                            ) : (
                              <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
                                {grupo.materiaisPreenchidos.map((item) => {
                                  const calc = formatItemCalculo(
                                    item.quantidade,
                                    item.unidade,
                                    item.preco_unitario,
                                  );
                                  return (
                                    <div
                                      key={item.localId}
                                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
                                    >
                                      <div className="min-w-0">
                                        <div className="font-medium text-[#111827] dark:text-slate-100 truncate">
                                          {item.descricao}
                                        </div>
                                        <div
                                          className={`text-xs tabular-nums ${
                                            calc.semPreco
                                              ? 'text-amber-700 dark:text-amber-400'
                                              : 'text-slate-500 dark:text-slate-400'
                                          }`}
                                        >
                                          {calc.semPreco
                                            ? calc.contaCompleta
                                            : `${calc.contaSemResultado} =`}
                                        </div>
                                      </div>
                                      {!calc.semPreco && (
                                        <div className="font-bold text-[#111827] dark:text-slate-100 tabular-nums shrink-0">
                                          {calc.subtotalFormatado}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {/* 3. Mão de obra (por último) */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 text-xs font-bold">
                              <span className="inline-flex items-center gap-1.5 text-[#111827] dark:text-slate-100">
                                <Hammer className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                                <span>Mão de obra ({grupo.maoDeObraPreenchida.length})</span>
                              </span>
                              <span className="text-[#111827] dark:text-slate-100 tabular-nums">
                                {formatCurrency(grupo.subtotalMaoObra)}
                              </span>
                            </div>

                            {grupo.maoDeObraPreenchida.length === 0 ? (
                              <div className="text-xs text-slate-500 dark:text-slate-400 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800">
                                Nenhuma mão de obra informada.
                              </div>
                            ) : (
                              <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
                                {grupo.maoDeObraPreenchida.map((item) => (
                                  <div
                                    key={item.localId}
                                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
                                  >
                                    <div className="min-w-0">
                                      <div className="font-medium text-[#111827] dark:text-slate-100 truncate">
                                        {item.descricao}
                                      </div>
                                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                        {grupo.configMO.modo === 'valor_fechado'
                                          ? 'Valor fechado'
                                          : `${grupo.calcMO.contaSemResultado} =`}
                                      </div>
                                    </div>
                                    <div className="font-bold text-[#111827] dark:text-slate-100 tabular-nums shrink-0">
                                      {formatCurrency(grupo.calcMO.total)}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* 4. Subtotal da seção */}
                          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-sm tabular-nums">
                            <span className="font-semibold text-slate-600 dark:text-slate-400">
                              Subtotal {grupo.categoria.nome}
                            </span>
                            <span className="font-bold text-teal-700 dark:text-teal-400">
                              {formatCurrency(grupo.subtotalTotal)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Resumo final: Materiais → Mão de obra → Total Geral */}
                {(() => {
                  const totalMatInfo = formatSubtotalMateriais(
                    totalMateriais,
                    totalMateriaisComPreco,
                    totalMateriaisSemPreco,
                  );
                  return (
                    <div className="rounded-2xl border border-teal-200 dark:border-teal-800/80 bg-teal-50/60 dark:bg-teal-950/30 p-4 space-y-2 tabular-nums">
                      <div className="flex items-center justify-between text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                        <span>Total Materiais</span>
                        <span
                          className={`font-semibold ${
                            totalMatInfo.apenasAConsultar
                              ? 'text-amber-700 dark:text-amber-400'
                              : ''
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
                      <div className="flex items-center justify-between text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                        <span>Total Mão de obra</span>
                        <span className="font-semibold">{formatCurrency(totalMaoObra)}</span>
                      </div>
                      <div className="pt-2 border-t border-teal-200/80 dark:border-teal-800/80 flex items-center justify-between">
                        <span className="text-sm sm:text-base font-bold text-teal-950 dark:text-teal-100">
                          Total Geral
                        </span>
                        <span className="text-xl sm:text-2xl font-bold text-teal-700 dark:text-teal-300">
                          {formatCurrency(valorTotal)}
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </section>

              <section className="bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_1px_3px_rgba(17,24,39,0.04)]">
                <div>
                  <h2 className="text-base font-bold text-[#111827] dark:text-slate-100">
                    Condições de pagamento e validade
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Essas informações aparecem na página do cliente, no PDF e no cálculo do QR Code Pix.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="percentual-entrada"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Percentual de entrada (%){' '}
                      <span className="text-xs font-normal text-slate-400">opcional</span>
                    </label>
                    <input
                      id="percentual-entrada"
                      type="number"
                      min="0"
                      max="100"
                      step="1"
                      inputMode="decimal"
                      value={percentualEntrada ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setPercentualEntrada(null);
                        } else {
                          const num = Math.min(100, Math.max(0, parseFloat(raw) || 0));
                          setPercentualEntrada(num);
                        }
                        marcarAlterado();
                      }}
                      placeholder="Ex: 50"
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 tabular-nums placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    {percentualEntrada !== null &&
                      percentualEntrada > 0 &&
                      percentualEntrada < 100 &&
                      (() => {
                        const baseTotal = mostrarPrecosMateriais ? valorTotal : totalMaoObra;
                        const valEntrada = round2(baseTotal * (percentualEntrada / 100));
                        const valRestante = round2(baseTotal - valEntrada);
                        return (
                          <p className="text-xs text-teal-700 dark:text-teal-400 mt-1.5 tabular-nums">
                            Entrada: <strong>{formatCurrency(valEntrada)}</strong> · Restante:{' '}
                            <strong>{formatCurrency(valRestante)}</strong>
                          </p>
                        );
                      })()}
                  </div>

                  <div>
                    <label
                      htmlFor="validade-dias"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Validade do orçamento (dias)
                    </label>
                    <input
                      id="validade-dias"
                      type="number"
                      min="1"
                      max="365"
                      step="1"
                      inputMode="numeric"
                      value={validadeDias}
                      onChange={(e) => {
                        const num = Math.min(365, Math.max(1, parseInt(e.target.value, 10) || 15));
                        setValidadeDias(num);
                        marcarAlterado();
                      }}
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="condicoes-pagamento"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Condições de pagamento{' '}
                    <span className="text-xs font-normal text-slate-400">opcional</span>
                  </label>
                  <textarea
                    id="condicoes-pagamento"
                    rows={2}
                    value={condicoesPagamento}
                    onChange={(e) => {
                      setCondicoesPagamento(e.target.value);
                      marcarAlterado();
                    }}
                    placeholder="Ex: 50% na aprovação e 50% na entrega do serviço, ou até 6x no cartão."
                    className="w-full p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="obs-orcamento"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Observações gerais{' '}
                    <span className="text-xs font-normal text-slate-400">opcional</span>
                  </label>
                  <textarea
                    id="obs-orcamento"
                    rows={2}
                    value={observacoes}
                    onChange={(e) => {
                      setObservacoes(e.target.value);
                      marcarAlterado();
                    }}
                    placeholder="Ex: Prazo de execução de 3 dias úteis. Proteção de móveis inclusa."
                    className="w-full p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </section>

              <button
                type="button"
                onClick={() => setPdfPreviewAberto(true)}
                className="w-full min-h-[48px] px-5 rounded-2xl border border-teal-300 dark:border-teal-700 bg-teal-50/70 dark:bg-teal-950/40 hover:bg-teal-100/80 dark:hover:bg-teal-950/60 text-teal-800 dark:text-teal-200 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <FileDown className="w-4 h-4 shrink-0" />
                <span>Exportar PDF</span>
              </button>

              {confirmandoEnvio && (
                <div className="bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-2xl p-4 sm:p-5 space-y-3">
                  <p className="text-sm font-semibold text-teal-950 dark:text-teal-100">
                    Deseja enviar este orçamento ao cliente agora? O status passará de rascunho para
                    pendente e o link público ficará pronto para envio.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={enviando}
                      onClick={() => setConfirmandoEnvio(false)}
                      className="min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm font-semibold cursor-pointer"
                    >
                      Revisar mais
                    </button>
                    <button
                      type="button"
                      disabled={enviando}
                      onClick={() => void confirmarEnvioAoCliente()}
                      className="min-h-[48px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      <span>{enviando ? 'Enviando...' : 'Sim, enviar ao cliente'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Banner temporário para Desfazer remoção de seção */}
      <AnimatePresence>
        {secaoRemovidaUndo && (
          <motion.div
            initial={{opacity: 0, y: 16}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: 16}}
            className="fixed bottom-24 left-4 right-4 md:left-72 md:right-8 z-50 max-w-md mx-auto bg-[#111827] dark:bg-slate-900 border border-slate-700 text-white rounded-2xl px-4 py-3 shadow-xl flex items-center justify-between gap-3"
          >
            <div className="text-xs sm:text-sm min-w-0 truncate">
              Seção <strong>{secaoRemovidaUndo.nome}</strong> removida.
            </div>
            <button
              type="button"
              onClick={desfazerRemocaoSecao}
              className="min-h-[40px] px-3.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Desfazer</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal de confirmação para remover seção */}
      <AnimatePresence>
        {secaoConfirmarRemocao && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setSecaoConfirmarRemocao(null)}
          >
            <motion.div
              initial={{opacity: 0, scale: 0.95}}
              animate={{opacity: 1, scale: 1}}
              exit={{opacity: 0, scale: 0.95}}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl"
            >
              <div>
                <h3 className="text-base font-bold text-[#111827] dark:text-slate-100">
                  Remover seção {secaoConfirmarRemocao.nome}?
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Os campos e itens dessa seção sairão do orçamento. Você poderá desfazer por alguns
                  segundos.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setSecaoConfirmarRemocao(null)}
                  className="min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmarRemocaoSecao}
                  className="min-h-[48px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
                >
                  Remover
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal de confirmação ao sair com alterações não salvas */}
      <AnimatePresence>
        {modalSaidaAberto && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setModalSaidaAberto(false)}
          >
            <motion.div
              initial={{opacity: 0, scale: 0.95}}
              animate={{opacity: 1, scale: 1}}
              exit={{opacity: 0, scale: 0.95}}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl"
            >
              <div>
                <h3 className="text-base font-bold text-[#111827] dark:text-slate-100">
                  Você tem alterações não salvas
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                  O que deseja fazer antes de sair desta tela?
                </p>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={salvandoParaSair}
                  onClick={() => void handleConfirmarSalvarESair()}
                  className="w-full min-h-[48px] rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {salvandoParaSair ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>{salvandoParaSair ? 'Salvando...' : 'Salvar rascunho'}</span>
                </button>
                <button
                  type="button"
                  disabled={salvandoParaSair}
                  onClick={handleDescartarESair}
                  className="w-full min-h-[48px] rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-sm font-semibold cursor-pointer"
                >
                  Descartar
                </button>
                <button
                  type="button"
                  disabled={salvandoParaSair}
                  onClick={() => {
                    pendingExitActionRef.current = null;
                    setModalSaidaAberto(false);
                  }}
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Continuar editando</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Barra fixa inferior com Total + Indicador + Navegação */}
      <div className="fixed bottom-0 left-0 right-0 md:left-64 z-40 bg-white/95 dark:bg-[#131924]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-4 py-3 pb-safe">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              {etapa === 4 ? 'Total geral' : 'Total parcial'}
              {categoriasSelecionadas.length > 1
                ? ` (${categoriasSelecionadas.length} cat.)`
                : ''}
              {totalMateriaisSemPreco > 0 && (
                <span className="text-amber-600 dark:text-amber-400 ml-1">
                  · +{totalMateriaisSemPreco} a consultar
                </span>
              )}
            </div>
            <div className="text-lg sm:text-xl font-bold text-[#111827] dark:text-slate-100 tabular-nums truncate">
              {formatCurrency(valorTotal)}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {etapa > 1 && (
              <button
                type="button"
                onClick={() => void voltarEtapa()}
                className="min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer active:scale-[0.98] transition-all"
              >
                Voltar
              </button>
            )}

            {etapa < 4 ? (
              <button
                type="button"
                disabled={estadoSalvamento === 'saving' && etapa === 1}
                onClick={() => void avancarEtapa()}
                className="min-h-[48px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap"
              >
                {estadoSalvamento === 'saving' && etapa === 1 ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Criando...</span>
                  </>
                ) : (
                  <>
                    <span>Próximo</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={enviando}
                onClick={tentarEnviarAoCliente}
                className="min-h-[48px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>{enviando ? 'Enviando...' : 'Enviar ao cliente'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {pdfPreviewAberto && (() => {
        const snap = montarDadosSnapshot();
        const todosItensPreview: ItemOrcamento[] = [];
        for (const catId of categoriaIds) {
          todosItensPreview.push(
            ...construirItensParaCategoria(rascunhoId || 'rascunho', catId, materiais, maoDeObra),
          );
        }
        const orcPreview: Orcamento = {
          id: rascunhoId || 'rascunho',
          numero: rascunhoNumero ?? rascunhoInicial?.numero ?? null,
          profissional_id: userId,
          categoria: categoriaIds[0] || '',
          token_publico: rascunhoToken || '',
          cliente_nome: clienteNome.trim() || 'Cliente',
          cliente_telefone: clienteTelefone.trim(),
          status: rascunhoInicial?.status || 'rascunho',
          responsavel_materiais: rascunhoInicial?.responsavel_materiais ?? null,
          dados_categoria: snap.dadosAgrupados,
          mostrar_precos_materiais: mostrarPrecosMateriais,
          entrada_percentual: snap.pctEntradaValido,
          condicoes_pagamento: condicoesPagamento.trim() || null,
          validade_dias: snap.validadeFinal,
          total_materiais: snap.totalMat,
          total_mao_de_obra: snap.totalMO,
          total: snap.totalGeral,
          observacoes: observacoes.trim() || null,
          respondido_em: null,
          created_at: rascunhoInicial?.created_at || new Date().toISOString(),
          atualizado_em: new Date().toISOString(),
          itens_orcamento: todosItensPreview,
        };
        return (
          <PdfPreviewModal
            aberto={pdfPreviewAberto}
            orcamento={orcPreview}
            itens={todosItensPreview}
            perfil={perfil}
            categorias={categorias}
            formasPagamento={formasPagamento}
            onClose={() => setPdfPreviewAberto(false)}
          />
        );
      })()}
    </div>
  );
}
