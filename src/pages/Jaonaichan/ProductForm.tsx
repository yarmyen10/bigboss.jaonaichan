import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import PageBreadcrumb from "../../components/common/PageBreadCrumb";
import PageHeader from "../../components/common/PageHeader";
import PageMeta from "../../components/common/PageMeta";
import PageSpinner from "../../components/common/PageSpinner";
import DescriptionEditor from "../../components/form/DescriptionEditor";
import Checkbox from "../../components/form/input/Checkbox";
import Input from "../../components/form/input/InputField";
import Label from "../../components/form/Label";
import { comboKey, completeAttrs, fromSaved, shownRows, toSaved, type AttrDraft, type VariationDraft } from "../../components/form/variations";
import VariationsEditor from "../../components/form/VariationsEditor";
import Badge from "../../components/ui/badge/Badge";
import Button from "../../components/ui/button/Button";
import { CatIcon, DogIcon } from "../../components/ui/PetIcons";
import type { PetType, ProductDetail, ProductImage, ProductInput, ProductOptions, ProductSaved, ProductSaveResponse, ProductType, StockStatus } from "../../interfaces/product.jaonaichan";
import { checkProductSku, createProduct, getProduct, getProductOptions, updateProduct, uploadProductImage } from "../../services/jaonaichan";

// Create / edit ONE product, Simple or Variable. Spec: vault Specs/2026-12-09-product-management.md (phases 2 and 3). Designer's package: product-form.html / product-form.js on the Trello card.
// The kind is chosen once, at creation. A product the form cannot show (the server says editable: false) only gets a link to wp-admin. Duplicate = new?copy=id (phase 4).
// What the server does with these fields (type → category + rts tag, Active, SKU, images, variations) is in the header of the theme's src/api/products_api.php.

const LIST = "/jaonaichan/products";
const ACCEPT = ["image/png", "image/jpeg", "image/webp"];
const MAX_BYTES = 2 * 1024 * 1024;
const GALLERY_MAX = 6;
const TAGS_MAX = 30;
const TAG_MAX = 60;
const SHOP_MAX = 255;
/** the same rules as the server (read_input), so the answer comes before the round trip */
const PRICE_RE = /^\d{1,8}(\.\d{1,4})?$/;
const QTY_RE = /^\d{1,9}$/;
const PRICE_MSG = "ราคาต้องเป็นตัวเลข ไม่ติดลบ (ไม่ใส่คอมมา)";
const SKU_TAKEN = "รหัสสินค้านี้ถูกใช้งานแล้ว กรุณาใช้รหัสอื่น";
const PET_LABEL: Record<PetType, string> = { cat: "แมว", dog: "หมา", both: "หมาและแมว" };

type Form = Omit<ProductInput, "image" | "gallery" | "attributes" | "variations" | "stockStatus"> & { stockStatus: StockStatus; image: ProductImage | null; gallery: ProductImage[]; attributes: AttrDraft[]; variations: VariationDraft[] };
type Field = "type" | "round" | "pet" | "tags" | "code" | "name" | "shop" | "regularPrice" | "salePrice" | "stockQty" | "attributes" | "variations" | "image" | "gallery";
type Errors = Partial<Record<Field, string>>;
type Notice = { kind: "saved" | "error"; text: string } | null;

/** page order: the first one with an error is where the screen goes */
const ORDER: Field[] = ["type", "round", "pet", "tags", "code", "name", "shop", "regularPrice", "salePrice", "stockQty", "attributes", "variations", "image", "gallery"];
const FIELD_ID: Record<Field, string> = {
  type: "product-type", round: "product-round", pet: "product-pet", tags: "product-tag-input", code: "product-code", name: "product-name", shop: "product-shop",
  regularPrice: "product-regular-price", salePrice: "product-sale-price", stockQty: "product-stock-qty", attributes: "product-attributes", variations: "product-variations",
  image: "product-image", gallery: "product-gallery",
};

// ─── form values ─────────────────────────────────────────────────────────────

/** a new product starts as a Pre Order of the newest round for cats (the common case); the server wants a type, a round and a pet even for a draft */
const blank = (o: ProductOptions): Form => ({
  type: "preorder", round: o.rounds[0]?.id ?? null, pet: "cat", tags: [], code: "", name: "", shop: "", dataType: "simple", regularPrice: "", salePrice: "",
  stockManaged: true, stockQty: "", stockStatus: "instock", attributes: [], variations: [], description: "", image: null, gallery: [], status: "draft", active: false,
});

const fromDetail = (d: ProductDetail): Form => ({
  type: d.type, round: d.round, pet: d.pet, tags: d.tags, code: d.code, name: d.name, shop: d.shop ?? "", dataType: d.dataType === "variable" ? "variable" : "simple", regularPrice: d.regularPrice, salePrice: d.salePrice,
  stockManaged: d.stockManaged, stockQty: d.stockQty, stockStatus: d.stockStatus ?? "instock", ...fromSaved(d.attributes ?? [], d.variations ?? []), description: d.description, image: d.image, gallery: d.gallery, status: d.status, active: d.active,
});

/** "duplicate": the source, minus what must be the copy's own — no SKU, no stock count, new variations, always a draft */
const copyOf = (d: ProductDetail): Form => {
  const f = fromDetail(d);
  return { ...f, name: `${f.name} (สำเนา)`, code: "", stockQty: "", stockStatus: "instock", variations: f.variations.map(v => ({ ...v, id: null, qty: "" })), status: "draft", active: false };
};

const toInput = (f: Form): ProductInput => {
  const variable = f.dataType === "variable";
  return {
    ...f,
    round: f.type === "preorder" ? f.round : null,
    regularPrice: variable ? "" : f.regularPrice,
    salePrice: variable ? "" : f.salePrice,
    stockQty: !variable && f.stockManaged ? f.stockQty : "",
    stockStatus: variable || f.stockManaged || f.stockStatus === "onbackorder" ? undefined : f.stockStatus,   // only the admin's choice for a product that does not count stock; on backorder (set in wp-admin) is not sent, so the server keeps it
    ...(variable ? toSaved(f.attributes, f.variations, f.stockManaged) : { attributes: [], variations: [] }),
    image: f.image?.id ?? null,
    gallery: f.gallery.map(g => g.id),
  };
};

const isSaved = (r: ProductSaveResponse): r is ProductSaved => (r as ProductSaved).success === true;

/** what stops this save: a draft needs a name, a publish needs the rest (the rules of the designer's product-form.js, plus the formats the server checks) */
function validate(f: Form, publish: boolean, skuTaken: boolean, o: ProductOptions): Errors {
  const e: Errors = {};
  if (!f.name.trim()) e.name = publish ? "กรุณากรอกชื่อสินค้า" : "กรุณากรอกชื่อสินค้าก่อนบันทึกฉบับร่าง";
  if (f.type === "preorder" && !f.round) e.round = "เลือกรอบพรีออเดอร์";
  if (f.type === "ready" && !o.ready) e.type = "ยังไม่มีหมวด Ready to ship ใน WooCommerce (สร้างใน wp-admin ก่อน)";
  if (f.shop.trim().length > SHOP_MAX) e.shop = `ร้านค้ายาวเกิน ${SHOP_MAX} ตัวอักษร`;   // no maxLength on the input: a paste would be cut silently, and a cut link never matches
  if (publish) {
    // Ready to Ship always carries the system tag (the server sets it by type, nobody can type it), so only a Pre Order needs a free one (reviewer 16/12)
    if (!f.tags.length && f.type !== "ready") e.tags = "กรุณาเพิ่มอย่างน้อย 1 แท็กสินค้า";
    if (!f.code.trim()) e.code = "กรุณากรอกรหัสสินค้า";
    else if (skuTaken) e.code = SKU_TAKEN;
  }
  if (f.dataType === "variable") return { ...e, ...variationErrors(f, publish) };
  const regular = f.regularPrice.trim(), sale = f.salePrice.trim(), qty = f.stockQty.trim();
  if (regular && !PRICE_RE.test(regular)) e.regularPrice = PRICE_MSG;
  if (sale && !PRICE_RE.test(sale)) e.salePrice = PRICE_MSG;
  else if (sale && !e.regularPrice && Number(sale) >= Number(regular || 0)) e.salePrice = "ราคาลดต้องน้อยกว่าราคาปกติ (กรอกราคาปกติก่อน)";   // WooCommerce would quietly drop it
  if (f.stockManaged && qty && !QTY_RE.test(qty)) e.stockQty = "จำนวนสต๊อกต้องเป็นเลขจำนวนเต็ม ไม่ติดลบ";
  if (publish) {
    if (!regular) e.regularPrice ??= "กรุณากรอก Regular price";
    if (f.stockManaged && f.type === "ready" && !qty) e.stockQty ??= "กรุณากรอกจำนวนคงเหลือ";
  }
  return e;
}

/** the server's read_variations + publish rules */
function variationErrors(f: Form, publish: boolean): Errors {
  const e: Errors = {};
  const typed = f.attributes.filter(a => a.name.trim() || a.values.length);
  const complete = completeAttrs(f.attributes);
  const rows = shownRows(f.attributes, f.variations);
  if (typed.some(a => !a.name.trim() || !a.values.length)) e.attributes = "Attribute ต้องมีชื่อ และมีค่าอย่างน้อย 1 ค่า";
  else if (new Set(typed.map(a => a.name.trim().toLowerCase())).size !== typed.length) e.attributes = "ชื่อ Attribute ซ้ำกัน";
  else if (typed.some(a => /[|<>]/.test(a.name + a.values.join("")))) e.attributes = "ห้ามใช้เครื่องหมาย | < > ในชื่อหรือค่า";
  if (new Set(rows.map(r => comboKey(r.combo, complete))).size !== rows.length) e.variations = "มีตัวเลือกซ้ำกัน";
  else if (rows.some(r => r.price.trim() && !PRICE_RE.test(r.price.trim()))) e.variations = PRICE_MSG;
  else if (f.stockManaged && rows.some(r => r.qty.trim() && !QTY_RE.test(r.qty.trim()))) e.variations = "จำนวนสต๊อกต้องเป็นเลขจำนวนเต็ม ไม่ติดลบ";
  if (publish) {
    const onSale = rows.filter(r => r.enabled && r.price.trim());
    if (!complete.length) e.attributes ??= "กรุณาเพิ่ม Attribute อย่างน้อย 1 รายการพร้อม Value";
    if (!onSale.length) e.variations ??= "กรุณา Generate หรือเพิ่ม Variation อย่างน้อย 1 รายการพร้อมราคา";
    else if (f.stockManaged && f.type === "ready" && onSale.some(r => !r.qty.trim())) e.variations ??= "กรอกจำนวนคงเหลือของตัวเลือกที่เปิดขายให้ครบ";
  }
  return e;
}

const fromServer = (fields: Record<string, string>): Errors => {
  const e: Errors = {};
  for (const k of ORDER) if (fields[k]) e[k] = fields[k];
  return e;
};

// ─── small pieces ────────────────────────────────────────────────────────────

// ADR 2026-09-30: a card is `p-4 sm:p-6`, what is inside it is spaced by `space-y-4`, labels are <Label>
function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03] sm:p-6">
      <h3 className="font-semibold text-gray-800 dark:text-white/90">{title}</h3>
      {subtitle && <p className="text-sm text-gray-500 dark:text-gray-400">{subtitle}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

/** one field of a card; the first one has no rule above it */
const Group = ({ children }: { children: React.ReactNode }) => (
  <div className="border-t border-gray-100 pt-4 first:border-0 first:pt-0 dark:border-white/[0.05]">{children}</div>
);

const Req = () => <span className="text-error-500"> *</span>;

/** the caption of a group of buttons (there is no single input for a <label> to point at); the group names itself with aria-labelledby */
const Caption = ({ id, children, req }: { id?: string; children: React.ReactNode; req?: boolean }) => (
  <p id={id} className="mb-1.5 text-sm font-medium text-gray-700 dark:text-gray-400">{children}{req && <Req />}</p>
);

const Hint = ({ children }: { children: React.ReactNode }) => <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{children}</p>;
const Err = ({ children }: { children?: string }) => (children ? <p role="alert" className="mt-2 text-sm text-error-600">{children}</p> : null);

function Choice({ on, disabled, center, onClick, children }: { on: boolean; disabled?: boolean; center?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-xl border p-4 transition ${center ? "flex flex-col items-center justify-center gap-1 text-center" : "text-left"} ${
        on ? "border-brand-500 bg-brand-50 text-brand-500 ring-1 ring-brand-500 dark:bg-brand-500/15" : "border-gray-200 bg-white text-gray-800 hover:bg-gray-50 dark:border-gray-800 dark:bg-transparent dark:text-white/90 dark:hover:bg-white/[0.03]"
      } ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
    >
      {children}
    </button>
  );
}

/** the small red x on the corner of a picture; the 40px square is the tap area, the circle is what you see */
function RemoveX({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="absolute -right-3 -top-3 flex size-10 items-center justify-center">
      <span className="flex size-6 items-center justify-center rounded-full bg-error-600 text-white ring-2 ring-white dark:ring-gray-900">
        <svg className="size-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
      </span>
    </button>
  );
}

const CheckSvg = () => <svg className="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 13 4 4L19 7" /></svg>;

function StatusBadge({ published }: { published: boolean }) {
  return <Badge size="sm" color={published ? "success" : "light"}>{published ? "เผยแพร่แล้ว (Published)" : "ฉบับร่าง (Draft)"}</Badge>;
}

// ─── the form ────────────────────────────────────────────────────────────────

interface ViewProps {
  id: number | null;
  options: ProductOptions;
  detail: ProductDetail | null;
}

function FormView({ id, options: loaded, detail }: ViewProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const flash = (location.state as { saved?: string } | null)?.saved ?? "";   // set by the create that brought us here
  const source = id === null ? detail : null;   // a new product with a detail = a copy of it
  const [options, setOptions] = useState(loaded);   // asked again when the window is focused again: a round made in the settings tab appears here
  const [form, setForm] = useState<Form>(() => (source ? copyOf(source) : detail ? fromDetail(detail) : blank(loaded)));
  const [base, setBase] = useState(() => JSON.stringify(form));   // the form as it was loaded / last saved: "changed" is measured against it
  const [savedCode, setSavedCode] = useState(form.code);
  const [conflict, setConflict] = useState(source ? null : detail?.conflict ?? null);
  const [resetKey, setResetKey] = useState(0);
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<Notice>(flash ? { kind: "saved", text: flash } : null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [tagInput, setTagInput] = useState("");
  const [tagsOpen, setTagsOpen] = useState(false);
  const [recent, setRecent] = useState(options.tags);
  const [sku, setSku] = useState({ code: "", taken: false });
  const coverRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const isNew = id === null;
  const published = form.status === "published";
  const dirty = JSON.stringify(form) !== base;
  const busy = saving || uploading > 0;
  const code = form.code.trim();
  const taken = sku.taken && sku.code === code;

  useEffect(() => {
    let live = true;
    const refresh = () => { getProductOptions().then(r => { if (live && r.success && r.data) setOptions(r.data); }).catch(() => undefined); };   // only the choices change; the form keeps what was typed and selected
    window.addEventListener("focus", refresh);
    return () => { live = false; window.removeEventListener("focus", refresh); };
  }, []);

  useEffect(() => { if (flash) navigate(location.pathname, { replace: true, state: null }); }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- show the message once, not again on a reload

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // is the SKU someone else's? Asked while typing (after a short pause); the save asks again, so a failed check is not an error
  useEffect(() => {
    if (!code || code.toLowerCase() === savedCode.trim().toLowerCase()) return;
    let live = true;
    const t = setTimeout(() => {
      checkProductSku(code, id ?? undefined).then(r => { if (live && r.success) setSku({ code, taken: r.taken }); }).catch(() => undefined);
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [code, savedCode, id]);

  const set = (patch: Partial<Form>, clear: Field[] = []) => {
    setForm(f => ({ ...f, ...patch }));
    if (clear.length) setErrors(e => { const n = { ...e }; clear.forEach(k => delete n[k]); return n; });
  };

  const setType = (type: ProductType) => set({ type, round: type === "preorder" ? (form.round ?? options.rounds[0]?.id ?? null) : form.round }, ["type", "round"]);

  const addTag = (raw: string) => {
    const t = raw.trim();
    if (!t) return setTagInput("");   // only spaces: nothing to add, and the field is not left holding them
    if (t.length > TAG_MAX) return setErrors(e => ({ ...e, tags: `ชื่อแท็กยาวเกิน ${TAG_MAX} ตัวอักษร` }));
    if (form.tags.length >= TAGS_MAX) return setErrors(e => ({ ...e, tags: `ใส่แท็กได้สูงสุด ${TAGS_MAX} แท็ก` }));
    setTagInput("");
    if (form.tags.some(x => x.toLowerCase() === t.toLowerCase())) return;
    set({ tags: [...form.tags, t] }, ["tags"]);
    setRecent(r => [t, ...r.filter(x => x !== t)].slice(0, 10));
  };

  // ── pictures: JPG / PNG / WebP up to 2MB, one at a time to the media library; the form keeps the attachment id ──
  const upload = async (file: File): Promise<ProductImage | string> => {
    if (!ACCEPT.includes(file.type)) return "รองรับเฉพาะไฟล์ JPG / PNG / WebP";
    if (file.size > MAX_BYTES) return "ขนาดไฟล์เกิน 2MB";
    setUploading(n => n + 1);
    try {
      const r = await uploadProductImage(file);
      return r.success && r.id && r.url ? { id: r.id, url: r.url } : r.message || "อัปโหลดไม่สำเร็จ กรุณาลองใหม่";
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      return "อัปโหลดไม่สำเร็จ กรุณาลองใหม่";
    } finally {
      setUploading(n => n - 1);
    }
  };

  const pickCover = async (file: File | undefined) => {
    if (!file) return;
    const r = await upload(file);
    if (typeof r === "string") return setErrors(e => ({ ...e, image: r }));
    set({ image: r }, ["image"]);
  };

  const pickGallery = async (files: File[]) => {
    let room = GALLERY_MAX - form.gallery.length;
    let problem = "";
    for (const file of files) {
      if (room <= 0) { problem = `รูปเพิ่มเติมได้สูงสุด ${GALLERY_MAX} รูป`; break; }
      const r = await upload(file);
      if (typeof r === "string") { problem = r; continue; }
      room--;
      setForm(f => ({ ...f, gallery: [...f.gallery, r].slice(0, GALLERY_MAX) }));
    }
    setErrors(e => { const n = { ...e }; if (problem) n.gallery = problem; else delete n.gallery; return n; });
  };

  // ── save ──
  const refuse = (errs: Errors, publishing: boolean, fallback = "") => {
    setErrors(errs);
    const n = Object.keys(errs).length;
    setNotice({ kind: "error", text: n === 0 ? fallback || "บันทึกไม่สำเร็จ กรุณาลองใหม่" : publishing ? `กรุณาตรวจสอบข้อมูล — มี ${n} ช่องที่ยังไม่ครบถ้วนก่อนเผยแพร่` : `กรุณาตรวจสอบข้อมูล — มี ${n} ช่องที่ต้องแก้ไข` });
    const first = ORDER.find(k => errs[k]);
    if (first) setTimeout(() => { const el = document.getElementById(FIELD_ID[first]); el?.scrollIntoView({ block: "center", behavior: "smooth" }); el?.focus({ preventScroll: true }); }, 0);
  };

  const save = async (publish: boolean) => {
    const was = form.status === "published";
    // the designer's state machine: a draft is never active · the first publish switches it on · an update keeps what the admin set · back to draft switches it off
    const next: Form = publish ? { ...form, status: "published", active: was ? form.active : true } : { ...form, status: "draft", active: false };
    const errs = validate(next, publish, taken, options);
    if (Object.keys(errs).length) return refuse(errs, publish);
    setSaving(true);
    setNotice(null);
    try {
      const res = id === null ? await createProduct({ ...toInput(next), copyFrom: source?.id }) : await updateProduct(id, toInput(next));
      if (!isSaved(res)) return refuse(res.data?.fields ? fromServer(res.data.fields) : {}, false, res.message);
      const text = publish ? (was ? "บันทึกการอัปเดตเรียบร้อยแล้ว" : "เผยแพร่สินค้าเรียบร้อยแล้ว") : "บันทึกฉบับร่างเรียบร้อยแล้ว";
      if (id === null) { navigate(`${LIST}/${res.data.id}`, { replace: true, state: { saved: text } }); return; }   // the new product opens as an edit page, like the designer's note
      const f = fromDetail(res.data);
      setForm(f);
      setBase(JSON.stringify(f));
      setSavedCode(f.code);
      setConflict(res.data.conflict);
      setResetKey(k => k + 1);   // the editor shows what the server kept
      setErrors({});
      setNotice({ kind: "saved", text });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      setNotice({ kind: "error", text: "บันทึกไม่สำเร็จ กรุณาลองใหม่" });
    } finally {
      setSaving(false);
    }
  };

  const title = source ? "ทำสำเนาสินค้า" : isNew ? "เพิ่มสินค้าใหม่" : "แก้ไขสินค้า";
  const active = published && form.active;
  const variable = form.dataType === "variable";
  const price = form.regularPrice.trim();
  const prices = shownRows(form.attributes, form.variations).filter(r => r.enabled && PRICE_RE.test(r.price.trim())).map(r => Number(r.price));
  const low = Math.min(...prices), high = Math.max(...prices);
  const tagCount = form.tags.length + (form.type === "ready" ? 1 : 0);   // + the system tag
  const summary: [string, string][] = [
    ["สัตว์เลี้ยง", PET_LABEL[form.pet]],
    ["แท็กสินค้า", tagCount ? String(tagCount) : "—"],
    ["รูปแบบสินค้า", variable ? "Variable Product" : "Simple Product"],
    variable ? ["ช่วงราคา", !prices.length ? "—" : low === high ? `฿${low}` : `฿${low}–${high}`] : ["ราคา", price ? `฿${price}` : "—"],
    ["รูปภาพ", String((form.image ? 1 : 0) + form.gallery.length)],
  ];
  const setKind = (dataType: Form["dataType"]) => set({ dataType }, ["regularPrice", "salePrice", "stockQty", "attributes", "variations"]);

  // the same two buttons at the top (PageHeader) and at the end of the form; testid tells the two sets apart
  const saveButtons = (testId: string, className: string) => (
    <div data-testid={testId} className={`grid grid-cols-2 gap-3 sm:flex ${className}`}>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => void save(false)}>บันทึกฉบับร่าง</Button>
      <Button size="sm" disabled={busy} startIcon={<CheckSvg />} onClick={() => void save(true)}>{!isNew && published ? "อัปเดต" : "เผยแพร่"}</Button>
    </div>
  );

  return (
    <>
      <PageMeta title={`${title} | Jaonaichan Admin`} description="Create or edit a product" />
      <PageHeader
        title={title}
        description={
          <div className="space-y-2 text-base">{/* text-base: keeps the line box around the badge as tall as before the row moved into PageHeader */}
            <Link to={LIST} className="inline-flex h-10 items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white">
              <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7" /><path d="M19 12H5" /></svg>
              กลับไปรายการสินค้า
            </Link>
            <p className="text-sm text-gray-500 dark:text-gray-400">กรอกข้อมูลสินค้าให้ครบถ้วนเพื่อแสดงบนหน้าร้านค้า</p>
            <StatusBadge published={published} />
          </div>
        }
        actions={saveButtons("form-actions-top", "w-full sm:w-auto sm:self-start")}
      />
      {saving && <PageSpinner />}

      <div className="space-y-6">
        {notice?.kind === "saved" && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success-200 bg-success-50 p-4 text-sm font-semibold text-success-700 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-500">
            <span className="flex items-center gap-2"><CheckSvg />{notice.text}</span>
            <Link to={LIST} className="underline">ดูรายการสินค้าทั้งหมด →</Link>
          </div>
        )}
        {notice?.kind === "error" && (
          <div role="alert" className="rounded-xl border border-error-200 bg-error-50 p-4 text-sm font-semibold text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-500">{notice.text}</div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card title="ข้อมูลพื้นฐาน">
              <Group>
                <Caption id="product-type-caption" req>ประเภทสินค้า</Caption>
                <div id={FIELD_ID.type} tabIndex={-1} role="group" aria-labelledby="product-type-caption" className="grid grid-cols-1 gap-3 outline-hidden sm:grid-cols-2">
                  <Choice on={form.type === "preorder"} onClick={() => setType("preorder")}>
                    <p className="font-bold">Pre Order</p><p className="text-xs opacity-75">สั่งจองล่วงหน้า</p>
                  </Choice>
                  <Choice on={form.type === "ready"} disabled={!options.ready} onClick={() => setType("ready")}>
                    <p className="font-bold">Ready to Ship</p><p className="text-xs opacity-75">พร้อมส่ง</p>
                  </Choice>
                </div>
                {form.type === "preorder" && (
                  <div className="mt-4">
                    <Label htmlFor={FIELD_ID.round}>รอบพรีออเดอร์<Req /></Label>
                    {/* the shared Select keeps its own value (no id, no error state), so it cannot follow the form; this one looks the same */}
                    <div className="relative">
                      <select
                        id={FIELD_ID.round}
                        value={form.round ?? ""}
                        aria-invalid={!!errors.round}
                        onChange={e => set({ round: e.target.value ? Number(e.target.value) : null }, ["round"])}
                        className={`h-11 w-full appearance-none rounded-lg border bg-white px-4 py-2.5 pr-11 text-sm text-gray-800 shadow-theme-xs focus:outline-hidden focus:ring-3 dark:bg-gray-900 dark:text-white/90 ${errors.round ? "border-error-500 focus:ring-error-500/20" : "border-gray-300 focus:border-brand-300 focus:ring-brand-500/10 dark:border-gray-700"}`}
                      >
                        <option value="">เลือกรอบ…</option>
                        {options.rounds.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                      <svg className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-gray-700 dark:text-gray-400" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4.79175 7.396 10.0001 12.6043 15.2084 7.396" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </div>
                    <Err>{errors.round}</Err>
                    <a href="/jaonaichan/settings/products" target="_blank" rel="noopener" className="mt-2 inline-flex h-10 items-center text-sm font-medium text-brand-500 hover:text-brand-600">+ เพิ่มรอบ</a>
                    {options.rounds.length === 0 && <Hint>ยังไม่มีหมวดรอบพรีออเดอร์ — กด "+ เพิ่มรอบ" เพื่อสร้าง</Hint>}
                  </div>
                )}
                {!options.ready && <Hint>ยังไม่มีหมวด Ready to ship ใน WooCommerce จึงเลือก Ready to Ship ไม่ได้</Hint>}
                {conflict && <p className="mt-2 text-xs font-medium text-warning-600 dark:text-orange-400">สินค้านี้แท็กกับหมวดไม่ตรงกัน — เมื่อบันทึก ระบบจะจัดหมวดและแท็กให้ตรงกับประเภทที่เลือก</p>}
                <Err>{errors.type}</Err>
              </Group>

              <Group>
                <Caption id="product-pet-caption" req>สำหรับสัตว์เลี้ยง (Pet Type)</Caption>
                <div id={FIELD_ID.pet} tabIndex={-1} role="group" aria-labelledby="product-pet-caption" className="grid grid-cols-3 gap-2 outline-hidden sm:gap-3">
                  <Choice center on={form.pet === "cat"} onClick={() => set({ pet: "cat" }, ["pet"])}><CatIcon className="text-2xl" /><span className="text-sm font-bold">แมว</span></Choice>
                  <Choice center on={form.pet === "dog"} onClick={() => set({ pet: "dog" }, ["pet"])}><DogIcon className="text-2xl" /><span className="text-sm font-bold">หมา</span></Choice>
                  <Choice center on={form.pet === "both"} onClick={() => set({ pet: "both" }, ["pet"])}>
                    <span className="flex items-center gap-1"><CatIcon className="text-2xl" /><DogIcon className="text-2xl" /></span><span className="text-sm font-bold">หมาและแมว</span>
                  </Choice>
                </div>
                <Err>{errors.pet}</Err>
              </Group>

              <Group>
                <Label htmlFor={FIELD_ID.tags}>แท็กสินค้า (Product Tags)<Req /></Label>
                {(form.tags.length > 0 || form.type === "ready") && (
                  <ul className="mb-3 flex flex-wrap gap-2">
                    {form.type === "ready" && (
                      <li className="inline-flex h-10 max-w-full items-center gap-2 rounded-full border border-gray-200 bg-gray-100 px-3 text-sm font-semibold text-gray-800 dark:border-gray-800 dark:bg-white/[0.06] dark:text-white/90">
                        Ready to ship<span className="text-xs font-normal text-gray-500 dark:text-gray-400">ตั้งตามประเภทสินค้า</span>
                      </li>
                    )}
                    {form.tags.map(t => (
                      <li key={t} className="inline-flex h-10 max-w-full items-center rounded-full border border-gray-200 bg-gray-50 pl-3 text-sm font-semibold text-gray-800 dark:border-gray-800 dark:bg-white/[0.03] dark:text-white/90">
                        <span title={t} className="min-w-0 truncate">{t}</span>
                        <button type="button" aria-label={`ลบแท็ก ${t}`} onClick={() => set({ tags: form.tags.filter(x => x !== t) })} className="flex size-10 shrink-0 items-center justify-center">
                          <span className="flex size-5 items-center justify-center rounded-full bg-gray-300 text-gray-700 dark:bg-gray-700 dark:text-gray-200">
                            <svg className="size-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="relative">
                  <div className="flex gap-2">
                    <div className="min-w-0 flex-1">
                      <Input
                        id={FIELD_ID.tags}
                        value={tagInput}
                        placeholder="พิมพ์แท็กใหม่แล้วกด Enter"
                        error={!!errors.tags}
                        onChange={e => setTagInput(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addTag(tagInput); } }}
                        onFocus={() => setTagsOpen(true)}
                        onBlur={() => setTimeout(() => setTagsOpen(false), 150)}
                      />
                    </div>
                    <Button variant="outline" size="sm" className="shrink-0" onClick={() => addTag(tagInput)}>เพิ่ม</Button>
                  </div>
                  {tagsOpen && (
                    <div className="absolute left-0 right-24 top-full z-10 mt-2 rounded-xl border border-gray-200 bg-white p-3 shadow-lg dark:border-gray-800 dark:bg-gray-900">
                      <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">ใช้ล่าสุด — คลิกเพื่อเลือก</p>
                      <div className="flex flex-wrap gap-2">
                        {recent.filter(t => !form.tags.some(x => x.toLowerCase() === t.toLowerCase())).slice(0, 8).map(t => (
                          <button key={t} type="button" onMouseDown={e => e.preventDefault()} onClick={() => addTag(t)} className="h-10 rounded-full border border-dashed border-gray-300 px-3 text-xs text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.03]">+ {t}</button>
                        ))}
                        {recent.every(t => form.tags.some(x => x.toLowerCase() === t.toLowerCase())) && <span className="text-xs text-gray-500 dark:text-gray-400">ไม่มีแท็กล่าสุด</span>}
                      </div>
                    </div>
                  )}
                </div>
                <Err>{errors.tags}</Err>
              </Group>

              <Group>
                <Label htmlFor={FIELD_ID.code}>รหัสสินค้า (SKU / Product Code)<Req /></Label>
                <Input id={FIELD_ID.code} className="max-w-xs" value={form.code} placeholder="เช่น PF-009" error={!!errors.code || taken} onChange={e => set({ code: e.target.value }, ["code"])} />
                <Err>{errors.code ?? (taken ? SKU_TAKEN : undefined)}</Err>
                {source?.code && <Hint>รหัสสินค้าต้นฉบับคือ {source.code} — กรุณาตั้งรหัสใหม่ที่ไม่ซ้ำ</Hint>}
              </Group>

              <Group>
                <Label htmlFor={FIELD_ID.name}>ชื่อสินค้า (Product Name)<Req /></Label>
                <Input id={FIELD_ID.name} value={form.name} placeholder="เช่น อาหารแมวเปียก รสทูน่า" error={!!errors.name} onChange={e => set({ name: e.target.value }, ["name"])} />
                <Err>{errors.name}</Err>
              </Group>

              <Group>
                <Label htmlFor={FIELD_ID.shop}>ร้านค้า</Label>
                <Input id={FIELD_ID.shop} value={form.shop} placeholder="ชื่อร้านหรือลิงก์ร้านค้า" error={!!errors.shop} onChange={e => set({ shop: e.target.value }, ["shop"])} />
                <Err>{errors.shop}</Err>
              </Group>
            </Card>

            <Card title="ข้อมูลสินค้า (Product Data)" subtitle="กำหนดรูปแบบราคา สต๊อก และตัวเลือกย่อยของสินค้า">
              <Group>
                <Caption id="product-kind-caption" req>รูปแบบสินค้า</Caption>
                <div role="group" aria-labelledby="product-kind-caption" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Choice on={!variable} disabled={!isNew && variable} onClick={() => setKind("simple")}>
                    <p className="font-bold">Simple Product</p><p className="text-xs opacity-75">สินค้ามีราคาและสต๊อกเดียว ไม่มีตัวเลือกย่อย</p>
                  </Choice>
                  <Choice on={variable} disabled={!isNew && !variable} onClick={() => setKind("variable")}>
                    <p className="font-bold">Variable Product</p><p className="text-xs opacity-75">มีตัวเลือกย่อย เช่น รสชาติ/ขนาด ที่ราคาหรือสต๊อกต่างกัน</p>
                  </Choice>
                </div>
                {!isNew && <Hint>เปลี่ยนรูปแบบสินค้าที่สร้างแล้วไม่ได้</Hint>}
              </Group>

              {!variable && <Group>
                <p className="mb-3 text-xs font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400">General</p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor={FIELD_ID.regularPrice}>Regular price (ราคาปกติ)<Req /></Label>
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-gray-500 dark:text-gray-400">฿</span>
                      <div className="min-w-0 flex-1">
                        <Input id={FIELD_ID.regularPrice} value={form.regularPrice} placeholder="0.00" error={!!errors.regularPrice} onChange={e => set({ regularPrice: e.target.value }, ["regularPrice", "salePrice"])} />
                      </div>
                    </div>
                    <Err>{errors.regularPrice}</Err>
                  </div>
                  <div>
                    <Label htmlFor={FIELD_ID.salePrice}>Sale price (ราคาโปรโมชัน)</Label>
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-gray-500 dark:text-gray-400">฿</span>
                      <div className="min-w-0 flex-1">
                        <Input id={FIELD_ID.salePrice} value={form.salePrice} placeholder="0.00" error={!!errors.salePrice} onChange={e => set({ salePrice: e.target.value }, ["salePrice"])} />
                      </div>
                    </div>
                    {errors.salePrice ? <Err>{errors.salePrice}</Err> : <Hint>เว้นว่างไว้หากไม่มีการลดราคา</Hint>}
                  </div>
                </div>
              </Group>}

              <Group>
                <p className="mb-3 text-xs font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400">Inventory</p>
                <div className="[&>label]:min-h-10">{/* the whole row is the tap target, 40px tall */}
                  <Checkbox id="product-stock-managed" label="จัดการสต๊อกสินค้า (Stock management)" checked={form.stockManaged} onChange={on => set({ stockManaged: on }, ["stockQty"])} />
                </div>
                {form.stockManaged && !variable && (
                  <div className="mt-3 max-w-56">
                    <Label htmlFor={FIELD_ID.stockQty}>Quantity (จำนวนคงเหลือ){form.type === "ready" && <Req />}</Label>
                    <Input id={FIELD_ID.stockQty} value={form.stockQty} placeholder="0" error={!!errors.stockQty} onChange={e => set({ stockQty: e.target.value }, ["stockQty"])} />
                  </div>
                )}
                {!form.stockManaged && !variable && (
                  <div className="mt-3">
                    <Caption id="product-stock-status-caption">สถานะสต๊อก</Caption>
                    <div id="product-stock-status" role="group" aria-labelledby="product-stock-status-caption" className="grid grid-cols-2 gap-3 sm:max-w-md">
                      <Choice center on={form.stockStatus === "instock"} onClick={() => set({ stockStatus: "instock" })}><span className="text-sm font-bold">มีสินค้า</span></Choice>
                      <Choice center on={form.stockStatus === "outofstock"} onClick={() => set({ stockStatus: "outofstock" })}><span className="text-sm font-bold">สินค้าหมด</span></Choice>
                    </div>
                    {form.stockStatus === "onbackorder" && <Hint>สินค้านี้ตั้งเป็น "สั่งซื้อล่วงหน้า (Backorder)" ไว้ใน wp-admin — ระบบจะคงค่านี้ไว้จนกว่าจะเลือก มีสินค้า หรือ สินค้าหมด</Hint>}
                  </div>
                )}
                <Err>{errors.stockQty}</Err>
                <Hint>{!form.stockManaged ? (!variable && form.stockStatus === "outofstock" ? "หน้าร้านจะขึ้นว่า สินค้าหมด และลูกค้าใส่ตะกร้าไม่ได้" : "สินค้านี้จะเปิดขายแบบ Pre Order — รับคำสั่งซื้อได้โดยไม่ตัดสต๊อก") : variable ? "กรอกจำนวนคงเหลือในแต่ละ Variation — ระบบตัดสต๊อกอัตโนมัติเมื่อมีคำสั่งซื้อ" : "ระบบจะตัดจำนวนสต๊อกอัตโนมัติเมื่อมีคำสั่งซื้อ"}</Hint>
              </Group>

              {variable && (
                <VariationsEditor
                  key={resetKey}
                  attributes={form.attributes}
                  variations={form.variations}
                  stockManaged={form.stockManaged}
                  errors={errors}
                  onChange={patch => set(patch, ["attributes", "variations"])}
                />
              )}
            </Card>

            <Card title="รายละเอียดสินค้า">
              <Group>
                <Caption id="product-image-caption">รูปสินค้าหลัก (Product Image)</Caption>
                <div id={FIELD_ID.image} tabIndex={-1} role="group" aria-labelledby="product-image-caption" className="relative size-40 outline-hidden">
                  {form.image ? (
                    <>
                      <img src={form.image.url} alt="รูปสินค้าหลัก" className="size-40 rounded-xl border border-gray-200 object-cover dark:border-gray-800" />
                      <RemoveX label="ลบรูปสินค้าหลัก" onClick={() => set({ image: null }, ["image"])} />
                    </>
                  ) : (
                    <button type="button" disabled={uploading > 0} onClick={() => coverRef.current?.click()} className="flex size-40 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 text-gray-500 hover:bg-gray-50 disabled:cursor-wait dark:border-gray-700 dark:text-gray-400 dark:hover:bg-white/[0.03]">
                      <svg className="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></svg>
                      <span className="text-xs">อัปโหลด Product Image</span>
                    </button>
                  )}
                  <input ref={coverRef} type="file" accept={ACCEPT.join(",")} hidden data-file-input="cover" onChange={e => { void pickCover(e.target.files?.[0]); e.target.value = ""; }} />
                </div>
                <Hint>แนะนำขนาด 1000×1000px, ไฟล์ JPG / PNG / WebP ไม่เกิน 2MB</Hint>
                <Err>{errors.image}</Err>
              </Group>

              <Group>
                <Caption id="product-gallery-caption">รูปภาพเพิ่มเติม (Product Gallery)</Caption>
                <div id={FIELD_ID.gallery} tabIndex={-1} role="group" aria-labelledby="product-gallery-caption" className="flex flex-wrap gap-3 outline-hidden">
                  {form.gallery.map((g, i) => (
                    <div key={g.id} className="relative size-24">
                      <img src={g.url} alt={`รูปเพิ่มเติม ${i + 1}`} className="size-24 rounded-xl border border-gray-200 object-cover dark:border-gray-800" />
                      <RemoveX label={`ลบรูปเพิ่มเติม ${i + 1}`} onClick={() => set({ gallery: form.gallery.filter(x => x.id !== g.id) }, ["gallery"])} />
                    </div>
                  ))}
                  {form.gallery.length < GALLERY_MAX && (
                    <button type="button" disabled={uploading > 0} onClick={() => galleryRef.current?.click()} className="flex size-24 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-gray-300 text-xs text-gray-500 hover:bg-gray-50 disabled:cursor-wait dark:border-gray-700 dark:text-gray-400 dark:hover:bg-white/[0.03]">
                      <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                      {uploading > 0 ? "กำลังอัปโหลด…" : "เพิ่มรูป"}
                    </button>
                  )}
                  <input ref={galleryRef} type="file" accept={ACCEPT.join(",")} multiple hidden data-file-input="gallery" onChange={e => { void pickGallery(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
                </div>
                <Hint>อัปโหลดได้สูงสุด {GALLERY_MAX} รูป (<span data-gallery-count>{form.gallery.length}</span>/{GALLERY_MAX})</Hint>
                <Err>{errors.gallery}</Err>
              </Group>

              <Group>
                <Caption>รายละเอียดสินค้า (Product description)</Caption>
                <DescriptionEditor id="product-description" value={form.description} resetKey={resetKey} onChange={html => set({ description: html })} />
              </Group>
            </Card>
          </div>

          <div className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            <Card title="สถานะการเผยแพร่">
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <StatusBadge published={published} />
                {published && (
                  <button type="button" onClick={() => set({ status: "draft", active: false })} className="h-10 text-sm text-gray-500 underline hover:text-gray-800 dark:text-gray-400 dark:hover:text-white">เปลี่ยนกลับเป็นร่าง</button>
                )}
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {!published ? 'สินค้านี้ยังไม่แสดงบนหน้าร้านค้าจนกว่าจะกด "เผยแพร่"' : active ? "สินค้านี้แสดงอยู่บนหน้าร้านค้าแล้ว" : "เผยแพร่แล้ว แต่ปิดการแสดงบนหน้าร้านค้าอยู่"}
              </p>
              <div className="flex items-center justify-between gap-4 border-t border-gray-100 pt-4 dark:border-white/[0.05]">
                <div>
                  <p className="text-sm font-semibold text-gray-800 dark:text-white/90">แสดงผลบนหน้าร้าน (Active)</p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{!published ? "จะสลับได้เมื่อกดเผยแพร่สินค้าแล้ว" : active ? "แสดงอยู่บนหน้าร้านค้า" : "ซ่อนจากหน้าร้านค้า (ปิดการแสดง)"}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={active}
                  aria-label="แสดงผลบนหน้าร้าน (Active)"
                  disabled={!published}
                  onClick={() => set({ active: !form.active })}
                  className="relative flex h-10 w-12 shrink-0 items-center disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className={`absolute left-0 top-1/2 h-6 w-11 -translate-y-1/2 rounded-full transition ${active ? "bg-brand-500" : "bg-gray-200 dark:bg-white/10"}`} />
                  <span className={`absolute left-0.5 top-1/2 size-5 -translate-y-1/2 rounded-full bg-white shadow-theme-sm transition ${active ? "translate-x-5" : ""}`} />
                </button>
              </div>
            </Card>

            <Card title="สรุปข้อมูล">
              {summary.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 text-sm">
                  <span className="text-gray-500 dark:text-gray-400">{k}</span>
                  <span className="text-right font-semibold text-gray-800 dark:text-white/90">{v}</span>
                </div>
              ))}
            </Card>
          </div>
        </div>
        {saveButtons("form-actions-bottom", "sm:justify-end")}
      </div>
    </>
  );
}

// ─── the page: what to show until there is something to edit ────────────────

type Phase =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "missing" }
  | { kind: "locked"; detail: ProductDetail }
  | { kind: "ready"; options: ProductOptions; detail: ProductDetail | null };

function ProductFormLoader({ id, copy }: { id: number | null; copy: number | null }) {
  const wanted = id ?? copy;   // the product to read: the one being edited, or the one being copied
  const [phase, setPhase] = useState<Phase>(wanted !== null && !Number.isSafeInteger(wanted) ? { kind: "missing" } : { kind: "loading" });
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async () => {
    if (wanted !== null && !Number.isSafeInteger(wanted)) return;
    setPhase({ kind: "loading" });
    try {
      const [opt, res] = await Promise.all([getProductOptions(), wanted === null ? Promise.resolve(null) : getProduct(wanted)]);
      if (!alive.current) return;
      if (!opt.success || !opt.data) throw new Error("options");
      if (res === null) return setPhase({ kind: "ready", options: opt.data, detail: null });
      if (!isSaved(res)) return setPhase({ kind: res.data?.status === 404 ? "missing" : "failed" });
      const canEdit = res.data.dataType === "simple" || res.data.editable === true;
      setPhase(canEdit ? { kind: "ready", options: opt.data, detail: res.data } : { kind: "locked", detail: res.data });
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      if (alive.current) setPhase({ kind: "failed" });
    }
  }, [wanted]);
  useEffect(() => { void load(); }, [load]);

  if (phase.kind === "ready") return <FormView id={id} options={phase.options} detail={phase.detail} />;

  const title = copy !== null ? "ทำสำเนาสินค้า" : id === null ? "เพิ่มสินค้าใหม่" : "แก้ไขสินค้า";
  return (
    <>
      <PageMeta title={`${title} | Jaonaichan Admin`} description="Create or edit a product" />
      <PageBreadcrumb pageTitle={title} />
      <div className="space-y-6">
        {phase.kind === "loading" &&<p className="py-12 text-center text-sm text-gray-400">กำลังโหลดข้อมูลสินค้า…</p>}
        {phase.kind === "failed" && (
          <div className="py-12 text-center">
            <p className="mb-4 text-sm text-error-600">โหลดข้อมูลไม่สำเร็จ</p>
            <Button size="sm" onClick={() => void load()}>ลองใหม่</Button>
          </div>
        )}
        {phase.kind === "missing" && (
          <div className="py-12 text-center">
            <p className="font-semibold text-gray-800 dark:text-white/90">ไม่พบสินค้านี้</p>
            <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">สินค้าอาจถูกลบไปแล้ว</p>
            <Link to={LIST} className="text-sm font-medium text-brand-500 underline">กลับไปรายการสินค้า</Link>
          </div>
        )}
        {phase.kind === "locked" && (
          <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03] sm:p-6">
            <h3 className="font-semibold text-gray-800 dark:text-white/90">{phase.detail.name}</h3>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
              {phase.detail.dataType === "variable" ? "สินค้านี้ตั้งตัวเลือกไว้แบบที่หน้านี้ยังแก้ไม่ได้ (เช่น ใช้ Attribute กลางของร้าน หรือตัวเลือกแบบ Any)" : "สินค้านี้ไม่ใช่แบบ Simple หรือ Variable"} — ให้แก้ใน wp-admin
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              {phase.detail.editUrl && <a href={phase.detail.editUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center rounded-lg bg-brand-500 px-4 py-3 text-sm text-white shadow-theme-xs hover:bg-brand-600">เปิดใน wp-admin</a>}
              <Link to={LIST} className="inline-flex items-center justify-center rounded-lg bg-white px-4 py-3 text-sm text-gray-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-400 dark:ring-gray-700">กลับไปรายการสินค้า</Link>
            </div>
          </section>
        )}
      </div>
    </>
  );
}

const toId = (s: string) => (/^\d+$/.test(s) ? Number(s) : Number.NaN);

/** /jaonaichan/products/new (?copy=id = a copy of that product) and /jaonaichan/products/:id — keyed so a create that lands on its edit page starts clean */
export default function ProductFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const copy = id === undefined ? params.get("copy") : null;
  return <ProductFormLoader key={id ?? `new-${copy ?? ""}`} id={id === undefined ? null : toId(id)} copy={copy === null ? null : toId(copy)} />;
}
