import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PDFDocument } from "pdf-lib";
import { adresseDe } from "@/components/logements";
import { aideRetenue } from "./aide-logement";
import { composerAppelLoyer } from "./appel-loyer";
import { bailleurDuLot } from "./bailleur";
import { montantsParLocataire, partsDuBail, repartirMontant } from "./colocation";
import { euros } from "./argent";
import { courrielQuittanceEtAppel } from "./courriel";
import { envoyerCourriel } from "./courriel-envoi";
import { aujourdhuiParis, moisAnnee, periodeLisible } from "./dates";
import { lireOrg, type Org } from "./envois-auto";
import { lirePartsAide } from "./part-aide";
import { composerQuittance } from "./quittance";
import { COLONNES_SOLDE, soldeNul, versSolde } from "./solde-location";
import { documentEnPdf, quittanceEnPdf } from "./quittance-pdf";

export type BilanGroupes = { envoyes: number; echecs: number; nonConfigure: boolean };

/** Assemble des PDF en un seul, dans l'ordre donné. */
async function fusionner(pdfs: Uint8Array[]): Promise<Uint8Array> {
  const sortie = await PDFDocument.create();
  for (const p of pdfs) {
    const src = await PDFDocument.load(new Uint8Array(p));
    for (const page of await sortie.copyPages(src, src.getPageIndices())) sortie.addPage(page);
  }
  return sortie.save();
}

type Echeance = { id: string; periode_debut: string; periode_fin: string; date_echeance: string; loyer_cents: number; charges_cents: number; paye_cents: number; statut: string; reste_cents: number; en_retard: boolean };

export type LigneGroupe = { bail_id: string; organisation_id: string; echeance_courante: string | null; echeance_suivante: string };
export type Trace = { bailId: string; organisationId: string; echeanceId: string; destinataire: string; objet: string; reussi: boolean };

/** Un bail : la quittance du mois qui s'achève (s'il a été payé) et l'appel de loyer du mois suivant, un PDF par locataire, envoyés par e-mail. */
export async function envoyerBailGroupe(client: SupabaseClient, org: Org, l: LigneGroupe, bilan: BilanGroupes, tracer: (t: Trace) => Promise<void>, apercu?: { pdf?: Uint8Array }): Promise<void> {
    const [{ data: b }, { data: ech }, { data: solde }, parts] = await Promise.all([
      client.from("baux").select("type, mode_charges, lot_id, aide_organisme, aide_cents, lots(designation, adresse, code_postal, ville), bail_parties(quote_part_bp, locataires(id, prenom, nom, email))").eq("id", l.bail_id).single(),
      client.from("echeances_etat").select("id, periode_debut, periode_fin, date_echeance, loyer_cents, charges_cents, paye_cents, statut, reste_cents, en_retard").eq("bail_id", l.bail_id).eq("nature", "loyer"),
      client.from("baux_soldes").select(COLONNES_SOLDE).eq("bail_id", l.bail_id).maybeSingle(),
      lirePartsAide(client, [l.bail_id]),
    ]);
    const bail = b as unknown as { type: string; mode_charges: "provision" | "forfait"; lot_id: string; aide_organisme: "caf" | "msa" | null; aide_cents: number; lots: { designation: string; adresse: string | null; code_postal: string | null; ville: string | null }; bail_parties: { quote_part_bp: number | null; locataires: { id: string; prenom: string; nom: string; email: string | null } }[] };
    const echeances = (ech ?? []) as Echeance[];
    const courante = echeances.find((e) => e.id === l.echeance_courante) ?? null;
    const suivante = echeances.find((e) => e.id === l.echeance_suivante);
    if (!suivante) return;
    const bailleur = await bailleurDuLot(client, bail.lot_id, org.bailleur);
    const logement = adresseDe(bail.lots) || bail.lots.designation;
    const locataires = bail.bail_parties.map((p) => ({ ...p.locataires, quote_part_bp: p.quote_part_bp }));
    const destinataires = locataires.filter((x) => x.email?.trim());
    const nomEnsemble = locataires.map((x) => [x.prenom, x.nom].filter(Boolean).join(" ")).join(" et ") || "Locataire";
    // Le reste dû sur les échéances précédentes : le « en retard (échu) » du solde de la location (le mois qui vient de s'achever compris s'il est impayé),
    // sans l'échéance appelée elle-même. Les loyers repris à l'entrée du bail n'en font jamais partie.
    const soldeLocation = solde ? versSolde(solde as unknown as Parameters<typeof versSolde>[0]) : soldeNul(l.bail_id);
    const arrieres = Math.max(0, soldeLocation.enRetardCents - (suivante.en_retard ? suivante.reste_cents : 0));
    // Colocation avec une répartition : chacun reçoit sa part (loyer, charges, aide et arriérés partagés au centime). Sinon, le bail entier.
    const repartition = partsDuBail(locataires);
    const partsAppel = montantsParLocataire(suivante.loyer_cents, suivante.charges_cents, locataires);
    const partsQuittance = courante ? montantsParLocataire(courante.loyer_cents, courante.charges_cents, locataires) : null;
    // Trop-perçu conservé : ce qui dépasse tous les loyers déjà appelés (il s'impute tout seul sur les échéances à venir).
    const avance = soldeLocation.avanceCents;
    const aideQuittance = courante ? parts.get(courante.id) ?? null : null;
    const dejaAppel = suivante.paye_cents, dejaAideAppel = parts.get(suivante.id)?.aideCents ?? 0;
    // L'aide au logement ne s'applique qu'aux baux d'habitation.
    const aideBail = aideRetenue(bail.type, bail.aide_organisme, bail.aide_cents);
    const aides = aideBail && repartition ? repartirMontant(aideBail.cents, repartition) : null;
    const reliquats = repartition ? repartirMontant(arrieres, repartition) : null;
    const payes = courante && repartition ? repartirMontant(courante.paye_cents, repartition) : null;
    const aidesQuittance = aideQuittance && repartition ? repartirMontant(aideQuittance.aideCents, repartition) : null;
    const dejas = repartition ? repartirMontant(dejaAppel, repartition) : null;
    const dejasAide = repartition ? repartirMontant(Math.min(dejaAideAppel, dejaAppel), repartition) : null;
    const avances = repartition ? repartirMontant(avance, repartition) : null;

    for (const dest of apercu ? locataires.slice(0, 1) : destinataires) {
      const a = (dest.email ?? "").trim().toLowerCase();
      const nom = repartition ? [dest.prenom, dest.nom].filter(Boolean).join(" ") || "Locataire" : nomEnsemble;
      const pdfs: Uint8Array[] = [];
      let moisQuittance: string | null = null;
      // 1. La quittance (ou le reçu) du mois qui s'achève, s'il y a eu un paiement.
      if (courante && courante.paye_cents > 0) {
        const pq = partsQuittance?.get(dest.id);
        const loyer = pq ? pq.loyerCents : courante.loyer_cents, charges = pq ? pq.chargesCents : courante.charges_cents;
        const paye = pq ? (courante.statut === "paye" ? loyer + charges : (payes?.get(dest.id) ?? 0)) : courante.paye_cents;
        if (paye > 0) {
          const q = composerQuittance({ bailleur, locataire: nom, logement, periodeDebut: courante.periode_debut, periodeFin: courante.periode_fin, loyerCents: loyer, chargesCents: charges, payeCents: paye, statut: courante.statut, modeCharges: bail.mode_charges, faitLe: aujourdhuiParis(),
            aideCents: aidesQuittance ? (aidesQuittance.get(dest.id) ?? 0) : (aideQuittance?.aideCents ?? 0), aideOrganisme: aideQuittance?.organisme ?? bail.aide_organisme });
          pdfs.push(await quittanceEnPdf(q, bailleur, nom, logement, org.marque));
          moisQuittance = periodeLisible(courante.periode_debut, courante.periode_fin);
        }
      }
      // 2. L'appel de loyer du mois suivant, avec l'aide au logement prévisionnelle.
      const pa = partsAppel?.get(dest.id);
      const appel = composerAppelLoyer({
        bailleur, periodeDebut: suivante.periode_debut, periodeFin: suivante.periode_fin, dateEcheance: suivante.date_echeance,
        loyerCents: pa ? pa.loyerCents : suivante.loyer_cents, chargesCents: pa ? pa.chargesCents : suivante.charges_cents, modeCharges: bail.mode_charges,
        aide: aideBail ? { organisme: aideBail.organisme, cents: aides ? (aides.get(dest.id) ?? 0) : aideBail.cents } : null,
        arrieresCents: reliquats ? (reliquats.get(dest.id) ?? 0) : arrieres,
        dejaRegleCents: dejas ? (dejas.get(dest.id) ?? 0) : dejaAppel, dejaAideCents: dejasAide ? (dejasAide.get(dest.id) ?? 0) : dejaAideAppel, avanceCents: avances ? (avances.get(dest.id) ?? 0) : avance, paiement: org.paiement, reference: `Loyer ${moisAnnee(suivante.periode_debut)} ${nom}`, faitLe: aujourdhuiParis(),
      });
      pdfs.push(await documentEnPdf(appel, bailleur, nom, logement, org.marque));
      const pdf = await fusionner(pdfs);
    if (apercu) { apercu.pdf = pdf; return; }
      const m = courrielQuittanceEtAppel({ bailleur: bailleur.nom, logement, moisQuittance, moisAppel: moisAnnee(suivante.periode_debut), aPayer: euros(appel.aPayerCents), avecAide: appel.aideRetenueCents > 0 });
      const envoi = await envoyerCourriel({ ...m, a, bailleur: org.bailleur.nom, repondreA: org.repondreA, piece: { nom: `quittance-et-appel-${suivante.periode_debut.slice(0, 7)}.pdf`, contenu: pdf } });
      if (envoi.nonConfigure) { bilan.nonConfigure = true; return; }
      await tracer({ bailId: l.bail_id, organisationId: l.organisation_id, echeanceId: suivante.id, destinataire: a, objet: m.objet.slice(0, 200), reussi: envoi.reussi });
      if (envoi.reussi) bilan.envoyes++; else bilan.echecs++;
    }
}

/**
 * Le 25 (et jusqu'à la fin du mois si un passage a manqué) : pour chaque bail des comptes qui l'ont choisi, UN PDF avec la quittance du mois (ou le reçu,
 * si le loyer n'est payé qu'en partie) puis l'appel de loyer du mois suivant, avec l'aide au logement prévisionnelle. Il part à chaque locataire qui a une
 * adresse ; en colocation avec une répartition, chacun reçoit sa part. Un mois impayé n'a pas de quittance : son solde figure dans l'appel.
 */
export async function envoyerGroupes(service: SupabaseClient): Promise<BilanGroupes> {
  const bilan: BilanGroupes = { envoyes: 0, echecs: 0, nonConfigure: false };
  const { error: eg } = await service.rpc("generer_echeances_toutes");
  if (eg) console.error("generer_echeances_toutes", eg.code);
  const { data, error } = await service.rpc("envois_groupes_a_faire");
  if (error) throw new Error(`envois_groupes_a_faire : ${error.code}`);
  const orgs = new Map<string, Org>();
  const tracer = async (t: Trace) => {
    await service.from("envois_emails").insert({ organisation_id: t.organisationId, bail_id: t.bailId, nature: "groupe", reference_id: t.echeanceId, destinataire: t.destinataire, objet: t.objet, statut: t.reussi ? "envoye" : "echec", created_by: null });
  };
  for (const l of (data ?? []) as LigneGroupe[]) {
    try {
      if (!orgs.has(l.organisation_id)) orgs.set(l.organisation_id, await lireOrg(service, l.organisation_id));
      await envoyerBailGroupe(service, orgs.get(l.organisation_id)!, l, bilan, tracer);
      if (bilan.nonConfigure) return bilan;
    } catch (e) { bilan.echecs++; console.error("envoi groupé", (e as Error).message); }
  }
  return bilan;
}
