import { describe, expect, it } from "vitest";
import { lireDemandeLiaison } from "../liaison";

describe("demande de liaison d'un compte", () => {
  const base = { id: "liaison-1", source: "signabail", type: "liaison.demande", code: "k3m9z-bxd4t", compte: { id: "ws-1", email: "Alice@Exemple.fr" } };
  it("lit le code (sans tirets ni casse) et l'identifiant du compte", () => {
    const r = lireDemandeLiaison(base);
    expect(r.ok && r.demande).toEqual({ id: "liaison-1", source: "signabail", code: "K3M9ZBXD4T", compte: { id: "ws-1", email: "alice@exemple.fr" } });
  });
  it("refuse une source ou un type inconnu, un code mal formé, un compte absent", () => {
    for (const [motif, m] of [["source", { ...base, source: "autre" }], ["type", { ...base, type: "bail.signe" }], ["id", { ...base, id: " " }],
      ["code", { ...base, code: "ABC" }], ["compte", { ...base, compte: { email: "a@b.fr" } }]] as const) expect(lireDemandeLiaison(m), motif).toEqual({ ok: false, motif });
    expect(lireDemandeLiaison(null)).toEqual({ ok: false, motif: "source" });
  });
});
