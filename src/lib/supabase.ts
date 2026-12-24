import {createClient, type SupabaseClient} from '@supabase/supabase-js';

export interface SupabaseRuntimeConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  appUrl: string;
  configured: boolean;
}

let clientInstance: SupabaseClient | null = null;
let cachedConfig: SupabaseRuntimeConfig | null = null;
let initPromise: Promise<SupabaseRuntimeConfig> | null = null;

export async function loadSupabaseRuntimeConfig(): Promise<SupabaseRuntimeConfig> {
  if (cachedConfig) return cachedConfig;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    let serverConfig: Partial<SupabaseRuntimeConfig> = {};
    try {
      const response = await fetch('/api/config', {cache: 'no-store'});
      if (response.ok) {
        serverConfig = (await response.json()) as Partial<SupabaseRuntimeConfig>;
      }
    } catch {
      // Fallback para variáveis Vite em build estático se /api/config não responder
    }

    const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || '';
    const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || '';

    const supabaseUrl = (serverConfig.supabaseUrl || envUrl).trim();
    const supabaseAnonKey = (serverConfig.supabaseAnonKey || envKey).trim();
    const appUrl = (serverConfig.appUrl || '').trim();
    const configured = Boolean(supabaseUrl && supabaseAnonKey);

    cachedConfig = {
      supabaseUrl,
      supabaseAnonKey,
      appUrl,
      configured,
    };

    if (configured && !clientInstance) {
      clientInstance = createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
        realtime: {
          params: {
            eventsPerSecond: 5,
          },
        },
      });
    }

    return cachedConfig;
  })();

  return initPromise;
}

export function getSupabase(): SupabaseClient {
  if (!clientInstance) {
    throw new Error('Supabase não inicializado. Verifique SUPABASE_URL e SUPABASE_ANON_KEY.');
  }
  return clientInstance;
}

export function getCachedRuntimeConfig(): SupabaseRuntimeConfig | null {
  return cachedConfig;
}
