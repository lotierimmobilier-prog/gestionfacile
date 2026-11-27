import { Partie } from "@/components/ui";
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
  const fiche = [
    ["Nom du compte", c.organisation.nom], ["Type", TYPES[c.organisation.type]],
    ["Adresse e-mail de connexion", c.email], ["Votre rôle", LIBELLE_ROLE[c.role]],
  ];

  return (
    <div className="space-y-12">
      <h1 className="text-5xl">Paramètres</h1>
      <Partie titre="Votre compte">
        <dl>
          {fiche.map(([libelle, valeur]) => (
            <div key={libelle} className="flex flex-wrap justify-between gap-x-6 border-b border-filet py-3">
              <dt className="text-zinc">{libelle}</dt><dd className="font-semibold">{valeur}</dd>
            </div>
          ))}
        </dl>
      </Partie>
      <Partie titre="Équipe">
        <ul>
          {(membres ?? []).map((m) => (
            <li key={m.user_id} className="flex flex-wrap justify-between gap-x-6 border-b border-filet py-3">
              <span className="font-semibold">{nomDe(m.user_id)}{m.user_id === c.userId && " (vous)"}</span>
              <span className="text-zinc">{LIBELLE_ROLE[m.role as Role]}</span>
            </li>
          ))}
        </ul>
        {estProprietaire(c.role) && <p className="pt-3 text-[15px] text-zinc">L'invitation de collaborateurs arrive avec la gestion des équipes.</p>}
      </Partie>
    </div>
  );
}
