import { isSupabaseConfigured } from "@/lib/supabase/env";

/**
 * Shown at the top of every page when the Supabase env vars are missing, so the
 * app degrades to a clear message instead of a stack of failed requests.
 */
export function ConfigBanner() {
  if (isSupabaseConfigured) return null;
  return (
    <div className="bg-amber-500 px-4 py-2 text-center text-sm font-medium text-white">
      Family HQ isn&rsquo;t connected yet. Add your Supabase keys to{" "}
      <code className="rounded bg-black/15 px-1">.env.local</code> — see the README.
    </div>
  );
}
