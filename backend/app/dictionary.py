import csv
import io
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query, Response
from pydantic import ValidationError

from app.auth import User
from app.db import DB, execute, kana, normalized, one, pattern, required, rows
from app.schemas import Collection, Import, Level, Word

router = APIRouter()
Page = Annotated[int, Query(ge=1, le=10000)]
Size = Annotated[int, Query(ge=1, le=100)]
Search = Annotated[str, Query(max_length=100)]
Status = Literal["new", "learning", "due", "consolidating", "mastered"]
WORD_SELECT = """
    SELECT w.*,
        ARRAY(SELECT reading FROM word_readings WHERE word_id=w.id ORDER BY display_order,reading)
            AS readings,
        (SELECT romaji FROM word_readings WHERE word_id=w.id ORDER BY display_order,reading LIMIT 1)
            AS romaji,
        ARRAY(SELECT translation FROM word_translations WHERE word_id=w.id AND language='ru'
            ORDER BY display_order,translation) AS ru,
        ARRAY(SELECT translation FROM word_translations WHERE word_id=w.id AND language='en'
            ORDER BY display_order,translation) AS en,
        ARRAY(SELECT literal FROM word_kanji WHERE word_id=w.id ORDER BY position) AS kanji,
        (SELECT id FROM user_words WHERE word_id=w.id AND user_id=:user) AS saved_id
    FROM words w
"""
PERSONAL_SELECT = """
    SELECT uw.*,
      CASE WHEN p.skills=0 THEN 'new'
           WHEN p.due THEN 'due'
           WHEN p.skills=4 AND p.mastery>=3 THEN 'mastered'
           WHEN p.mastery>=2 THEN 'consolidating'
           ELSE 'learning' END AS status,
      p.next_at, p.lapses,
      ARRAY(SELECT t.name FROM user_word_tags ut JOIN tags t ON t.id=ut.tag_id
            WHERE ut.user_word_id=uw.id ORDER BY t.name) AS tags,
      ARRAY(SELECT collection_id FROM collection_words WHERE user_word_id=uw.id
            ORDER BY collection_id) AS collections
    FROM user_words uw
    CROSS JOIN LATERAL (
        SELECT count(*) AS skills, coalesce(bool_or(due_at<=now()),false) AS due,
               min(mastery) AS mastery, min(due_at) AS next_at,
               coalesce(sum(lapses),0) AS lapses
        FROM learning_progress WHERE user_word_id=uw.id
    ) p
"""


def paginated(db, sql, condition, ordering, page, size, **params):
    filtered = f"{sql} WHERE {condition}"
    total = execute(db, f"SELECT count(*) FROM ({filtered}) entries", **params).scalar()
    items = rows(
        db,
        f"{filtered} ORDER BY {ordering} LIMIT :size OFFSET :offset",
        size=size,
        offset=(page - 1) * size,
        **params,
    )
    return {"items": items, "total": total, "page": page, "size": size}


def word_detail(db, user_id, word_id):
    result = required(one(db, WORD_SELECT + " WHERE w.id=:id", user=user_id, id=word_id))
    result["examples"] = rows(
        db,
        """SELECT sentence, translation, language, source FROM example_sentences
               WHERE word_id=:id ORDER BY id""",
        id=word_id,
    )
    result["context"] = rows(
        db,
        """SELECT literal, position, context_reading FROM word_kanji
               WHERE word_id=:id AND context_reading IS NOT NULL ORDER BY position""",
        id=word_id,
    )
    return result


@router.get("/words")
def words(
    db: DB,
    user: User,
    q: Search = "",
    level: Level | None = None,
    pos: Search = "",
    sort: Literal["source", "spelling", "level"] = "source",
    page: Page = 1,
    size: Size = 24,
):
    condition = "TRUE"
    params = {"user": user["id"]}
    if q.strip():
        params.update(q=pattern(normalized(q)), kana=pattern(kana(q)))
        condition += """ AND (w.spelling ILIKE :q
          OR EXISTS (SELECT 1 FROM word_readings WHERE word_id=w.id AND folded LIKE :kana)
          OR EXISTS (SELECT 1 FROM word_translations WHERE word_id=w.id AND translation ILIKE :q))"""
    if level:
        condition += " AND w.level=:level"
        params["level"] = level
    if pos:
        condition += " AND w.pos=:pos"
        params["pos"] = pos
    order = {
        "source": "w.id",
        "spelling": "w.spelling,w.id",
        "level": "w.level DESC NULLS LAST,w.id",
    }
    return paginated(db, WORD_SELECT, condition, order[sort], page, size, **params)


@router.get("/words/parts-of-speech")
def parts_of_speech(db: DB, user: User):
    return [
        row["pos"]
        for row in rows(db, "SELECT DISTINCT pos FROM words WHERE pos IS NOT NULL ORDER BY pos")
    ]


@router.get("/words/{word_id}")
def word(db: DB, user: User, word_id: int):
    return word_detail(db, user["id"], word_id)


KANJI_SELECT = """
    SELECT k.*, ARRAY(SELECT reading FROM kanji_readings WHERE literal=k.literal AND kind='on'
                     ORDER BY reading) AS on_readings,
      ARRAY(SELECT reading FROM kanji_readings WHERE literal=k.literal AND kind='kun'
            ORDER BY reading) AS kun_readings,
      CASE WHEN scores.correct>=3 AND scores.correct>=2*scores.errors THEN 'mastered'
           WHEN tracked.literal IS NOT NULL OR scores.correct+scores.errors>0 THEN 'learning'
           ELSE 'new' END AS status,
      tracked.literal IS NOT NULL AS tracked,
      scores.correct, scores.errors
    FROM kanji k
    LEFT JOIN user_kanji tracked ON tracked.literal=k.literal AND tracked.user_id=:user
    CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE a.correct) AS correct,
               count(*) FILTER (WHERE NOT a.correct AND NOT a.skipped) AS errors
        FROM training_answers a JOIN training_sessions s ON s.id=a.session_id
        WHERE a.literal=k.literal AND s.user_id=:user
    ) scores
"""


@router.get("/kanji")
def kanji_list(
    db: DB,
    user: User,
    q: Search = "",
    level: Level | None = None,
    strokes: Annotated[int | None, Query(ge=1, le=64)] = None,
    status: Literal["new", "learning", "mastered"] | None = None,
    page: Page = 1,
    size: Size = 30,
):
    condition = "TRUE"
    params = {"user": user["id"]}
    if q.strip():
        condition += """ AND (k.literal ILIKE :q OR k.meaning ILIKE :q OR EXISTS
                            (SELECT 1 FROM kanji_readings r WHERE r.literal=k.literal
                             AND (r.reading ILIKE :q OR r.reading ILIKE :katakana)))"""
        folded = kana(q)
        katakana = "".join(chr(ord(c) + 0x60) if "ぁ" <= c <= "ゖ" else c for c in folded)
        params.update(q=pattern(folded), katakana=pattern(katakana))
    if level:
        condition += " AND k.level=:level"
        params["level"] = level
    if strokes:
        condition += " AND k.strokes=:strokes"
        params["strokes"] = strokes
    query = KANJI_SELECT + " WHERE " + condition
    return paginated(
        db,
        f"SELECT * FROM ({query}) kanji_entries",
        "status=:status" if status else "TRUE",
        "level DESC NULLS LAST,strokes,literal",
        page,
        size,
        status=status,
        **params,
    )


@router.get("/kanji/{literal}")
def kanji_detail(db: DB, user: User, literal: str):
    details = required(
        one(db, KANJI_SELECT + " WHERE k.literal=:literal", literal=literal, user=user["id"])
    )
    details["words"] = rows(
        db,
        f"""
        SELECT entries.*, link.context_reading FROM ({WORD_SELECT}) entries
        JOIN (SELECT DISTINCT ON (word_id) word_id,context_reading FROM word_kanji
              WHERE literal=:literal ORDER BY word_id,context_reading NULLS LAST,position) link
             ON link.word_id=entries.id
        ORDER BY link.context_reading IS NULL,entries.id LIMIT 40
    """,
        literal=literal,
        user=user["id"],
    )
    return details


@router.get("/user-kanji")
def tracked_kanji(db: DB, user: User, page: Page = 1, size: Size = 30):
    return paginated(
        db,
        KANJI_SELECT,
        "tracked.literal IS NOT NULL",
        "k.strokes,k.literal",
        page,
        size,
        user=user["id"],
    )


@router.put("/user-kanji/{literal}", status_code=204)
def track_kanji(db: DB, user: User, literal: str):
    required(one(db, "SELECT literal FROM kanji WHERE literal=:k", k=literal))
    execute(
        db,
        "INSERT INTO user_kanji VALUES (:user,:k) ON CONFLICT DO NOTHING",
        user=user["id"],
        k=literal,
    )


@router.delete("/user-kanji/{literal}", status_code=204)
def untrack_kanji(db: DB, user: User, literal: str):
    execute(
        db, "DELETE FROM user_kanji WHERE user_id=:user AND literal=:k", user=user["id"], k=literal
    )


def personal(db, user, word_id):
    return required(
        one(db, PERSONAL_SELECT + " WHERE uw.user_id=:user AND uw.id=:id", user=user, id=word_id)
    )


@router.get("/user-words")
def user_words(
    db: DB,
    user: User,
    q: Search = "",
    level: Level | None = None,
    status: Status | None = None,
    favorite: bool = False,
    collection: int | None = None,
    tag: Search = "",
    sort: Literal["recent", "spelling", "level", "due"] = "recent",
    page: Page = 1,
    size: Size = 24,
):
    clause = "TRUE"
    params = {"user": user["id"]}
    if q.strip():
        clause += " AND (spelling ILIKE :q OR reading_key LIKE :kana OR translation ILIKE :q)"
        params.update(q=pattern(normalized(q)), kana=pattern(kana(q)))
    if level:
        clause += " AND level=:level"
        params["level"] = level
    if status:
        clause += " AND status=:status"
        params["status"] = status
    if favorite:
        clause += " AND favorite"
    if collection:
        clause += " AND :collection = ANY(collections)"
        params["collection"] = collection
    if tag:
        clause += " AND :tag = ANY(tags)"
        params["tag"] = tag
    order = {
        "recent": "created_at DESC,id DESC",
        "spelling": "spelling,id",
        "level": "level DESC NULLS LAST,id",
        "due": "next_at NULLS LAST,id",
    }
    source = f"SELECT * FROM ({PERSONAL_SELECT} WHERE uw.user_id=:user) entry"
    return paginated(db, source, clause, order[sort], page, size, **params)


def set_links(db, user, word_id, data, update=False):
    if not update or "collections" in data.model_fields_set:
        if data.collections:
            owned = rows(
                db,
                "SELECT id FROM collections WHERE user_id=:user AND id=ANY(:ids)",
                user=user,
                ids=data.collections,
            )
            if {r["id"] for r in owned} != set(data.collections):
                raise HTTPException(404, "Коллекция не найдена")
        execute(db, "DELETE FROM collection_words WHERE user_word_id=:id", id=word_id)
        for collection in set(data.collections):
            execute(
                db,
                "INSERT INTO collection_words VALUES (:user,:collection,:id)",
                user=user,
                collection=collection,
                id=word_id,
            )
    if not update or "tags" in data.model_fields_set:
        execute(db, "DELETE FROM user_word_tags WHERE user_word_id=:id", id=word_id)
        for tag in dict.fromkeys(t.strip() for t in data.tags if t.strip()):
            result = one(
                db,
                """INSERT INTO tags(user_id,name) VALUES (:user,:name)
                                ON CONFLICT (user_id,name) DO UPDATE SET name=excluded.name
                                RETURNING id""",
                user=user,
                name=tag,
            )
            execute(
                db,
                "INSERT INTO user_word_tags VALUES (:user,:tag,:id)",
                user=user,
                tag=result["id"],
                id=word_id,
            )


def word_values(data, source=None):
    if source:
        values = {
            "spelling": source["spelling"],
            "reading": next(iter(source["readings"]), ""),
            "translation": "; ".join(source["ru"] or source["en"]),
            "level": source["level"],
            "pos": source["pos"],
        }
    else:
        values = {
            key: getattr(data, key)
            for key in ("spelling", "reading", "translation", "level", "pos")
        }
    for key in ("spelling", "reading", "translation"):
        values[key] = values[key].strip()
        if not values[key]:
            raise HTTPException(422, "Заполните написание, чтение и перевод")
    values.update(spelling_key=normalized(values["spelling"]), reading_key=kana(values["reading"]))
    return values


def insert_word(db, user, data, skip=False):
    source = word_detail(db, user, data.word_id) if data.word_id else None
    result = one(
        db,
        """
        INSERT INTO user_words (user_id,word_id,spelling,reading,translation,level,pos,notes,
                                favorite,spelling_key,reading_key)
        VALUES (:user,:word_id,:spelling,:reading,:translation,:level,:pos,:notes,
                :favorite,:spelling_key,:reading_key)
        ON CONFLICT DO NOTHING RETURNING id
    """,
        user=user,
        word_id=data.word_id,
        notes=data.notes,
        favorite=data.favorite,
        **word_values(data, source),
    )
    if not result:
        if skip:
            return None
        raise HTTPException(409, "Слово уже есть в вашем словаре")
    set_links(db, user, result["id"], data)
    return result["id"]


CSV_FIELDS = [
    "spelling",
    "reading",
    "translation",
    "level",
    "pos",
    "notes",
    "favorite",
    "tags",
    "collections",
]


def csv_cell(text):
    return "'" + text if text.startswith(("=", "+", "-", "@", "\t", "\r", "\n", "'")) else text


def csv_unescape(text):
    return (
        text[1:] if text.startswith(("'=", "'+", "'-", "'@", "'\t", "'\r", "'\n", "''")) else text
    )


@router.get("/user-words/export")
def export_csv(db: DB, user: User):
    result = rows(db, PERSONAL_SELECT + " WHERE uw.user_id=:user ORDER BY uw.id", user=user["id"])
    names = {
        r["id"]: r["name"]
        for r in rows(db, "SELECT id,name FROM collections WHERE user_id=:user", user=user["id"])
    }
    file = io.StringIO(newline="")
    writer = csv.DictWriter(file, fieldnames=CSV_FIELDS)
    writer.writeheader()
    for entry in result:
        entry["collections"] = "|".join(names[key] for key in entry["collections"])
        entry["tags"] = "|".join(entry["tags"])
        writer.writerow(
            {
                field: csv_cell(str(entry[field] if entry[field] is not None else ""))
                for field in CSV_FIELDS
            }
        )
    return Response(
        "\ufeff" + file.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="kotonoha-words.csv"'},
    )


def collection_id(db, user, name):
    return one(
        db,
        """INSERT INTO collections(user_id,name) VALUES (:user,:name)
                      ON CONFLICT(user_id,name) DO UPDATE SET name=excluded.name RETURNING id""",
        user=user,
        name=name,
    )["id"]


@router.post("/user-words/import")
def import_csv(data: Import, db: DB, user: User):
    added = skipped = 0
    try:
        reader = csv.DictReader(io.StringIO(data.csv.lstrip("\ufeff"), newline=""), strict=True)
        if not set(CSV_FIELDS[:3]).issubset(reader.fieldnames or []):
            raise HTTPException(422, "CSV должен содержать spelling, reading, translation")
        for line, item in enumerate(reader, 2):
            if line > 2001 or None in item:
                raise HTTPException(422, f"Некорректная строка CSV №{line}")
            item = {key: csv_unescape(item.get(key) or "") for key in CSV_FIELDS}
            try:
                collections = [
                    Collection(name=name) for name in item["collections"].split("|") if name.strip()
                ]
                draft = Word(
                    spelling=item["spelling"],
                    reading=item["reading"],
                    translation=item["translation"],
                    level=item["level"] or None,
                    pos=item["pos"] or None,
                    notes=item["notes"],
                    favorite=item["favorite"].casefold() in {"true", "1", "yes"},
                    tags=item["tags"].split("|") if item["tags"] else [],
                    collections=[collection_id(db, user["id"], c.name) for c in collections],
                )
                if insert_word(db, user["id"], draft, skip=True):
                    added += 1
                else:
                    skipped += 1
            except (ValidationError, HTTPException) as error:
                raise HTTPException(422, f"Проверьте значения в строке CSV №{line}") from error
    except csv.Error as error:
        raise HTTPException(422, "Не удалось прочитать CSV") from error
    return {"added": added, "skipped": skipped}


@router.post("/user-words", status_code=201)
def add_word(data: Word, db: DB, user: User):
    return personal(db, user["id"], insert_word(db, user["id"], data))


@router.get("/user-words/{word_id}")
def get_personal(db: DB, user: User, word_id: int):
    result = personal(db, user["id"], word_id)
    result["progress"] = rows(
        db, "SELECT * FROM learning_progress WHERE user_word_id=:id", id=word_id
    )
    return result


@router.patch("/user-words/{word_id}")
def edit_word(word_id: int, data: Word, db: DB, user: User):
    current = required(
        one(
            db,
            "SELECT * FROM user_words WHERE user_id=:user AND id=:id FOR UPDATE",
            user=user["id"],
            id=word_id,
        )
    )
    changes = data.model_dump(exclude_unset=True, exclude={"tags", "collections", "word_id"})
    merged = Word(
        **{
            key: changes.get(key, current[key])
            for key in ("spelling", "reading", "translation", "level", "pos", "notes", "favorite")
        }
    )
    values = word_values(merged)
    for field in ("spelling", "reading"):
        if current["word_id"] and values[field] != current[field]:
            raise HTTPException(422, "Написание и чтение словарного слова заданы источником")
    conflict = one(
        db,
        """SELECT id FROM user_words WHERE user_id=:user AND id<>:id
                          AND spelling_key=:spelling_key AND reading_key=:reading_key""",
        user=user["id"],
        id=word_id,
        spelling_key=values["spelling_key"],
        reading_key=values["reading_key"],
    )
    if conflict:
        raise HTTPException(409, "Слово уже есть в вашем словаре")
    execute(
        db,
        """UPDATE user_words SET spelling=:spelling,reading=:reading,translation=:translation,
                   level=:level,pos=:pos,notes=:notes,favorite=:favorite,spelling_key=:spelling_key,
                   reading_key=:reading_key,updated_at=now() WHERE id=:id""",
        id=word_id,
        notes=merged.notes,
        favorite=merged.favorite,
        **values,
    )
    set_links(db, user["id"], word_id, data, update=True)
    return personal(db, user["id"], word_id)


@router.delete("/user-words/{word_id}", status_code=204)
def delete_word(db: DB, user: User, word_id: int):
    required(
        one(
            db,
            "DELETE FROM user_words WHERE user_id=:user AND id=:id RETURNING id",
            user=user["id"],
            id=word_id,
        )
    )


@router.get("/collections")
def collections_list(db: DB, user: User):
    return rows(
        db,
        """SELECT c.id,c.name,count(cw.user_word_id) AS count FROM collections c
                       LEFT JOIN collection_words cw ON cw.collection_id=c.id WHERE c.user_id=:user
                       GROUP BY c.id ORDER BY c.name""",
        user=user["id"],
    )


@router.post("/collections", status_code=201)
def create_collection(data: Collection, db: DB, user: User):
    result = one(
        db,
        """INSERT INTO collections(user_id,name) VALUES (:user,:name)
                        ON CONFLICT DO NOTHING RETURNING id,name""",
        user=user["id"],
        name=data.name,
    )
    if not result:
        raise HTTPException(409, "Коллекция уже существует")
    return {**result, "count": 0}


@router.delete("/collections/{collection}", status_code=204)
def delete_collection(db: DB, user: User, collection: int):
    required(
        one(
            db,
            "DELETE FROM collections WHERE user_id=:user AND id=:id RETURNING id",
            user=user["id"],
            id=collection,
        )
    )
