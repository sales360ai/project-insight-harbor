import { useRef, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Button } from "@/components/ui/button";
import { Check, ChevronRight } from "lucide-react";
export function FlowSteps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="workflow-steps mb-6 flex flex-wrap gap-x-2 gap-y-3 border-y py-4">
      {steps.map((s, i) => (
        <li
          key={s}
          className={`flex shrink-0 items-center gap-2 text-xs ${i === current ? "font-semibold text-primary" : "text-muted-foreground"}`}
        >
          <span className="grid size-6 place-items-center rounded-full border">
            {i < current ? <Check size={12} /> : i + 1}
          </span>
          {s}
          {i < steps.length - 1 && <ChevronRight size={12} />}
        </li>
      ))}
    </ol>
  );
}
export function VirtualList<T>({
  items,
  render,
  estimate = 116,
}: {
  items: T[];
  render: (item: T, index: number) => ReactNode;
  estimate?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({
    count: items.length,
    getScrollElement: () => ref.current,
    estimateSize: () => estimate,
    overscan: 6,
  });
  return (
    <div ref={ref} className="max-h-[640px] overflow-auto">
      <div style={{ height: v.getTotalSize(), position: "relative" }}>
        {v.getVirtualItems().map((row) => (
          <div
            key={row.key}
            data-index={row.index}
            ref={v.measureElement}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              transform: `translateY(${row.start}px)`,
            }}
          >
            {items[row.index] !== undefined ? render(items[row.index] as T, row.index) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
export function EmptyState() {
  return (
    <p className="border-y py-14 text-center text-sm text-muted-foreground">
      No enquiries match these filters.
    </p>
  );
}
export function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <label className="block min-w-0 text-xs font-medium">
      {label}
      {type === "textarea" ? (
        <textarea
          className="form-input mt-2 min-h-24"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          className="form-input mt-2"
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}
export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: readonly string[];
  active: string;
  onChange: (s: string) => void;
}) {
  return (
    <div className="mb-6 flex overflow-auto border-b">
      {tabs.map((t) => (
        <Button
          key={t}
          variant="ghost"
          className={`shrink-0 rounded-none border-b-2 text-xs ${active === t ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}
          onClick={() => onChange(t)}
        >
          {t}
        </Button>
      ))}
    </div>
  );
}
