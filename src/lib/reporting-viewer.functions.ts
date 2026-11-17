import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { viewerRangeSchema, viewerReportSchema } from "./reporting-viewer-model";

export const getReportingViewerTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => viewerRangeSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { data: report, error } = await context.supabase.rpc("command_reporting_viewer_test", {
      ...(data.from ? { _from: data.from } : {}),
      ...(data.to ? { _to: data.to } : {}),
    });
    if (error) throw new Error("Reporting summary unavailable. Please try again.");
    const parsed = viewerReportSchema.safeParse(report);
    if (!parsed.success || parsed.data.from !== data.from || parsed.data.to !== data.to)
      throw new Error("Reporting summary unavailable. Please try again.");
    return parsed.data;
  });