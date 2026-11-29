"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { courrielInvitation } from "./courriel";
import { envoyerCourriel } from "./courriel-envoi";
import { LIBELLE_ROLE, ROLES_INVITABLES } from "./droits";
import { lireErreur } from "./erreurs";
import { URL_SITE } from "./produit";
import { COOKIE_COMPTE } from "./compte-actif";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";
import type { Role } from "./types";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

/** Invite une adresse sur le compte. Le lien secret part par e-mail ; il est aussi montré ici, une seule fois, au cas où le message ne partirait pas. */
export async function inviterMembre(_: Retour, f: FormData): Promise<Retour> {
  const c = await contexte();
  const email = texte(f, "email").toLowerCase(), role = texte(f, "role") as Role;
  const supabase = await supabaseServeur();
  const { data: jeton, error } = await supabase.rpc("inviter_membre", { p_org: c.organisation.id, p_email: email, p_role: role });
  if (error) return { erreur: lireErreur(error).message };
  const origine = (await headers()).get("origin") ?? URL_SITE;
  const lien = `${origine}/invitation/${jeton}`;
  revalidatePath("/parametres");
  const compte = c.marque?.raison_sociale || c.organisation.nom;
  const invitant = [c.prenom].filter(Boolean).join(" ") || compte;
  const message = courrielInvitation({ invitant, compte, role: LIBELLE_ROLE[role], lien });
  const envoi = await envoyerCourriel({ ...message, a: email, bailleur: invitant, repondreA: c.email });
  return envoi.reussi
    ? { info: `Invitation envoyée à ${email}. Le lien, au cas où (il ne sera plus affiché) : ${lien}` }
    : { info: `L'e-mail n'a pas pu partir${envoi.nonConfigure ? " (l'envoi d'e-mails n'est pas encore activé)" : ""}. Transmettez ce lien à ${email} (il ne sera plus affiché) : ${lien}` };
}

export async function annulerInvitation(f: FormData) {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("revoquer_invitation", { p_id: texte(f, "invitation") });
  if (error) console.error("revoquer_invitation", error.code);
  revalidatePath("/parametres");
}

export async function changerRoleMembre(f: FormData) {
  const c = await contexte();
  const role = texte(f, "role");
  if (!ROLES_INVITABLES.some((r) => r.code === role)) return;
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("changer_role_membre", { p_org: c.organisation.id, p_user: texte(f, "membre"), p_role: role });
  if (error) console.error("changer_role_membre", error.code);
  revalidatePath("/", "layout");
}

/** Retire un membre. Le propriétaire ne se retire pas lui-même ici : la base garde toujours un propriétaire. */
export async function retirerMembre(f: FormData) {
  const c = await contexte();
  const membre = texte(f, "membre");
  if (membre === c.userId) return;
  const supabase = await supabaseServeur();
  const { error } = await supabase.from("organisation_membres").delete().eq("organisation_id", c.organisation.id).eq("user_id", membre);
  if (error) console.error("retirer_membre", error.code);
  revalidatePath("/", "layout");
}

/** Accepte une invitation, puis ouvre le compte rejoint. */
export async function accepterInvitation(f: FormData) {
  const supabase = await supabaseServeur();
  const { data: org, error } = await supabase.rpc("accepter_invitation", { p_jeton: texte(f, "jeton") });
  if (error) redirect(`/invitation/${encodeURIComponent(texte(f, "jeton"))}?echec=1`);
  await choisirCompte(String(org));
  redirect("/tableau-de-bord");
}

/** Passe d'un compte à l'autre, pour une personne qui appartient à plusieurs comptes. Le droit est vérifié : on ne choisit qu'un compte dont on est membre. */
export async function changerDeCompte(f: FormData) {
  const supabase = await supabaseServeur();
  const { data: auth } = await supabase.auth.getUser();
  const id = texte(f, "compte");
  if (!auth.user || !/^[0-9a-f-]{36}$/.test(id)) return;
  const { data: membre } = await supabase.from("organisation_membres").select("organisation_id").eq("user_id", auth.user.id).eq("organisation_id", id).maybeSingle();
  if (!membre) return;
  await choisirCompte(id);
  redirect("/tableau-de-bord");
}

async function choisirCompte(id: string) {
  (await cookies()).set(COOKIE_COMPTE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
}
