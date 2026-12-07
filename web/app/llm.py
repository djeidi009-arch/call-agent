"""Text-only Gemini helpers: per-line translation into Russian and call summary."""

from __future__ import annotations

import logging
import os

from google import genai
from google.genai import types

log = logging.getLogger("llm")

TRANSLATE_MODEL = os.getenv("GEMINI_TRANSLATE_MODEL", "gemini-flash-lite-latest")
SUMMARY_MODEL = os.getenv("GEMINI_SUMMARY_MODEL", "gemini-flash-latest")
LANG_NAMES = {"vi": "Vietnamese", "en": "English"}


class Translator:
    def __init__(self, api_key: str | None = None):
        key = api_key or os.getenv("GOOGLE_API_KEY") or os.getenv("GEMINI_API_KEY")
        self._client = genai.Client(api_key=key) if key else None

    @property
    def enabled(self) -> bool:
        return self._client is not None

    async def translate(self, text: str, source_lang: str, context: list[str] | None = None) -> str:
        if not self._client:
            return ""
        prev = "\n".join(context[-4:]) if context else ""
        prompt = (
            f"Translate this line of a phone call from {LANG_NAMES.get(source_lang, source_lang)} "
            "into natural spoken Russian. Output only the translation, nothing else.\n"
            + (f"\nPrevious lines for context (do not translate):\n{prev}\n" if prev else "")
            + f"\nLine to translate:\n{text}"
        )
        try:
            r = await self._client.aio.models.generate_content(
                model=TRANSLATE_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(temperature=0.2),
            )
            return (r.text or "").strip()
        except Exception as e:
            log.warning("translate failed: %s", e)
            return ""

    async def summarize(self, goal: str, transcript: list[dict], speaker_names: dict) -> str:
        if not self._client or not transcript:
            return ""
        lines = "\n".join(f"{speaker_names.get(l['speaker'], l['speaker'])}: {l['text']}" for l in transcript)
        prompt = (
            "Ниже расшифровка телефонного звонка. Составь краткое саммари на русском языке в Markdown:\n"
            "1. **Итог** — одно-два предложения: достигнута ли цель.\n"
            "2. **Что выяснили** — список фактов (даты, цены, имена, номера заявок — дословно).\n"
            "3. **Договорённости и следующие шаги** — что должен сделать я, что обещала компания.\n"
            "Не выдумывай того, чего нет в расшифровке.\n\n"
            f"Цель звонка: {goal or '(не указана)'}\n\nРасшифровка:\n{lines}"
        )
        try:
            r = await self._client.aio.models.generate_content(model=SUMMARY_MODEL, contents=prompt)
            return (r.text or "").strip()
        except Exception as e:
            log.warning("summary failed: %s", e)
            return ""
