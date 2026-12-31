import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/**
 * The server connection, or null when this build has no server settings.
 * Everything works on the device without it. Tests always run without it.
 */
export const supabase: SupabaseClient | null =
  url && key && import.meta.env.MODE !== 'test' ? createClient(url, key) : null;
