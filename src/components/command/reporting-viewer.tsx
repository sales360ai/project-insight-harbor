import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileDown, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getReportingViewerTest } from "@/lib/reporting-viewer.functions";
import { aggregateDisplayRows, viewerRangeSchema, type ViewerRange } from "@/lib/reporting-viewer-model";
import { logSensitiveExport } from "@/lib/admin.functions";
import { useWorkspace } from "./workspace";
import { toast } from "sonner";

export function ReportingViewer() {
  const { user, workspace } = useWorkspace();
  const fetchReport = useServerFn(getReportingViewerTest);
  const auditExport = useServerFn(logSensitiveExport);
  const [range, setRange] = useState<ViewerRange>({ from: null, to: null });
  const [selected, setSelected] = useState<ViewerRange>(range);
  const [validation, setValidation] = useState("");
  const [busy, setBusy] = useState(false);
  const report = useQuery({
    queryKey: ["reporting-viewer-test", user?.id, selected],
    queryFn: () => fetchReport({ data: selected }),
    enabled: !!user,
    retry: false,
  });
  const rows = useMemo(() => report.data ? aggregateDisplayRows(report.data) : [], [report.data]);
  const matches = range.from === selected.from && range.to === selected.to;
  const canExport = workspace?.permissions.some((p) => p.module === "reports" && p.actions.includes("export"));
  const ready = matches && report.isSuccess && !report.isFetching && !!user;
  const apply = (next: ViewerRange) => {
    const parsed = viewerRangeSchema.safeParse(next);
    if (!parsed.success) { setValidation(parsed.error.issues[0]?.message ?? "Check the date range."); return; }
    setValidation("");
    setRange(next);
    setSelected(next);
    if (next.from === selected.from && next.to === selected.to) void report.refetch();
  };
  const exportReport = async (format: "Excel" | "PDF") => {
    if (!ready || !canExport || !report.data) return;
    setBusy(true);
    try {
      await auditExport({ data: { module: "reports", ids: [], format } });
      if (format === "Excel") {
        const XLSX = await import("xlsx");
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), "Test summary");
        XLSX.writeFile(workbook, "Korapala-Test-summary.xlsx");
      } else {
        const { jsPDF } = await import("jspdf");
        const doc = new jsPDF();
        doc.setFontSize(16);
        doc.text("Korapala, Test reporting summary", 14, 20);
        doc.setFontSize(10);
        doc.text(doc.splitTextToSize(`Test | ${report.data.from ?? "All dates"} to ${report.data.to ?? "Latest"}\nIST inclusive, record creation dates\nAs of: ${report.data.as_of}`, 180), 14, 30);
        let y = 55;
        for (const row of rows) {
          if (y > 275) { doc.addPage(); y = 20; }
          doc.text(`${row.Metric}: ${row.Value}`, 14, y);
          y += 10;
        }
        doc.save("Korapala-Test-summary.pdf");
      }
      toast.success("Report exported.");
    } catch { toast.error("Report export failed. Please try again."); }
    finally { setBusy(false); }
  };
  return <>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-sm font-semibold">Test reporting summary</h2>
        <p className="mt-1 text-xs text-muted-foreground">IST inclusive, record creation dates</p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="icon" title="Export Excel" aria-label="Export Excel" disabled={!ready || !canExport || busy} onClick={() => void exportReport("Excel")}><FileSpreadsheet size={16} /></Button>
        <Button variant="outline" size="icon" title="Export PDF" aria-label="Export PDF" disabled={!ready || !canExport || busy} onClick={() => void exportReport("PDF")}><FileDown size={16} /></Button>
      </div>
    </div>
    <div className="report-filters mb-5 flex flex-wrap items-end gap-3">
      <label className="text-xs">From<input aria-label="Report from date" type="date" className="form-input mt-1" value={range.from ?? ""} onChange={(e) => setRange({ ...range, from: e.target.value || null })} /></label>
      <label className="text-xs">To<input aria-label="Report to date" type="date" className="form-input mt-1" value={range.to ?? ""} onChange={(e) => setRange({ ...range, to: e.target.value || null })} /></label>
      <Button variant="outline" onClick={() => apply({ from: null, to: null })}>Clear</Button>
      <Button onClick={() => apply(range)}>Apply</Button>
    </div>
    {validation && <p role="alert" className="mb-4 text-sm text-destructive">{validation}</p>}
    {report.isFetching ? <p role="status" className="text-sm text-muted-foreground">Loading Test summary…</p>
      : report.isError ? <p role="alert" className="text-sm text-destructive">Reporting summary unavailable. Please try again.</p>
      : report.data && <>
        <p className="mb-4 text-xs text-muted-foreground">Test, {report.data.from ?? "All dates"} to {report.data.to ?? "Latest"}, As of {new Date(report.data.as_of).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST{!matches ? ", Apply the selected dates to refresh" : ""}</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{rows.map((row) => <article className="panel report-stat min-w-0 p-5" key={row.Metric}>
          <h3 className="text-xs text-muted-foreground">{row.Metric}</h3><p className="mt-4 break-words text-2xl font-semibold">{row.Value}</p>
        </article>)}</div>
      </>}
  </>;
}