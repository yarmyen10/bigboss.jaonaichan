import type { ProductAttribute, ProductVariation } from "../../interfaces/product.jaonaichan";

// What the product form holds for a Variable product while it is edited.

/** `uid` stays when the name changes, so the rows keep pointing at their attribute */
export type AttrDraft = ProductAttribute & { uid: number };
/** a row: its value per attribute uid · manual = added by hand, so its values can still be picked until it is saved */
export type VariationDraft = Omit<ProductVariation, "values"> & { key: number; combo: Record<number, string>; manual?: boolean };

export const ATTRS_MAX = 5;
export const VARIATIONS_MAX = 100;
export const VALUE_MAX = 60;

let last = 0;
/** keys only have to differ from each other */
export const nextKey = () => ++last;

export const completeAttrs = (attrs: AttrDraft[]) => attrs.filter(a => a.name.trim() && a.values.length > 0);

/** does the row name exactly one value of every attribute? A row that does not (its value or attribute was taken out) is neither shown nor sent, and returns if the value does */
export const fits = (r: VariationDraft, complete: AttrDraft[]) =>
  Object.keys(r.combo).length === complete.length && complete.every(a => a.values.includes(r.combo[a.uid]));

export const shownRows = (attrs: AttrDraft[], rows: VariationDraft[]) => {
  const complete = completeAttrs(attrs);
  return complete.length ? rows.filter(r => fits(r, complete)) : [];
};

export const comboKey = (combo: Record<number, string>, complete: AttrDraft[]) => JSON.stringify(complete.map(a => combo[a.uid]));

/** every combination of the values, first attribute slowest */
export const allCombos = (complete: AttrDraft[]) =>
  complete.reduce<Record<number, string>[]>((all, a) => all.flatMap(c => a.values.map(v => ({ ...c, [a.uid]: v }))), [{}]);

export const newRow = (combo: Record<number, string>): VariationDraft => ({ key: nextKey(), id: null, combo, price: "", qty: "", enabled: true });

export function fromSaved(attributes: ProductAttribute[], variations: ProductVariation[]): { attributes: AttrDraft[]; variations: VariationDraft[] } {
  const attrs = attributes.map(a => ({ ...a, uid: nextKey() }));
  return {
    attributes: attrs,
    variations: variations.map(({ values, ...v }) => ({ ...v, key: nextKey(), combo: Object.fromEntries(attrs.map((a, i) => [a.uid, values[i]])) })),
  };
}

export function toSaved(attributes: AttrDraft[], rows: VariationDraft[], stockManaged: boolean): { attributes: ProductAttribute[]; variations: ProductVariation[] } {
  const complete = completeAttrs(attributes);
  return {
    // a half-filled attribute is sent too, so the server can say what is wrong with it
    attributes: attributes.filter(a => a.name.trim() || a.values.length).map(a => ({ name: a.name.trim(), values: a.values })),
    variations: shownRows(attributes, rows).map(r => ({ id: r.id, values: complete.map(a => r.combo[a.uid]), price: r.price.trim(), qty: stockManaged ? r.qty.trim() : "", enabled: r.enabled })),
  };
}
