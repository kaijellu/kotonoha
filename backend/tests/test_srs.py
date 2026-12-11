from dataclasses import asdict
from datetime import datetime, timedelta, timezone

import pytest

from app.srs import schedule
from app.training import check_answer

START = datetime(2026, 12, 10, 12, tzinfo=timezone.utc)


@pytest.mark.parametrize(
    ("rating", "days", "minutes"),
    [
        ("again", 0, 10),
        ("hard", 1, 0),
        ("good", 1, 0),
        ("easy", 3, 0),
    ],
)
def test_first_review(rating, days, minutes):
    result = schedule(None, rating, START)
    assert result.interval_days == days
    assert result.due_at == START + timedelta(days=days, minutes=minutes)
    assert result.lapses == (rating == "again")


def test_progression_and_lapse():
    first = schedule(None, "good", START)
    second = schedule(asdict(first), "good", first.due_at)
    third = schedule(asdict(second), "good", second.due_at)
    reset = schedule(asdict(third), "again", third.due_at)
    assert (first.interval_days, second.interval_days, third.interval_days) == (1, 6, 15)
    assert reset.successful == 0
    assert reset.lapses == 1
    assert reset.due_at - third.due_at == timedelta(minutes=10)


@pytest.mark.parametrize(
    ("response", "expected", "kind", "correct"),
    [
        (" ｶﾞｯ ｺｳ　", ["がっこう"], "kana", True),
        ("セイ", ["せい"], "kana", True),
        ("Электричка, поезд.", ["поезд", "электричка"], "translation", True),
        ("ее", ["её"], "translation", True),
        ("шерсть", ["бумага"], "translation", False),
        ("神", ["紙"], "spelling", False),
        ("", ["公園"], "spelling", False),
    ],
)
def test_answer_normalization(response, expected, kind, correct):
    assert check_answer(response, expected, kind) == correct
