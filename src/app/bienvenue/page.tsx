import { redirect } from "next/navigation";
import { Formulaire } from "@/components/formulaires";
import { Champ, classeSaisie } from "@/components/ui";
import { creerCompte } from "@/lib/actions-compte";
import { lotsGratuits } from "@/lib/offre-gratuite";
import { LogoProduit } from "@/components/marque";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Bienvenue", robots: { index: false, follow: false } };

const PROFILS = [
  { valeur: "particulier", titre: "Un particulier", texte: "Je loue un ou plusieurs logements en mon nom." },
  { valeur: "sci", titre: "Une SCI ou une indivision", texte: "Les biens appartiennent à plusieurs personnes ou à une société familiale." },
  { valeur: "agence", titre: "Une agence", texte: "Je gère des biens pour le compte de propriétaires (carte G)." },
];

export default async function Bienvenue() {
  const LOTS_GRATUITS = await lotsGratuits();
  const supabase = await supabaseServeur();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/connexion");
  const [{ data: profil }, { count }] = await Promise.all([
    supabase.from("profils").select("prenom, nom").eq("id", auth.user.id).maybeSingle(),
    supabase.from("organisation_membres").select("*", { count: "exact", head: true }).eq("user_id", auth.user.id),
  ]);
  if (count) redirect("/tableau-de-bord");

  return (
    <main className="min-h-screen bg-lave px-5 pb-16 md:px-8">
      <p className="mx-auto max-w-xl py-6 md:max-w-3xl md:py-10"><LogoProduit /></p>
      <div className="mx-auto max-w-xl rounded-(--radius-carte) border border-filet bg-page p-6 sm:p-9 md:max-w-3xl md:p-12">
        <h1 className="text-3xl sm:text-4xl">Bienvenue{profil?.prenom ? `, ${profil.prenom}` : ""}.</h1>
        <p className="mt-2 text-lg text-zinc">Trois questions, et votre espace est prêt.</p>

        <Formulaire action={creerCompte} envoyer="Ouvrir mon espace" className="mt-8 space-y-7">
          <fieldset>
            <legend className="text-[15px] font-semibold">1. Vous êtes…</legend>
            <div className="mt-2 grid gap-2 md:grid-cols-3 md:gap-3">
              {PROFILS.map((p, i) => (
                <label key={p.valeur} className="flex cursor-pointer items-start gap-3 rounded-2xl border border-filet px-4 py-3 md:py-4 has-[:checked]:border-email has-[:checked]:bg-email-pale">
                  <input type="radio" name="type" value={p.valeur} defaultChecked={i === 0} className="mt-1.5 accent-email" />
                  <span><strong className="block">{p.titre}</strong><span className="text-[15px] text-zinc">{p.texte}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <Champ libelle="2. Nom de votre compte" aide="Votre nom, celui de votre SCI ou celui de votre agence. Il figurera sur vos documents ; vous pourrez le modifier.">
            <input name="nom" required defaultValue={[profil?.prenom, profil?.nom].filter(Boolean).join(" ")} className={classeSaisie} />
          </Champ>
          <Champ libelle="3. Combien de logements louez-vous ?" aide={`Jusqu'à ${LOTS_GRATUITS} logement${LOTS_GRATUITS > 1 ? "s" : ""}, l'offre est gratuite sans limite de durée. Un garage ou un parking loué à part compte pour un logement.`}>
            <input name="lots" type="number" min={0} max={9999} inputMode="numeric" defaultValue={1} className={`${classeSaisie} max-w-32`} />
          </Champ>
          <label className="flex items-start gap-3 text-[15px]">
            <input type="checkbox" name="exemple" defaultChecked className="mt-1 h-4 w-4 accent-email" />
            <span>Charger des données d'exemple pour découvrir l'outil. <span className="text-zinc">Elles ne comptent pas dans votre offre et se suppriment d'un clic.</span></span>
          </label>
        </Formulaire>
      </div>
    </main>
  );
}
