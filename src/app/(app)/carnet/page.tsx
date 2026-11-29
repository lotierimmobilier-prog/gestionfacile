import { Formulaire } from "@/components/formulaires";
import { Champ, Partie, classeSaisie } from "@/components/ui";
import { ajouterContact, modifierContact, supprimerContact } from "@/lib/actions-travaux";
import { peutGerer } from "@/lib/droits";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import { CATEGORIES_CONTACT, libelleContact, lienTelephone, type Contact } from "@/lib/travaux";

export const metadata = { title: "Carnet d'adresses" };

function ChampsContact({ c }: { c?: Contact }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Nom"><input name="nom" required defaultValue={c?.nom ?? ""} maxLength={120} className={classeSaisie} /></Champ>
        <Champ libelle="Type">
          <select name="categorie" defaultValue={c?.categorie ?? "prestataire"} className={classeSaisie}>
            {CATEGORIES_CONTACT.map((x) => <option key={x.code} value={x.code}>{x.libelle}</option>)}
          </select>
        </Champ>
        <Champ libelle="Société"><input name="societe" defaultValue={c?.societe ?? ""} maxLength={120} className={classeSaisie} /></Champ>
        <Champ libelle="Téléphone"><input name="telephone" type="tel" defaultValue={c?.telephone ?? ""} maxLength={30} className={classeSaisie} /></Champ>
        <Champ libelle="Adresse e-mail"><input name="email" type="email" defaultValue={c?.email ?? ""} maxLength={254} className={classeSaisie} /></Champ>
        <Champ libelle="Adresse postale"><input name="adresse" defaultValue={c?.adresse ?? ""} maxLength={300} className={classeSaisie} /></Champ>
      </div>
      <Champ libelle="Notes" aide="Une information utile : horaires, contrat, numéro de dossier…"><textarea name="notes" rows={2} defaultValue={c?.notes ?? ""} maxLength={1000} className={`${classeSaisie} py-3`} /></Champ>
    </>
  );
}

export default async function Carnet() {
  const c = await contexte();
  const gerer = peutGerer(c.role);
  const { data } = await (await supabaseServeur()).from("contacts").select("id, nom, categorie, societe, telephone, email, adresse, notes").eq("organisation_id", c.organisation.id).order("nom");
  const contacts = (data ?? []) as Contact[];
  const groupes = CATEGORIES_CONTACT.map((g) => ({ ...g, contacts: contacts.filter((x) => x.categorie === g.code) })).filter((g) => g.contacts.length > 0);

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-4xl sm:text-[44px]">Carnet d'adresses</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Vos artisans, votre syndic, votre assureur, votre notaire : leurs coordonnées au même endroit, à un appui de l'appel.</p>
      </header>

      {gerer && (
        <Partie titre="Ajouter un contact" id="ajouter">
          <Formulaire action={ajouterContact} envoyer="Ajouter au carnet" className="max-w-2xl"><ChampsContact /></Formulaire>
        </Partie>
      )}

      {groupes.length === 0 ? (
        <p className="px-1 text-zinc">Votre carnet est vide pour l'instant.</p>
      ) : groupes.map((g) => (
        <Partie key={g.code} titre={libelleContact(g.code)}>
          <ul className="divide-y divide-filet">
            {g.contacts.map((x) => (
              <li key={x.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                  <div className="min-w-0">
                    <h3 className="break-words font-semibold">{x.nom}{x.societe && <span className="font-normal text-zinc">, {x.societe}</span>}</h3>
                    {x.adresse && <p className="text-sm text-zinc">{x.adresse}</p>}
                    {x.notes && <p className="mt-1 whitespace-pre-line text-sm text-zinc">{x.notes}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {x.telephone && <a href={lienTelephone(x.telephone)} className="inline-flex min-h-11 items-center rounded-full bg-email-pale px-4 text-[15px] font-semibold text-email hover:bg-email hover:text-white">Appeler<span className="sr-only"> {x.nom}</span> · {x.telephone}</a>}
                    {x.email && <a href={`mailto:${x.email}`} className="inline-flex min-h-11 items-center rounded-full border border-filet px-4 text-[15px] font-semibold text-email hover:bg-email-pale">Écrire<span className="sr-only"> à {x.nom}</span></a>}
                  </div>
                </div>
                {gerer && (
                  <details className="mt-3">
                    <summary className="min-h-11 cursor-pointer py-2 text-[15px] font-semibold text-email">Modifier ou supprimer</summary>
                    <Formulaire action={modifierContact} envoyer="Enregistrer" className="mt-2 max-w-2xl">
                      <input type="hidden" name="id" value={x.id} /><ChampsContact c={x} />
                    </Formulaire>
                    <form action={supprimerContact} className="mt-2"><input type="hidden" name="id" value={x.id} />
                      <button className="min-h-11 rounded-full px-4 text-[15px] font-semibold text-tampon hover:bg-tampon-pale">Supprimer ce contact<span className="sr-only"> {x.nom}</span></button></form>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </Partie>
      ))}
    </div>
  );
}
