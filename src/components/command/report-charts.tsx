import { useMemo } from "react";
import { CalendarDays, ChartNoAxesColumnIncreasing, GitBranch } from "lucide-react";
import type { CommandRecord } from "@/lib/command-model";

type Count = { label: string; value: number };
const dateKey = (value: string) => value.slice(0, 10);
const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(value + "T00:00:00Z"),
  );

function counts(values: string[]) {
  const countByLabel = new Map<string, number>();
  for (const label of values) countByLabel.set(label, (countByLabel.get(label) ?? 0) + 1);
  return [...countByLabel]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}
function sourceLabel(source: string | null) {
  if (!source) return "Unspecified";
  if (/website/i.test(source)) return "Website";
  if (/whatsapp/i.test(source)) return "WhatsApp";
  if (/elevenlabs|vobiz|phone/i.test(source)) return "Phone";
  if (/facebook|instagram|zernio/i.test(source)) return "Social";
  if (/brevo|email/i.test(source)) return "Email";
  return source;
}

function Breakdown({ rows, empty, color }: { rows: Count[]; empty: string; color: string }) {
  const max = Math.max(1, ...rows.map(({ value }) => value));
  if (!rows.length) return <p className="py-8 text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="report-breakdown mt-5 space-y-3">
      {rows.map(({ label, value }) => (
        <li key={label}>
          <div className="mb-1.5 flex items-start justify-between gap-3 text-xs">
            <span className="min-w-0 break-words">{label}</span>
            <span className="font-semibold tabular-nums">{value.toLocaleString("en-IN")}</span>
          </div>
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full ${color}`}
              style={{ width: `${(100 * value) / max}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ReportCharts({ records }: { records: CommandRecord[] }) {
  const data = useMemo(() => {
    const leads = records.filter((row) => row.module === "leads");
    const byDay = new Map(
      counts(leads.map((row) => dateKey(row.created_at))).map(({ label, value }) => [label, value]),
    );
    const mostRecent = [...byDay.keys()].sort().at(-1);
    const latest = mostRecent ? Date.parse(mostRecent + "T00:00:00Z") : null;
    const days =
      latest === null
        ? []
        : Array.from({ length: 14 }, (_, index) => {
            const date = new Date(latest - (13 - index) * 86_400_000).toISOString().slice(0, 10);
            return { label: date, value: byDay.get(date) ?? 0 };
          });
    const channels = counts(leads.map((row) => sourceLabel(row.source)));
    const sources =
      channels.length <= 6
        ? channels
        : [
            ...channels.slice(0, 5),
            {
              label: "Other sources",
              value: channels.slice(5).reduce((sum, item) => sum + item.value, 0),
            },
          ];
    const stages = counts(
      records.filter((row) => row.module === "pipeline").map((row) => row.status),
    );
    return { days, sources, stages, leads: leads.length };
  }, [records]);
  const peak = Math.max(1, ...data.days.map(({ value }) => value));
  const first = data.days[0];
  const last = data.days.at(-1);

  return (
    <div className="mb-7 grid gap-4 xl:grid-cols-3">
      <figure className="panel report-trend p-5 sm:p-6 xl:col-span-2">
        <figcaption className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-semibold">
              <CalendarDays size={17} /> Enquiry trend
            </h2>
            {first && last && (
              <p className="mt-1 text-xs text-muted-foreground">
                {dateLabel(first.label)} – {dateLabel(last.label)} · UTC
              </p>
            )}
          </div>
          <p className="text-sm font-medium">
            {data.leads.toLocaleString("en-IN")} enquiries in the filtered period
          </p>
        </figcaption>
        {first && last ? (
          <div className="mt-5">
            <ul aria-label="Daily enquiry counts" className="flex gap-1.5 sm:gap-3">
              {data.days.map(({ label, value }) => (
                <li
                  key={label}
                  className="flex min-w-0 flex-1 flex-col justify-end"
                  title={`${dateLabel(label)}: ${value} enquiries`}
                >
                  <span className="sr-only">
                    {dateLabel(label)}, {value} enquiries
                  </span>
                  <span aria-hidden className="flex h-44 flex-col justify-end border-b">
                    {value > 0 && (
                      <>
                        <span className="mb-1 text-center text-[10px] font-medium tabular-nums">
                          {value}
                        </span>
                        <span
                          className="report-bar block rounded-t-md bg-primary/75"
                          style={{ height: `${Math.max(6, (value / peak) * 78)}%` }}
                        />
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <div aria-hidden className="mt-2 flex justify-between text-xs text-muted-foreground">
              <span>{dateLabel(first.label)}</span>
              <span>{dateLabel(last.label)}</span>
            </div>
          </div>
        ) : (
          <p className="py-8 text-sm text-muted-foreground">No enquiries match these filters.</p>
        )}
      </figure>
      <figure className="panel min-w-0 p-5 sm:p-6">
        <figcaption className="flex items-center gap-2 font-semibold">
          <ChartNoAxesColumnIncreasing size={17} /> Enquiries by source
        </figcaption>
        <Breakdown
          rows={data.sources}
          empty="No enquiry sources in the filtered records."
          color="bg-primary/75"
        />
      </figure>
      <figure className="panel min-w-0 p-5 sm:p-6 xl:col-span-3">
        <figcaption className="flex items-center gap-2 font-semibold">
          <GitBranch size={17} /> Opportunities by stage
        </figcaption>
        <Breakdown
          rows={data.stages}
          empty="No opportunities in the filtered records."
          color="bg-primary/75"
        />
      </figure>
    </div>
  );
}
