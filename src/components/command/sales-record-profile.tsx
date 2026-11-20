import { CalendarDays, ClipboardList, Contact, Package, UserRound, Inbox, CreditCard, FileText, Truck } from 'lucide-react';
import type { ReactNode } from 'react';
import { type CommandRecord, money, moduleNames } from '@/lib/command-model';
import { detailsOf, fields, text } from '@/lib/sales-model';
import { SalesFact, documentKind, type SalesPresentation } from './sales-layouts';

export function recordIdentity(record: CommandRecord, presentation?: SalesPresentation) {
 const module = record.module;
 if (module === 'quotations') return { label: documentKind(record) === 'proposals' ? 'Proposal' : 'Quotation', Icon: FileText };
 if (module === 'orders') return presentation === 'payments' ? { label: 'Payment', Icon: CreditCard } : { label: 'Order', Icon: Truck };
 const identities = {
  leads: { label: 'Lead enquiry', Icon: Inbox }, customers: { label: 'Customer360', Icon: Contact },
  appointments: { label: 'Appointment', Icon: CalendarDays }, tasks: { label: 'Task & follow-up', Icon: ClipboardList },
  products: { label: 'Product / service', Icon: Package },
 };
 return identities[module as keyof typeof identities] ?? { label: moduleNames[module] ?? 'Record', Icon: UserRound };
}
function Section({ title, children }: { title: string; children: ReactNode }) {
 return <section className="min-w-0 border-t pt-5"><h3 className="mb-4 text-sm font-semibold">{title}</h3><dl className="grid min-w-0 gap-x-6 gap-y-5 sm:grid-cols-2">{children}</dl></section>;
}
function date(value: string | null) { return value ? new Date(value).toLocaleString('en-IN') : 'Not recorded'; }

export function SalesRecordProfile({ record, customer }: { record: CommandRecord; customer?: CommandRecord }) {
 const d = detailsOf(record);
 const type = record.module;
 const handled = type === 'leads' ? ['original_text'] : type === 'appointments' ? ['appointment_type', 'timezone', 'duration', 'location'] : type === 'tasks' ? ['priority', 'task_type'] : [];
 const titles: Record<string, string> = { leads: 'Contact & qualification', customers: 'Contacts & preferences', appointments: 'Meeting notes & outcome', tasks: 'Follow-up instructions & outcome', products: 'Catalogue specifications' };
 return <div className="min-w-0 space-y-6">
  {type === 'leads' && <section className="border-l-4 border-primary bg-accent p-5"><h3 className="mb-3 text-sm font-semibold">Original enquiry</h3><p className="whitespace-pre-wrap text-sm leading-6 [overflow-wrap:anywhere]">{text(d['original_text'], 'Not recorded')}</p></section>}
  {type === 'customers' && <section className="flex min-w-0 items-start gap-4 border-b pb-5"><div className="grid size-14 shrink-0 place-items-center rounded-full bg-accent text-primary"><UserRound size={26}/></div><div className="min-w-0"><h3 className="text-lg font-semibold [overflow-wrap:anywhere]">{record.company ?? record.title}</h3><p className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">{text(d['email'])}</p><p className="mt-1 text-sm">{text(d['phone'])}</p></div></section>}
  {type === 'appointments' && <section className="grid min-w-0 gap-5 border-l-4 border-primary bg-accent p-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"><div><h3 className="mb-2 text-sm font-semibold">Meeting schedule</h3><p className="text-lg font-semibold [overflow-wrap:anywhere]">{date(record.due_at)}</p><p className="mt-2 text-xs text-muted-foreground">{text(d['timezone'])}, {text(d['duration'])} minutes</p></div><dl className="space-y-3"><SalesFact label="Appointment type" value={d['appointment_type']}/><SalesFact label="Location / meeting link" value={d['location']}/></dl></section>}
  {type === 'tasks' && <section className="border-l-4 border-primary bg-accent p-5"><div className="mb-3 flex flex-wrap gap-2"><span className="status-badge">{text(d['priority'])}</span><span className="status-badge">{text(d['task_type'])}</span></div><h3 className="text-sm font-semibold">Next action</h3><p className="mt-2 whitespace-pre-wrap text-lg leading-7 [overflow-wrap:anywhere]">{text(record.next_action, 'Not recorded')}</p><dl className="mt-5 grid gap-4 sm:grid-cols-2"><SalesFact label="Responsible owner" value={record.owner_name}/><SalesFact label="Due date" value={date(record.due_at)}/></dl></section>}
  {type === 'products' && <section className="grid min-w-0 gap-5 border-b pb-5 sm:grid-cols-[auto_minmax(0,1fr)]"><div className="grid size-20 place-items-center rounded-lg bg-accent text-primary"><Package size={36}/></div><dl className="grid gap-4 sm:grid-cols-2"><SalesFact label="SKU" value={d['sku']}/><SalesFact label="Category" value={d['category']}/><SalesFact label="Listed price" value={d['listed_price']}/><SalesFact label="Quotation required" value={d['quotation_required']}/></dl></section>}
  <Section title={titles[type] ?? 'Record details'}>
   {(fields[type] ?? []).filter(([key]) => !handled.includes(key)).map(([key, label]) => <SalesFact key={key} label={label} value={d[key]}/>)}
   {type === 'products' && Object.entries(d).filter(([key]) => !['sku', 'category', 'listed_price', 'quotation_required'].includes(key)).map(([key, value]) => <SalesFact key={key} label={key.replaceAll('_', ' ')} value={value}/>)}
   {type === 'appointments' && ['reminder_status', 'calendar_reference', 'provider_evidence'].map(key => <SalesFact key={key} label={key.replaceAll('_', ' ')} value={d[key]}/>)}
  </Section>
  <Section title={type === 'tasks' ? 'Record context' : 'Ownership & next steps'}>
   <SalesFact label="Customer" value={customer?.title ?? d['customer_name']}/><SalesFact label="Assigned owner" value={record.owner_name}/>
   <SalesFact label="Source / channel" value={`${record.source} / ${text(d['channel'])}`}/><SalesFact label="Created" value={date(record.created_at)}/>
   <SalesFact label="Next action" value={record.next_action}/><SalesFact label="Due date" value={date(record.due_at)}/>
   {type === 'pipeline' && <SalesFact label="Time in stage" value={`${Math.floor((Date.now() - new Date(record.stage_changed_at).getTime()) / 86400000)} days`}/>}
   <SalesFact label="Value" value={money(record.amount)}/>
  </Section>
  <Section title="Approval & delivery"><SalesFact label="Approval" value={record.approval_state}/><SalesFact label="Execution" value={record.execution_state}/><SalesFact label="Provider delivery" value={record.delivery_state}/></Section>
 </div>;
}