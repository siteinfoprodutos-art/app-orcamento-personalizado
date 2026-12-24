import {X} from 'lucide-react';
import {formatCurrencyInput, parseCurrencyDigits} from '../lib/format';

interface CurrencyInputProps {
  id?: string;
  value: number | null;
  onChange: (value: number | null) => void;
  optional?: boolean;
  required?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  hasError?: boolean;
  className?: string;
}

export function CurrencyInput({
  id,
  value,
  onChange,
  optional = false,
  required = false,
  placeholder,
  ariaLabel,
  hasError = false,
  className = '',
}: CurrencyInputProps) {
  const formatted =
    optional && (value === null || value === undefined)
      ? ''
      : value === null || value === undefined
        ? ''
        : formatCurrencyInput(value);

  return (
    <div className={`relative ${className}`}>
      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 dark:text-slate-400 pointer-events-none select-none">
        R$
      </span>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        aria-label={ariaLabel}
        required={required && !optional}
        value={formatted}
        placeholder={placeholder || (optional ? 'A consultar' : '0,00')}
        onChange={(e) => {
          const parsed = parseCurrencyDigits(e.target.value, optional);
          onChange(parsed);
        }}
        className={`w-full min-h-[48px] pl-10 ${
          optional && value !== null && value !== undefined ? 'pr-9' : 'pr-3.5'
        } rounded-xl border ${
          hasError
            ? 'border-rose-500 ring-2 ring-rose-500/30 bg-rose-50/40 dark:bg-rose-950/20'
            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
        } text-base text-[#111827] dark:text-slate-100 tabular-nums placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
          hasError ? 'focus:ring-rose-500' : 'focus:ring-teal-600'
        } focus:border-transparent transition-shadow`}
      />
      {optional && value !== null && value !== undefined && (
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label="Limpar preço"
          className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
