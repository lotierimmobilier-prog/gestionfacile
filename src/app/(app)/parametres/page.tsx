import { Carte, Pastille } from "@/components/ui";
import { LIBELLE_ROLE, estProprietaire } from "@/lib/droits";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Role } from "@/lib/types";

export const metadata = { title: "Paramètres" };

const TYPES = { particulier: "Particulier", sci: "SCI ou indivision", agence: "Agence" };

export default async function Parametres() {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const { data: membres } = await supabase.from("organisation_membres").select("user_id, role").eq("organisation_id", c.organisation.id);
  const { data: profils } = await supabase.from("profils").select("id, prenom, nom").in("id", (membres ?? []).map((m) => m.user_id));
  const nomDe = (id: string) => {
    const p = profils?.find((x) => x.id === id);
    return [p?.prenom, p?.nom].filter(Boolean).join(" ") || "Membre";
  };

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Paramètres</h1>
      <Carte>
        <h2 className="text-lg font-semibold">Votre compte</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-discret">Nom du compte</dt><dd className="font-medium">{c.organisation.nom}</dd></div>
          <div><dt className="text-discret">Type</dt><dd className="font-medium">{TYPES[c.organisation.type]}</dd></div>
          <div><dt className="text-discret">Adresse e-mail de connexion</dt><dd className="font-medium">{c.email}</dd></div>
          <div><dt className="text-discret">Votre rôle</dt><dd className="font-medium">{LIBELLE_ROLE[c.role]}</dd></div>
        </dl>
      </Carte>
      <Carte>
        <h2 className="text-lg font-semibold">Équipe</h2>
        <ul className="mt-3 divide-y divide-trait text-sm">
          {(membres ?? []).map((m) => (
            <li key={m.user_id} className="flex items-center justify-between py-2.5">
              <span className="font-medium">{nomDe(m.user_id)}{m.user_id === c.userId && " (vous)"}</span>
              <Pastille>{LIBELLE_ROLE[m.role as Role]}</Pastille>
            </li>
          ))}
        </ul>
        {estProprietaire(c.role) && (
          <p className="mt-3 text-sm text-discret">L'invitation de collaborateurs arrive avec la gestion des équipes.</p>
        )}
      </Carte>
    </div>
  );
}
