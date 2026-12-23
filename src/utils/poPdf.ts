import { jsPDF } from "jspdf";
import type { PoDoc } from "../interfaces/purchase-order-export.jaonaichan";
import { poFont } from "./poDocument";
import { saveBlob } from "./poExportShared";
import { snapshot } from "./poPng";

// PDF (A4 portrait) of the Purchase Order document. jsPDF is imported here, so it is only fetched when the PDF button is pressed.

const PAGE_H = 297, PAGE_BOTTOM = 8, PAGE_HEAD = 14;   // mm: the A4 page, the empty strip under the last row, the strip the continuation pages keep for their header

/** a canvas taller than this x 2 is more than a browser can hold (16 384 px is the safe edge, 32 767 the most): say so instead of a blank file */
export const PDF_MAX_HEIGHT = 15000;

/**
 * Where the pages start and end, in the canvas's pixels. A page ends at the lowest allowed break (the bottom of a product / total) that still fits; when a product is taller than
 * a page, at the bottom of one of its option rows (`rowBreaks`); only a single row taller than a page is cut inside. `first` / `next` = the room for the content of page 1 / the others.
 */
export function planPdfPages(breaks: number[], total: number, first: number, next: number, rowBreaks: number[] = []): [number, number][] {
  const pages: [number, number][] = [];
  let y = 0;
  while (y < total - 1) {
    const room = pages.length === 0 ? first : next;
    let end = Math.min(y + room, total);
    if (end < total) {
      const fits = (list: number[]) => list.filter(b => b > y + 8 && b <= y + room);   // > y + 8: a break right at the top would make an empty page
      const fit = fits(breaks), use = fit.length ? fit : fits(rowBreaks);
      if (use.length) end = Math.max(...use);
    }
    pages.push([y, end]);
    y = end;
  }
  return pages;
}

export async function exportPdf(el: HTMLElement, name: string, thumbs: Map<string, string>, doc: PoDoc) {
  if (el.offsetHeight > PDF_MAX_HEIGHT) throw new Error("ใบสั่งซื้อยาวเกินไป กรุณาเลือกส่งออกทีละร้าน");
  const canvas = await snapshot(el, thumbs);
  const top = el.getBoundingClientRect().top, k = canvas.width / el.offsetWidth, mm = canvas.width / 210;
  const breaks = [...el.querySelectorAll("[data-po-break]")].map(e => (e.getBoundingClientRect().bottom - top) * k);
  const rowBreaks = [...el.querySelectorAll("[data-po=row]")].map(e => (e.getBoundingClientRect().bottom - top) * k);
  const pages = planPdfPages(breaks, canvas.height, (PAGE_H - PAGE_BOTTOM) * mm, (PAGE_H - PAGE_HEAD - PAGE_BOTTOM) * mm, rowBreaks);

  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  const head = `${doc.labels.no} ${doc.poNo} · ${doc.subtitle}`.slice(0, 90);
  pages.forEach(([y0, y1], i) => {
    const page = document.createElement("canvas");
    page.width = canvas.width;
    page.height = Math.round(PAGE_H * mm);
    const x = page.getContext("2d")!;
    x.fillStyle = "#fff";
    x.fillRect(0, 0, page.width, page.height);
    const at = i === 0 ? 0 : PAGE_HEAD * mm;
    x.drawImage(canvas, 0, y0, canvas.width, y1 - y0, 0, at, canvas.width, y1 - y0);
    if (i > 0) {   // jsPDF's own fonts have no Thai / Chinese, so the header is drawn like the rest of the page: with the system fonts
      x.fillStyle = "#475467";
      x.font = `${Math.round(3.8 * mm)}px ${poFont(doc.lang)}`;
      x.textBaseline = "middle";
      x.textAlign = "left";
      x.fillText(head, 12 * mm, 7 * mm);
      x.textAlign = "right";
      x.fillText(`${i + 1} / ${pages.length}`, canvas.width - 12 * mm, 7 * mm);
      x.fillStyle = "#d0d5dd";
      x.fillRect(12 * mm, 11.5 * mm, canvas.width - 24 * mm, Math.max(1, mm / 4));
    }
    if (i > 0) pdf.addPage();
    pdf.addImage(page.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, 210, PAGE_H);
  });
  saveBlob(pdf.output("blob"), name);
  return pages.length;
}
