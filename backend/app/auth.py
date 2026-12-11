import hashlib
import os
import secrets
from datetime import timedelta
from typing import Annotated
from urllib.parse import urlsplit

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Depends, HTTPException, Request, Response

from app.db import DB, execute, json_string, now, one
from app.schemas import Credentials, PasswordChange, Preferences, Profile, Registration

router = APIRouter()
hasher = PasswordHasher()
DUMMY_HASH = hasher.hash(secrets.token_urlsafe(32))
COOKIE = "kotonoha_session"
SESSION_LIFETIME = timedelta(days=14)
TRUSTED_ORIGINS = set(
    os.environ.get(
        "APP_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:8000,http://127.0.0.1:8000",
    ).split(",")
)


def check_origin(request):
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    origin = request.headers.get("origin")
    if request.headers.get("sec-fetch-site") == "cross-site" and origin not in TRUSTED_ORIGINS:
        raise HTTPException(403, "Недопустимый источник запроса")
    if origin and origin not in TRUSTED_ORIGINS:
        actual = urlsplit(str(request.url))
        if origin != f"{actual.scheme}://{actual.netloc}":
            raise HTTPException(403, "Недопустимый источник запроса")


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def verified(password_hash, password):
    try:
        return hasher.verify(password_hash, password)
    except VerificationError:
        return False


def session_cookie(db, response, user_id):
    execute(db, "DELETE FROM auth_sessions WHERE expires_at <= now()")
    token = secrets.token_urlsafe(32)
    execute(
        db,
        "INSERT INTO auth_sessions VALUES (:digest, :user, :expires)",
        digest=digest(token),
        user=user_id,
        expires=now() + SESSION_LIFETIME,
    )
    response.set_cookie(
        COOKIE,
        token,
        max_age=int(SESSION_LIFETIME.total_seconds()),
        httponly=True,
        secure=os.getenv("COOKIE_SECURE") == "true",
        samesite="strict",
        path="/",
    )


def current_user(request: Request, db: DB):
    token = request.cookies.get(COOKIE, "")
    user = (
        one(
            db,
            """SELECT users.id, users.name, users.email FROM users
               JOIN auth_sessions AS s ON s.user_id = users.id
               WHERE s.digest = :token AND s.expires_at > now()""",
            token=digest(token),
        )
        if token
        else None
    )
    if not user:
        raise HTTPException(401, "Войдите в свой аккаунт")
    return user


User = Annotated[dict, Depends(current_user)]


def settings(db, user_id):
    return one(
        db,
        """SELECT level, new_goal, review_goal, theme, language, furigana, romaji,
                             preferred_modes, timezone FROM user_settings WHERE user_id = :user""",
        user=user_id,
    )


@router.post("/auth/register", status_code=201)
def register(data: Registration, db: DB, response: Response):
    user = one(
        db,
        """INSERT INTO users (email, name, password_hash) VALUES (:email, :name, :password)
               ON CONFLICT (email) DO NOTHING RETURNING id, name, email""",
        email=data.email.casefold(),
        name=data.name,
        password=hasher.hash(data.password),
    )
    if not user:
        raise HTTPException(409, "Аккаунт с таким адресом уже существует")
    execute(
        db,
        "INSERT INTO user_settings(user_id, level, timezone) VALUES (:id,:level,:tz)",
        id=user["id"],
        level=data.level,
        tz=data.timezone,
    )
    session_cookie(db, response, user["id"])
    return {**user, "settings": settings(db, user["id"])}


@router.post("/auth/login")
def login(data: Credentials, db: DB, response: Response):
    user = one(
        db,
        "SELECT id, name, email, password_hash FROM users WHERE email = :email FOR UPDATE",
        email=data.email.casefold(),
    )
    if not verified(user["password_hash"] if user else DUMMY_HASH, data.password) or not user:
        raise HTTPException(401, "Неверная почта или пароль")
    user.pop("password_hash")
    session_cookie(db, response, user["id"])
    return {**user, "settings": settings(db, user["id"])}


@router.post("/auth/logout", status_code=204)
def logout(request: Request, db: DB):
    token = request.cookies.get(COOKIE)
    if token:
        execute(db, "DELETE FROM auth_sessions WHERE digest = :token", token=digest(token))
    response = Response(status_code=204)
    response.delete_cookie(COOKIE)
    return response


@router.get("/users/me")
def me(db: DB, user: User):
    return {**user, "settings": settings(db, user["id"])}


@router.patch("/users/me")
def profile(data: Profile, db: DB, user: User):
    execute(
        db,
        "UPDATE users SET name = :name, updated_at = now() WHERE id = :id",
        name=data.name,
        id=user["id"],
    )
    return me(db, {**user, "name": data.name})


@router.put("/users/me/password", status_code=204)
def password(data: PasswordChange, db: DB, user: User, request: Request):
    record = one(db, "SELECT password_hash FROM users WHERE id = :id FOR UPDATE", id=user["id"])
    if not verified(record["password_hash"], data.current_password):
        raise HTTPException(400, "Неверный текущий пароль")
    execute(
        db,
        "UPDATE users SET password_hash = :password, updated_at = now() WHERE id = :id",
        password=hasher.hash(data.new_password),
        id=user["id"],
    )
    execute(
        db,
        "DELETE FROM auth_sessions WHERE user_id = :id AND digest <> :token",
        id=user["id"],
        token=digest(request.cookies[COOKIE]),
    )


@router.get("/settings")
def get_settings(db: DB, user: User):
    return settings(db, user["id"])


@router.patch("/settings")
def update_settings(data: Preferences, db: DB, user: User):
    changes = data.model_dump(exclude_unset=True)
    if changes:
        assignments = []
        for field in changes:
            if field == "preferred_modes":
                changes[field] = json_string(list(dict.fromkeys(changes[field])))
                assignments.append(f"{field} = CAST(:{field} AS jsonb)")
            else:
                assignments.append(f"{field} = :{field}")
        execute(
            db,
            f"UPDATE user_settings SET {', '.join(assignments)}, updated_at = now() "
            "WHERE user_id = :id",
            **changes,
            id=user["id"],
        )
    return get_settings(db, user)
