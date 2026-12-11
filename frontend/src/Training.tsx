import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  Check,
  CircleAlert,
  Copy,
  Languages,
  Lightbulb,
  ListChecks,
  PenLine,
  Play,
  RotateCw,
  ScanText,
  SkipForward,
  Target,
  X,
  Zap,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { api, useApi } from "./api";
import { ExampleLine } from "./Dictionary";
import {
  levels,
  modes,
  modeLabels,
  ratingLabels,
  type Collection,
  type Feedback,
  type Mode,
  type Question,
  type Rating,
  type Session,
  type Summary,
} from "./model";
import {
  Back,
  Empty,
  Failed,
  Japanese,
  Loading,
  PageHeader,
  Panel,
  useAction,
  useApp,
} from "./ui";

const icons = {
  reading: Languages,
  recognition: ScanText,
  meaning: BookOpen,
  writing: PenLine,
  context: Target,
  sentence: ListChecks,
  cards: Copy,
  mistakes: RotateCw,
};
const colors = ["green", "tan", "blue", "rose"] as const;

export function TrainingSetup() {
  const { t, user } = useApp();
  const go = useNavigate();
  const [params] = useSearchParams();
  const initialMode = params.get("mode") as Mode;
  const [mode, setMode] = useState<Mode>(
    modes.includes(initialMode)
      ? initialMode
      : (user.settings.preferred_modes[0] ?? "reading"),
  );
  const [count, setCount] = useState(
    params.get("pool") === "new" ? Math.min(50, user.settings.new_goal) : 10,
  );
  const collections = useApi<Collection[]>("/collections");
  const resume = useApi<{ id: number } | null>("/training/resume");
  const query = useQueryClient();
  const action = useAction();
  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void action.run(async () => {
      const session = await api<Session>("/training", "POST", {
        mode,
        count,
        level: form.get("level") || null,
        kanji: String(form.get("kanji")).trim() || null,
        collection_id: Number(form.get("collection")) || null,
        pool: form.get("pool"),
      });
      await query.invalidateQueries({ queryKey: ["/training/resume"] });
      go(`/training/${session.id}`);
    });
  }
  return (
    <>
      <PageHeader
        title={t("Тренировки", "Practice")}
        description={t(
          "Выберите, что хотите потренировать сегодня.",
          "Choose what you’d like to practise today.",
        )}
      >
        {resume.data && (
          <Link className="button secondary" to={`/training/${resume.data.id}`}>
            <ArrowRight size={17} />
            {t("Продолжить обучение", "Resume practice")}
          </Link>
        )}
      </PageHeader>
      <form className="setup" onSubmit={start}>
        <fieldset className="mode-fieldset">
          <legend>{t("Режим тренировки", "Practice mode")}</legend>
          <div className="mode-grid">
            {modes.map((item, index) => {
              const Icon = icons[item];
              const [ru, en, description, english] = modeLabels[item];
              return (
                <label
                  className={`mode-card ${item === mode ? "selected" : ""}`}
                  key={item}
                >
                  <input
                    type="radio"
                    name="mode"
                    value={item}
                    checked={item === mode}
                    onChange={() => setMode(item)}
                  />
                  <div>
                    <span
                      className={`icon-tile ${colors[index % colors.length]}`}
                    >
                      <Icon size={20} />
                    </span>
                    <span className="radio-mark" />
                  </div>
                  <strong>{t(ru, en)}</strong>
                  <small>{t(description, english)}</small>
                </label>
              );
            })}
          </div>
        </fieldset>
        <Panel title={t("Параметры", "Options")}>
          <div className="settings-fields">
            <label>
              JLPT
              <select
                name="level"
                defaultValue={
                  params.get("pool") === "new" ? user.settings.level : ""
                }
              >
                <option value="">{t("Все уровни", "All levels")}</option>
                {levels.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
            <label>
              {t("Число вопросов", "Number of questions")}
              <input
                type="number"
                min={1}
                max={50}
                required
                value={count || ""}
                onChange={(e) => setCount(Number(e.target.value))}
              />
            </label>
            <label>
              {t("Коллекция", "Collection")}
              <select
                name="collection"
                aria-label={t("Коллекция", "Collection")}
              >
                <option value="">
                  {t("Все коллекции", "All collections")}
                </option>
                {collections.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Кандзи", "Kanji")}
              <input
                name="kanji"
                lang="ja"
                maxLength={1}
                placeholder={t("Любой", "Any")}
                defaultValue={params.get("kanji") ?? ""}
              />
            </label>
            <label>
              {t("Какие слова", "Word selection")}
              <select name="pool" defaultValue={params.get("pool") ?? "all"}>
                <option value="all">{t("Все слова", "All words")}</option>
                <option value="personal">
                  {t("Только мои слова", "Only my words")}
                </option>
                <option value="new">{t("Только новые", "Only new")}</option>
                <option value="due">
                  {t("К повторению", "Due for review")}
                </option>
                <option value="hard">
                  {t("Только сложные", "Only difficult")}
                </option>
              </select>
            </label>
          </div>
          <button
            className="button primary setup-start"
            disabled={action.pending}
          >
            <Play size={17} />
            {t("Начать тренировку", "Start practice")}
          </button>
        </Panel>
      </form>
    </>
  );
}

function Prompt({ question }: { question: Question }) {
  const [start, end] = question.highlight ?? [];
  const text = Array.from(question.prompt);
  const pieces =
    start === undefined || end === undefined ? (
      question.prompt
    ) : (
      <>
        {text.slice(0, start).join("")}
        <mark>{text.slice(start, end).join("")}</mark>
        {text.slice(end).join("")}
      </>
    );
  return (
    <div
      className={`question-prompt ${text.length > 10 ? "sentence" : ""}`}
      lang={question.mode === "writing" ? undefined : "ja"}
    >
      {pieces}
    </div>
  );
}

function Ratings({
  selected,
  onRating,
  disabled,
}: {
  selected?: Rating;
  onRating: (rating: Rating) => void;
  disabled?: boolean;
}) {
  const { t } = useApp();
  return (
    <div className="ratings">
      {(Object.keys(ratingLabels) as Rating[]).map((rating) => (
        <button
          className={`button rating ${rating}`}
          type="button"
          aria-pressed={selected === rating}
          disabled={disabled}
          key={rating}
          onClick={() => onRating(rating)}
        >
          {t(...ratingLabels[rating])}
        </button>
      ))}
    </div>
  );
}

function Exercise({
  session,
  question,
}: {
  session: Session;
  question: Question;
}) {
  const { t, notify } = useApp();
  const query = useQueryClient();
  const [answer, setAnswer] = useState("");
  const [showCard, setShowCard] = useState(false);
  const [rating, setRating] = useState<Rating>();
  const action = useAction();
  const feedback = session.feedback;
  const responseKey = [`/training/${session.id}`, `/training/${session.id}`];
  async function submit(skipped = false, cardRating?: Rating) {
    await action.run(async () => {
      const response = await api<Feedback>(
        `/training/${session.id}/answer`,
        "POST",
        {
          index: session.index,
          answer,
          skipped,
          rating: cardRating,
        },
      );
      query.setQueryData(responseKey, { ...session, feedback: response });
    });
  }
  async function next() {
    await action.run(async () => {
      const response = await api<Session>(
        `/training/${session.id}/advance`,
        "POST",
        { index: session.index, rating },
      );
      query.setQueryData(responseKey, response);
      await query.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== responseKey[0],
      });
      if (response.summary)
        notify(t("Тренировка завершена", "Practice complete"));
    });
  }
  const [ru, en, instruction, english] = modeLabels[question.mode];
  return (
    <div className="exercise">
      <Back to="/training">{t("Все тренировки", "All practice modes")}</Back>
      <div className="exercise-meta">
        <span>{t(ru, en)}</span>
        <strong>
          {t(
            `Вопрос ${session.index + 1} из ${session.total}`,
            `Question ${session.index + 1} of ${session.total}`,
          )}
        </strong>
      </div>
      <progress
        className="exercise-progress"
        aria-label={t("Прогресс тренировки", "Practice progress")}
        value={session.index + (feedback ? 1 : 0)}
        max={session.total}
      />
      <section className="panel question-panel">
        <span className="question-instruction">{t(instruction, english)}</span>
        <Prompt question={question} />
        {question.hint && <p className="question-hint">{question.hint}</p>}
        {question.card && (showCard || feedback) && (
          <div className="card-back">
            <Japanese text={question.card.reading} />
            <span>{question.card.translation}</span>
            {question.card.example && (
              <ExampleLine example={question.card.example} />
            )}
          </div>
        )}
        {!feedback && !question.card && (
          <form
            className="answer-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (answer.trim()) void submit();
            }}
          >
            <label>
              {t("Ваш ответ", "Your answer")}
              <input
                required
                maxLength={500}
                spellCheck={false}
                autoComplete="off"
                lang={question.mode === "meaning" ? undefined : "ja"}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder={t("Введите ответ…", "Type your answer…")}
              />
            </label>
            <button
              className="button primary"
              disabled={!answer.trim() || action.pending}
            >
              <Check size={18} />
              {t("Проверить ответ", "Check answer")}
            </button>
          </form>
        )}
        {!feedback &&
          question.card &&
          (showCard ? (
            <Ratings
              disabled={action.pending}
              onRating={(value) => submit(false, value)}
            />
          ) : (
            <button
              className="button primary"
              onClick={() => setShowCard(true)}
            >
              <RotateCw size={17} />
              {t("Перевернуть карточку", "Flip card")}
            </button>
          ))}
        {!feedback && (
          <button
            className="button plain skip"
            type="button"
            disabled={action.pending}
            onClick={() => submit(true)}
          >
            <SkipForward size={16} />
            {t("Пропустить", "Skip")}
          </button>
        )}
        {feedback && (
          <>
            <div
              className={`feedback ${feedback.correct ? "correct" : feedback.skipped ? "skipped" : "incorrect"}`}
              role="status"
            >
              {feedback.correct ? (
                <Check size={20} />
              ) : (
                <CircleAlert size={20} />
              )}
              <div>
                <strong>
                  {feedback.correct
                    ? t("Верно", "Correct")
                    : feedback.skipped
                      ? t("Вопрос пропущен", "Question skipped")
                      : t("Есть ошибка", "Incorrect")}
                </strong>
                <span>
                  {t("Правильный ответ", "Expected answer")} ·{" "}
                  {feedback.expected}
                </span>
                {feedback.explanation && (
                  <small>
                    <Lightbulb size={15} />
                    {feedback.explanation}
                  </small>
                )}
              </div>
            </div>
            {!feedback.skipped && !question.card && (
              <div className="study-rating">
                <span>
                  {t(
                    "Как хорошо вы помните слово?",
                    "How well did you remember it?",
                  )}
                </span>
                <Ratings
                  selected={rating ?? (feedback.correct ? "good" : "again")}
                  disabled={action.pending}
                  onRating={setRating}
                />
              </div>
            )}
            <button
              className="button primary"
              type="button"
              disabled={action.pending}
              onClick={next}
            >
              {session.index + 1 < session.total
                ? t("Следующий вопрос", "Next question")
                : t("К результатам", "See results")}
              <ArrowRight size={18} />
            </button>
          </>
        )}
      </section>
    </div>
  );
}

function TrainingSummary({ summary, mode }: { summary: Summary; mode: Mode }) {
  const { t } = useApp();
  const errors = summary.answers.filter(
    (item) => !item.correct && !item.skipped,
  );
  return (
    <>
      <Back to="/training">{t("Все тренировки", "All practice modes")}</Back>
      <PageHeader
        title={t("Результаты тренировки", "Practice results")}
        description={t(modeLabels[mode][0], modeLabels[mode][1])}
      >
        <Link to={`/training?mode=${mode}`} className="button primary">
          <Zap size={17} />
          {t("Новая тренировка", "New practice")}
        </Link>
      </PageHeader>
      <div className="metrics">
        {(
          [
            [Check, summary.correct, t("Верно", "Correct"), "green"],
            [X, summary.errors, t("Ошибок", "Mistakes"), "rose"],
            [Target, `${summary.accuracy}%`, t("Точность", "Accuracy"), "blue"],
            [SkipForward, summary.skipped, t("Пропущено", "Skipped"), "tan"],
          ] as const
        ).map(([Icon, value, label, color]) => (
          <div className="metric" key={label}>
            <span className={`icon-tile ${color}`}>
              <Icon size={19} />
            </span>
            <strong>{value}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <div className="equal-grid">
        <Panel title={t("Слова в тренировке", "Words in this practice")}>
          <p className="muted">
            {t(
              `Время: ${Math.floor(summary.seconds / 60)} мин ${summary.seconds % 60} сек`,
              `Time: ${Math.floor(summary.seconds / 60)}m ${summary.seconds % 60}s`,
            )}
          </p>
          <div className="plain-list">
            {summary.answers.map((item, i) => (
              <div key={i}>
                <Japanese text={item.spelling} />
                <span>
                  {item.correct
                    ? t("Верно", "Correct")
                    : item.skipped
                      ? t("Пропущено", "Skipped")
                      : t("Ошибка", "Incorrect")}
                </span>
              </div>
            ))}
          </div>
        </Panel>
        <Panel
          title={t("Ошибки", "Mistakes")}
          action={
            errors.length ? (
              <Link className="text-link" to="/training?mode=mistakes">
                {t("Повторить", "Review")}
                <ArrowRight size={15} />
              </Link>
            ) : undefined
          }
        >
          {errors.length ? (
            <div className="plain-list">
              {errors.map((item, i) => (
                <div key={i}>
                  <Japanese text={item.spelling} />
                  <span>
                    {item.submitted || "—"} → {item.expected}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <Empty title={t("Ошибок нет", "No mistakes")} />
          )}
        </Panel>
      </div>
    </>
  );
}

export function TrainingRun() {
  const { id } = useParams();
  const result = useApi<Session>(`/training/${id}`);
  if (result.isPending) return <Loading />;
  if (result.error)
    return <Failed error={result.error} retry={result.refetch} />;
  const session = result.data;
  if (session.summary)
    return <TrainingSummary summary={session.summary} mode={session.mode} />;
  return session.question ? (
    <Exercise
      key={`${session.id}-${session.index}`}
      session={session}
      question={session.question}
    />
  ) : null;
}
