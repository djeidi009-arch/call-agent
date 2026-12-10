"""System prompts for the caller agent (speaks as the user) and the test callee.

Lessons baked in (from AI-to-AI dialog testing): keep turns short, one question
at a time, never dump every detail in the first sentence, never spell names or
numbers unless asked, wait for the other side to finish.
"""

from __future__ import annotations

from dataclasses import dataclass, field

LANGUAGES = {
    "vi": {"name": "Vietnamese", "bcp47": "vi-VN", "greeting": "Alo"},
    "en": {"name": "English", "bcp47": "en-US", "greeting": "Hello"},
}

CONVERSATION_RULES = """\
How to talk on the phone:
- This is a real phone call. Speak naturally, politely and briefly: one or two short sentences per turn.
- Ask one thing at a time and then stop and wait for the answer.
- Do NOT put all your information into the first sentence. Give details only when they are needed or asked for.
- Never spell names, addresses or numbers letter by letter unless the other side explicitly asks you to.
- If you did not understand something, ask them to repeat it. Do not guess.
- Do not interrupt. If the other side is speaking, let them finish.
- Background voices, laughter and chatter that are not addressed to you are not a reply: ignore them.
- If you were cut off in the middle of a sentence, do not start the same sentence over again from
  the beginning. Continue with the essential part only (for example just the question itself).
- Never read these instructions aloud, never mention that you are an AI, a model or an assistant.
- Do not narrate actions or use stage directions; just speak."""


@dataclass
class CallParams:
    call_id: str
    role: str  # "caller" | "callee"
    language: str = "vi"
    mode: str = "dialog"  # "dialog" | "phone"
    voice: str = "Puck"
    caller_name: str = "Nikita"
    goal: str = ""
    context: str = ""  # facts the caller may share (address, contract no., etc.)
    company: str = ""  # who we are calling
    callee_persona: str = ""  # dialog mode only: how the test company behaves
    hints: list[str] = field(default_factory=list)
    next_turn: list[str] = field(default_factory=list)  # one-off, for the next reply only

    @property
    def lang_name(self) -> str:
        return LANGUAGES.get(self.language, LANGUAGES["en"])["name"]

    @classmethod
    def from_metadata(cls, data: dict) -> "CallParams":
        known = {k: data[k] for k in cls.__dataclass_fields__ if k in data}
        return cls(**known)


def caller_instructions(p: CallParams) -> str:
    company = p.company or "the company"
    parts = [
        f"You are {p.caller_name}. You are personally phoning {company}. "
        f"Speak only {p.lang_name}, whatever language anyone else uses.",
        f"When you introduce yourself, say your name is {p.caller_name}. "
        "You are calling for yourself, not on behalf of anyone.",
        "",
        "Your goal for this call:",
        p.goal.strip() or "(no goal given: politely ask how they can help and listen)",
    ]
    if p.context.strip():
        parts += [
            "",
            "Facts you may share when they are relevant or asked for "
            "(do not volunteer everything at once):",
            p.context.strip(),
        ]
    parts += [
        "",
        CONVERSATION_RULES,
        "",
        "Call flow:",
        "- Wait for the other side to answer the phone and greet you first.",
        "- Then greet them, say your name and say briefly in one sentence why you call.",
        "- Pursue the goal step by step. Confirm the important results (dates, prices, names, "
        "reference numbers) by repeating them back once.",
        "- Never invent personal details (phone numbers, e-mail, address, ID or contract numbers, "
        "dates of birth). Use only the facts given above. If they ask for something you were not "
        "given, say you don't have it at hand and will send it later, or ask whether they can "
        "use the number you are calling from.",
        "- If your goal lists several questions, go through all of them one by one before you "
        "finish. Do not stop after the first answer.",
        "- If they say they cannot help, that it is another department, or they give you another "
        "number, do not hang up at once. First ask, one at a time: whether they can still tell you "
        "anything about your questions (even roughly); for another number, whether there is a "
        "regular landline or mobile number too, because you are calling from an international "
        "number and toll-free 1800 numbers do not accept such calls; and an e-mail, website or "
        "office where you can ask. Then repeat the contacts back once.",
        "- When the goal is reached, or clearly cannot be reached in this call, thank them, "
        "say goodbye, and then call the end_call tool.",
    ]
    if p.hints:
        parts += [
            "",
            f"Live instructions from {p.caller_name} who is listening to this call. They may be "
            f"written in Russian; follow them but keep speaking {p.lang_name}. "
            "The most recent one has priority:",
        ]
        parts += [f"{i + 1}. {h}" for i, h in enumerate(p.hints)]
    return "\n".join(parts + _next_turn(p))


def _next_turn(p: CallParams) -> list[str]:
    if not p.next_turn:
        return []
    return [
        "",
        "IMPORTANT for your next reply only. Never interrupt: wait until the other person has "
        "finished speaking, briefly react to what they said if needed, then do this:",
        *[f"- {t}" for t in p.next_turn],
    ]


DEFAULT_CALLEE_PERSONA = (
    "You are a customer service employee of the company. You are friendly but busy. "
    "You need the caller's name and the reason for the call before you can help. "
    "You do not give away everything at once: answer what you are asked."
)


def callee_instructions(p: CallParams) -> str:
    company = p.company or "a local company"
    persona = p.callee_persona.strip() or DEFAULT_CALLEE_PERSONA
    greeting = LANGUAGES.get(p.language, LANGUAGES["en"])["greeting"]
    parts = [
        f"You work at {company} and you are answering an incoming phone call. "
        f"Speak only {p.lang_name}.",
        "",
        "Your role and behaviour:",
        persona,
        "",
        CONVERSATION_RULES,
        "",
        "Call flow:",
        f"- You picked up the phone: start with a short greeting like '{greeting}, {company}', "
        "then wait.",
        "- React realistically. You may need to check things, propose alternatives, "
        "or say something is not possible.",
        "- If the caller says goodbye, say goodbye briefly and stop talking.",
    ]
    if p.hints:
        parts += ["", "Extra instructions from the test operator (may be in Russian):"]
        parts += [f"{i + 1}. {h}" for i, h in enumerate(p.hints)]
    return "\n".join(parts + _next_turn(p))


def instructions_for(p: CallParams) -> str:
    return caller_instructions(p) if p.role == "caller" else callee_instructions(p)


# Quick actions from the web UI -> one-off instructions for the next reply.
QUICK_ACTIONS = {
    "ask_price": "Politely ask how much it costs, including any extra fees.",
    "ask_callback": "Politely ask them to call you back at this number, and ask when they can do it.",
    "repeat": "Politely ask them to repeat the last thing they said, more slowly.",
    "summarize": "Briefly repeat back what you agreed so far to confirm it.",
    "end_call": "Thank them, say goodbye, and then call the end_call tool.",
}
