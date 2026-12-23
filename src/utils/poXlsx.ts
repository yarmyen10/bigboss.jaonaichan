import ExcelJS from "exceljs";
import type { PoDoc } from "../interfaces/purchase-order-export.jaonaichan";
import { saveBlob } from "./poExportShared";

// Excel of the Purchase Order document. ExcelJS (about 900 kB) is imported here, so it is only fetched when the Excel button is pressed.

/** an Excel sheet name: at most 31 characters, none of \ / * ? : [ ], not empty, not used twice */
function sheetName(want: string, used: Set<string>): string {
  const base = want.replace(/[\\/*?:[\]]/g, " ").trim().slice(0, 31) || "PO";
  let name = base;
  for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base.slice(0, 31 - String(i).length - 1)} ${i}`;
  used.add(name.toLowerCase());
  return name;
}

/**
 * One sheet per shop (§9 lets us choose; per shop is what the suppliers get): the shop is the sheet's heading and each sheet has its own totals, so a sheet can be sent as it is.
 * A link shop's sheet is called "Link 1", "Link 2" … (a link cannot be a sheet name) and its heading is the whole link, clickable.
 * Returns how many product pictures could not be put in.
 */
export async function exportXlsx(doc: PoDoc, name: string, thumbs: Map<string, string>): Promise<number> {
  const wb = new ExcelJS.Workbook();
  const L = doc.labels, used = new Set<string>(), ids = new Map<string, number>();
  const COLS = [{ w: 5 }, { w: 12 }, { w: 15 }, { w: 36 }, { w: 24 }, { w: 10 }, { w: 10 }];
  let links = 0, noPicture = 0;
  const secs = doc.sections.length ? doc.sections : [null];

  for (const sec of secs) {
    const ws = wb.addWorksheet(sheetName(sec ? (sec.isLink ? `Link ${++links}` : sec.heading) : "PO", used), { pageSetup: { paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    ws.columns = COLS.map(c => ({ width: c.w }));
    ws.mergeCells("A1:G1");
    ws.getCell("A1").value = L.title;
    ws.getCell("A1").font = { size: 16, bold: true };
    ws.mergeCells("A2:D2");
    const head = ws.getCell("A2");
    head.value = sec?.isLink ? { text: sec.heading, hyperlink: sec.heading } : (sec?.heading ?? doc.subtitle);
    head.font = sec?.isLink ? { underline: true, color: { argb: "FF465FFF" } } : { bold: true };
    head.alignment = { wrapText: true, vertical: "top" };
    ws.mergeCells("E2:G2");
    ws.getCell("E2").value = `${L.no}: ${doc.poNo}`;
    ws.mergeCells("E3:G3");
    ws.getCell("E3").value = `${L.date}: ${doc.date}`;
    for (const a of ["E2", "E3"]) ws.getCell(a).alignment = { horizontal: "right" };
    if (sec?.isLink) ws.getRow(2).height = Math.max(20, Math.ceil(sec.heading.length / 60) * 16);

    const hr = ws.getRow(5);
    hr.values = ["#", L.image, L.code, L.name, L.option, L.qty, L.unit];
    hr.font = { bold: true };
    hr.eachCell(c => { c.border = { bottom: { style: "medium" } }; c.alignment = { horizontal: "center", vertical: "middle" }; });
    ws.views = [{ state: "frozen", ySplit: 5 }];

    let r = 6;
    for (const g of sec?.groups ?? []) {
      const start = r, n = g.rows.length;
      g.rows.forEach((row, i) => {
        const wr = ws.getRow(r++);
        wr.height = Math.max(20, 58 / n);   // 66 px of picture = 50 pt over the rows of the product
        wr.values = [i === 0 ? g.no : null, null, i === 0 ? g.code : null, i === 0 ? g.name : null, row.option, row.qty, row.unit];
        wr.alignment = { vertical: "middle", wrapText: true };
        wr.eachCell({ includeEmpty: true }, c => { c.border = { bottom: { style: "hair" } }; });
        wr.getCell(1).alignment = wr.getCell(2).alignment = { horizontal: "center", vertical: "middle" };
        wr.getCell(4).font = { bold: true };
        wr.getCell(6).font = { bold: true };
        wr.getCell(6).alignment = { horizontal: "right", vertical: "middle" };
      });
      if (n > 1) for (let c = 1; c <= 4; c++) ws.mergeCells(start, c, r - 1, c);
      for (let c = 1; c <= 7; c++) ws.getRow(r - 1).getCell(c).border = { bottom: { style: "thin" } };
      const data = thumbs.get(g.image);
      if (data) {
        if (!ids.has(g.image)) ids.set(g.image, wb.addImage({ base64: data, extension: "jpeg" }));
        ws.addImage(ids.get(g.image)!, { tl: { col: 1.1, row: start - 1 + 0.06 }, ext: { width: 66, height: 66 }, editAs: "oneCell" });
      } else if (g.image) noPicture++;
    }

    const total = (label: string, lines: number, qty: number) => {
      const row = ws.getRow(r++);
      ws.mergeCells(row.number, 1, row.number, 4);
      row.getCell(1).value = `${label} ${lines} ${L.items}`;
      row.getCell(5).value = L.totalQty;
      row.getCell(5).alignment = { horizontal: "right" };
      row.getCell(6).value = qty;
      row.getCell(6).alignment = { horizontal: "right" };
      row.font = { bold: true };
      return row;
    };
    r++;
    total(doc.sections.length > 1 ? L.shopTotal : L.total, sec?.lineCount ?? 0, sec?.qty ?? 0);
    if (doc.sections.length > 1) total(L.allShops, doc.lineCount, doc.qty);
    r++;
    ws.mergeCells(r, 1, r, 3);
    ws.getCell(r, 1).value = `${L.sign}: ______________________`;
  }

  saveBlob(new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), name);
  return noPicture;
}
