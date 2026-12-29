import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { generateEngagementAi } from "@/lib/engagement-ai.functions";
export function useEngagementAi(test: boolean) {
  const generate = useServerFn(generateEngagementAi);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (
    id: string,
    mode: "draft" | "mentor" | "role_test" | "role_review" | "knowledge",
    question: string,
  ) => {
    setError("");
    if (test) {
      setError(
        "Sign in to run AI on a permitted staff record. Synthetic Test records are read-only.",
      );
      return null;
    }
    setBusy(true);
    try {
      const result = await generate({ data: { id, mode, question } });
      if (!result.ok) {
        setError(result.error);
        return null;
      }
      return result;
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI request failed.");
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { run, busy, error };
}
