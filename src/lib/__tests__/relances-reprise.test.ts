import { describe, expect, it } from "vitest";
import { choisirReprises, ESSAIS_MAX } from "../relances-choix";

const r = (id: string, bail = "b1") => ({ id, bail_id: bail, organisation_id: "o1", niveau: 1, created_at: "2026-11-25T08:00:00Z" });

describe("reprise des relances automatiques dont l'e-mail n'est pas parti", () => {
  it("reprend une relance dont l'envoi a échoué, tant que le loyer est impayé", () => {
    expect(choisirReprises([r("a")], [{ reference_id: "a", statut: "echec" }], new Set(["b1"])).map((x) => x.relance_id)).toEqual(["a"]);
  });
  it("reprend une relance sans aucune trace (passage interrompu entre l'enregistrement et l'envoi)", () => {
    expect(choisirReprises([r("a")], [], new Set(["b1"]))).toHaveLength(1);
  });
  it("ne renvoie jamais une relance déjà envoyée", () => {
    expect(choisirReprises([r("a")], [{ reference_id: "a", statut: "echec" }, { reference_id: "a", statut: "envoye" }], new Set(["b1"]))).toEqual([]);
  });
  it("renonce après trois échecs", () => {
    const echecs = Array.from({ length: ESSAIS_MAX }, () => ({ reference_id: "a", statut: "echec" }));
    expect(choisirReprises([r("a")], echecs, new Set(["b1"]))).toEqual([]);
    expect(choisirReprises([r("a")], echecs.slice(1), new Set(["b1"]))).toHaveLength(1);
  });
  it("ne relance plus un locataire qui a payé entre-temps", () => {
    expect(choisirReprises([r("a")], [], new Set())).toEqual([]);
  });
  it("traite chaque relance à part", () => {
    const sortie = choisirReprises([r("a"), r("b", "b2")], [{ reference_id: "a", statut: "envoye" }], new Set(["b1", "b2"]));
    expect(sortie.map((x) => x.relance_id)).toEqual(["b"]);
  });
});
