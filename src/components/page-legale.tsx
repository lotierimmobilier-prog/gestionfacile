import type { ReactNode } from "react";
import { dateLongue } from "@/lib/dates";

/** Gabarit des pages légales : un titre, une date de mise à jour, des sections courtes. */
export function PageLegale({ titre, majLe, children }: { titre: string; majLe: string; children: ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl">
      <h1 className="text-[40px]">{titre}</h1>
      <p className="mt-2 text-[15px] text-zinc">Dernière mise à jour : {dateLongue(majLe)}.</p>
      <div className="mt-8 space-y-8 [&_h2]:text-2xl [&_li]:ml-5 [&_li]:list-disc [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:space-y-1.5 [&_a]:font-semibold [&_a]:text-email [&_a]:underline-offset-4 hover:[&_a]:underline">{children}</div>
    </article>
  );
}
