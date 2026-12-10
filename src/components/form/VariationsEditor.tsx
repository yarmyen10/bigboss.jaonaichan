import { useState } from "react";
import Button from "../ui/button/Button";
import Input from "./input/InputField";
import Label from "./Label";
import { ATTRS_MAX, VALUE_MAX, VARIATIONS_MAX, allCombos, comboKey, completeAttrs, fits, newRow, nextKey, shownRows, type AttrDraft, type VariationDraft } from "./variations";

// The two Variable-only parts of the product form: Attributes, then the variations made from them (the designer's product-form.html).
// A saved variation has no delete button: orders and barcodes point at it, so it can only be switched off.

interface Props {
  attributes: AttrDraft[];
  variations: VariationDraft[];
  stockManaged: boolean;
  errors: { attributes?: string; variations?: string };
  onChange: (patch: { attributes?: AttrDraft[]; variations?: VariationDraft[] }) => void;
}

const GROUP = "border-t border-gray-100 pt-4 outline-hidden dark:border-white/[0.05]";
const TITLE = "mb-1 text-xs font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400";
const MUTED = "text-xs text-gray-500 dark:text-gray-400";

const Cross = ({ className }: { className: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
);
const Err = ({ children }: { children?: string }) => (children ? <p role="alert" className="mt-2 text-sm text-error-600">{children}</p> : null);

/** the attribute with what is in its value box added (nothing happens for an empty box or a value it already has) */
const withValue = (a: AttrDraft, text = ""): AttrDraft => {
  const v = text.trim();
  return v && !a.values.includes(v) ? { ...a, values: [...a.values, v] } : a;
};

interface CardProps {
  n: number;
  attr: AttrDraft;
  text: string;
  onText: (text: string) => void;
  onChange: (a: AttrDraft) => void;
  onRemove: () => void;
}

function AttributeCard({ n, attr, text, onText, onChange, onRemove }: CardProps) {
  const add = () => {
    onText("");
    onChange(withValue(attr, text));
  };
  const nameId = `attr-name-${attr.uid}`, valueId = `attr-value-${attr.uid}`;
  return (
    <div data-attr={n} className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3 dark:border-gray-800 dark:bg-white/[0.02]">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Label htmlFor={nameId}>ชื่อ Attribute</Label>
          <Input id={nameId} className="bg-white" value={attr.name} maxLength={VALUE_MAX} placeholder="เช่น รสชาติ" onChange={e => onChange({ ...attr, name: e.target.value })} />
        </div>
        <button type="button" aria-label={`ลบ Attribute ${attr.name || n}`} onClick={onRemove} className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-error-600 hover:bg-error-50 dark:border-gray-700 dark:bg-gray-900">
          <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16" /><path d="M6 7V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2" /><path d="M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13" /></svg>
        </button>
      </div>
      {attr.values.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {attr.values.map(v => (
            <li key={v} className="inline-flex h-10 max-w-full items-center rounded-full border border-gray-200 bg-white pl-3 text-sm font-semibold text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90">
              <span title={v} className="min-w-0 truncate">{v}</span>
              <button type="button" aria-label={`ลบค่า ${v}`} onClick={() => onChange({ ...attr, values: attr.values.filter(x => x !== v) })} className="flex size-10 shrink-0 items-center justify-center">
                <span className="flex size-5 items-center justify-center rounded-full bg-gray-300 text-gray-700 dark:bg-gray-700 dark:text-gray-200"><Cross className="size-2.5" /></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div>
        <Label htmlFor={valueId}>ค่า (Values)</Label>
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <Input id={valueId} className="bg-white" value={text} maxLength={VALUE_MAX} placeholder="พิมพ์แล้วกด Enter เช่น ไก่" onChange={e => onText(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
          </div>
          <Button variant="outline" size="sm" className="shrink-0" onClick={add}>เพิ่ม</Button>
        </div>
      </div>
    </div>
  );
}

export default function VariationsEditor({ attributes, variations, stockManaged, errors, onChange }: Props) {
  const [open, setOpen] = useState<number[]>([]);
  const [note, setNote] = useState("");
  const [typed, setTyped] = useState<Record<number, string>>({});   // what is still in each value box
  const complete = completeAttrs(attributes);
  const rows = shownRows(attributes, variations);
  const hidden = variations.filter(r => r.id !== null && !rows.includes(r)).length;
  // "Generate" and "add by hand" also take what is typed but not entered. Not done on blur: the new chip would push the button away from under the click
  const next = attributes.map(a => withValue(a, typed[a.uid]));
  const ready = completeAttrs(next);
  const total = ready.reduce((n, a) => n * a.values.length, 1);

  const patch = (key: number, p: Partial<VariationDraft>) => onChange({ variations: variations.map(r => (r.key === key ? { ...r, ...p } : r)) });

  const existing = () => new Map(variations.filter(r => fits(r, ready)).map(r => [comboKey(r.combo, ready), r]));

  const generate = () => {
    if (total > VARIATIONS_MAX) return setNote(`จะได้ ${total} ตัวเลือก เกินสูงสุด ${VARIATIONS_MAX} — ลดค่าของ Attribute ก่อน`);
    setNote("");
    setTyped({});
    const have = existing();
    // what is already set (price, count, on / off) stays; rows that fit nothing right now are kept aside, not thrown away
    onChange({ attributes: next, variations: [...allCombos(ready).map(c => have.get(comboKey(c, ready)) ?? newRow(c)), ...variations.filter(r => !fits(r, ready))] });
  };

  const addByHand = () => {
    const have = existing();
    const free = total <= VARIATIONS_MAX ? allCombos(ready).find(c => !have.has(comboKey(c, ready))) : undefined;
    if (!free) return setNote("มีครบทุกตัวเลือกแล้ว");
    setNote("");
    setTyped({});
    const row = { ...newRow(free), manual: true };
    setOpen(o => [...o, row.key]);
    onChange({ attributes: next, variations: [...variations, row] });
  };

  return (
    <>
      <div id="product-attributes" tabIndex={-1} className={GROUP}>
        <p className={TITLE}>Attributes</p>
        <p className={`mb-3 ${MUTED}`}>สร้างตัวเลือก เช่น รสชาติ ขนาด เพื่อนำไปสร้าง Variations</p>
        <div className="space-y-3">
          {attributes.map((a, i) => (
            <AttributeCard
              key={a.uid}
              n={i + 1}
              attr={a}
              text={typed[a.uid] ?? ""}
              onText={text => setTyped(t => ({ ...t, [a.uid]: text }))}
              onChange={changed => onChange({ attributes: attributes.map(x => (x.uid === a.uid ? changed : x)) })}
              onRemove={() => onChange({ attributes: attributes.filter(x => x.uid !== a.uid) })}
            />
          ))}
        </div>
        {attributes.length < ATTRS_MAX && (
          <button type="button" onClick={() => onChange({ attributes: [...attributes, { uid: nextKey(), name: "", values: [] }] })} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-gray-300 text-sm font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.03]">
            <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            เพิ่ม Attribute
          </button>
        )}
        <Err>{errors.attributes}</Err>
      </div>

      <div id="product-variations" tabIndex={-1} className={GROUP}>
        <p className={`!mb-3 ${TITLE}`}>Variations</p>
        <div className="flex flex-wrap gap-3">
          <Button size="sm" disabled={!ready.length} onClick={generate}>Generate Variations</Button>
          <Button size="sm" variant="outline" disabled={!ready.length} onClick={addByHand}>+ เพิ่มด้วยตนเอง</Button>
        </div>
        {!ready.length && <p className={`mt-3 ${MUTED}`}>เพิ่ม Attribute พร้อม Value อย่างน้อย 1 รายการก่อน จึงจะสร้าง Variations ได้</p>}
        {complete.length > 0 && !rows.length && <p className={`mt-3 ${MUTED}`}>กด Generate Variations เพื่อสร้างรายการตัวเลือก</p>}
        {note && <p role="status" className={`mt-3 ${MUTED}`}>{note}</p>}
        {hidden > 0 && <p data-hidden-note className="mt-3 text-xs font-medium text-warning-600 dark:text-orange-400">ตัวเลือกเดิม {hidden} รายการไม่ตรงกับ Attribute ตอนนี้ — เมื่อบันทึกจะถูกปิดขาย (ไม่ถูกลบ)</p>}

        {rows.length > 0 && (
          <ul className="mt-3 space-y-2">
            {rows.map(r => {
              const label = complete.map(a => `${a.name}: ${r.combo[a.uid]}`).join(" · ");
              const isOpen = open.includes(r.key);
              const summary = (r.price ? `฿${r.price}${stockManaged && r.qty ? ` · คงเหลือ ${r.qty}` : ""}` : "ยังไม่ตั้งราคา") + (r.enabled ? "" : " · ปิดขาย");
              return (
                <li key={r.key} data-variation={label} className="rounded-xl border border-gray-200 dark:border-gray-800">
                  <div className="flex items-center gap-1 pr-1">
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpen(o => (isOpen ? o.filter(k => k !== r.key) : [...o, r.key]))} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 p-3 text-left">
                      <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${r.enabled ? "bg-success-500" : "bg-gray-300 dark:bg-gray-600"}`} />
                      <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                        <span className="min-w-0 break-words text-sm font-semibold text-gray-800 dark:text-white/90">{label}</span>
                        <span className={`shrink-0 ${MUTED}`}>{summary}</span>
                      </span>
                      <span className="shrink-0 rounded-lg px-3 py-2 text-xs font-medium text-gray-700 ring-1 ring-inset ring-gray-300 dark:text-gray-300 dark:ring-gray-700">{isOpen ? "ยุบ" : "แก้ไข"}</span>
                    </button>
                    {r.id === null && (
                      <button type="button" aria-label={`ลบ Variation ${label}`} onClick={() => onChange({ variations: variations.filter(x => x.key !== r.key) })} className="flex size-10 shrink-0 items-center justify-center text-error-600"><Cross className="size-3.5" /></button>
                    )}
                  </div>
                  {isOpen && (
                    <div className="space-y-3 border-t border-gray-100 p-3 dark:border-white/[0.05]">
                      {r.manual && r.id === null && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {complete.map(a => (
                            <div key={a.uid}>
                              <Label htmlFor={`var-${r.key}-${a.uid}`}>{a.name}</Label>
                              <select id={`var-${r.key}-${a.uid}`} value={r.combo[a.uid]} onChange={e => patch(r.key, { combo: { ...r.combo, [a.uid]: e.target.value } })} className="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90">
                                {a.values.map(v => <option key={v} value={v}>{v}</option>)}
                              </select>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
                        <div>
                          <Label htmlFor={`var-price-${r.key}`}>ราคา (บาท)</Label>
                          <Input id={`var-price-${r.key}`} value={r.price} placeholder="0.00" onChange={e => patch(r.key, { price: e.target.value })} />
                        </div>
                        {stockManaged ? (
                          <div>
                            <Label htmlFor={`var-qty-${r.key}`}>จำนวนคงเหลือ</Label>
                            <Input id={`var-qty-${r.key}`} value={r.qty} placeholder="0" onChange={e => patch(r.key, { qty: e.target.value })} />
                          </div>
                        ) : (
                          <p className={`flex h-11 items-center ${MUTED}`}>Pre Order — ไม่ตัดสต๊อก</p>
                        )}
                        <button type="button" role="switch" aria-checked={r.enabled} aria-label={`เปิดขาย ${label}`} onClick={() => patch(r.key, { enabled: !r.enabled })} className="flex h-11 items-center gap-2 justify-self-start">
                          <span className={`relative h-5 w-9 shrink-0 rounded-full transition ${r.enabled ? "bg-brand-500" : "bg-gray-200 dark:bg-white/10"}`}>
                            <span className={`absolute left-0.5 top-0.5 size-4 rounded-full bg-white shadow-theme-sm transition ${r.enabled ? "translate-x-4" : ""}`} />
                          </span>
                          <span className={`whitespace-nowrap ${MUTED}`}>{r.enabled ? "เปิดขาย" : "ปิดขาย"}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <Err>{errors.variations}</Err>
      </div>
    </>
  );
}
