import {Database, Terminal} from 'lucide-react';

export function ConfigMissingView() {
  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#0B0F17] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#111827] dark:text-slate-100">
              Configuração do Supabase necessária
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Conecte seu projeto Supabase usando variáveis de ambiente
            </p>
          </div>
        </div>

        <div className="space-y-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <p>
            Para iniciar o <strong>OrçaObra</strong>, configure as variáveis de ambiente abaixo no
            arquivo{' '}
            <code className="font-mono text-xs bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
              .env
            </code>{' '}
            ou no painel de Segredos (Secrets) do ambiente e reinicie a aplicação:
          </p>

          <div className="bg-slate-950 text-slate-100 rounded-xl p-4 font-mono text-xs sm:text-sm space-y-1.5 overflow-x-auto border border-slate-800">
            <div className="flex items-center gap-2 text-slate-400 mb-2">
              <Terminal className="w-4 h-4" />
              <span>Variáveis de ambiente obrigatórias</span>
            </div>
            <div>SUPABASE_URL=&quot;https://seu-projeto.supabase.co&quot;</div>
            <div>SUPABASE_ANON_KEY=&quot;sua-chave-anon-publica&quot;</div>
          </div>
        </div>
      </div>
    </div>
  );
}
