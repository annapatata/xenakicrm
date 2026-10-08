"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { buttonClass, inputClass, secondaryButtonClass } from "@/components/ui";
import { sendCampaignBatch } from "../actions";

// Sends the next N waiting recipients a few at a time, with progress and a stop button.
// Closing the page stops after the current few; the rest stay waiting.
export function CampaignSender({
  campaignId,
  pending,
  remaining,
  disabledReason,
}: {
  campaignId: string;
  pending: number;
  // Still allowed in the last 24 hours
  remaining: number;
  disabledReason: string | null;
}) {
  const router = useRouter();
  const max = Math.min(pending, remaining);
  const [count, setCount] = useState(String(max));
  const [progress, setProgress] = useState<{ target: number; sent: number; failed: number; skipped: number } | null>(null);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<{ error?: string; ok?: string } | null>(null);
  const stop = useRef(false);
  const [stopping, setStopping] = useState(false);

  async function run() {
    const target = Math.min(Number(count) || 0, max);
    if (target <= 0) return;
    if (!window.confirm(`Αποστολή σε ${target} παραλήπτες τώρα;`)) return;
    stop.current = false;
    setStopping(false);
    setRunning(true);
    setMessage(null);
    const p = { target, sent: 0, failed: 0, skipped: 0 };
    setProgress({ ...p });
    try {
      while (!stop.current) {
        const done = p.sent + p.failed + p.skipped;
        if (done >= target) break;
        const r = await sendCampaignBatch(campaignId, target - done);
        p.sent += r.sent;
        p.failed += r.failed;
        p.skipped += r.skipped;
        setProgress({ ...p });
        if (r.error) {
          setMessage({ error: r.error });
          break;
        }
        // Nothing left to send, or the daily limit was reached
        if (r.sent + r.failed + r.skipped === 0 || r.pending === 0 || r.remaining === 0) break;
      }
    } catch {
      setMessage({ error: "Η αποστολή διακόπηκε (σφάλμα σύνδεσης). Όσα στάλθηκαν έχουν καταγραφεί· δοκιμάστε ξανά." });
    }
    setRunning(false);
    setMessage((m) => m ?? { ok: `Ολοκληρώθηκε: στάλθηκαν ${p.sent}${p.failed ? `, απέτυχαν ${p.failed}` : ""}${p.skipped ? `, παραλείφθηκαν ${p.skipped}` : ""}.` });
    router.refresh();
  }

  const done = progress ? progress.sent + progress.failed + progress.skipped : 0;

  return (
    <div className="space-y-3">
      {disabledReason ? (
        <p className="text-sm text-amber-800">{disabledReason}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            Αποστολή σε
            <input
              type="number"
              min={1}
              max={max}
              value={count}
              onChange={(e) => setCount(e.target.value)}
              disabled={running}
              className={`${inputClass} w-24`}
            />
            παραλήπτες
          </label>
          {running ? (
            <button type="button" className={secondaryButtonClass} onClick={() => {
                stop.current = true;
                setStopping(true);
              }}>
              Διακοπή
            </button>
          ) : (
            <button type="button" className={buttonClass} disabled={max === 0} onClick={run}>
              Αποστολή
            </button>
          )}
          <span className="text-xs text-stone-500">μέγιστο σήμερα: {max}</span>
        </div>
      )}
      {progress && (
        <div className="max-w-md space-y-1">
          <div className="h-2 w-full rounded bg-stone-100">
            <div className="h-2 rounded bg-emerald-500 transition-all" style={{ width: `${(done / progress.target) * 100}%` }} />
          </div>
          <p className="text-xs text-stone-600">
            {done} / {progress.target}
            {running && (stopping ? " · σταματάει..." : " · αποστολή...")}
          </p>
        </div>
      )}
      {message?.error && <p className="text-sm text-red-700">{message.error}</p>}
      {message?.ok && !running && <p className="text-sm text-emerald-700">{message.ok}</p>}
    </div>
  );
}
