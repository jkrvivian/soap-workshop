/** Case doesn't matter, and an empty query matches everything. */
export const matchesText = (text: string, query: string) =>
  text.toLowerCase().includes(query.trim().toLowerCase());

const digits = (text: string) => text.replace(/\D/g, "");

/** By name, or by phone however it was punctuated. */
export function matchesCustomer(
  customer: { name: string; phone: string | null },
  query: string,
): boolean {
  if (matchesText(customer.name, query)) return true;
  const wanted = digits(query);
  return wanted !== "" && digits(customer.phone ?? "").includes(wanted);
}
