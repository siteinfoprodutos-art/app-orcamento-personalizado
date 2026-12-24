import {normalizarCamposJson, round2} from './dynamicFields';
import {
  formatarQuantidadeComUnidade,
  formatCurrency,
  parseQuantidadeDecimal,
} from './format';
import type {CampoDefinicao, Categoria} from '../types/orcamento';

export type ModoCobrancaMaoObra = 'valor_fechado' | 'por_unidade';
export type TipoUnidadeMaoObra = 'm2' | 'ponto' | 'hora';

export interface MaterialSugeridoGerado {
  origemKey: string;
  descricao: string;
  unidade: string;
  quantidade: number;
}

export interface ConfigMaoObraSecao {
  modo: ModoCobrancaMaoObra;
  unidade: TipoUnidadeMaoObra;
  valorUnitario: number | null;
  descricao: string;
}

export interface MedidaDisponivelSecao {
  unidade: TipoUnidadeMaoObra;
  label: string;
  unidadeLabel: string;
  quantidade: number;
  origem: string;
}

export interface CalculoMaoObraSecao {
  total: number;
  medidaUsada: number | null;
  contaSemResultado: string;
  contaCompleta: string;
  semMedida: boolean;
}

function norm(texto: unknown): string {
  return String(texto ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function parsePositivo(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  if (typeof valor === 'number') {
    return Number.isFinite(valor) && valor > 0 ? valor : null;
  }
  const str = String(valor).trim();
  if (!str) return null;
  // Extrai número mesmo de strings como "2 demãos", "18L", "2,5 mm²"
  const match = str.match(/-?\d+(?:[.,]\d+)?/);
  if (!match) return null;
  const parsed = parseQuantidadeDecimal(match[0]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseNaoNegativo(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  if (typeof valor === 'number') {
    return Number.isFinite(valor) && valor >= 0 ? valor : null;
  }
  const str = String(valor).trim();
  if (!str) return null;
  const match = str.match(/-?\d+(?:[.,]\d+)?/);
  if (!match) return null;
  const parsed = parseQuantidadeDecimal(match[0]);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function resolverLabelOpcao(valor: unknown, def?: CampoDefinicao): string {
  const raw = String(valor ?? '').trim();
  if (!raw) return '';
  if (def?.tipo === 'selecao' && def.opcoes && def.opcoes.length > 0) {
    const found = def.opcoes.find((o) => norm(o.valor) === norm(raw) || norm(o.label) === norm(raw));
    if (found) return found.label.trim();
  }
  // Converte snake_case/kebab-case em texto legível
  if (raw.includes('_') || raw.includes('-')) {
    const limpo = raw.replace(/[_-]+/g, ' ').trim();
    return limpo.charAt(0).toUpperCase() + limpo.slice(1);
  }
  return raw;
}

function formatarBitola(valor: unknown, def?: CampoDefinicao): string {
  const label = resolverLabelOpcao(valor, def);
  if (!label) return '';
  const n = norm(label);
  if (n.includes('mm')) return label;
  return `${label.replace('.', ',')} mm²`;
}

function formatarDiametro(valor: unknown, def?: CampoDefinicao): string {
  const label = resolverLabelOpcao(valor, def);
  if (!label) return '';
  const n = norm(label);
  if (n.includes('mm') || n.includes('pol') || label.includes('"') || label.includes('”')) {
    return label;
  }
  return `${label.replace('.', ',')} mm`;
}

function limparDescricaoMaterial(label: string, chave: string): string {
  const l = label.trim();
  const n = norm(l);
  const k = norm(chave);
  const combo = `${n} ${k}`;

  if (combo.includes('tomada')) return 'Tomada';
  if (combo.includes('interruptor')) return 'Interruptor';
  if (combo.includes('disjuntor')) return 'Disjuntor';
  if (combo.includes('luminaria')) return 'Luminária';
  if (combo.includes('lampada')) return 'Lâmpada';
  if (combo.includes('vaso')) return 'Vaso sanitário';
  if (combo.includes('chuveiro')) return 'Chuveiro';
  if (combo.includes('torneira')) return 'Torneira';
  if (combo.includes('registro')) return 'Registro';
  if (combo.includes('ralo')) return 'Ralo';
  if (combo.includes('pia') && !combo.includes('copia')) return 'Pia';
  if (combo.includes('lavatorio')) return 'Lavatório';
  if (combo.includes('cuba')) return 'Cuba';
  if (combo.includes('caixa d') || combo.includes('caixa_d')) return "Caixa d'água";
  if (combo.includes('valvula')) return 'Válvula';
  if (combo.includes('sifao')) return 'Sifão';
  if (combo.includes('conector')) return 'Conector';
  if (combo.includes('eletroduto') || combo.includes('conduite')) return 'Eletroduto';

  const semPrefixo = l
    .replace(/^(quantidade|qtd\.?|qtde\.?|n[úu]mero|n[º°]\.?|total)\s+(de|do|da|dos|das)\s+/i, '')
    .replace(/\(.*?\)/g, '')
    .trim();
  if (!semPrefixo) return l;
  return semPrefixo.charAt(0).toUpperCase() + semPrefixo.slice(1);
}

function isCampoNaoMaterial(campo: CampoDefinicao): boolean {
  const combo = `${norm(campo.chave)} ${norm(campo.label)}`;
  const ignorar = [
    'area',
    'm2',
    'metragem',
    'largura',
    'altura',
    'comprimento',
    'pe_direito',
    'pe direito',
    'demao',
    'rendimento',
    'desconto',
    'abertura',
    'prazo',
    'dias',
    'hora',
    'duracao',
    'tempo',
    'distancia',
    'andar',
    'pavimento',
    'comodo',
    'ambiente',
    'pessoas',
    'tensao',
    'voltagem',
    'potencia',
    'amperagem',
    'carga',
    'idade',
    'peso',
    'valor',
    'preco',
    'custo',
    'orcamento',
    'deslocamento',
    'visita',
    'observa',
    'obs',
    'descricao',
    'nota',
  ];
  // Não ignora campos explícitos de fio/tubo/lata/tomada/etc.
  const materiaisChave = [
    'fio',
    'cabo',
    'tubo',
    'cano',
    'lata',
    'tinta',
    'tomada',
    'interruptor',
    'disjuntor',
    'luminaria',
    'lampada',
    'vaso',
    'pia',
    'chuveiro',
    'torneira',
    'registro',
    'ralo',
    'lavatorio',
    'cuba',
    'sifao',
    'valvula',
    'eletroduto',
    'conduite',
    'tijolo',
    'bloco',
    'cimento',
    'argamassa',
    'rejunte',
    'saco',
    'caixa',
  ];
  if (materiaisChave.some((m) => combo.includes(m))) return false;
  return ignorar.some((p) => combo.includes(p));
}

function isCampoMaterialContavel(campo: CampoDefinicao): boolean {
  if (campo.tipo !== 'numero') return false;
  if (isCampoNaoMaterial(campo)) return false;

  const combo = `${norm(campo.chave)} ${norm(campo.label)}`;
  const palavrasMaterial = [
    'fio',
    'cabo',
    'condutor',
    'tubo',
    'cano',
    'eletroduto',
    'conduite',
    'tomada',
    'interruptor',
    'disjuntor',
    'luminaria',
    'lampada',
    'ponto',
    'vaso',
    'pia',
    'lavatorio',
    'cuba',
    'chuveiro',
    'torneira',
    'registro',
    'ralo',
    'sifao',
    'valvula',
    'caixa',
    'lata',
    'tinta',
    'tijolo',
    'bloco',
    'cimento',
    'argamassa',
    'rejunte',
    'saco',
    'placa',
    'perfil',
    'chapa',
    'barra',
    'telha',
    'porta',
    'janela',
    'fechadura',
    'dobradica',
  ];
  return palavrasMaterial.some((p) => combo.includes(p));
}

function encontrarSubcampo(
  subcampos: CampoDefinicao[],
  linha: Record<string, unknown>,
  termos: string[],
): {def?: CampoDefinicao; valor: unknown} | null {
  for (const sub of subcampos) {
    const combo = `${norm(sub.chave)} ${norm(sub.label)}`;
    if (termos.some((t) => combo.includes(t))) {
      const v = linha[sub.chave];
      if (v !== undefined && v !== null && v !== '') {
        return {def: sub, valor: v};
      }
    }
  }
  for (const [k, v] of Object.entries(linha)) {
    const nk = norm(k);
    if (termos.some((t) => nk.includes(t)) && v !== undefined && v !== null && v !== '') {
      const def = subcampos.find((s) => s.chave === k);
      return {def, valor: v};
    }
  }
  return null;
}

function adicionarOuSomar(
  mapa: Map<string, MaterialSugeridoGerado>,
  item: MaterialSugeridoGerado,
) {
  if (!Number.isFinite(item.quantidade) || item.quantidade <= 0) return;
  const existente = mapa.get(item.origemKey);
  if (existente) {
    existente.quantidade = round2(existente.quantidade + item.quantidade);
  } else {
    mapa.set(item.origemKey, {
      ...item,
      quantidade: round2(item.quantidade),
    });
  }
}

export function extrairAreaSecao(
  campos: CampoDefinicao[],
  dados: Record<string, unknown>,
): number {
  let areaDireta = 0;
  let larguraDireta: number | null = null;
  let alturaDireta: number | null = null;
  let descontoArea = 0;

  for (const campo of campos) {
    const val = dados[campo.chave];
    const combo = `${norm(campo.chave)} ${norm(campo.label)}`;
    const un = norm(campo.unidade);

    if (campo.tipo === 'grupo_repetivel' && Array.isArray(val)) {
      const subcampos = campo.subcampos || [];
      for (const rawLinha of val) {
        if (!rawLinha || typeof rawLinha !== 'object') continue;
        const linha = rawLinha as Record<string, unknown>;
        const areaSub = encontrarSubcampo(subcampos, linha, ['area', 'm2', 'metragem']);
        if (areaSub) {
          const num = parsePositivo(areaSub.valor);
          if (num) areaDireta += num;
          continue;
        }
        const largSub = encontrarSubcampo(subcampos, linha, ['largura', 'compr']);
        const altSub = encontrarSubcampo(subcampos, linha, ['altura', 'pe_direito', 'pe direito']);
        const larg = largSub ? parsePositivo(largSub.valor) : null;
        const alt = altSub ? parsePositivo(altSub.valor) : null;
        if (larg && alt) {
          const qtdSub = encontrarSubcampo(subcampos, linha, ['qtd', 'quant', 'repet']);
          const mult = qtdSub ? parsePositivo(qtdSub.valor) || 1 : 1;
          areaDireta += larg * alt * mult;
        }
      }
      continue;
    }

    if (campo.tipo === 'numero') {
      if (combo.includes('desconto') || combo.includes('abertura')) {
        const desc = parseNaoNegativo(val);
        if (desc) descontoArea += desc;
        continue;
      }
      if (
        combo.includes('area') ||
        combo.includes('metragem') ||
        combo.includes('m2') ||
        un === 'm2' ||
        un === 'm²'
      ) {
        const num = parsePositivo(val);
        if (num) areaDireta += num;
        continue;
      }
      if (combo.includes('largura') || combo.includes('comprimento')) {
        const num = parsePositivo(val);
        if (num) larguraDireta = num;
        continue;
      }
      if (combo.includes('altura') || combo.includes('pe_direito') || combo.includes('pe direito')) {
        const num = parsePositivo(val);
        if (num) alturaDireta = num;
      }
    }
  }

  // Fallback para chaves salvas em dados mesmo sem definição explícita
  if (areaDireta === 0) {
    for (const [k, v] of Object.entries(dados)) {
      const nk = norm(k);
      if (nk.startsWith('_')) continue;
      if (nk.includes('area') || nk.includes('metragem') || nk === 'm2') {
        const num = parsePositivo(v);
        if (num) areaDireta += num;
      }
    }
  }

  if (areaDireta === 0 && larguraDireta && alturaDireta) {
    areaDireta = larguraDireta * alturaDireta;
  }

  return Math.max(0, round2(areaDireta - descontoArea));
}

export function gerarMateriaisSugeridosDaSecao(
  categoria: Categoria,
  dados: Record<string, unknown> | null | undefined,
): MaterialSugeridoGerado[] {
  if (!dados || typeof dados !== 'object') return [];
  const campos = normalizarCamposJson(categoria.campos);
  const mapa = new Map<string, MaterialSugeridoGerado>();
  const catNorm = norm(categoria.nome);

  // 1) Processa grupos repetíveis (fios por bitola, tubos por diâmetro, aparelhos, disjuntores, etc.)
  for (const campo of campos) {
    if (campo.tipo !== 'grupo_repetivel') continue;
    const linhas = dados[campo.chave];
    if (!Array.isArray(linhas)) continue;
    const subcampos = campo.subcampos || [];
    const comboCampo = `${norm(campo.chave)} ${norm(campo.label)}`;

    const ehGrupoFios =
      comboCampo.includes('fio') ||
      comboCampo.includes('cabo') ||
      comboCampo.includes('condutor') ||
      comboCampo.includes('fiacao') ||
      comboCampo.includes('bitola');

    const ehGrupoTubos =
      comboCampo.includes('tubo') ||
      comboCampo.includes('tubulacao') ||
      comboCampo.includes('cano') ||
      comboCampo.includes('encanamento') ||
      comboCampo.includes('diametro');

    const ehGrupoDisjuntores = comboCampo.includes('disjuntor');
    const ehGrupoAparelhos =
      comboCampo.includes('aparelho') ||
      comboCampo.includes('equipamento') ||
      comboCampo.includes('peca') ||
      comboCampo.includes('tomada') ||
      comboCampo.includes('interruptor') ||
      comboCampo.includes('luminaria') ||
      comboCampo.includes('lampada') ||
      comboCampo.includes('ponto') ||
      comboCampo.includes('registro') ||
      comboCampo.includes('torneira') ||
      comboCampo.includes('valvula') ||
      comboCampo.includes('vaso') ||
      comboCampo.includes('pia') ||
      comboCampo.includes('chuveiro');

    for (let idx = 0; idx < linhas.length; idx++) {
      const rawLinha = linhas[idx];
      if (!rawLinha || typeof rawLinha !== 'object') continue;
      const linha = rawLinha as Record<string, unknown>;

      if (ehGrupoFios) {
        const bitola = encontrarSubcampo(subcampos, linha, ['bitola', 'secao', 'mm', 'espessura', 'calibre', 'tipo']);
        const metros = encontrarSubcampo(subcampos, linha, ['metro', 'comprimento', 'quant', 'qtd', 'extensao']);
        const qtdMetros = metros ? parsePositivo(metros.valor) : null;
        if (!qtdMetros) continue;
        const bitolaStr = bitola ? formatarBitola(bitola.valor, bitola.def) : '';
        const desc = bitolaStr ? `Fio ${bitolaStr}` : 'Fio elétrico';
        adicionarOuSomar(mapa, {
          origemKey: `grupo:${campo.chave}:fio:${norm(bitolaStr || 'padrao')}`,
          descricao: desc,
          unidade: 'm',
          quantidade: qtdMetros,
        });
        continue;
      }

      if (ehGrupoTubos) {
        const diam = encontrarSubcampo(subcampos, linha, ['diametro', 'bitola', 'medida', 'mm', 'pol']);
        const mat = encontrarSubcampo(subcampos, linha, ['material', 'tipo']);
        const metros = encontrarSubcampo(subcampos, linha, ['metro', 'comprimento', 'quant', 'qtd', 'extensao']);
        const qtdMetros = metros ? parsePositivo(metros.valor) : null;
        if (!qtdMetros) continue;
        const diamStr = diam ? formatarDiametro(diam.valor, diam.def) : '';
        const matStr = mat ? resolverLabelOpcao(mat.valor, mat.def) : 'PVC';
        const desc = `Tubo ${matStr}${diamStr ? ` ${diamStr}` : ''}`.replace(/\s+/g, ' ').trim();
        adicionarOuSomar(mapa, {
          origemKey: `grupo:${campo.chave}:tubo:${norm(matStr)}:${norm(diamStr || 'padrao')}`,
          descricao: desc,
          unidade: 'm',
          quantidade: qtdMetros,
        });
        continue;
      }

      if (ehGrupoDisjuntores) {
        const spec = encontrarSubcampo(subcampos, linha, ['amper', 'corrente', 'tipo', 'polo', 'capacidade', 'nome', 'modelo']);
        const qtdObj = encontrarSubcampo(subcampos, linha, ['quant', 'qtd', 'unid']);
        const qtd = qtdObj ? parsePositivo(qtdObj.valor) : 1;
        if (!qtd) continue;
        const specStr = spec ? resolverLabelOpcao(spec.valor, spec.def) : '';
        const desc = specStr
          ? /disjuntor/i.test(specStr)
            ? specStr
            : `Disjuntor ${specStr}`
          : 'Disjuntor';
        adicionarOuSomar(mapa, {
          origemKey: `grupo:${campo.chave}:disjuntor:${norm(specStr || 'padrao')}`,
          descricao: desc,
          unidade: 'un',
          quantidade: qtd,
        });
        continue;
      }

      if (ehGrupoAparelhos) {
        const nomeObj = encontrarSubcampo(subcampos, linha, [
          'aparelho',
          'equipamento',
          'tipo',
          'nome',
          'descricao',
          'item',
          'modelo',
        ]);
        const qtdObj = encontrarSubcampo(subcampos, linha, ['quant', 'qtd', 'unid', 'numero']);
        const qtd = qtdObj ? parsePositivo(qtdObj.valor) : null;
        if (!qtd) continue;
        const nomeStr = nomeObj
          ? resolverLabelOpcao(nomeObj.valor, nomeObj.def)
          : limparDescricaoMaterial(campo.label, campo.chave);
        if (!nomeStr) continue;
        adicionarOuSomar(mapa, {
          origemKey: `grupo:${campo.chave}:item:${norm(nomeStr)}`,
          descricao: nomeStr,
          unidade: 'un',
          quantidade: qtd,
        });
        continue;
      }

      // Heurística extra para grupos sem nome óbvio que contenham subcampo de bitola/diâmetro + metros
      const bitolaAuto = encontrarSubcampo(subcampos, linha, ['bitola', 'diametro']);
      const metrosAuto = encontrarSubcampo(subcampos, linha, ['metro', 'comprimento']);
      if (bitolaAuto && metrosAuto) {
        const qtdMetros = parsePositivo(metrosAuto.valor);
        if (!qtdMetros) continue;
        const isFio = catNorm.includes('eletr') || norm(bitolaAuto.def?.label).includes('bitola');
        const medidaStr = isFio
          ? formatarBitola(bitolaAuto.valor, bitolaAuto.def)
          : formatarDiametro(bitolaAuto.valor, bitolaAuto.def);
        adicionarOuSomar(mapa, {
          origemKey: `grupo:${campo.chave}:medida:${norm(medidaStr)}`,
          descricao: isFio ? `Fio ${medidaStr}` : `Tubo ${medidaStr}`,
          unidade: 'm',
          quantidade: qtdMetros,
        });
      }
    }
  }

  // 2) Processa campos numéricos simples que representam materiais contáveis
  for (const campo of campos) {
    if (!isCampoMaterialContavel(campo)) continue;
    const qtd = parsePositivo(dados[campo.chave]);
    if (!qtd) continue;

    // Evita duplicar se já veio exatamente um grupo com o mesmo prefixo de fio/tubo
    const combo = `${norm(campo.chave)} ${norm(campo.label)}`;
    if ((combo.includes('fio') || combo.includes('tubo')) && Array.from(mapa.keys()).some((k) => k.includes('grupo:'))) {
      // Se for um campo numérico diferente (ex.: "metros_fio_2_5"), ainda inclui
    }

    const unRaw = (campo.unidade || '').trim();
    const unLower = norm(unRaw);
    const unidade =
      unLower === 'm' || unLower === 'metro' || unLower === 'metros'
        ? 'm'
        : unLower === 'lata' || unLower === 'latas'
          ? 'lata'
          : unLower === 'saco' || unLower === 'sacos'
            ? 'saco'
            : unLower === 'kg'
              ? 'kg'
              : unLower === 'l' || unLower === 'litro' || unLower === 'litros'
                ? 'L'
                : 'un';

    let descricao = limparDescricaoMaterial(campo.label, campo.chave);
    if (combo.includes('fio') || combo.includes('cabo')) {
      const bitolaMatch = campo.label.match(/(\d+(?:[.,]\d+)?\s*mm²?)/i);
      descricao = bitolaMatch ? `Fio ${bitolaMatch[1].replace('.', ',')}` : 'Fio elétrico';
    } else if (combo.includes('tubo') || combo.includes('cano')) {
      const diamMatch = campo.label.match(/(\d+(?:[.,]\d+)?\s*mm)/i);
      descricao = diamMatch ? `Tubo PVC ${diamMatch[1]}` : descricao;
    }

    adicionarOuSomar(mapa, {
      origemKey: `campo:${campo.chave}`,
      descricao,
      unidade,
      quantidade: qtd,
    });
  }

  // 3) Pintura: calcula latas de tinta arredondadas para cima (somente se houver área informada)
  const ehPintura =
    catNorm.includes('pint') ||
    campos.some((c) => {
      const nc = `${norm(c.chave)} ${norm(c.label)}`;
      return nc.includes('tinta') || nc.includes('demao') || nc.includes('rendimento');
    });

  const jaTemLataDireta = Array.from(mapa.values()).some(
    (m) => norm(m.unidade) === 'lata' || norm(m.descricao).includes('tinta'),
  );

  if (ehPintura && !jaTemLataDireta) {
    const areaTotal = extrairAreaSecao(campos, dados);
    if (areaTotal > 0) {
      let demaos = 0;
      let rendimentoM2PorLitro = 0;
      let litrosPorLata = 0;
      let tipoTinta = '';

      for (const campo of campos) {
        const val = dados[campo.chave];
        if (val === undefined || val === null || val === '') continue;
        const combo = `${norm(campo.chave)} ${norm(campo.label)}`;
        if (combo.includes('demao') || combo.includes('maos')) {
          const d = parsePositivo(val);
          if (d) demaos = d;
        } else if (combo.includes('rendimento')) {
          const r = parsePositivo(val);
          if (r) rendimentoM2PorLitro = r;
        } else if (combo.includes('lata') || combo.includes('embalagem') || combo.includes('galao') || combo.includes('recipiente') || combo.includes('tamanho')) {
          const l = parsePositivo(val);
          if (l) litrosPorLata = l;
        } else if (combo.includes('tipo') && combo.includes('tinta')) {
          tipoTinta = resolverLabelOpcao(val, campo);
        } else if (!tipoTinta && (combo.includes('tinta') || combo.includes('acabamento'))) {
          const lbl = resolverLabelOpcao(val, campo);
          if (lbl && !parsePositivo(val)) tipoTinta = lbl;
        }
      }

      // Usa demãos padrão 1 se o usuário não tiver preenchido um campo de demãos (sem multiplicar além do informado)
      const demaosEfetivas = demaos > 0 ? demaos : 1;
      // Rendimento típico de tinta acrílica/látex: ~10 m²/L por demão, lata 18L quando não especificado no formulário
      const rendimentoEfetivo = rendimentoM2PorLitro > 0 ? rendimentoM2PorLitro : 10;
      const lataEfetiva = litrosPorLata > 0 ? litrosPorLata : 18;
      const litrosNecessarios = (areaTotal * demaosEfetivas) / rendimentoEfetivo;
      const qtdLatas = Math.ceil(litrosNecessarios / lataEfetiva);

      if (qtdLatas > 0) {
        const lataLabel = String(lataEfetiva).replace('.', ',');
        const descTinta = tipoTinta
          ? `Tinta ${tipoTinta} (${lataLabel} L)`
          : `Tinta (${lataLabel} L)`;
        adicionarOuSomar(mapa, {
          origemKey: 'calc:pintura:latas_tinta',
          descricao: descTinta,
          unidade: 'lata',
          quantidade: qtdLatas,
        });
      }
    }
  }

  return Array.from(mapa.values());
}

export function extrairMedidasDaSecao(
  categoria: Categoria,
  dados: Record<string, unknown> | null | undefined,
): Record<TipoUnidadeMaoObra, MedidaDisponivelSecao | null> {
  const resultado: Record<TipoUnidadeMaoObra, MedidaDisponivelSecao | null> = {
    m2: null,
    ponto: null,
    hora: null,
  };
  if (!dados || typeof dados !== 'object') return resultado;
  const campos = normalizarCamposJson(categoria.campos);

  // 1) Área (m²)
  const area = extrairAreaSecao(campos, dados);
  if (area > 0) {
    resultado.m2 = {
      unidade: 'm2',
      label: 'Por m²',
      unidadeLabel: 'm²',
      quantidade: area,
      origem: 'Área informada na etapa 2',
    };
  }

  // 2) Pontos (elétrica / hidráulica / aparelhos / disjuntores / tomadas / interruptores)
  let totalPontos = 0;
  let totalHoras = 0;
  const termosPonto = [
    'ponto',
    'tomada',
    'interruptor',
    'disjuntor',
    'luminaria',
    'lampada',
    'aparelho',
    'equipamento',
    'vaso',
    'pia',
    'lavatorio',
    'cuba',
    'chuveiro',
    'torneira',
    'registro',
    'ralo',
    'valvula',
    'saida',
    'entrada_agua',
  ];

  for (const campo of campos) {
    const val = dados[campo.chave];
    const combo = `${norm(campo.chave)} ${norm(campo.label)}`;
    const un = norm(campo.unidade);

    if (campo.tipo === 'grupo_repetivel' && Array.isArray(val)) {
      const subcampos = campo.subcampos || [];
      const ehGrupoNaoPonto =
        combo.includes('fio') ||
        combo.includes('cabo') ||
        combo.includes('tubo') ||
        combo.includes('cano') ||
        combo.includes('parede') ||
        combo.includes('comodo') ||
        combo.includes('ambiente');
      if (ehGrupoNaoPonto) continue;

      const ehGrupoPonto = termosPonto.some((t) => combo.includes(t));
      if (!ehGrupoPonto) continue;

      for (const rawLinha of val) {
        if (!rawLinha || typeof rawLinha !== 'object') continue;
        const linha = rawLinha as Record<string, unknown>;
        const qtdObj = encontrarSubcampo(subcampos, linha, ['quant', 'qtd', 'unid', 'ponto', 'numero']);
        const qtd = qtdObj ? parsePositivo(qtdObj.valor) : null;
        if (qtd) {
          totalPontos += qtd;
        } else {
          // Só conta linha sem quantidade se algum campo principal estiver preenchido
          const temDado = Object.values(linha).some((v) => v !== '' && v !== null && v !== undefined);
          if (temDado) totalPontos += 1;
        }
      }
      continue;
    }

    if (campo.tipo === 'numero') {
      if (combo.includes('hora') || combo.includes('duracao') || un === 'h' || un === 'hr' || un === 'hora' || un === 'horas') {
        const h = parsePositivo(val);
        if (h) totalHoras += h;
        continue;
      }
      if (
        (combo.includes('ponto') || termosPonto.some((t) => combo.includes(t))) &&
        !combo.includes('fio') &&
        !combo.includes('cabo') &&
        !combo.includes('tubo') &&
        !combo.includes('cano')
      ) {
        const q = parsePositivo(val);
        if (q) totalPontos += q;
      }
    }
  }

  if (totalPontos > 0) {
    resultado.ponto = {
      unidade: 'ponto',
      label: 'Por ponto',
      unidadeLabel: 'ponto',
      quantidade: round2(totalPontos),
      origem: 'Pontos/itens informados na etapa 2',
    };
  }

  if (totalHoras > 0) {
    resultado.hora = {
      unidade: 'hora',
      label: 'Por hora',
      unidadeLabel: 'hora',
      quantidade: round2(totalHoras),
      origem: 'Horas informadas na etapa 2',
    };
  }

  return resultado;
}

export function obterModoPadraoMaoObra(
  categoria: Categoria,
): {modo: ModoCobrancaMaoObra; unidade: TipoUnidadeMaoObra} {
  const nome = norm(categoria.nome);
  if (
    nome.includes('pint') ||
    nome.includes('alven') ||
    nome.includes('revest') ||
    nome.includes('piso') ||
    nome.includes('azulej') ||
    nome.includes('gesso') ||
    nome.includes('drywall') ||
    nome.includes('forro') ||
    nome.includes('telhad') ||
    nome.includes('impermeab') ||
    nome.includes('reboco') ||
    nome.includes('pedreir')
  ) {
    return {modo: 'por_unidade', unidade: 'm2'};
  }
  if (
    nome.includes('eletr') ||
    nome.includes('hidraul') ||
    nome.includes('encan') ||
    nome.includes('agua') ||
    nome.includes('esgoto') ||
    nome.includes('ilumin')
  ) {
    return {modo: 'por_unidade', unidade: 'ponto'};
  }
  return {modo: 'valor_fechado', unidade: 'm2'};
}

export function criarConfigMaoObraInicial(categoria: Categoria): ConfigMaoObraSecao {
  const padrao = obterModoPadraoMaoObra(categoria);
  return {
    modo: padrao.modo,
    unidade: padrao.unidade,
    valorUnitario: null,
    descricao: `Mão de obra — ${categoria.nome}`,
  };
}

export function calcularMaoObraSecao(
  config: ConfigMaoObraSecao,
  medidas: Record<TipoUnidadeMaoObra, MedidaDisponivelSecao | null>,
): CalculoMaoObraSecao {
  const valorUnit =
    config.valorUnitario !== null &&
    config.valorUnitario !== undefined &&
    Number.isFinite(Number(config.valorUnitario))
      ? Math.max(0, Number(config.valorUnitario))
      : 0;

  if (config.modo === 'valor_fechado') {
    const total = round2(valorUnit);
    return {
      total,
      medidaUsada: null,
      semMedida: false,
      contaSemResultado: 'Valor fechado',
      contaCompleta: `Valor fechado: ${formatCurrency(total)}`,
    };
  }

  const medida = medidas[config.unidade];
  const unidadeLabel =
    config.unidade === 'm2' ? 'm²' : config.unidade === 'ponto' ? 'ponto' : 'hora';

  if (!medida || medida.quantidade <= 0) {
    return {
      total: 0,
      medidaUsada: null,
      semMedida: true,
      contaSemResultado: `Sem ${unidadeLabel} informado na etapa 2`,
      contaCompleta: `Informe ${unidadeLabel} na etapa 2 ou use "Valor fechado"`,
    };
  }

  const total = round2(medida.quantidade * valorUnit);
  const qtdLabel = formatarQuantidadeComUnidade(medida.quantidade, unidadeLabel);
  const contaSemResultado = `${qtdLabel} × ${formatCurrency(valorUnit)}`;
  return {
    total,
    medidaUsada: medida.quantidade,
    semMedida: false,
    contaSemResultado,
    contaCompleta: `${contaSemResultado} = ${formatCurrency(total)}`,
  };
}

export function formatarContaMaoObraItem(
  dadosSecao: Record<string, unknown> | null | undefined,
  fallbackQtd: number,
  fallbackUnidade: string,
  fallbackPreco: number,
): string | null {
  const meta =
    dadosSecao && typeof dadosSecao._mao_de_obra === 'object' && dadosSecao._mao_de_obra !== null
      ? (dadosSecao._mao_de_obra as Record<string, unknown>)
      : null;

  if (meta) {
    if (meta.modo === 'valor_fechado') {
      return `Valor fechado: ${formatCurrency(fallbackQtd * fallbackPreco)}`;
    }
    const medida = Number(meta.medida);
    const valorUnit = Number(meta.valor_unitario);
    const unRaw = String(meta.unidade || '');
    const unLabel = unRaw === 'm2' ? 'm²' : unRaw === 'ponto' ? 'ponto' : unRaw === 'hora' ? 'hora' : '';
    if (Number.isFinite(medida) && medida > 0 && Number.isFinite(valorUnit) && unLabel) {
      const qtdLabel = formatarQuantidadeComUnidade(medida, unLabel);
      return `${qtdLabel} × ${formatCurrency(valorUnit)} = ${formatCurrency(medida * valorUnit)}`;
    }
  }
  if (fallbackQtd === 1 && norm(fallbackUnidade).includes('servic')) {
    return `Valor fechado: ${formatCurrency(fallbackPreco)}`;
  }
  return null;
}
