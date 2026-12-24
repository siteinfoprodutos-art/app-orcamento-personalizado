import {formatCurrency, formatNumber} from './format';
import type {
  CampoDefinicao,
  Categoria,
  OpcaoSelecao,
  TipoCampoDinamico,
} from '../types/orcamento';

function normalizarTipo(rawTipo: unknown): TipoCampoDinamico {
  const valor = String(rawTipo || 'texto')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (valor === 'numero' || valor === 'number') return 'numero';
  if (valor === 'moeda' || valor === 'currency' || valor === 'dinheiro') return 'moeda';
  if (valor === 'selecao' || valor === 'select') return 'selecao';
  if (
    valor === 'grupo_repetivel' ||
    valor === 'grupo' ||
    valor === 'repeater' ||
    valor === 'lista'
  ) {
    return 'grupo_repetivel';
  }
  return 'texto';
}

function normalizarOpcoes(rawOpcoes: unknown): OpcaoSelecao[] {
  if (!Array.isArray(rawOpcoes)) return [];
  return rawOpcoes
    .map((op) => {
      if (typeof op === 'string' || typeof op === 'number') {
        const str = String(op);
        return {valor: str, label: str};
      }
      if (op && typeof op === 'object') {
        const obj = op as Record<string, unknown>;
        const valor = String(obj.valor ?? obj.value ?? obj.id ?? obj.label ?? obj.nome ?? '');
        const label = String(obj.label ?? obj.rotulo ?? obj.nome ?? obj.valor ?? obj.value ?? '');
        if (!valor && !label) return null;
        return {valor: valor || label, label: label || valor};
      }
      return null;
    })
    .filter((item): item is OpcaoSelecao => item !== null);
}

export function normalizarCamposJson(rawCampos: unknown): CampoDefinicao[] {
  let parsed = rawCampos;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return [];
    }
  }

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.campos)) {
      parsed = obj.campos;
    } else if (Array.isArray(obj.fields)) {
      parsed = obj.fields;
    }
  }

  if (!Array.isArray(parsed)) return [];

  return parsed
    .map((item, idx): CampoDefinicao | null => {
      if (!item || typeof item !== 'object') return null;
      const raw = item as Record<string, unknown>;
      const chave = String(
        raw.chave ?? raw.nome ?? raw.name ?? raw.id ?? raw.key ?? raw.campo ?? `campo_${idx}`,
      ).trim();
      const label = String(
        raw.label ?? raw.titulo ?? raw.rotulo ?? raw.nome ?? raw.name ?? chave,
      ).trim();
      const tipo = normalizarTipo(raw.tipo ?? raw.type);

      const obrigatorio = raw.obrigatorio === true || raw.required === true;
      const subcamposRaw = raw.subcampos ?? raw.campos ?? raw.fields;

      return {
        chave,
        label,
        tipo,
        obrigatorio,
        placeholder: raw.placeholder ? String(raw.placeholder) : undefined,
        unidade: raw.unidade ? String(raw.unidade) : raw.unit ? String(raw.unit) : undefined,
        dica: raw.dica ? String(raw.dica) : raw.ajuda ? String(raw.ajuda) : undefined,
        padrao: raw.padrao ?? raw.default ?? raw.defaultValue ?? raw.valor_padrao,
        min: typeof raw.min === 'number' ? raw.min : undefined,
        max: typeof raw.max === 'number' ? raw.max : undefined,
        passo:
          typeof raw.passo === 'number'
            ? raw.passo
            : typeof raw.step === 'number'
              ? raw.step
              : undefined,
        opcoes: tipo === 'selecao' ? normalizarOpcoes(raw.opcoes ?? raw.options) : undefined,
        subcampos:
          tipo === 'grupo_repetivel' ? normalizarCamposJson(subcamposRaw) : undefined,
        botaoAdicionar: raw.botao_adicionar
          ? String(raw.botao_adicionar)
          : raw.label_adicionar
            ? String(raw.label_adicionar)
            : undefined,
      };
    })
    .filter((c): c is CampoDefinicao => c !== null);
}

export function criarLinhaGrupoInicial(subcampos: CampoDefinicao[]): Record<string, unknown> {
  const linha: Record<string, unknown> = {};
  for (const sub of subcampos) {
    if (sub.padrao !== undefined) {
      linha[sub.chave] = sub.padrao;
    } else if (sub.tipo === 'selecao' && sub.opcoes && sub.opcoes.length > 0 && sub.obrigatorio) {
      linha[sub.chave] = sub.opcoes[0].valor;
    } else {
      linha[sub.chave] = '';
    }
  }
  return linha;
}

export function criarEstadoInicialDadosCategoria(
  campos: CampoDefinicao[],
): Record<string, unknown> {
  const estado: Record<string, unknown> = {};
  for (const campo of campos) {
    if (campo.tipo === 'grupo_repetivel') {
      if (Array.isArray(campo.padrao)) {
        estado[campo.chave] = campo.padrao;
      } else {
        estado[campo.chave] = [criarLinhaGrupoInicial(campo.subcampos || [])];
      }
    } else if (campo.padrao !== undefined) {
      estado[campo.chave] = campo.padrao;
    } else if (campo.tipo === 'selecao' && campo.opcoes && campo.opcoes.length > 0 && campo.obrigatorio) {
      estado[campo.chave] = campo.opcoes[0].valor;
    } else {
      estado[campo.chave] = '';
    }
  }
  return estado;
}

export interface ErroCampoValidacao {
  chaveCampo: string;
  linhaIndex?: number;
  subchave?: string;
  inputId: string;
  mensagem: string;
}

export function encontrarPrimeiroErroCampo(
  campos: CampoDefinicao[],
  dados: Record<string, unknown>,
  idPrefix = '',
): ErroCampoValidacao | null {
  for (const campo of campos) {
    const valor = dados[campo.chave];

    if (campo.tipo === 'grupo_repetivel') {
      const linhas = Array.isArray(valor) ? (valor as Record<string, unknown>[]) : [];
      if (campo.obrigatorio && linhas.length === 0) {
        return {
          chaveCampo: campo.chave,
          inputId: `${idPrefix}grupo-${campo.chave}`,
          mensagem: `Adicione pelo menos um item em "${campo.label}".`,
        };
      }
      const subcampos = campo.subcampos || [];
      for (let idx = 0; idx < linhas.length; idx++) {
        const linha = linhas[idx] || {};
        for (const sub of subcampos) {
          if (!sub.obrigatorio) continue;
          const v = linha[sub.chave];
          if (v === '' || v === null || v === undefined) {
            return {
              chaveCampo: campo.chave,
              linhaIndex: idx,
              subchave: sub.chave,
              inputId: `${idPrefix}campo-${campo.chave}-${idx}-${sub.chave}`,
              mensagem: `Preencha o campo obrigatório "${sub.label}" (item #${idx + 1} de "${campo.label}").`,
            };
          }
        }
      }
      continue;
    }

    if (campo.obrigatorio) {
      if (valor === '' || valor === null || valor === undefined) {
        return {
          chaveCampo: campo.chave,
          inputId: `${idPrefix}campo-${campo.chave}`,
          mensagem: `Preencha o campo obrigatório "${campo.label}".`,
        };
      }
    }
  }
  return null;
}

export function validarDadosCategoria(
  campos: CampoDefinicao[],
  dados: Record<string, unknown>,
): string | null {
  return encontrarPrimeiroErroCampo(campos, dados)?.mensagem ?? null;
}

export function obterNomeCategoriaPorLista(
  categoriaId: string,
  categorias: Categoria[],
  fallbackNome?: string,
): string {
  const encontrada = categorias.find((c) => c.id === categoriaId);
  if (encontrada) return encontrada.nome;
  if (fallbackNome) return fallbackNome;
  return categoriaId
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (l) => l.toUpperCase());
}

export interface ResumoCampoFormatado {
  label: string;
  valorFormatado: string;
  linhasGrupo?: string[];
}

export function formatarDadosCategoriaParaExibicao(
  dados: Record<string, unknown> | null | undefined,
  categoria?: Categoria,
): ResumoCampoFormatado[] {
  if (!dados || typeof dados !== 'object') return [];

  const campos = categoria ? normalizarCamposJson(categoria.campos) : [];
  const campoMap = new Map(campos.map((c) => [c.chave, c]));
  const resultados: ResumoCampoFormatado[] = [];

  const chavesOrdenadas = [
    ...campos.map((c) => c.chave).filter((k) => k in dados),
    ...Object.keys(dados).filter((k) => !campoMap.has(k)),
  ];

  for (const chave of chavesOrdenadas) {
    if (chave.startsWith('_')) continue;
    const val = dados[chave];
    if (val === '' || val === null || val === undefined) continue;

    const def = campoMap.get(chave);
    const label =
      def?.label ||
      chave.replace(/[_-]+/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());

    if (Array.isArray(val)) {
      if (val.length === 0) continue;
      const subcampos = def?.subcampos || [];
      const subMap = new Map(subcampos.map((s) => [s.chave, s]));

      const linhasGrupo = val
        .map((linha, idx) => {
          if (!linha || typeof linha !== 'object') return String(linha);
          const obj = linha as Record<string, unknown>;
          const partes = Object.entries(obj)
            .filter(([, v]) => v !== '' && v !== null && v !== undefined)
            .map(([subKey, subVal]) => {
              const subDef = subMap.get(subKey);
              const subLabel =
                subDef?.label ||
                subKey.replace(/[_-]+/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
              const formatted = formatarValorSimples(subVal, subDef);
              return `${subLabel}: ${formatted}`;
            });
          return partes.length > 0 ? `#${idx + 1} · ${partes.join(' · ')}` : '';
        })
        .filter(Boolean);

      if (linhasGrupo.length > 0) {
        resultados.push({
          label,
          valorFormatado: `${linhasGrupo.length} ${linhasGrupo.length === 1 ? 'item' : 'itens'}`,
          linhasGrupo,
        });
      }
      continue;
    }

    resultados.push({
      label,
      valorFormatado: formatarValorSimples(val, def),
    });
  }

  return resultados;
}

function formatarValorSimples(val: unknown, def?: CampoDefinicao): string {
  if (def?.tipo === 'moeda' && typeof val === 'number') {
    return formatCurrency(val);
  }
  if (def?.tipo === 'moeda' && !Number.isNaN(Number(val)) && val !== '') {
    return formatCurrency(Number(val));
  }
  if (def?.tipo === 'numero' && !Number.isNaN(Number(val)) && val !== '') {
    const num = Number(val);
    const numStr = formatNumber(num, num % 1 === 0 ? 0 : 2);
    return def.unidade ? `${numStr} ${def.unidade}` : numStr;
  }
  if (def?.tipo === 'selecao' && def.opcoes) {
    const op = def.opcoes.find((o) => o.valor === String(val));
    if (op) return op.label;
  }
  const base = String(val);
  return def?.unidade ? `${base} ${def.unidade}` : base;
}

export function round2(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

export interface GrupoCategoriaOrcamento {
  categoriaId: string;
  nome: string;
  icone: string | null;
  dados: Record<string, unknown> | null;
  camposResumo: ResumoCampoFormatado[];
  maoDeObra: import('../types/orcamento').ItemOrcamento[];
  materiais: import('../types/orcamento').ItemOrcamento[];
  subtotalMaoObra: number;
  subtotalMateriais: number;
  subtotalTotal: number;
  qtdMateriaisComPreco: number;
  qtdMateriaisSemPreco: number;
  temMateriaisSemPreco: boolean;
}

export function isDadosAgrupadosPorCategoria(
  dados: Record<string, unknown> | null | undefined,
  categoriaPrincipal: string,
  categoriasConhecidas: string[] = [],
): boolean {
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return false;
  const keys = Object.keys(dados);
  if (keys.length === 0) return false;

  const todosValoresObjetos = keys.every((k) => {
    const v = dados[k];
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  });
  if (!todosValoresObjetos) return false;

  const knownSet = new Set([categoriaPrincipal, ...categoriasConhecidas].filter(Boolean));
  return keys.some((k) => knownSet.has(k));
}

export function extrairDadosPorCategoria(
  dados: Record<string, unknown> | null | undefined,
  categoriaPrincipal: string,
  categoriasConhecidas: string[] = [],
): Record<string, Record<string, unknown>> {
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) {
    return {};
  }

  if (isDadosAgrupadosPorCategoria(dados, categoriaPrincipal, categoriasConhecidas)) {
    const mapa: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(dados)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        mapa[k] = v as Record<string, unknown>;
      }
    }
    return mapa;
  }

  if (categoriaPrincipal) {
    return {[categoriaPrincipal]: dados};
  }
  return {};
}

export function extrairIdsCategoriasDoOrcamento(
  categoriaPrincipal: string,
  dadosCategoria: Record<string, unknown> | null | undefined,
  itens: import('../types/orcamento').ItemOrcamento[] = [],
  categorias: Categoria[] = [],
): string[] {
  const idsConhecidos = categorias.map((c) => c.id);
  const idsItens = itens
    .map((i) => i.categoria)
    .filter((c): c is string => Boolean(c && String(c).trim() !== ''));

  const agrupado = isDadosAgrupadosPorCategoria(
    dadosCategoria,
    categoriaPrincipal,
    [...idsConhecidos, ...idsItens],
  );

  const ordenados: string[] = [];
  const addUnique = (id?: string | null) => {
    if (!id || !id.trim()) return;
    if (!ordenados.includes(id)) ordenados.push(id);
  };

  if (agrupado && dadosCategoria) {
    for (const k of Object.keys(dadosCategoria)) addUnique(k);
  }
  for (const id of idsItens) addUnique(id);
  if (ordenados.length === 0) addUnique(categoriaPrincipal);

  return ordenados;
}

export function formatarCategoriasDoOrcamentoTexto(
  categoriaPrincipal: string,
  dadosCategoria: Record<string, unknown> | null | undefined,
  itens: import('../types/orcamento').ItemOrcamento[] = [],
  categorias: Categoria[] = [],
): string {
  const ids = extrairIdsCategoriasDoOrcamento(
    categoriaPrincipal,
    dadosCategoria,
    itens,
    categorias,
  );
  return ids.map((id) => obterNomeCategoriaPorLista(id, categorias)).join(' + ');
}

export function agruparOrcamentoPorCategoria(
  categoriaPrincipal: string,
  dadosCategoria: Record<string, unknown> | null | undefined,
  itens: import('../types/orcamento').ItemOrcamento[] = [],
  categorias: Categoria[] = [],
  nomesFallback?: Record<string, string>,
  categoriaPrincipalNomeFallback?: string,
): GrupoCategoriaOrcamento[] {
  const idsItens = itens
    .map((i) => i.categoria)
    .filter((c): c is string => Boolean(c && String(c).trim() !== ''));
  const conhecidos = [...categorias.map((c) => c.id), ...idsItens];

  const ids = extrairIdsCategoriasDoOrcamento(
    categoriaPrincipal,
    dadosCategoria,
    itens,
    categorias,
  );
  const mapaDados = extrairDadosPorCategoria(dadosCategoria, categoriaPrincipal, conhecidos);

  return ids.map((catId) => {
    const catObj = categorias.find((c) => c.id === catId);
    const fallbackNome =
      nomesFallback?.[catId] ||
      (catId === categoriaPrincipal ? categoriaPrincipalNomeFallback : undefined);
    const nome = obterNomeCategoriaPorLista(catId, categorias, fallbackNome);

    const itensDaCategoria = itens.filter((item) => {
      const itemCat = item.categoria && String(item.categoria).trim() ? item.categoria : categoriaPrincipal;
      return itemCat === catId;
    });

    const maoDeObra = itensDaCategoria.filter((i) => i.tipo === 'mao_de_obra');
    const materiais = itensDaCategoria.filter((i) => i.tipo === 'material');

    const somaMaoObra = maoDeObra.reduce((acc, item) => {
      const qtd = Number(item.quantidade || 0);
      const unit = Number(item.preco_unitario || 0);
      return acc + qtd * unit;
    }, 0);

    let qtdMateriaisComPreco = 0;
    let qtdMateriaisSemPreco = 0;
    const somaMateriais = materiais.reduce((acc, item) => {
      if (item.preco_unitario === null || item.preco_unitario === undefined) {
        qtdMateriaisSemPreco += 1;
        return acc;
      }
      qtdMateriaisComPreco += 1;
      const qtd = Number(item.quantidade || 0);
      const unit = Number(item.preco_unitario || 0);
      return acc + qtd * unit;
    }, 0);

    const subtotalMaoObra = round2(somaMaoObra);
    const subtotalMateriais = round2(somaMateriais);
    const temMateriaisSemPreco = qtdMateriaisSemPreco > 0;

    const dados = mapaDados[catId] || null;
    const camposResumo = formatarDadosCategoriaParaExibicao(dados, catObj);

    return {
      categoriaId: catId,
      nome,
      icone: catObj?.icone || null,
      dados,
      camposResumo,
      maoDeObra,
      materiais,
      subtotalMaoObra,
      subtotalMateriais,
      subtotalTotal: round2(somaMaoObra + somaMateriais),
      qtdMateriaisComPreco,
      qtdMateriaisSemPreco,
      temMateriaisSemPreco,
    };
  });
}

