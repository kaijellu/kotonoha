from datetime import timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter

from app.auth import User, settings
from app.db import DB, now, one, rows, value
from app.dictionary import PERSONAL_SELECT

router = APIRouter()


def count_set(entries, field):
    return {entry[field]: entry["total"] for entry in entries}


@router.get("/statistics")
def statistics(db: DB, user: User, period: Literal["7", "30", "90", "all"] = "30"):
    uid = user["id"]
    prefs = settings(db, uid)
    tz = prefs["timezone"]
    today = now().astimezone(ZoneInfo(tz)).date()
    since = (today - timedelta(days=int(period) - 1)) if period != "all" else None
    joined = "FROM training_answers a JOIN training_sessions s ON s.id=a.session_id"
    reviewed = "FROM review_history r JOIN user_words u ON u.id=r.user_word_id"
    answer_scope = """s.user_id=:user AND NOT a.skipped AND
        (CAST(:since AS date) IS NULL OR CAST(timezone(:tz,a.created_at) AS date)>=:since)"""
    scope = {"user": uid, "since": since, "tz": tz}
    answers = one(
        db,
        f"""SELECT count(*) AS answered,count(*) FILTER (WHERE a.correct) AS correct
                          {joined} WHERE {answer_scope}""",
        **scope,
    )
    daily = rows(
        db,
        f"""
        SELECT CAST(timezone(:tz,a.created_at) AS date) AS day,count(*) AS answered,
          count(*) FILTER (WHERE a.correct) AS correct
        {joined} WHERE {answer_scope} GROUP BY 1 ORDER BY 1
    """,
        **scope,
    )
    first = value(
        db,
        "SELECT CAST(timezone(:tz,created_at) AS date) FROM users WHERE id=:user",
        tz=tz,
        user=uid,
    )
    points = {row["day"]: row for row in daily}
    begin = since or first
    series = []
    running = correct = 0
    for offset in range((today - begin).days + 1):
        day = begin + timedelta(days=offset)
        point = points.get(day, {})
        running += point.get("answered", 0)
        correct += point.get("correct", 0)
        series.append(
            {
                "day": day,
                "answered": point.get("answered", 0),
                "correct": point.get("correct", 0),
                "cumulative": running,
                "accuracy": round(100 * correct / running, 1) if running else 0,
            }
        )
    streak = 0
    cursor = today
    active_days = {
        row["day"]
        for row in rows(
            db,
            f"""
        SELECT DISTINCT CAST(timezone(:tz,a.created_at) AS date) AS day
        {joined} WHERE s.user_id=:user AND NOT a.skipped
    """,
            tz=tz,
            user=uid,
        )
    }
    if cursor not in active_days:
        cursor -= timedelta(days=1)
    while cursor in active_days:
        streak += 1
        cursor -= timedelta(days=1)

    progress = rows(
        db,
        f"""SELECT status,count(*) AS total FROM (
        {PERSONAL_SELECT} WHERE uw.user_id=:user) word GROUP BY status""",
        user=uid,
    )
    labels = count_set(progress, "status")
    stats = one(
        db,
        """SELECT count(*) AS sessions,coalesce(sum(EXTRACT(EPOCH FROM
                       completed_at-created_at)),0)::bigint AS seconds FROM training_sessions
                       WHERE user_id=:user AND completed_at IS NOT NULL AND
                       (CAST(:since AS date) IS NULL OR CAST(timezone(:tz,completed_at) AS date)>=:since)""",
        **scope,
    )
    today_reviews = one(
        db,
        f"""SELECT count(*) AS reviewed,count(*) FILTER (WHERE was_new) AS new
        {reviewed} WHERE u.user_id=:user AND CAST(timezone(:tz,r.created_at) AS date)=:day""",
        user=uid,
        tz=tz,
        day=today,
    )
    reviews_by_period = value(
        db,
        f"""SELECT count(*) {reviewed} WHERE u.user_id=:user AND
        (CAST(:since AS date) IS NULL OR CAST(timezone(:tz,r.created_at) AS date)>=:since)""",
        **scope,
    )
    forecast = count_set(
        rows(
            db,
            """
        SELECT CAST(timezone(:tz,p.due_at) AS date) AS day,count(*) AS total
        FROM learning_progress p JOIN user_words u ON u.id=p.user_word_id
        WHERE u.user_id=:user AND CAST(timezone(:tz,p.due_at) AS date) BETWEEN :day AND :until
        GROUP BY 1 ORDER BY 1
    """,
            user=uid,
            tz=tz,
            day=today,
            until=today + timedelta(days=13),
        ),
        "day",
    )
    levels = rows(
        db,
        f"""SELECT level,count(*) AS total,
        count(*) FILTER (WHERE status='mastered') AS mastered
        FROM ({PERSONAL_SELECT} WHERE uw.user_id=:user) entry GROUP BY level ORDER BY level DESC""",
        user=uid,
    )
    modes = rows(
        db,
        f"""SELECT s.mode,count(*) AS answered,
        count(*) FILTER (WHERE a.correct) AS correct {joined}
        WHERE {answer_scope} GROUP BY s.mode ORDER BY s.mode""",
        **scope,
    )
    difficult_words = rows(
        db,
        f"""SELECT a.spelling, count(*) AS errors {joined}
        WHERE {answer_scope} AND NOT a.correct GROUP BY a.spelling
        ORDER BY errors DESC,a.spelling LIMIT 8""",
        **scope,
    )
    difficult_kanji = rows(
        db,
        f"""SELECT a.literal,count(*) AS errors {joined}
        WHERE {answer_scope} AND a.literal IS NOT NULL AND NOT a.correct GROUP BY a.literal
        ORDER BY errors DESC,a.literal LIMIT 8""",
        **scope,
    )
    recent = rows(
        db,
        PERSONAL_SELECT + " WHERE uw.user_id=:user ORDER BY uw.created_at DESC,uw.id DESC LIMIT 5",
        user=uid,
    )
    kanji = one(
        db,
        """SELECT count(*) AS learning, count(*) FILTER (WHERE
        p.correct>=3 AND p.correct>=2*p.errors) AS mastered
        FROM user_kanji k
        CROSS JOIN LATERAL (
          SELECT count(*) FILTER (WHERE a.correct) AS correct,
                 count(*) FILTER (WHERE NOT a.correct AND NOT a.skipped) AS errors
          FROM training_answers a JOIN training_sessions s ON s.id=a.session_id
          WHERE a.literal=k.literal AND s.user_id=k.user_id
        ) p WHERE k.user_id=:user""",
        user=uid,
    )
    catalog_new = value(
        db,
        """SELECT count(*) FROM words w WHERE w.level=:level AND NOT EXISTS
        (SELECT 1 FROM user_words u JOIN learning_progress p ON p.user_word_id=u.id
         WHERE u.user_id=:user AND u.word_id=w.id)""",
        user=uid,
        level=prefs["level"],
    )
    available = labels.get("new", 0)
    return {
        "totals": {
            **stats,
            **answers,
            "words": sum(labels.values()),
            "mastered": labels.get("mastered", 0),
            "kanji": kanji["learning"],
            "mastered_kanji": kanji["mastered"],
            "reviews": reviews_by_period,
            "due": labels.get("due", 0),
            "streak": streak,
            "accuracy": round(100 * answers["correct"] / answers["answered"], 1)
            if answers["answered"]
            else None,
        },
        "goals": {
            "new": min(
                max(available, catalog_new), max(0, prefs["new_goal"] - today_reviews["new"])
            ),
            "new_done": today_reviews["new"],
            "review_done": today_reviews["reviewed"] - today_reviews["new"],
            "new_goal": prefs["new_goal"],
            "review_goal": prefs["review_goal"],
        },
        "series": series,
        "statuses": progress,
        "levels": levels,
        "modes": modes,
        "difficult_words": difficult_words,
        "difficult_kanji": difficult_kanji,
        "recent": recent,
        "forecast": [
            {"day": today + timedelta(days=i), "total": forecast.get(today + timedelta(days=i), 0)}
            for i in range(14)
        ],
    }
