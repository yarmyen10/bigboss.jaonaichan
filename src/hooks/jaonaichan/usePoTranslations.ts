import { useCallback, useEffect, useMemo, useState } from "react";
import type { PoTranslation, PoTranslationInput } from "../../interfaces/purchase-order-export.jaonaichan";
import { getPoTranslations, savePoTranslations } from "../../services/jaonaichan";

const CHUNK = 300;   // the most the server takes in one call

/** The PO dictionary (Thai word → cn / en): loaded once, kept by hand, reused every round. `save` replaces it with what the server answers. */
export function usePoTranslations() {
  const [items, setItems] = useState<PoTranslation[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const res = await getPoTranslations();
      if (!Array.isArray(res?.items)) throw new Error("bad translations response");   // apiRequest does not throw on a 4xx / 5xx body
      setItems(res.items);
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      setLoadError(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const dict = useMemo(() => new Map((items ?? []).map(t => [t.th, t])), [items]);

  /** resolves to "" when saved, else the message to show; nothing changes on the page when it fails */
  const save = useCallback(async (rows: PoTranslationInput[]): Promise<string> => {
    try {
      let last: PoTranslation[] | null = null;
      for (let i = 0; i < rows.length; i += CHUNK) {
        const res = await savePoTranslations(rows.slice(i, i + CHUNK));
        if (!("items" in res) || !Array.isArray(res.items)) return ("message" in res && res.message) || "บันทึกคำแปลไม่สำเร็จ กรุณาลองใหม่";
        last = res.items;
      }
      if (last) setItems(last);
      return "";
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      return "บันทึกคำแปลไม่สำเร็จ กรุณาลองใหม่";
    }
  }, []);

  return { dict, loaded: items !== null, loadError, reload: load, save };
}
