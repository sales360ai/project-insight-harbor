import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Upload, ArrowRight, Check, FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import type { CommandRecord } from "@/lib/command-model";
import { validateImport, type ImportContact } from "@/lib/admin-model";
import { importContacts, type getAdminData } from "@/lib/admin.functions";
import { FlowSteps, Field, VirtualList } from "./admin-common";
export function ImportView({
  records,
  test,
  history,
  onRefresh,
}: {
  records: CommandRecord[];
  test: boolean;
  history: Awaited<ReturnType<typeof getAdminData>>["imports"];
  onRefresh: () => void;
}) {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState("");
  const [source, setSource] = useState("");
  const [raw, setRaw] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({
    name: "",
    email: "",
    phone: "",
    company: "",
  });
  const [excluded, setExcluded] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const importFn = useServerFn(importContacts);
  const headers = Object.keys(raw[0] ?? {});
  const rows = useMemo(
    () =>
      raw.map(
        (r) =>
          Object.fromEntries(
            Object.entries(mapping).map(([k, v]) => [k, String(r[v] ?? "")]),
          ) as ImportContact,
      ),
    [raw, mapping],
  );
  const checks = useMemo(() => validateImport(rows, records), [rows, records]);
  const selected = checks.filter((c) => !excluded.includes(c.index));
  const invalid = selected.some((c) => c.issues.length || c.duplicate);
  const upload = async (f: File) => {
    if (f.size > 10 * 1024 * 1024) {
      toast.error("Upload a file smaller than 10 MB.");
      return;
    }
    try {
      let data: Record<string, unknown>[] = [];
      if (f.name.toLowerCase().endsWith(".csv")) {
        const Papa = await import("papaparse");
        data = Papa.default.parse<Record<string, unknown>>(await f.text(), {
          header: true,
          skipEmptyLines: true,
        }).data;
      } else {
        const XLSX = await import("xlsx");
        const wb = XLSX.read(await f.arrayBuffer());
        const first = wb.SheetNames[0];
        if (!first) throw new Error("No worksheet found.");
        const sheet = wb.Sheets[first];
        if (!sheet) throw new Error("No worksheet found.");
        data = XLSX.utils.sheet_to_json(sheet);
      }
      if (!data.length || data.length > 500)
        throw new Error("Choose 1–500 rows per reviewed batch.");
      setRaw(data);
      setFile(f.name);
      const keys = Object.keys(data[0] ?? {});
      setMapping(
        Object.fromEntries(
          ["name", "email", "phone", "company"].map((k) => [
            k,
            keys.find((h) => h.toLowerCase().includes(k)) ?? "",
          ]),
        ),
      );
      setExcluded([]);
      setStep(1);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "File could not be read.");
    }
  };
  const confirm = async () => {
    if (test) {
      toast.info("You do not have permission to view this record.");
      return;
    }
    setBusy(true);
    try {
      const r = await importFn({ data: { file, source, rows: selected.map((c) => c.row) } });
      setResult(r.id ?? "Completed");
      setStep(6);
      onRefresh();
      toast.success("Reviewed contacts imported with Unknown channel consent.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <FlowSteps
        steps={[
          "Upload Excel/CSV",
          "Map fields",
          "Preview",
          "Validate",
          "Review duplicates",
          "Confirm import",
          "Review results",
        ]}
        current={step}
      />
      {step === 0 ? (
        <label className="flex min-h-48 cursor-pointer flex-col items-center justify-center border-2 border-dashed text-sm">
          <Upload className="mb-4 text-primary" />
          Excel / CSV · up to 500 rows
          <input
            className="mt-4 max-w-full text-xs"
            type="file"
            accept=".csv,.xlsx,.xls"
            aria-label="Upload import file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
            }}
          />
        </label>
      ) : (
        <>
          <div className="mb-5 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="font-semibold">{file}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {raw.length} total · {checks.filter((c) => !c.issues.length && !c.duplicate).length}{" "}
                valid · {checks.filter((c) => c.issues.length).length} invalid ·{" "}
                {checks.filter((c) => c.duplicate).length} potential duplicates
              </p>
            </div>
            <Field label="Original data source" value={source} onChange={setSource} />
          </div>
          {step === 1 && (
            <div className="mb-6 grid gap-4 sm:grid-cols-4">
              {Object.keys(mapping).map((k) => (
                <label key={k} className="text-xs capitalize">
                  {k}
                  <select
                    className="form-input mt-2"
                    value={mapping[k]}
                    onChange={(e) => setMapping({ ...mapping, [k]: e.target.value })}
                  >
                    <option value="">Not mapped</option>
                    {headers.map((h) => (
                      <option key={h}>{h}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
          {step < 6 ? (
            <>
              <VirtualList
                items={checks}
                render={(c) => (
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b py-4 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        Row {c.index + 1}: {c.row.name || "Missing name"}
                      </p>
                      <p className="mt-1 break-words text-muted-foreground">
                        {c.row.email} · {c.row.phone} · {c.row.company}
                      </p>
                      <p className="mt-2">
                        Consent: Unknown · {c.issues.join(", ") || "Contact fields valid"}
                        {c.duplicate && " · Potential duplicate — human review required"}
                      </p>
                    </div>
                    {step >= 4 && (
                      <label className="flex min-h-11 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={excluded.includes(c.index)}
                          onChange={(e) =>
                            setExcluded(
                              e.target.checked
                                ? [...excluded, c.index]
                                : excluded.filter((i) => i !== c.index),
                            )
                          }
                        />
                        Exclude
                      </label>
                    )}
                  </div>
                )}
              />
              <p className="my-5 text-xs text-muted-foreground">
                No automatic merging. Phone/email never implies outreach consent. Ambiguous matches
                must be excluded and reviewed separately.
              </p>
              <div className="flex gap-3">
                <Button variant="outline" onClick={() => setStep(Math.max(0, step - 1))}>
                  Back
                </Button>
                {step < 5 ? (
                  <Button
                    disabled={!mapping["name"] || !source.trim()}
                    onClick={() => setStep(step + 1)}
                  >
                    Continue
                    <ArrowRight />
                  </Button>
                ) : (
                  <Button
                    disabled={busy || invalid || !selected.length || !source.trim()}
                    onClick={() => void confirm()}
                  >
                    <Check />
                    Confirm {selected.length} reviewed rows
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Download error report"
                  title="Download error report"
                  onClick={() => {
                    const blob = new Blob(
                      [
                        JSON.stringify(
                          checks.filter((c) => c.issues.length || c.duplicate),
                          null,
                          2,
                        ),
                      ],
                      { type: "application/json" },
                    );
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = "import-review-errors.json";
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  <FileDown />
                </Button>
              </div>
            </>
          ) : (
            <p className="border-y py-8 text-sm">
              Import completed · {selected.length} created · 0 updated · Consent Unknown · {result}
            </p>
          )}
        </>
      )}
      <h2 className="mb-4 mt-10 text-sm font-semibold">Import history</h2>
      {history.map((h) => (
        <div className="border-b py-4 text-xs" key={h.id}>
          <strong>{h.file_name}</strong> · {h.source} · {h.status}
          <p className="mt-2 text-muted-foreground">
            {h.total_rows} total · {h.created_records} created · {h.updated_records} updated ·{" "}
            {new Date(h.created_at).toLocaleString("en-IN")}
          </p>
        </div>
      ))}
      {!history.length && (
        <p className="text-xs text-muted-foreground">No enquiries match these filters.</p>
      )}
      <h2 className="mb-3 mt-8 text-sm font-semibold">Archive / deletion review</h2>
      <p className="text-xs text-muted-foreground">
        Awaiting provider approval. · Retention policy approval required; historical records and
        audit trails are preserved.
      </p>
    </>
  );
}
