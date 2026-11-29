import { createClient } from "@supabase/supabase-js";

// Contrôle de santé pour l'hébergeur et la surveillance : le site répond-il, et la base aussi ?
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await supabase.from("plans").select("code").limit(1);
    if (error) throw new Error(error.code);
    return Response.json({ etat: "ok" });
  } catch {
    return Response.json({ etat: "base injoignable" }, { status: 503 });
  }
}
