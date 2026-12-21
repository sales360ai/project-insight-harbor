import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { areas, type Area } from "@/lib/staff-brief";
import { readBrief } from "@/lib/staff-brief.functions";
import { moduleNames } from "@/lib/command-model";
import { Button } from "@/components/ui/button";
export function StaffBrief() {
  const [area, setArea] = useState<Area>("leads");
  const [ref, setRef] = useState("");
  const [answer, setAnswer] = useState("");
  const [pairing, setPairing] = useState("");
  const [busy, setBusy] = useState(false);
  const query = useServerFn(readBrief);
  return (
    <form
      className="panel p-4 mb-5 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setAnswer("");
        try {
          const row = await query({
            data: { area, reference: ref.trim(), pairing: pairing || undefined },
          });
          if (pairing) {
            setPairing("");
            setAnswer(
              row?.authorized
                ? "Approved once for this call. Ask for Sales Head now."
                : "Phone access unavailable or code expired. No access granted.",
            );
            return;
          }
          setAnswer(
            row
              ? [
                  row.reference,
                  row.status,
                  row.approval && "Approval " + row.approval,
                  row.due && "Due " + new Date(row.due).toLocaleString(),
                  "Updated " + new Date(row.updated).toLocaleString(),
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "No accessible record for this reference.",
          );
        } catch {
          setAnswer("Lookup unavailable. Check your session and reference.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3 className="font-semibold">Sales Head · Staff lookup</h3>
      <p className="text-sm">
        Test records only. For a phone lookup, enter the eight digits Meera reads during your own
        call. Never enter a login code. An order status does not verify an invoice balance.
      </p>
      <div className="flex flex-wrap gap-2">
        <select
          disabled={busy}
          aria-label="Record type"
          className="form-input"
          value={area}
          onChange={(e) => {
            setArea(e.target.value as Area);
            setAnswer("");
          }}
        >
          {areas.map((a) => (
            <option key={a} value={a}>
              {moduleNames[a]}
            </option>
          ))}
        </select>
        <input
          className="form-input"
          aria-label="Exact record reference"
          placeholder="Exact record reference"
          value={ref}
          disabled={busy}
          required
          maxLength={100}
          onChange={(e) => {
            setRef(e.target.value);
            setAnswer("");
          }}
        />
        <input
          className="form-input"
          aria-label="Optional call pairing"
          placeholder="Call pairing (optional)"
          inputMode="numeric"
          pattern="[0-9]{8}"
          value={pairing}
          disabled={busy}
          maxLength={8}
          onChange={(e) => {
            setPairing(e.target.value);
            setAnswer("");
          }}
        />
        <Button type="submit" disabled={busy || !ref.trim()}>
          {busy ? "Checking…" : pairing ? "Allow this status once by phone" : "Check status"}
        </Button>
      </div>
      <p role="status" className="break-words">
        {answer}
      </p>
    </form>
  );
}
