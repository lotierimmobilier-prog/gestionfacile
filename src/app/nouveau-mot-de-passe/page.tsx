import { redirect } from "next/navigation";
import { Formulaire } from "@/components/formulaires";
import { LogoProduit } from "@/components/marque";
import { Champ, classeSaisie } from "@/components/ui";
import { changerMotDePasse } from "@/lib/actions-compte";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Nouveau mot de passe", robots: { index: false, follow: false } };

// Atteinte par le lien reçu par e-mail (session ouverte par /auth/retour) ou depuis les paramètres.
export default async function NouveauMotDePasse() {
  const supabase = await supabaseServeur();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/connexion");
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-5 py-10">
      <LogoProduit />
      <div className="rounded-(--radius-carte) border border-filet bg-page p-6 sm:p-9">
        <h1 className="text-4xl">Nouveau mot de passe</h1>
        <p className="mt-2 text-zinc">Pour le compte {data.user.email}.</p>
        <Formulaire action={changerMotDePasse} envoyer="Enregistrer le mot de passe" className="mt-8">
          <Champ libelle="Nouveau mot de passe" aide="Au moins 10 caractères. Une phrase courte est plus sûre et plus facile à retenir qu'un mot compliqué.">
            <input name="mot_de_passe" type="password" autoComplete="new-password" minLength={10} required className={classeSaisie} />
          </Champ>
          <Champ libelle="Confirmez le mot de passe"><input name="confirmation" type="password" autoComplete="new-password" minLength={10} required className={classeSaisie} /></Champ>
        </Formulaire>
      </div>
    </main>
  );
}
