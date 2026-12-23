import html2canvas from "html2canvas-pro";
import { PO_DOC_WIDTH } from "./poDocument";
import { saveBlob } from "./poExportShared";

// PNG of the Purchase Order document. html2canvas-pro is imported here, so it is only fetched when the PNG (or PDF) button is pressed.

export async function snapshot(el: HTMLElement, thumbs: Map<string, string>): Promise<HTMLCanvasElement> {
  return html2canvas(el, {
    scale: 2,
    backgroundColor: "#ffffff",
    useCORS: true,
    windowWidth: Math.max(window.innerWidth, PO_DOC_WIDTH),
    // the picture the browser could read goes in as data; one it could not becomes the grey frame of a product with no picture (a cross-origin <img> would be skipped anyway)
    onclone: (_doc, root) => root.querySelectorAll<HTMLImageElement>("img[data-src]").forEach(img => {
      const data = thumbs.get(img.dataset.src ?? "");
      if (data) img.src = data;
      else { img.src = BLANK; img.style.backgroundColor = "#f3f4f6"; }
    }),
  });
}

const BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";   // 1 px, clear

/** a canvas this high x 2 is more than a browser can hold (16 384 px): say so instead of a blank file */
export const PNG_MAX_HEIGHT = 8000;

export async function exportPng(el: HTMLElement, name: string, thumbs: Map<string, string>) {
  if (el.offsetHeight > PNG_MAX_HEIGHT) throw new Error("ใบสั่งซื้อยาวเกินไปสำหรับ PNG กรุณาใช้ PDF");
  const canvas = await snapshot(el, thumbs);
  const blob = await new Promise<Blob | null>(ok => canvas.toBlob(ok, "image/png"));
  if (!blob) throw new Error("สร้างไฟล์ PNG ไม่สำเร็จ");
  saveBlob(blob, name);
}
