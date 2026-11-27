import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Client Supabase côté serveur : la session vit dans des cookies httpOnly,
// jamais dans l'URL ni dans le stockage du navigateur.
export async function supabaseServeur() {
  const jar = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (liste) => {
        try {
          for (const { name, value, options } of liste) jar.set(name, value, { ...options, httpOnly: true, sameSite: "lax" });
        } catch {
          // Appel depuis un composant serveur : les cookies sont rafraîchis par proxy.ts.
        }
      },
    },
  });
}
