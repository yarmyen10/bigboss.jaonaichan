import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import PageHeader from "../../components/common/PageHeader";
import PageMeta from "../../components/common/PageMeta";
import PageSpinner from "../../components/common/PageSpinner";
import Input from "../../components/form/input/InputField";
import TextArea from "../../components/form/input/TextArea";
import Label from "../../components/form/Label";
import Badge from "../../components/ui/badge/Badge";
import Button from "../../components/ui/button/Button";
import { Modal } from "../../components/ui/modal";
import { AlertModal } from "../../components/ui/modal/AlertModal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../../components/ui/modal/ModalSections";
import Toast from "../../components/ui/toast/Toast";
import { CatIcon } from "../../components/ui/PetIcons";
import { LockIcon, SearchOneIcon, TrashBinIcon } from "../../icons";
import type { ProductSettings as Settings, RoundInput, SettingsOk, SettingsRefused, SettingsResponse, SettingsRound, SettingsTag } from "../../interfaces/product-settings.jaonaichan";
import { createProductRound, deleteProductTag, getProductSettings, mergeProductTag, renameProductTag, updateProductRound, uploadProductImage } from "../../services/jaonaichan";

// Settings for what the product form and the shop tabs read: pre-order rounds (categories), product tags, the Ready to ship category.
// The server (theme src/api/product_settings_api.php) is the source of truth for every rule below; this page repeats them only to answer before the round trip.
// No delete for a round (WooCommerce would move its products to the default category without a word). System tags (rts…, ready_to_ship…) have no actions.

const ROUND_MAX = 100;
const DESC_MAX = 500;
const TAG_MAX = 60;
const ACCEPT = ["image/png", "image/jpeg", "image/webp"];
const MAX_BYTES = 2 * 1024 * 1024;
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
type Picture = NonNullable<SettingsRound["image"]>;
type RoundField = "name" | "description" | "image";
type RoundErrors = Partial<Record<RoundField, string>>;
const ROUND_FIELDS: RoundField[] = ["name", "image", "description"];   // top to bottom in the dialog, so the first wrong one is the first on screen (the server lists name, description, image)
/** a refusal may name several fields at once (422); `general` is its own message when it names none of ours */
function refusedFields(r: SettingsRefused): { fields: RoundErrors; general: string } {
  const fields: RoundErrors = {};
  for (const f of ROUND_FIELDS) { const m = r.data?.fields?.[f]; if (m) fields[f] = m; }
  return { fields, general: Object.keys(fields).length ? "" : r.message ?? FAILED };
}
const firstWrong = (e: RoundErrors) => ROUND_FIELDS.find(f => e[f]);
/** the slug as WordPress stores it is URL-encoded; show it readable */
const readable = (slug: string) => { try { return decodeURIComponent(slug); } catch { return slug; } };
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

/** the tag being renamed in its row */
interface Editing {
  id: number;
  value: string;
  error: string;
}

/** the round being edited in the dialog */
interface RoundEdit {
  round: SettingsRound;
  name: string;
  description: string;
  image: Picture | null;
  errors: RoundErrors;
  /** a failure that belongs to no field (no answer, 404, 500): shown in the footer */
  general: string;
  saving: boolean;
  uploading: boolean;
}

/** the category picture of a round: a thumbnail (🐱 when none, like Home) + pick / replace and remove; uploads at once and hands back the attachment (same service and limits as the product form) */
function RoundPicture({ id, value, big, emptyLabel, disabled, onChange, onError, onBusy }: { id: string; value: Picture | null; big?: boolean; emptyLabel: string; disabled?: boolean; onChange: (p: Picture | null) => void; onError: (message: string) => void; onBusy: (busy: boolean) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const mounted = useRef(true);   // a dialog closed during an upload must not receive the picture
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!ACCEPT.includes(file.type)) return onError("รองรับเฉพาะไฟล์ JPG / PNG / WebP");
    if (file.size > MAX_BYTES) return onError("ขนาดไฟล์เกิน 2MB");
    setUploading(true);
    onBusy(true);
    try {
      const r = await uploadProductImage(file);
      if (!mounted.current) return;
      if (r.success && r.id && r.url) onChange({ id: r.id, url: r.url });
      else onError(r.message || "อัปโหลดไม่สำเร็จ กรุณาลองใหม่");
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      if (mounted.current) onError("อัปโหลดไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      if (mounted.current) { setUploading(false); onBusy(false); }
    }
  };
  return (
    <div id={id} tabIndex={-1} role="group" aria-label="รูปหมวด" className="flex items-center gap-3 outline-hidden">
      <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/[0.03] ${big ? "size-24" : "size-12"}`}>
        {value ? <img src={value.url} alt="รูปหมวด" className="size-full object-cover" /> : <CatIcon className={big ? "text-4xl" : "text-2xl"} />}
      </div>
      <Button size="sm" variant="outline" className="whitespace-nowrap" disabled={disabled || uploading} onClick={() => fileRef.current?.click()}>{uploading ? "กำลังอัปโหลด…" : value ? "เปลี่ยนรูป" : emptyLabel}</Button>
      {value && !uploading && (
        <button type="button" aria-label="ลบรูป" title="ลบรูป" disabled={disabled} onClick={() => onChange(null)} className="flex size-10 shrink-0 items-center justify-center rounded-lg text-error-600 hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-white/[0.05]">
          <TrashBinIcon />
        </button>
      )}
      <input ref={fileRef} type="file" accept={ACCEPT.join(",")} hidden data-file-input onChange={e => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
  );
}

interface Merging {
  tag: SettingsTag;
  into: string;
  error: string;
}

/** the name field of a row being renamed: Enter saves, Esc leaves; the buttons are plain buttons (no <form>, so none of them submits) */
function RenameRow({ edit, label, onChange, onSave, onCancel }: { edit: Editing; label: string; onChange: (v: string) => void; onSave: () => void; onCancel: () => void }) {
  const id = `tag-edit-${edit.id}`;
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
  const [newImage, setNewImage] = useState<Picture | null>(null);
  const [newImageError, setNewImageError] = useState("");
  const [newUploading, setNewUploading] = useState(false);
  const [roundEdit, setRoundEdit] = useState<RoundEdit | null>(null);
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

  const startEdit = (id: number, value: string) => {
    setEdit({ id, value, error: "" });
    focusLater(`tag-edit-${id}`);
  };

  // ── rounds ──
  const addRound = async () => {
    const problem = roundError(newName, rounds);
    if (problem) { setNewError(problem); focusLater("round-new"); return; }
    setNewError("");
    setNewImageError("");
    setBusy(true);
    const input: RoundInput = newImage ? { name: clean(newName), image: newImage.id } : { name: clean(newName) };
    const res = await attempt(() => createProductRound(input));
    setBusy(false);
    if (res && isOk(res)) {
      setTyped(false);
      setNewImage(null);
      await done(`เพิ่ม "${res.data.name}" แล้ว`);
    } else if (res) {
      const { fields, general } = refusedFields(res);
      setNewError(fields.name ?? fields.description ?? general);
      setNewImageError(fields.image ?? "");
      focusLater(!fields.name && fields.image ? "round-new-image" : "round-new");
    } else {
      setNewError(FAILED);
      focusLater("round-new");
    }
  };

  const openRound = (r: SettingsRound) => setRoundEdit({ round: r, name: r.name, description: r.description, image: r.image, errors: {}, general: "", saving: false, uploading: false });
  /** `errors` is merged into the current ones (undefined clears a field's message); put `errors` inside `patch` to replace them all */
  const patchRound = (patch: Partial<RoundEdit>, errors?: RoundErrors) => setRoundEdit(e => (e ? { ...e, ...patch, ...(errors ? { errors: { ...e.errors, ...errors } } : {}) } : e));
  const wrongRound = (errors: RoundErrors, general = "") => { patchRound({ errors, general, saving: false }); const f = firstWrong(errors); if (f) focusLater(`round-edit-${f}`); };

  const saveRound = async () => {
    const e = roundEdit;
    if (!e || e.saving || e.uploading) return;
    const description = e.description.trim();
    const errors: RoundErrors = {};
    const name = roundError(e.name, rounds.filter(r => r.id !== e.round.id));
    if (name) errors.name = name;
    if (description.length > DESC_MAX) errors.description = `คำอธิบายยาวเกิน ${DESC_MAX} ตัวอักษร`;
    if (firstWrong(errors)) return wrongRound(errors);
    if (clean(e.name) === e.round.name && description === e.round.description && (e.image?.id ?? null) === (e.round.image?.id ?? null)) { setRoundEdit(null); return; }   // nothing changed
    patchRound({ saving: true, errors: {}, general: "" });
    const res = await attempt(() => updateProductRound(e.round.id, { name: clean(e.name), description, image: e.image?.id ?? null }));
    if (res && isOk(res)) {
      setRoundEdit(null);
      await done(`บันทึก "${res.data.name}" แล้ว`);
    } else if (res) {
      const { fields, general } = refusedFields(res);
      wrongRound(fields, general);
    } else {
      wrongRound({}, FAILED);
    }
  };

  const saveEdit = async () => {
    if (!edit) return;
    const own = tags.find(t => t.id === edit.id);
    const problem = tagError(edit.value, tags.filter(t => t.id !== edit.id));
    const fail = (message: string) => { setEdit(e => (e ? { ...e, error: message } : e)); focusLater(`tag-edit-${edit.id}`); };
    if (problem) return fail(problem);
    if (own && clean(edit.value) === own.name) { setEdit(null); return; }   // nothing changed
    setBusy(true);
    const res = await attempt(() => renameProductTag(edit.id, clean(edit.value)));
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
      <PageHeader
        title="ตั้งค่าสินค้า"
        description="รอบพรีออเดอร์ แท็ก และหมวด Ready to ship ที่ฟอร์มสินค้ากับหน้า Shop ใช้อยู่"
        actions={<Link to="/jaonaichan/products" className="inline-flex h-10 shrink-0 items-center whitespace-nowrap text-sm font-medium text-brand-500 hover:text-brand-600">← การจัดการสินค้า</Link>}
      />
      {busy && <PageSpinner />}

      <div className="space-y-6">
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
                <div className="flex flex-col gap-3 md:flex-row md:items-center">
                  <div className="md:flex-1">
                    <Input
                      id="round-new"
                      value={newName}
                      error={!!newError}
                      onChange={e => { setNewName(e.target.value); setTyped(true); setNewError(""); }}
                      onKeyDown={e => { if (e.key === "Enter") void addRound(); }}
                    />
                  </div>
                  <RoundPicture id="round-new-image" value={newImage} emptyLabel="เลือกรูป (ไม่บังคับ)" onChange={p => { setNewImage(p); setNewImageError(""); }} onError={setNewImageError} onBusy={setNewUploading} />
                  <Button className="md:flex-none" disabled={newUploading} onClick={() => void addRound()}>เพิ่มรอบ</Button>
                </div>
                <Err>{newError}</Err>
                <Err>{newImageError}</Err>
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">ชื่อต้องมีคำว่า "พรีออเดอร์" หรือ "pre-order" ไม่ซ้ำกับหมวดอื่น ยาวไม่เกิน {ROUND_MAX} ตัวอักษร รูปหมวดไม่บังคับ (แก้ทีหลังได้)</p>
              </div>

              {rounds.length === 0 ? (
                <p className="rounded-xl border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">ยังไม่มีรอบพรีออเดอร์</p>
              ) : (
                <ul aria-label="รอบพรีออเดอร์" className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                  {rounds.map(r => (
                    <li key={r.id} className="py-4 first:pt-0 last:pb-0">
                      <div className={ROW}>
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/[0.03]">
                            {r.image ? <img src={r.image.url} alt="" className="size-full object-cover" /> : <CatIcon className="text-xl" />}
                          </div>
                          <div className="min-w-0">
                            <p className="break-words font-medium text-gray-800 dark:text-white/90">{r.name}</p>
                            <p className="text-theme-xs text-gray-500 dark:text-gray-400">{r.count} สินค้า</p>
                          </div>
                        </div>
                        <Button size="sm" variant="outline" className="sm:flex-none" onClick={() => openRound(r)}>แก้ไข<span className="sr-only"> {r.name}</span></Button>
                      </div>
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
                        ) : edit?.id === t.id ? (
                          <RenameRow edit={edit} label={`ชื่อใหม่ของแท็ก ${t.name}`} onChange={value => setEdit({ ...edit, value, error: "" })} onSave={() => void saveEdit()} onCancel={() => setEdit(null)} />
                        ) : (
                          <div className={ROW}>
                            <div className="min-w-0">
                              <p className="break-words font-medium text-gray-800 dark:text-white/90">{t.name}</p>
                              <p className="text-theme-xs text-gray-500 dark:text-gray-400">{t.count} สินค้า</p>
                            </div>
                            <div className="flex gap-2">
                              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => startEdit(t.id, t.name)}>แก้ไขชื่อ<span className="sr-only"> {t.name}</span></Button>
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

      {toast && <Toast message={toast} onHide={() => setToast("")} />}

      <Modal isOpen={roundEdit !== null} onClose={() => { if (!roundEdit?.saving) setRoundEdit(null); }} className="m-4 w-full max-w-lg">
        {roundEdit && (
          <ModalPanel>
            <ModalHeader>
              <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">แก้ไขรอบพรีออเดอร์</h3>
            </ModalHeader>
            <ModalBody>
              <div className="space-y-4">
                <div>
                  <Label htmlFor="round-edit-name">ชื่อรอบ</Label>
                  <Input
                    id="round-edit-name"
                    value={roundEdit.name}
                    error={!!roundEdit.errors.name}
                    onChange={e => patchRound({ name: e.target.value }, { name: undefined })}
                    onKeyDown={e => { if (e.key === "Enter") void saveRound(); }}
                  />
                  <Err>{roundEdit.errors.name}</Err>
                  <p className="mt-2 break-all text-xs text-gray-500 dark:text-gray-400">ลิงก์หมวด: /product-category/{readable(roundEdit.round.slug)}/ (แก้ไม่ได้)</p>
                </div>
                <div>
                  <Label>รูปหมวด</Label>
                  <RoundPicture
                    id="round-edit-image"
                    big
                    value={roundEdit.image}
                    emptyLabel="เลือกรูป"
                    disabled={roundEdit.saving}
                    onChange={image => patchRound({ image }, { image: undefined })}
                    onError={message => patchRound({}, { image: message })}
                    onBusy={uploading => patchRound({ uploading })}
                  />
                  <Err>{roundEdit.errors.image}</Err>
                  <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">แสดงในหมวดหมู่หน้า Home · JPG / PNG / WebP ไม่เกิน 2MB</p>
                </div>
                <div>
                  <Label htmlFor="round-edit-description">คำอธิบาย</Label>
                  <TextArea
                    id="round-edit-description"
                    rows={4}
                    placeholder="ไม่บังคับ"
                    value={roundEdit.description}
                    error={!!roundEdit.errors.description}
                    onChange={description => patchRound({ description }, { description: undefined })}
                  />
                  <Err>{roundEdit.errors.description}</Err>
                  <p className={`mt-2 text-right text-xs ${roundEdit.description.trim().length > DESC_MAX ? "text-error-600" : "text-gray-500 dark:text-gray-400"}`}>{roundEdit.description.trim().length}/{DESC_MAX}</p>
                </div>
              </div>
            </ModalBody>
            <ModalFooter>
              {roundEdit.general && <p role="alert" className="w-full text-sm text-error-600">{roundEdit.general}</p>}
              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" disabled={roundEdit.saving} onClick={() => setRoundEdit(null)}>ยกเลิก</Button>
              <Button size="sm" className="flex-1 sm:flex-none" disabled={roundEdit.saving || roundEdit.uploading} onClick={() => void saveRound()}>{roundEdit.saving ? "กำลังบันทึก…" : "บันทึก"}</Button>
            </ModalFooter>
          </ModalPanel>
        )}
      </Modal>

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
