# Design

The visual system of the Решала web console (`web/ui`). Tokens live in `web/ui/src/index.css` (`@theme`); this file explains them.

## World

A calm, light inbox console. Soft cool-grey ground, white rounded panels, hairline dividers. Green belongs to the agent: its chat bubbles, the primary action and the mint hint/summary cards. The company speaks in white bubbles. Everything else stays neutral so the conversation leads.

## Color

| Token | Hex | Use |
|---|---|---|
| ground | #ECEEF1 | page behind panels |
| canvas | #F6F7F9 | transcript area, inputs on white, quiet fills |
| panel | #FFFFFF | panels, company bubbles |
| line / line-strong | #E5E7EB / #D6D9DF | dividers / field borders |
| ink | #15171A | text, send button |
| muted | #5B606B | secondary text (≥4.5:1 on white and canvas) |
| faint | #686D77 | placeholders, timestamps |
| brand | #157347 | agent bubbles, primary buttons, live state |
| brand-hover | #0F6239 | hover / pressed |
| brand-soft / brand-tint / brand-line | #E6F4EC / #F2FAF5 / #BFE3CD | mint cards, selected list row, hint chips |
| brand-ink | #0B4A2B | text on mint |
| on-brand-soft | #D3EEDE | original-language text inside green bubbles |
| danger / danger-soft | #C8362A / #FDEEEC | end call, hang up, errors |
| warn / warn-soft | #9A5B06 / #FDF3E1 | dialing, setup warnings |

Contact avatars take one of six soft tints by name hash (`lib/format.ts`).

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
