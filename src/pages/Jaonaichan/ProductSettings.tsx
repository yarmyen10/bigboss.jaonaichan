import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import PageBreadcrumb from "../../components/common/PageBreadCrumb";
import PageMeta from "../../components/common/PageMeta";
import PageSpinner from "../../components/common/PageSpinner";
import Input from "../../components/form/input/InputField";
import Label from "../../components/form/Label";
import Badge from "../../components/ui/badge/Badge";
import Button from "../../components/ui/button/Button";
import { Modal } from "../../components/ui/modal";
import { AlertModal } from "../../components/ui/modal/AlertModal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../../components/ui/modal/ModalSections";
import { LockIcon, SearchOneIcon } from "../../icons";
import type { ProductSettings as Settings, SettingsOk, SettingsRefused, SettingsResponse, SettingsRound, SettingsTag } from "../../interfaces/product-settings.jaonaichan";
import { createProductRound, deleteProductTag, getProductSettings, mergeProductTag, renameProductRound, renameProductTag } from "../../services/jaonaichan";

// Settings for what the product form and the shop tabs read: pre-order rounds (categories), product tags, the Ready to ship category.
// The server (theme src/api/product_settings_api.php) is the source of truth for every rule below; this page repeats them only to answer before the round trip.
// No delete for a round (WooCommerce would move its products to the default category without a word). System tags (rts…, ready_to_ship…) have no actions.

const ROUND_MAX = 100;
const TAG_MAX = 60;
/** a round is a category whose name says this, otherwise it drops out of the Shop tab and the product form */
const ROUND_RE = /พรีออเดอร์|pre-?order/i;
const SYSTEM_NAME_RE = /^(rts|ready_to_ship)/;
const FAILED = "บันทึกไม่สำเร็จ กรุณาลองใหม่";

/** same clean-up as the server (sanitize_text_field): runs of spaces become one, ends trimmed */
const clean = (v: string) => v.replace(/\s+/g, " ").trim();
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function roundError(raw: string, others: SettingsRound[]): string {
  const name = clean(raw);
  if (!name) return "กรอกชื่อรอบ";
  if (name.length > ROUND_MAX) return `ชื่อรอบยาวเกิน ${ROUND_MAX} ตัวอักษร`;
  if (!ROUND_RE.test(name)) return 'ชื่อรอบต้องมีคำว่า "พรีออเดอร์" หรือ "pre-order" ถ้าไม่มี รอบนี้จะไม่ขึ้นในแท็บพรีออเดอร์ของหน้า Shop และในช่องเลือกรอบของฟอร์มสินค้า';
  if (others.some(r => same(r.name, name))) return "มีหมวดสินค้าชื่อนี้อยู่แล้ว";
  return "";
}

function tagError(raw: string, others: SettingsTag[]): string {
  const name = clean(raw);
  if (!name) return "กรอกชื่อแท็ก";
  if (name.length > TAG_MAX) return `ชื่อแท็กยาวเกิน ${TAG_MAX} ตัวอักษร`;
  if (SYSTEM_NAME_RE.test(name.toLowerCase().replace(/\s+/g, "-"))) return "ชื่อนี้ขึ้นต้นด้วย rts หรือ ready_to_ship ซึ่งเป็นแท็กของระบบ (ใช้คุมการแยกบิล) ตั้งเป็นชื่อแท็กไม่ได้";
  const dup = others.find(t => same(t.name, name));
  if (dup) return `มีแท็ก "${dup.name}" อยู่แล้ว ถ้าต้องการรวมแท็กให้ใช้ปุ่ม "รวมแท็ก" แทน`;
  return "";
}

const isOk = <T,>(r: SettingsResponse<T>): r is SettingsOk & { data: T } => (r as SettingsOk).success === true;
/** the message of a refusal: the field's own text first (name / into), else the general one */
const refusal = (r: SettingsRefused, field: "name" | "into") => r.data?.fields?.[field] ?? r.message ?? FAILED;
/** a call that never got an answer (network, a page that is not JSON) is null */
async function attempt<T>(call: () => Promise<T>): Promise<T | null> {
  try {
    return await call();
  } catch (err) {
    if (import.meta.env.DEV) console.error(err);
    return null;
  }
}
const focusLater = (id: string) => setTimeout(() => document.getElementById(id)?.focus(), 0);

// ─── small pieces ────────────────────────────────────────────────────────────

// ADR 2026-09-30: a card is `p-4 sm:p-6`; inside it `space-y-4`
function Card({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03] sm:p-6">
      <h3 className="font-semibold text-gray-800 dark:text-white/90">{title}</h3>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{subtitle}</p>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

const Err = ({ children }: { children?: string }) => (children ? <p role="alert" className="mt-2 text-sm text-error-600">{children}</p> : null);

const ROW = "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between";
const SELECT = "h-11 w-full appearance-none rounded-lg border border-gray-300 bg-white px-4 py-2.5 pr-11 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

interface Editing {
  kind: "round" | "tag";
  id: number;
  value: string;
  error: string;
}

interface Merging {
  tag: SettingsTag;
  into: string;
  error: string;
}

/** the name field of a row being renamed: Enter saves, Esc leaves; the buttons are plain buttons (no <form>, so none of them submits) */
function RenameRow({ edit, label, onChange, onSave, onCancel }: { edit: Editing; label: string; onChange: (v: string) => void; onSave: () => void; onCancel: () => void }) {
  const id = `${edit.kind}-edit-${edit.id}`;
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="sr-only">{label}</Label>
      <Input
        id={id}
        value={edit.value}
        error={!!edit.error}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter") onSave(); else if (e.key === "Escape") onCancel(); }}
      />
      <Err>{edit.error}</Err>
      <div className="flex gap-3">
        <Button size="sm" className="flex-1 sm:flex-none" onClick={onSave}>บันทึก</Button>
        <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={onCancel}>ยกเลิก</Button>
      </div>
    </div>
  );
}

// ─── the page ────────────────────────────────────────────────────────────────

export default function ProductSettings() {
  const [data, setData] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");

  const [newName, setNewName] = useState("");
  const [typed, setTyped] = useState(false);   // false = the field still holds the suggestion, so a fresh suggestion may replace it
  const [newError, setNewError] = useState("");
  const [edit, setEdit] = useState<Editing | null>(null);
  const [q, setQ] = useState("");
  const [merge, setMerge] = useState<Merging | null>(null);
  const [mergeSaving, setMergeSaving] = useState(false);
  const [toDelete, setToDelete] = useState<SettingsTag | null>(null);

  const load = useCallback(async () => {
    const res = await attempt(getProductSettings);
    if (res && isOk(res)) {
      setData(res.data);
      setLoadError(false);
    } else {
      setLoadError(true);
    }
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => { if (data && !typed) setNewName(data.nextRound); }, [data, typed]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const rounds = useMemo(() => data?.rounds ?? [], [data]);
  const tags = useMemo(() => data?.tags ?? [], [data]);
  const freeTags = useMemo(() => tags.filter(t => !t.system), [tags]);
  const shownTags = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const hit = tags.filter(t => !needle || t.name.toLowerCase().includes(needle));
    return [...hit.filter(t => !t.system), ...hit.filter(t => t.system)];   // the ones that can be edited first
  }, [tags, q]);

  const done = async (message: string) => {
    setToast(message);
    await load();
  };

  const startEdit = (kind: Editing["kind"], id: number, value: string) => {
    setEdit({ kind, id, value, error: "" });
    focusLater(`${kind}-edit-${id}`);
  };

  // ── rounds ──
  const addRound = async () => {
    const problem = roundError(newName, rounds);
    if (problem) { setNewError(problem); focusLater("round-new"); return; }
    setNewError("");
    setBusy(true);
    const res = await attempt(() => createProductRound(clean(newName)));
    setBusy(false);
    if (res && isOk(res)) {
      setTyped(false);
      await done(`เพิ่ม "${res.data.name}" แล้ว`);
    } else {
      setNewError(res ? refusal(res, "name") : FAILED);
      focusLater("round-new");
    }
  };

  const saveEdit = async () => {
    if (!edit) return;
    const own = edit.kind === "round" ? rounds.find(r => r.id === edit.id) : tags.find(t => t.id === edit.id);
    const problem = edit.kind === "round" ? roundError(edit.value, rounds.filter(r => r.id !== edit.id)) : tagError(edit.value, tags.filter(t => t.id !== edit.id));
    const fail = (message: string) => { setEdit(e => (e ? { ...e, error: message } : e)); focusLater(`${edit.kind}-edit-${edit.id}`); };
    if (problem) return fail(problem);
    if (own && clean(edit.value) === own.name) { setEdit(null); return; }   // nothing changed
    setBusy(true);
    const res = await attempt(() => (edit.kind === "round" ? renameProductRound(edit.id, clean(edit.value)) : renameProductTag(edit.id, clean(edit.value))));
    setBusy(false);
    if (res && isOk(res)) {
      setEdit(null);
      await done(`เปลี่ยนชื่อเป็น "${res.data.name}" แล้ว`);
    } else {
      fail(res ? refusal(res, "name") : FAILED);
    }
  };

  // ── tags ──
  const doMerge = async () => {
    if (!merge) return;
    const into = Number(merge.into);
    if (!into) { setMerge({ ...merge, error: "เลือกแท็กปลายทางที่จะรวมเข้าไป" }); focusLater("merge-into"); return; }
    setMergeSaving(true);
    const res = await attempt(() => mergeProductTag(merge.tag.id, into));
    setMergeSaving(false);
    if (res && isOk(res)) {
      setMerge(null);
      await done(`รวม "${merge.tag.name}" เข้า "${res.data.into.name}" แล้ว (${res.data.moved} สินค้า)`);
    } else {
      setMerge({ ...merge, error: res ? refusal(res, "into") : FAILED });
    }
  };

  const doDelete = async () => {
    const tag = toDelete;
    setToDelete(null);
    if (!tag) return;
    setBusy(true);
    const res = await attempt(() => deleteProductTag(tag.id));
    setBusy(false);
    if (res && (res as SettingsOk).success === true) await done(`ลบแท็ก "${tag.name}" แล้ว`);
    else { setError(res ? (res as SettingsRefused).message ?? FAILED : FAILED); await load(); }   // the list may be stale (a product took the tag meanwhile)
  };

  return (
    <>
      <PageMeta title="ตั้งค่าสินค้า | Jaonaichan Admin" description="Pre-order rounds, product tags and the Ready to ship category" />
      <PageBreadcrumb pageTitle="ตั้งค่าสินค้า" />
      {busy && <PageSpinner />}

      <div className="space-y-6">
        <div className="-mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-gray-500 dark:text-gray-400">รอบพรีออเดอร์ แท็ก และหมวด Ready to ship ที่ฟอร์มสินค้ากับหน้า Shop ใช้อยู่</p>
          <Link to="/jaonaichan/products" className="inline-flex h-10 items-center text-sm font-medium text-brand-500 hover:text-brand-600">← การจัดการสินค้า</Link>
        </div>

        {loading ? (
          <p className="py-12 text-center text-sm text-gray-400">กำลังโหลดการตั้งค่า…</p>
        ) : loadError || !data ? (
          <div className="py-12 text-center">
            <p className="mb-4 text-sm text-error-600">โหลดข้อมูลไม่สำเร็จ</p>
            <Button size="sm" onClick={() => { setLoading(true); void load(); }}>ลองใหม่</Button>
          </div>
        ) : (
          <>
            {/* ── 1. rounds ── */}
            <Card title="รอบพรีออเดอร์" subtitle='รอบคือหมวดสินค้าที่ชื่อมีคำว่า "พรีออเดอร์" หรือ "pre-order" หน้า Shop และช่องเลือกรอบในฟอร์มสินค้าอ่านรอบจากชื่อนี้ ลบรอบในหน้านี้ไม่ได้ เพราะ WooCommerce จะย้ายสินค้าในหมวดไปหมวดเริ่มต้นโดยไม่แจ้ง'>
              <div>
                <Label htmlFor="round-new">เพิ่มรอบใหม่</Label>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <div className="sm:flex-1">
                    <Input
                      id="round-new"
                      value={newName}
                      error={!!newError}
                      onChange={e => { setNewName(e.target.value); setTyped(true); setNewError(""); }}
                      onKeyDown={e => { if (e.key === "Enter") void addRound(); }}
                    />
                  </div>
                  <Button className="sm:flex-none" onClick={() => void addRound()}>เพิ่มรอบ</Button>
                </div>
                <Err>{newError}</Err>
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">ชื่อต้องมีคำว่า "พรีออเดอร์" หรือ "pre-order" ไม่ซ้ำกับหมวดอื่น ยาวไม่เกิน {ROUND_MAX} ตัวอักษร</p>
              </div>

              {rounds.length === 0 ? (
                <p className="rounded-xl border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">ยังไม่มีรอบพรีออเดอร์</p>
              ) : (
                <ul aria-label="รอบพรีออเดอร์" className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                  {rounds.map(r => (
                    <li key={r.id} className="py-4 first:pt-0 last:pb-0">
                      {edit?.kind === "round" && edit.id === r.id ? (
                        <RenameRow edit={edit} label={`ชื่อใหม่ของ ${r.name}`} onChange={value => setEdit({ ...edit, value, error: "" })} onSave={() => void saveEdit()} onCancel={() => setEdit(null)} />
                      ) : (
                        <div className={ROW}>
                          <div className="min-w-0">
                            <p className="break-words font-medium text-gray-800 dark:text-white/90">{r.name}</p>
                            <p className="text-theme-xs text-gray-500 dark:text-gray-400">{r.count} สินค้า</p>
                          </div>
                          <Button size="sm" variant="outline" className="sm:flex-none" onClick={() => startEdit("round", r.id, r.name)}>แก้ไขชื่อ<span className="sr-only"> {r.name}</span></Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* ── 2. tags ── */}
            <Card title="แท็กสินค้า" subtitle="แท็กที่พิมพ์เองในฟอร์มสินค้า ลบได้เฉพาะแท็กที่ไม่มีสินค้าใช้ (นับทุกสถานะยกเว้นถังขยะ) ถ้ามีสินค้าใช้อยู่ให้ใช้ รวมแท็ก แทน สินค้าในถังขยะจะเสียแท็กไปด้วยตอนลบหรือรวม">
              <div className="relative sm:max-w-sm">
                <Label htmlFor="tag-search" className="sr-only">ค้นหาแท็ก</Label>
                <span className="absolute left-4 top-1/2 z-1 -translate-y-1/2 text-gray-500 dark:text-gray-400"><SearchOneIcon /></span>
                <Input id="tag-search" value={q} placeholder="ค้นหาแท็ก" className="pl-11" onChange={e => setQ(e.target.value)} />
              </div>

              {shownTags.length === 0 ? (
                <p className="rounded-xl border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">{tags.length === 0 ? "ยังไม่มีแท็กสินค้า" : "ไม่พบแท็กที่ค้นหา"}</p>
              ) : (
                <>
                  <p className="text-theme-xs text-gray-500 dark:text-gray-400">แสดง {shownTags.length} จาก {tags.length} แท็ก</p>
                  <ul aria-label="แท็กสินค้า" className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                    {shownTags.map(t => (
                      <li key={t.id} className="py-4 first:pt-0 last:pb-0">
                        {t.system ? (
                          <div className={ROW}>
                            <div className="min-w-0">
                              <p className="flex flex-wrap items-center gap-2 break-words font-medium text-gray-800 dark:text-white/90">
                                <LockIcon className="size-4 shrink-0 text-gray-500 dark:text-gray-400" aria-hidden="true" />
                                {t.name}
                                <Badge size="sm" color="light">ระบบ</Badge>
                              </p>
                              <p className="text-theme-xs text-gray-500 dark:text-gray-400">{t.count} สินค้า · ใช้คุมการแยกบิล ตั้งผ่านประเภทสินค้า</p>
                            </div>
                          </div>
                        ) : edit?.kind === "tag" && edit.id === t.id ? (
                          <RenameRow edit={edit} label={`ชื่อใหม่ของแท็ก ${t.name}`} onChange={value => setEdit({ ...edit, value, error: "" })} onSave={() => void saveEdit()} onCancel={() => setEdit(null)} />
                        ) : (
                          <div className={ROW}>
                            <div className="min-w-0">
                              <p className="break-words font-medium text-gray-800 dark:text-white/90">{t.name}</p>
                              <p className="text-theme-xs text-gray-500 dark:text-gray-400">{t.count} สินค้า</p>
                            </div>
                            <div className="flex gap-2">
                              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => startEdit("tag", t.id, t.name)}>แก้ไขชื่อ<span className="sr-only"> {t.name}</span></Button>
                              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" disabled={freeTags.length < 2} onClick={() => setMerge({ tag: t, into: "", error: "" })}>รวมแท็ก<span className="sr-only"> {t.name}</span></Button>
                              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" disabled={t.count > 0} onClick={() => setToDelete(t)}>ลบ<span className="sr-only"> {t.name}</span></Button>
                            </div>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>

            {/* ── 3. Ready to ship (read only) ── */}
            <Card title="หมวด Ready to ship" subtitle="หมวดที่ระบบใช้เมื่อเลือกประเภท Ready to Ship ในฟอร์มสินค้า (แท็ก rts ตั้งให้อัตโนมัติ) หน้านี้แก้ไม่ได้">
              {data.ready ? (
                <p className="font-medium text-gray-800 dark:text-white/90">{data.ready.name}</p>
              ) : (
                <div role="alert" className="rounded-xl border border-warning-200 bg-warning-50 p-4 text-sm text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-orange-400">
                  ยังไม่มีหมวด Ready to ship ใน WooCommerce จึงเลือกประเภท Ready to Ship ในฟอร์มสินค้าไม่ได้ ให้สร้างหมวดชื่อ "Ready to ship" ใน wp-admin → สินค้า → หมวดหมู่
                </div>
              )}
            </Card>
          </>
        )}
      </div>

      {toast && (
        <div role="status" className="fixed inset-x-4 bottom-4 z-50 flex items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-lg dark:border-gray-800 dark:bg-gray-900 sm:inset-x-auto sm:right-6">
          <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500">✓</span>
          <p className="text-sm font-medium text-gray-800 dark:text-white/90">{toast}</p>
        </div>
      )}

      <Modal isOpen={merge !== null} onClose={() => { if (!mergeSaving) setMerge(null); }} className="m-4 w-full max-w-lg">
        {merge && (
          <ModalPanel>
            <ModalHeader>
              <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">รวมแท็ก “{merge.tag.name}”</h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">สินค้า {merge.tag.count} รายการที่มีแท็กนี้จะได้แท็กปลายทางแทน แล้วแท็ก “{merge.tag.name}” จะถูกลบ ย้อนกลับไม่ได้</p>
            </ModalHeader>
            <ModalBody>
              <div>
                <Label htmlFor="merge-into">รวมเข้าแท็ก</Label>
                <div className="relative">
                  <select id="merge-into" value={merge.into} aria-invalid={!!merge.error} className={SELECT} onChange={e => setMerge({ ...merge, into: e.target.value, error: "" })}>
                    <option value="">เลือกแท็กปลายทาง…</option>
                    {freeTags.filter(t => t.id !== merge.tag.id).map(t => <option key={t.id} value={t.id}>{t.name} ({t.count})</option>)}
                  </select>
                  <svg className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-gray-700 dark:text-gray-400" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4.79175 7.396 10.0001 12.6043 15.2084 7.396" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </div>
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">สินค้าที่มีทั้งสองแท็กอยู่แล้วจะมีแท็กปลายทางครั้งเดียว สินค้าในถังขยะที่มีแท็กนี้ก็ย้ายไปด้วย แท็กของระบบเลือกเป็นปลายทางไม่ได้</p>
              </div>
            </ModalBody>
            <ModalFooter>
              {merge.error && <p role="alert" className="w-full text-sm text-error-600">{merge.error}</p>}
              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" disabled={mergeSaving} onClick={() => setMerge(null)}>ยกเลิก</Button>
              <Button size="sm" variant="orange" className="flex-1 sm:flex-none" disabled={mergeSaving} onClick={() => void doMerge()}>{mergeSaving ? "กำลังรวม…" : "รวมแท็ก"}</Button>
            </ModalFooter>
          </ModalPanel>
        )}
      </Modal>

      <AlertModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        variant="error"
        title="ยืนยันการลบแท็ก"
        message={toDelete ? `ลบแท็ก "${toDelete.name}" ใช่หรือไม่? ไม่มีสินค้าใช้แท็กนี้อยู่ (ไม่นับสินค้าในถังขยะ ซึ่งจะเสียแท็กนี้ไปด้วย) ลบแล้วกู้คืนไม่ได้` : ""}
        confirmLabel="ลบแท็ก"
        cancelLabel="ยกเลิก"
        onConfirm={() => void doDelete()}
      />
      <AlertModal isOpen={error !== ""} onClose={() => setError("")} variant="error" message={error} />
    </>
  );
}
