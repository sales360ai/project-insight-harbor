import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { approvePilotVoice, pilotSignInLink } from "@/lib/staff-pilot.functions";
import { Button } from "@/components/ui/button";

type Step = "loading" | "email" | "mfa" | "approve";

export function StaffPilot() {
  const [step, setStep] = useState<Step>("loading");
  const [email, setEmail] = useState("");
  const [qr, setQr] = useState("");
  const [factorId, setFactorId] = useState("");
  const [code, setCode] = useState("");
  const [pairing, setPairing] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const sendLink = useServerFn(pilotSignInLink);
  const approve = useServerFn(approvePilotVoice);

  useEffect(() => {
    const check = async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) return setStep("email");
      const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      setStep(level.data?.currentLevel === "aal2" ? "approve" : "mfa");
    };
    void check();
    const sub = supabase.auth.onAuthStateChange(() => void check());
    return () => sub.data.subscription.unsubscribe();
  }, []);

  const act = async (work: () => Promise<void>, failed: string) => {
    if (busy) return;
    setBusy(true);
    setNote("");
    try {
      await work();
    } catch {
      setNote(failed);
    } finally {
      setBusy(false);
    }
  };
  const startMfa = () =>
    act(async () => {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const verified = factors?.totp.find((f) => f.status === "verified");
      if (verified) return setFactorId(verified.id);
      for (const f of factors?.all.filter((f) => f.status === "unverified") ?? [])
        await supabase.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Staff voice pilot",
      });
      if (error || !data) throw error;
      setQr(data.totp.qr_code);
      setFactorId(data.id);
    }, "Two-step verification could not be started. Try again.");

  return (
    <main className="mx-auto max-w-[520px] px-6 py-16">
      <p className="mb-2 text-xs font-semibold text-primary">Test only · Staff voice pilot</p>
      <h1 className="text-2xl font-bold">Pilot enrolment</h1>
      <p className="mb-6 mt-3 text-sm leading-6 text-muted-foreground">
        This page is for the one enrolled pilot address. It gives no access to the Command Centre or
        to customer records. An approval releases a fixed synthetic Test status once, for one call.
      </p>
      {step === "loading" && <p className="text-sm">Checking your session…</p>}
      {step === "email" && (
        <form
          className="panel space-y-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              await sendLink({ data: { email, origin: window.location.origin } });
              setNote(
                "If this address is enrolled for the pilot, a sign-in link is on its way. Open it on this device.",
              );
            }, "The link could not be requested. Try again.");
          }}
        >
          <label className="block text-sm font-medium" htmlFor="pilot-email">
            Step 1 · Your pilot email address
          </label>
          <input
            id="pilot-email"
            className="form-input w-full"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            disabled={busy}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" disabled={busy || !email.trim()}>
            {busy ? "Sending…" : "Email me a sign-in link"}
          </Button>
        </form>
      )}
      {step === "mfa" && (
        <form
          className="panel space-y-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
              if (error) throw error;
              setCode("");
              setQr("");
            }, "That code was not accepted. Enter the current code from your authenticator app.");
          }}
        >
          <h2 className="text-sm font-medium">Step 2 · Two-step verification</h2>
          {!factorId ? (
            <Button type="button" disabled={busy} onClick={() => void startMfa()}>
              {busy ? "Starting…" : "Continue with two-step verification"}
            </Button>
          ) : (
            <>
              {qr && (
                <div className="rounded-md bg-secondary p-4">
                  <img
                    src={qr}
                    alt="Scan this code with your authenticator app"
                    className="mx-auto size-48"
                  />
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                {qr
                  ? "Scan the code with an authenticator app, then enter the six digits it shows."
                  : "Enter the six digits from your authenticator app."}
              </p>
              <input
                className="form-input w-full"
                aria-label="Authenticator code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={code}
                disabled={busy}
                onChange={(e) => setCode(e.target.value)}
              />
              <Button type="submit" disabled={busy || code.length !== 6}>
                {busy ? "Verifying…" : "Verify"}
              </Button>
            </>
          )}
        </form>
      )}
      {step === "approve" && (
        <form
          className="panel space-y-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              const r = await approve({ data: { pairing } });
              setPairing("");
              setNote(
                r.authorized
                  ? "Approved once for this call. Ask for Sales Head now."
                  : "Phone access unavailable or code expired. No access granted.",
              );
            }, "Approval unavailable. No access granted.");
          }}
        >
          <h2 className="text-sm font-medium">Step 3 · Approve one call</h2>
          <p className="text-sm text-muted-foreground">
            Enter the eight digits Meera reads during your own call. Never enter a login code.
          </p>
          <input
            className="form-input w-full"
            aria-label="Call pairing"
            inputMode="numeric"
            pattern="[0-9]{8}"
            maxLength={8}
            required
            value={pairing}
            disabled={busy}
            onChange={(e) => setPairing(e.target.value)}
          />
          <Button type="submit" disabled={busy || pairing.length !== 8}>
            {busy ? "Checking…" : "Allow the synthetic Test status once by phone"}
          </Button>
        </form>
      )}
      <p role="status" className="mt-4 break-words text-sm">
        {note}
      </p>
      {(step === "mfa" || step === "approve") && (
        <Button
          type="button"
          variant="ghost"
          className="mt-2"
          onClick={() => void supabase.auth.signOut()}
        >
          Sign out
        </Button>
      )}
    </main>
  );
}
