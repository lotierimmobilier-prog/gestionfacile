import { InstallerApplication } from "@/components/application-mobile";
import { ChampsAdresse } from "@/components/champs-adresse";
import { ChampsIdentite } from "@/components/champs-identite";
import { ChampsNomAdresse } from "@/components/champs-nom-adresse";
import { Formulaire } from "@/components/formulaires";
import { reglerDelaisRelances, reglerRappelAssurance, reglerRelancesAuto } from "@/lib/actions-locations";
import { delierLiaison, demanderCodeLiaison, enregistrerBailleur, enregistrerCoordonneesPaiement, reglerAlertes, reglerEnvois, reglerLiaison } from "@/lib/actions-parcours";
import { Champ, Etat, LienBouton, Partie, classeSaisie } from "@/components/ui";
import { annulerInvitation, changerRoleMembre, inviterMembre, retirerMembre } from "@/lib/actions-equipe";
import { enregistrerIdentite, enregistrerMarque, enregistrerSignatureTampon } from "@/lib/actions-marque";
import { LIBELLE_ROLE, ROLES_INVITABLES, estProprietaire, peutGerer } from "@/lib/droits";
import { contactEditeur } from "@/contenu/editeur";
import { dateLongue } from "@/lib/dates";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Role } from "@/lib/types";

export const metadata = { title: "Paramètres" };

const TYPES = { particulier: "Particulier", sci: "SCI ou indivision", agence: "Agence" };

export default async function Parametres() {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const { data: membres } = await supabase.from("organisation_membres").select("user_id, role").eq("organisation_id", c.organisation.id);
  const [{ data: niveauxLus }, { data: relancesAutoOuvertes }, { data: reglage }, { data: reglageAlertes }] = await Promise.all([
    supabase.rpc("relances_delais_du_compte", { p_org: c.organisation.id }),
    supabase.rpc("a_fonctionnalite", { p_org: c.organisation.id, p_code: "envois_automatiques" }),
    supabase.from("reglages_relances").select("automatique").eq("organisation_id", c.organisation.id).maybeSingle(),
    supabase.from("reglages_alertes").select("rappel_assurance").eq("organisation_id", c.organisation.id).maybeSingle(),
  ]);
  const niveaux = niveauxLus as { niveau: number; jours: number; jours_defaut: number; libelle: string; recommande: boolean; personnalise: boolean }[] | null;
  const relancesAuto = reglage?.automatique ?? false;
  const rappelAssurance = reglageAlertes?.rappel_assurance ?? false;
  const liaisonDispo = Boolean(process.env.SIGNABAIL_WEBHOOK_SECRET || process.env.CONSTATIO_WEBHOOK_SECRET);
  const [{ data: liaisonActuelle }, { data: liaisonRecue }, { data: etatLiaison }] = liaisonDispo ? await Promise.all([
    supabase.from("reglages_liaison").select("signabail_actif, constatio_actif, partage_auto").eq("organisation_id", c.organisation.id).maybeSingle(),
    supabase.from("liaison_documents").select("id, source, type, nom, statut, motif, created_at").eq("organisation_id", c.organisation.id).order("created_at", { ascending: false }).limit(6),
    supabase.rpc("etat_liaison", { p_org: c.organisation.id }),
  ]) : [{ data: null }, { data: null }, { data: null }];
  const relie = ((etatLiaison ?? []) as { signabail_relie: boolean; constatio_relie: boolean }[])[0] ?? { signabail_relie: false, constatio_relie: false };
  const [{ data: paiementActuel }, { data: alerteActuelle }, { data: envoisActuels }] = await Promise.all([
    supabase.from("coordonnees_paiement_visibles").select("titulaire, iban_fin, banque").eq("organisation_id", c.organisation.id).maybeSingle(),
    supabase.from("reglages_alertes").select("prevenir_paiement, prevenir_retard, rapprochement_auto, revision_auto").eq("organisation_id", c.organisation.id).maybeSingle(),
    supabase.from("reglages_envois").select("avis_echeance, avis_jours, quittance_auto, groupe_25").eq("organisation_id", c.organisation.id).maybeSingle(),
  ]);
  const { data: memorisees } = await supabase.from("suggestions_saisie").select("genre, nom, adresse").order("updated_at", { ascending: false }).limit(60);
  const suggestionsDe = (genre: string) => ((memorisees ?? []) as { genre: string; nom: string; adresse: string }[]).filter((x) => x.genre === genre).map(({ nom, adresse }) => ({ nom, adresse }));
  const contact = contactEditeur();
  const { data: personnalisable } = await supabase.rpc("a_fonctionnalite", { p_org: c.organisation.id, p_code: "marque_personnalisee" });
  const { data: identiteOuverte } = await supabase.rpc("a_fonctionnalite", { p_org: c.organisation.id, p_code: "identite_visuelle" });
  const m = c.marque;
  const proprietaire = estProprietaire(c.role);
  const [{ data: equipeOuverte }, { data: invitations }] = await Promise.all([
    supabase.rpc("a_fonctionnalite", { p_org: c.organisation.id, p_code: "multi_utilisateurs" }),
    proprietaire
      ? supabase.from("invitations").select("id, email, role, expire_le").is("accepte_le", null).is("revoque_le", null).gt("expire_le", new Date().toISOString()).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as { id: string; email: string; role: string; expire_le: string }[] }),
  ]);
  const { data: profils } = await supabase.from("profils").select("id, prenom, nom").in("id", (membres ?? []).map((m) => m.user_id));
  const nomDe = (id: string) => {
    const p = profils?.find((x) => x.id === id);
    return [p?.prenom, p?.nom].filter(Boolean).join(" ") || "Membre";
  };
  const fiche = [
    ["Nom du compte", c.organisation.nom], ["Type", TYPES[c.organisation.type]],
    ["Adresse e-mail de connexion", c.email], ["Votre rôle", LIBELLE_ROLE[c.role]],
  ];

  return (
    <div className="space-y-10">
      <h1 className="px-1 text-[32px] sm:text-[44px]">Paramètres</h1>
      <Partie titre="Votre compte">
        <dl>
          {fiche.map(([libelle, valeur]) => (
            <div key={libelle} className="flex flex-wrap justify-between gap-x-6 border-b border-filet py-3 first:pt-0 last:border-0 last:pb-0">
              <dt className="text-zinc">{libelle}</dt><dd className="font-semibold">{valeur}</dd>
            </div>
          ))}
        </dl>
      </Partie>
      <Partie titre="Application sur votre téléphone" id="application">
        <p className="mb-4 max-w-xl text-zinc">Installez Quittancio sur l'écran d'accueil de votre téléphone : il s'ouvre en plein écran, comme une application, et vous retrouvez vos loyers en un geste.</p>
        <InstallerApplication />
      </Partie>
      {!personnalisable && proprietaire && (
        <Partie titre="Votre logo et votre couleur" id="identite">
          {identiteOuverte ? (
            <>
              <p className="max-w-2xl pb-5 text-[15px] text-zinc">Votre couleur et votre logo habillent votre espace et vos documents PDF.</p>
              <Formulaire auto action={enregistrerIdentite} envoyer="Enregistrer" className="max-w-2xl space-y-8">
                <ChampsIdentite marque={m} />
              </Formulaire>
            </>
          ) : (
            <p className="max-w-2xl text-[15px] text-zinc">Choisir son logo et sa couleur fait partie des offres Plus et Pro Agence. <a href="/abonnement" className="font-semibold text-email underline-offset-4 hover:underline">Voir les offres</a></p>
          )}
        </Partie>
      )}
      {personnalisable && proprietaire ? (
        <Partie titre="Personnalisation de l'agence">
          <p className="max-w-2xl pb-5 text-[15px] text-zinc">
            Votre couleur et votre logo habillent votre espace. Vos informations légales figurent en pied de page ;
            elles seront reprises sur vos documents et dans les espaces de vos propriétaires et locataires.
          </p>
          <Formulaire auto action={enregistrerMarque} envoyer="Enregistrer la personnalisation" className="max-w-2xl space-y-8">
            <ChampsIdentite marque={m} />

            <fieldset className="space-y-4">
              <legend className="text-xl font-bold">Société</legend>
              <Champ libelle="Raison sociale"><input name="raison_sociale" defaultValue={m?.raison_sociale ?? ""} className={classeSaisie} /></Champ>
              <div className="grid gap-4 sm:grid-cols-2">
                <Champ libelle="Forme juridique" aide="Par exemple SAS, SARL, EURL."><input name="forme_juridique" defaultValue={m?.forme_juridique ?? ""} className={classeSaisie} /></Champ>
                <Champ libelle="Capital social" aide="Tel qu'il doit s'afficher, par exemple « 10 000 € »."><input name="capital_social" defaultValue={m?.capital_social ?? ""} className={classeSaisie} /></Champ>
                <Champ libelle="SIRET" aide="14 chiffres, avec ou sans espaces."><input name="siret" inputMode="numeric" defaultValue={m?.siret ?? ""} className={classeSaisie} /></Champ>
                <Champ libelle="Ville du RCS"><input name="rcs" defaultValue={m?.rcs ?? ""} className={classeSaisie} /></Champ>
                <Champ libelle="Numéro de TVA intracommunautaire"><input name="tva_intracom" defaultValue={m?.tva_intracom ?? ""} className={classeSaisie} /></Champ>
                <Champ libelle="Téléphone"><input name="telephone" type="tel" defaultValue={m?.telephone ?? ""} className={classeSaisie} /></Champ>
              </div>
              <ChampsAdresse libelleAdresse="Adresse du siège" defaut={m ?? undefined} />
              <Champ libelle="Adresse e-mail de contact"><input name="email_contact" type="email" defaultValue={m?.email_contact ?? ""} className={classeSaisie} /></Champ>
            </fieldset>

            <fieldset className="space-y-4">
              <legend className="text-xl font-bold">Carte professionnelle et garanties</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Champ libelle="Numéro de carte professionnelle" aide="Votre carte portant la mention « Gestion immobilière »."><input name="carte_pro_numero" defaultValue={m?.carte_pro_numero ?? ""} className={classeSaisie} /></Champ>
                <Champ libelle="Délivrée par" aide="La chambre de commerce et d'industrie qui a délivré la carte."><input name="carte_pro_delivree_par" defaultValue={m?.carte_pro_delivree_par ?? ""} className={classeSaisie} /></Champ>
                <ChampsNomAdresse libelleNom="Garant financier" aideNom="L'organisme qui garantit les fonds que vous détenez pour vos mandants." libelleAdresse="Adresse du garant" nomChamp="garant_nom" adresseChamp="garant_adresse"
                  defautNom={m?.garant_nom ?? ""} defautAdresse={m?.garant_adresse ?? ""} suggestions={suggestionsDe("garant")} />
                <ChampsNomAdresse libelleNom="Assureur de responsabilité civile professionnelle" libelleAdresse="Adresse de l'assureur" nomChamp="assureur_rcp" adresseChamp="assureur_rcp_adresse"
                  defautNom={m?.assureur_rcp ?? ""} defautAdresse={m?.assureur_rcp_adresse ?? ""} suggestions={suggestionsDe("assureur")} />
                <ChampsNomAdresse libelleNom="Médiateur de la consommation" libelleAdresse="Adresse du médiateur" nomChamp="mediateur" adresseChamp="mediateur_adresse"
                  defautNom={m?.mediateur ?? ""} defautAdresse={m?.mediateur_adresse ?? ""} suggestions={suggestionsDe("mediateur")} />
              </div>
              <Champ libelle="Mentions complémentaires" aide="Texte libre ajouté sous vos mentions légales, 2 000 caractères au plus.">
                <textarea name="mentions_libres" rows={3} maxLength={2000} defaultValue={m?.mentions_libres ?? ""} className={`${classeSaisie} py-2`} />
              </Champ>
            </fieldset>
          </Formulaire>
        </Partie>
      ) : c.organisation.type !== "agence" ? (
        <p className="max-w-2xl px-1 text-[15px] text-zinc">La personnalisation (couleur, logo, informations légales) fait partie de l'offre Pro Agence.</p>
      ) : null}
      {(personnalisable || identiteOuverte) && proprietaire && (
        <Partie titre="Signature et tampon" id="signature">
          <p className="max-w-2xl pb-5 text-[15px] text-zinc">
            Importez votre signature et le tampon de l'agence : ils sont posés automatiquement dans le cadre de signature de vos quittances, appels de loyer, courriers
            et de l'attestation CAF. Photographiez ou scannez-les sur une feuille blanche : le fond est rendu transparent pour vous.
          </p>
          <Formulaire action={enregistrerSignatureTampon} envoyer="Enregistrer la signature et le tampon" className="max-w-2xl space-y-6">
            {([["signature", "Signature", m?.signature_type, m?.signature_base64], ["tampon", "Tampon de l'agence", m?.tampon_type, m?.tampon_base64]] as const).map(([genre, libelle, type, base64]) => (
              <fieldset key={genre} className="space-y-3">
                <legend className="text-lg font-bold">{libelle}</legend>
                {base64 && type && (
                  <div className="flex flex-wrap items-center gap-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`data:${type};base64,${base64}`} alt={`${libelle} actuel`} className="max-h-24 max-w-64 rounded-xl border border-filet bg-white p-2" />
                    <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" name={`${genre}_retirer`} className="h-4 w-4 accent-email" />Retirer</label>
                  </div>
                )}
                <Champ libelle={base64 ? `Remplacer ${libelle.toLowerCase()}` : `Importer ${libelle.toLowerCase()}`} aide="Image PNG, JPEG ou WebP (photo acceptée, 8 Mo au plus).">
                  <input name={genre} type="file" accept="image/png,image/jpeg,image/webp" className="block w-full text-[15px] file:mr-3 file:rounded-full file:border-0 file:bg-email-pale file:px-4 file:py-2.5 file:font-semibold file:text-email" />
                </Champ>
              </fieldset>
            ))}
          </Formulaire>
        </Partie>
      )}
      {/* Un compte d'agence n'a pas de bailleur unique : chaque logement a son propriétaire (le mandant), qui figure sur ses quittances. */}
      {c.organisation.type !== "agence" && (
      <Partie titre="Le bailleur sur vos quittances" id="bailleur">
        <p className="max-w-2xl text-[15px] text-zinc">Une quittance doit dire qui la délivre. Ce nom et cette adresse figurent en en-tête de vos quittances, avis et courriers{c.marque?.raison_sociale || c.marque?.adresse ? " (la personnalisation de l'agence ci-dessous les remplace)" : ""}.</p>
        {proprietaire ? (
          <Formulaire auto action={enregistrerBailleur} envoyer="Enregistrer" className="mt-4 max-w-2xl">
            <Champ libelle="Nom du bailleur" aide="Votre nom, ou celui de la société ou de l'indivision qui loue."><input name="nom" required defaultValue={c.organisation.nom} autoComplete="name" className={classeSaisie} /></Champ>
            <ChampsAdresse requis libelleAdresse="Adresse du bailleur" libelleCp="Code postal du bailleur" libelleVille="Ville du bailleur" defaut={c.organisation} />
          </Formulaire>
        ) : <p className="mt-3 text-zinc">Seul le titulaire du compte règle ces informations.</p>}
      </Partie>
      )}

      {liaisonDispo && (
        <Partie titre="Signabail et Constatio" id="liaison">
          <p className="max-w-2xl text-[15px] text-zinc">Votre bail signé avec Signabail et votre état des lieux fait avec Constatio arrivent tout seuls dans « Documents », rangés dans la bonne location. Pour votre sécurité, rien n'est transféré avant que vous ayez <strong className="text-encre">relié vos comptes</strong> : Quittancio vous donne un code à usage unique, que vous saisissez dans Signabail ou dans Constatio.</p>
          {proprietaire && (
            <ul className="mt-4 grid max-w-2xl gap-3 sm:grid-cols-2">
              {([["signabail", "Signabail", relie.signabail_relie], ["constatio", "Constatio", relie.constatio_relie]] as const).map(([source, nom, estRelie]) => (
                <li key={source} className="rounded-2xl border border-filet p-4">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">{nom}{estRelie ? <Etat ton="ok">Relié</Etat> : <Etat>Non relié</Etat>}</p>
                  {estRelie ? (
                    <form action={delierLiaison} className="mt-2"><input type="hidden" name="source" value={source} />
                      <button className="min-h-11 rounded-full px-3 font-semibold text-tampon hover:bg-tampon-pale">Délier mon compte {nom}</button></form>
                  ) : (
                    <Formulaire action={demanderCodeLiaison} envoyer={`Relier mon compte ${nom}`} className="mt-2"><input type="hidden" name="source" value={source} /></Formulaire>
                  )}
                </li>
              ))}
            </ul>
          )}
          {proprietaire ? (
            <Formulaire auto action={reglerLiaison} envoyer="Enregistrer" className="mt-4 max-w-2xl">
              <label className="flex items-start gap-3"><input type="checkbox" name="signabail" defaultChecked={liaisonActuelle?.signabail_actif ?? false} className="mt-1 h-5 w-5 accent-(--color-email)" /><span><span className="font-semibold">Recevoir mes baux signés avec Signabail</span></span></label>
              <label className="flex items-start gap-3"><input type="checkbox" name="constatio" defaultChecked={liaisonActuelle?.constatio_actif ?? false} className="mt-1 h-5 w-5 accent-(--color-email)" /><span><span className="font-semibold">Recevoir mes états des lieux faits avec Constatio</span></span></label>
              <label className="flex items-start gap-3"><input type="checkbox" name="partage" defaultChecked={liaisonActuelle?.partage_auto ?? false} className="mt-1 h-5 w-5 accent-(--color-email)" /><span><span className="font-semibold">Les partager aussitôt avec le locataire</span><br /><span className="text-[15px] text-zinc">Dans son espace, quand le document est rattaché à sa location. Sinon, vous choisissez vous-même, document par document.</span></span></label>
            </Formulaire>
          ) : <p className="mt-3 text-zinc">Seul le titulaire du compte règle la liaison.</p>}
          {(liaisonRecue ?? []).length > 0 && (
            <ul className="mt-5 divide-y divide-filet border-t border-filet pt-3 text-[15px]">
              {(liaisonRecue ?? []).map((x) => (
                <li key={x.id as string} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0">
                  <span className="min-w-0 flex-1 basis-56 break-words"><span className="font-semibold">{x.nom as string}</span> <span className="text-zinc">de {x.source === "signabail" ? "Signabail" : "Constatio"}, le {dateLongue((x.created_at as string).slice(0, 10))}</span>{x.motif ? <span className="block text-sm text-tampon">{x.motif as string}</span> : null}</span>
                  <Etat ton={x.statut === "recu" ? "ok" : "bloquant"}>{x.statut === "recu" ? "Reçu" : "Refusé"}</Etat>
                </li>
              ))}
            </ul>
          )}
        </Partie>
      )}

      <Partie titre="Où vos locataires paient" id="paiement">
        <p className="max-w-2xl text-[15px] text-zinc">Le compte sur lequel vos locataires virent leur loyer. Ils le retrouvent dans leur espace et sur leur avis d'échéance, avec la référence à indiquer. Il est chiffré dès son enregistrement ; l'écran n'en montre ensuite que les quatre derniers caractères.</p>
        {paiementActuel && <p className="mt-3 text-[15px]">Compte enregistré : {paiementActuel.titulaire}{paiementActuel.banque ? `, ${paiementActuel.banque}` : ""}, IBAN se terminant par <strong>{paiementActuel.iban_fin}</strong>.</p>}
        {peutGerer(c.role) ? (
          <Formulaire action={enregistrerCoordonneesPaiement} envoyer={paiementActuel ? "Remplacer le compte" : "Enregistrer le compte"} className="mt-4 max-w-2xl">
            <Champ libelle="Titulaire du compte"><input name="titulaire" required defaultValue={paiementActuel?.titulaire ?? ""} autoComplete="off" className={classeSaisie} /></Champ>
            <Champ libelle="Nom de la banque" aide="Par exemple Crédit Agricole ou Caisse d'Épargne : il figure avec l'IBAN sur l'avis d'échéance et dans l'espace du locataire."><input name="banque" required defaultValue={paiementActuel?.banque ?? ""} autoComplete="off" className={classeSaisie} /></Champ>
            <Champ libelle="IBAN"><input name="iban" required autoComplete="off" placeholder="FR76 …" className={classeSaisie} /></Champ>
          </Formulaire>
        ) : <p className="mt-3 text-zinc">Seule l'équipe de gestion règle ces coordonnées.</p>}
      </Partie>

      <Partie titre="Alertes et automatismes" id="alertes">
        {peutGerer(c.role) ? (
          <Formulaire auto action={reglerAlertes} envoyer="Enregistrer" className="max-w-2xl">
            <p className="text-[15px] text-zinc">Chaque nuit, Quittancio travaille pour vous. Les alertes vous préviennent par e-mail ; les automatismes agissent à votre place, et restent annulables.</p>
            <label className="flex items-start gap-3">
              <input type="checkbox" name="paiement" defaultChecked={alerteActuelle?.prevenir_paiement ?? true} className="mt-1 h-5 w-5 accent-(--color-email)" />
              <span><span className="font-semibold">Me prévenir quand un paiement est enregistré</span><br /><span className="text-[15px] text-zinc">Un seul message par nuit : locataire, logement, montant. Saisie à la main, relevé ou banque.</span></span>
            </label>
            <label className="flex items-start gap-3">
              <input type="checkbox" name="retard" defaultChecked={alerteActuelle?.prevenir_retard ?? true} className="mt-1 h-5 w-5 accent-(--color-email)" />
              <span><span className="font-semibold">Me prévenir quand un loyer est en retard</span><br /><span className="text-[15px] text-zinc">Une seule fois par loyer, dès le lendemain de l'échéance, sans attendre que vous ouvriez l'application.</span></span>
            </label>
            <label className="flex items-start gap-3">
              <input type="checkbox" name="rapprochement" defaultChecked={alerteActuelle?.rapprochement_auto ?? false} className="mt-1 h-5 w-5 accent-(--color-email)" />
              <span><span className="font-semibold">Enregistrer automatiquement les virements sûrs</span><br /><span className="text-[15px] text-zinc">Seulement quand le nom du locataire figure dans le libellé ET que la somme est exactement son loyer. Au moindre doute (même somme déjà vue, paiement semblable), l'entrée vous attend. Un paiement enregistré ainsi s'annule comme les autres, et n'est jamais refait.</span></span>
            </label>
            <label className="flex items-start gap-3">
              <input type="checkbox" name="revision" defaultChecked={alerteActuelle?.revision_auto ?? false} className="mt-1 h-5 w-5 accent-(--color-email)" />
              <span><span className="font-semibold">Réviser automatiquement les loyers et envoyer la lettre</span><br /><span className="text-[15px] text-zinc">Offres Plus et Pro. À la date anniversaire, si l'indice est publié, si le bail prévoit la révision et sans gel du loyer : le loyer est révisé, la lettre part au locataire, et vous en êtes prévenu. Sinon la révision vous attend.</span></span>
            </label>
          </Formulaire>
        ) : <p className="text-zinc">Seule l'équipe de gestion règle les alertes.</p>}
      </Partie>

      <Partie titre="Avis d'échéance et quittances automatiques" id="envois">
        {relancesAutoOuvertes && peutGerer(c.role) ? (
          <Formulaire auto action={reglerEnvois} envoyer="Enregistrer" className="max-w-2xl">
            <p className="text-[15px] text-zinc">Chaque nuit, Quittancio envoie à vos locataires (qui ont une adresse e-mail) ce que vous avez coché ci-dessous. Seuls les loyers à venir sont concernés : activer l'option n'envoie jamais d'anciens documents.</p>
            <p className="flex flex-wrap gap-2">
              <Etat ton={envoisActuels?.avis_echeance ? "ok" : "neutre"}>{envoisActuels?.avis_echeance ? `Avis d'échéance ${envoisActuels.avis_jours} jours avant` : "Avis d'échéance : désactivé"}</Etat>
              <Etat ton={envoisActuels?.quittance_auto ? "ok" : "neutre"}>{envoisActuels?.quittance_auto ? "Quittance automatique" : "Quittance automatique : désactivée"}</Etat>
            </p>
            <label className="flex items-start gap-3 rounded-xl bg-lave p-4">
              <input type="checkbox" name="groupe" defaultChecked={envoisActuels?.groupe_25 ?? false} className="mt-1 h-5 w-5 accent-(--color-email)" />
              <span><span className="font-semibold">Le 25 de chaque mois : un seul PDF, la quittance et l'appel de loyer</span><br /><span className="text-[15px] text-zinc">Chaque locataire reçoit la quittance du mois qui s'achève et l'appel de loyer du mois suivant, avec l'aide au logement (CAF ou MSA) prévisionnelle. Quand cette option est cochée, l'avis d'échéance et la quittance séparés ci-dessous ne partent plus.</span></span>
            </label>
            <label className="flex items-start gap-3">
              <input type="checkbox" name="avis" defaultChecked={envoisActuels?.avis_echeance ?? false} className="mt-1 h-5 w-5 accent-(--color-email)" />
              <span><span className="font-semibold">Envoyer l'avis d'échéance avant la date du loyer</span><br /><span className="text-[15px] text-zinc">Le montant à payer, la date limite et le compte où virer (voir plus haut).</span></span>
            </label>
            <Champ libelle="Jours avant l'échéance"><input name="jours" type="number" min={1} max={15} step={1} required defaultValue={envoisActuels?.avis_jours ?? 5} className={`${classeSaisie} max-w-28`} /></Champ>
            <label className="flex items-start gap-3">
              <input type="checkbox" name="quittance" defaultChecked={envoisActuels?.quittance_auto ?? false} className="mt-1 h-5 w-5 accent-(--color-email)" />
              <span><span className="font-semibold">Envoyer la quittance dès que le loyer est payé en totalité</span><br /><span className="text-[15px] text-zinc">En pièce jointe, à votre nom. Un paiement partiel donne lieu à un reçu, que vous envoyez vous-même.</span></span>
            </label>
          </Formulaire>
        ) : !relancesAutoOuvertes ? (
          <p className="max-w-2xl text-[15px] text-zinc">Aujourd'hui, vous envoyez chaque quittance d'un clic depuis la fiche de la location. L'envoi automatique de l'avis d'échéance et de la quittance fait partie des offres Plus et Pro Agence. <a href="/abonnement" className="font-semibold text-email underline-offset-4 hover:underline">Voir les offres</a></p>
        ) : <p className="text-zinc">Seule l'équipe de gestion règle les envois.</p>}
      </Partie>

      <Partie titre="Relances de loyers impayés" id="relances">
        <ol className="grid max-w-3xl gap-x-6 gap-y-2 text-[15px] sm:grid-cols-2">
          {(niveaux ?? []).map((n) => (
            <li key={n.niveau} className="flex gap-3"><span className="chiffres w-12 shrink-0 font-semibold">J+{n.jours}</span>
              <span>{n.libelle}{n.recommande ? ", à poster en lettre recommandée" : ", par e-mail"}</span></li>
          ))}
        </ol>
        <p className="mt-3 max-w-2xl text-sm text-zinc">Les jours se comptent depuis la date d'échéance du plus ancien loyer impayé. Chaque relance s'arrête dès que le locataire a payé.</p>
        {peutGerer(c.role) && (
          <Formulaire auto key={(niveaux ?? []).map((n) => n.jours).join("-")} action={reglerDelaisRelances} envoyer="Enregistrer les délais" className="mt-5 max-w-2xl border-t border-filet pt-5">
            <input type="hidden" name="org" value={c.organisation.id} />
            <p className="text-[15px] text-zinc">Ces délais sont une pratique de gestion, pas une règle de loi : avancez-les ou reculez-les selon votre façon de faire. Ils vont en augmentant, de 1 à 90 jours. Ils ne changent pas les relances déjà faites.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {(niveaux ?? []).map((n) => (
                <Champ key={n.niveau} libelle={`${n.libelle}, au jour`} aide={n.personnalise ? `Par défaut : J+${n.jours_defaut}` : undefined}>
                  <input name={`jours_${n.niveau}`} type="number" inputMode="numeric" min={1} max={90} required defaultValue={n.jours} className={classeSaisie} />
                </Champ>
              ))}
            </div>
            {(niveaux ?? []).some((n) => n.personnalise) && (
              <label className="flex items-start gap-3 text-[15px]">
                <input type="checkbox" name="retablir" value="oui" className="mt-1 h-5 w-5 accent-(--color-email)" />
                <span>Rétablir les délais par défaut (J+{(niveaux ?? []).map((n) => n.jours_defaut).join(", J+")})</span>
              </label>
            )}
          </Formulaire>
        )}
        {relancesAutoOuvertes && peutGerer(c.role) ? (
          <Formulaire auto key={String(relancesAuto)} action={reglerRelancesAuto} envoyer="Enregistrer" className="mt-5 max-w-2xl border-t border-filet pt-5">
            <input type="hidden" name="org" value={c.organisation.id} />
            <p><Etat ton={relancesAuto ? "ok" : "neutre"}>{relancesAuto ? "Envoi automatique activé" : "Envoi automatique désactivé"}</Etat></p>
            <label className="flex items-start gap-3">
              <input type="checkbox" name="actif" defaultChecked={relancesAuto} className="mt-1 h-5 w-5 accent-(--color-email)" />
              <span><span className="font-semibold">Envoyer les relances automatiquement</span><br />
                <span className="text-[15px] text-zinc">Chaque matin, les trois premières relances partent par e-mail au locataire. La mise en demeure vous est envoyée, prête à imprimer et à poster en recommandé.</span></span>
            </label>
          </Formulaire>
        ) : !relancesAutoOuvertes ? (
          <p className="mt-4 max-w-2xl text-[15px] text-zinc">Aujourd'hui, vous préparez chaque relance d'un clic depuis la fiche de la location. L'envoi automatique fait partie des offres Plus et Pro Agence. <a href="/abonnement" className="font-semibold text-email underline-offset-4 hover:underline">Voir les offres</a></p>
        ) : null}
      </Partie>

      <Partie titre="Assurance des locataires" id="assurance">
        <p className="max-w-2xl text-[15px] text-zinc">Le locataire d'un logement loué avec un bail d'habitation doit justifier de son assurance habitation à la remise des clés, puis chaque année à la demande du propriétaire. Quittancio peut la lui demander à votre place : 30 jours après le début du bail, puis chaque année, ou 30 jours avant la fin de l'attestation que vous avez notée. Trois rappels au plus, espacés de 14 jours, jusqu'à ce que vous notiez la nouvelle attestation sur la fiche de la location.</p>
        {relancesAutoOuvertes && peutGerer(c.role) ? (
          <Formulaire auto key={String(rappelAssurance)} action={reglerRappelAssurance} envoyer="Enregistrer" className="mt-5 max-w-2xl border-t border-filet pt-5">
            <input type="hidden" name="org" value={c.organisation.id} />
            <p><Etat ton={rappelAssurance ? "ok" : "neutre"}>{rappelAssurance ? "Rappel automatique activé" : "Rappel automatique désactivé"}</Etat></p>
            <label className="flex items-start gap-3">
              <input type="checkbox" name="actif" defaultChecked={rappelAssurance} className="mt-1 h-5 w-5 accent-(--color-email)" />
              <span><span className="font-semibold">Demander l'attestation d'assurance automatiquement</span><br />
                <span className="text-[15px] text-zinc">Seuls les baux d'habitation sont concernés. Le locataire répond à votre message en joignant son attestation.</span></span>
            </label>
          </Formulaire>
        ) : !relancesAutoOuvertes ? (
          <p className="mt-4 max-w-2xl text-[15px] text-zinc">Sans rappel automatique, vous suivez les attestations sur chaque fiche de location et vous les demandez d'un clic. Le rappel automatique fait partie des offres Plus et Pro Agence. <a href="/abonnement" className="font-semibold text-email underline-offset-4 hover:underline">Voir les offres</a></p>
        ) : null}
      </Partie>

      <Partie titre="Modèles de courriers">
        <p className="max-w-2xl text-[15px] text-zinc">Les lettres de relance partent avec un texte prêt à l'emploi. Vous pouvez le réécrire à votre façon.</p>
        <LienBouton href="/modeles" ton="contour" className="mt-4">Voir les modèles</LienBouton>
      </Partie>

      <Partie titre="Vos données et votre accès" id="donnees">
        <p className="max-w-2xl text-[15px] text-zinc">Vos données vous appartiennent. Vous pouvez en télécharger une copie complète à tout moment. Pour fermer votre compte, écrivez-nous{contact ? ` à ${contact}` : ""} : nous supprimons vos données, sauf celles que la loi impose de conserver.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          {proprietaire && <a href="/parametres/export" className="inline-flex min-h-12 items-center rounded-full bg-email-pale px-5 font-semibold text-email hover:bg-email hover:text-white">Télécharger mes données</a>}
          <LienBouton href="/nouveau-mot-de-passe" ton="contour">Changer de mot de passe</LienBouton>
        </div>
      </Partie>

      <Partie titre="Équipe" id="equipe">
        <ul>
          {(membres ?? []).map((m) => {
            const modifiable = proprietaire && m.role !== "proprietaire" && m.user_id !== c.userId;
            return (
              <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-filet py-3">
                <span className="font-semibold">{nomDe(m.user_id)}{m.user_id === c.userId && " (vous)"}</span>
                {modifiable ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <form action={changerRoleMembre} className="flex items-center gap-2">
                      <input type="hidden" name="membre" value={m.user_id} />
                      <select name="role" defaultValue={m.role} aria-label={`Rôle de ${nomDe(m.user_id)}`} className="min-h-10 rounded-full border border-filet bg-page px-3 text-[15px]">
                        {ROLES_INVITABLES.map((r) => <option key={r.code} value={r.code}>{r.libelle}</option>)}
                      </select>
                      <button className="min-h-10 rounded-full px-3 text-[15px] font-semibold text-email hover:bg-email-pale">Changer</button>
                    </form>
                    <form action={retirerMembre}><input type="hidden" name="membre" value={m.user_id} />
                      <button className="min-h-10 rounded-full px-3 text-[15px] font-semibold text-tampon hover:bg-tampon-pale">Retirer<span className="sr-only"> {nomDe(m.user_id)}</span></button></form>
                  </span>
                ) : <span className="text-zinc">{LIBELLE_ROLE[m.role as Role]}</span>}
              </li>
            );
          })}
        </ul>
        {proprietaire && (equipeOuverte ? (
          <div className="mt-6 space-y-6">
            {(invitations ?? []).length > 0 && (
              <div>
                <h3 className="text-lg font-semibold">Invitations en attente</h3>
                <ul className="mt-2">
                  {(invitations ?? []).map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-filet py-2.5 text-[15px]">
                      <span><strong>{i.email}</strong> <span className="text-zinc">, {LIBELLE_ROLE[i.role as Role]?.toLowerCase()}, valable jusqu'au {dateLongue(i.expire_le.slice(0, 10))}</span></span>
                      <form action={annulerInvitation}><input type="hidden" name="invitation" value={i.id} />
                        <button className="min-h-10 rounded-full px-3 font-semibold text-tampon hover:bg-tampon-pale">Annuler<span className="sr-only"> l'invitation de {i.email}</span></button></form>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div>
              <h3 className="text-lg font-semibold">Inviter un collaborateur</h3>
              <p className="mt-1 max-w-2xl text-[15px] text-zinc">Un conjoint, un comptable, un assistant : il reçoit un lien par e-mail et se connecte avec sa propre adresse. Vous choisissez ce qu'il peut faire, et vous pouvez lui retirer l'accès à tout moment.</p>
              <Formulaire action={inviterMembre} envoyer="Envoyer l'invitation" className="mt-4 max-w-xl">
                <Champ libelle="Adresse e-mail de la personne"><input name="email" type="email" required autoComplete="off" className={classeSaisie} /></Champ>
                <Champ libelle="Ce qu'elle peut faire">
                  <select name="role" defaultValue="lecteur" className={classeSaisie}>
                    {ROLES_INVITABLES.map((r) => <option key={r.code} value={r.code}>{r.libelle} : {r.description}</option>)}
                  </select>
                </Champ>
              </Formulaire>
            </div>
          </div>
        ) : (
          <p className="pt-3 text-[15px] text-zinc">Inviter un collaborateur fait partie des offres Plus et Pro Agence. <a href="/abonnement" className="font-semibold text-email underline-offset-4 hover:underline">Voir les offres</a></p>
        ))}
      </Partie>
    </div>
  );
}
