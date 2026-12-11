import re
from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

from app.auth import User
from app.db import DB, execute, json_string, kana, normalized, now, one, required, rows
from app.dictionary import PERSONAL_SELECT, WORD_SELECT, insert_word
from app.schemas import Submission, Training, Word
from app.srs import schedule

router = APIRouter()
SKILLS = {
    "reading": "reading",
    "recognition": "recognition",
    "meaning": "meaning",
    "writing": "writing",
    "context": "reading",
    "sentence": "reading",
    "cards": "recognition",
    "mistakes": "reading",
}


def translation_key(term):
    return normalized(term).replace("ё", "е").strip(" .!?。！？")


def check_answer(answer, expected, kind):
    if kind == "kana":
        return kana(answer) in {kana(item) for item in expected}
    if kind == "translation":
        valid = {
            translation_key(item)
            for option in expected
            for item in [option, *re.split(r"[,;/]", option)]
            if translation_key(item)
        }
        submitted = [
            translation_key(item) for item in re.split(r"[,;/]", answer) if translation_key(item)
        ]
        return translation_key(answer) in valid or bool(submitted and set(submitted) <= valid)
    return normalized(answer).replace(" ", "") in {
        normalized(spelling).replace(" ", "") for spelling in expected
    }


def candidates(db, user, config):
    params = {"user": user}
    clause = []
    if config.level:
        clause.append("coalesce(p.level,w.level)=:level")
        params["level"] = config.level
    if config.collection_id:
        required(
            one(
                db,
                "SELECT id FROM collections WHERE id=:id AND user_id=:user",
                id=config.collection_id,
                user=user,
            ),
            "Коллекция не найдена",
        )
        clause.append(
            "EXISTS (SELECT 1 FROM collection_words cw WHERE cw.user_word_id=p.id "
            "AND cw.collection_id=:collection)"
        )
        params["collection"] = config.collection_id
    if config.kanji:
        required(one(db, "SELECT literal FROM kanji WHERE literal=:kanji", kanji=config.kanji))
        clause.append(
            "(EXISTS (SELECT 1 FROM word_kanji WHERE word_id=w.id AND literal=:kanji)"
            " OR (w.id IS NULL AND strpos(p.spelling,:kanji)>0))"
        )
        params["kanji"] = config.kanji
    if config.pool in {"personal", "due", "hard"}:
        clause.append("p.id IS NOT NULL")
    if config.pool == "new":
        clause.append("NOT EXISTS (SELECT 1 FROM learning_progress WHERE user_word_id=p.id)")
    if config.pool == "hard":
        clause.append(
            "EXISTS (SELECT 1 FROM learning_progress WHERE user_word_id=p.id AND lapses>0)"
        )
    if config.mode == "mistakes":
        clause.append("history.last_error IS NOT NULL")
    return rows(
        db,
        f"""
        WITH personal AS (SELECT * FROM user_words WHERE user_id=:user)
        SELECT coalesce(p.spelling,w.spelling) AS spelling, w.id AS word_id, p.id AS personal_id,
               p.reading,p.translation,w.notes,
               ARRAY(SELECT reading FROM word_readings WHERE word_id=w.id
                     ORDER BY display_order,reading) AS readings,
               ARRAY(SELECT translation FROM word_translations WHERE word_id=w.id AND language='ru'
                     ORDER BY display_order,translation) AS ru,
               ARRAY(SELECT translation FROM word_translations WHERE word_id=w.id AND language='en'
                     ORDER BY display_order,translation) AS en,
               history.mode AS error_mode, history.literal AS error_literal
        FROM words w FULL JOIN personal p ON p.word_id=w.id
        LEFT JOIN LATERAL (
          SELECT a.created_at AS last_error, s.mode,a.literal
          FROM training_answers a JOIN training_sessions s ON s.id=a.session_id
          WHERE s.user_id=:user AND NOT a.correct AND NOT a.skipped
            AND (a.user_word_id=p.id OR a.word_id=w.id)
          ORDER BY a.created_at DESC LIMIT 1
        ) history ON true
        WHERE {" AND ".join(clause) if clause else "TRUE"}
        ORDER BY random()
    """,
        **params,
    )


def make_question(db, entry, mode, target, settings):
    readings = entry["readings"] or [entry["reading"]]
    if entry["reading"] and entry["reading"] not in readings:
        readings = [entry["reading"], *readings]
    ru = entry["ru"] or ([entry["translation"]] if entry["translation"] else [])
    en = entry["en"]
    translations = (en or ru) if settings["language"] == "en" else (ru or en)
    word, word_id = entry["spelling"], entry["word_id"]
    display = (
        entry["translation"]
        if entry["translation"] and settings["language"] == "ru"
        else ("; ".join(translations[:3]))
    )
    actual_mode = mode
    if mode == "mistakes":
        actual_mode = "context" if entry["error_literal"] else entry["error_mode"]
        if actual_mode in {None, "mistakes", "cards"}:
            actual_mode = "reading"
        target = target or entry["error_literal"]
    card = {
        "word_id": word_id,
        "personal_id": entry["personal_id"],
        "word": word,
        "prompt": word,
        "mode": actual_mode,
        "skill": SKILLS[actual_mode],
        "hint": "",
        "highlight": None,
        "expected": readings,
        "kind": "kana",
        "literal": None,
        "explanation": entry["notes"],
        "reading": readings[0],
        "translation": display,
        "example": None,
    }
    if actual_mode in {"cards", "sentence"} and word_id:
        card["example"] = one(
            db,
            """SELECT sentence,translation,language,source FROM example_sentences
                                     WHERE word_id=:id ORDER BY (language=:lang) DESC,id LIMIT 1""",
            id=word_id,
            lang=settings["language"],
        )
    if actual_mode == "recognition":
        card.update(prompt=readings[0], hint=display, expected=[word], kind="spelling")
    elif actual_mode == "meaning":
        card.update(
            expected=list(dict.fromkeys([*translations, *ru, *en])),
            kind="translation",
            hint=readings[0] if settings["furigana"] else "",
        )
    elif actual_mode == "writing":
        card.update(prompt=display, expected=[word], kind="spelling")
    elif actual_mode == "context":
        link = one(
            db,
            """SELECT literal,position,context_reading FROM word_kanji
                          WHERE word_id=:id AND context_reading IS NOT NULL
                            AND (CAST(:target AS text) IS NULL OR literal=:target)
                          ORDER BY position DESC LIMIT 1""",
            id=word_id,
            target=target,
        )
        if link:
            pos = link["position"]
            card.update(
                highlight=[pos, pos + 1],
                expected=[link["context_reading"]],
                literal=link["literal"],
            )
        else:
            card.update(
                mode="reading",
                explanation=(
                    "Для этого слова проверяется чтение целиком."
                    if settings["language"] == "ru"
                    else "This question uses the whole-word reading."
                ),
            )
    elif actual_mode == "sentence":
        example = card["example"]
        if not example or word not in example["sentence"]:
            return None
        sentence = example["sentence"]
        start = sentence.index(word)
        card.update(prompt=sentence, highlight=[start, start + len(word)])
    return card if all(card["expected"]) else None


def read_session(db, user, session_id, lock=False):
    return required(
        one(
            db,
            "SELECT * FROM training_sessions WHERE id=:id AND user_id=:user"
            + (" FOR UPDATE" if lock else ""),
            id=session_id,
            user=user,
        ),
        "Тренировка не найдена",
    )


def public_question(question):
    fields = ("mode", "prompt", "hint", "highlight")
    output = {key: question[key] for key in fields}
    if question["mode"] == "cards":
        output["card"] = {key: question[key] for key in ("reading", "translation", "example")}
    return output


def feedback(answer, question):
    if not answer:
        return None
    return {
        "correct": answer["correct"],
        "skipped": answer["skipped"],
        "submitted": answer["submitted"],
        "expected": answer["expected"],
        "explanation": question["explanation"],
        "rating": answer["rating"],
    }


def session_view(db, session):
    result = {key: session[key] for key in ("id", "mode", "created_at", "completed_at")}
    questions, index = session["questions"], session["cursor"]
    result.update(index=index, total=len(questions))
    if session["completed_at"] is not None:
        answers = rows(
            db,
            """SELECT spelling,submitted,expected,correct,skipped,rating FROM
                             training_answers WHERE session_id=:id ORDER BY question_index""",
            id=session["id"],
        )
        correct = sum(row["correct"] for row in answers)
        result["summary"] = {
            "correct": correct,
            "errors": sum(not row["correct"] and not row["skipped"] for row in answers),
            "skipped": sum(row["skipped"] for row in answers),
            "accuracy": round(100 * correct / len(questions)),
            "seconds": max(
                0, round((session["completed_at"] - session["created_at"]).total_seconds())
            ),
            "answers": answers,
        }
    else:
        result["question"] = public_question(questions[index])
        result["feedback"] = feedback(
            one(
                db,
                """
            SELECT * FROM training_answers WHERE session_id=:id AND question_index=:index
        """,
                id=session["id"],
                index=index,
            ),
            questions[index],
        )
    return result


@router.post("/training", status_code=201)
def start(data: Training, db: DB, user: User):
    uid = user["id"]
    preferences = required(
        one(db, "SELECT language,furigana FROM user_settings WHERE user_id=:user", user=uid)
    )
    entries = candidates(db, uid, data)
    mode = data.mode
    due = {}
    if data.pool == "due":
        due = {
            row["user_word_id"]: row
            for row in rows(
                db,
                """
            SELECT DISTINCT ON (p.user_word_id) p.user_word_id,p.skill,p.due_at
            FROM learning_progress p JOIN user_words uw ON uw.id=p.user_word_id
            WHERE uw.user_id=:user AND p.due_at<=now()
              AND ((CAST(:mixed AS boolean)) OR p.skill=:skill)
            ORDER BY p.user_word_id,p.due_at,p.skill
        """,
                user=uid,
                mixed=mode == "cards",
                skill=SKILLS[mode],
            )
        }
        entries = [entry for entry in entries if entry["personal_id"] in due]
        entries.sort(key=lambda entry: due[entry["personal_id"]]["due_at"])
    questions = []
    for entry in entries:
        actual = due[entry["personal_id"]]["skill"] if due and mode == "cards" else mode
        question = make_question(db, entry, actual, data.kanji, preferences)
        if question:
            questions.append(question)
        if len(questions) == data.count:
            break
    if not questions:
        raise HTTPException(422, "Нет заданий для этих фильтров")
    record = one(
        db,
        """INSERT INTO training_sessions(user_id,mode,questions)
                        VALUES (:user,:mode,CAST(:questions AS jsonb)) RETURNING *""",
        user=uid,
        mode=mode,
        questions=json_string(questions),
    )
    return session_view(db, record)


@router.get("/training/resume")
def resume(db: DB, user: User):
    result = one(
        db,
        """SELECT id,mode,cursor,created_at FROM training_sessions
                        WHERE user_id=:user AND completed_at IS NULL
                        ORDER BY id DESC LIMIT 1""",
        user=user["id"],
    )
    return result


@router.get("/training/{session_id}")
def current(db: DB, user: User, session_id: int):
    return session_view(db, read_session(db, user["id"], session_id))


def link_personal(db, user, question):
    if question["personal_id"]:
        row = one(
            db,
            "SELECT id FROM user_words WHERE id=:id AND user_id=:user FOR UPDATE",
            id=question["personal_id"],
            user=user,
        )
        return row["id"] if row else None
    if not question["word_id"]:
        return None
    original = one(db, WORD_SELECT + " WHERE w.id=:id", user=user, id=question["word_id"])
    if not original:
        return None
    existing = one(
        db,
        """SELECT id FROM user_words WHERE user_id=:user AND
                          (word_id=:word OR (spelling_key=:key AND reading_key=:reading))
                          ORDER BY (word_id=:word) DESC NULLS LAST LIMIT 1 FOR UPDATE""",
        user=user,
        word=original["id"],
        key=normalized(original["spelling"]),
        reading=kana(original["readings"][0]),
    )
    if existing is None:
        added = insert_word(db, user, Word(word_id=original["id"]), skip=True)
        if added:
            return added
        existing = one(
            db,
            """SELECT id FROM user_words WHERE user_id=:user
                               AND (word_id=:word OR (spelling_key=:key AND reading_key=:reading))
                               ORDER BY (word_id=:word) DESC NULLS LAST LIMIT 1 FOR UPDATE""",
            user=user,
            word=original["id"],
            key=normalized(original["spelling"]),
            reading=kana(original["readings"][0]),
        )
    return existing["id"] if existing else None


@router.post("/training/{session_id}/answer")
def submit(session_id: int, data: Submission, db: DB, user: User):
    record = read_session(db, user["id"], session_id, lock=True)
    if data.index > record["cursor"] or data.index >= len(record["questions"]):
        raise HTTPException(409, "Вопрос уже изменился")
    question = record["questions"][data.index]
    existing = one(
        db,
        """SELECT * FROM training_answers WHERE session_id=:id AND question_index=:index""",
        id=session_id,
        index=data.index,
    )
    if existing:
        return feedback(existing, question)
    if record["completed_at"] is not None or data.index != record["cursor"]:
        raise HTTPException(409, "Вопрос уже завершён")
    is_card = question["mode"] == "cards"
    if not data.skipped and (
        (is_card and not data.rating) or (not is_card and not data.answer.strip())
    ):
        raise HTTPException(422, "Введите ответ или оцените карточку")
    correct = not data.skipped and (
        data.rating != "again"
        if is_card
        else check_answer(data.answer, question["expected"], question["kind"])
    )
    personal_id = None if data.skipped else link_personal(db, user["id"], question)
    word_id = question["word_id"]
    if word_id and not one(db, "SELECT id FROM words WHERE id=:id", id=word_id):
        word_id = None
    answer = one(
        db,
        """
        INSERT INTO training_answers(session_id,question_index,user_word_id,word_id,literal,
                                     spelling,submitted,expected,correct,skipped,rating)
        VALUES (:id,:index,:personal,:word,:literal,:spelling,:submitted,:expected,:correct,:skipped,:rating)
        RETURNING *
    """,
        id=session_id,
        index=data.index,
        personal=personal_id,
        word=word_id,
        literal=question["literal"],
        spelling=question["word"],
        submitted=data.answer,
        expected=" / ".join(question["expected"][:12]),
        correct=correct,
        skipped=data.skipped,
        rating=data.rating if is_card else None,
    )
    if question["literal"] and not data.skipped:
        execute(
            db,
            "INSERT INTO user_kanji VALUES (:user,:kanji) ON CONFLICT DO NOTHING",
            user=user["id"],
            kanji=question["literal"],
        )
    return feedback(answer, question)


def save_review(db, user, answer, question, rating):
    uid = answer["user_word_id"]
    if not uid or not one(
        db, "SELECT id FROM user_words WHERE id=:id AND user_id=:user FOR UPDATE", id=uid, user=user
    ):
        return
    skill = question["skill"]
    previous = one(
        db,
        "SELECT * FROM learning_progress WHERE user_word_id=:id AND skill=:skill",
        id=uid,
        skill=skill,
    )
    was_new = not one(
        db, "SELECT skill FROM learning_progress WHERE user_word_id=:id LIMIT 1", id=uid
    )
    result = asdict(schedule(previous, rating, now()))
    execute(
        db,
        """
        INSERT INTO learning_progress(user_word_id,skill,due_at,interval_days,ease,successful,lapses,mastery)
        VALUES (:word,:skill,:due_at,:interval_days,:ease,:successful,:lapses,:mastery)
        ON CONFLICT (user_word_id,skill) DO UPDATE SET due_at=excluded.due_at,
          interval_days=excluded.interval_days,ease=excluded.ease,successful=excluded.successful,
          lapses=excluded.lapses,mastery=excluded.mastery,reviewed_at=now()
    """,
        word=uid,
        skill=skill,
        **result,
    )
    execute(
        db,
        """
        INSERT INTO review_history(user_word_id,answer_id,skill,rating,was_new,due_at,interval_days)
        VALUES (:word,:answer,:skill,:rating,:was_new,:due_at,:interval_days)
    """,
        word=uid,
        answer=answer["id"],
        skill=skill,
        rating=rating,
        was_new=was_new,
        due_at=result["due_at"],
        interval_days=result["interval_days"],
    )


@router.post("/training/{session_id}/advance")
def advance(session_id: int, data: Submission, db: DB, user: User):
    record = read_session(db, user["id"], session_id, lock=True)
    if data.index < record["cursor"]:
        return session_view(db, record)
    if data.index != record["cursor"] or record["completed_at"] is not None:
        raise HTTPException(409, "Вопрос уже изменился")
    answer = one(
        db,
        """SELECT * FROM training_answers WHERE session_id=:id AND question_index=:index""",
        id=session_id,
        index=data.index,
    )
    if not answer:
        raise HTTPException(409, "Сначала проверьте ответ")
    question = record["questions"][data.index]
    if not answer["skipped"]:
        rating = answer["rating"] or data.rating or ("good" if answer["correct"] else "again")
        save_review(db, user["id"], answer, question, rating)
        execute(
            db,
            "UPDATE training_answers SET rating=:rating WHERE id=:id",
            rating=rating,
            id=answer["id"],
        )
    cursor = record["cursor"] + 1
    complete = now() if cursor == len(record["questions"]) else None
    updated = one(
        db,
        """UPDATE training_sessions SET cursor=:cursor,completed_at=:completed
                         WHERE id=:id RETURNING *""",
        cursor=cursor,
        completed=complete,
        id=session_id,
    )
    return session_view(db, updated)


@router.get("/reviews")
def review_queue(db: DB, user: User, limit: Annotated[int, Query(ge=1, le=100)] = 30):
    words = rows(
        db,
        PERSONAL_SELECT
        + """
        WHERE uw.user_id=:user AND p.due ORDER BY p.next_at,uw.id LIMIT :limit
    """,
        user=user["id"],
        limit=limit,
    )
    counts = one(
        db,
        """SELECT count(*) AS skills,count(DISTINCT p.user_word_id) AS words
                       FROM learning_progress p JOIN user_words u ON u.id=p.user_word_id
                       WHERE u.user_id=:user AND p.due_at<=now()""",
        user=user["id"],
    )
    return {"items": words, "due_skills": counts["skills"], "due_words": counts["words"]}


@router.post("/reviews/start", status_code=201)
def start_review(db: DB, user: User, count: Annotated[int, Query(ge=1, le=50)] = 20):
    return start(Training(mode="cards", pool="due", count=count), db, user)
