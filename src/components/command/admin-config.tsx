import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Save, RotateCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { saveConfiguration, configurationAction, type getAdminData } from "@/lib/admin.functions";
import { configuredStages } from "@/lib/admin-model";
import { text } from "@/lib/sales-model";
import { FlowSteps, Field, Tabs } from "./admin-common";
type Config = Awaited<ReturnType<typeof getAdminData>>["config"][number];
const businessFields: [string, string][] = [
  ["business_name", "Business name"],
  ["contact_phone", "Contact phone"],
  ["address", "Address"],
  ["website", "Website / storefront"],
  ["support_email", "Support email"],
  ["timezone", "Operating timezone"],
  ["business_hours", "Business hours"],
  ["currency", "Default currency"],
  ["languages", "Approved languages"],
  ["notification_recipients", "Notification recipients"],
  ["escalation_contacts", "Human escalation contacts"],
  ["consent_wording", "Customer-facing policy / consent wording"],
];
const touchFields: [string, string][] = [
  ["forms", "Enquiry forms / source labels / field mapping"],
  ["qualification_questions", "Required qualification questions"],
  ["products", "Relevant products/services"],
  ["chat_greeting", "Website-chat greeting"],
  ["chat_instructions", "Chat instructions"],
  ["handoff_destination", "Human handoff destination"],
];
const ruleFields: [string, string][] = [
  ["ideal_customer", "Ideal customer profile"],
  ["target_groups", "Target customer groups"],
  ["qualification_questions", "Qualification questions / thresholds"],
  ["routing", "Lead-routing rules"],
  ["assignment", "Assignment rules"],
  ["followup_timings", "Follow-up timings"],
  ["conversation_guidance", "Approved conversation guidance"],
  ["offer_conditions", "Offer conditions / validity"],
  ["discount_limits", "Pricing / discount approval limits"],
  ["human_intervention", "Human-intervention conditions"],
  ["appointment_rules", "Appointment rules"],
  ["dormant_days", "Dormant-customer definition (days)"],
  ["retention_rules", "Retention rules"],
  ["frequency_limit", "Contact-frequency limit"],
  ["quiet_hours", "Quiet hours"],
  ["stop_conditions", "Stop conditions"],
  ["stalled_days", "Stalled opportunity threshold (days)"],
];
export function ConfigurationView({
  module,
  configs,
  test,
  onRefresh,
}: {
  module: "settings" | "sales-rules";
  configs: Config[];
  test: boolean;
  onRefresh: () => void;
}) {
  const current =
    configs.find((c) => c.module === module && c.state === "Published") ??
    configs.find((c) => c.module === module);
  const payload =
    current?.payload && typeof current.payload === "object" && !Array.isArray(current.payload)
      ? current.payload
      : {};
  const [values, setValues] = useState<Record<string, unknown>>({
    ...payload,
    business_name: payload["business_name"] ?? "Korapala Pvt Ltd",
    timezone: payload["timezone"] ?? "Asia/Kolkata",
    currency: payload["currency"] ?? "INR",
  });
  const [stages, setStages] = useState(configuredStages(payload).join("\n"));
  const [reason, setReason] = useState("");
  const [selected, setSelected] = useState<Config | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [tab, setTab] = useState("Business");
  const [busy, setBusy] = useState(false);
  const save = useServerFn(saveConfiguration),
    action = useServerFn(configurationAction);
  const block = () => toast.info("You do not have permission to view this record.");
  const submit = async () => {
    if (test) {
      block();
      return;
    }
    setBusy(true);
    try {
      const row = await save({
        data: {
          module,
          title: module === "settings" ? "Business configuration" : "Sales configuration",
          payload:
            module === "sales-rules"
              ? {
                  ...values,
                  stages: stages
                    .split("\n")
                    .map((s) => s.trim())
                    .filter(Boolean),
                }
              : values,
          reason,
        },
      });
      setSelected(row);
      onRefresh();
      toast.success("Draft saved — not published.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };
  const run = async (a: "review" | "test" | "approve" | "publish") => {
    if (!selected || test) return;
    setBusy(true);
    try {
      await action({ data: { id: selected.id, action: a, mapping } });
      setSelected(null);
      onRefresh();
      toast.success(
        a === "publish" ? "Approved configuration published." : "Review step recorded.",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update.");
    } finally {
      setBusy(false);
    }
  };
  const state = selected?.state ?? "Draft";
  const steps = ["Save draft", "Review change", "Test sample cases", "Approval", "Publish"];
  const index = { Draft: 0, Reviewed: 2, Tested: 3, Approved: 4, Published: 4 }[state] ?? 0;
  return (
    <>
      {module === "sales-rules" && (
        <section className="panel mb-5 p-5" aria-labelledby="sales-rules-use">
          <h2 className="text-sm font-semibold" id="sales-rules-use">
            What these settings control
          </h2>
          <dl className="mt-3 grid gap-4 text-xs sm:grid-cols-3">
            <div>
              <dt className="font-semibold">Pipeline stages</dt>
              <dd className="mt-1 text-muted-foreground">
                Change how opportunities are grouped. Map existing opportunities when you rename or
                remove a stage.
              </dd>
            </div>
            <div>
              <dt className="font-semibold">Contact frequency</dt>
              <dd className="mt-1 text-muted-foreground">
                Follow-up eligibility checks use the published contact limit.
              </dd>
            </div>
            <div>
              <dt className="font-semibold">Stalled opportunities</dt>
              <dd className="mt-1 text-muted-foreground">
                The Sales Head Summary uses this threshold to flag opportunities for review.
              </dd>
            </div>
          </dl>
        </section>
      )}
      <FlowSteps steps={steps} current={index} />
      {module === "settings" && (
        <Tabs
          tabs={["Business", "Website & touchpoints", "Versions"]}
          active={tab}
          onChange={setTab}
        />
      )}
      <div className="grid gap-8 xl:grid-cols-[minmax(0,2fr)_minmax(240px,1fr)]">
        <div>
          {module === "sales-rules" && (
            <section className="mb-7 border-b pb-6">
              <Field
                label="Pipeline stages — one per line"
                type="textarea"
                value={stages}
                onChange={setStages}
              />
              <p className="mt-2 text-xs text-muted-foreground">
                Won / Lost outcomes remain unchanged. Existing records require an explicit
                destination for every renamed or removed stage.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {configuredStages(payload)
                  .filter((s) => !stages.split("\n").includes(s))
                  .map((s) => (
                    <label className="text-xs" key={s}>
                      {s} →
                      <select
                        className="form-input mt-2"
                        value={mapping[s] ?? ""}
                        onChange={(e) => setMapping({ ...mapping, [s]: e.target.value })}
                      >
                        <option value="">Select preserved meaning</option>
                        {stages
                          .split("\n")
                          .filter(Boolean)
                          .map((n) => (
                            <option key={n}>{n}</option>
                          ))}
                      </select>
                    </label>
                  ))}
              </div>
            </section>
          )}
          {tab !== "Versions" && (
            <div className="grid gap-5 sm:grid-cols-2">
              {(module === "sales-rules"
                ? ruleFields
                : tab === "Website & touchpoints"
                  ? touchFields
                  : businessFields
              ).map(([k, l]) => (
                <Field
                  key={k}
                  label={l}
                  value={text(values[k], "")}
                  type={
                    [
                      "consent_wording",
                      "address",
                      "forms",
                      "chat_instructions",
                      "qualification_questions",
                      "conversation_guidance",
                    ].includes(k)
                      ? "textarea"
                      : "text"
                  }
                  onChange={(v) => setValues({ ...values, [k]: v })}
                />
              ))}
            </div>
          )}
          {tab === "Website & touchpoints" && (
            <p className="mt-4 text-xs text-muted-foreground">
              Integration not connected., Connection test pending
            </p>
          )}
          {tab !== "Versions" && (
            <div className="mt-6 space-y-4">
              <Field label="Change reason" value={reason} onChange={setReason} />
              <Button disabled={busy || reason.trim().length < 3} onClick={() => void submit()}>
                <Save />
                Save draft
              </Button>
            </div>
          )}
        </div>
        <aside className="min-w-0 border-l pl-5">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck size={16} />
            Configuration versions
          </h2>
          {configs
            .filter((c) => c.module === module)
            .map((c) => (
              <div className="mb-4 border-b pb-4" key={c.id}>
                <Button
                  variant="link"
                  className="h-auto p-0 text-xs"
                  onClick={() => setSelected(c)}
                >
                  Version {c.version}, {c.state}
                </Button>
                <p className="mt-2 text-xs text-muted-foreground">
                  {c.reason ?? "Initial configuration"} ·{" "}
                  {new Date(c.updated_at).toLocaleString("en-IN")}
                </p>
                {c.state === "Archived" && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2 text-xs"
                    onClick={() => {
                      if (c.payload && typeof c.payload === "object" && !Array.isArray(c.payload)) {
                        setValues(c.payload);
                        setStages(configuredStages(c.payload).join("\n"));
                        setReason(`Rollback based on approved version ${c.version}`);
                      }
                    }}
                  >
                    <RotateCcw size={14} />
                    Use as rollback draft
                  </Button>
                )}
              </div>
            ))}
          {selected && (
            <div className="space-y-3">
              <p className="text-xs font-semibold">
                Selected version {selected.version}: {selected.state}
              </p>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all bg-muted p-3 text-xs">
                {JSON.stringify(selected.payload, null, 2)}
              </pre>
              {selected.test_results && <p className="text-xs">{text(selected.test_results)}</p>}
              {(["review", "test", "approve", "publish"] as const).map((a, i) => (
                <Button
                  key={a}
                  variant="outline"
                  className="w-full capitalize"
                  disabled={
                    busy || selected.state !== ["Draft", "Reviewed", "Tested", "Approved"][i]
                  }
                  onClick={() => void run(a)}
                >
                  {a}
                </Button>
              ))}
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
