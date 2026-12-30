import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { relevantAgentKnowledge, type KnowledgeTarget } from "./agent-knowledge";

const secretNames = {
  "Meera": "MEERA_KNOWLEDGE_TOOL_KEY",
  "Internal Sales Advisor": "INTERNAL_SALES_KNOWLEDGE_TOOL_KEY",
  "Riya": "RIYA_KNOWLEDGE_TOOL_KEY",
  "Follow-up Agent": "FOLLOWUP_KNOWLEDGE_TOOL_KEY",
} as const;

export async function loadAgentKnowledge(target: KnowledgeTarget, query: string) {
  const { data, error } = await supabaseAdmin.from("command_records")
    .select("reference,title,details,customer_key")
    .eq("module", "knowledge").eq("status", "Published").eq("approval_state", "Approved")
    .eq("is_demo", false).is("customer_key", null)
    .contains("details", {target_agents: [target]})
    .order("updated_at", {ascending:false}).limit(200).abortSignal(AbortSignal.timeout(2500));
  if (error) throw new Error("Knowledge lookup failed.");
  return relevantAgentKnowledge(data ?? [], target, query, new Date().toISOString().slice(0, 10));
}

export async function agentKnowledgeTool(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return Response.json({error:"Expected JSON."}, {status:415});
  const supplied = request.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{32,128})$/)?.[1];
  if (!supplied) return new Response(null, {status:401});
  const digest = (value:string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  const presented = new Uint8Array(await digest(supplied));
  let agent: KnowledgeTarget | undefined;
  for (const target of Object.keys(secretNames) as KnowledgeTarget[]) {
    const configured = process.env[secretNames[target]];
    if (!configured || configured.length < 32) continue;
    const expected = new Uint8Array(await digest(configured));
    const difference = expected.reduce((value, byte, index) => value | (byte ^ (presented[index] ?? 0)), 0);
    if (difference === 0) {
      if (agent) return new Response(null, {status:503});
      agent = target;
    }
  }
  if (!agent) return new Response(null, {status:401});
  const raw = await request.text();
  if (raw.length > 3000) return new Response(null, {status:413});
  const input = await Promise.resolve().then(() => JSON.parse(raw)).catch(() => null);
  if (typeof input?.query !== "string" || !input.query.trim() || input.query.length > 500)
    return Response.json({error:"Provide a knowledge question of 1 to 500 characters."}, {status:400});
  try {
    const sources = await loadAgentKnowledge(agent, input.query);
    return Response.json({ sources }, {headers:{"Cache-Control":"no-store"}});
  } catch {
    return new Response(null, {status:503});
  }
}
