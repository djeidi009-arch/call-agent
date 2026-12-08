# Design

The visual system of the Решала web console (`web/ui`). Tokens live in `web/ui/src/index.css` (`@theme`); this file explains them.

## World

A calm, light inbox console. Soft cool-grey ground, white rounded panels, hairline dividers. Green belongs to the agent: its chat bubbles, the primary action and the mint hint/summary cards. The company speaks in white bubbles. Everything else stays neutral so the conversation leads.

## Color

Palette Dodger Blue (picked by Nikita, 2026-12-08; scale 50 #EEF9FF, 100 #D8F1FF, 200 #BAE7FF, 300 #8ADAFF, 400 #53C4FF, 500 #2BA8FF, 600 #138DFC, 700 #0D74E8, 800 #125DBB, 900 #155093, 950 #123159). One accent for selection, focus, live status, hints and agent bubbles. Icons are ink/muted. Red and amber only for problems. The only gradient is the primary CTA.

| Token | Hex | Use |
|---|---|---|
| ground | #F1F4F8 | page behind panels |
| canvas | #F6F8FB | transcript area, quiet fills |
| panel | #FFFFFF | panels, company bubbles |
| line / line-strong | #E5EAF0 / #D3DBE5 | dividers / field borders |
| ink | #111827 | text, logo, send button |
| muted / faint | #5B6472 / #768091 | secondary text, icons / placeholders, timestamps |
| brand (600) | #138DFC | accent: selection, focus ring, live dot, counters |
| brand-hover (700) | #0D74E8 | hover / pressed |
| brand-soft / tint / line (100 / 50 / 200) | #D8F1FF / #EEF9FF / #BAE7FF | agent bubbles, selected row, hint panel |
| brand-ink (800) | #125DBB | text on light blue |
| gradient-cta | 500 #2BA8FF → 700 #0D74E8 | primary button only, one per screen |
| danger / danger-soft | #D4493F / #FCEFEE | end call, errors |
| warn / warn-soft | #A8691A / #FBF3E4 | dialing, setup warnings |

Contact avatars take one of four light-blue/grey tints by name hash (`lib/format.ts`).

## Type

Helvetica Neue (system stack: "Helvetica Neue", Helvetica, Arial), one family, chosen by Nikita. Base 14px. Steps: 12 (meta), 13 (secondary, labels), 14 (body), 15 (bubble text, goal), 17 (headers), 26 (page title). Weights 500/600/700. Timers and counts use tabular numerals (`.tabular`).

## Shape and depth

Panel radius 20px, cards 18–22px, controls 12px (`rounded-xl`), pills full. Bubbles 20px with the corner nearest the speaker cut to 6px. Shadows are soft and offset: `--shadow-panel`, `--shadow-pop`. No halos.

## Components

shadcn-style primitives in `src/components/ui` (Button variants default/ink/outline/soft/ghost/danger/danger-soft; Input/Textarea/NativeSelect/Field; Switch; Tabs; Tooltip), built on Radix.

## Motion

- Signature: a translation arrives word by word out of a blur (`bits/BlurText`, after React Bits); while waiting, "Перевожу…" shimmers (`bits/ShinyText`).
- Icons that change state morph (morphicons): listen ↔ mute, details panel open ↔ closed.
- New bubbles rise 8px and fade in; disclosure panels animate height. Easing `--ease-out-expo`. `prefers-reduced-motion` turns it all off.

## Layout

Desktop: sidebar (220) · call list (300) · conversation (fluid) · details (300, from xl). Under lg the sidebar becomes a top bar; under md the list and the conversation are separate screens with a back button.
