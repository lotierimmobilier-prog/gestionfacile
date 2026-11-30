import { BASES_HONORAIRES, DETENTEURS_DEPOT, type BaseHonoraires, type DetenteurDepot } from "@/lib/crg";

/**
 * Les deux clauses du mandat qui changent le compte rendu : la base de calcul des honoraires, et qui conserve le dépôt de garantie.
 * À la création, la base est proposée « charges comprises » (le calcul d'origine) mais se coche en connaissance de cause ;
 * le détenteur du dépôt n'est jamais présumé : il se choisit.
 */
export function ChoixOptionsMandat({ base, detenteur }: { base?: BaseHonoraires; detenteur?: DetenteurDepot | null }) {
  const carte = "flex cursor-pointer items-start gap-3 rounded-2xl border border-filet p-3 text-[15px] has-checked:border-email has-checked:bg-email-pale";
  return (
    <>
      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-[15px] font-semibold">Base de calcul des honoraires</legend>
        {BASES_HONORAIRES.map((b) => (
          <label key={b.code} className={carte}>
            <input type="radio" name="base" value={b.code} required defaultChecked={b.code === (base ?? "charges_comprises")} className="mt-1 h-4 w-4 accent-email" />
            <span><strong>{b.libelle}</strong><span className="block text-zinc">{b.aide}</span></span>
          </label>
        ))}
        <p className="text-sm text-zinc">Les dépôts de garantie n'entrent jamais dans la base. La base fixée ici s'applique aux comptes rendus établis ensuite ; ceux déjà établis ne sont jamais recalculés.</p>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-[15px] font-semibold">Qui conserve le dépôt de garantie ?</legend>
        <div className="flex flex-wrap gap-2">
          {DETENTEURS_DEPOT.map((d) => (
            <label key={d.code} className={carte}>
              <input type="radio" name="detenteur" value={d.code} required defaultChecked={d.code === detenteur} className="mt-1 h-4 w-4 accent-email" />
              <strong>{d.libelle}</strong>
            </label>
          ))}
        </div>
        <p className="text-sm text-zinc">Cette mention figure sur le compte rendu, à part des loyers. Elle ne change aucune écriture.</p>
      </fieldset>
    </>
  );
}
