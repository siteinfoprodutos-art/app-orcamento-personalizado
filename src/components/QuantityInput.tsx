import {Minus, Plus} from 'lucide-react';
import {useEffect, useState} from 'react';
import {formatQuantidadeBR, parseQuantidadeDecimal} from '../lib/format';

interface QuantityInputProps {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  step?: number;
  ariaLabel?: string;
  className?: string;
}

export function QuantityInput({
  id,
  value,
  onChange,
  min = 0,
  step = 1,
  ariaLabel = 'Quantidade',
  className = '',
}: QuantityInputProps) {
  const [texto, setTexto] = useState(() => formatQuantidadeBR(value));
  const [focado, setFocado] = useState(false);

  useEffect(() => {
    if (!focado) {
      setTexto(formatQuantidadeBR(value));
    }
  }, [value, focado]);

  const aplicarPasso = (delta: number) => {
    const proximoRaw = Math.max(min, value + delta);
    const proximo = Math.round((proximoRaw + Number.EPSILON) * 10000) / 10000;
    onChange(proximo);
    setTexto(formatQuantidadeBR(proximo));
  };

  return (
    <div
      className={`flex items-stretch min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden focus-within:ring-2 focus-within:ring-teal-600 focus-within:border-transparent transition-shadow ${className}`}
    >
      <button
        type="button"
        onClick={() => aplicarPasso(-step)}
        disabled={value <= min}
        aria-label={`Diminuir ${ariaLabel.toLowerCase()}`}
        className="w-11 min-h-[48px] shrink-0 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 dark:active:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer border-r border-slate-200 dark:border-slate-800 transition-colors"
      >
        <Minus className="w-4 h-4" />
      </button>

      <input
        id={id}
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        value={texto}
        onFocus={(e) => {
          setFocado(true);
          e.currentTarget.select();
        }}
        onBlur={() => {
          setFocado(false);
          const parsed = parseQuantidadeDecimal(texto);
          const clamped = Math.max(min, parsed);
          onChange(clamped);
          setTexto(formatQuantidadeBR(clamped));
        }}
        onChange={(e) => {
          const raw = e.target.value;
          // Permite apenas dígitos, vírgula e ponto
          if (!/^[0-9.,]*$/.test(raw)) return;
          setTexto(raw);
          const parsed = parseQuantidadeDecimal(raw);
          onChange(Math.max(min, parsed));
        }}
        placeholder="0"
        className="w-full min-w-0 px-2 bg-transparent text-center text-sm sm:text-base font-semibold text-[#111827] dark:text-slate-100 tabular-nums focus:outline-none"
      />

      <button
        type="button"
        onClick={() => aplicarPasso(step)}
        aria-label={`Aumentar ${ariaLabel.toLowerCase()}`}
        className="w-11 min-h-[48px] shrink-0 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 dark:active:bg-slate-700 cursor-pointer border-l border-slate-200 dark:border-slate-800 transition-colors"
      >
        <Plus className="w-4 h-4" />
      </button>
    </div>
  );
}
