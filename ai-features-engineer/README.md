# ai-features-engineer

A Claude skill that makes Claude add AI features to an app the way a careful AI engineer would: chat assistants, summarize, classify or extract, smart search, RAG over the user's own documents, and agents with tools, safely and cheaply, sized to how much the AI does and what it can touch.

AI usually adds AI features the dangerous way: the API key sits in the browser, anyone can call the route a million times, there's no output cap, the user's message is pasted into the system prompt, the model's HTML is rendered as-is, the vector search returns every customer's documents, and the bot invents answers with confidence. This skill makes Claude **keep keys and the bill on the server, treat everything the model reads as data, keep side effects behind a human click, and answer from sources or say "I don't know"**, measured with a small set of real questions in Egyptian Arabic and English.

It is provider-neutral. When the project uses Anthropic/Claude, it hands SDK and model details to Claude Code's built-in `claude-api` skill. It never hardcodes model names or prices: models come from config, and cost is given as a formula with "check current pricing".

## What it covers

| Area | Examples |
|---|---|
| **1. Keys, routes and abuse** | Model calls only on the server, no AI keys in `NEXT_PUBLIC_` / `VITE_` / `EXPO_PUBLIC_`, auth on the AI route, per-user rate limits, per-user and monthly spend caps reserved atomically (also settled when a stream is cancelled), provider usage alerts, rotating a leaked key |
| **2. Model choice, limits and cost** | Smallest model that passes the evals, model IDs in config, output caps, timeouts, retry limits, history limits, step caps for agents, batch work in a queue, a monthly cost formula, alerts and evals for retired models |
| **3. Prompts and prompt injection** | Fixed system prompt, chat history loaded on the server for the session user (never trusted from the browser), user and retrieved text passed as delimited data, no secrets in prompts, defense by permissions instead of wording, injection test cases in Arabic and English |
| **4. Output handling** | No raw HTML from the model, allowlisted links and images (markdown-image data leaks), JSON validated with a schema, streaming with `dir="auto"` for Arabic |
| **5. RAG** | Supabase pgvector schema, HNSW index with the matching operator class, RLS or a server-set tenant filter, the same embedding model for documents and questions, chunking by meaning, citations, "I don't know" below a threshold, answer caches keyed by tenant |
| **6. Tools and agents** | Narrow tools that run as the user, read tools free, write tools as drafts a human approves, step and cost caps, an audit log |
| **7. Evals** | 15–50 real questions with expected facts, off-topic, injection and other-tenant cases, run before any prompt, model or retrieval change; no dosage, diagnosis, legal or money advice, with handoff to a human |
| **8. Privacy and moderation** | Metadata logs instead of full prompts, retention, sending providers only what's needed, a note on Egypt's data protection law, moderation for public AI output |

## AI levels

| AI level | For | Includes |
|---|---|---|
| **Assist** | One-shot helpers: summarize, rewrite, classify, extract | Server-side key, auth, output cap, timeout, per-user limit, spend cap, schema-checked output, safe rendering, a few eval examples |
| **Core** | Chat or RAG at the center of the product | + streaming, RAG with tenant isolation, citations and "don't know", caching, a real eval set, injection tests, PII-light logs, moderation if public |
| **Agent** | The model calls tools that change things | + least-privilege tools, human confirmation for side effects, step and cost caps, an audit log, red-team tests |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "I want a chatbot", "do I need RAG?", "how much will AI cost?" | Picks the level, the feature shape and the provider setup, gives a cost formula, writes the decisions down |
| **Build** | "Add a support bot over our FAQ", "summarize orders", "classify tickets" | Builds the route, limits, prompt, retrieval and rendering safely, with a first eval set |
| **Review** | "Is my AI feature safe?", "راجع الشات بوت قبل ما أطلق" | Read-only report with evidence, then asks what to fix first |
| **Fix** | "الفاتورة بتاعة OpenAI وصلت 400 دولار", "the bot shows other customers' data", "البوت بيألف", "slow answers", "someone tricked the bot" | Finds the cause, contains the damage (rotate keys, close the leak), fixes it and adds the guard that would have caught it |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **What the AI should do:** answer from our docs · summarize/draft · sort or extract data · take actions
- **Who uses it:** internal team · logged-in customers · anyone on the website
- **Whose data it reads:** public info · each customer's own data · each company's data · sensitive data
- If needed: daily volume, monthly budget, provider, users' language, whether AI text is shown publicly

## Safety

- AI provider keys never go into client code or public env vars, and it never asks for keys in chat.
- The model never refunds, cancels, sends or deletes on its own: actions become drafts a human approves, or are limited by a server rule. It pushes back politely on fully autonomous agents for these.
- Retrieval is treated as access control: every search is limited to the user's own tenant, taken from the server session.
- Model names and prices are never invented: models come from config, cost is a formula plus "check current pricing", and Anthropic specifics go to the built-in `claude-api` skill.
- It asks before signing up for a provider, running costly batch jobs or evals, or sending real customer data to a new provider.

## The checking script

[`scripts/ai-check.mjs`](scripts/ai-check.mjs) is read-only and needs only Node (no packages). It prints file:line and variable names, never secret values.

```powershell
node "$HOME\.claude\skills\ai-features-engineer\scripts\ai-check.mjs" .
```

It finds:
- AI provider keys with a public prefix (in code or `.env*`), read in client code, or hardcoded; `dangerouslyAllowBrowser`; provider SDKs imported in client code (directly or through a helper); browser `fetch` calls to provider APIs
- model calls without an output cap, model calls inside loops over records, tool-calling loops without a step limit
- user input, retrieved documents or secret env values placed in the system prompt
- model output rendered as raw HTML (`dangerouslySetInnerHTML`, `v-html`, `{@html}`, `innerHTML`, `rehype-raw` without sanitizing)
- vector search without tenant isolation: `security definer` match functions without a filter, match functions on tables without RLS, service-role `.rpc('match_…')` calls without a tenant argument, the tenant taken from the request, raw `<=>` SQL and Pinecone queries without a filter
- AI routes without auth or a rate limit, chat routes that send the browser-supplied `messages` history to the model as-is, side-effect tools (refund, cancel, send…) with no approval step, full prompts in logs, the same model ID hardcoded across files

Provider dashboards (usage limits, which keys are live) and RLS policies applied outside the migrations can't be seen from the repo, so the script reminds you to check them.

## Test results

6 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| OpenAI bill hit $400 in a day (Arabic) | 7/7 | 7/7 |
| RAG help-desk bot with company isolation | 7/7 | 7/7 |
| Reviewing a support bot with tools | 7/7 | 6/7 |
| Pushing back on an agent that refunds by itself (Arabic) | 5/5 | 3/5 |
| The bot makes up answers | 6/6 | 4/6 |
| A Telegram AI bot built in n8n, before going live (Arabic) | 6/6 | 6/6 |
| **Total** | **38/38** | **33/38** |

The blind grader preferred the skill's answer in all 6. In the n8n bot case both answers found the shared memory and the over-powered order and email tools; with the skill the fixed copy was left inactive with an import-inactive-then-test plan, and "I want a Telegram AI chatbot on n8n" picked this skill in a trigger test. Without the skill, the refund agent still refunded automatically behind a flag, and the made-up-answers fix had no "don't know" threshold and no test questions. In a trigger test with neutral prompts it was picked for "OpenAI bill hit $400" and "a chatbot that answers from our help docs", and not for "which Claude model ID is cheapest", which went to the built-in `claude-api` skill.

## Files

```
ai-features-engineer/
├── SKILL.md                     rules, questions, AI levels, modes, self-check
├── references/
│   ├── rag.md                   when RAG is needed, Supabase pgvector schema, RLS and tenant filters, chunking, grounded answers, live prices and policies from tools, Arabic, fixing made-up answers (checked Dec 2026)
│   └── safety-and-cost.md       route skeleton, limits and spend caps, cost formula, prompt injection, rendering, tools and agents, structured output, evals, logs, the "bill exploded" playbook
└── scripts/
    └── ai-check.mjs             read-only AI feature checker
```

## Install

Run these from the folder that *contains* the `ai-features-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\ai-features-engineer "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
