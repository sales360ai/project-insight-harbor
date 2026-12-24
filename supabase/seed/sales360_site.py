#!/usr/bin/env python3
"""Loads the public Sales360 service catalogue and business knowledge into the Command Centre.

Source: the rendered public pages of https://sales360-revenue-orbit-live.vercel.app (read 2026-12-24).
Every row has a stable reference, so running this again adds nothing twice. A row a staff member
has edited is never overwritten. Sample panels, testimonials, trust counts, timing targets and
launch-time claims on the site are deliberately left out.

Run: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... python3 supabase/seed/sales360_site.py [--dry-run]
"""
import json, os, sys, urllib.request, urllib.parse

BASE = "https://sales360-revenue-orbit-live.vercel.app"
BATCH = "sales360-live-site"
RETRIEVED = "2026-12-24"
OWNER_ID = "5f3320a4-c1cf-4348-8e70-7289f2ca0d32"  # existing knowledge owner in this workspace
PLAN_NOTE = ("Annual pricing equals ten months at the monthly price (two months free). Prices are in Indian rupees; "
             "the proposal shows applicable taxes and confirms payment terms. Ad spend is paid to the ad platforms and is separate.")
AGENT_NOTE = ("Agent services include an agreed allowance of platform usage (API calls, call minutes, credits or tokens); "
              "usage above it is billed separately and the proposal states both.")

# slug, title, category, page, description, includes, price (exact public wording or None), billing note, knowledge title
CATALOGUE = [
 ("SALES-360", "Sales 360", "Sales 360", "/sales",
  "An agentic sales and revenue system: one AI workforce connecting marketing, sales, customer handling and business operations through collaborative AI agents. It connects lead capture, AI qualification, quotation follow-ups, cart and quote recovery, and customer retention into one revenue loop.",
  ["AI Campaign Agent: segments opt-in audiences and runs WhatsApp, email and campaign touchpoints",
   "AI Qualifier Agent: replies to Meta, Google, website and WhatsApp enquiries, qualifies requirement, budget and timeline, and books sales calls",
   "AI Quote & Recovery Agent: follows up sent quotes and unpaid carts on WhatsApp, email and AI voice call, handing over to a human rep when a buyer needs a person",
   "AI Revenue Analyst: channel attribution, stalled-deal alerts and repeat-order opportunities for leadership",
   "Connects CRM, ERP, websites, WhatsApp, email, advertising platforms and payment systems",
   "Approval gates, a full activity log and human override"],
  None, "Delivered and billed as implementation (setup, configuration and integrations), subscription (platform and agents), usage (messages, calls and AI usage within your allowance) and optional managed services. Prices are on the Pricing page.", None),
 ("GROWTH-MARKETING", "Growth Marketing", "Marketing", "/marketing",
  "Marketing run by AI agents that research markets, develop strategy, create content, execute campaigns, manage customer engagement, generate leads and optimise performance. Humans set positioning and approve brand-sensitive content.",
  ["Google & Meta Ads", "SEO & AEO", "Social media", "WhatsApp marketing on the Official WhatsApp Business API",
   "Email campaigns", "VoiceCalls outreach", "Video", "Marketing analytics and reporting: daily, weekly and monthly",
   "Qualified demand is handed to the sales team inside Sales 360"],
  None, "Available as individual services or within a plan. Prices are on the Pricing page.", None),
 ("AI-AGENTS-AUTOMATION", "AI Agents & Automation", "AI Agents", "/automation",
  "AI employees, autonomous agents and coordinated multi-agent teams across every department, with humans keeping control of critical actions. Start with one specialised AI employee or deploy department pods under one orchestrator.",
  ["Conversational and front-desk agents in WhatsApp, website chat and internal portals",
   "Workflow, finance and operations co-pilots built around your SOPs",
   "Voice AI reception and status briefings",
   "Departments: Marketing & Sales, Customer Services, HR & Admin, Finance & Accounts, Production & Supply Chain, Legal & Compliance, CXO & Founder, IT & Security, Procurement",
   "Integrations with CRM, ERP, the Official WhatsApp Business API, telephony, calendars and finance ledgers",
   "Role-based permissions, audit logs and human override; agents answer only from approved catalogues, policies and business rules"],
  None, "Scoped around your systems. Published agent prices are on the Pricing page; custom builds are agreed after discovery.", None),
 ("TECH-CLOUD", "Tech & Cloud", "Tech & Cloud", "/tech-cloud",
  "Enterprise AI infrastructure and cybersecurity: deploy, integrate and operate AI agents with managed cloud infrastructure, security, automation, monitoring and continuous technical management.",
  ["AI agent and AI model infrastructure", "AI compute (GPU / CPU)", "Automation platforms, including n8n", "API management",
   "Databases, including vector databases", "Knowledge and RAG systems",
   "Communication systems: Official WhatsApp Business API, telephony and email", "Application hosting, storage and network",
   "Monitoring and observability", "14-layer enterprise cybersecurity and AI protection", "Backup and disaster recovery", "DevOps and Kubernetes"],
  None, "Scoped after an infrastructure and security assessment. No public price is listed.", None),
 ("SALES-TEAM", "Sales Team (sales outsourcing)", "Sales Team", "/salespro",
  "Sales outsourcing: Sales360.ai supplies trained sales professionals who work online for your business, together with the Sales 360 software. It is not a recruitment service.",
  ["Sales Executive: 1 to 4 years of experience", "Sales Leader: 5 to 8 years of experience", "Sales Manager: 8 to 15 years of experience",
   "Sales Head: custom engagement",
   "Trained in digital marketing, e-commerce platforms (Amazon, Flipkart, Shopify, WooCommerce, IndiaMART and Myntra) and AI",
   "People, a clear sales process and the Sales 360 platform, supplied together"],
  None, "Pricing depends on the role, the number of professionals and the scope of work. A quote is shared after a short conversation.", "Sales outsourcing"),
 ("PLAN-STARTER", "Starter", "Business plans", "/pricing",
  "For small businesses and startups. Stage 1 of 4: be visible to online buyers and build brand presence and credibility.",
  ["Google Business Profile (GMB) SEO", "Website SEO and organic visibility", "Social media account management", "8 social media posters",
   "2 social media reels", "Brand content and copywriting", "Basic website maintenance", "Monthly performance report",
   "Not included: paid marketing, lead generation, website AI agent, voice AI agents, sales negotiation AI, CRM automation"],
  "₹25,000 / month if paid monthly; ₹2,50,000 / year, billed yearly", PLAN_NOTE, "Starter plan"),
 ("PLAN-GROWTH", "Growth", "Business plans", "/pricing",
  "For established businesses and growing brands. Stage 2 of 4: get leads and customers. Everything in Starter, plus the items listed.",
  ["12–15 social media posters", "4–6 social media reels", "Advanced SEO, AEO and GEO", "Google Ads and Meta Ads management",
   "Lead generation campaigns", "Landing page optimisation", "Email marketing campaigns", "Lead capture and qualification",
   "WhatsApp marketing automation", "Monthly campaign analytics and reporting",
   "Paid marketing and lead generation are managed",
   "Not included: website AI agent, voice AI agents, sales negotiation AI, CRM automation"],
  "₹50,000 / month if paid monthly; ₹5,00,000 / year, billed yearly", PLAN_NOTE, "Growth plan"),
 ("PLAN-AI-MARKETING", "AI Marketing", "Business plans", "/pricing",
  "For mid-sized companies and growing enterprises. Stage 3 of 4: automate marketing with AI agents. Everything in Growth, plus the items listed.",
  ["AI social media content creation agents", "AI content scheduling and publishing", "AI SEO and content marketing agents",
   "AI email marketing automation", "WhatsApp AI marketing agent", "AI website chat agent", "AI campaign optimisation",
   "Automated lead capture and nurturing", "Multi-agent marketing workflows", "Marketing analytics and intelligence",
   "Voice AI agents are optional; sales negotiation is handed to a human; CRM automation covers the marketing CRM"],
  "₹75,000 / month if paid monthly; ₹7,50,000 / year, billed yearly", PLAN_NOTE + " " + AGENT_NOTE, "AI Marketing plan"),
 ("PLAN-AI-SALES", "AI Sales", "Business plans", "/pricing",
  "For large businesses, enterprise companies and high-growth organisations. Stage 4 of 4: automate revenue across the sales lifecycle. Everything in AI Marketing, plus the items listed.",
  ["AI sales development agents", "AI voice calling agents (inbound and outbound)", "AI video sales agents", "AI sales representatives",
   "AI lead qualification agents", "AI sales follow-up agents", "AI sales negotiation and objection handling", "AI appointment booking",
   "AI customer relationship management", "AI sales conversion automation", "AI upselling and cross-selling",
   "Multi-agent sales orchestration", "AI payment collection workflows", "Revenue intelligence and analytics"],
  "₹1,50,000 / month if paid monthly; ₹15,00,000 / year, billed yearly", PLAN_NOTE + " " + AGENT_NOTE, "AI Sales plan"),
 ("PLAN-ENTERPRISE", "Enterprise (Custom)", "Business plans", "/pricing",
  "Customised agentic AI automation for enterprise: for organisations that need AI built around their own systems, teams and data, beyond the published plans.",
  ["Dedicated AI departments", "50–100+ specialised AI agents", "Multiple brands, products and business units",
   "ERP, CRM, HR, finance and enterprise system integrations", "Multilingual voice and video agents",
   "Custom data and knowledge infrastructure", "Dedicated human specialists", "Enterprise security, governance and SLAs"],
  None, "Scope, development fees and ongoing monthly costs are agreed after discovery, in a proposal.", "Enterprise custom AI automation"),
 ("SVC-WEB-DESIGN", "Web Design & Development", "Website & Creative", "/pricing",
  "Conversion-ready pages, designed, written and built.",
  ["UI/UX design", "Responsive layouts", "Content writing", "Speed optimisation"], "₹5,000 / page", None, None),
 ("SVC-SOCIAL-POSTERS", "Social Media Posters", "Website & Creative", "/pricing",
  "On-brand creatives, sized for every platform.",
  ["Creative concept", "Brand elements", "Copywriting", "Platform-specific sizes"], "₹500 / poster", None, None),
 ("SVC-SOCIAL-REELS", "Social Media Reels", "Website & Creative", "/pricing",
  "Scripted, edited and ready to post.",
  ["Scripting", "Subtitles", "Music and AI voiceover", "Branding and CTA"], "₹2,500 / reel (30 to 60 sec)", None, None),
 ("SVC-BRAND-MATERIALS", "Brand Materials Design", "Website & Creative", "/pricing",
  "Print-ready brand collateral.",
  ["Brochures and catalogues", "Presentations", "Company profiles", "Print-ready artwork"], "₹2,500 / page", None, None),
 ("SVC-WEBSITE-MAINTENANCE", "Website Maintenance", "Website & Creative", "/pricing",
  "Secure, fast and backed up, every month.",
  ["Backups and security scans", "Uptime checks", "Priority fixes", "Performance monitoring"], "₹7,500 / month", None, None),
 ("SVC-SEARCH-MARKETING", "Search Marketing & Organic Visibility", "Marketing & Commerce", "/pricing",
  "Be found on Google, on maps and in AI answers.",
  ["Website SEO", "AEO and GEO", "Google Maps profile", "Social SEO",
   "Platforms: Google Maps business profile, website SEO, off-page SEO, Answer Engine Optimisation (AEO), Generative Engine Optimisation (GEO), social media"],
  "₹8,000 / platform", None, None),
 ("SVC-PAID-ADS", "Lead Generation: Paid Ads", "Marketing & Commerce", "/pricing",
  "Campaigns built to bring in qualified leads.",
  ["Campaign strategy", "Audience targeting", "Conversion tracking", "Reporting",
   "Platforms: Google Ads, Meta Ads, YouTube video ads, LinkedIn Ads, ChatGPT Ads"],
  "₹10,000 / platform + 10% of ad budget", "Ad spend is paid to the ad platforms and is separate from this fee.", None),
 ("SVC-ECOMMERCE-STORE", "E-commerce Store Management", "Marketing & Commerce", "/pricing",
  "Your store, run end to end.",
  ["Catalogue and content", "Orders and logistics", "Returns and replacements", "Analytics and reporting",
   "Platforms: WooCommerce, Shopify, Amazon, Flipkart, IndiaMART, Myntra and more"],
  "₹25,000 / store / month", None, None),
 ("SVC-EMAIL-MARKETING", "Email Marketing", "Marketing & Commerce", "/pricing",
  "Campaigns written, segmented, tested and reported.",
  ["Multiple campaigns", "Email copywriting", "List segmentation", "Analytics and optimisation"], "₹10,000 / month", None, None),
 ("SVC-WHATSAPP-AGENT", "WhatsApp Marketing & AI Sales Agent", "Marketing & Commerce", "/pricing",
  "An AI agent that answers, qualifies and books on WhatsApp.",
  ["Broadcasts and chatbot", "Lead capture and qualification", "Appointment booking", "Human handover"],
  "₹25,000 / month", AGENT_NOTE, None),
 ("SVC-VOICE-AGENTS", "AI Voice Calling Agents (Inbound & Outbound)", "AI Agents & Teams", "/pricing",
  "Voice agents that take and make calls, then hand over to your team.",
  ["Inbound and outbound", "Multilingual support", "Call summaries", "Human escalation"], "₹25,000 / month", AGENT_NOTE, "AI Voice Calling Agents"),
 ("SVC-VIDEO-AGENTS", "AI Video Sales Agents", "AI Agents & Teams", "/pricing",
  "A video agent on your website that consults, demonstrates and books.",
  ["AI video avatar", "Product demonstrations", "Multilingual interaction", "Meeting booking"], "₹50,000 / month", AGENT_NOTE, None),
 ("SVC-SOCIAL-AGENTS", "AI Social Media Content Creation & Auto-Posting Agents", "AI Agents & Teams", "/pricing",
  "A content team that researches, creates and publishes: a team of 5 AI agents.",
  ["Content calendar", "Poster and reel generation", "Approval workflow", "Automated publishing",
   "Platforms: Instagram, Facebook, LinkedIn, YouTube and other supported platforms"],
  "₹40,000 / month", "A team of 5 AI agents, about ₹8,000 per AI agent per month. " + AGENT_NOTE, None),
 ("SVC-MARKETING-AI-TEAM", "Multi-Agent Marketing AI Team & Automation System", "AI Agents & Teams", "/pricing",
  "Coordinated AI agents running your whole marketing function: a team of 10 AI agents.",
  ["Content and SEO", "Advertising and email", "WhatsApp and SMS/RCS", "Reporting and optimisation"],
  "₹75,000 / month", "A team of 10 AI agents, about ₹7,500 per AI agent per month. " + AGENT_NOTE, None),
 ("SVC-SALES360-AI-TEAM", "Sales360 AI Team: Multi-Agent Marketing & Sales Revenue Automation", "AI Agents & Teams", "/pricing",
  "From first impression to payment collected, with AI agents at every step: a team of 20+ AI agents across branding, marketing, sales and customer relationship.",
  ["AI voice and chat agents", "Negotiation and objection handling", "Payment collection", "Upsell and cross-sell"],
  "₹1,50,000 / month", "A team of 20+ AI agents, under ₹7,500 per AI agent per month. " + AGENT_NOTE, "Sales360 AI Team"),
]

# slug, title, category, page, content
KNOWLEDGE = [
 ("COMPANY", "Sales360.ai: positioning and capabilities", "Company info", "/",
  "Sales360.ai describes itself as an AI-powered revenue growth system that integrates branding, marketing, sales execution, AI automation and business technology into one unified growth system. "
  "It has four capabilities. Sales 360 is the revenue engine: it connects lead capture, AI qualification, quotation follow-ups, cart and quote recovery, and customer retention into one revenue loop. "
  "Growth Marketing creates demand across the buyer lifecycle. AI Agents & Automation scale specialised work. Tech & Cloud keeps every layer secure and online. "
  "The revenue problems it says it addresses are: insufficient market awareness (branding and market positioning), low-quality leads (targeting and lead qualification), high acquisition cost (marketing optimisation), slow response (AI lead response), poor conversion (sales processes and execution), unfollowed opportunities (automated follow-up), limited sales capacity (AI employees and sales teams), low repeat purchases (retention and customer intelligence) and revenue unpredictability (revenue analytics and forecasting). "
  "Every pillar can be engaged on its own or together."),
 ("CONTACT", "Sales360.ai: public contact details", "Company info", "/contact",
  "Email: info@sales360.ai. Call or WhatsApp: +91 8050700300. Stated response window: within 4 business hours. "
  "The Contact page offers three ways to engage: explore privately with a 2-minute revenue leak self-check that needs no contact details; send an enquiry form (full name, work email, phone or WhatsApp number, company or website, primary interest and a brief goal or challenge) for a written reply; or book a 15-minute strategy call or connect on WhatsApp or phone. "
  "Primary interest options on the form: Sales 360, Growth Marketing, AI Automation, Tech & Cloud, Sales professionals, Full Ecosystem. "
  "What happens next, as stated: explore at your own pace, a 15-minute strategy call that walks through bottlenecks and practical fixes, then a custom action roadmap scoped to the sector, team and technical stack."),
 ("LEADERSHIP", "Sales360.ai: founder", "Company info", "/",
  "Mr. Viswa Korapala is the Founder and Chief Revenue Architect of Sales360.ai. The site says that after two decades across business technology, digital marketing and scaling revenue teams across India and global markets, he founded Sales360.ai to give growing businesses unified AI workflows, marketing execution and reliable engineering under one roof. "
  "The Sales Team page says training of the sales professionals it supplies is led by him."),
 ("PARTNERSHIPS", "Sales360.ai: growth partnership models", "Company info", "/",
  "The site lists five partnership depths for established businesses: "
  "1. Growth Consulting (advisory): strategy, diagnosis and a growth roadmap. "
  "2. Sales Leadership: Sales Head or Revenue Director capabilities. "
  "3. AI Transformation: AI employees, automation and integrated systems. "
  "4. Managed Growth Services (execution): marketing, sales and technology execution. "
  "5. Revenue Growth Partnership (flagship, performance-linked): performance-linked revenue sharing and equity sharing. "
  "The site also says growth requires adequate investment in technology, skilled people, advertising and execution, and asks whether the business has the investment capacity to grow its sales. No terms or prices are published for these partnerships."),
 ("INDUSTRIES", "Sales360.ai: industries served", "Company info", "/industries",
  "Sectors named on the site: D2C Ecommerce (flagship), Manufacturing, B2B Services, Real Estate, Healthcare, and Pharma & MedTech. "
  "D2C Ecommerce: click-to-WhatsApp catalogues and ad attribution, abandoned-cart recovery with UPI payment links, cash-on-delivery confirmation and prepaid nudges, and post-delivery reorder prompts; connects with Shopify, WooCommerce, Meta CAPI, Razorpay / UPI and Shiprocket. "
  "Manufacturing: capture of IndiaMART, TradeIndia and website RFQs with specifications and MOQ, GST quotation and sample-trial follow-up, dealer scheme broadcasts, dispatch and e-POD updates, and Tally / ERP sync. "
  "B2B Services: pre-qualified discovery meetings, proposal and engagement-letter follow-up, KYC and document collection, and retainer renewal reviews; connects with LinkedIn and email, Cal.com / Calendly, HubSpot / Zoho, and e-sign and billing. "
  "Real Estate: qualification of portal and Meta leads by configuration, budget and timeline, brochure and floor-plan delivery on WhatsApp, site-visit booking with reminders, and cost-sheet and EOI follow-up. "
  "Healthcare: 24/7 specialist and OPD slot scheduling, pre-visit preparation and attendance reminders, and diagnostic and review recalls, in a calm, advisory and privacy-conscious style."),
 ("FAQ-PRICING-PLANS", "Pricing FAQ: services, plans and billing", "FAQs", "/pricing",
  "Q: What is the difference between individual services and plans? A: Individual services are for when you know exactly what you need, such as a batch of reels, a Meta campaign or a voice agent. You pay per unit or per month. Plans are for ongoing growth: a coordinated set of services with reporting, billed monthly or annually. "
  "Q: Can I start with one service and move to a plan later? A: Yes. Start with a single service and move to a plan whenever it makes sense. "
  "Q: What does annual billing mean? A: Annual pricing equals ten months at the monthly price, so you get two months free. Your proposal confirms payment terms. "
  "Q: Are taxes included? A: Prices are shown in Indian rupees. Your proposal shows applicable taxes."),
 ("FAQ-PRICING-USAGE", "Pricing FAQ: usage allowance, ad budget and custom work", "FAQs", "/pricing",
  "Q: What is the usage allowance? A: Agent services use platform resources such as API calls, call minutes, credits and tokens. Your price includes an agreed allowance. Usage above it is billed separately, and your proposal states both. "
  "Q: Is the ad budget included? A: No. Ad spend is paid to the ad platforms and is separate from our fees. For the Paid Ads service our fee is ₹10,000 per platform plus 10% of the ad budget. For plans, your proposal states how ad management is covered. "
  "Q: Is the work done by AI or by people? A: AI agents handle the repeatable work around the clock. Human specialists plan, review and take over where a person is needed, for example a conversation handed to your team. "
  "Q: Can you build something custom for my company? A: Yes. Enterprise customised AI automation covers needs beyond the published plans, such as ERP, HR, accounting and finance, or a system tailored to your company. Choose Contact Sales and we will scope it with you."),
 ("FAQ-SALES-360", "Sales 360 FAQ", "FAQs", "/sales",
  "Q: Is Sales 360 only a WhatsApp inbox, or a complete sales system? A: Sales 360 is a complete end-to-end revenue-growth system connecting marketing attribution, AI lead qualification, follow-up workflows, quotation recovery, reactivation, and executive reporting in one connected loop. "
  "Q: How fast can we launch Sales 360 with our existing CRM or ad accounts? A: Our engineering team configures core channels, qualification policies, and initial workflows around your existing CRM, ERP, WhatsApp API, and ad accounts. "
  "Q: When does the AI hand conversations over to our human sales advisors? A: Immediately upon pricing exceptions, negotiation requests, high-value thresholds, complaints, or an explicit buyer request, always passing the full conversation brief to your advisor. "
  "Q: Does the AI ever invent prices, discounts, or delivery promises? A: No. Agents answer strictly from your approved product sheets, pricing policies, and rules, backed by approval gates and full audit logs. "
  "Q: Are the Starter and Growth plan capabilities customizable for our industry? A: Yes. Every rollout tailors qualification questions, lifecycle stages, and follow-up cadences around your sector terminology."),
 ("FAQ-SALES-TEAM-1", "Sales Team FAQ: what sales outsourcing is", "FAQs", "/salespro",
  "Q: What does sales outsourcing mean? A: It means handing some or all of your sales work, such as lead generation, follow-up and closing, to an outside team. Here, the outside team is sales professionals supplied by Sales360.ai. "
  "Q: Is this a recruitment or job page? A: No. We supply trained sales professionals to work for you. It is sales outsourcing, not a recruitment service. "
  "Q: What are Sales 360 professionals trained in? A: Three areas: digital marketing (social media, SEO and website upkeep), e-commerce platforms (Amazon, Flipkart, Shopify, WooCommerce, IndiaMART and Myntra) and AI (how AI agents, LLMs and tokens work, and how to use Sales 360). "
  "Q: Our team is used to offline selling. Is that a problem? A: No, that is exactly the case this is built for. "
  "Q: Do we have to use the Sales 360 software? A: The professionals are trained on Sales 360 and are supplied together with it. If you only need the software, see the Sales 360 page. "
  "Q: Where do they work? A: Online, for your business."),
 ("FAQ-SALES-TEAM-2", "Sales Team FAQ: roles, pricing and getting started", "FAQs", "/salespro",
  "Q: Which roles can we choose from? A: Sales Executive, Sales Leader, Sales Manager and Sales Head. Tell us what your sales team needs and we will suggest the right mix. "
  "Q: What should we think about before outsourcing sales? A: Be clear about your goals, choose a partner with the right skills rather than just the lowest cost, and be ready to take an active part: share your products, targets and feedback. "
  "Q: How is it priced? A: Pricing depends on the role, the number of professionals and the scope of work. We share a clear quote after a short conversation. "
  "Q: Is outsourcing right for every company? A: No. It depends on your goals, such as reaching more buyers online, lowering the cost of sales or entering new markets. "
  "Q: How do we get started? A: Use the request form or book a short call. Tell us what you sell and what your team needs, and we will suggest the roles and the way to start."),
 ("FAQ-GETTING-STARTED", "Getting started FAQ", "FAQs", "/contact",
  "Q: Can I explore without booking a meeting or getting sales calls? A: Yes. The 'I'm just exploring' option on the Contact page runs a private 2-minute Revenue Leak Self-Check without submitting a phone number or triggering follow-ups. "
  "Q: Can we start with just one service before adopting the full ecosystem? A: Yes. Every pillar (Sales 360, Marketing, AI Automation, and Tech & Cloud) can be engaged standalone or integrated together. "
  "Q: Do you integrate with our existing CRM, e-commerce store, or ERP? A: Yes. We connect with WooCommerce, Shopify, HubSpot, Zoho, Salesforce, IndiaMART, Tally/ERP workflows, and custom APIs."),
 ("GUIDE-PLAN-FIT", "Sales guidance: matching a business to a plan", "Sales guidance", "/pricing",
  "The Pricing page matches a business to a plan by its stage and goals. "
  "Stage 1, be visible to online buyers (\"I am not easy to find online yet\"): Starter. "
  "Stage 2, get leads and customers (\"I need more leads and customers\"): Growth. "
  "Stage 3, automate marketing (\"My marketing is too manual\"): AI Marketing. "
  "Stage 4, automate revenue (\"I want to automate sales and revenue\"): AI Sales. "
  "Beyond the four stages: customised agentic AI automation built around the customer's own systems (Enterprise, Contact Sales). "
  "Goals to ask about: be found on Google, maps and AI answers; look credible and consistent on social media; run ads and bring in qualified leads; reach leads on email and WhatsApp; automate content, SEO and campaigns with AI; have an AI agent answer leads on the website and WhatsApp; let AI agents make and take calls and run video consultations; follow up, negotiate and collect payments automatically. "
  "Optional add-ons listed: E-commerce Store Management, ₹25,000 / store / month; Website Maintenance, ₹7,500 / month; AI Voice Calling Agents (Inbound & Outbound), ₹25,000 / month; AI Video Sales Agents, ₹50,000 / month. "
  "Each stage builds on the one before, and a customer can start with one individual service and move to a plan later."),
 ("GUIDE-COMMERCIALS", "Sales guidance: how Sales360 services are billed", "Sales guidance", "/pricing",
  "All public prices are in Indian rupees. Business plans are billed monthly or annually; annual pricing equals ten months at the monthly price. Individual services are priced per unit or per month. "
  "Agent services include a fair allowance of platform usage (API calls, call minutes, credits or tokens); usage above the allowance is billed separately, and the proposal states the allowance. "
  "The proposal shows applicable taxes and confirms payment terms. Ad spend is paid to the ad platforms and is separate from Sales360 fees. "
  "Sales 360 is delivered and billed as implementation (setup, configuration and integrations), subscription (platform and agents), usage (messages, calls and AI usage within the allowance) and optional managed services. "
  "Enterprise scope, development fees and ongoing monthly costs are agreed after discovery. Sales Team pricing depends on the role, the number of professionals and the scope of work. "
  "The public site does not publish discounts beyond the annual two months free; any other price, discount or term needs staff confirmation."),
 ("GUIDE-AI-GOVERNANCE", "Sales guidance: what the AI does and what people approve", "Sales guidance", "/sales",
  "As described on the Sales 360 page. AI handles: first response, qualification, follow-up, reminders, quote drafts and reporting. "
  "Humans approve: pricing exceptions, discounts, contracts, sensitive messages and brand claims. "
  "Automatic escalation happens when the buyer asks to negotiate, a high-value deal appears, a complaint is raised, or the AI is not confident. "
  "Controls: approval gates, a full activity log and human override that is always on. "
  "Agents answer only from the customer's approved knowledge (verified prices, catalogue sheets and sales policies) and do not guess prices or terms. "
  "Onboarding steps: connect the catalogue, CRM and channels; teach products, pricing, processes and sales policies; test on real scenarios; launch with guardrails; improve from every conversation."),
]

def rows():
    out = []
    for slug, title, category, page, desc, includes, price, billing, ktitle in CATALOGUE:
        url = BASE + page
        out.append({
            "reference": f"PRD-S360-{slug}", "module": "products", "title": title, "owner_name": "Unassigned",
            "team": "Sales", "source": "Sales360 website", "status": "Active", "amount": 0,
            "is_demo": False, "environment": "Test",
            "details": {"category": category, "description": desc, "includes": includes,
                        "listed_price": price or "Not published: quotation required", "quotation_required": price is None,
                        **({"billing": billing} if billing else {}), "currency": "INR",
                        "source_url": url, "source_id": f"sales360-site:{slug.lower()}", "import_batch": BATCH,
                        "retrieved_on": RETRIEVED}})
        content = f"{desc} Includes: {'; '.join(includes)}. " + (f"Public price: {price}. " if price else "No public price is listed. ") + (billing or "")
        out.append(knowledge(f"PRODUCT-{slug}", ktitle or title, "Products/services", page, content.strip(), title))
    for slug, title, category, page, content in KNOWLEDGE:
        out.append(knowledge(slug, title, category, page, content, None))
    return out

def knowledge(slug, title, category, page, content, service):
    assert len(content) <= 1600, (slug, len(content))  # AI retrieval reads the first 1,600 characters
    return {
        "reference": f"KB-S360L-{slug}", "module": "knowledge", "title": title, "owner_name": "Speedup AI Administrator",
        "assigned_to": OWNER_ID, "team": "Sales", "source": "Sales360 public website", "status": "Published",
        "approval_state": "Approved", "amount": 0, "is_demo": False, "environment": "Test",
        "details": {"category": category, **({"service": service} if service else {}), "content": content,
                    "source": BASE + page, "version": 1, "file_type": "text/plain", "private_customer_data": False,
                    "source_id": f"sales360-site:kb:{slug.lower()}", "import_batch": BATCH, "retrieved_on": RETRIEVED,
                    "approved_on": RETRIEVED,
                    "approval_basis": "Owner instruction of 24 Dec 2026 to load verified public Sales360 website content; text checked against the rendered public page.",
                    "approved_scope": "Public website statements only. Not a commitment on price exceptions, discounts, timelines or results.",
                    "publication_status": "Published", "ai_use_status": "Available to AI enquiry review"}}

def call(method, path, body=None, prefer=None):
    url = os.environ["SUPABASE_URL"].rstrip("/") + "/rest/v1/" + path
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    if prefer: headers["Prefer"] = prefer
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None, headers=headers, method=method)
    with urllib.request.urlopen(req) as res:
        text = res.read().decode()
        return json.loads(text) if text else None

def main():
    data = rows()
    refs = [r["reference"] for r in data]
    assert len(set(refs)) == len(refs)
    print(f"prepared: {sum(r['module']=='products' for r in data)} products, {sum(r['module']=='knowledge' for r in data)} knowledge")
    if "--dry-run" in sys.argv: return
    quoted = ",".join(f'"{r}"' for r in refs)
    existing = {r["reference"]: r for r in call("GET", "command_records?select=id,reference,title,details&reference=in.(" + urllib.parse.quote(quoted) + ")")}
    created = updated = unchanged = kept = 0
    for row in data:
        old = existing.get(row["reference"])
        if not old:
            call("POST", "command_records", row, "return=minimal"); created += 1; continue
        if old["title"] == row["title"] and old["details"] == row["details"]:
            unchanged += 1; continue
        edits = call("GET", f"command_activity?select=id&record_id=eq.{old['id']}&actor_id=not.is.null&limit=1")
        if edits or (old["details"] or {}).get("import_batch") != BATCH:
            kept += 1; continue  # a staff member changed it: leave their version alone
        call("PATCH", f"command_records?id=eq.{old['id']}", {"title": row["title"], "details": row["details"]}, "return=minimal"); updated += 1
    print(f"created {created}, updated {updated}, unchanged {unchanged}, kept staff-edited {kept}")

if __name__ == "__main__":
    main()
