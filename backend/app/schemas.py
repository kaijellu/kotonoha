from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, field_validator

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]

Level = Literal["N5", "N4", "N3", "N2", "N1"]
Rating = Literal["again", "hard", "good", "easy"]
Mode = Literal[
    "reading", "recognition", "meaning", "writing", "context", "sentence", "cards", "mistakes"
]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)


class Credentials(Input):
    email: EmailStr
    password: Annotated[str, Field(min_length=8, max_length=128)]


class Registration(Credentials):
    name: Name
    level: Level = "N5"
    timezone: str = "UTC"

    @field_validator("timezone")
    @classmethod
    def check_timezone(cls, value):
        return valid_timezone(value)


def valid_timezone(value):
    try:
        if len(value) > 80:
            raise ValueError("Неверный часовой пояс")
        ZoneInfo(value)
    except ZoneInfoNotFoundError as error:
        raise ValueError("Неверный часовой пояс") from error
    return value


class Profile(Input):
    name: Name


class PasswordChange(Input):
    current_password: Annotated[str, Field(min_length=8, max_length=128)]
    new_password: Annotated[str, Field(min_length=8, max_length=128)]


class Preferences(Input):
    level: Level = "N5"
    new_goal: Annotated[int, Field(ge=1, le=100)] = 10
    review_goal: Annotated[int, Field(ge=1, le=200)] = 20
    theme: Literal["light", "dark"] = "light"
    language: Literal["ru", "en"] = "ru"
    furigana: bool = True
    romaji: bool = False
    preferred_modes: list[Mode] = Field(default_factory=list, max_length=8)
    timezone: str = "UTC"

    @field_validator("timezone")
    @classmethod
    def check_timezone(cls, value):
        return valid_timezone(value)


class Collection(Input):
    name: Name


class Word(Input):
    word_id: Annotated[int, Field(gt=0)] | None = None
    spelling: str = Field("", max_length=120)
    reading: str = Field("", max_length=180)
    translation: str = Field("", max_length=500)
    level: Level | None = None
    pos: str | None = Field(None, max_length=100)
    notes: str = Field("", max_length=2000)
    favorite: bool = False
    tags: list[Annotated[str, Field(max_length=50)]] = Field(default_factory=list, max_length=30)
    collections: list[int] = Field(default_factory=list, max_length=100)


class Import(Input):
    csv: str = Field(max_length=1_000_000)


class Training(Input):
    mode: Mode
    level: Level | None = None
    count: int = Field(10, ge=1, le=50)
    collection_id: int | None = Field(None, gt=0)
    kanji: str | None = Field(None, min_length=1, max_length=1)
    pool: Literal["all", "personal", "new", "due", "hard"] = "all"


class Submission(Input):
    index: int = Field(ge=0, le=49)
    answer: str = Field("", max_length=500)
    skipped: bool = False
    rating: Rating | None = None


class Review(Input):
    index: int = Field(ge=0, le=49)
    rating: Rating
