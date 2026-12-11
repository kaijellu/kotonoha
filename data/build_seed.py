"""Build the bundled, attributed seed from downloaded source archives."""

import argparse
import csv
import gzip
import io
import json
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

from pykakasi import kakasi

ROOT = Path(__file__).parent
XML_LANG = "{http://www.w3.org/XML/1998/namespace}lang"
KANJI = re.compile(r"[一-龯々]")
POS = (
    ("adverb", "adverb"),
    ("adjective", "adjective"),
    ("Godan verb", "verb"),
    ("Ichidan verb", "verb"),
    ("suru verb", "verb"),
    ("Kuru verb", "verb"),
    ("noun", "noun"),
    ("interjection", "interjection"),
    ("conjunction", "conjunction"),
    ("particle", "particle"),
)

ALTERNATIVES = {"日本": {"にっぽん"}, "行く": {"ゆく"}, "毎年": {"まいねん"}}
NOTES = {
    "今日": "Чтение きょう относится ко всему слову.",
    "大人": "Чтение おとな относится ко всему слову.",
    "一日": "В этой записи ついたち означает первое число месяца.",
}


def xml_records(path, tag):
    with gzip.open(path) as file:
        context = iter(ET.iterparse(file, events=("start", "end")))
        _, root = next(context)
        for event, elem in context:
            if event == "end" and elem.tag == tag:
                yield elem
                root.remove(elem)


def levels(sources):
    index = {}
    for level in ("N5", "N4"):
        with (sources / f"{level.lower()}.csv").open() as file:
            for row in csv.DictReader(file):
                index.setdefault((row["jmdict_seq"], row["kana"]), level)
    return index


def build_words(sources):
    converter = kakasi()
    glossary = {}
    with (ROOT / "glosses.tsv").open() as file:
        for spelling, reading, ru in csv.reader(file, delimiter="\t"):
            glossary[spelling, reading] = ru.split("; ")
    level_index = levels(sources)
    hits = {}
    for entry in xml_records(sources / "JMdict.gz", "entry"):
        seq = entry.findtext("ent_seq")
        spellings = entry.findall("./k_ele/keb")
        for form in entry.findall("r_ele"):
            reading = form.findtext("reb")
            restrict = {element.text for element in form.findall("re_restr")}
            valid = [
                element.text
                for element in spellings
                if not restrict or element.text in restrict
            ]
            if not valid or form.find("re_nokanji") is not None:
                valid.append(reading)
            for spelling in valid:
                pair = spelling, reading
                if pair not in glossary:
                    continue
                glosses = []
                kinds = []
                for sense in entry.findall("sense"):
                    words = {element.text for element in sense.findall("stagk")}
                    readings = {element.text for element in sense.findall("stagr")}
                    if (words and spelling not in words) or (
                        readings and reading not in readings
                    ):
                        continue
                    kinds.extend(record.text for record in sense.findall("pos"))
                    glosses.extend(
                        record.text
                        for record in sense.findall("gloss")
                        if record.attrib.get(XML_LANG, "eng") == "eng"
                    )
                if not glosses:
                    continue
                matches_level = level_index.get((seq, reading))
                priority = bool(matches_level), form.find("re_pri") is not None
                if pair in hits and priority <= hits[pair][0]:
                    continue
                pos = next(
                    (name for token, name in POS if kinds and token in kinds[0]), None
                )
                alternatives = [
                    alternate
                    for alt_form in entry.findall("r_ele")
                    if (alternate := alt_form.findtext("reb"))
                    in ALTERNATIVES.get(spelling, set())
                    and (
                        not alt_form.findall("re_restr")
                        or any(
                            restriction.text == spelling
                            for restriction in alt_form.findall("re_restr")
                        )
                    )
                ]
                hits[pair] = (
                    priority,
                    {
                        "source_key": f"jmdict:{seq}:{spelling}:{reading}",
                        "spelling": spelling,
                        "reading": reading,
                        "romaji": "".join(
                            x["hepburn"] for x in converter.convert(reading)
                        ),
                        "en": list(dict.fromkeys(glosses))[:10],
                        "ru": glossary[pair],
                        "alternatives": [
                            {
                                "reading": alternate,
                                "romaji": "".join(
                                    chunk["hepburn"]
                                    for chunk in converter.convert(alternate)
                                ),
                            }
                            for alternate in alternatives
                        ],
                        "notes": NOTES.get(spelling),
                        "level": matches_level,
                        "pos": pos,
                        "examples": [],
                    },
                )
    print("Unmatched glossary pairs:", [pair for pair in glossary if pair not in hits])
    return [hits[pair][1] for pair in glossary if pair in hits]


def build_kanji(sources, words):
    required = {ch for word in words for ch in word["spelling"] if KANJI.fullmatch(ch)}
    with (sources / "jlpt-kanji.csv").open() as file:
        mappings = {
            literal: f"N{level}" for literal, level in list(csv.reader(file))[1:]
        }
    starter = {literal for literal, level in mappings.items() if level in {"N4", "N5"}}
    localized = dict(
        zip(
            "生日人大小上下行来出入月年学食見読",
            [
                "жизнь; рождение",
                "день; солнце",
                "человек",
                "большой",
                "маленький",
                "верх; подниматься",
                "низ; спускаться",
                "идти; действие",
                "приходить",
                "выходить; выносить",
                "входить; вносить",
                "луна; месяц",
                "год",
                "учёба; учиться",
                "еда; есть",
                "смотреть; видеть",
                "читать",
            ],
            strict=True,
        )
    )
    result = []
    for item in xml_records(sources / "kanjidic2.xml.gz", "character"):
        literal = item.findtext("literal")
        if literal not in required | starter:
            continue
        glosses = [
            meaning.text
            for meaning in item.findall("./reading_meaning/rmgroup/meaning")
            if not meaning.attrib
        ]
        radical = item.find("./radical/rad_value[@rad_type='classical']")
        result.append(
            {
                "literal": literal,
                "meaning": "; ".join(glosses[:5]),
                "meaning_ru": localized.get(literal),
                "strokes": int(item.findtext("./misc/stroke_count")),
                "level": mappings.get(literal),
                "radical": int(radical.text) if radical is not None else None,
                "readings": {
                    kind: [
                        field.text
                        for field in item.findall(
                            f"./reading_meaning/rmgroup/reading[@r_type='ja_{kind}']"
                        )
                    ]
                    for kind in ("on", "kun")
                },
            }
        )
    return result


def examples(sources, words):
    written = [
        word
        for word in words
        if len(word["spelling"]) >= 2 and KANJI.search(word["spelling"])
    ]
    lookup = {}
    for word in written:
        lookup.setdefault(word["spelling"], []).append(word)
    unambiguous = {
        spelling: entries[0]
        for spelling, entries in lookup.items()
        if len(entries) == 1
    }
    regex = re.compile(
        "|".join(map(re.escape, sorted(unambiguous, key=len, reverse=True)))
    )
    picked = {}
    with (
        zipfile.ZipFile(sources / "jpn-eng.zip") as archive,
        archive.open("jpn.txt") as sample,
    ):
        for en, jp, attribution in csv.reader(
            io.TextIOWrapper(sample, encoding="utf-8"),
            delimiter="\t",
            quoting=csv.QUOTE_NONE,
        ):
            if not 6 <= len(jp) <= 34 or not 11 <= len(en) <= 95:
                continue
            for match in regex.finditer(jp):
                spelling = match.group()
                compound = all(KANJI.fullmatch(c) for c in spelling)
                if compound and (
                    (match.start() and KANJI.fullmatch(jp[match.start() - 1]))
                    or (match.end() < len(jp) and KANJI.fullmatch(jp[match.end()]))
                ):
                    continue
                word = unambiguous[spelling]
                tokens = {
                    x
                    for x in re.findall("[a-z]+", " ".join(word["en"][:5]).lower())
                    if len(x) >= 4
                }
                english = set(re.findall("[a-z]+", en.lower()))
                if not any(term in english or f"{term}s" in english for term in tokens):
                    continue
                score = (len(jp), len(en))
                if spelling not in picked or score < picked[spelling][0]:
                    picked[spelling] = (
                        score,
                        {
                            "sentence": jp,
                            "translation": en,
                            "language": "en",
                            "source": attribution,
                        },
                    )
    for spelling, (_, example) in picked.items():
        unambiguous[spelling]["examples"].append(example)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path)
    args = parser.parse_args()
    words = build_words(args.sources)
    kanji = build_kanji(args.sources, words)
    literals = {item["literal"] for item in kanji}
    context = {}
    with (ROOT / "context.tsv").open() as file:
        for spelling, reading, position, part in csv.reader(file, delimiter="\t"):
            context[spelling, reading, int(position)] = part
    for word in words:
        spelling, reading = word["spelling"], word["reading"]
        word["kanji"] = [
            {
                "literal": c,
                "position": i,
                "context_reading": context.get((spelling, reading, i)),
            }
            for i, c in enumerate(spelling)
            if c in literals
        ]
    examples(args.sources, words)
    totals = len(words), len(kanji), sum(len(word["examples"]) for word in words)
    print("Words, kanji, examples:", totals)
    assert all(
        actual >= minimum
        for actual, minimum in zip(totals, (200, 100, 50), strict=True)
    )
    with (ROOT / "seed.json").open("w") as file:
        json.dump({"words": words, "kanji": kanji}, file, ensure_ascii=False, indent=2)
        file.write("\n")


if __name__ == "__main__":
    main()
