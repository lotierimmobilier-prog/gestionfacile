import { Formulaire } from "@/components/formulaires";
import { Carte, Champ, Etat, LienBouton, Message, Partie, classeSaisie } from "@/components/ui";
import { enregistrerModele, retablirModele } from "@/lib/actions-modeles";
import { peutGerer } from "@/lib/droits";
import { CODES_MODELES, MODELES_ORIGINE, VARIABLES, type Modele } from "@/lib/modeles";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Modèles de courriers" };

export default async function Modeles() {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const [{ data: ouvert }, { data }] = await Promise.all([
    supabase.rpc("a_fonctionnalite", { p_org: c.organisation.id, p_code: "modeles_personnalises" }),
    supabase.from("modeles_documents").select("code, titre, corps").eq("organisation_id", c.organisation.id),
  ]);
  const perso = new Map((data ?? []).map((m) => [m.code as string, m as Modele]));
  const gerer = peutGerer(c.role);

  return (
    <div className="space-y-8">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Modèles de courriers</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Le texte de vos lettres de relance. La formule d'appel au locataire, le total dû et la date sont ajoutés d'eux-mêmes.</p>
      </header>

      {!ouvert && (
        <Carte>
          <p>Vos lettres partent avec le texte d'origine, affiché ci-dessous. Le réécrire fait partie des offres Plus et Pro Agence.</p>
          <LienBouton href="/abonnement" ton="contour" className="mt-4">Voir les offres</LienBouton>
        </Carte>
      )}

      <Carte>
        <h2 className="text-xl">Variables</h2>
        <p className="mt-1 text-[15px] text-zinc">Écrivez-les telles quelles dans le texte : elles sont remplacées dans chaque lettre. Une ligne vide sépare deux paragraphes.</p>
        <dl className="mt-3 grid gap-x-6 gap-y-1 text-[15px] sm:grid-cols-2">
          {Object.entries(VARIABLES).map(([v, sens]) => (
            <div key={v} className="flex gap-2"><dt className="chiffres font-semibold">{`{{${v}}}`}</dt><dd className="text-zinc">{sens}</dd></div>
          ))}
        </dl>
      </Carte>

      {CODES_MODELES.map((code) => {
        const origine = MODELES_ORIGINE[code], m = perso.get(code);
        const actif = ouvert && m ? m : origine;
        return (
          <Partie key={code} titre={origine.libelle} id={code}>
            <p className="mb-4"><Etat ton={ouvert && m ? "ok" : "neutre"}>{ouvert && m ? "Texte personnalisé" : "Texte d'origine"}</Etat></p>
            {ouvert && gerer ? (
              <>
                <Formulaire key={`${code}-${actif.titre}-${actif.corps.length}`} action={enregistrerModele} envoyer="Enregistrer ce modèle" className="max-w-3xl">
                  <input type="hidden" name="code" value={code} />
                  <Champ libelle={`Titre de la lettre, ${origine.libelle.toLowerCase()}`}><input name="titre" required maxLength={120} defaultValue={actif.titre} className={classeSaisie} /></Champ>
                  <Champ libelle={`Texte de la lettre, ${origine.libelle.toLowerCase()}`}><textarea name="corps" required rows={9} maxLength={4000} defaultValue={actif.corps} className={`${classeSaisie} h-auto py-3 leading-relaxed`} /></Champ>
                </Formulaire>
                {m && (
                  <form action={retablirModele} className="mt-3">
                    <input type="hidden" name="code" value={code} />
                    <button className="min-h-11 rounded-full px-4 text-[15px] font-semibold text-email hover:bg-email-pale">Revenir au texte d'origine<span className="sr-only">, {origine.libelle.toLowerCase()}</span></button>
                  </form>
                )}
              </>
            ) : (
              <div className="max-w-3xl space-y-3">
                <p className="font-semibold">{actif.titre}</p>
                {actif.corps.split(/\n\s*\n/).map((p, i) => <p key={i} className="text-[15px] text-zinc">{p}</p>)}
              </div>
            )}
            {code === "relance_4" && ouvert && gerer && (
              <Message ton="alerte">Une mise en demeure engage : gardez un délai de paiement précis, et faites relire votre texte avant un usage contentieux.</Message>
            )}
          </Partie>
        );
      })}
    </div>
  );
}
