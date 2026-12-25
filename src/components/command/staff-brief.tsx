import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { areas, type Area } from "@/lib/staff-brief";
import { approveDirectCall, readBrief } from "@/lib/staff-brief.functions";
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
/** Dedicated Internal Sales Head number: approve one Test lead status for the caller's own call. */
export function StaffCallApproval() {
  const [ref, setRef] = useState("");
  const [pairing, setPairing] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const approve = useServerFn(approveDirectCall);
  const ready = /^\d{8}$/.test(pairing) && ref.trim().length > 1;
  return (
    <form
      className="panel p-4 mb-5 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !ready) return;
        setBusy(true);
        setAnswer("");
        try {
          const r = await approve({ data: { reference: ref.trim(), pairing } });
          setAnswer(
            r.authorized
              ? "Approved once for this call. Ask the Sales Head for the status within 60 seconds."
              : "Not approved. Check the code, the Test lead reference and your two-step sign-in. No access granted.",
          );
        } catch {
          setAnswer("Approval unavailable. Check your session and try again.");
        } finally {
          setPairing("");
          setBusy(false);
        }
      }}
    >
      <h3 className="font-semibold">Approve one call</h3>
      <p className="text-sm">
        Test leads only. Call the Internal Sales Head number, then enter the eight digits it reads
        during your own call. One lead status is released once. Never enter a login code.
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          className="form-input"
          aria-label="Test lead reference"
          placeholder="Test lead reference"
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
          aria-label="Call pairing code"
          placeholder="Eight-digit call code"
          inputMode="numeric"
          autoComplete="off"
          pattern="[0-9]{8}"
          value={pairing}
          disabled={busy}
          required
          maxLength={8}
          onChange={(e) => {
            setPairing(e.target.value.replace(/\D/g, ""));
            setAnswer("");
          }}
        />
        <Button type="submit" disabled={busy || !ready}>
          {busy ? "Approving…" : "Approve one call"}
        </Button>
      </div>
      <p role="status" className="break-words">
        {answer}
      </p>
    </form>
  );
}
