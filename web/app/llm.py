"""Text-only Gemini helpers: per-line translation into Russian and call summary."""

from __future__ import annotations

import logging
import os

from google import genai
from google.genai import errors, types

log = logging.getLogger("llm")

# Fast text model; used when the configured one does not exist (404).
FALLBACK_MODEL = "gemini-3.5-flash-lite"
TRANSLATE_MODEL = os.getenv("GEMINI_TRANSLATE_MODEL", FALLBACK_MODEL)
SUMMARY_MODEL = os.getenv("GEMINI_SUMMARY_MODEL", FALLBACK_MODEL)
LANG_NAMES = {"vi": "Vietnamese", "en": "English"}


class Translator:
    def __init__(self, api_key: str | None = None):
        key = api_key or os.getenv("GOOGLE_API_KEY") or os.getenv("GEMINI_API_KEY")
        self._client = genai.Client(api_key=key) if key else None
        self.models = {"translate": TRANSLATE_MODEL, "summary": SUMMARY_MODEL}

    async def _generate(self, kind: str, prompt: str, config=None) -> str:
        try:
            r = await self._client.aio.models.generate_content(
                model=self.models[kind], contents=prompt, config=config
            )
        except errors.ClientError as e:
            if e.code != 404 or self.models[kind] == FALLBACK_MODEL:
                raise
            log.warning("model %s not found, falling back to %s", self.models[kind], FALLBACK_MODEL)
            self.models[kind] = FALLBACK_MODEL
            return await self._generate(kind, prompt, config)
        return (r.text or "").strip()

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
            return await self._generate("translate", prompt, types.GenerateContentConfig(temperature=0.2))
        except Exception as e:
            log.warning("translate failed: %s", e)
            return ""

    async def read_image(self, data: bytes, mime: str) -> str:
        """Text and facts from a picture (price list, screenshot, scan)."""
        if not self._client:
            return ""
        prompt = (
            "Перепиши весь текст с картинки дословно. Если там таблица или прайс, сохрани строки и цены. "
            "Если текста нет, коротко опиши, что на картинке. Только содержимое, без вступлений."
        )
        try:
            r = await self._client.aio.models.generate_content(
                model=self.models["summary"],
                contents=[types.Part.from_bytes(data=data, mime_type=mime), prompt],
            )
            return (r.text or "").strip()
        except Exception as e:
            log.warning("read_image failed: %s", e)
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
            return await self._generate("summary", prompt)
        except Exception as e:
            log.warning("summary failed: %s", e)
            return ""
