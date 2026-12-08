---
version: 1
slug: "web-ui"
primary_target: "web/ui"
related_targets: []
---

# Call console (web/ui)

Scope: the whole web app (new call form, live call, history). Mode: Operate. Build path: code-led (app screen).
Audience/job: a non-native speaker running a phone call through the agent, reading Russian, steering with hints.
Constraints: same backend API; Russian UI; desktop-first, phone stacks to one column.

## Direction contract

THESIS: A calm inbox console where the live call reads like a chat in your own language. Refuses the dark "operator cockpit" and the bare form-plus-log default.
OWN-WORLD: Soft cool-grey ground (#ECEEF1, a step darker than first planned so white panels separate), white rounded panels (20px), hairline borders, green as the agent's colour (deep green bubbles, mint AI cards), company in white bubbles. Manrope for everything, tabular numerals for timers. Lucide line icons at 1.75 stroke, morphing via morphicons.
STORY: The user sees which call is live, reads what the company just said in Russian, sees the agent's reply, and nudges it with a hint or a quick command without leaving the conversation.
FIRST VIEWPORT: Left rail (logo, New call, nav, user). Second column: call list with search and status filter. Centre: call header (company, number, live pill with timer, Listen, End), chat transcript, mint "Подсказка" composer card with quick commands above a message bar. Right: goal, facts and call parameters. After the call the summary sits at the end of the transcript in a mint card (adapted from the right panel: it stays visible on mobile, where the right panel is hidden, and fills the space the composer leaves).
FORM: Three-column inbox/chat console (pinned by user references). seed: none (pinned) — "По визуалу хочется приблизиться к чему-то такому" + three Dribbble references (AI Agent Console, AI Outreach Inbox, Dialin).
SIGNATURE: Translation arrives as a word-by-word blur-in over a shimmering "перевожу" placeholder; listen/mute and status icons morph.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
