import {
  ArrowLeft,
  ArrowRight,
  Check,
  CopyPlus,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  Send,
  Settings,
  Trash2,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useEffect, useMemo, useState} from 'react';
import {CurrencyInput} from './CurrencyInput';
import {DynamicCategoryIcon} from './DynamicCategoryIcon';
import {DynamicFieldsRenderer} from './DynamicFieldsRenderer';
import {
  criarEstadoInicialDadosCategoria,
  extrairDadosPorCategoria,
  extrairIdsCategoriasDoOrcamento,
  formatarDadosCategoriaParaExibicao,
  normalizarCamposJson,
  round2,
  validarDadosCategoria,
} from '../lib/dynamicFields';
import {formatCurrency, generatePublicToken, maskPhoneBR} from '../lib/format';
import {getSupabase} from '../lib/supabase';
import type {Categoria, ItemOrcamento, Orcamento, Perfil} from '../types/orcamento';

interface OrcamentoFormViewProps {
  userId: string;
  perfil: Perfil | null;
  categorias: Categoria[];
  orcamentosExistentes: Orcamento[];
  orcamentoInicialParaDuplicar: Orcamento | null;
  onLimparDuplicacao: () => void;
  onVoltar: () => void;
  onIrParaPerfil: () => void;
  onOrcamentoSalvo: (orcamento: Orcamento, itens: ItemOrcamento[]) => void;
}

interface MaterialEditavel {
  localId: string;
  categoria: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  preco_unitario: number | null;
}

interface MaoObraEditavel {
  localId: string;
  categoria: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  preco_unitario: number | null;
}

interface RascunhoOrcamento {
  etapa: number;
  categoriaIds?: string[];
  categoriaId?: string;
  clienteNome: string;
  clienteTelefone: string;
  dadosPorCategoria?: Record<string, Record<string, unknown>>;
  dadosCategoria?: Record<string, unknown>;
  materiais: MaterialEditavel[];
  maoDeObra: MaoObraEditavel[];
  mostrarPrecosMateriais: boolean;
  observacoes: string;
  atualizadoEm: number;
}

const ETAPAS = [
  {numero: 1, titulo: 'Cliente'},
  {numero: 2, titulo: 'Serviço'},
  {numero: 3, titulo: 'Materiais'},
  {numero: 4, titulo: 'Revisão'},
] as const;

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

export function OrcamentoFormView({
  userId,
  perfil,
  categorias,
  orcamentosExistentes,
  orcamentoInicialParaDuplicar,
  onLimparDuplicacao,
  onVoltar,
  onIrParaPerfil,
  onOrcamentoSalvo,
}: OrcamentoFormViewProps) {
  const draftKey = `orcaobra_rascunho_${userId}`;

  const categoriasHabilitadas = useMemo(() => {
    const ids = perfil?.categorias_habilitadas || [];
    return categorias.filter((c) => ids.includes(c.id));
  }, [categorias, perfil?.categorias_habilitadas]);

  const apenasUmaCategoria = categoriasHabilitadas.length === 1;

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
  const [observacoes, setObservacoes] = useState('');
  const [materiais, setMateriais] = useState<MaterialEditavel[]>(() =>
    categoriasHabilitadas[0] ? [criarMaterialVazio(categoriasHabilitadas[0].id)] : [],
  );
  const [maoDeObra, setMaoDeObra] = useState<MaoObraEditavel[]>(() =>
    categoriasHabilitadas[0] ? [criarMaoObraVazia(categoriasHabilitadas[0].id)] : [],
  );

  const [rascunhoCarregado, setRascunhoCarregado] = useState(false);
  const [temRascunhoSalvo, setTemRascunhoSalvo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [confirmandoEnvio, setConfirmandoEnvio] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [duplicarMenuAberto, setDuplicarMenuAberto] = useState(false);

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

  const aplicarDadosDeOrcamento = (base: Orcamento, iniciarNaEtapa = 1) => {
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
    const mats: MaterialEditavel[] = itens
      .filter((i) => i.tipo === 'material')
      .map((i) => {
        const catItem =
          i.categoria && finaisIds.includes(i.categoria) ? i.categoria : defaultCat;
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

    setEtapa(iniciarNaEtapa);
    setCategoriaIds(finaisIds);
    setClienteNome(base.cliente_nome);
    setClienteTelefone(base.cliente_telefone);
    setDadosPorCategoria(nextDados);
    setMostrarPrecosMateriais(base.mostrar_precos_materiais !== false);
    setObservacoes(base.observacoes || '');
    setMateriais(filledMats);
    setMaoDeObra(filledServs);
    setDuplicarMenuAberto(false);
    setErro(null);
  };

  // Carrega duplicação explícita ou rascunho automático do localStorage
  useEffect(() => {
    if (orcamentoInicialParaDuplicar) {
      aplicarDadosDeOrcamento(orcamentoInicialParaDuplicar, 1);
      setRascunhoCarregado(true);
      onLimparDuplicacao();
      return;
    }

    try {
      const saved = window.localStorage.getItem(draftKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<RascunhoOrcamento>;
        if (parsed && typeof parsed === 'object') {
          if (parsed.etapa && parsed.etapa >= 1 && parsed.etapa <= 4) {
            setEtapa(parsed.etapa);
          }

          let restoredIds: string[] = [];
          if (Array.isArray(parsed.categoriaIds)) {
            restoredIds = parsed.categoriaIds.filter((id) =>
              categoriasHabilitadas.some((c) => c.id === id),
            );
          } else if (
            parsed.categoriaId &&
            categoriasHabilitadas.some((c) => c.id === parsed.categoriaId)
          ) {
            restoredIds = [parsed.categoriaId];
          }
          if (restoredIds.length > 0) {
            setCategoriaIds(restoredIds);
          }

          const fallbackCat = restoredIds[0] || categoriasHabilitadas[0]?.id || '';

          if (parsed.dadosPorCategoria && typeof parsed.dadosPorCategoria === 'object') {
            setDadosPorCategoria(parsed.dadosPorCategoria);
          } else if (
            parsed.dadosCategoria &&
            typeof parsed.dadosCategoria === 'object' &&
            fallbackCat
          ) {
            setDadosPorCategoria({[fallbackCat]: parsed.dadosCategoria});
          }

          if (typeof parsed.clienteNome === 'string') setClienteNome(parsed.clienteNome);
          if (typeof parsed.clienteTelefone === 'string') {
            setClienteTelefone(parsed.clienteTelefone);
          }
          if (Array.isArray(parsed.materiais) && parsed.materiais.length > 0) {
            setMateriais(
              parsed.materiais.map((m) => ({
                ...m,
                categoria: m.categoria || fallbackCat,
              })),
            );
          }
          if (Array.isArray(parsed.maoDeObra) && parsed.maoDeObra.length > 0) {
            setMaoDeObra(
              parsed.maoDeObra.map((s) => ({
                ...s,
                categoria: s.categoria || fallbackCat,
              })),
            );
          }
          if (typeof parsed.mostrarPrecosMateriais === 'boolean') {
            setMostrarPrecosMateriais(parsed.mostrarPrecosMateriais);
          }
          if (typeof parsed.observacoes === 'string') setObservacoes(parsed.observacoes);
          setTemRascunhoSalvo(true);
        }
      }
    } catch {
      // Ignora rascunho corrompido
    } finally {
      setRascunhoCarregado(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orcamentoInicialParaDuplicar, draftKey]);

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
    if (!rascunhoCarregado || categoriasSelecionadas.length === 0) return;

    let alterouDados = false;
    const nextDados = {...dadosPorCategoria};
    let nextMats = materiais;
    let nextServs = maoDeObra;
    let alterouMats = false;
    let alterouServs = false;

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
    }

    if (alterouDados) setDadosPorCategoria(nextDados);
    if (alterouMats) setMateriais(nextMats);
    if (alterouServs) setMaoDeObra(nextServs);
  }, [rascunhoCarregado, categoriasSelecionadas, dadosPorCategoria, materiais, maoDeObra]);

  const handleToggleCategoria = (catId: string) => {
    setErro(null);
    if (categoriaIds.includes(catId)) {
      if (categoriaIds.length === 1) {
        setErro('Selecione pelo menos uma categoria para o orçamento.');
        return;
      }
      setCategoriaIds((prev) => prev.filter((id) => id !== catId));
    } else {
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
    }
  };

  // Salva rascunho automaticamente a cada mudança
  useEffect(() => {
    if (!rascunhoCarregado) return;
    try {
      const payload: RascunhoOrcamento = {
        etapa,
        categoriaIds,
        clienteNome,
        clienteTelefone,
        dadosPorCategoria,
        materiais,
        maoDeObra,
        mostrarPrecosMateriais,
        observacoes,
        atualizadoEm: Date.now(),
      };
      window.localStorage.setItem(draftKey, JSON.stringify(payload));
      setTemRascunhoSalvo(true);
    } catch {
      // Ignora erro de quota
    }
  }, [
    rascunhoCarregado,
    draftKey,
    etapa,
    categoriaIds,
    clienteNome,
    clienteTelefone,
    dadosPorCategoria,
    materiais,
    maoDeObra,
    mostrarPrecosMateriais,
    observacoes,
  ]);

  const limparRascunho = () => {
    window.localStorage.removeItem(draftKey);
    const primeiraId = categoriasHabilitadas[0]?.id || '';
    const primeiraCat = categoriasHabilitadas[0];
    const campos = primeiraCat ? normalizarCamposJson(primeiraCat.campos) : [];

    setEtapa(1);
    setCategoriaIds(primeiraId ? [primeiraId] : []);
    setClienteNome('');
    setClienteTelefone('');
    setDadosPorCategoria(
      primeiraId ? {[primeiraId]: criarEstadoInicialDadosCategoria(campos)} : {},
    );
    setMateriais(primeiraId ? [criarMaterialVazio(primeiraId)] : []);
    setMaoDeObra(primeiraId ? [criarMaoObraVazia(primeiraId)] : []);
    setMostrarPrecosMateriais(true);
    setObservacoes('');
    setTemRascunhoSalvo(false);
    setErro(null);
  };

  // Cálculos apenas dos itens pertencentes às categorias selecionadas
  const resumosPorCategoria = useMemo(() => {
    return categoriasSelecionadas.map((cat) => {
      const matsCat = materiais.filter((m) => m.categoria === cat.id);
      const servsCat = maoDeObra.filter((s) => s.categoria === cat.id);

      const subtotalMateriais = round2(
        matsCat.reduce((acc, item) => {
          if (item.preco_unitario === null || item.preco_unitario === undefined) return acc;
          return acc + (Number(item.quantidade) || 0) * item.preco_unitario;
        }, 0),
      );
      const subtotalMaoObra = round2(
        servsCat.reduce(
          (acc, item) => acc + (Number(item.quantidade) || 0) * (Number(item.preco_unitario) || 0),
          0,
        ),
      );
      const materiaisSemPreco = matsCat.filter(
        (m) =>
          m.descricao.trim() !== '' &&
          (m.preco_unitario === null || m.preco_unitario === undefined),
      ).length;

      return {
        categoria: cat,
        materiais: matsCat,
        maoDeObra: servsCat,
        materiaisPreenchidos: matsCat.filter((m) => m.descricao.trim() !== ''),
        maoDeObraPreenchida: servsCat.filter((s) => s.descricao.trim() !== ''),
        subtotalMateriais,
        subtotalMaoObra,
        subtotalTotal: round2(subtotalMateriais + subtotalMaoObra),
        materiaisSemPreco,
        camposResumo: formatarDadosCategoriaParaExibicao(dadosPorCategoria[cat.id] || {}, cat),
      };
    });
  }, [categoriasSelecionadas, materiais, maoDeObra, dadosPorCategoria]);

  const totalMateriais = useMemo(
    () => round2(resumosPorCategoria.reduce((acc, r) => acc + r.subtotalMateriais, 0)),
    [resumosPorCategoria],
  );

  const totalMaoObra = useMemo(
    () => round2(resumosPorCategoria.reduce((acc, r) => acc + r.subtotalMaoObra, 0)),
    [resumosPorCategoria],
  );

  const valorTotal = round2(totalMateriais + totalMaoObra);

  const validarEtapa = (numEtapa: number): string | null => {
    if (numEtapa === 1) {
      if (categoriasSelecionadas.length === 0) {
        return 'Escolha pelo menos uma categoria de serviço.';
      }
      if (!clienteNome.trim()) return 'Informe o nome do cliente.';
      if (!clienteTelefone.trim()) return 'Informe o telefone ou WhatsApp do cliente.';
    }
    if (numEtapa === 2) {
      for (const cat of categoriasSelecionadas) {
        const campos = normalizarCamposJson(cat.campos);
        const dados = dadosPorCategoria[cat.id] || {};
        const erroCampos = validarDadosCategoria(campos, dados);
        if (erroCampos) {
          return categoriasSelecionadas.length > 1
            ? `${cat.nome}: ${erroCampos}`
            : erroCampos;
        }
      }
    }
    return null;
  };

  const avancarEtapa = () => {
    setErro(null);
    const msg = validarEtapa(etapa);
    if (msg) {
      setErro(msg);
      return;
    }
    setEtapa((prev) => Math.min(4, prev + 1));
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const voltarEtapa = () => {
    setErro(null);
    setConfirmandoEnvio(false);
    setEtapa((prev) => Math.max(1, prev - 1));
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const finalizarESalvar = async () => {
    setErro(null);
    const err1 = validarEtapa(1);
    if (err1) {
      setEtapa(1);
      setErro(err1);
      return;
    }
    const err2 = validarEtapa(2);
    if (err2) {
      setEtapa(2);
      setErro(err2);
      return;
    }
    if (categoriasSelecionadas.length === 0) return;

    setSalvando(true);
    try {
      const supabase = getSupabase();
      const tokenPublico = generatePublicToken();

      // Agrupa respostas em orcamentos.dados_categoria pelo id da categoria
      const dadosAgrupados: Record<string, Record<string, unknown>> = {};
      for (const cat of categoriasSelecionadas) {
        dadosAgrupados[cat.id] = dadosPorCategoria[cat.id] || {};
      }

      const {data: orcamentoCriado, error: orcError} = await supabase
        .from('orcamentos')
        .insert({
          profissional_id: userId,
          categoria: categoriasSelecionadas[0].id,
          token_publico: tokenPublico,
          cliente_nome: clienteNome.trim(),
          cliente_telefone: clienteTelefone.trim(),
          status: 'pendente',
          dados_categoria: dadosAgrupados,
          mostrar_precos_materiais: mostrarPrecosMateriais,
          total_materiais: totalMateriais,
          total_mao_obra: totalMaoObra,
          valor_total: valorTotal,
          observacoes: observacoes.trim() || null,
        })
        .select()
        .single();

      if (orcError) throw orcError;

      // Cada item de itens_orcamento guarda sua coluna categoria
      const itensParaInserir: Omit<ItemOrcamento, 'id'>[] = [];
      let ordemMat = 0;
      let ordemServ = 100;

      for (const cat of categoriasSelecionadas) {
        const matsCat = materiais.filter(
          (m) => m.categoria === cat.id && m.descricao.trim() !== '',
        );
        for (const m of matsCat) {
          const qtd = Math.max(0, Number(m.quantidade) || 0);
          const preco =
            m.preco_unitario === null || m.preco_unitario === undefined
              ? null
              : Math.max(0, Number(m.preco_unitario));
          itensParaInserir.push({
            orcamento_id: orcamentoCriado.id,
            profissional_id: userId,
            categoria: cat.id,
            tipo: 'material',
            descricao: m.descricao.trim(),
            unidade: m.unidade.trim() || 'un',
            quantidade: qtd,
            preco_unitario: preco,
            subtotal: preco === null ? null : round2(qtd * preco),
            ordem: ordemMat++,
          });
        }

        const servsCat = maoDeObra.filter(
          (s) => s.categoria === cat.id && s.descricao.trim() !== '',
        );
        for (const s of servsCat) {
          const qtd = Math.max(0, Number(s.quantidade) || 0);
          const preco = Math.max(0, Number(s.preco_unitario) || 0);
          itensParaInserir.push({
            orcamento_id: orcamentoCriado.id,
            profissional_id: userId,
            categoria: cat.id,
            tipo: 'mao_de_obra',
            descricao: s.descricao.trim(),
            unidade: s.unidade.trim() || 'un',
            quantidade: qtd,
            preco_unitario: preco,
            subtotal: round2(qtd * preco),
            ordem: ordemServ++,
          });
        }
      }

      let itensSalvos: ItemOrcamento[] = [];
      if (itensParaInserir.length > 0) {
        const {data: insertedItems, error: itensError} = await supabase
          .from('itens_orcamento')
          .insert(itensParaInserir)
          .select();

        if (itensError) throw itensError;
        itensSalvos = (insertedItems || []) as ItemOrcamento[];
      }

      window.localStorage.removeItem(draftKey);
      onOrcamentoSalvo(
        {...(orcamentoCriado as Orcamento), itens_orcamento: itensSalvos},
        itensSalvos,
      );
    } catch {
      setErro(
        'Não foi possível salvar o orçamento agora. Verifique sua conexão e tente novamente.',
      );
    } finally {
      setSalvando(false);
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

  return (
    <div className="max-w-3xl mx-auto space-y-5 pb-32 md:pb-28">
      {/* Cabeçalho do Wizard */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onVoltar}
            aria-label="Voltar ao início"
            className="min-h-[48px] min-w-[48px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#111827] dark:text-slate-100 truncate">
              Novo Orçamento
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {apenasUmaCategoria
                ? `${categoriasHabilitadas[0].nome} · Etapa ${etapa} de 4`
                : temRascunhoSalvo
                  ? 'Rascunho salvo automaticamente'
                  : `Etapa ${etapa} de 4 · ${ETAPAS[etapa - 1].titulo}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {orcamentosExistentes.length > 0 && etapa === 1 && (
            <button
              type="button"
              onClick={() => setDuplicarMenuAberto((prev) => !prev)}
              className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131924] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <CopyPlus className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>Duplicar anterior</span>
            </button>
          )}
          {temRascunhoSalvo && (
            <button
              type="button"
              onClick={limparRascunho}
              title="Limpar rascunho"
              aria-label="Limpar rascunho"
              className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131924] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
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
            {orcamentosExistentes.slice(0, 6).map((orc) => (
              <button
                key={orc.id}
                type="button"
                onClick={() => aplicarDadosDeOrcamento(orc, 1)}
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
                  {formatCurrency(orc.valor_total)}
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
            return (
              <button
                key={item.numero}
                type="button"
                onClick={() => {
                  if (item.numero <= etapa) {
                    setErro(null);
                    setEtapa(item.numero);
                  }
                }}
                disabled={item.numero > etapa}
                className={`flex flex-col items-start gap-1.5 text-left transition-opacity ${
                  item.numero <= etapa ? 'cursor-pointer' : 'cursor-default opacity-60'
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
                      : concluido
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
          className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-sm text-rose-800 dark:text-rose-200"
        >
          {erro}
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
          {/* PASSO 1: CLIENTE (e seleção múltipla de categorias quando o profissional tem > 1) */}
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
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Nome do cliente
                    </label>
                    <input
                      id="cliente-nome"
                      type="text"
                      value={clienteNome}
                      onChange={(e) => setClienteNome(e.target.value)}
                      placeholder="Ex: Maria Oliveira"
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base text-[#111827] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-transparent"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cliente-telefone"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Telefone / WhatsApp
                    </label>
                    <input
                      id="cliente-telefone"
                      type="tel"
                      inputMode="tel"
                      value={clienteTelefone}
                      onChange={(e) => setClienteTelefone(maskPhoneBR(e.target.value))}
                      placeholder="(11) 99999-9999"
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base text-[#111827] dark:text-slate-100 tabular-nums placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-transparent"
                      required
                    />
                  </div>
                </div>
              </section>

              {/* Só mostra a escolha de categoria se o profissional atender mais de uma */}
              {!apenasUmaCategoria && (
                <section className="bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_1px_3px_rgba(17,24,39,0.04)]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-[#111827] dark:text-slate-100">
                        Categorias deste orçamento
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Escolha uma ou mais categorias habilitadas no seu perfil (ex.: pintura +
                        elétrica na mesma obra)
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-teal-700 dark:text-teal-400 tabular-nums shrink-0 pt-0.5">
                      {categoriaIds.length}{' '}
                      {categoriaIds.length === 1 ? 'marcada' : 'marcadas'}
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

          {/* PASSO 2: FORMULÁRIO + MÃO DE OBRA POR CATEGORIA (uma seção própria para cada) */}
          {etapa === 2 && (
            <div className="space-y-5">
              {resumosPorCategoria.map((grupo) => {
                const cat = grupo.categoria;
                const camposCat = normalizarCamposJson(cat.campos);
                const dadosCat = dadosPorCategoria[cat.id] || {};
                const servsCat = grupo.maoDeObra;

                return (
                  <section
                    key={cat.id}
                    className="bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(17,24,39,0.04)]"
                  >
                    {/* Cabeçalho da seção da categoria */}
                    <div className="px-5 py-4 bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-teal-700 dark:bg-teal-600 text-white flex items-center justify-center shrink-0">
                          <DynamicCategoryIcon icone={cat.icone} className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h2 className="text-base font-bold text-[#111827] dark:text-slate-100 truncate">
                            {cat.nome}
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Especificações e mão de obra
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Mão de obra
                        </div>
                        <div className="text-sm sm:text-base font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                          {formatCurrency(grupo.subtotalMaoObra)}
                        </div>
                      </div>
                    </div>

                    <div className="p-5 sm:p-6 space-y-6">
                      {/* Formulário dinâmico da categoria */}
                      {camposCat.length > 0 && (
                        <div className="space-y-3">
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Campos opcionais podem ficar em branco
                          </p>
                          <DynamicFieldsRenderer
                            campos={camposCat}
                            dados={dadosCat}
                            onChange={(novosDados) =>
                              setDadosPorCategoria((prev) => ({
                                ...prev,
                                [cat.id]: novosDados,
                              }))
                            }
                          />
                        </div>
                      )}

                      {/* Mão de obra desta categoria */}
                      <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-bold text-[#111827] dark:text-slate-100">
                            Mão de obra — {cat.nome}
                          </h3>
                          <button
                            type="button"
                            onClick={() =>
                              setMaoDeObra((prev) => [...prev, criarMaoObraVazia(cat.id)])
                            }
                            className="min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-[#111827] dark:text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Adicionar serviço</span>
                          </button>
                        </div>

                        <div className="space-y-3">
                          {servsCat.map((item, idx) => {
                            const sub =
                              (Number(item.quantidade) || 0) * (Number(item.preco_unitario) || 0);
                            return (
                              <div
                                key={item.localId}
                                className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3 bg-slate-50/70 dark:bg-slate-900/50"
                              >
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    aria-label={`Descrição do serviço ${idx + 1} de ${cat.nome}`}
                                    value={item.descricao}
                                    onChange={(e) =>
                                      setMaoDeObra((prev) =>
                                        prev.map((m) =>
                                          m.localId === item.localId
                                            ? {...m, descricao: e.target.value}
                                            : m,
                                        ),
                                      )
                                    }
                                    placeholder={`Ex: Execução de ${cat.nome.toLowerCase()}, instalação, acabamento...`}
                                    className="flex-1 min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                                  />
                                  {servsCat.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setMaoDeObra((prev) =>
                                          prev.filter((m) => m.localId !== item.localId),
                                        )
                                      }
                                      aria-label="Remover serviço"
                                      className="min-h-[48px] min-w-[48px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-500 hover:text-rose-600 flex items-center justify-center cursor-pointer transition-colors"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>

                                <div className="grid grid-cols-12 gap-2.5 items-end">
                                  <div className="col-span-4 sm:col-span-3">
                                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                      Qtd.
                                    </label>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      inputMode="decimal"
                                      value={item.quantidade}
                                      onChange={(e) =>
                                        setMaoDeObra((prev) =>
                                          prev.map((m) =>
                                            m.localId === item.localId
                                              ? {
                                                  ...m,
                                                  quantidade: Math.max(
                                                    0,
                                                    parseFloat(e.target.value) || 0,
                                                  ),
                                                }
                                              : m,
                                          ),
                                        )
                                      }
                                      className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                                    />
                                  </div>
                                  <div className="col-span-3 sm:col-span-2">
                                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                      Un.
                                    </label>
                                    <input
                                      type="text"
                                      value={item.unidade}
                                      onChange={(e) =>
                                        setMaoDeObra((prev) =>
                                          prev.map((m) =>
                                            m.localId === item.localId
                                              ? {...m, unidade: e.target.value}
                                              : m,
                                          ),
                                        )
                                      }
                                      className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                                    />
                                  </div>
                                  <div className="col-span-5 sm:col-span-4">
                                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                      Valor unitário
                                    </label>
                                    <CurrencyInput
                                      value={item.preco_unitario}
                                      onChange={(val) =>
                                        setMaoDeObra((prev) =>
                                          prev.map((m) =>
                                            m.localId === item.localId
                                              ? {...m, preco_unitario: val ?? 0}
                                              : m,
                                          ),
                                        )
                                      }
                                    />
                                  </div>
                                  <div className="col-span-12 sm:col-span-3 text-right sm:pb-3">
                                    <span className="text-xs text-slate-500 dark:text-slate-400 sm:hidden mr-2">
                                      Subtotal:
                                    </span>
                                    <span className="text-sm font-bold text-[#111827] dark:text-slate-100 tabular-nums">
                                      {formatCurrency(sub)}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {/* PASSO 3: MATERIAIS AGRUPADOS POR CATEGORIA */}
          {etapa === 3 && (
            <div className="space-y-5">
              {/* Toggle global: Mostrar preços dos materiais */}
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
                  onClick={() => setMostrarPrecosMateriais((prev) => !prev)}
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

                return (
                  <section
                    key={cat.id}
                    className="bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(17,24,39,0.04)]"
                  >
                    <div className="px-5 py-4 bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-teal-700 dark:bg-teal-600 text-white flex items-center justify-center shrink-0">
                          <DynamicCategoryIcon icone={cat.icone} className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h2 className="text-base font-bold text-[#111827] dark:text-slate-100 truncate">
                            Materiais — {cat.nome}
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Preço unitário opcional (vazio = &quot;preço a consultar&quot;)
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                          {formatCurrency(grupo.subtotalMateriais)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setMateriais((prev) => [...prev, criarMaterialVazio(cat.id)])
                          }
                          className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-[#111827] dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Adicionar</span>
                        </button>
                      </div>
                    </div>

                    <div className="p-5 sm:p-6 space-y-3">
                      {matsCat.map((item, idx) => {
                        const temPreco =
                          item.preco_unitario !== null && item.preco_unitario !== undefined;
                        const sub = temPreco
                          ? (Number(item.quantidade) || 0) * Number(item.preco_unitario)
                          : null;
                        return (
                          <div
                            key={item.localId}
                            className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3 bg-slate-50/70 dark:bg-slate-900/50"
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                aria-label={`Descrição do material ${idx + 1} de ${cat.nome}`}
                                value={item.descricao}
                                onChange={(e) =>
                                  setMateriais((prev) =>
                                    prev.map((m) =>
                                      m.localId === item.localId
                                        ? {...m, descricao: e.target.value}
                                        : m,
                                    ),
                                  )
                                }
                                placeholder="Descrição do material (opcional)"
                                className="flex-1 min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                              />
                              {matsCat.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMateriais((prev) =>
                                      prev.filter((m) => m.localId !== item.localId),
                                    )
                                  }
                                  aria-label="Remover material"
                                  className="min-h-[48px] min-w-[48px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-500 hover:text-rose-600 flex items-center justify-center cursor-pointer transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>

                            <div className="grid grid-cols-12 gap-2.5 items-end">
                              <div className="col-span-4 sm:col-span-3">
                                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                  Qtd.
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  inputMode="decimal"
                                  value={item.quantidade}
                                  onChange={(e) =>
                                    setMateriais((prev) =>
                                      prev.map((m) =>
                                        m.localId === item.localId
                                          ? {
                                              ...m,
                                              quantidade: Math.max(
                                                0,
                                                parseFloat(e.target.value) || 0,
                                              ),
                                            }
                                          : m,
                                      ),
                                    )
                                  }
                                  className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                                />
                              </div>
                              <div className="col-span-3 sm:col-span-2">
                                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                  Un.
                                </label>
                                <input
                                  type="text"
                                  value={item.unidade}
                                  onChange={(e) =>
                                    setMateriais((prev) =>
                                      prev.map((m) =>
                                        m.localId === item.localId
                                          ? {...m, unidade: e.target.value}
                                          : m,
                                      ),
                                    )
                                  }
                                  className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                                />
                              </div>
                              <div className="col-span-5 sm:col-span-4">
                                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                  Preço unit.{' '}
                                  <span className="font-normal opacity-75">opcional</span>
                                </label>
                                <CurrencyInput
                                  optional
                                  value={item.preco_unitario}
                                  placeholder="A consultar"
                                  onChange={(val) =>
                                    setMateriais((prev) =>
                                      prev.map((m) =>
                                        m.localId === item.localId
                                          ? {...m, preco_unitario: val}
                                          : m,
                                      ),
                                    )
                                  }
                                />
                              </div>
                              <div className="col-span-12 sm:col-span-3 text-right sm:pb-3">
                                <span className="text-xs text-slate-500 dark:text-slate-400 sm:hidden mr-2">
                                  Subtotal:
                                </span>
                                <span
                                  className={`text-sm font-bold tabular-nums ${
                                    sub === null
                                      ? 'text-amber-600 dark:text-amber-400 text-xs'
                                      : 'text-[#111827] dark:text-slate-100'
                                  }`}
                                >
                                  {sub === null ? 'Preço a consultar' : formatCurrency(sub)}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {/* PASSO 4: REVISÃO AGRUPADA POR CATEGORIA */}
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
                  <div className="text-right shrink-0">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Total Geral</div>
                    <div className="text-2xl font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                      {formatCurrency(valorTotal)}
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  {resumosPorCategoria.map((grupo) => (
                    <div
                      key={grupo.categoria.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-3">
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
                        </div>
                        <span className="text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums shrink-0">
                          {formatCurrency(grupo.subtotalTotal)}
                        </span>
                      </div>

                      {grupo.camposResumo.length > 0 && (
                        <div className="space-y-1.5 text-xs pt-2 border-t border-slate-200/70 dark:border-slate-800">
                          {grupo.camposResumo.map((c, idx) => (
                            <div key={idx} className="space-y-0.5">
                              <div className="flex items-center justify-between gap-3">
                                <span className="text-slate-600 dark:text-slate-400">{c.label}</span>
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

                      <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs">
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">
                            Mão de obra ({grupo.maoDeObraPreenchida.length})
                          </div>
                          <div className="font-bold text-[#111827] dark:text-slate-100 tabular-nums">
                            {formatCurrency(grupo.subtotalMaoObra)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">
                            Materiais ({grupo.materiaisPreenchidos.length})
                          </div>
                          <div className="font-bold text-[#111827] dark:text-slate-100 tabular-nums">
                            {formatCurrency(grupo.subtotalMateriais)}
                            {grupo.materiaisSemPreco > 0 && (
                              <span className="font-normal text-amber-600 dark:text-amber-400 ml-1">
                                (+{grupo.materiaisSemPreco} a consultar)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                  Preços de materiais ao cliente:{' '}
                  <strong className="text-[#111827] dark:text-slate-200">
                    {mostrarPrecosMateriais ? 'Visíveis' : 'Ocultos'}
                  </strong>
                </div>
              </section>

              <section className="bg-white dark:bg-[#131924] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-2.5 shadow-[0_1px_3px_rgba(17,24,39,0.04)]">
                <label
                  htmlFor="obs-orcamento"
                  className="block text-sm font-semibold text-[#111827] dark:text-slate-100"
                >
                  Observações e condições de pagamento{' '}
                  <span className="text-xs font-normal text-slate-400">opcional</span>
                </label>
                <textarea
                  id="obs-orcamento"
                  rows={3}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Ex: Prazo de execução de 3 dias úteis. Pagamento: 50% na aprovação e 50% na entrega. Orçamento válido por 15 dias."
                  className="w-full p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#111827] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </section>

              {confirmandoEnvio && (
                <div className="bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-2xl p-4 sm:p-5 space-y-3">
                  <p className="text-sm font-semibold text-teal-950 dark:text-teal-100">
                    Deseja finalizar e gerar o link único deste orçamento agora?
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={salvando}
                      onClick={() => setConfirmandoEnvio(false)}
                      className="min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm font-semibold cursor-pointer"
                    >
                      Revisar mais
                    </button>
                    <button
                      type="button"
                      disabled={salvando}
                      onClick={finalizarESalvar}
                      className="min-h-[48px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      <span>{salvando ? 'Salvando...' : 'Sim, finalizar'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Barra fixa inferior com Total sempre visível + Navegação entre passos */}
      <div className="fixed bottom-0 left-0 right-0 md:left-64 z-40 bg-white/95 dark:bg-[#131924]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-4 py-3 pb-safe">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Total estimado
              {categoriasSelecionadas.length > 1
                ? ` (${categoriasSelecionadas.length} categorias)`
                : ''}
            </div>
            <div className="text-lg sm:text-xl font-bold text-[#111827] dark:text-slate-100 tabular-nums truncate">
              {formatCurrency(valorTotal)}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {etapa > 1 && (
              <button
                type="button"
                onClick={voltarEtapa}
                className="min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer active:scale-[0.98] transition-all"
              >
                Voltar
              </button>
            )}

            {etapa < 4 ? (
              <button
                type="button"
                onClick={avancarEtapa}
                className="min-h-[48px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <span>Próximo</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={salvando}
                onClick={() => setConfirmandoEnvio(true)}
                className="min-h-[48px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>{salvando ? 'Salvando...' : 'Finalizar orçamento'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
