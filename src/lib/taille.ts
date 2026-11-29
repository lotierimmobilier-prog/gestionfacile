/** « 15 o », « 12 Ko », « 1,5 Mo ». Pur : sert aussi côté navigateur. */
export function formaterTaille(octets: number): string {
  const n = (x: number) => x.toFixed(1).replace(".", ",").replace(/,0$/, "");
  if (octets < 1024) return `${octets} o`;
  if (octets < 1024 * 1024) return `${n(octets / 1024)} Ko`;
  return `${n(octets / 1048576)} Mo`;
}
