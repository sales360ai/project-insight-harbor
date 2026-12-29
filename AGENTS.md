<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Use `src/components/command` for the shared operations shell and views, and `src/lib/command-model.ts` for browser-safe navigation and metric logic, so future phases extend the same foundation.
- All staff reads and actions use authenticated TanStack server functions with Supabase RLS; public review pages read only explicitly synthetic Test rows, so private records never leak through the review experience.
- Staff profiles and roles are separate tables; Super Admin permissions require AAL2, and record changes generate activity history through database triggers.
- Provider delivery and WooCommerce commerce states are not editable staff statuses, preserving their external source of truth.
- Phase 2 extends command_records with module-specific details and same-customer related-record links; sales views and shared forms live in the existing command directory to preserve the foundation.
- Lifecycle validation is enforced in server functions and database triggers; quotation revisions and approval requests use transactional SQL functions, and material edits reset approval independently of delivery.
- Phase 3 engagement views extend the command shell and generic record store; provider evidence is immutable to staff, while approvals use a transactional request RPC and separate execution state.
- Knowledge files remain in private Supabase Storage with record-scoped reads and short-lived signed links; file processing is a separate gate from approval and publication.
- AI calls use authenticated permission-scoped server functions and server-only streamed Responses helpers; durable access blocks are stored in Supabase, and read-only draft generation never invokes customer sending or commercial actions.

- Phase 4 uses command_config versions, scoped command_audit and command_imports; publish/import/access RPCs run as the authenticated caller, and reports derive only from permitted records.
- Report exports and spreadsheet parsing are lazy-loaded browser operations; long lists use a shared virtualized list, and unsupported integrations never claim operational readiness.
- Reporting Viewer reports use the caller-authenticated fixed Test aggregate RPC and one canonical display/export row model; Super Admin and sample reports retain their record-based view to avoid exposing records through aggregate reporting.
- New staff enquiries go through the authenticated src/lib/enquiry.functions.ts intake (service-only RPC called with the verified user ID); mapping/display rules live in browser-safe src/lib/enquiry-model.ts, and AI assessments are read-only, written only by the external n8n worker.

- Orders/payments and quotation/proposal presentations share existing record modules and actions; dedicated browser-safe sales layouts distinguish documents without introducing new storage or permission domains.
- Sales record pop-ups use module-specific presentation sections and a fixed identity header above an internal scroll area; shared action handlers remain in SalesDetail to preserve permissions and workflow behavior.
- Social Media walkthrough state stays local to the mounted page and uses no operational record or permission domain; sample analytics are separate from simulated channel activity, and live text requires an existing direct OpenAI connection.
- Social Media uses authenticated active-staff/AAL2-checked functions and a separate direct OpenAI Responses helper for structured drafts and cited research; only verified dated search sources appear as current topics, avoiding fabricated popularity or changes to operational AI calls.
- Signed-in WhatsApp outreach sends only from an approved campaign with an explicitly selected audience. The delivery worker verifies the approval snapshot, current customer permission and current provider template before each send.
- Calls tabs are assigned by `callCategory` in src/lib/engagement-model.ts from trusted provider metadata only (one home per call); Brevo staff-test results are read once per batch via the caller-scoped read-only view in outreach.functions.ts, never in demo mode.

- Text-fit and spacing rules are shared in the "Layout and text-fit pass" block of src/styles.css (wrapping, grid min-width, metric/table/label/sidebar/footer rules); fix overflow there first, and give every `.panel` its own padding class, so pages stay consistent.
- Outreach list imports share one ListImport flow (outreach.tsx, rules in src/lib/outreach-model.ts) so both entry points validate identically.
- Live social status comes only from src/lib/social-connect.functions.ts (server-side Zernio key/profile, profile-filtered labels, admin+AAL2 to start OAuth, approved-origin return URL); reference links stay demo-only and return-URL flags are never trusted.
- Signed-in Outreach prospects live only in command_outreach_prospects; writes only via definer RPC command_import_outreach_prospects_test, never customer/campaign rows.
- Inbound WhatsApp arrives only at src/routes/api/public/whatsapp/webhook.ts: verify, store in whatsapp_webhook_events, then process from that row; nothing is sent.
- Provider templates are read via src/lib/message-templates.server.ts. Live manual sends use Unified Inbox and scheduled template sends use the private WhatsApp delivery queue. Provider webhooks determine final delivery.
- Imported quotation/proposal files live in private bucket command-sales-documents; src/lib/sales-import.functions.ts derives the record reference from uploader, file hash, customer and kind so retries never duplicate; contents are never parsed.
- Bulk reference content is loaded by idempotent scripts in supabase/seed keyed on stable references that skip staff-edited rows; never from app code.
- Internal Sales Head calls are saved only by the signed receiver src/routes/api/public/elevenlabs/staff-call.ts through the exact-agent service routine: audit fields and a short summary, never a recording, caller number or customer link; the dedicated-number approval path in staff-voice.server.ts has no handoff and releases one lead status once.
- Website enquiry acknowledgement check (enquiry-ack.functions.ts/-model.ts): admin+AAL2, read-only, no send call; future staff dispatch needs the single staff recipient setting.
