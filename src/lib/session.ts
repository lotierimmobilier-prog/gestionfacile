import { cache } from "react";
import { redirect } from "next/navigation";
import { supabaseServeur } from "./supabase/serveur";
import type { Marque } from "./marque";
import type { Abonnement, Organisation, Plan, Quota, Role } from "./types";

export type Contexte = {
  userId: string; email: string; prenom: string;
  organisation: Organisation; role: Role;
  abonnement: Abonnement; plan: Plan; quota: Quota;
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
      .eq("user_id", auth.user.id).order("created_at").limit(1),
  ]);
  const membre = membres?.[0];
  const organisation = membre?.organisations as unknown as Organisation | undefined;
  if (!membre || !organisation) redirect("/bienvenue");

  const [{ data: abonnement }, { data: quota }, { data: marque }] = await Promise.all([
    supabase.from("abonnements").select("organisation_id, plan_code, statut, essai_fin, plans(*)")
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
    marque: (marque as Marque | null) ?? null,
  };
});
