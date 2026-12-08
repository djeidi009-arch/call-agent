# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
For now one user: Nikita, a Russian speaker living in Vietnam, using it as a personal tool. It will be shown publicly (portfolio, maybe open source / Product Radar), so it must look and read like a public product for people who live in a country whose language they don't speak and need to phone local companies: building management, delivery, agencies, clinics. They sit at a desktop (Mac) while the call runs; a phone browser is secondary.

## Product Purpose
Решала phones a company on the user's behalf, in Vietnamese or English, speaking as the user. While the call runs, the user reads a live Russian translation, steers the agent with hints and quick commands, and gets a summary when the call ends. Success: the call reaches its goal without the user speaking the language.

## Positioning
A voice agent that makes the call itself, while the person stays in control in real time through their own language. Not a translator app and not a call-center tool.

## Operating Context
- Before a call: the user writes the goal and the facts the agent may share (only when asked), picks language, company and number.
- During a call: transcript in Russian with the original underneath, agent state (speaking / thinking), hints that are spoken at the next pause, quick commands (ask price, ask to repeat, confirm agreements, end politely, hang up), listen-in audio.
- After: summary, history of calls.
- "AI Dialog" is a test mode where two AI agents talk (the second plays the company with a persona); real calls go through telephony.

## Capabilities and Constraints
- Backend: FastAPI + SQLite + WebSocket events; agent on LiveKit + Gemini Live. The UI talks to `/api/*` and `/ws` only.
- UI language: Russian. Call languages: Vietnamese, English.
- Runs locally in Docker on the user's Mac (localhost:8000).
- Stack for the UI: React + Vite + Tailwind + shadcn-style components, React Bits-style motion, morphicons (user's choice, 2026-12-08).

## Brand Commitments
- Name: Решала. Must be portfolio-worthy (the user is a product designer).
- Visual references the user made binding (2026-12-08): light, airy inbox/chat consoles in the style of Dribbble shots "AI Agent Console" (Logistics), "AI Outreach Inbox" and "Dialin": soft grey ground, white rounded panels, three-column inbox layout, chat bubbles, a tinted AI suggestion card above the composer.

## Evidence on Hand
No real customers, testimonials or metrics. Demo content must be labelled as an example.

## Product Principles
1. The call comes first: what is being said right now is always the most visible thing.
2. Russian first, original second: translation is primary, the source language is always one glance away.
3. Steering is instant: a hint or command is one action away during a live call.
4. Nothing is said that the user didn't allow: facts are shared only on request.

## Accessibility & Inclusion
WCAG AA contrast, keyboard operable, respects reduced motion.
