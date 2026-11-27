// Fichiers SEPA au format XML ISO 20022 :
//   - pain.008.001.02 : prélèvements (loyers prélevés sur le compte des locataires) ;
//   - pain.001.001.03 : virements (reversements aux propriétaires).
// Le fichier se dépose sur le site de la banque ou se transmet par EBICS.
import { ibanValide, normaliserIban } from "./iban";

/** Les banques n'acceptent qu'un jeu de caractères restreint : lettres sans accent, chiffres et / - ? : ( ) . , ' + espace. */
export function texteSepa(texte: string, longueur = 70): string {
  return texte.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/&/g, "+").replace(/[^A-Za-z0-9/\-?:().,'+ ]/g, " ")
    .replace(/\s+/g, " ").trim().slice(0, longueur);
}
const montant = (centimes: number) => (centimes / 100).toFixed(2);
const identifiant = (t: string) => texteSepa(t, 35).replace(/ /g, "-");

type Ligne = { nom: string; iban: string; montantCents: number; motif: string; reference: string };
export type LignePrelevement = Ligne & { rum: string; dateSignature: string };

function controler(lignes: Ligne[]) {
  if (lignes.length === 0) throw new Error("Aucune opération à transmettre.");
  for (const l of lignes) {
    if (!ibanValide(l.iban)) throw new Error(`IBAN invalide pour ${l.nom}.`);
    if (!Number.isInteger(l.montantCents) || l.montantCents <= 0) throw new Error(`Montant invalide pour ${l.nom}.`);
  }
}
const agentInconnu = "<FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId>";

export function prelevementsXml(o: { creancier: { nom: string; ics: string; iban: string }; dateExecution: string; reference: string; creeLe: string; lignes: LignePrelevement[] }): string {
  controler(o.lignes);
  if (!o.creancier.ics.trim()) throw new Error("Identifiant créancier SEPA (ICS) manquant.");
  if (!ibanValide(o.creancier.iban)) throw new Error("IBAN du créancier invalide.");
  for (const l of o.lignes) if (!l.rum.trim() || !l.dateSignature) throw new Error(`Mandat de prélèvement incomplet pour ${l.nom}.`);
  const total = montant(o.lignes.reduce((s, l) => s + l.montantCents, 0));
  const nom = texteSepa(o.creancier.nom);
  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.008.001.02">
<CstmrDrctDbtInitn>
<GrpHdr><MsgId>${identifiant(o.reference)}</MsgId><CreDtTm>${o.creeLe}</CreDtTm><NbOfTxs>${o.lignes.length}</NbOfTxs><CtrlSum>${total}</CtrlSum><InitgPty><Nm>${nom}</Nm></InitgPty></GrpHdr>
<PmtInf><PmtInfId>${identifiant(o.reference)}</PmtInfId><PmtMtd>DD</PmtMtd><NbOfTxs>${o.lignes.length}</NbOfTxs><CtrlSum>${total}</CtrlSum>
<PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl><LclInstrm><Cd>CORE</Cd></LclInstrm><SeqTp>RCUR</SeqTp></PmtTpInf>
<ReqdColltnDt>${o.dateExecution}</ReqdColltnDt>
<Cdtr><Nm>${nom}</Nm></Cdtr><CdtrAcct><Id><IBAN>${normaliserIban(o.creancier.iban)}</IBAN></Id></CdtrAcct><CdtrAgt>${agentInconnu}</CdtrAgt><ChrgBr>SLEV</ChrgBr>
<CdtrSchmeId><Id><PrvtId><Othr><Id>${texteSepa(o.creancier.ics, 35).replace(/ /g, "")}</Id><SchmeNm><Prtry>SEPA</Prtry></SchmeNm></Othr></PrvtId></Id></CdtrSchmeId>
${o.lignes.map((l) => `<DrctDbtTxInf><PmtId><EndToEndId>${identifiant(l.reference)}</EndToEndId></PmtId><InstdAmt Ccy="EUR">${montant(l.montantCents)}</InstdAmt>
<DrctDbtTx><MndtRltdInf><MndtId>${identifiant(l.rum)}</MndtId><DtOfSgntr>${l.dateSignature}</DtOfSgntr></MndtRltdInf></DrctDbtTx>
<DbtrAgt>${agentInconnu}</DbtrAgt><Dbtr><Nm>${texteSepa(l.nom)}</Nm></Dbtr><DbtrAcct><Id><IBAN>${normaliserIban(l.iban)}</IBAN></Id></DbtrAcct>
<RmtInf><Ustrd>${texteSepa(l.motif, 140)}</Ustrd></RmtInf></DrctDbtTxInf>`).join("\n")}
</PmtInf>
</CstmrDrctDbtInitn>
</Document>
`;
}

export function virementsXml(o: { donneur: { nom: string; iban: string }; dateExecution: string; reference: string; creeLe: string; lignes: Ligne[] }): string {
  controler(o.lignes);
  if (!ibanValide(o.donneur.iban)) throw new Error("IBAN du compte émetteur invalide.");
  const total = montant(o.lignes.reduce((s, l) => s + l.montantCents, 0));
  const nom = texteSepa(o.donneur.nom);
  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03">
<CstmrCdtTrfInitn>
<GrpHdr><MsgId>${identifiant(o.reference)}</MsgId><CreDtTm>${o.creeLe}</CreDtTm><NbOfTxs>${o.lignes.length}</NbOfTxs><CtrlSum>${total}</CtrlSum><InitgPty><Nm>${nom}</Nm></InitgPty></GrpHdr>
<PmtInf><PmtInfId>${identifiant(o.reference)}</PmtInfId><PmtMtd>TRF</PmtMtd><NbOfTxs>${o.lignes.length}</NbOfTxs><CtrlSum>${total}</CtrlSum>
<PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl></PmtTpInf><ReqdExctnDt>${o.dateExecution}</ReqdExctnDt>
<Dbtr><Nm>${nom}</Nm></Dbtr><DbtrAcct><Id><IBAN>${normaliserIban(o.donneur.iban)}</IBAN></Id></DbtrAcct><DbtrAgt>${agentInconnu}</DbtrAgt><ChrgBr>SLEV</ChrgBr>
${o.lignes.map((l) => `<CdtTrfTxInf><PmtId><EndToEndId>${identifiant(l.reference)}</EndToEndId></PmtId><Amt><InstdAmt Ccy="EUR">${montant(l.montantCents)}</InstdAmt></Amt>
<Cdtr><Nm>${texteSepa(l.nom)}</Nm></Cdtr><CdtrAcct><Id><IBAN>${normaliserIban(l.iban)}</IBAN></Id></CdtrAcct>
<RmtInf><Ustrd>${texteSepa(l.motif, 140)}</Ustrd></RmtInf></CdtTrfTxInf>`).join("\n")}
</PmtInf>
</CstmrCdtTrfInitn>
</Document>
`;
}
