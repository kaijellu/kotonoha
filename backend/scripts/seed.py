import json
from pathlib import Path

from app.db import engine, execute, kana, one

DATA = Path(__file__).resolve().parents[2] / "data" / "seed.json"


def main():
    data = json.loads(DATA.read_text(encoding="utf-8"))
    with engine.begin() as db:
        execute(db, "SELECT pg_advisory_xact_lock(868690701)")
        for item in data["kanji"]:
            execute(
                db,
                """INSERT INTO kanji (literal,meaning,strokes,radical,level)
                       VALUES (:literal,:meaning,:strokes,:radical,:level)
                       ON CONFLICT(literal) DO UPDATE SET meaning=excluded.meaning,
                       strokes=excluded.strokes,radical=excluded.radical,level=excluded.level""",
                literal=item["literal"],
                meaning=item["meaning_ru"] or item["meaning"],
                strokes=item["strokes"],
                radical=item["radical"],
                level=item["level"],
            )
            for kind, readings in item["readings"].items():
                for reading in readings:
                    execute(
                        db,
                        """INSERT INTO kanji_readings VALUES (:literal,:kind,:reading)
                               ON CONFLICT DO NOTHING""",
                        literal=item["literal"],
                        kind=kind,
                        reading=reading,
                    )
        for word in data["words"]:
            entry = one(
                db,
                """INSERT INTO words(source_key,spelling,level,pos,notes,source)
                             VALUES (:key,:spelling,:level,:pos,:notes,:source)
                             ON CONFLICT(source_key) DO UPDATE SET level=excluded.level,
                             pos=excluded.pos,notes=excluded.notes RETURNING id""",
                key=word["source_key"],
                spelling=word["spelling"],
                level=word["level"],
                pos=word["pos"],
                notes=word.get("notes"),
                source="JMdict / EDRDG · JLPT: Jonathan Waller (Tanos)",
            )
            word_id = entry["id"]
            readings = [
                {"reading": word["reading"], "romaji": word["romaji"]},
                *word.get("alternatives", []),
            ]
            for order, reading in enumerate(readings):
                execute(
                    db,
                    """INSERT INTO word_readings VALUES (:id,:reading,:folded,:romaji,:order)
                           ON CONFLICT (word_id,reading) DO UPDATE SET folded=excluded.folded,
                           romaji=excluded.romaji,display_order=excluded.display_order""",
                    id=word_id,
                    folded=kana(reading["reading"]),
                    order=order,
                    **reading,
                )
            for lang in ("ru", "en"):
                for order, gloss in enumerate(word[lang]):
                    execute(
                        db,
                        """INSERT INTO word_translations VALUES (:id,:lang,:gloss,:order)
                               ON CONFLICT DO NOTHING""",
                        id=word_id,
                        lang=lang,
                        gloss=gloss,
                        order=order,
                    )
            for link in word["kanji"]:
                execute(
                    db,
                    """INSERT INTO word_kanji VALUES (:id,:position,:literal,:context_reading)
                           ON CONFLICT(word_id,position) DO UPDATE SET
                           literal=excluded.literal,context_reading=excluded.context_reading""",
                    id=word_id,
                    **link,
                )
            for example in word["examples"]:
                execute(
                    db,
                    """INSERT INTO example_sentences(word_id,sentence,translation,language,source)
                               VALUES (:id,:sentence,:translation,:language,:source)
                               ON CONFLICT(word_id,sentence) DO UPDATE SET translation=excluded.translation,
                               language=excluded.language,source=excluded.source""",
                    id=word_id,
                    **example,
                )
    print(
        f"Seed: {len(data['words'])} words, {len(data['kanji'])} kanji, "
        f"{sum(len(word['examples']) for word in data['words'])} examples"
    )


if __name__ == "__main__":
    main()
