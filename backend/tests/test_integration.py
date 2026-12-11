import os
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.db import engine, execute, now, one
from app.main import app

pytestmark = pytest.mark.skipif(
    os.getenv("KOTONOHA_INTEGRATION") != "1", reason="Requires PostgreSQL with migrations and seed"
)
PASSWORD = "local-test-password"
PREFIX = "/api/v1"


@pytest.fixture
def accounts():
    clients = []
    account_ids = []
    for label in ["A", "B"]:
        client = TestClient(app)
        email = f"qa-{uuid4().hex}@example.com"
        response = client.post(
            PREFIX + "/auth/register", json={"name": label, "email": email, "password": PASSWORD}
        )
        assert response.status_code == 201, response.text
        cookie_flags = {
            part.strip().casefold() for part in response.headers["Set-Cookie"].split(";")[1:]
        }
        assert {"httponly", "samesite=strict"} <= cookie_flags
        account_ids.append(response.json()["id"])
        clients.append((client, email, response.json()["id"]))
    yield clients
    with engine.begin() as db:
        execute(db, "DELETE FROM users WHERE id=ANY(:ids)", ids=account_ids)


def test_auth_profile_and_isolation(accounts):
    (client, email, _), (other, _, _) = accounts
    result = client.post(
        PREFIX + "/user-words",
        json={
            "spelling": "猫",
            "reading": "ねこ",
            "translation": "кошка",
        },
    )
    local_id = result.json()["id"]
    assert other.get(f"{PREFIX}/user-words/{local_id}").status_code == 404
    assert other.delete(f"{PREFIX}/user-words/{local_id}").status_code == 404
    assert other.patch(f"{PREFIX}/user-words/{local_id}", json={"notes": "x"}).status_code == 404
    assert (
        client.post(
            PREFIX + "/user-words", headers={"Origin": "https://example.com"}, json={}
        ).status_code
        == 403
    )
    assert (
        client.patch(PREFIX + "/users/me", json={"name": "Проверка"}).json()["name"] == "Проверка"
    )
    assert (
        client.patch(PREFIX + "/settings", json={"theme": "dark", "new_goal": 15}).json()["theme"]
        == "dark"
    )
    assert client.post(PREFIX + "/auth/logout").status_code == 204
    assert client.get(PREFIX + "/users/me").status_code == 401
    assert (
        client.post(
            PREFIX + "/auth/login", json={"email": email, "password": "invalid-pass"}
        ).status_code
        == 401
    )
    assert (
        client.post(PREFIX + "/auth/login", json={"email": email, "password": PASSWORD}).status_code
        == 200
    )
    assert client.get(PREFIX + "/users/me").json()["settings"]["new_goal"] == 15
    assert (
        client.put(
            PREFIX + "/users/me/password",
            json={
                "current_password": PASSWORD,
                "new_password": "updated-local-password",
            },
        ).status_code
        == 204
    )
    assert (
        client.post(PREFIX + "/auth/login", json={"email": email, "password": PASSWORD}).status_code
        == 401
    )


def test_catalogue_and_personal_csv(accounts):
    (client, _, _), (other, _, _) = accounts
    for term in ("学校", "ガッコウ", "школа", "school"):
        answer = client.get(PREFIX + "/words", params={"q": term})
        assert answer.status_code == 200, answer.text
        assert any(word["spelling"] == "学校" for word in answer.json()["items"])
    assert client.get(PREFIX + "/words").json()["total"] >= 200
    assert client.get(PREFIX + "/kanji").json()["total"] >= 100
    kanji = client.get(PREFIX + "/kanji/生").json()
    assert {"せい", "しょう", "なま", "い"} <= {row["context_reading"] for row in kanji["words"]}
    assert client.put(PREFIX + "/user-kanji/生").status_code == 204
    assert client.get(PREFIX + "/user-kanji").json()["total"] == 1
    assert client.delete(PREFIX + "/user-kanji/生").status_code == 204
    collection = client.post(PREFIX + "/collections", json={"name": "Genki I"}).json()["id"]
    assert (
        other.post(
            PREFIX + "/user-words",
            json={
                "spelling": "声",
                "reading": "こえ",
                "translation": "голос",
                "collections": [collection],
            },
        ).status_code
        == 404
    )
    data = {
        "spelling": "声",
        "reading": "こえ",
        "translation": "голос",
        "tags": ["звуки"],
        "collections": [collection],
        "favorite": True,
    }
    created = client.post(PREFIX + "/user-words", json=data)
    assert created.status_code == 201, created.text
    ident = created.json()["id"]
    assert client.post(PREFIX + "/user-words", json={**data, "reading": "コエ"}).status_code == 409
    updated = client.patch(f"{PREFIX}/user-words/{ident}", json={"notes": "моя заметка"}).json()
    assert updated["notes"] == "моя заметка" and updated["tags"] == ["звуки"]
    exported = client.get(PREFIX + "/user-words/export")
    assert exported.status_code == 200 and "моя заметка" in exported.text
    assert (
        client.post(PREFIX + "/user-words/import", json={"csv": exported.text}).json()["skipped"]
        == 1
    )
    assert client.delete(f"{PREFIX}/user-words/{ident}").status_code == 204
    actual = client.post(PREFIX + "/user-words/import", json={"csv": exported.text}).json()
    assert actual["added"] == 1
    assert (
        client.get(
            PREFIX + "/user-words", params={"tag": "звуки", "collection": collection}
        ).json()["total"]
        == 1
    )


def test_all_modes_and_progress(accounts):
    (client, _, uid), (other, _, _) = accounts
    collection = client.post(PREFIX + "/collections", json={"name": "Training QA"}).json()["id"]
    dictionary = client.get(PREFIX + "/words", params={"q": "学校"}).json()["items"]
    word_id = next(word["id"] for word in dictionary if word["spelling"] == "学校")
    result = client.post(
        PREFIX + "/user-words", json={"word_id": word_id, "collections": [collection]}
    )
    assert result.status_code == 201, result.text
    personal_id = result.json()["id"]
    cases = {
        "reading": "ガッコウ",
        "recognition": "学校",
        "meaning": "школа",
        "writing": "学校",
        "context": "がっ",
        "sentence": "がっこう",
        "cards": "",
        "mistakes": "がっ",
    }
    for mode, answer in cases.items():
        started = client.post(
            PREFIX + "/training",
            json={
                "mode": mode,
                "count": 1,
                "collection_id": collection,
                "kanji": "学",
            },
        )
        assert started.status_code == 201, started.text
        training = started.json()
        assert "expected" not in training["question"]
        assert ("card" in training["question"]) == (mode == "cards")
        if mode in {"context", "sentence", "mistakes"}:
            assert training["question"]["highlight"] is not None
        ident = training["id"]
        assert other.get(f"{PREFIX}/training/{ident}").status_code == 404
        body = {"index": 0, "answer": answer, "rating": "good" if mode == "cards" else None}
        if mode == "context":
            body["answer"] = "かく"
        checked = client.post(f"{PREFIX}/training/{ident}/answer", json=body)
        assert checked.status_code == 200, checked.text
        assert checked.json()["correct"] == (mode != "context")
        assert client.post(f"{PREFIX}/training/{ident}/answer", json=body).json() == checked.json()
        if mode == "context":
            assert checked.json()["expected"] == "がっ"
        step = client.post(f"{PREFIX}/training/{ident}/advance", json={"index": 0})
        assert step.status_code == 200, step.text
        assert step.json()["summary"]["errors"] == (mode == "context")
        assert (
            client.post(f"{PREFIX}/training/{ident}/advance", json={"index": 0}).json()
            == step.json()
        )
    with engine.connect() as db:
        data = one(
            db,
            """SELECT count(*) AS skills,min(due_at) AS due
                          FROM learning_progress WHERE user_word_id=:id""",
            id=personal_id,
        )
        assert data["skills"] == 4 and data["due"] > now()
    stats = client.get(PREFIX + "/statistics", params={"period": "all"})
    assert stats.status_code == 200, stats.text
    assert stats.json()["totals"]["sessions"] == len(cases)
    assert stats.json()["totals"]["correct"] == len(cases) - 1
    assert other.get(PREFIX + "/statistics").json()["totals"]["answered"] == 0
    with engine.begin() as db:
        execute(
            db,
            """UPDATE learning_progress SET due_at=now()-INTERVAL '1 minute'
                       WHERE user_word_id=:id AND skill='writing'""",
            id=personal_id,
        )
    queued = client.get(PREFIX + "/reviews").json()
    assert queued["due_skills"] == 1
    started = client.post(PREFIX + "/reviews/start?count=1")
    assert started.status_code == 201, started.text
    assert started.json()["question"]["mode"] == "writing"
    assert uid > 0
