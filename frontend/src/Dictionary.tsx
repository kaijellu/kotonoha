import {
  ArrowRight,
  BookPlus,
  Check,
  ChevronRight,
  Languages,
  Plus,
  Search,
  Zap,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, endpoint, useApi } from "./api";
import {
  levels,
  posLabels,
  type DictionaryWord,
  type Example,
  type Kanji,
  type Page,
} from "./model";
import {
  Back,
  Badge,
  Empty,
  Failed,
  Japanese,
  Loading,
  PageHeader,
  Pager,
  Panel,
  StatusPill,
  useAction,
  useApp,
} from "./ui";

export function ExampleLine({ example }: { example: Example }) {
  const match = /#(\d+) \(([^)]+)\).*?#(\d+) \(([^)]+)\)/.exec(example.source);
  return (
    <div className="example">
      <Japanese text={example.sentence} />
      <p lang={example.language}>{example.translation}</p>
      {match && (
        <small>
          <a href={`https://tatoeba.org/sentences/show/${match[3]}`}>
            Tatoeba · {match[4]}
          </a>
          {" / "}
          <a href={`https://tatoeba.org/sentences/show/${match[1]}`}>
            {match[2]}
          </a>
        </small>
      )}
    </div>
  );
}

export function WordSave({
  word,
  full = false,
}: {
  word: DictionaryWord;
  full?: boolean;
}) {
  const { t, notify } = useApp();
  const action = useAction();
  const query = useQueryClient();
  if (word.saved_id)
    return (
      <Link
        to="/my-words"
        className={full ? "button secondary" : "icon-button added"}
        aria-label={t("В моём словаре", "In my vocabulary")}
        title={t("В моём словаре", "In my vocabulary")}
      >
        <Check size={18} />
        {full && t("В моём словаре", "In my vocabulary")}
      </Link>
    );
  return (
    <button
      className={full ? "button primary" : "icon-button"}
      disabled={action.pending}
      aria-label={t(`Добавить ${word.spelling}`, `Add ${word.spelling}`)}
      title={t("Добавить слово", "Add word")}
      onClick={() =>
        action.run(async () => {
          await api("/user-words", "POST", { word_id: word.id });
          await query.invalidateQueries();
          notify(t("Слово добавлено", "Word added"));
        })
      }
    >
      <Plus size={19} />
      {full && t("В мои слова", "Add to my words")}
    </button>
  );
}

function WordRow({ word }: { word: DictionaryWord }) {
  const { user, t } = useApp();
  const gloss =
    user.settings.language === "en" && word.en.length
      ? word.en
      : word.ru.length
        ? word.ru
        : word.en;
  return (
    <div className="word-row">
      <Link className="word-link" to={`/dictionary/${word.id}`}>
        <span className="word-script">
          <Japanese
            text={word.spelling}
            reading={word.readings[0]}
            furigana={user.settings.furigana}
          />
          {(!user.settings.furigana || word.spelling === word.readings[0]) && (
            <small lang="ja">{word.readings[0]}</small>
          )}
          {user.settings.romaji && word.romaji && <small>{word.romaji}</small>}
        </span>
        <span className="word-gloss">
          {gloss.slice(0, 3).join(", ")}
          {word.pos && (
            <small>{t(...(posLabels[word.pos] ?? [word.pos, word.pos]))}</small>
          )}
        </span>
        <span className="word-level">
          <Badge level={word.level} />
        </span>
      </Link>
      <WordSave word={word} />
    </div>
  );
}

export function Dictionary() {
  const { t } = useApp();
  const [filters, set] = useState({
    q: "",
    level: "",
    pos: "",
    sort: "source",
    page: 1,
  });
  const result = useApi<Page<DictionaryWord>>(
    endpoint("/words", { ...filters, size: 15 }),
    "words",
  );
  const parts = useApi<string[]>("/words/parts-of-speech");
  function change(field: "q" | "level" | "pos" | "sort", value: string) {
    set((current) => ({ ...current, [field]: value, page: 1 }));
  }
  return (
    <>
      <PageHeader
        title={t("Словарь", "Dictionary")}
        description={t(
          "Найдите японское слово по написанию, чтению или переводу.",
          "Find a Japanese word by spelling, reading, or translation.",
        )}
      />
      <div className="filter-toolbar">
        <label className="search-field">
          <Search size={19} />
          <span className="sr-only">
            {t("Поиск по словарю", "Search dictionary")}
          </span>
          <input
            type="search"
            placeholder={t(
              "Например, 学校 или школа",
              "For example, 学校 or school",
            )}
            value={filters.q}
            onChange={(event) => change("q", event.target.value)}
          />
        </label>
        <select
          aria-label={t("Уровень", "Level")}
          value={filters.level}
          onChange={(event) => change("level", event.target.value)}
        >
          <option value="">{t("Все уровни", "All levels")}</option>
          {levels.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
        <select
          aria-label={t("Часть речи", "Part of speech")}
          value={filters.pos}
          onChange={(event) => change("pos", event.target.value)}
        >
          <option value="">{t("Все части речи", "All parts of speech")}</option>
          {parts.data?.map((pos) => (
            <option key={pos} value={pos}>
              {t(...(posLabels[pos] ?? [pos, pos]))}
            </option>
          ))}
        </select>
        <select
          aria-label={t("Сортировка", "Sort")}
          value={filters.sort}
          onChange={(event) => change("sort", event.target.value)}
        >
          <option value="source">{t("По умолчанию", "Default order")}</option>
          <option value="spelling">{t("По написанию", "Spelling")}</option>
          <option value="level">JLPT</option>
        </select>
      </div>
      {result.isPending ? (
        <Loading />
      ) : result.error ? (
        <Failed error={result.error} retry={result.refetch} />
      ) : (
        <>
          <div className="list-meta">
            {t(`Найдено: ${result.data.total}`, `Found: ${result.data.total}`)}
          </div>
          <section className="panel words-panel">
            {result.data.items.length ? (
              <>
                <div className="word-labels">
                  <span>{t("Слово", "Word")}</span>
                  <span>{t("Значение", "Meaning")}</span>
                  <span>JLPT</span>
                </div>
                {result.data.items.map((word) => (
                  <WordRow key={word.id} word={word} />
                ))}
              </>
            ) : (
              <Empty
                title={t("Слова не найдены", "No words found")}
                text={t(
                  "Попробуйте другой запрос или снимите фильтры.",
                  "Try another query or clear the filters.",
                )}
              />
            )}
          </section>
          <Pager
            {...result.data}
            onChange={(page) => set((current) => ({ ...current, page }))}
          />
        </>
      )}
    </>
  );
}

export function WordDetail() {
  const { t, user } = useApp();
  const { id } = useParams();
  const q = useApi<DictionaryWord>(`/words/${id}`, "words");
  if (q.isPending) return <Loading />;
  if (q.error) return <Failed error={q.error} retry={q.refetch} />;
  const word = q.data;
  const en = user.settings.language === "en";
  return (
    <>
      <Back to="/dictionary">{t("Словарь", "Dictionary")}</Back>
      <section className="detail-hero">
        <div>
          <Badge level={word.level} />
          <h1>
            <Japanese text={word.spelling} />
          </h1>
          <p lang="ja">{word.readings.join(" · ")}</p>
          {user.settings.romaji && word.romaji && <small>{word.romaji}</small>}
        </div>
        <WordSave word={word} full />
      </section>
      <div className="equal-grid">
        <Panel title={t("Значение", "Meaning")}>
          <p className="definition">
            {(en ? word.en : word.ru).join(" · ") || "—"}
          </p>
          <p className="muted">{(en ? word.ru : word.en).join(" · ")}</p>
          {word.pos && (
            <p className="muted">
              {t(...(posLabels[word.pos] ?? [word.pos, word.pos]))}
            </p>
          )}
          {word.notes && <p>{word.notes}</p>}
        </Panel>
        <Panel title={t("Кандзи в слове", "Kanji in this word")}>
          {word.kanji.length ? (
            <div className="kanji-chips">
              {[...new Set(word.kanji)].map((literal) => (
                <Link to={`/kanji/${literal}`} key={literal}>
                  <Japanese text={literal} />
                  <small>
                    {word.context
                      ?.filter((c) => c.literal === literal)
                      .map((c) => c.context_reading)
                      .join(" · ")}{" "}
                  </small>
                </Link>
              ))}
            </div>
          ) : (
            <Empty
              title={t("Слово записано каной", "This word is written in kana")}
            />
          )}
        </Panel>
      </div>
      <Panel title={t("Примеры употребления", "Examples")}>
        {word.examples?.length ? (
          word.examples.map((example) => (
            <ExampleLine key={example.sentence} example={example} />
          ))
        ) : (
          <Empty title={t("Примеров пока нет", "No examples yet")} />
        )}
      </Panel>
      <p className="data-credit">{word.source}</p>
    </>
  );
}

export function KanjiIndex() {
  const { t } = useApp();
  const [filters, set] = useState({
    q: "",
    level: "",
    strokes: "",
    status: "",
    page: 1,
  });
  function change(field: "q" | "level" | "strokes" | "status", value: string) {
    set((current) => ({ ...current, [field]: value, page: 1 }));
  }
  const q = useApi<Page<Kanji>>(
    endpoint("/kanji", { ...filters, size: 24 }),
    "kanji",
  );
  return (
    <>
      <PageHeader
        title={t("Кандзи", "Kanji")}
        description={t(
          "Сравните, как один иероглиф читается в разных словах.",
          "Compare how the same kanji is read in different words.",
        )}
      />
      <div className="filter-toolbar">
        <label className="search-field">
          <Search size={19} />
          <span className="sr-only">{t("Поиск кандзи", "Search kanji")}</span>
          <input
            type="search"
            placeholder={t(
              "Иероглиф, чтение или значение",
              "Character, reading, or meaning",
            )}
            value={filters.q}
            onChange={(e) => change("q", e.target.value)}
          />
        </label>
        <select
          aria-label={t("Уровень", "Level")}
          value={filters.level}
          onChange={(e) => change("level", e.target.value)}
        >
          <option value="">{t("Все уровни", "All levels")}</option>
          {levels.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
        <select
          aria-label={t("Количество черт", "Stroke count")}
          value={filters.strokes}
          onChange={(e) => change("strokes", e.target.value)}
        >
          <option value="">{t("Число черт", "Strokes")}</option>
          {Array.from({ length: 30 }, (_, i) => (
            <option key={i}>{i + 1}</option>
          ))}
        </select>
        <select
          aria-label={t("Статус", "Status")}
          value={filters.status}
          onChange={(e) => change("status", e.target.value)}
        >
          <option value="">{t("Все статусы", "All statuses")}</option>
          <option value="new">{t("Новое", "New")}</option>
          <option value="learning">{t("Изучается", "Learning")}</option>
          <option value="mastered">{t("Изучено", "Mastered")}</option>
        </select>
      </div>
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <Failed error={q.error} retry={q.refetch} />
      ) : (
        <>
          <div className="list-meta">
            {t(`Найдено: ${q.data.total}`, `Found: ${q.data.total}`)}
          </div>
          {q.data.items.length ? (
            <div className="kanji-grid">
              {q.data.items.map((item) => (
                <Link
                  className="kanji-tile"
                  to={`/kanji/${item.literal}`}
                  key={item.literal}
                >
                  <div>
                    <Badge level={item.level} />
                    <ArrowRight size={16} />
                  </div>
                  <Japanese text={item.literal} />
                  <p>{item.meaning || "—"}</p>
                  <small>
                    {t(`Черт: ${item.strokes}`, `${item.strokes} strokes`)}
                  </small>
                </Link>
              ))}
            </div>
          ) : (
            <Empty title={t("Кандзи не найдены", "No kanji found")} />
          )}
          <Pager
            {...q.data}
            onChange={(page) => set((current) => ({ ...current, page }))}
          />
        </>
      )}
    </>
  );
}

export function KanjiDetail() {
  const { t, user, notify } = useApp();
  const { literal } = useParams();
  const query = useQueryClient();
  const action = useAction();
  const q = useApi<Kanji>(`/kanji/${literal}`, "kanji");
  if (q.isPending) return <Loading />;
  if (q.error) return <Failed error={q.error} retry={q.refetch} />;
  const item = q.data;
  const en = user.settings.language === "en";
  return (
    <>
      <Back to="/kanji">{t("Справочник кандзи", "Kanji reference")}</Back>
      <section className="detail-hero kanji-hero">
        <div>
          <Badge level={item.level} />
          <h1>
            <Japanese text={item.literal} />
          </h1>
          <p>{item.meaning}</p>
        </div>
        <div className="actions">
          <button
            className="button secondary"
            disabled={action.pending}
            onClick={() =>
              action.run(async () => {
                await api(
                  `/user-kanji/${item.literal}`,
                  item.tracked ? "DELETE" : "PUT",
                );
                await query.invalidateQueries();
                notify(
                  item.tracked
                    ? t(
                        "Кандзи удалён из изучаемых",
                        "Kanji removed from study",
                      )
                    : t("Кандзи добавлен в изучаемые", "Kanji added to study"),
                );
              })
            }
          >
            {item.tracked ? <Check size={17} /> : <BookPlus size={17} />}
            {item.tracked
              ? t("Убрать из изучаемых", "Remove from study")
              : t("Добавить в изучаемые", "Add to study")}
          </button>
          <Link
            to={`/training?mode=context&kanji=${item.literal}`}
            className="button primary"
          >
            <Zap size={17} />
            {t("Тренировать кандзи", "Practise kanji")}
          </Link>
        </div>
      </section>
      <div className="equal-grid">
        <Panel
          title={t("Чтения", "Readings")}
          action={<Languages size={19} className="accent" />}
        >
          <div className="reading-grid">
            <div>
              <span>{t("Онъёми", "On’yomi")} · 音読み</span>
              <p lang="ja">{item.on_readings.join(" · ") || "—"}</p>
            </div>
            <div>
              <span>{t("Кунъёми", "Kun’yomi")} · 訓読み</span>
              <p lang="ja">{item.kun_readings.join(" · ") || "—"}</p>
            </div>
          </div>
        </Panel>
        <Panel
          title={t("Сведения и прогресс", "Details and progress")}
          action={<StatusPill status={item.status} />}
        >
          <div className="plain-list">
            <div>
              <span>{t("Число черт", "Strokes")}</span>
              <b>{item.strokes}</b>
            </div>
            <div>
              <span>{t("Номер ключа Канси", "Kangxi radical number")}</span>
              <b>{item.radical ?? "—"}</b>
            </div>
            <div>
              <span>
                {t("Верные ответы / ошибки", "Correct answers / mistakes")}
              </span>
              <b>
                {item.correct} / {item.errors}
              </b>
            </div>
          </div>
        </Panel>
      </div>
      <Panel title={t("Кандзи в составе слов", "Kanji in words")}>
        {item.words?.length ? (
          <div className="context-list">
            {item.words.map((word) => (
              <Link to={`/dictionary/${word.id}`} key={word.id}>
                <div>
                  <Japanese text={word.spelling} />
                  <small lang="ja">{word.readings[0]}</small>
                </div>
                <span>{(en && word.en.length ? word.en : word.ru)[0]}</span>
                {word.context_reading ? (
                  <span className="badge status-learning" lang="ja">
                    {word.context_reading}
                  </span>
                ) : (
                  <span className="muted context-fallback">
                    {t("Целое слово", "Whole word")}
                  </span>
                )}
                <ChevronRight size={16} />
              </Link>
            ))}
          </div>
        ) : (
          <Empty title={t("Связанных слов пока нет", "No related words yet")} />
        )}
      </Panel>
      <p className="data-credit">KANJIDIC2 / EDRDG · JLPT / Jonathan Waller</p>
    </>
  );
}
