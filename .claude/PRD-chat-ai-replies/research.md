# Research: AI reply layers in support chat (2026-12-15)

Claims marked _secondary_ came from third-party coverage or a search summary, not the primary
page. Claims marked _not verified_ could not be confirmed.

## How large companies do it

**Vercel**
- Support agent answers from the website, docs and help articles. A "Create Case" option stays
  visible at every step; if the AI cannot resolve it, the human form is pre-filled from the
  conversation. Rolled out internally, then 50%, then 100%. 31% of tickets resolved by AI, 42%
  faster first response.
  https://vercel.com/blog/transforming-customer-support-with-ai-how-vercel-decreased-tickets
- Community agents triage and route, but "every substantial answer still comes from our team".
  https://vercel.com/blog/keeping-community-human-while-scaling-with-agents
- Five guardrails: validate untrusted input (tool results included), scope tool permissions
  outside the model, gate irreversible actions on approval, enforce loop and cost ceilings,
  validate output before it reaches the user.
  https://vercel.com/i/five-ai-agent-guardrails-production
- _Not verified_: v0 and docs assistant internals.

**Supabase**
- The AI assistant uses database structure and metadata, not database contents; consent can be
  withdrawn in settings. https://supabase.com/privacy
- _Secondary_: opt-in tiers of disabled, schema only (default), schema + logs, schema + logs +
  data.
- _Not verified_: how the docs "Ask AI" search works.

**Google (Conversational Agents / Dialogflow CX)**
- Each grounded answer gets a confidence level; below a chosen floor the agent returns nothing
  and a no-match event fires.
  https://docs.cloud.google.com/dialogflow/cx/docs/concept/data-store/settings
- Banned phrases, safety filters, and a prompt security check that rejects malicious queries.
  https://docs.cloud.google.com/dialogflow/cx/docs/concept/agent-settings
- Asking for a human fires a built-in escalation event.
  https://docs.cloud.google.com/agent-assist/docs/handoff-cx

**Reference points**
- Intercom Fin (_secondary_): retrieval over your content, a pre-answer scope filter, a
  post-generation groundedness check. https://www.intercom.com/help/en/articles/9929230-the-fin-ai-engine
- Klarna (_secondary_): claimed two-thirds of chats handled by AI in 2024; in 2025 its CEO said
  quality had dropped and a human must always be available.
- Moffatt v. Air Canada, 2024 BCCRT 149 (_secondary_): the airline was liable for its chatbot's
  misstatement of policy. Bot statements are the company's statements.

## Singapore PDPA

- PDPC Advisory Guidelines on Use of Personal Data in Generative AI, 20 Jul 2026 (_secondary_,
  law-firm summary): the deployer bears primary responsibility; a provider processing on its
  behalf is a data intermediary.
  https://www.allenandgledhill.com/mm/publication/articles/33390/pdpc-issues-advisory-guidelines-on-use-of-personal-data-in-generative-ai
- IMDA Transparency Guidelines for Generative AI Chatbots, 20 Jul 2026: voluntary; cover
  customer-service chatbots; ask for a "chatbot info card" (what it can and cannot do,
  reliability, data handling, how to report issues), linked at first use and reachable in chat.
  https://www.imda.gov.sg/-/media/imda/file/emerging-technologies-and-research/artificial-intelligence/transparency-guidelines-for-generative-ai-chatbots.pdf
- Transfer limitation (_secondary_): the overseas recipient must be bound by legally enforceable
  obligations giving protection comparable to the PDPA; this stays the organisation's duty.
- Retention (_secondary_): no fixed period; stop retaining when the purpose ends (s 25).
- Breach (_secondary_): notifiable if significant harm is likely or 500+ individuals are
  affected; notify PDPC within 3 calendar days of assessing it as notifiable.
- _Not verified_: the access-request response period; current official wording of the purpose
  limitation and notification obligations.

## Anthropic Claude API

- Inputs and outputs deleted within 30 days.
  https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data
- Not used for training without express permission.
  https://platform.claude.com/docs/en/manage-claude/api-and-data-retention
- No Singapore or APAC processing option; `inference_geo` is `global` or `us`.
  https://platform.claude.com/docs/en/manage-claude/data-residency
- Data Processing Addendum with Standard Contractual Clauses is part of the Commercial Terms
  (_secondary_). https://www.anthropic.com/legal/data-processing-addendum
- Support-agent guide: sample interactions, a guardrails block, tools; targets of 95% on-topic
  and 95% escalation accuracy.
  https://platform.claude.com/docs/en/about-claude/use-case-guides/customer-support-chat
- Injection: untrusted content only in tool results, least-privilege tools, red-team.
  https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/mitigate-jailbreaks

## Labelling AI and people

- Intercom: per-message "AI Agent" label and an intro message; its test found the intro did not
  lower resolution rate and raised satisfaction.
  https://fin.ai/help/en/articles/11847955-ai-agent-disclosure
- Zendesk: check business hours before escalating; when closed, say so and give follow-up
  options. https://support.zendesk.com/hc/en-us/articles/8357749686554-Setting-operating-hours-for-advanced-AI-agents

## Claude API details this build relies on (checked 2026-12-16)

From the Claude API reference bundled with Claude Code, not from a web page; recheck against the
live docs if a call is refused.

- Claude Opus 5.5 (`claude-opus-5-5`, the only model in `lib/ai/models.ts`): $4 / $20 per million
  input / output tokens, cache reads $0.20. Thinking cannot be turned off; `output_config.effort`
  defaults to `medium`, so the chat sets `low` explicitly.
- Opus 5.5 returns a 400 for forced `tool_choice` (`any` or `tool`). Use `auto`, `strict: true`
  tools (`additionalProperties: false`, `required`), and say in the prompt when to call a tool.
- `stop_reason: "refusal"` arrives as HTTP 200; check `stop_reason` before reading `content`. The
  platform's existing calls opt into server-side fallbacks with
  `betas: ["server-side-fallback-2026-07-01"]` and `fallbacks: "default"`.
- Per-request `{ timeout, maxRetries }` options override the client's; a timeout is retried, so
  wall-clock can reach `timeout × (maxRetries + 1)`.
- Prompt caching is a prefix match (tools, then system, then messages); a prefix below the model's
  minimum cacheable length silently does not cache. Verify with `usage.cache_read_input_tokens`.
- Parallel tool calls: return every `tool_result` of a turn in one user message.

## Routing and narrow experts (2026-12-17)

Fetched and read:

- Anthropic, "Building effective agents" (anthropic.com/engineering/building-effective-agents).
  Routing "classifies an input and directs it to a specialized followup task", with customer
  service queries as its example. On guardrails: one model instance handles the query while another
  screens it, which "tends to perform better than having the same LLM call handle both guardrails
  and the core response." It also recommends "finding the simplest solution possible".
- Anthropic, "How we built our multi-agent research system"
  (anthropic.com/engineering/multi-agent-research-system). Agents use about 4x the tokens of a
  chat and multi-agent systems about 15x; a poor fit when every agent needs the same context. This
  is why the Experts here never call each other.
- Intercom, "The Fin AI Engine" (intercom.com/help/en/articles/9929230). Three phases: refine the
  query and run safety filters; retrieve and generate; validate the answer against the knowledge
  sources before sending. The pipeline here has the same three, with the validation done by fixed
  rules.
- Anthropic's customer support guide (platform.claude.com, use-case guides) points to separate
  input and output guardrails for a support chat.

Not loaded: Fin's own documentation on how admins edit its guidance (the URL tried returned 404),
so nothing here rests on it.

Model prices used (from the `claude-api` skill's table, cached 2026-11-03): Claude Haiku 5.5 $0.10
input and $0.50 output per million tokens; Claude Opus 5.5 $4 and $20. Check the live pricing page
before slice 12 adds Haiku to `AI_MODELS`. Superseded 2026-12-17: the owner chose Opus 5.5 for
every model step, so Haiku is not added.

