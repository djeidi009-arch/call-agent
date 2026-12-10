import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "agent"))

from prompts import QUICK_ACTIONS, CallParams, callee_instructions, caller_instructions, instructions_for  # noqa: E402


def test_caller_speaks_as_user_in_target_language():
    p = CallParams(call_id="x", role="caller", language="vi", goal="Узнать цену ремонта", company="Vinhomes")
    text = caller_instructions(p)
    assert "You are Nikita" in text
    assert "Speak only Vietnamese" in text
    assert "Узнать цену ремонта" in text
    assert "end_call" in text
    assert "not on behalf of anyone" in text


def test_hints_are_appended_latest_has_priority():
    p = CallParams(call_id="x", role="caller", language="en", goal="g")
    assert "Live instructions" not in caller_instructions(p)
    p.hints += ["спроси про субботу", "не соглашайся дороже 500k"]
    text = caller_instructions(p)
    assert "1. спроси про субботу" in text and "2. не соглашайся дороже 500k" in text
    assert "keep speaking English" in text


def test_callee_uses_persona_and_greets():
    p = CallParams(call_id="x", role="callee", language="vi", company="ABC", callee_persona="Grumpy clerk")
    text = callee_instructions(p)
    assert "Grumpy clerk" in text and "Alo, ABC" in text
    assert instructions_for(p) == text


def test_from_metadata_ignores_unknown_keys():
    p = CallParams.from_metadata({"call_id": "c1", "role": "caller", "phone_number": "+84", "voice": "Kore"})
    assert p.voice == "Kore" and p.call_id == "c1"


def test_quick_actions_cover_ui_buttons():
    assert {"ask_price", "ask_callback", "end_call"} <= set(QUICK_ACTIONS)


def test_next_turn_instruction_is_one_off_and_says_not_to_interrupt():
    p = CallParams(call_id="x", role="caller", language="vi", goal="g")
    p.next_turn.append(QUICK_ACTIONS["ask_price"])
    text = caller_instructions(p)
    assert "Never interrupt" in text and QUICK_ACTIONS["ask_price"] in text
    p.next_turn.clear()
    assert "Never interrupt" not in caller_instructions(p)
    assert "now" not in QUICK_ACTIONS["ask_price"]


def test_caller_never_invents_contact_details():
    text = caller_instructions(CallParams(call_id="x", role="caller", goal="g"))
    assert "Never invent personal details" in text


def test_caller_ignores_background_and_does_not_restart_sentences():
    text = caller_instructions(CallParams(call_id="x", role="caller", goal="g"))
    assert "Background voices" in text
    assert "do not start the same sentence over again" in text


def test_caller_does_not_give_up_when_redirected():
    text = caller_instructions(CallParams(call_id="x", role="caller", goal="g"))
    assert "go through all of them" in text
    assert "regular landline or mobile number" in text and "1800" in text
    assert "e-mail, website" in text
