import json
import os
import unicodedata
from datetime import datetime, timezone
from typing import Annotated

from fastapi import Depends, HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL, Connection

database_url = os.environ.get("DATABASE_URL") or URL.create(
    "postgresql+psycopg",
    username=os.environ.get("POSTGRES_USER", "kotonoha"),
    password=os.environ.get("POSTGRES_PASSWORD", "kotonoha_local"),
    host=os.environ.get("DB_HOST", "127.0.0.1"),
    port=int(os.environ.get("DB_PORT", "5432")),
    database=os.environ.get("POSTGRES_DB", "kotonoha"),
)
engine = create_engine(database_url, pool_pre_ping=True, hide_parameters=True)


def transaction():
    with engine.begin() as connection:
        yield connection


DB = Annotated[Connection, Depends(transaction)]


def execute(db, statement, **params):
    return db.execute(text(statement), params)


def rows(db, statement, **params):
    return [dict(row) for row in execute(db, statement, **params).mappings()]


def one(db, statement, **params):
    row = execute(db, statement, **params).mappings().first()
    return dict(row) if row is not None else None


def required(row, message="Запись не найдена"):
    if row is None:
        raise HTTPException(404, message)
    return row


def value(db, statement, **params):
    return execute(db, statement, **params).scalar()


def json_string(data):
    return json.dumps(data, ensure_ascii=False)


def now():
    return datetime.now(timezone.utc)


def normalized(text_value):
    return " ".join(unicodedata.normalize("NFKC", text_value).split()).casefold()


def kana(text_value):
    return "".join(
        chr(ord(char) - 0x60) if "ァ" <= char <= "ヶ" else char for char in normalized(text_value)
    ).replace(" ", "")


def pattern(search):
    escaped = search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"
