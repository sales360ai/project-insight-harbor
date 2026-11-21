export type Prospect = { id: string; name: string; email: string; phone: string; company: string; segment: string; consent: "Opted in" | "Unknown" | "Opted out" };
export type OutreachChannel = "Email" | "WhatsApp";
export type OutreachKind = "Campaign" | "Newsletter";
export type OutreachCampaign = { id: string; name: string; kind: OutreachKind; channel: OutreachChannel; segment: string; subject: string; message: string; status: "Draft" | "Scheduled in demo" | "Sent in demo"; audience: number; createdAt: string };
const pick = (row: Record<string, unknown>, keys: string[]) => {
  for (const [k, v] of Object.entries(row)) if (keys.includes(k.trim().toLowerCase().replace(/[^a-z]/g, ""))) return String(v ?? "").trim();
  return "";
};
/** Map spreadsheet rows to prospects. Rows need a name and an email or +country phone. */
export function mapProspects(rows: Record<string, unknown>[], defaultSegment: string, existing: Prospect[]) {
  const seen = new Set(existing.flatMap((p) => [p.email.toLowerCase(), p.phone].filter(Boolean)));
  const added: Prospect[] = []; const skipped: { row: number; reason: string }[] = [];
  rows.forEach((row, i) => {
    const name = pick(row, ["name", "fullname", "contactname"]);
    const email = pick(row, ["email", "emailaddress"]).toLowerCase();
    const phone = pick(row, ["phone", "mobile", "whatsapp", "phonenumber"]).replace(/[\s-]/g, "");
    const consentRaw = pick(row, ["consent", "optin", "contactpermission"]).toLowerCase();
    if (!name) return void skipped.push({ row: i + 2, reason: "Missing name" });
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return void skipped.push({ row: i + 2, reason: "Invalid email" });
    if (phone && !/^\+\d{7,15}$/.test(phone)) return void skipped.push({ row: i + 2, reason: "Phone needs +country code" });
    if (!email && !phone) return void skipped.push({ row: i + 2, reason: "Needs email or phone" });
    if ((email && seen.has(email)) || (phone && seen.has(phone))) return void skipped.push({ row: i + 2, reason: "Duplicate contact" });
    if (email) seen.add(email); if (phone) seen.add(phone);
    return void added.push({ id: `p-${Date.now()}-${i}`, name, email, phone, company: pick(row, ["company", "organisation", "organization"]), segment: pick(row, ["segment", "group", "list"]) || defaultSegment || "General", consent: /^(yes|true|opted in|optedin|y)$/.test(consentRaw) ? "Opted in" : /^(no|false|opted out|optedout|n)$/.test(consentRaw) ? "Opted out" : "Unknown" });
  });
  return { added, skipped };
}
/** Only opted-in contacts with the needed address are reachable. */
export function reachable(prospects: Prospect[], segment: string, channel: OutreachChannel) {
  return prospects.filter((p) => (segment === "All prospects" || p.segment === segment) && p.consent === "Opted in" && (channel === "Email" ? !!p.email : !!p.phone));
}
export const sampleProspects: Prospect[] = [
  { id: "sp1", name: "Anita Rao", email: "anita@freshbasket.example", phone: "+919800000001", company: "Fresh Basket", segment: "Retail stores", consent: "Opted in" },
  { id: "sp2", name: "Karan Mehta", email: "karan@urbanloom.example", phone: "", company: "Urban Loom", segment: "D2C brands", consent: "Opted in" },
  { id: "sp3", name: "Divya Iyer", email: "", phone: "+919800000003", company: "Spice Route Cafe", segment: "Retail stores", consent: "Unknown" },
  { id: "sp4", name: "Rahul Sen", email: "rahul@techcart.example", phone: "+919800000004", company: "TechCart", segment: "D2C brands", consent: "Opted out" },
];
