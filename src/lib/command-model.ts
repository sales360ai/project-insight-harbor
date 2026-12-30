import type { Database } from '@/integrations/supabase/types';
export type CommandRecord = Database['public']['Tables']['command_records']['Row'];
export const navGroups = [
 ['Overview', [['dashboard','Main Dashboard','LayoutDashboard']]],
 ['Sales Operations', [['leads','Leads & Enquiries','Contact'],['customers','Customers (Customer360)','Users'],['pipeline','Sales Pipeline','ChartNoAxesCombined'],['tasks','Tasks & Follow-ups','ListTodo'],['appointments','Appointments','CalendarDays'],['quotations','Quotations & Proposals','FileText'],['orders','Orders & Payments','ShoppingBag'],['products','Products & Services','Package'],['approvals','Approvals','ShieldCheck']]],
 ['Communication', [['inbox','Unified Inbox','MessagesSquare'],['campaigns','Campaigns & Segments','Megaphone'],['outreach','Outreach','Send'],['templates','Message Templates','PanelsTopLeft'],['calls','Calls & Sales Mentor','Phone'],['social-media','Social Media','Share2']]],
 ['After-Sales Operations', [['support','Customer Support','Headphones'],['retention','Retention & Win-back','HeartHandshake']]],
 ['AI & Business Knowledge', [['ai','AI Roles & Controls','Sparkles'],['ai-sales-agent','AI Sales Agent','Bot'],['knowledge','Knowledge Centre','BookOpen']]],
 ['Insights', [['revenue','Revenue Intelligence','TrendingUp'],['reports','Reports & Analytics','ChartColumn']]],
 ['Administration', [['integrations','Integrations','Plug'],['settings','Business Settings','Settings2'],['sales-rules','Sales Rules & Pipeline Configuration','Workflow'],['users','Users & Permissions','UserCog'],['import','Data Import & Management','Database'],['health','Usage & System Health','Activity'],['audit','Audit History','History']]],
] as const;
export const moduleNames: Record<string,string> = Object.fromEntries(navGroups.flatMap(([,items])=>items.map(([key,label])=>[key,label])));
export const roles = ['Super Admin','Sales/Operations User','Knowledge Contributor','Reporting Viewer'] as const;
export const securityDefaults = { invitationDays:7, sessionMinutes:30, maxLoginAttempts:5, lockoutMinutes:15 };
export function isLinkExpired(createdAt:string, days=securityDefaults.invitationDays, now=Date.now()) { return now > new Date(createdAt).getTime()+days*86400000; }
export function filterRecords(records:CommandRecord[], filters:{period:string;owner:string;source:string;status:string;search?:string;dateFrom?:string;dateTo?:string}, now=Date.now()) {
 const days = filters.period==='Today'?1:filters.period==='Last 7 days'?7:filters.period==='Last 30 days'?30:Infinity;
 const calendarDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
 return records.filter(r=>{
 const date = new Date(r.created_at);
 const day = filters.period === "Custom date range" ? calendarDate.format(date) : "";
 return (filters.period === "Custom date range" ? (!filters.dateFrom || day >= filters.dateFrom) && (!filters.dateTo || day <= filters.dateTo) : date.getTime() >= now-days*86400000) && (filters.owner==='All people'||r.owner_name===filters.owner)&&(filters.source==='All sources'||r.source===filters.source)&&(filters.status==='All statuses'||r.status===filters.status)&&(!filters.search||[r.title,r.reference,r.company,r.customer_key].join(' ').toLowerCase().includes(filters.search.toLowerCase()));
 });
}
export function summarize(records:CommandRecord[]) {
 const enquiries=records.filter(r=>r.module==='leads'); const opps=records.filter(r=>r.module==='pipeline');
 return { enquiries:enquiries.length, uniqueLeads:new Set(enquiries.map(r=>r.customer_key).filter(Boolean)).size, qualified:enquiries.filter(r=>r.status==='Qualified').length, active:opps.filter(r=>!['Won','Lost'].includes(r.status)).length, appointments:records.filter(r=>r.module==='appointments').length, quotations:records.filter(r=>r.module==='quotations'&&r.status==='Awaiting response').length, won:opps.filter(r=>r.status==='Won').length,lost:opps.filter(r=>r.status==='Lost').length, booked:opps.filter(r=>r.status==='Won').reduce((a,r)=>a+Number(r.amount),0) };
}
export const money=(n:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(n);
export const pageHead=(name:string)=>({meta:[{title:`${name} · AI Commerce Command Centre`},{name:'description',content:`${name} for Korapala's staff operations, sales and business intelligence.`},{property:'og:title',content:`${name} · AI Commerce Command Centre`},{property:'og:description',content:`Korapala staff operations — ${name.toLowerCase()}.`},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]});
