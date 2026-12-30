export type KnowledgeTarget = "Meera" | "Internal Sales Advisor" | "Riya" | "Follow-up Agent";
export type KnowledgeCandidate = {
  reference: string;
  title: string;
  details: unknown;
  customer_key: string | null;
};

export function relevantAgentKnowledge(rows: KnowledgeCandidate[], target: KnowledgeTarget, query: string, today: string) {
  const tokenize = (value: string) => value.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  const common = new Set(["the", "and", "what", "how", "can", "does", "with", "you", "tell", "about", "please", "your", "that", "for", "are"]);
  const terms = [...new Set(tokenize(query).filter(term => !common.has(term)))].slice(0, 24);
  if (!terms.length) return [];
  return rows.flatMap(row => {
    if (row.customer_key || !row.details || typeof row.details !== "object" || Array.isArray(row.details)) return [];
    const details = row.details as Record<string, unknown>;
    if (details["private_customer_data"] === true || details["private_customer_data"] === "true") return [];
    const targets = details["target_agents"];
    if (!Array.isArray(targets) || !targets.includes(target)) return [];
    const expiry = details["review_date"];
    if (typeof expiry === "string" && /^\d{4}-\d{2}-\d{2}$/.test(expiry) && expiry < today) return [];
    const content = [details["content"], details["extracted_content"]]
      .find(value => typeof value === "string" && value.trim()) as string | undefined;
    if (!content) return [];
    const title = new Set(tokenize(row.title));
    const titleScore = terms.filter(term => title.has(term)).length * 4;
    const paragraphs = content.trim().match(/[\s\S]{1,1400}(?:\s|$)|[\s\S]{1,1400}/g) ?? [];
    const ranked = paragraphs.map(part => {
      const words = new Set(tokenize(part));
      return {part, score:terms.filter(term => words.has(term)).length};
    }).sort((a,b)=>b.score-a.score);
    const best = ranked[0];
    const score = titleScore + (best?.score ?? 0);
    return score && best ? [{ reference: row.reference, title: row.title, text: best.part.trim(), score }] : [];
  }).sort((a, b) => b.score - a.score).slice(0, 3)
    .map(({ reference, title, text }) => ({ reference, title, text }));
}
