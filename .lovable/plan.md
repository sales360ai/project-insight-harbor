# Phase 2 — Sales operations

## Keep the Phase 1 foundation
- Extend the existing light-first blue design, sidebar, search, shared filters, staff roles and activity histories.
- Keep all stored data in your external Supabase project, **AI Commend Centre**.
- Maintain a persistent Test/Live indicator and separate approval, execution and provider delivery states.

## Build all nine sales pages
1. **Leads & Enquiries:** complete list and detail fields, manual entry, qualification, assignment, outcomes, linked sales actions and visible duplicate-review flags. Never silently merge customers.
2. **Customer360:** a single customer identity with the requested tabs, contacts, consent, notes, linked records and summary. Show verified customer value only with sufficient verified order data.
3. **Sales Pipeline:** kanban with New → Contacted → Qualified → Appointment → Quotation → Negotiation → Won / Lost; audited stage changes, owners, next actions, close dates, outcome reasons and explained reopening.
4. **Tasks & Follow-ups:** My/Team/Today/Overdue/Upcoming/Completed views; assignment, rescheduling, completion notes and cancellation reasons. Distinguish human tasks from AI automation and stop pre-purchase follow-ups on purchase, opt-out, rejection or takeover.
5. **Appointments:** all specified types and scheduling fields, pending confirmation, rescheduling, cancellation, outcomes and follow-up creation. Explicitly labelled Test calendar events demonstrate confirmation without pretending a real calendar is connected.
6. **Quotations & Proposals:** editable line items, totals, terms, validity, versions, attachments, draft preparation, approval requests, revisions and downloadable documents. Sending remains unavailable until a provider is connected; approval never implies sending.
7. **Orders & Payments:** linked WooCommerce order and payment details, sync information and related actions; no card details or manually invented payment success.
8. **Products & Services:** catalogue details, qualification questions, appointment types and approved knowledge links. Pricing and inventory remain WooCommerce-owned.
9. **Approvals:** full proposed content, supporting records, assigned approver and decisions; rejection/change requests require comments. Material edits reset approval for re-review, independently of execution.

## Cross-consistent review data
- Seed realistic synthetic Test customers and correctly linked enquiries, opportunities, tasks, appointments, quotations, orders and products in Supabase migrations.
- Keep existing sample records and connect them to the expanded customer model.
- Clearly label sample commerce/calendar evidence. Real WooCommerce, messaging and calendar connections remain **“Integration not connected.”** until genuinely linked.
- Review mode can inspect samples; private staff actions require sign-in and the appropriate role and record scope.

## Technical implementation
- Extend the existing records model with module-specific data and relational links; enforce linked-record integrity and permission checks in Supabase and authenticated TanStack server functions.
- Split the nine page views into focused modules under the existing command dashboard directory, with shared record forms, customer links, filtering and activity presentation.
- Make approval decisions and downstream changes transactional; audit meaningful actions and enforce provider-owned statuses at the write boundary.
- Add concrete tests for pipeline stages, duplicate handling, follow-up stop rules, quote calculations, re-review, role scopes and provider-status separation.

## Verification and limits
- Verify all nine sample pages and cross-record navigation, filters, kanban changes and document downloads in the browser.
- Verify authenticated actions where access is available. This external Supabase connection does not provide an injected staff session; staff-only checks may require an existing staff account.
- Live calendar availability, real AI drafting, message delivery and WooCommerce refreshes depend on their actual service connections; do not fabricate successful results.
- Initial Super Admin setup remains dependent on the two real staff email addresses from Phase 1.