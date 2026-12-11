import { GENERIC_FAMILIES, parseTypeface } from "./fonts.ts";

export type Row = { kind: "default" } | { kind: "font"; name: string } | { kind: "typed"; text: string };

// Decides what Enter picks, since Enter always takes the first row after a
// search.
export function pickerRows({
  query,
  options,
  matches,
  hasLocalList,
}: {
  query: string;
  // Every font on offer, in list order.
  options: readonly string[];
  // The options that match the typed family, best first.
  matches: readonly string[];
  // Whether options came from this computer, rather than a short list of
  // common names.
  hasLocalList: boolean;
}): Row[] {
  const typed = query.trim();
  const { family, fallbacks } = parseTypeface(typed);
  if (!family)
    return [{ kind: "default" }, ...options.map((name) => ({ kind: "font", name }) as const)];
  const fonts = matches.map((name) => ({ kind: "font", name }) as const);
  const typedRow = { kind: "typed", text: typed } as const;
  // A stack, or a generic family (serif, system-ui) that must not become the
  // installed font whose name contains it.
  if (fallbacks || GENERIC_FAMILIES.has(family.toLowerCase())) return [typedRow, ...fonts];
  const exact = options.find((name) => name.toLowerCase() === family.toLowerCase());
  if (exact)
    return [{ kind: "font", name: exact }, ...fonts.filter((row) => row.name !== exact)];
  // Without this computer's list a near match is only a guess at what is
  // installed: "Helvetica" must not become "Helvetica Neue". With the list, a
  // partial name like "helv" most likely means the top match.
  return hasLocalList ? [...fonts, typedRow] : [typedRow, ...fonts];
}
