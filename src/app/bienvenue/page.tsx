import { redirect } from "next/navigation";
import { Formulaire } from "@/components/formulaires";
import { Carte, Champ, classeSaisie } from "@/components/ui";
import { creerCompte } from "@/lib/actions-compte";
import { LOTS_GRATUITS } from "@/lib/offres";
import { NOM_PRODUIT } from "@/lib/produit";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Bienvenue" };

const PROFILS = [
  { valeur: "particulier", titre: "Un particulier", texte: "Je loue un ou plusieurs logements en mon nom." },
  { valeur: "sci", titre: "Une SCI ou une indivision", texte: "Les biens appartiennent à plusieurs personnes ou à une société familiale." },
  { valeur: "agence", titre: "Une agence", texte: "Je gère des biens pour le compte de propriétaires (carte G)." },
];

export default async function Bienvenue() {
  const supabase = await supabaseServeur();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/connexion");
  const [{ data: profil }, { count }] = await Promise.all([
    supabase.from("profils").select("prenom, nom").eq("id", auth.user.id).maybeSingle(),
    supabase.from("organisation_membres").select("*", { count: "exact", head: true }).eq("user_id", auth.user.id),
  ]);
  if (count) redirect("/tableau-de-bord");

  return (
    <main className="mx-auto max-w-2xl px-5 py-10">
      <p className="font-[family-name:var(--font-titre)] text-lg font-bold text-marque">{NOM_PRODUIT}</p>
      <h1 className="mt-6 text-3xl font-bold">Bienvenue{profil?.prenom ? `, ${profil.prenom}` : ""}.</h1>
      <p className="mt-2 text-discret">Trois questions, et votre espace est prêt.</p>

      <Carte className="mt-6">
        <Formulaire action={creerCompte} envoyer="Ouvrir mon espace">
          <fieldset>
            <legend className="mb-2 text-sm font-medium">1. Vous êtes…</legend>
            <div className="grid gap-2">
              {PROFILS.map((p, i) => (
                <label key={p.valeur} className="flex cursor-pointer gap-3 rounded-xl border border-trait p-3 has-[:checked]:border-marque has-[:checked]:bg-marque-pale">
                  <input type="radio" name="type" value={p.valeur} defaultChecked={i === 0} className="mt-1 accent-marque" />
                  <span><strong className="block text-[15px]">{p.titre}</strong><span className="text-sm text-discret">{p.texte}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <Champ libelle="2. Nom de votre compte" aide="Votre nom, celui de votre SCI ou celui de votre agence. Il figurera sur vos documents ; vous pourrez le modifier.">
            <input name="nom" required defaultValue={[profil?.prenom, profil?.nom].filter(Boolean).join(" ")} className={classeSaisie} />
          </Champ>
          <Champ libelle="3. Combien de logements louez-vous ?" aide={`Jusqu'à ${LOTS_GRATUITS} logements, l'offre est gratuite sans limite de durée. Un garage ou un parking loué à part compte pour un logement.`}>
            <input name="lots" type="number" min={0} max={9999} inputMode="numeric" defaultValue={1} className={`${classeSaisie} max-w-32`} />
          </Champ>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="exemple" defaultChecked className="mt-0.5 h-4 w-4 accent-marque" />
            <span>Charger des données d'exemple pour découvrir l'outil. <span className="text-discret">Elles ne comptent pas dans votre offre et se suppriment d'un clic.</span></span>
          </label>
        </Formulaire>
      </Carte>
    </main>
  );
}
