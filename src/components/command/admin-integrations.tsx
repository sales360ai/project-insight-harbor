import { useState } from "react";
import { ExternalLink, Plug, ShieldCheck, Pause, RefreshCw, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { integrationCatalog } from "@/lib/admin-model";
import { Field, Tabs } from "./admin-common";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { saveConfiguration, type getAdminData } from "@/lib/admin.functions";
import type { CommandRecord } from "@/lib/command-model";
import { detailsOf } from "@/lib/sales-model";
import { isLiveWhatsApp } from "@/lib/whatsapp-inbox-model";
export function IntegrationsView({
  test,
  configs,
  onRefresh,
  records,
}: {
  test: boolean;
  configs: Awaited<ReturnType<typeof getAdminData>>["config"];
  onRefresh: () => void;
  records: CommandRecord[];
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState("Connection");
  const [values, setValues] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const save = useServerFn(saveConfiguration);
  const item = integrationCatalog.find((i) => i[0] === selected);
  const providerName = (id: string, name: string) => (id === "rumik" ? "ElevenLabs" : name);
  const selectedName = item ? providerName(item[0], item[1]) : undefined;
  const staff = test ? [] : records.filter((row) => !row.is_demo);
  const evidence: Record<string, { records: CommandRecord[]; state: string; flow: string }> = {
    whatsapp: {
      records: staff.filter((row) => row.module === "inbox" && isLiveWhatsApp(row)),
      state: "Live messages recorded",
      flow: "Verified inbound messages and staff replies in Unified Inbox",
    },
    forms: {
      records: staff.filter(
        (row) => row.module === "leads" && /^Website — /.test(row.source ?? ""),
      ),
      state: "Website intake recorded",
      flow: "Website enquiry capture and staff review",
    },
    chat: {
      records: staff.filter(
        (row) => row.module === "inbox" && detailsOf(row)["channel"] === "Website chat",
      ),
      state: "Website chat recorded",
      flow: "Website chat conversations in Unified Inbox",
    },
    email: {
      records: staff.filter(
        (row) => row.module === "inbox" && detailsOf(row)["channel"] === "Email",
      ),
      state: "Email conversations recorded",
      flow: "Inbound email history in Unified Inbox",
    },
    rumik: {
      records: staff.filter(
        (row) =>
          row.module === "calls" &&
          row.source === "ElevenLabs" &&
          detailsOf(row)["provider"] === "ElevenLabs",
      ),
      state: "ElevenLabs calls recorded",
      flow: "Provider call records in Calls & Sales Mentor",
    },
    n8n: {
      records: staff.filter(
        (row) => row.module === "leads" && detailsOf(row)["analysis_state"] === "completed",
      ),
      state: "Analysed enquiries recorded",
      flow: "Enquiry qualification results. Check individual workflow runs in n8n.",
    },
  };
  const notify = () => toast.info("Integration not connected.");
  const persist = async () => {
    if (test) {
      toast.info("You do not have permission to view this record.");
      return;
    }
    try {
      await save({
        data: {
          module: "integrations",
          title: selectedName ?? "Connection settings",
          payload: { provider: selected, ...values, status: "Not Connected" },
          reason,
        },
      });
      onRefresh();
      toast.success("Draft saved — not published.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
    }
  };
  return (
    <>
      <div className="mb-6 flex items-center gap-2 border-y py-4 text-xs text-muted-foreground">
        <ShieldCheck size={15} />
        Credentials stay in encrypted project secrets; saved configuration does not establish a
        provider connection.
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {integrationCatalog.map(([id, name, purpose]) => {
          const observed = evidence[id];
          const hasEvidence = Boolean(observed?.records.length);
          const last = observed?.records.reduce(
            (latest, record) => (record.updated_at > latest ? record.updated_at : latest),
            "",
          );
          return (
            <article key={id} className="panel p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <Plug size={20} className="shrink-0 text-primary" />
                <span className="status-badge">
                  {hasEvidence
                    ? observed!.state
                    : id === "sms"
                      ? "Not Selected"
                      : id === "supabase"
                        ? "Connected"
                        : "No provider check"}
                </span>
              </div>
              <h2 className="text-sm font-semibold">{providerName(id, name)}</h2>
              <p className="mt-2 min-h-8 text-xs text-muted-foreground">{purpose}</p>
              <dl className="mt-5 space-y-2 text-xs">
                <div className="flex justify-between gap-3">
                  <dt>Account / project</dt>
                  <dd>
                    {id === "supabase"
                      ? "AI Commerce Command Centre"
                      : hasEvidence
                        ? "See operational records"
                        : "Not verified"}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt>Owner / environment</dt>
                  <dd>Super Admin, Test</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Number / sender / mailbox</dt>
                  <dd className="mt-1">Not configured</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Permitted flow</dt>
                  <dd className="mt-1">
                    {hasEvidence
                      ? observed!.flow
                      : id === "supabase"
                        ? "Permission-scoped application records"
                        : "Awaiting approval"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Last successful check / sync</dt>
                  <dd className="mt-1">
                    {hasEvidence && last
                      ? `${observed!.records.length} scoped records · latest updated ${new Date(last).toLocaleString("en-IN")}`
                      : id === "supabase"
                        ? "Application records read successfully"
                        : "Not available"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Latest error / required next action</dt>
                  <dd className="mt-1">
                    {hasEvidence
                      ? "Open the linked operational records to verify the latest result."
                      : id === "supabase"
                        ? "No reported read error, review backup policy"
                        : id === "crm"
                          ? "Optional, off by default"
                          : id === "sms"
                            ? "Select provider and implement connection"
                            : "Integration not connected."}
                  </dd>
                </div>
              </dl>
              <Button
                variant="outline"
                className="mt-5 w-full text-xs"
                onClick={() => {
                  setSelected(id);
                  setTab("Connection");
                  setValues({});
                }}
              >
                Connection details
              </Button>
            </article>
          );
        })}
      </div>
      <Dialog
        open={!!selected}
        onOpenChange={(o) => {
          if (!o) setSelected(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-auto">
          <DialogTitle>{selectedName}</DialogTitle>
          <DialogDescription>Non-secret connection settings, Test environment</DialogDescription>
          <Tabs
            tabs={[
              "Connection",
              ...(selected === "smtp"
                ? ["Email-server settings"]
                : selected === "sms"
                  ? ["SMS-server settings"]
                  : []),
              "History",
            ]}
            active={tab}
            onChange={setTab}
          />
          {tab === "History" ? (
            <div>
              {configs
                .filter(
                  (c) =>
                    c.module === "integrations" &&
                    (c.title === selectedName || c.title === item?.[1]),
                )
                .map((c) => (
                  <p className="border-b py-3 text-xs" key={c.id}>
                    Version {c.version}, {c.state}, {c.reason} ·{" "}
                    {new Date(c.updated_at).toLocaleString("en-IN")}
                  </p>
                ))}
              <p className="mt-4 text-xs text-muted-foreground">
                No provider-confirmed connection events available.
              </p>
            </div>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                {(tab === "Email-server settings"
                  ? [
                      "SMTP host",
                      "Port",
                      "Encryption",
                      "Username",
                      "Sender name",
                      "Sender email",
                      "Reply-to",
                      "Test recipient",
                    ]
                  : tab === "SMS-server settings"
                    ? [
                        "Provider",
                        "Connection address",
                        "Sender identity",
                        "Template references",
                        "Delivery-event connection",
                        "Reply support",
                      ]
                    : [
                        "Responsible owner",
                        "Connected account / project",
                        "Permitted data flow",
                        "Sender / number / mailbox",
                      ]
                ).map((l) => (
                  <Field
                    key={l}
                    label={l}
                    value={values[l] ?? ""}
                    onChange={(v) => setValues({ ...values, [l]: v })}
                  />
                ))}
              </div>
              <div className="mt-5 border-y py-4 text-xs">
                <KeyRound className="mr-2 inline" size={14} />
                Password / API credential: masked and not exposed. Replace using Project Settings →
                Secrets after the provider connection is implemented.
              </div>
              <Field label="Change reason" value={reason} onChange={setReason} />
              <div className="mt-5 flex flex-wrap gap-2">
                <Button disabled={reason.trim().length < 3} onClick={() => void persist()}>
                  Save configuration draft
                </Button>
                <Button variant="outline" onClick={notify}>
                  <RefreshCw />
                  Test connection
                </Button>
                <Button variant="outline" disabled>
                  Activate after test
                </Button>
                <Button variant="outline" onClick={notify}>
                  <Pause />
                  Pause
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Disconnect this integration? Historical records will be preserved.",
                      )
                    )
                      notify();
                  }}
                >
                  Disconnect
                </Button>
                {tab === "Email-server settings" && (
                  <Button variant="outline" onClick={notify}>
                    Send test email
                  </Button>
                )}
              </div>
              <p className="mt-4 text-xs text-muted-foreground">
                Integration not connected. No test email, message, or call will be sent.
              </p>
              {["supabase", "openai", "whatsapp", "n8n"].includes(selected ?? "") && (
                <Button asChild variant="link" className="mt-2 text-xs">
                  <a
                    href={
                      selected === "supabase"
                        ? "https://supabase.com/dashboard/project/ekaojnbtkondqyhdclwt"
                        : selected === "openai"
                          ? "https://platform.openai.com/usage"
                          : selected === "whatsapp"
                            ? "https://business.facebook.com/"
                            : selected === "n8n"
                              ? "https://n8n.io/"
                              : "https://wordpress.org/"
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    Provider portal
                    <ExternalLink size={12} />
                  </a>
                </Button>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

