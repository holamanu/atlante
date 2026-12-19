// Account con Supabase: accesso con email e password, progressi salvati online.
// Attivo solo se src/config.ts (o VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) ha i valori del progetto.
// Dentro il link Claude i collegamenti esterni sono bloccati: lì l'account non compare.
import type { SupabaseClient, Session } from '@supabase/supabase-js';
import { mergeProgress } from './history';
import type { Progress } from './progress';

import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config';

const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || SUPABASE_URL;
const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || SUPABASE_ANON_KEY;
/** Nel link Claude (dove esiste window.claude) i collegamenti esterni sono bloccati. */
const inClaudeLink = () => typeof window !== 'undefined' && 'claude' in window;

export const accountConfigured = () => !!(URL_ && KEY) && !inClaudeLink();

export interface AccountState { email: string | null; sync: 'off' | 'ok' | 'saving' | 'error'; lastSync: string | null }

let client: SupabaseClient | null = null;
let session: Session | null = null;
let listener: ((s: AccountState) => void) | null = null;
const state: AccountState = { email: null, sync: 'off', lastSync: null };
const emit = () => listener?.({ ...state });

async function getClient() {
  if (!accountConfigured()) return null;
  if (!client) {
    const { createClient } = await import('@supabase/supabase-js');
    client = createClient(URL_!, KEY!, { auth: { persistSession: true, storageKey: 'atlante.account' } });
  }
  return client;
}

/**
 * Avvio: recupera la sessione salvata e, se c'è, unisce i progressi online con quelli del browser.
 * `apply` riceve i progressi uniti e li salva in locale.
 */
export async function initAccount(local: () => Progress, apply: (p: Progress) => void, onChange: (s: AccountState) => void) {
  listener = onChange;
  const c = await getClient();
  if (!c) return;
  const { data } = await c.auth.getSession();
  session = data.session;
  c.auth.onAuthStateChange((_event, s) => {
    const was = session?.user.id;
    session = s;
    state.email = s?.user.email ?? null;
    if (!s) state.sync = 'off';
    emit();
    if (s && s.user.id !== was) void pull(local, apply);
  });
  state.email = session?.user.email ?? null;
  emit();
  if (session) await pull(local, apply);
}

async function pull(local: () => Progress, apply: (p: Progress) => void) {
  const c = await getClient();
  if (!c || !session) return;
  state.sync = 'saving';
  emit();
  const { data, error } = await c.from('progressi').select('dati').eq('user_id', session.user.id).maybeSingle();
  if (error) { state.sync = 'error'; emit(); return; }
  const merged = data?.dati ? mergeProgress(local(), data.dati as Partial<Progress>) : local();
  apply(merged);
  await push(merged);
}

let timer: ReturnType<typeof setTimeout> | null = null;
/** Dopo ogni partita: salva online (con un piccolo ritardo per raggruppare i salvataggi). */
export function schedulePush(p: Progress) {
  if (!session) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void push(p), 800);
}

async function push(p: Progress) {
  const c = await getClient();
  if (!c || !session) return;
  state.sync = 'saving';
  emit();
  const { error } = await c.from('progressi').upsert({ user_id: session.user.id, dati: p, aggiornato: new Date().toISOString() });
  state.sync = error ? 'error' : 'ok';
  if (!error) state.lastSync = new Date().toISOString();
  emit();
}

export type AuthResult = { ok: true; confirm?: boolean } | { ok: false; message: string };

export async function signIn(email: string, password: string): Promise<AuthResult> {
  const c = await getClient();
  if (!c) return { ok: false, message: 'not configured' };
  const { error } = await c.auth.signInWithPassword({ email, password });
  return error ? { ok: false, message: error.message } : { ok: true };
}

export async function signUp(email: string, password: string): Promise<AuthResult> {
  const c = await getClient();
  if (!c) return { ok: false, message: 'not configured' };
  const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) return { ok: false, message: error.message };
  return { ok: true, confirm: !data.session }; // senza sessione: bisogna confermare l'email
}

export async function signOut() {
  const c = await getClient();
  await c?.auth.signOut();
}
