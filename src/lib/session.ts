import { cookies } from "next/headers";
import { cache } from "react";
import { redirect } from "next/navigation";
import { COOKIE_COMPTE } from "./compte-actif";
import { supabaseServeur } from "./supabase/serveur";
import type { Marque } from "./marque";
import type { Abonnement, Organisation, Plan, Quota, Role } from "./types";

export type Contexte = {
  userId: string; email: string; prenom: string;
  organisation: Organisation; role: Role;
  abonnement: Abonnement; plan: Plan; quota: Quota;
  /** Les comptes de la personne, quand elle en a plusieurs (le sien et celui d'un proche, par exemple). */
  comptes: { id: string; nom: string }[];
  /** Marque de l'agence (couleur, logo, informations légales), si elle en a enregistré une. */
  marque: Marque | null;
};

/** Personne connectée et compte courant. Redirige vers la connexion ou l'accueil si besoin. */
export const contexte = cache(async (): Promise<Contexte> => {
  const supabase = await supabaseServeur();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/connexion");

  const [{ data: profil }, { data: membres }] = await Promise.all([
    supabase.from("profils").select("prenom").eq("id", auth.user.id).maybeSingle(),
    supabase.from("organisation_membres")
      .select("role, organisations(id, type, nom, lots_annonces, adresse, code_postal, ville)")
      .eq("user_id", auth.user.id).order("created_at").limit(20),
  ]);
  // Le compte ouvert est celui que la personne a choisi (s'il est bien le sien), sinon son plus ancien.
  const choisi = (await cookies()).get(COOKIE_COMPTE)?.value;
  const membre = membres?.find((m) => (m.organisations as unknown as Organisation | null)?.id === choisi) ?? membres?.[0];
  const organisation = membre?.organisations as unknown as Organisation | undefined;
  if (!membre || !organisation) redirect("/bienvenue");

  const [{ data: abonnement }, { data: quota }, { data: marque }] = await Promise.all([
    supabase.from("abonnements").select("organisation_id, plan_code, statut, essai_fin, plans!abonnements_plan_code_fkey(*)")
      .eq("organisation_id", organisation.id).maybeSingle(),
    supabase.rpc("quota_lots", { p_org: organisation.id }).maybeSingle(),
    supabase.from("organisation_marque").select("*").eq("organisation_id", organisation.id).maybeSingle(),
  ]);
  if (!abonnement) redirect("/connexion?motif=acces");
  const { plans, ...reste } = abonnement as unknown as Abonnement & { plans: Plan };

  return {
    userId: auth.user.id, email: auth.user.email ?? "", prenom: profil?.prenom ?? "",
    organisation, role: membre.role as Role,
    abonnement: reste, plan: plans,
    quota: (quota as Quota | null) ?? { utilises: 0, maximum: plans.lots_max },
    comptes: (membres ?? []).map((m) => m.organisations as unknown as Organisation).filter(Boolean).map((o) => ({ id: o.id, nom: o.nom })),
    // L'offre gratuite n'a ni logo, ni couleur, ni mentions d'agence, ni nom d'agence sur ses documents et ses e-mails : la personnalisation appartient aux offres
    // payantes. Ce qui est enregistré reste en base et revient dès que le compte repasse sur une offre payante.
    marque: plans.code === "gratuit" ? null : (marque as Marque | null) ?? null,
  };
});
