import {
  Activity,
  ArrowRight,
  Book,
  CalendarDays,
  CircleCheck,
  Flame,
  Languages,
  Leaf,
  Plus,
  RotateCw,
  Target,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, endpoint, useApi } from "./api";
import {
  dayLabel,
  modeLabels,
  statusLabels,
  type PersonalWord,
  type Session,
  type Stats,
} from "./model";
import {
  ArrowLink,
  Badge,
  Empty,
  Failed,
  Japanese,
  Loading,
  PageHeader,
  Panel,
  StatusPill,
  useAction,
  useApp,
} from "./ui";

const COLORS = ["#9bae97", "#5d8065", "#bc6254", "#d4a756", "#668e9d"];
type Period = "7" | "30" | "90" | "all";

function Meter({ value, label }: { value: number; label: string }) {
  return (
    <div
      className="meter"
      role="progressbar"
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <span style={{ width: `${value}%` }} />
    </div>
  );
}

function Trend({
  stats,
  kind = "area",
}: {
  stats: Stats;
  kind?: "area" | "bar" | "line" | "forecast";
}) {
  const { t, user } = useApp();
  const series = kind === "forecast" ? stats.forecast : stats.series;
  const ticks = new Set(
    series
      .filter((_, i) => i % Math.max(1, Math.ceil(series.length / 7)) === 0)
      .map((p) => p.day),
  );
  const x = (
    <XAxis
      dataKey="day"
      ticks={[...ticks]}
      tickFormatter={(value: string) =>
        dayLabel(value, user.settings.language, kind === "area")
      }
      tickLine={false}
      axisLine={false}
      tickMargin={10}
      tick={{ fontSize: 11, fill: "var(--muted)" }}
    />
  );
  const y = (
    <YAxis
      allowDecimals={false}
      domain={[0, (max: number) => Math.max(max, 4)]}
      tickLine={false}
      axisLine={false}
      width={34}
      tick={{ fontSize: 11, fill: "var(--muted)" }}
    />
  );
  const grid = (
    <CartesianGrid
      vertical={false}
      stroke="var(--line)"
      strokeDasharray="4 4"
    />
  );
  const tooltip = (
    <Tooltip
      labelFormatter={(value: string) =>
        dayLabel(value, user.settings.language)
      }
      contentStyle={{
        background: "var(--surface)",
        borderColor: "var(--line)",
        borderRadius: 12,
        color: "var(--text)",
      }}
      itemStyle={{ color: "var(--text)" }}
      cursor={{ fill: "var(--soft)", opacity: 0.7 }}
    />
  );
  const answerLabel = t("Ответы", "Answers");
  return (
    <div
      className="chart"
      role="img"
      aria-label={
        kind === "forecast"
          ? t("Прогноз повторений", "Review forecast")
          : t("Ответы по дням", "Answers by day")
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        {kind === "area" ? (
          <AreaChart
            data={series}
            margin={{ left: 0, right: 12, top: 8, bottom: 3 }}
          >
            <defs>
              <linearGradient id="activity-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#90ab89" stopOpacity=".4" />
                <stop offset="100%" stopColor="#90ab89" stopOpacity=".04" />
              </linearGradient>
            </defs>
            {grid}
            {x}
            {y}
            {tooltip}
            <Area
              type="monotone"
              dataKey="answered"
              name={answerLabel}
              stroke="var(--accent)"
              strokeWidth={2.4}
              fill="url(#activity-fill)"
              dot={{
                r: 3.2,
                fill: "var(--surface)",
                stroke: "var(--accent)",
                strokeWidth: 2,
              }}
              isAnimationActive={false}
            />
          </AreaChart>
        ) : kind === "line" ? (
          <LineChart data={series}>
            {grid}
            {x}
            {y}
            {tooltip}
            <Line
              type="monotone"
              dataKey="cumulative"
              name={t("Ответы накопительно", "Cumulative answers")}
              stroke="var(--accent)"
              strokeWidth={2.3}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        ) : (
          <BarChart data={series}>
            {grid}
            {x}
            {y}
            {tooltip}
            <Bar
              dataKey={kind === "forecast" ? "total" : "answered"}
              name={
                kind === "forecast" ? t("Повторения", "Reviews") : answerLabel
              }
              fill="var(--accent)"
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
              isAnimationActive={false}
            />
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

export function Dashboard() {
  const { user, t } = useApp();
  const result = useApi<Stats>("/statistics?period=7", "statistics");
  const resume = useApi<{ id: number } | null>("/training/resume");
  if (result.isPending) return <Loading />;
  if (result.error)
    return <Failed error={result.error} retry={result.refetch} />;
  const stats = result.data;
  const n = stats.totals;
  const g = stats.goals;
  const complete = Math.min(
    100,
    (100 *
      (Math.min(g.new_done, g.new_goal) +
        Math.min(g.review_done, g.review_goal))) /
      (g.new_goal + g.review_goal),
  );
  const cards = [
    [
      Book,
      t("Изученные слова", "Mastered words"),
      n.mastered,
      t(`${n.words} в моём словаре`, `${n.words} in my vocabulary`),
      "green",
      "/my-words",
    ],
    [
      Languages,
      t("Кандзи освоено", "Mastered kanji"),
      n.mastered_kanji,
      t(`${n.kanji} в изучении`, `${n.kanji} in progress`),
      "tan",
      "/kanji",
    ],
    [
      RotateCw,
      t("Ждут повторения", "Due for review"),
      n.due,
      t("Перейти к очереди", "Open your review queue"),
      "rose",
      "/reviews",
    ],
    [
      Target,
      t("Точность ответов", "Answer accuracy"),
      n.accuracy === null ? "—" : `${n.accuracy}%`,
      t(`${n.answered} ответов за 7 дней`, `${n.answered} answers in 7 days`),
      "blue",
      "/statistics",
    ],
  ] as const;
  const suggested =
    n.due > 0
      ? t(
          "Начните со слов, срок повторения которых уже наступил.",
          "Start with words whose reviews are due.",
        )
      : resume.data
        ? t(
            "Вернитесь к незавершённой тренировке.",
            "Return to your unfinished practice.",
          )
        : t(
            "Начните с чтения слов или разберите кандзи в контексте.",
            "Start with word readings or explore kanji in context.",
          );
  return (
    <>
      <PageHeader
        title={t(`Привет, ${user.name}!`, `Hello, ${user.name}!`)}
        description={t(
          "Ваш личный маршрут в японском языке.",
          "Your personal path through Japanese.",
        )}
      >
        <div className="streak">
          <Flame size={18} />
          <span>
            <strong>{n.streak}</strong> {t("дн. подряд", "day streak")}
          </span>
        </div>
      </PageHeader>
      <div className="dashboard-hero">
        <section className="hero">
          <div className="hero-copy">
            <div className="hero-label">
              <Leaf size={15} />
              {t("УЧЕБНЫЙ ПЛАН", "STUDY PLAN")}
              <span>JLPT {user.settings.level}</span>
            </div>
            <h2>{t("Японский в контексте", "Japanese in context")}</h2>
            <p>{suggested}</p>
            <div className="actions">
              <Link
                to={resume.data ? `/training/${resume.data.id}` : "/training"}
                className="button primary"
              >
                {resume.data
                  ? t("Продолжить обучение", "Continue learning")
                  : t("Начать тренировку", "Start practice")}
                <ArrowRight size={17} />
              </Link>
              <Link className="button hero-secondary" to="/reviews">
                <RotateCw size={16} />
                {t("Повторить слова", "Review words")}
              </Link>
            </div>
          </div>
        </section>
        <Panel
          title={t("Цель на сегодня", "Today’s goal")}
          className="goal-panel"
          action={<Target size={19} className="accent" />}
        >
          <div className="goal-main">
            <strong>{g.new_done + g.review_done}</strong>
            <span> / {g.new_goal + g.review_goal}</span>
          </div>
          <Meter value={complete} label={t("Ежедневная цель", "Daily goal")} />
          <div className="goal-split">
            <div>
              <span className="dot green" />
              {t("Новые слова", "New words")}
              <b>
                {g.new_done}/{g.new_goal}
              </b>
            </div>
            <div>
              <span className="dot gold" />
              {t("Повторения", "Reviews")}
              <b>
                {g.review_done}/{g.review_goal}
              </b>
            </div>
          </div>
          {g.new > 0 && (
            <Link className="micro-link" to="/training?pool=new">
              {t(`Новых на сегодня · ${g.new}`, `New today · ${g.new}`)}
              <ArrowRight size={14} />
            </Link>
          )}
        </Panel>
      </div>
      <div className="metrics">
        {cards.map(([Icon, name, value, caption, color, href]) => (
          <Link to={href} className="metric" key={name}>
            <div className="metric-top">
              <span className={`icon-tile ${color}`}>
                <Icon size={19} strokeWidth={1.8} />
              </span>
              <ArrowRight size={15} className="metric-arrow" />
            </div>
            <strong>{value}</strong>
            <span>{name}</span>
            <small>{caption}</small>
          </Link>
        ))}
      </div>
      <div className="dashboard-bottom">
        <Panel
          title={t("Активность", "Activity")}
          action={
            <span className="date-tag">
              <CalendarDays size={15} />
              {t("7 дней", "7 days")}
            </span>
          }
        >
          <p className="panel-note">
            {t("Ответы в тренировках по дням", "Practice answers by day")}
          </p>
          <Trend stats={stats} />
        </Panel>
        <Panel
          title={t("Недавние слова", "Recent words")}
          action={
            <Link
              className="icon-button"
              to="/my-words?add=1"
              aria-label={t("Добавить слово", "Add word")}
            >
              <Plus size={19} />
            </Link>
          }
        >
          {stats.recent.length ? (
            <div className="recent-list">
              {stats.recent.slice(0, 4).map((word) => (
                <Link
                  to={
                    word.word_id ? `/dictionary/${word.word_id}` : "/my-words"
                  }
                  key={word.id}
                >
                  <div>
                    <Japanese text={word.spelling} />
                    <small>{word.translation}</small>
                  </div>
                  <Badge level={word.level} />
                </Link>
              ))}
            </div>
          ) : (
            <Empty
              title={t("Словарь пока пуст", "Your vocabulary is empty")}
              text={t(
                "Сохраните первое слово из каталога.",
                "Save your first word from the dictionary.",
              )}
            />
          )}
          <ArrowLink to="/my-words">
            {t("Все мои слова", "All my words")}
          </ArrowLink>
        </Panel>
      </div>
      <div className="quick-links">
        <Link to="/my-words?add=1">
          <Plus size={18} />
          {t("Добавить слово", "Add word")}
        </Link>
        <Link to="/kanji">
          <Languages size={18} />
          {t("Изучать кандзи", "Study kanji")}
        </Link>
        <Link
          to={
            resume.data
              ? `/training/${resume.data.id}`
              : "/training?mode=reading"
          }
        >
          <Zap size={18} />
          {t("Продолжить обучение", "Keep learning")}
        </Link>
      </div>
    </>
  );
}

export function Reviews() {
  const { t, user } = useApp();
  const q = useApi<{
    items: PersonalWord[];
    due_words: number;
    due_skills: number;
  }>("/reviews");
  const go = useNavigate();
  const action = useAction();
  return (
    <>
      <PageHeader
        title={t("Повторение", "Reviews")}
        description={t(
          "Очередь обновляется по результатам тренировок.",
          "Your queue updates as you practise.",
        )}
      >
        <button
          className="button primary"
          disabled={!q.data?.due_words || action.pending}
          onClick={() =>
            action.run(async () => {
              const session = await api<Session>(
                endpoint("/reviews/start", {
                  count: Math.min(50, user.settings.review_goal),
                }),
                "POST",
              );
              go(`/training/${session.id}`);
            })
          }
        >
          <RotateCw size={17} />
          {t("Начать повторение", "Start review")}
        </button>
      </PageHeader>
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <Failed error={q.error} retry={q.refetch} />
      ) : (
        <>
          <div className="metrics compact">
            <div className="metric">
              <span className="icon-tile rose">
                <RotateCw size={19} />
              </span>
              <strong>{q.data.due_words}</strong>
              <span>{t("Слова к повторению", "Words due")}</span>
            </div>
            <div className="metric">
              <span className="icon-tile green">
                <Target size={19} />
              </span>
              <strong>{q.data.due_skills}</strong>
              <span>{t("Навыки к повторению", "Skills due")}</span>
            </div>
          </div>
          <Panel title={t("Очередь", "Review queue")}>
            {q.data.items.length ? (
              <div className="recent-list">
                {q.data.items.map((word) => (
                  <Link
                    to={
                      word.word_id ? `/dictionary/${word.word_id}` : "/my-words"
                    }
                    key={word.id}
                  >
                    <div>
                      <Japanese text={word.spelling} />
                      <small>{word.translation}</small>
                    </div>
                    <StatusPill status={word.status} />
                  </Link>
                ))}
              </div>
            ) : (
              <Empty
                title={t("Сегодня всё повторено", "You’re caught up")}
                text={t(
                  "Новые задания появятся, когда подойдёт срок.",
                  "Reviews will appear as they become due.",
                )}
                action={
                  <ArrowLink to="/training">
                    {t("Выбрать тренировку", "Choose practice")}
                  </ArrowLink>
                }
              />
            )}
          </Panel>
          <Forecast />
        </>
      )}
    </>
  );
}

function Forecast() {
  const { t } = useApp();
  const query = useApi<Stats>("/statistics?period=7", "statistics");
  if (query.isPending) return <Loading />;
  if (query.error) return <Failed error={query.error} retry={query.refetch} />;
  return (
    <Panel title={t("Прогноз на 14 дней", "14-day forecast")}>
      <Trend stats={query.data} kind="forecast" />
    </Panel>
  );
}

export function Statistics() {
  const { t, user } = useApp();
  const [period, setPeriod] = useState<Period>("30");
  const q = useApi<Stats>(endpoint("/statistics", { period }), "statistics");
  const nav = (
    <div className="segmented" aria-label={t("Период", "Period")}>
      {(["7", "30", "90", "all"] as const).map((days) => (
        <button
          key={days}
          aria-pressed={days === period}
          onClick={() => setPeriod(days)}
        >
          {days === "all"
            ? t("Всё время", "All time")
            : t(`${days} дн.`, `${days} days`)}
        </button>
      ))}
    </div>
  );
  if (q.isPending)
    return (
      <>
        <PageHeader title={t("Статистика", "Statistics")}>{nav}</PageHeader>
        <Loading />
      </>
    );
  if (q.error) return <Failed error={q.error} retry={q.refetch} />;
  const stats = q.data;
  const n = stats.totals;
  const parts = stats.statuses.map((item, index) => ({
    ...item,
    name: t(...statusLabels[item.status]),
    color: COLORS[index % COLORS.length],
  }));
  const cards = [
    [
      Book,
      n.words,
      t("Слова в словаре", "Words saved"),
      "green",
      t(`Изучено: ${n.mastered}`, `Mastered: ${n.mastered}`),
    ],
    [
      Languages,
      n.kanji,
      t("Кандзи в изучении", "Kanji in study"),
      "tan",
      t(`Изучено: ${n.mastered_kanji}`, `Mastered: ${n.mastered_kanji}`),
    ],
    [
      Activity,
      n.sessions,
      t("Тренировки", "Completed sessions"),
      "blue",
      t(
        `Время: ${Math.floor(n.seconds / 60)} мин ${n.seconds % 60} сек`,
        `Time: ${Math.floor(n.seconds / 60)}m ${n.seconds % 60}s`,
      ),
    ],
    [
      CircleCheck,
      n.accuracy === null ? "—" : `${n.accuracy}%`,
      t("Точность ответов", "Answer accuracy"),
      "rose",
      t(`Повторений: ${n.reviews}`, `Reviews: ${n.reviews}`),
    ],
  ] as const;
  return (
    <>
      <PageHeader
        title={t("Статистика", "Statistics")}
        description={t(
          "Результаты тренировок и состояние словаря.",
          "Practice results and the state of your vocabulary.",
        )}
      >
        {nav}
      </PageHeader>
      <div className="metrics">
        {cards.map(([Icon, value, label, color, detail]) => (
          <div className="metric" key={label}>
            <span className={`icon-tile ${color}`}>
              <Icon size={19} />
            </span>
            <strong>{value}</strong>
            <span>{label}</span>
            <small>{detail}</small>
          </div>
        ))}
      </div>
      <div className="equal-grid">
        <Panel title={t("Динамика обучения", "Learning progress")}>
          <Trend kind="line" stats={stats} />
        </Panel>
        <Panel title={t("Активность по дням", "Daily activity")}>
          <Trend kind="bar" stats={stats} />
        </Panel>
        <Panel title={t("Статусы слов", "Word status")}>
          {parts.length ? (
            <div className="distribution">
              <div className="pie">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={parts}
                      dataKey="total"
                      innerRadius="57%"
                      outerRadius="84%"
                      paddingAngle={2}
                      isAnimationActive={false}
                    >
                      {parts.map((item) => (
                        <Cell key={item.status} fill={item.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul>
                {parts.map((item) => (
                  <li key={item.status}>
                    <span className="dot" style={{ background: item.color }} />
                    {item.name}
                    <b>{item.total}</b>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <Empty title={t("Пока нет слов", "No words yet")} />
          )}
        </Panel>
        <Panel title={t("Календарь активности", "Activity calendar")}>
          <div className="heatmap">
            {stats.series.slice(-140).map((day) => (
              <span
                key={day.day}
                title={`${dayLabel(day.day, user.settings.language)} · ${day.answered}`}
                aria-label={`${day.day}: ${day.answered}`}
                className={`heat heat-${Math.min(4, day.answered ? Math.ceil(day.answered / 3) : 0)}`}
              />
            ))}
          </div>
        </Panel>
        <Panel title={t("Прогноз повторений", "Review forecast")}>
          <Trend kind="forecast" stats={stats} />
        </Panel>
        <Panel title={t("Прогресс по JLPT", "JLPT progress")}>
          {stats.levels.length ? (
            <div className="plain-list">
              {stats.levels.map((row) => (
                <div key={row.level ?? "none"}>
                  <span>{row.level ?? "—"}</span>
                  <b>
                    {row.mastered} / {row.total}
                  </b>
                </div>
              ))}
            </div>
          ) : (
            <Empty title={t("Пока нет слов", "No words yet")} />
          )}
        </Panel>
        <Panel title={t("Точность по режимам", "Accuracy by mode")}>
          {stats.modes.length ? (
            <div className="plain-list">
              {stats.modes.map((row) => (
                <div key={row.mode}>
                  <span>
                    {t(modeLabels[row.mode][0], modeLabels[row.mode][1])}
                  </span>
                  <b>{Math.round((100 * row.correct) / row.answered)}%</b>
                </div>
              ))}
            </div>
          ) : (
            <Empty title={t("Пока нет ответов", "No answers yet")} />
          )}
        </Panel>
        <Panel title={t("Сложные слова и кандзи", "Difficult words and kanji")}>
          {stats.difficult_words.length || stats.difficult_kanji.length ? (
            <div className="plain-list">
              {stats.difficult_words.map((row) => (
                <div key={row.spelling}>
                  <Japanese text={row.spelling} />
                  <b>{row.errors}</b>
                </div>
              ))}
              {stats.difficult_kanji.map((row) => (
                <div key={row.literal}>
                  <Link to={`/kanji/${row.literal}`}>
                    <Japanese text={row.literal} />
                  </Link>
                  <b>{row.errors}</b>
                </div>
              ))}
              <ArrowLink to="/training?mode=mistakes">
                {t("Разобрать ошибки", "Review mistakes")}
              </ArrowLink>
            </div>
          ) : (
            <Empty title={t("Ошибок пока нет", "No mistakes yet")} />
          )}
        </Panel>
      </div>
    </>
  );
}
