import { useCallback, useEffect, useRef, useState } from "react";
import DOMPurify from "dompurify";
import Input from "./input/InputField";
import Button from "../ui/button/Button";

/**
 * The description editor of the product form (designer: product-form.html "รายละเอียดสินค้า": B / I / U, size, colour, link, emoji).
 * A contenteditable driven by document.execCommand: deprecated on paper, but still the one native way to get bold / colour / links without a rich-text library.
 * It writes only what the server keeps (theme products_api.php clean_html: strong b em i u p br ul ol li, span[style: color, font-size], a[href]) — anything else is thrown away on save.
 * The text area stays light in the dark theme too: the shop shows it on white, and a picked colour must look the way it will there.
 */

const SIZES = [12, 14, 15, 18, 22, 28];
const BASE_SIZE = 15;
const COLORS = ["#1E2433", "#DC2626", "#D97706", "#16A34A", "#2563EB", "#7C3AED"];
const EMOJIS = ["😀", "😍", "🎉", "🔥", "👍", "❤️", "🍓", "🍹", "🎁", "✨", "😋", "💯", "🥳", "☕", "🍪", "🌟"];
const URL_OK = /^https?:\/\/\S+$/i;
// eslint-disable-next-line @typescript-eslint/naming-convention -- DOMPurify's own option names
const ALLOW = { ALLOWED_TAGS: ["strong", "b", "em", "i", "u", "p", "br", "ul", "ol", "li", "span", "a"], ALLOWED_ATTR: ["style", "href", "target", "rel"] };

/** what getComputedStyle(...).color says for each swatch */
const COLOR_RGB = COLORS.map(hex => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; });

interface ToolProps {
  label: string;
  on?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

/** mousedown is cancelled so the click does not take the cursor (and the selection) away from the text */
function Tool({ label, on, onClick, children }: ToolProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      onMouseDown={e => e.preventDefault()}
      onClick={onClick}
      className={`flex size-10 items-center justify-center rounded-lg border text-sm font-bold lg:size-8 ${
        on ? "border-brand-500 bg-brand-50 text-brand-500 dark:bg-brand-500/15" : "border-transparent text-gray-800 hover:bg-gray-100 dark:text-white/90 dark:hover:bg-white/5"
      }`}
    >
      {children}
    </button>
  );
}

interface Props {
  id?: string;
  /** the html the editor shows when it (re)loads */
  value: string;
  /** a new number loads `value` again (after a save, or when another product opens); typing never needs it */
  resetKey: number;
  /** the html after every change; "" when the text is empty */
  onChange: (html: string) => void;
}

export default function DescriptionEditor({ id, value, resetKey, onChange }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const saved = useRef<Range | null>(null);   // the selection inside the text, kept while the focus is on a toolbar field
  const px = useRef(BASE_SIZE);
  const [empty, setEmpty] = useState(true);
  const [fmt, setFmt] = useState({ bold: false, italic: false, underline: false });
  const [look, setLook] = useState({ size: BASE_SIZE, color: "" });
  const [pop, setPop] = useState<"" | "link" | "emoji">("");
  const [url, setUrl] = useState("");
  const [badUrl, setBadUrl] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.innerHTML = DOMPurify.sanitize(value, ALLOW);
    setEmpty((el.textContent ?? "").trim() === "");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loads on resetKey only: the text is the editor's own while someone types
  }, [resetKey]);

  useEffect(() => { document.execCommand("defaultParagraphSeparator", false, "p"); }, []);   // Enter makes <p> (the server keeps <p>, not <div>)

  // which of B / I / U / size / colour the cursor is in, and the selection to come back to.
  // Also read after every command: applying bold to a selection changes the format but not the selection, so no selectionchange follows
  const read = useCallback(() => {
    const el = box.current;
    const sel = window.getSelection();
    if (!el || !sel || !sel.rangeCount || !sel.anchorNode || !el.contains(sel.anchorNode)) return;
    saved.current = sel.getRangeAt(0).cloneRange();
    setFmt({ bold: document.queryCommandState("bold"), italic: document.queryCommandState("italic"), underline: document.queryCommandState("underline") });
    const at = sel.anchorNode.nodeType === 1 ? (sel.anchorNode as Element) : sel.anchorNode.parentElement;
    if (at) { const cs = getComputedStyle(at); setLook({ size: Math.round(parseFloat(cs.fontSize)), color: cs.color }); }
  }, []);
  useEffect(() => {
    document.addEventListener("selectionchange", read);
    return () => document.removeEventListener("selectionchange", read);
  }, [read]);

  useEffect(() => {
    if (!pop) return;
    const away = (e: MouseEvent) => { if (!bar.current?.contains(e.target as Node)) setPop(""); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setPop(""); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [pop]);

  const restore = () => {
    box.current?.focus();
    const sel = window.getSelection();
    if (sel && saved.current) { sel.removeAllRanges(); sel.addRange(saved.current); }
  };

  /** a size picked with nothing selected types the next letters into a <font size=7>: turn it into the <span style="font-size"> the server keeps */
  const fixFonts = () => {
    const spans: HTMLElement[] = [];
    for (const f of Array.from(box.current?.querySelectorAll("font") ?? [])) {
      const s = document.createElement("span");
      s.style.fontSize = `${px.current}px`;
      s.append(...Array.from(f.childNodes));
      f.replaceWith(s);
      spans.push(s);
    }
    return spans;
  };

  const sync = () => {
    const el = box.current;
    if (!el) return;
    fixFonts();
    const blank = (el.textContent ?? "").trim() === "" && !el.querySelector("li");
    setEmpty(blank);
    onChange(blank ? "" : el.innerHTML);
    read();
  };

  const run = (cmd: string, arg?: string) => { restore(); document.execCommand(cmd, false, arg); sync(); };

  const applySize = (n: number) => {
    px.current = n;
    restore();
    document.execCommand("fontSize", false, "7");
    const spans = fixFonts();
    const sel = window.getSelection();
    if (spans.length && sel) {   // keep the text selected, so the next button works on it too
      const r = document.createRange();
      r.setStartBefore(spans[0]);
      r.setEndAfter(spans[spans.length - 1]);
      sel.removeAllRanges();
      sel.addRange(r);
    }
    sync();
  };

  const applyColor = (hex: string) => {
    restore();
    document.execCommand("styleWithCSS", false, "true");   // <span style="color"> instead of <font color>, which the server drops
    document.execCommand("foreColor", false, hex);
    document.execCommand("styleWithCSS", false, "false");   // and back, or bold would turn into <span style="font-weight"> (dropped too)
    sync();
  };

  const insertLink = () => {
    const href = url.trim();
    if (!URL_OK.test(href)) { setBadUrl(true); return; }
    restore();
    if (window.getSelection()?.isCollapsed) {   // nothing selected: the address becomes the link text
      const a = document.createElement("a");
      a.href = href;
      a.textContent = href;
      document.execCommand("insertHTML", false, a.outerHTML);
    } else {
      document.execCommand("createLink", false, href);
    }
    setPop("");
    setUrl("");
    setBadUrl(false);
    sync();
  };

  const insertEmoji = (ch: string) => { restore(); document.execCommand("insertText", false, ch); setPop(""); sync(); };

  const toggle = (name: "link" | "emoji") => { setPop(p => (p === name ? "" : name)); setBadUrl(false); };

  return (
    <div className="rounded-xl border border-gray-300 dark:border-gray-700">
      <div ref={bar} role="toolbar" aria-label="จัดรูปแบบข้อความ" className="relative flex flex-wrap items-center gap-1 rounded-t-xl border-b border-gray-300 bg-gray-50 p-2 dark:border-gray-700 dark:bg-white/[0.03]">
        <Tool label="ตัวหนา" on={fmt.bold} onClick={() => run("bold")}><span className="font-bold">B</span></Tool>
        <Tool label="ตัวเอียง" on={fmt.italic} onClick={() => run("italic")}><span className="italic">I</span></Tool>
        <Tool label="ขีดเส้นใต้" on={fmt.underline} onClick={() => run("underline")}><span className="underline">U</span></Tool>
        <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-gray-300 dark:bg-gray-700 sm:block" />
        <select
          aria-label="ขนาดตัวอักษร"
          value={SIZES.includes(look.size) ? look.size : BASE_SIZE}
          onChange={e => applySize(Number(e.target.value))}
          className="h-10 rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-800 lg:h-8 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
        >
          {SIZES.map(s => <option key={s} value={s}>{s}px</option>)}
        </select>
        <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-gray-300 dark:bg-gray-700 sm:block" />
        <div className="flex items-center">
          {COLORS.map((c, i) => (
            <button
              key={c}
              type="button"
              aria-label={`สีตัวอักษร ${c}`}
              aria-pressed={look.color === COLOR_RGB[i]}
              onMouseDown={e => e.preventDefault()}
              onClick={() => applyColor(c)}
              className="flex size-10 items-center justify-center lg:size-8"
            >
              <span className={`size-5 rounded-full ring-1 ring-gray-200 ${look.color === COLOR_RGB[i] ? "outline-2 outline-offset-2 outline-brand-500" : ""}`} style={{ background: c }} />
            </button>
          ))}
        </div>
        <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-gray-300 dark:bg-gray-700 sm:block" />
        <Tool label="แทรกลิงก์" on={pop === "link"} onClick={() => toggle("link")}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.1" /><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.1-1.1" /></svg>
        </Tool>
        <Tool label="แทรกอิโมจิ" on={pop === "emoji"} onClick={() => toggle("emoji")}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M8 14s1.5 2 4 2 4-2 4-2" /><path d="M9 9h.01M15 9h.01" /></svg>
        </Tool>

        {pop === "link" && (
          <div className="absolute inset-x-2 top-full z-10 mt-1 flex max-w-md gap-2 rounded-xl border border-gray-200 bg-white p-3 shadow-lg dark:border-gray-800 dark:bg-gray-900">
            <div className="min-w-0 flex-1">
              <Input
                id="description-link"
                value={url}
                placeholder="วางลิงก์ที่นี่ (https://...)"
                error={badUrl}
                onChange={e => { setUrl(e.target.value); setBadUrl(false); }}
                onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); insertLink(); } }}
              />
              {badUrl && <p role="alert" className="mt-2 text-xs text-error-600">ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://</p>}
            </div>
            <Button size="sm" className="shrink-0 self-start" onClick={insertLink}>แทรก</Button>
          </div>
        )}
        {pop === "emoji" && (
          <div className="absolute right-2 top-full z-10 mt-1 grid grid-cols-6 gap-1 rounded-xl border border-gray-200 bg-white p-2 shadow-lg dark:border-gray-800 dark:bg-gray-900">
            {EMOJIS.map(ch => (
              <button key={ch} type="button" aria-label={`อิโมจิ ${ch}`} onMouseDown={e => e.preventDefault()} onClick={() => insertEmoji(ch)} className="flex size-10 items-center justify-center rounded-lg text-lg hover:bg-gray-100 dark:hover:bg-white/5">{ch}</button>
            ))}
          </div>
        )}
      </div>

      <div className="relative rounded-b-xl bg-white">
        {empty && <span aria-hidden="true" className="pointer-events-none absolute left-4 top-4 text-[15px] text-gray-400">อธิบายรายละเอียดสินค้า จุดเด่น ส่วนผสม หรือวิธีใช้งาน...</span>}
        <div
          ref={box}
          id={id}
          role="textbox"
          aria-multiline="true"
          aria-label="รายละเอียดสินค้า (Product description)"
          contentEditable
          suppressContentEditableWarning
          onInput={sync}
          onPaste={e => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); }}   // text only: pasted web pages bring styles the server would drop anyway
          onDrop={e => { if (e.dataTransfer.files.length) e.preventDefault(); }}   // a dropped file would open in this tab and lose the form
          className="min-h-40 resize-y overflow-auto rounded-b-xl p-4 text-[15px] leading-relaxed text-gray-800 outline-hidden focus-visible:ring-3 focus-visible:ring-brand-500/20 [&_a]:text-brand-500 [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mb-3 [&_p:last-child]:mb-0 [&_ul]:list-disc [&_ul]:pl-6"
        />
      </div>
    </div>
  );
}
