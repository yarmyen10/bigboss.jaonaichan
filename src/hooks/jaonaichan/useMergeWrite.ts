import { useEffect, useRef, useState } from "react";
import type { MergeWriteResult, OrderDetailResponse } from "../../interfaces/order.jaonaichan";

interface Options {
  /** refusal codes that mean asking again would not help (the others — busy, a failed write — may be retried) */
  staleCodes: string[];
  /** what the dialog says when no readable answer came back */
  unknownMessage: string;
  onDone: (order: OrderDetailResponse) => void;
  /** a refusal or an unknown result: the drawer and the list must be read again */
  onStale: () => void;
}

// The state the confirm dialogs of a merge write share (UnmergeDialog, RefundDoneDialog): one request per press, a refusal shows the server's message,
// an answer that never came is "unknown" (not "failed"). `target` changes = a new dialog: start clean.
export function useMergeWrite(target: unknown, { staleCodes, unknownMessage, onDone, onStale }: Options) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);   // the answer is known (refused) or unknown: asking again would not help
  const sending = useRef(false);               // a second click before React redraws must not send a second request

  useEffect(() => { if (target) { setBusy(false); setError(""); setStale(false); sending.current = false; } }, [target]);

  const close = (onClose: () => void) => { if (!sending.current) onClose(); };

  const confirm = async (send: () => Promise<MergeWriteResult>) => {
    if (sending.current || stale) return;
    sending.current = true;
    setBusy(true);
    setError("");
    const res = await send();
    sending.current = false;
    setBusy(false);
    if (res.kind === "done") { onDone(res.order); return; }
    if (res.kind === "unknown") {
      setError(unknownMessage);
      setStale(true);
      onStale();
      return;
    }
    setError(res.message);
    if (staleCodes.includes(res.code)) { setStale(true); onStale(); }
  };

  return { busy, error, stale, close, confirm };
}
