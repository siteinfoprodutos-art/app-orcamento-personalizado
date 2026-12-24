import {Plus, Trash2} from 'lucide-react';
import {CurrencyInput} from './CurrencyInput';
import {criarLinhaGrupoInicial} from '../lib/dynamicFields';
import {formatNumber} from '../lib/format';
import type {CampoDefinicao} from '../types/orcamento';

export interface CampoErroHighlight {
  chaveCampo: string;
  linhaIndex?: number;
  subchave?: string;
  mensagem: string;
}

interface DynamicFieldsRendererProps {
  campos: CampoDefinicao[];
  dados: Record<string, unknown>;
  onChange: (novosDados: Record<string, unknown>) => void;
  idPrefix?: string;
  campoErro?: CampoErroHighlight | null;
}

function renderCampoSimples(
  campo: CampoDefinicao,
  valor: unknown,
  onAlterar: (val: unknown) => void,
  inputId: string,
  hasError = false,
) {
  const valorTexto = valor === null || valor === undefined ? '' : String(valor);
  const borderClass = hasError
    ? 'border-rose-500 ring-2 ring-rose-500/30 bg-rose-50/40 dark:bg-rose-950/20 focus:ring-rose-500'
    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:ring-teal-600';

  if (campo.tipo === 'selecao') {
    return (
      <select
        id={inputId}
        value={valorTexto}
        onChange={(e) => onAlterar(e.target.value)}
        required={campo.obrigatorio}
        aria-invalid={hasError}
        className={`w-full min-h-[48px] px-3.5 rounded-xl border ${borderClass} text-base text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 focus:border-transparent`}
      >
        {!campo.obrigatorio && <option value="">Selecione (opcional)...</option>}
        {campo.obrigatorio && !valorTexto && <option value="">Selecione...</option>}
        {(campo.opcoes || []).map((op) => (
          <option key={op.valor} value={op.valor}>
            {op.label}
          </option>
        ))}
      </select>
    );
  }

  if (campo.tipo === 'moeda') {
    const numVal =
      valor === '' || valor === null || valor === undefined || Number.isNaN(Number(valor))
        ? null
        : Number(valor);
    return (
      <CurrencyInput
        id={inputId}
        value={numVal}
        optional={!campo.obrigatorio}
        required={campo.obrigatorio}
        hasError={hasError}
        placeholder={campo.placeholder || (campo.obrigatorio ? '0,00' : 'Opcional')}
        onChange={(v) => onAlterar(v === null ? '' : v)}
      />
    );
  }

  if (campo.tipo === 'numero') {
    return (
      <div className="relative">
        <input
          id={inputId}
          type="number"
          step={campo.passo ?? 'any'}
          min={campo.min}
          max={campo.max}
          inputMode="decimal"
          value={valorTexto}
          placeholder={campo.placeholder || (campo.obrigatorio ? '0' : 'Opcional')}
          required={campo.obrigatorio}
          aria-invalid={hasError}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === '') {
              onAlterar('');
            } else {
              const num = parseFloat(raw);
              onAlterar(Number.isNaN(num) ? '' : num);
            }
          }}
          className={`w-full min-h-[48px] pl-3.5 ${
            campo.unidade ? 'pr-12' : 'pr-3.5'
          } rounded-xl border ${borderClass} text-base text-[#111827] dark:text-slate-100 tabular-nums placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:border-transparent`}
        />
        {campo.unidade && (
          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-500 dark:text-slate-400 pointer-events-none">
            {campo.unidade}
          </span>
        )}
      </div>
    );
  }

  return (
    <input
      id={inputId}
      type="text"
      value={valorTexto}
      placeholder={campo.placeholder || (campo.obrigatorio ? '' : 'Opcional')}
      required={campo.obrigatorio}
      aria-invalid={hasError}
      onChange={(e) => onAlterar(e.target.value)}
      className={`w-full min-h-[48px] px-3.5 rounded-xl border ${borderClass} text-base text-[#111827] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:border-transparent`}
    />
  );
}

function calcularAreaLinhaSeAplicavel(linha: Record<string, unknown>): number | null {
  const larg = Number(linha.largura);
  const alt = Number(linha.altura);
  if (
    linha.largura !== undefined &&
    linha.altura !== undefined &&
    linha.largura !== '' &&
    linha.altura !== '' &&
    Number.isFinite(larg) &&
    Number.isFinite(alt)
  ) {
    return Math.max(0, larg * alt);
  }
  return null;
}

export function DynamicFieldsRenderer({
  campos,
  dados,
  onChange,
  idPrefix = '',
  campoErro = null,
}: DynamicFieldsRendererProps) {
  if (campos.length === 0) {
    return (
      <div className="text-sm text-slate-500 dark:text-slate-400 py-2">
        Esta categoria não possui campos técnicos adicionais configurados.
      </div>
    );
  }

  const atualizarCampo = (chave: string, valor: unknown) => {
    onChange({...dados, [chave]: valor});
  };

  const camposSimples = campos.filter((c) => c.tipo !== 'grupo_repetivel');
  const grupos = campos.filter((c) => c.tipo === 'grupo_repetivel');

  return (
    <div className="space-y-6">
      {camposSimples.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {camposSimples.map((campo) => {
            const inputId = `${idPrefix}campo-${campo.chave}`;
            const temErro =
              campoErro !== null &&
              campoErro.chaveCampo === campo.chave &&
              campoErro.linhaIndex === undefined;
            return (
              <div key={campo.chave}>
                <label
                  htmlFor={inputId}
                  className={`block text-sm font-medium mb-1.5 ${
                    temErro
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span>{campo.label}</span>
                  {!campo.obrigatorio && (
                    <span className="text-xs font-normal text-slate-400 dark:text-slate-500 ml-1.5">
                      opcional
                    </span>
                  )}
                </label>
                {renderCampoSimples(
                  campo,
                  dados[campo.chave],
                  (v) => atualizarCampo(campo.chave, v),
                  inputId,
                  temErro,
                )}
                {temErro && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1">
                    {campoErro.mensagem}
                  </p>
                )}
                {!temErro && campo.dica && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{campo.dica}</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {grupos.map((grupo) => {
        const subcampos = grupo.subcampos || [];
        const linhas = Array.isArray(dados[grupo.chave])
          ? (dados[grupo.chave] as Record<string, unknown>[])
          : [];

        const adicionarLinha = () => {
          atualizarCampo(grupo.chave, [...linhas, criarLinhaGrupoInicial(subcampos)]);
        };

        const removerLinha = (idx: number) => {
          atualizarCampo(
            grupo.chave,
            linhas.filter((_, i) => i !== idx),
          );
        };

        const atualizarLinha = (idx: number, subChave: string, valor: unknown) => {
          atualizarCampo(
            grupo.chave,
            linhas.map((linha, i) => (i === idx ? {...linha, [subChave]: valor} : linha)),
          );
        };

        const grupoErroSemLinhas =
          campoErro !== null &&
          campoErro.chaveCampo === grupo.chave &&
          campoErro.linhaIndex === undefined;

        return (
          <div
            key={grupo.chave}
            id={`${idPrefix}grupo-${grupo.chave}`}
            className={`border rounded-2xl p-4 space-y-3 ${
              grupoErroSemLinhas
                ? 'border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/40 dark:bg-rose-950/20'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3
                  className={`text-sm font-bold ${
                    grupoErroSemLinhas
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-[#111827] dark:text-slate-100'
                  }`}
                >
                  {grupo.label}
                  {!grupo.obrigatorio && (
                    <span className="text-xs font-normal text-slate-400 dark:text-slate-500 ml-1.5">
                      opcional
                    </span>
                  )}
                </h3>
                {grupo.dica && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">{grupo.dica}</p>
                )}
                {grupoErroSemLinhas && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1">
                    {campoErro.mensagem}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={adicionarLinha}
                className="min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.98] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>{grupo.botaoAdicionar || 'Adicionar'}</span>
              </button>
            </div>

            {linhas.length === 0 ? (
              <div className="bg-white dark:bg-[#131924] border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhum item adicionado em {grupo.label}.
              </div>
            ) : (
              <div className="space-y-3">
                {linhas.map((linha, idx) => {
                  const areaLinha = calcularAreaLinhaSeAplicavel(linha);
                  return (
                    <div
                      key={idx}
                      className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                          Item #{idx + 1}
                          {areaLinha !== null && ` · ${formatNumber(areaLinha)} m²`}
                        </span>
                        {(linhas.length > 1 || !grupo.obrigatorio) && (
                          <button
                            type="button"
                            onClick={() => removerLinha(idx)}
                            aria-label={`Remover item ${idx + 1}`}
                            className="min-h-[40px] min-w-[40px] rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {subcampos.map((sub) => {
                          const subId = `${idPrefix}campo-${grupo.chave}-${idx}-${sub.chave}`;
                          const temErroSub =
                            campoErro !== null &&
                            campoErro.chaveCampo === grupo.chave &&
                            campoErro.linhaIndex === idx &&
                            campoErro.subchave === sub.chave;
                          return (
                            <div key={sub.chave}>
                              <label
                                htmlFor={subId}
                                className={`block text-xs font-medium mb-1 ${
                                  temErroSub
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : 'text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                <span>{sub.label}</span>
                                {!sub.obrigatorio && (
                                  <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500 ml-1">
                                    opcional
                                  </span>
                                )}
                              </label>
                              {renderCampoSimples(
                                sub,
                                linha[sub.chave],
                                (v) => atualizarLinha(idx, sub.chave, v),
                                subId,
                                temErroSub,
                              )}
                              {temErroSub && (
                                <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400 mt-1">
                                  Preencha este campo obrigatório.
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
