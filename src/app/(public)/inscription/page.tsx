import Link from "next/link";
import { Formulaire } from "@/components/formulaires";
import { Carte, Champ, classeSaisie } from "@/components/ui";
import { inscrire } from "@/lib/actions-compte";

export const metadata = { title: "Créer un compte" };

export default function Inscription() {
  return (
    <Carte className="mx-auto max-w-md">
      <h1 className="text-2xl font-bold">Créer un compte</h1>
      <p className="mt-1 text-sm text-discret">Trois minutes suffisent. Aucune carte bancaire n'est demandée.</p>
      <Formulaire action={inscrire} envoyer="Créer mon compte" className="mt-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ libelle="Prénom"><input name="prenom" autoComplete="given-name" required className={classeSaisie} /></Champ>
          <Champ libelle="Nom"><input name="nom" autoComplete="family-name" required className={classeSaisie} /></Champ>
        </div>
        <Champ libelle="Adresse e-mail" aide="Elle sert à vous connecter et à recevoir vos rappels.">
          <input name="email" type="email" autoComplete="email" required className={classeSaisie} />
        </Champ>
        <Champ libelle="Mot de passe" aide="Au moins 10 caractères. Une phrase courte est plus sûre et plus facile à retenir qu'un mot compliqué.">
          <input name="mot_de_passe" type="password" autoComplete="new-password" minLength={10} required className={classeSaisie} />
        </Champ>
      </Formulaire>
      <p className="mt-5 text-sm text-discret">Déjà inscrit ? <Link href="/connexion" className="font-medium text-marque hover:underline">Se connecter</Link></p>
    </Carte>
  );
}
