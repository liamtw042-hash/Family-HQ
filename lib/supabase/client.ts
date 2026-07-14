"use client";

import { createBrowserClient } from "@supabase/ssr";
import { SUPABASE_URL, SUPABASE_ANON_KEY, isSupabaseConfigured } from "./env";

// Re-export for client components that already import these from here.
export { SUPABASE_URL, SUPABASE_ANON_KEY, isSupabaseConfigured };

// Fall back to harmless placeholders so importing this never throws during a
// build with missing env vars. Nothing will connect, but the app still renders.
const url = SUPABASE_URL || "https://placeholder.supabase.co";
const key = SUPABASE_ANON_KEY || "placeholder-anon-key";

// One shared client for the whole tab: page queries and the Realtime socket use
// the same instance (and the same auth token). Avoids duplicate connections.
let client: ReturnType<typeof createBrowserClient> | undefined;

export function createClient() {
  if (!client) client = createBrowserClient(url, key);
  return client;
}
