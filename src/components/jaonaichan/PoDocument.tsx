import type { Ref } from "react";
import type { PoDoc } from "../../interfaces/purchase-order-export.jaonaichan";
import { poFont } from "../../utils/poDocument";

// The A4 sheet of a Purchase Order (business-rules §7). Always white with dark text, whatever the theme: it is what gets exported.
// System fonts only: the stacks name a Thai and a Chinese family so the PNG / PDF have no empty boxes. In Chinese the CJK families come first so Han letters use the simplified shapes.
// [data-po-break] marks where the PDF may start a new page: the bottom of a product (the rows of one product are one block), of a shop's total, of the totals, of the signature box.

const TH = "border-b-2 border-gray-900 px-2 py-2 text-left text-xs font-semibold";
const TD = "px-2 py-2 text-sm";
const EDGE = "border-b border-gray-300";
const n = (v: number) => v.toLocaleString("en-US");

export default function PoDocument({ doc, ref }: { doc: PoDoc; ref?: Ref<HTMLDivElement> }) {
  const L = doc.labels, multi = doc.sections.length > 1;
  return (
    <div ref={ref} lang={doc.lang === "cn" ? "zh-CN" : doc.lang} aria-label="ใบสั่งซื้อ" role="document" className="w-198.5 shrink-0 bg-white p-10 text-gray-900" style={{ fontFamily: poFont(doc.lang) }}>
      <div className="mb-4 flex items-start justify-between gap-4 border-b-2 border-gray-900 pb-3">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold">{L.title}</h2>
          <p data-po="subtitle" className="mt-1 break-all text-sm text-gray-600">{doc.subtitle}</p>
          <p className="mt-0.5 text-xs text-gray-600">JAO NAI CHAN</p>
        </div>
        <div className="shrink-0 space-y-1 text-right text-sm">
          <p>{L.no}: <b data-po="no">{doc.poNo}</b></p>
          <p>{L.date}: <b data-po="date">{doc.date}</b></p>
        </div>
      </div>

      <table className="w-full table-fixed border-collapse">
        <thead>
          <tr>
            <th className={`${TH} w-9 text-center`}>#</th>
            <th className={`${TH} w-18 text-center`}>{L.image}</th>
            <th className={`${TH} w-24`}>{L.code}</th>
            <th className={TH}>{L.name}</th>
            <th className={`${TH} w-38`}>{L.option}</th>
            <th className={`${TH} w-16 text-right`}>{L.qty}</th>
            <th className={`${TH} w-16`}>{L.unit}</th>
          </tr>
        </thead>
        {doc.sections.map(sec => (
          <tbody key={sec.shop} data-po="section">
            {multi && (
              <tr data-po="shop">
                <td colSpan={7} className={`${EDGE} bg-gray-50 px-2.5 py-2 text-sm ${sec.isLink ? "break-all text-xs font-normal text-gray-600" : "font-semibold"}`}>{sec.isLink && "🔗 "}{sec.heading}</td>
              </tr>
            )}
            {sec.groups.map(g => g.rows.map((r, i) => {
              const last = i === g.rows.length - 1, span = i === 0 && { rowSpan: g.rows.length };
              return (
                <tr key={`${g.no}/${i}`} data-po="row" {...(last ? { "data-po-break": "" } : {})} className={last ? EDGE : "border-b border-dashed border-gray-200"}>
                  {span && <td {...span} className={`${TD} align-top ${EDGE} text-center`}>{g.no}</td>}
                  {span && (
                    <td {...span} className={`${TD} align-top ${EDGE} text-center`}>
                      {g.image ? <img src={g.image} data-src={g.image} alt="" className="mx-auto size-14 rounded object-cover" /> : <span className="mx-auto block size-14 rounded bg-gray-100" />}
                    </td>
                  )}
                  {span && <td {...span} className={`${TD} align-top ${EDGE} break-all`}>{g.code}</td>}
                  {span && <td {...span} className={`${TD} align-top ${EDGE} break-words font-semibold`}>{g.name}</td>}
                  <td className={`${TD} align-top break-words`}>{r.option}</td>
                  <td className={`${TD} align-top text-right font-semibold tabular-nums`}>{n(r.qty)}</td>
                  <td className={`${TD} align-top break-words`}>{r.unit}</td>
                </tr>
              );
            }))}
            {multi && (
              <tr data-po="shop-total" data-po-break="">
                <td colSpan={5} className="px-2 py-2 text-right text-xs text-gray-600">{L.shopTotal}: {n(sec.lineCount)} {L.items}</td>
                <td className="px-2 py-2 text-right text-sm font-semibold tabular-nums">{n(sec.qty)}</td>
                <td />
              </tr>
            )}
          </tbody>
        ))}
        {doc.sections.length === 0 && (
          <tbody><tr><td colSpan={7} className="py-8 text-center text-sm text-gray-500">{L.none}</td></tr></tbody>
        )}
      </table>

      <div data-po="foot" data-po-break="" className="mt-4 flex items-baseline justify-between gap-4 border-t-2 border-gray-900 pt-3 text-base">
        <span>{L.total} <b>{n(doc.lineCount)} {L.items}</b></span>
        <span>{L.totalQty} <b>{n(doc.qty)}</b></span>
      </div>

      <div data-po="sign" data-po-break="" className="mt-8 flex h-24 w-56 flex-col rounded border border-gray-400 p-2 text-sm">
        <span>{L.sign}</span>
      </div>
    </div>
  );
}
