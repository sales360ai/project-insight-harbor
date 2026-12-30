import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CommandShell } from "./shell";
import { useWorkspace } from "./workspace";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { getStaff, inviteStaff } from "@/lib/command.functions";
import { getStaffDirectory, staffAccessAction } from "@/lib/admin.functions";
import { roles, moduleNames } from "@/lib/command-model";
import { UserPlus, ShieldCheck, Check, Minus } from "lucide-react";
import { toast } from "sonner";
import { Field, Tabs } from "./admin-common";
import { checkHandoffVoiceRoutes, handoffAssignment, meeraFollowupMode, verifyStaffCallbackCall } from "@/lib/handoff-notifications.functions";

function CallbackFollowupMode() {
  const saveMode = useServerFn(meeraFollowupMode);
  const mode = useQuery({
    queryKey: ["meera-followup-mode"],
    queryFn: () => saveMode({ data: null }),
    retry: false,
  });
  const [automatic, setAutomatic] = useState<boolean>();
  const [saving, setSaving] = useState(false);
  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-semibold">WhatsApp follow-up after Meera’s callbacks</h3>
      <p className="text-sm text-muted-foreground">
        Manual mode leaves follow-up with staff. Automatic mode sends one reply after a completed
        callback when the customer explicitly asks for WhatsApp, has given messaging permission, and
        the WhatsApp conversation is still open.
      </p>
      {mode.isError && <p role="alert" className="text-sm text-destructive">{mode.error.message}</p>}
      <label className="block text-sm">
        Follow-up mode
        <select
          className="form-input mt-1"
          value={(automatic ?? mode.data) ? "automatic" : "manual"}
          disabled={mode.isPending || mode.isError || saving}
          onChange={(event) => setAutomatic(event.target.value === "automatic")}
        >
          <option value="manual">Manual</option>
          <option value="automatic">Automatic when the customer requests it</option>
        </select>
      </label>
      <Button
        type="button"
        variant="outline"
        disabled={automatic === undefined || automatic === mode.data || saving || mode.isError}
        onClick={async () => {
          if (automatic === undefined) return;
          setSaving(true);
          try {
            await saveMode({ data: automatic });
            await mode.refetch();
            setAutomatic(undefined);
            toast.success("Callback follow-up mode saved.");
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not save follow-up mode.");
          } finally {
            setSaving(false);
          }
        }}
      >
        Save follow-up mode
      </Button>
    </section>
  );
}

function HandoffAssignment({
  profiles,
}: {
  profiles: { id: string; full_name: string; active: boolean }[];
}) {
  const read = useServerFn(handoffAssignment);
  const current = useQuery({
    queryKey: ["handoff-assignment"],
    queryFn: () => read({ data: null }),
  });
  const [staff, setStaff] = useState<string>();
  const [phone, setPhone] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [testMessage, setTestMessage] = useState("");
  const [testingCall, setTestingCall] = useState(false);
  const verifyCall = useServerFn(verifyStaffCallbackCall);
  const runCallCheck = async (action: "call" | "status") => {
    setTestingCall(true);
    try {
      setTestMessage((await verifyCall({ data: action })).message);
    } catch (error) {
      setTestMessage(error instanceof Error ? error.message : "Could not check the staff callback.");
    } finally {
      setTestingCall(false);
    }
  };
  const checkVoice = useServerFn(checkHandoffVoiceRoutes);
  const voice = useQuery({ queryKey: ["handoff-voice-routes"], queryFn: () => checkVoice(), enabled: false, retry: false });
  return (
    <form
      className="panel my-5 max-w-2xl space-y-4 p-5"
      onSubmit={(event) => {
        event.preventDefault();
        setSaving(true);
        void read({
          data: {
            staffId: staff ?? current.data?.staffId ?? "",
            phone: phone ?? current.data?.phone ?? "",
          },
        })
          .then(async () => {
            toast.success("Callback and consultation assignment saved.");
            await current.refetch();
          })
          .catch((error) =>
            toast.error(error instanceof Error ? error.message : "Could not save the assignment."),
          )
          .finally(() => setSaving(false));
      }}
    >
      <h2 className="font-semibold">Callback and consultation assignment</h2>
      <p className="text-sm text-muted-foreground">
        New WhatsApp requests are assigned to this staff member. They appear in Tasks and
        Notifications. The phone number is the designated destination for an external alert.
      </p>
      {current.isError && (
        <p role="alert" className="text-sm text-destructive">
          Could not load the current assignment.
        </p>
      )}
      <label className="block text-sm">
        Staff member
        <select
          className="form-input mt-1"
          required
          value={staff ?? current.data?.staffId ?? ""}
          onChange={(event) => setStaff(event.target.value)}
        >
          <option value="">Choose a staff member</option>
          {profiles
            .filter((profile) => profile.active)
            .map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.full_name}
              </option>
            ))}
        </select>
      </label>
      <label className="block text-sm">
        Staff alert phone
        <input
          className="form-input mt-1"
          type="tel"
          required
          placeholder="+91…"
          value={phone ?? current.data?.phone ?? ""}
          onChange={(event) => setPhone(event.target.value)}
        />
      </label>
      <Button type="submit" disabled={saving || current.isPending}>
        Save assignment
      </Button>
      <Button type="button" variant="outline" className="ml-2" disabled={voice.isFetching}
        onClick={() => void voice.refetch()}>
        {voice.isFetching ? "Checking phone routes…" : "Check outbound phone routes"}
      </Button>
      {voice.data && (
        <div role="status" className="space-y-1 text-sm">
          <p>Internal Sales Advisor · {voice.data.advisor ?? "Outbound unavailable"}</p>
          <p>Meera · {voice.data.meera ?? "Outbound unavailable"}</p>
        </div>
      )}
      {voice.error && <p role="alert" className="text-sm text-destructive">{voice.error.message}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={testingCall}
          onClick={() => void runCallCheck("call")}>Place one test call to 0755</Button>
        <Button type="button" variant="ghost" disabled={testingCall}
          onClick={() => void runCallCheck("status")}>Check test call result</Button>
      </div>
      {testMessage && <p role="status" className="text-sm">{testMessage}</p>}
      <CallbackFollowupMode />
    </form>
  );
}
export function UsersPage() {
  const { workspace } = useWorkspace();
  const can = workspace?.permissions.some(
    (p) => p.module === "users" && p.actions.includes("configure"),
  );
  const [tab, setTab] = useState("Staff");
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<(typeof roles)[number]>("Sales/Operations User");
  const [busy, setBusy] = useState(false);
  const [change, setChange] = useState<{
    id: string;
    name: string;
    action: "role" | "scope" | "deactivate" | "revoke_invitation";
  } | null>(null);
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [replacement, setReplacement] = useState("");
  const read = useServerFn(getStaff),
    directory = useServerFn(getStaffDirectory),
    inviteFn = useServerFn(inviteStaff),
    access = useServerFn(staffAccessAction);
  const { data, refetch } = useQuery({
    queryKey: ["staff"],
    queryFn: () => read(),
    enabled: !!can,
  });
  const { data: users = [] } = useQuery({
    queryKey: ["staff-directory"],
    queryFn: () => directory(),
    enabled: !!can,
  });
  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await inviteFn({ data: { email, full_name: name, role, origin: window.location.origin } });
      setOpen(false);
      toast.success("Invitation sent.");
      await refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send invitation.");
    } finally {
      setBusy(false);
    }
  };
  const execute = async () => {
    if (!change) return;
    setBusy(true);
    try {
      await access({
        data: {
          id: change.id,
          action: change.action,
          value,
          reason,
          replacement: replacement || null,
        },
      });
      await refetch();
      setChange(null);
      toast.success("Access change recorded in Audit History.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not change access.");
    } finally {
      setBusy(false);
    }
  };
  const choose = (id: string, n: string, a: NonNullable<typeof change>["action"]) => {
    setChange({ id, name: n, action: a });
    setReason("");
    setReplacement("");
    setValue(a === "role" ? "Sales/Operations User" : a === "scope" ? "self" : "");
  };
  return (
    <CommandShell test={!workspace} records={workspace?.records ?? []}>
      <div className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <h1 className="command-title">Users & permissions</h1>
        {can && (
          <Button onClick={() => setOpen(true)}>
            <UserPlus />
            Invite staff
          </Button>
        )}
      </div>
      {!can ? (
        <div className="border-y py-16 text-center text-sm text-muted-foreground">
          You do not have permission to view this record.
        </div>
      ) : (
        <>
          <Tabs
            tabs={["Staff", "Invitations", "Permission matrix", "Handoff alerts"]}
            active={tab}
            onChange={setTab}
          />
          {tab === "Handoff alerts" ? (
            <HandoffAssignment profiles={data?.profiles ?? []} />
          ) : (
            <div className="overflow-auto">
              {tab === "Staff" ? (
                <table className="data-table">
                  <thead>
                    <tr>
                      {[
                        "Name / email",
                        "Role / scope",
                        "Invitation",
                        "Status",
                        "Last login",
                        "2FA",
                        "Actions",
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data?.profiles.map((p) => {
                      const r = data.roles.find((r) => r.user_id === p.id),
                        u = users.find((u) => u.id === p.id);
                      return (
                        <tr key={p.id}>
                          <td data-label="Name / email">
                            <strong>{p.full_name}</strong>
                            <p className="mt-1 text-muted-foreground">
                              {u?.email ?? "Not available"}
                            </p>
                          </td>
                          <td data-label="Role / scope">
                            {r?.role}, {r?.scope}
                          </td>
                          <td data-label="Invitation">
                            {data.invitations.find((i) => i.email === u?.email)?.accepted_at
                              ? "Accepted"
                              : "Not available"}
                          </td>
                          <td data-label="Status">{p.active ? "Active" : "Inactive"}</td>
                          <td data-label="Last login">
                            {u?.last_login
                              ? new Date(u.last_login).toLocaleString("en-IN")
                              : "Not available"}
                          </td>
                          <td data-label="2FA">{u?.two_factor ? "Verified" : "Not verified"}</td>
                          <td>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => choose(p.id, p.full_name, "role")}
                              >
                                Change role
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => choose(p.id, p.full_name, "scope")}
                              >
                                Access scope
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={!p.active || p.id === workspace?.profile.id}
                                onClick={() => choose(p.id, p.full_name, "deactivate")}
                              >
                                Reassign & end access
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : tab === "Invitations" ? (
                <table className="data-table">
                  <thead>
                    <tr>
                      {["Staff", "Work email", "Role", "Expires", "Status", "Action"].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data?.invitations.map((i) => (
                      <tr key={i.id}>
                        <td>{i.full_name}</td>
                        <td>{i.email}</td>
                        <td>{i.role}</td>
                        <td>{new Date(i.expires_at).toLocaleDateString()}</td>
                        <td>
                          {i.accepted_at
                            ? "Accepted"
                            : new Date(i.expires_at) < new Date()
                              ? "Expired"
                              : "Pending"}
                        </td>
                        <td>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!!i.accepted_at || new Date(i.expires_at) < new Date()}
                            onClick={() => choose(i.id, i.full_name, "revoke_invitation")}
                          >
                            Revoke invitation
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Role / module</th>
                      {[
                        "view",
                        "create",
                        "edit",
                        "assign",
                        "send",
                        "approve",
                        "export",
                        "configure",
                      ].map((a) => (
                        <th key={a}>{a}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data?.permissions.map((p) => (
                      <tr key={p.id}>
                        <td>
                          {p.role}
                          <p className="mt-1">{moduleNames[p.module]}</p>
                        </td>
                        {[
                          "view",
                          "create",
                          "edit",
                          "assign",
                          "send",
                          "approve",
                          "export",
                          "configure",
                        ].map((a) => (
                          <td data-label={a} key={a}>
                            {p.actions.includes(a) ? (
                              <Check size={14} className="text-primary" />
                            ) : (
                              <Minus size={12} />
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
          <p className="mt-5 flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck size={14} />
            Super Admin requires two-step verification. Historical work is never deleted on
            deactivation.
          </p>
        </>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Invite staff</DialogTitle>
          <DialogDescription>
            Invitation links expire after the configured invitation period.
          </DialogDescription>
          <form onSubmit={invite} className="space-y-4">
            <Field label="Full name" value={name} onChange={setName} />
            <Field label="Work email" type="email" value={email} onChange={setEmail} />
            <label className="block text-xs">
              Role
              <select
                className="form-input mt-2"
                value={role}
                onChange={(e) => setRole(e.target.value as typeof role)}
              >
                {roles.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <Button type="submit" disabled={busy || !name || !email}>
              <UserPlus />
              Send invitation
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!change}
        onOpenChange={(o) => {
          if (!o) setChange(null);
        }}
      >
        <DialogContent>
          <DialogTitle>{change?.name}, Access change</DialogTitle>
          <DialogDescription>
            Changes require a reason and are recorded in Audit History.
          </DialogDescription>
          {change?.action === "role" && (
            <select
              className="form-input"
              aria-label="New staff role"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            >
              {roles.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          )}
          {change?.action === "scope" && (
            <select
              className="form-input"
              aria-label="Record access scope"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            >
              <option value="self">Own records</option>
              <option value="team">Team records</option>
            </select>
          )}
          {change?.action === "deactivate" && (
            <>
              <label className="text-xs">
                Reassign open work to
                <select
                  className="form-input mt-2"
                  value={replacement}
                  onChange={(e) => setReplacement(e.target.value)}
                >
                  <option value="">Select active staff member</option>
                  {data?.profiles
                    .filter((p) => p.active && p.id !== change.id)
                    .map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.full_name}
                      </option>
                    ))}
                </select>
              </label>
              <p className="text-xs text-muted-foreground">
                Existing access ends through active-account permission checks. Historical work and
                audit trails stay intact.
              </p>
            </>
          )}
          <Field label="Reason" type="textarea" value={reason} onChange={setReason} />
          <Button disabled={busy || reason.trim().length < 3} onClick={() => void execute()}>
            Confirm access change
          </Button>
        </DialogContent>
      </Dialog>
    </CommandShell>
  );
}
