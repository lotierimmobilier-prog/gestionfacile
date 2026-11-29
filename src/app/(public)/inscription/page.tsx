import Link from "next/link";
import { Formulaire } from "@/components/formulaires";
import { Champ, classeSaisie } from "@/components/ui";
import { inscrire } from "@/lib/actions-compte";
import { lotsGratuits } from "@/lib/offre-gratuite";

export async function generateMetadata() {
  const n = await lotsGratuits();
  return {
    title: "Créer un compte gratuit",
    description: `Ouvrez votre compte Quittancio en trois minutes, sans carte bancaire. Gratuit jusqu'à ${n} logement${n > 1 ? "s" : ""}, sans limite de durée.`,
    alternates: { canonical: "/inscription" },
  };
}

export default async function Inscription() {
  const n = await lotsGratuits();
  return (
    <div className="mx-auto grid max-w-5xl items-start gap-12 lg:grid-cols-[1fr_28rem]">
      <aside className="hidden pt-2 lg:block">
        <h2 className="text-balance text-[34px] leading-[1.1]">Gratuit jusqu'à {n} logement{n > 1 ? "s" : ""}, sans limite de durée.</h2>
        <dl className="mt-8 divide-y divide-filet border-y border-filet">
          {[
            ["Quittances et avis d'échéance", "Prêts à envoyer, au nom du bailleur, à la bonne date."],
            ["Révision et charges", "Le nouveau loyer et le solde des charges sont calculés pour vous."],
            ["Vos données restent à vous", "Vous les téléchargez en entier, à tout moment."],
          ].map(([t, x]) => <div key={t} className="py-4"><dt className="font-semibold">{t}</dt><dd className="mt-0.5 text-zinc">{x}</dd></div>)}
        </dl>
      </aside>
      <div className="mx-auto w-full max-w-md rounded-(--radius-carte) border border-filet bg-page p-6 sm:p-9 lg:max-w-none">
      <h1 className="text-[32px] sm:text-4xl">Créer un compte</h1>
      <p className="mt-2 text-zinc">Trois minutes suffisent. Aucune carte bancaire n'est demandée.</p>
      <Formulaire action={inscrire} envoyer="Créer mon compte" className="mt-8">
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
        <label className="flex items-start gap-3 text-[15px]">
          <input type="checkbox" name="conditions" required className="mt-1 h-5 w-5 accent-(--color-email)" />
          <span>J'accepte les <Link href="/conditions" target="_blank" className="font-semibold text-email underline-offset-4 hover:underline">conditions générales d'utilisation</Link> et j'ai lu la <Link href="/confidentialite" target="_blank" className="font-semibold text-email underline-offset-4 hover:underline">politique de confidentialité</Link>.</span>
        </label>
      </Formulaire>
      <p className="mt-6 text-[15px] text-zinc">Déjà inscrit ? <Link href="/connexion" className="font-semibold text-email underline-offset-4 hover:underline">Se connecter</Link></p>
      </div>
    </div>
  );
}
