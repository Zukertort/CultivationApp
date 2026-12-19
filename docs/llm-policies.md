# The finalists' API data policies

Read on Dec 18, 2026, for rulings 273 and 289: no real log goes to a provider before the designer approves its
policy. Approving one means adding its model to `APPROVED_FOR_REAL` in `apps/server/src/llm.ts`; nothing else lets a
real log out. **Approved: Grok 4.7 only (the designer, Dec 18, 2026, ruling 298)**, with Zero Data Retention if the
account allows it, the standard 30 days otherwise. These are the published terms, not legal advice, and they change: read them again before approving.

| Finalist | Trains on API content | Keeps it | Price per 1M tokens, in / out | Recommendation |
| --- | --- | --- | --- | --- |
| Claude Opus 5.5 | No, by contract | Not by default, at most 30 days; longer if flagged | $4 / $20 | Approve |
| Claude Fable 5.2 | No, by contract | 30 days, always (a "Covered Model") | $8 / $40 | Approve |
| Grok 4.7 | No, unless you permit it | 30 days; none with Zero Data Retention on | $2 / $6 | Approve, with Zero Data Retention on |
| Gemini 4 Carbon (paid) | No, only with billing active | 55 days | $4 / $20 | Approve, with a billing-enabled project |
| Kimi K3.1 Pro | **Yes, by default** | No period given | not found on the page read | Don't approve as it stands |

## Claude (Opus 5.5, Fable 5.2)

- "Anthropic may not train models on Customer Content from Services."
  ([commercial terms](https://www.anthropic.com/legal/commercial-terms))
- "Conversation content (your prompts and Claude's outputs) is not retained by default. The exception is Covered
  Models, which require 30-day retention." Fable 5.2 is one of them; Opus 5.5 isn't.
  ([API data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention))
- The privacy center is more cautious: API inputs and outputs are deleted "within 30 days"; flagged ones are kept up to
  2 years, their safety scores up to 7.
  ([privacy center](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data))
- For Covered Models "no Anthropic personnel can read your retained conversations" by default; a review goes through
  logged access, for example after a safety flag.
  ([Covered Models](https://support.claude.com/en/articles/15425996))
- Claude wrote this page and is the maker's model: weigh the recommendation with that in mind.

## Grok 4.7

- The company "never trains on your API inputs or outputs without your explicit permission". Requests and responses are
  kept "for 30 days for auditing purposes" and then deleted. Zero Data Retention can be switched on by a team admin in
  the console (Team Settings); every answer then carries the header `x-zero-data-retention: true`.
  ([security FAQ](https://docs.x.ai/developers/faq/security))
- Don't accept free credits offered in exchange for data sharing. Their enterprise FAQ, which couldn't be opened
  directly, is said to mention such offers.

## Gemini 4 Carbon

- Gemini 4 Argon, the finalist of ruling 273, is retired: since Dec 15, 2026 its requests go to Gemini 4 Carbon, and
  new projects can't call it. ([models](https://ai.google.dev/gemini-api/docs/models))
- On paid services "Google doesn't use your prompts … or responses to improve our products". The API counts as paid
  "only when accessing the API through a Cloud Project associated with an active billing account".
  ([terms, effective March 23, 2026](https://ai.google.dev/gemini-api/terms))
- Prompts, context and output are kept 55 days to detect abuse; flagged content may be read by authorized Google
  employees. ([usage policies](https://ai.google.dev/gemini-api/docs/usage-policies))
- The free tier is the opposite: what is sent may be used to improve products and read by people. It stays test-only.

## Kimi K3.1 Pro

- "We may use Content to provide, maintain, develop, support, and improve the Services … Customer who requires
  restrictions on the use of Customer Content for training or improving Moonshot AI models may contact Moonshot AI …
  Unless otherwise expressly agreed in writing, Customer Content may be used for the foregoing purposes."
  ([terms of service, July 30, 2026](https://platform.kimi.ai/docs/agreement))
- The privacy policy says user content is processed "including training and optimizing our artificial intelligence
  models", and that you may ask to opt out by contacting them. It gives no retention period for API content.
  ([privacy policy, Nov 25, 2026](https://platform.kimi.ai/docs/agreement/userprivacy))
- A help page is reported to say the opposite, that API content isn't used for training
  ([help page](https://www.kimi.com/help/kimi-api/api-data-security)); its text didn't load here, and the terms are
  what binds.
- Ways forward: leave Kimi out of the real week; compare it on a scenario week only; or get the opt-out in writing.
