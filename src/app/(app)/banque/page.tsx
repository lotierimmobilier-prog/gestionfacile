import { notFound } from "next/navigation";
import { Formulaire } from "@/components/formulaires";
import { Champ, Etat, Partie, classeSaisie } from "@/components/ui";
import { annulerOrdre, comptabiliserOrdre, enregistrerCompteAgence, preparerOrdre } from "@/lib/actions-banque";
import { euros } from "@/lib/argent";
import { aujourdhuiParis, dateLongue } from "@/lib/dates";
import { estProprietaire, peutGerer } from "@/lib/droits";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Banque" };

type Ordre = { id: string; type: "prelevement" | "virement"; numero: number; date_execution: string; nb: number; total_cents: number; statut: "genere" | "comptabilise" | "annule" };
const STATUTS = { genere: { libelle: "À transmettre", ton: "alerte" }, comptabilise: { libelle: "Comptabilisé", ton: "ok" }, annule: { libelle: "Annulé", ton: "neutre" } } as const;

export default async function Banque() {
  const c = await contexte();
  if (c.plan.edition !== "pro") notFound();
  const supabase = await supabaseServeur();
  const [{ data: compte }, { data: o }] = await Promise.all([
    supabase.from("coordonnees_bancaires_visibles").select("*").eq("organisation_id", c.organisation.id).maybeSingle(),
    supabase.from("ordres_sepa").select("*").eq("organisation_id", c.organisation.id).order("numero", { ascending: false }),
  ]);
  const ordres = (o ?? []) as Ordre[];
  const gerer = peutGerer(c.role);

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Banque</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Préparez ici les fichiers à déposer sur le site de votre banque : prélèvements des loyers et virements aux propriétaires.</p>
      </header>

      <Partie titre="Compte de l'agence">
        {compte && <p className="mb-5 text-[15px]">Compte enregistré : {compte.titulaire}, IBAN se terminant par <strong>{compte.iban_fin}</strong>{compte.ics ? `, identifiant créancier ${compte.ics}` : ", sans identifiant créancier"}.</p>}
        {estProprietaire(c.role) ? (
          <Formulaire action={enregistrerCompteAgence} envoyer={compte ? "Remplacer le compte" : "Enregistrer le compte"} className="max-w-2xl">
            <Champ libelle="Titulaire du compte"><input name="titulaire" required defaultValue={compte?.titulaire ?? ""} className={classeSaisie} /></Champ>
            <Champ libelle="IBAN" aide="Le compte qui reçoit les prélèvements et d'où partent les virements. Il est chiffré dès son enregistrement ; l'écran n'en montre ensuite que les quatre derniers caractères.">
              <input name="iban" required autoComplete="off" placeholder="FR76 …" className={classeSaisie} />
            </Champ>
            <Champ libelle="Identifiant créancier SEPA (ICS)" aide="Attribué par votre banque, il est nécessaire pour émettre des prélèvements. Il commence par FR suivi de deux chiffres et de ZZZ.">
              <input name="ics" defaultValue={compte?.ics ?? ""} autoComplete="off" placeholder="FR12ZZZ123456" className={classeSaisie} />
            </Champ>
          </Formulaire>
        ) : <p className="text-zinc">Seul le propriétaire du compte règle les coordonnées bancaires.</p>}
      </Partie>

      {gerer && compte && (
        <div className="grid gap-8 lg:grid-cols-2">
          <Partie titre="Prélever les loyers">
            <p className="mb-4 text-[15px] text-zinc">Pour chaque location munie d'un mandat de prélèvement : ce qui reste dû à la date choisie.</p>
            <Formulaire action={preparerOrdre} envoyer="Préparer les prélèvements">
              <input type="hidden" name="type" value="prelevement" />
              <Champ libelle="Date de prélèvement"><input name="date" type="date" required defaultValue={aujourdhuiParis()} className={classeSaisie} /></Champ>
            </Formulaire>
          </Partie>
          <Partie titre="Virer aux propriétaires">
            <p className="mb-4 text-[15px] text-zinc">Les reversements des comptes rendus de gestion validés, pas encore virés.</p>
            <Formulaire action={preparerOrdre} envoyer="Préparer les virements">
              <input type="hidden" name="type" value="virement" />
              <Champ libelle="Date du virement"><input name="date" type="date" required defaultValue={aujourdhuiParis()} className={classeSaisie} /></Champ>
            </Formulaire>
          </Partie>
        </div>
      )}

      {ordres.length > 0 && (
        <Partie titre="Ordres">
          <ul className="divide-y divide-filet">
            {ordres.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 basis-64">
                  <h3 className="font-semibold">Ordre n° {x.numero} : {x.type === "prelevement" ? "prélèvements" : "virements"} du {dateLongue(x.date_execution)}</h3>
                  <p className="chiffres text-sm text-zinc">{x.nb} opération{x.nb > 1 ? "s" : ""}, {euros(x.total_cents)}</p>
                </div>
                <Etat ton={STATUTS[x.statut].ton}>{STATUTS[x.statut].libelle}</Etat>
                {x.statut !== "annule" && (
                  <a href={`/banque/ordre/${x.id}`} className="rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">
                    Fichier XML<span className="sr-only"> de l'ordre n° {x.numero}</span>
                  </a>
                )}
                {gerer && x.statut === "genere" && (
                  <>
                    <Formulaire action={comptabiliserOrdre} envoyer={x.type === "prelevement" ? "Prélèvements exécutés" : "Virements partis"} className="space-y-2!">
                      <input type="hidden" name="ordre" value={x.id} />
                    </Formulaire>
                    <form action={annulerOrdre}>
                      <input type="hidden" name="ordre" value={x.id} />
                      <button aria-label={`Annuler l'ordre n° ${x.numero}`} className="rounded-full px-3 py-2 text-sm font-semibold text-tampon hover:bg-tampon-pale">Annuler</button>
                    </form>
                  </>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-5 border-t border-filet pt-4 text-[15px] text-zinc">
            Un ordre « à transmettre » n'a encore rien enregistré. Une fois la banque passée, confirmez : les loyers prélevés sont alors encaissés.
            Un prélèvement rejeté s'annule ensuite sur la fiche de la location.
          </p>
        </Partie>
      )}
    </div>
  );
}
