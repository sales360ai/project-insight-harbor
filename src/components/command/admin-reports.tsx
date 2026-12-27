import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { FileDown, FileSpreadsheet, BookOpen, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CommandRecord } from "@/lib/command-model";
import {
  buildMetrics,
  salesHeadSummary,
  summaryPopulation,
  reportRows,
  reportCategories,
  defaultReportFilter,
  type ReportFilter,
} from "@/lib/admin-model";
import { detailsOf, text } from "@/lib/sales-model";
import { useServerFn } from "@tanstack/react-start";
import { logSensitiveExport } from "@/lib/admin.functions";
import { toast } from "sonner";
import { VirtualList, Tabs } from "./admin-common";
import { useWorkspace } from "./workspace";
import { isAggregateViewer } from "@/lib/reporting-viewer-model";
import { ReportingViewer } from "./reporting-viewer";
import { ReportCharts } from "./report-charts";
export function ReportsView({
  ...props
}: {
  records: CommandRecord[];
  test: boolean;
  dictionary?: boolean;
  stalledDays?: number;
}) {
  const { user, workspace } = useWorkspace();
  if (user && isAggregateViewer(workspace?.roles ?? [], props.test))
    return <ReportingViewer key={user.id} />;
  return <RecordReportsView {...props} />;
}
function RecordReportsView({
  records,
  test,
  dictionary = false,
  stalledDays = 14,
}: {
  records: CommandRecord[];
  test: boolean;
  dictionary?: boolean;
  stalledDays?: number;
}) {
  const [category, setCategory] = useState<string>(reportCategories[0]);
  const [filters, setFilters] = useState<ReportFilter>(defaultReportFilter);
  const [busy, setBusy] = useState(false);
  const auditExport = useServerFn(logSensitiveExport);
  const scopedRecords = useMemo(() => summaryPopulation(records, test), [records, test]);
  const rows = useMemo(() => reportRows(scopedRecords, filters), [scopedRecords, filters]);
  const metrics = useMemo(() => buildMetrics(rows, stalledDays), [rows, stalledDays]);
  const summary = useMemo(() => salesHeadSummary(rows, stalledDays), [rows, test, stalledDays]);
  const shown = dictionary ? metrics : metrics.filter((m) => m.category === category);
  const refreshed = rows
    .map((r) => r.updated_at)
    .sort()
    .at(-1);
  const values = (k: string) =>
    Array.from(
      new Set(
        scopedRecords
          .map((r) =>
            k === "source"
              ? r.source
              : k === "person"
                ? r.owner_name
                : k === "stage"
                  ? r.status
                  : String(detailsOf(r)["product_interest"] ?? ""),
          )
          .filter(Boolean),
      ),
    );
  const exportReport = async (format: "Excel" | "PDF") => {
    setBusy(true);
    try {
      if (!test)
        await auditExport({ data: { module: "reports", ids: rows.map((r) => r.id), format } });
      const data = shown.map((m) => ({
        Metric: m.name,
        Value: m.value,
        Calculation: m.calculation,
        Source: m.source,
        Owner: m.owner,
        Limitations: m.limitations,
        Period: `${filters.from || "All dates"} — ${filters.to || "Latest"}`,
        Refresh: refreshed ?? "Not available",
        Environment: test ? "Synthetic Test" : "Staff",
      }));
      if (format === "Excel") {
        const XLSX = await import("xlsx");
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(data), "Metrics");
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([filters]), "Filters");
        XLSX.writeFile(workbook, `Korapala-${dictionary ? "metric-dictionary" : category}.xlsx`);
      } else {
        const { jsPDF } = await import("jspdf");
        const doc = new jsPDF();
        doc.setFontSize(16);
        doc.text(`Korapala, ${dictionary ? "Metric Dictionary" : category}`, 14, 20);
        doc.setFontSize(9);
        doc.text(
          `${test ? "Synthetic Test data" : "Permission-scoped report"}, ${filters.from || "All dates"} to ${filters.to || "Latest"}`,
          14,
          28,
        );
        let y = 40;
        for (const m of shown) {
          const lines = doc.splitTextToSize(
            `${m.name}: ${m.value}\nCalculation: ${m.calculation}\nSource: ${m.source}, Owner: ${m.owner}\nLimitations: ${m.limitations}`,
            180,
          );
          if (y + lines.length * 5 > 280) {
            doc.addPage();
            y = 20;
          }
          doc.text(lines, 14, y);
          y += lines.length * 5 + 8;
        }
        doc.save(`Korapala-${category}.pdf`);
      }
      toast.success("Report exported.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="mb-5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:flex sm:justify-between">
        <div className="min-w-0 text-xs text-muted-foreground">
          {rows.length} permitted records, Last refresh{" "}
          {refreshed ? new Date(refreshed).toLocaleString("en-IN") : "Not available"}
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            variant="outline"
            size="icon"
            title="Export Excel"
            aria-label="Export Excel"
            disabled={busy}
            onClick={() => void exportReport("Excel")}
          >
            <FileSpreadsheet size={16} />
          </Button>
          <Button
            variant="outline"
            size="icon"
            title="Export PDF"
            aria-label="Export PDF"
            disabled={busy}
            onClick={() => void exportReport("PDF")}
          >
            <FileDown size={16} />
          </Button>
        </div>
      </div>
      <div className="report-filters mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
        <label className="text-xs">
          From
          <input
            aria-label="Report from date"
            className="form-input mt-1"
            type="date"
            value={filters.from}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
          />
        </label>
        <label className="text-xs">
          To
          <input
            aria-label="Report to date"
            className="form-input mt-1"
            type="date"
            value={filters.to}
            onChange={(e) => setFilters({ ...filters, to: e.target.value })}
          />
        </label>
        {(["source", "product", "person", "stage", "segment"] as const).map((k) => (
          <label key={k} className="text-xs capitalize">
            {k}
            <select
              aria-label={`Report ${k}`}
              className="form-input mt-1"
              value={filters[k]}
              onChange={(e) => setFilters({ ...filters, [k]: e.target.value })}
            >
              <option>All</option>
              {(k === "segment" ? ["Previous purchasers", "Qualified leads"] : values(k)).map(
                (v) => (
                  <option key={v}>{v}</option>
                ),
              )}
            </select>
          </label>
        ))}
      </div>
      {!dictionary && (
        <>
          <div className="mb-4 flex justify-end">
            <Button asChild variant="link" className="text-xs">
              <Link to="/modules/reports/dictionary">
                <BookOpen />
                Metric Dictionary
                <ArrowUpRight size={14} />
              </Link>
            </Button>
          </div>
          <ReportCharts records={rows} />
          <section className="panel mb-8 p-5" aria-labelledby="sales-head-summary">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 id="sales-head-summary" className="text-sm font-semibold">
                Sales Head Summary{test ? ", Sample preview" : ""}
              </h2>
              <p className="text-xs text-muted-foreground">As of {summary.asOf}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {(
                [
                  ["Open opportunities", summary.openOpportunities],
                  ["Overdue open tasks", summary.overdueTasks],
                  ["Awaiting approval", summary.awaitingApproval],
                  ["Unscheduled open tasks", summary.unscheduledTasks],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="mt-1 text-2xl font-semibold">{value.toLocaleString("en-IN")}</p>
                </div>
              ))}
            </div>
            <h3 className="mb-2 mt-5 text-xs font-semibold">Priority actions</h3>
            {summary.actions.length ? (
              <ul>
                {summary.actions.map((a) => (
                  <li key={`${a.reason}-${a.reference}`}>
                    <Link
                      to="/modules/$module"
                      params={{ module: a.module }}
                      search={{ q: a.reference }}
                      className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b py-3 text-xs"
                    >
                      <span className="min-w-0 break-words">
                        {a.reason}, <span className="text-primary">{a.reference}</span>
                      </span>
                      <span className="text-muted-foreground">
                        {a.owner}
                        <ArrowUpRight className="ml-2 inline" size={12} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-3 text-xs text-muted-foreground">
                No overdue tasks, waiting approvals or stalled opportunities in this view.
              </p>
            )}
          </section>
          <Tabs tabs={reportCategories} active={category} onChange={setCategory} />
          <div className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {shown.map((m) => (
              <article className="panel p-5" key={m.name}>
                <h2 className="text-xs text-muted-foreground">{m.name}</h2>
                <p
                  className={`mt-4 font-semibold ${typeof m.value === "number" ? "text-2xl" : "text-sm"}`}
                >
                  {typeof m.value === "number" ? m.value.toLocaleString("en-IN") : m.value}
                </p>
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  {m.calculation}
                </p>
              </article>
            ))}
          </div>
        </>
      )}
      {dictionary ? (
        <VirtualList
          items={shown}
          estimate={190}
          render={(m) => (
            <article className="grid gap-4 border-b py-5 sm:grid-cols-[1fr_2fr]">
              <div>
                <h2 className="font-semibold">{m.name}</h2>
                <p className="mt-1 text-xs text-primary">{m.category}</p>
                <p className="mt-3 text-sm">{text(m.value)}</p>
              </div>
              <dl className="grid gap-2 text-xs">
                <div>
                  <dt className="text-muted-foreground">Meaning / calculation</dt>
                  <dd>
                    {m.meaning}, {m.calculation}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Source / responsible owner</dt>
                  <dd>
                    {m.source}, {m.owner}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Period / last refresh</dt>
                  <dd>
                    {filters.from || "All dates"} — {filters.to || "Latest"} ·{" "}
                    {refreshed ?? "Not available"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Known limitations</dt>
                  <dd>{m.limitations}</dd>
                </div>
              </dl>
            </article>
          )}
        />
      ) : (
        <>
          <h2 className="mb-3 text-sm font-semibold">Supporting records</h2>
          <VirtualList
            items={rows}
            estimate={70}
            render={(r) => (
              <Link
                to="/modules/$module"
                params={{ module: r.module }}
                search={{ q: r.reference }}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b py-4 text-xs"
              >
                <div className="min-w-0">
                  <span className="text-primary">{r.reference}</span>
                  <p className="mt-1 truncate">
                    {r.title}, {r.owner_name}
                  </p>
                </div>
                <span>
                  {r.status}
                  <ArrowUpRight className="ml-2 inline" size={12} />
                </span>
              </Link>
            )}
          />
        </>
      )}
    </>
  );
}
