from dataclasses import dataclass
from datetime import datetime, timedelta


@dataclass(frozen=True)
class Schedule:
    due_at: datetime
    interval_days: int
    ease: float
    successful: int
    lapses: int
    mastery: int


def schedule(previous, rating, reviewed_at):
    """SM-2 adaptation with a ten-minute retry and four explicit grades."""
    old = previous or {}
    ease = float(old.get("ease", 2.5))
    successful = old.get("successful", 0)
    lapses = old.get("lapses", 0)
    old_interval = old.get("interval_days", 0)
    if rating == "again":
        return Schedule(
            reviewed_at + timedelta(minutes=10), 0, round(max(1.3, ease - 0.2), 2), 0, lapses + 1, 0
        )
    if rating == "hard":
        interval = max(1, round(old_interval * 1.2))
        ease = max(1.3, ease - 0.15)
    else:
        successful += 1
        if rating == "easy":
            ease = min(3.2, ease + 0.15)
        if successful == 1:
            interval = max(old_interval + 1, 3 if rating == "easy" else 1)
        elif successful == 2:
            interval = max(old_interval + 1, 8 if rating == "easy" else 6)
        else:
            interval = max(
                old_interval + 1, round(old_interval * ease * (1.3 if rating == "easy" else 1))
            )
    interval = min(3650, interval)
    mastery = min(4, successful + 1) if successful else 1
    return Schedule(
        reviewed_at + timedelta(days=interval),
        interval,
        round(ease, 2),
        successful,
        lapses,
        mastery,
    )
