import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  Book,
  BookOpen,
  ChevronDown,
  CircleHelp,
  House,
  Languages,
  LogOut,
  Menu,
  Moon,
  RotateCw,
  Settings2,
  Sun,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { api, ApiError, useApi } from "./api";
import { Dashboard, Reviews, Statistics } from "./Overview";
import { Dictionary, KanjiDetail, KanjiIndex, WordDetail } from "./Dictionary";
import { Personal } from "./Personal";
import { SettingsPage } from "./Settings";
import { TrainingRun, TrainingSetup } from "./Training";
import { levels, type Language, type User } from "./model";
import {
  AppContext,
  Brand,
  Failed,
  Loading,
  LocaleContext,
  Toast,
  type Translate,
} from "./ui";

const nav = [
  ["", "Главная", "Home", House],
  ["dictionary", "Словарь", "Dictionary", BookOpen],
  ["my-words", "Мои слова", "My words", Book],
  ["kanji", "Кандзи", "Kanji", Languages],
  ["training", "Тренировки", "Practice", Zap],
  ["reviews", "Повторение", "Reviews", RotateCw],
  ["statistics", "Статистика", "Statistics", Activity],
  ["settings", "Настройки", "Settings", Settings2],
] as const;

export const meKey = ["/users/me", "/users/me"];

export function App() {
  const who = useApi<User>("/users/me");
  const [language, setLanguage] = useState<Language>(() =>
    localStorage.getItem("kotonoha-language") === "en" ? "en" : "ru",
  );
  const [toast, setToast] = useState<{
    message: string;
    kind: "success" | "error";
  } | null>(null);
  const timeout = useRef<number | undefined>(undefined);
  const locale = who.data?.settings.language ?? language;
  const t: Translate = (ru, en) => (locale === "en" ? en : ru);
  function notify(message: string, kind: "success" | "error" = "success") {
    clearTimeout(timeout.current);
    setToast({ message, kind });
    timeout.current = window.setTimeout(() => setToast(null), 4200);
  }
  useEffect(() => {
    document.documentElement.lang = locale;
    localStorage.setItem("kotonoha-language", locale);
  }, [locale]);
  useEffect(() => {
    document.documentElement.dataset.theme =
      who.data?.settings.theme ?? "light";
  }, [who.data?.settings.theme]);
  useEffect(() => () => clearTimeout(timeout.current), []);
  const unauthorized =
    who.error instanceof ApiError && who.error.status === 401;
  return (
    <LocaleContext.Provider value={locale}>
      {who.isPending ? (
        <Loading />
      ) : who.error && !unauthorized ? (
        <Failed error={who.error} retry={who.refetch} />
      ) : who.data && !unauthorized ? (
        <AppContext.Provider value={{ user: who.data, t, notify }}>
          <Shell user={who.data} />
        </AppContext.Provider>
      ) : (
        <Routes>
          <Route
            path="/register"
            element={
              <Auth
                key="register"
                register
                locale={locale}
                setLocale={setLanguage}
                t={t}
              />
            }
          />
          <Route
            path="/login"
            element={
              <Auth
                key="login"
                register={false}
                locale={locale}
                setLocale={setLanguage}
                t={t}
              />
            }
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      )}
      {toast && <Toast {...toast} />}
    </LocaleContext.Provider>
  );
}

function Auth({
  register,
  locale,
  setLocale,
  t,
}: {
  register: boolean;
  locale: Language;
  setLocale: (value: Language) => void;
  t: Translate;
}) {
  const query = useQueryClient();
  const go = useNavigate();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(
      new FormData(event.currentTarget).entries(),
    );
    setError("");
    setPending(true);
    try {
      let user = await api<User>(
        register ? "/auth/register" : "/auth/login",
        "POST",
        register
          ? {
              ...form,
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            }
          : form,
      );
      if (register && locale === "en")
        user = {
          ...user,
          settings: await api("/settings", "PATCH", { language: "en" }),
        };
      query.removeQueries({
        predicate: (entry) => entry.queryKey[0] !== meKey[0],
      });
      query.setQueryData(meKey, user);
      go("/", { replace: true });
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <main className="auth-page">
      <section className="auth-side">
        <div className="auth-top">
          <Brand href="/login" />
          <button
            className="button plain"
            type="button"
            onClick={() => setLocale(locale === "ru" ? "en" : "ru")}
          >
            {locale === "ru" ? "EN" : "RU"}
          </button>
        </div>
        <div className="auth-form">
          <h1>
            {register
              ? t("Создать аккаунт", "Create an account")
              : t("С возвращением", "Welcome back")}
          </h1>
          <p>
            {register
              ? t(
                  "Соберите свой словарь и начните учить японский.",
                  "Build your vocabulary and start learning Japanese.",
                )
              : t(
                  "Войдите, чтобы продолжить обучение.",
                  "Sign in to continue learning.",
                )}
          </p>
          <form className="form-grid" onSubmit={submit}>
            {register && (
              <label>
                {t("Имя", "Name")}
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={80}
                  placeholder={t("Ваше имя", "Your name")}
                />
              </label>
            )}
            <label>
              {t("Электронная почта", "Email address")}
              <input
                type="email"
                name="email"
                autoComplete="email"
                required
                placeholder="name@example.com"
              />
            </label>
            <label>
              {t("Пароль", "Password")}
              <input
                name="password"
                type="password"
                autoComplete={register ? "new-password" : "current-password"}
                minLength={8}
                maxLength={128}
                required
                placeholder={t("Минимум 8 символов", "At least 8 characters")}
              />
            </label>
            {register && (
              <label>
                {t("Уровень JLPT", "JLPT level")}
                <select name="level" defaultValue="N5">
                  {levels.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
            )}
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
            <button
              type="submit"
              className="button primary wide"
              disabled={pending}
            >
              {pending
                ? t("Подождите…", "Please wait…")
                : register
                  ? t("Зарегистрироваться", "Register")
                  : t("Войти", "Sign in")}
              <ArrowRight size={18} />
            </button>
          </form>
          <p className="auth-switch">
            {register
              ? t("Уже есть аккаунт?", "Already have an account?")
              : t("Впервые в KOTONOHA?", "New to KOTONOHA?")}{" "}
            <Link to={register ? "/login" : "/register"}>
              {register
                ? t("Войти", "Sign in")
                : t("Создать аккаунт", "Create an account")}
            </Link>
          </p>
        </div>
        <div className="auth-footer">
          KOTONOHA · {t("Японский в контексте", "Japanese in context")}
        </div>
      </section>
      <aside className="auth-art">
        <div>
          <span lang="ja">言の葉</span>
          <p>
            {t(
              "Читайте японский слово за словом",
              "Read Japanese, one word at a time",
            )}
          </p>
        </div>
      </aside>
    </main>
  );
}

function Shell({ user }: { user: User }) {
  const [menu, setMenu] = useState(false);
  const [profile, setProfile] = useState(false);
  const [shellError, setShellError] = useState("");
  const [themePending, setThemePending] = useState(false);
  const profileButton = useRef<HTMLButtonElement>(null);
  const query = useQueryClient();
  const here = useLocation();
  const go = useNavigate();
  const en = user.settings.language === "en";
  const t: Translate = (ru, eng) => (en ? eng : ru);
  const section =
    nav.find(([path]) => path === here.pathname.split("/")[1]) ?? nav[0];
  const initial = Array.from(user.name.trim())[0]?.toLocaleUpperCase() ?? "K";
  const dark = user.settings.theme === "dark";
  async function toggleTheme() {
    setThemePending(true);
    try {
      const settings = await api<User["settings"]>("/settings", "PATCH", {
        theme: dark ? "light" : "dark",
      });
      query.setQueryData(meKey, { ...user, settings });
    } catch (reason) {
      setShellError((reason as Error).message);
    } finally {
      setThemePending(false);
    }
  }
  async function logout() {
    try {
      await api("/auth/logout", "POST");
      query.setQueryData<User | null>(meKey, null);
      query.removeQueries({
        predicate: (entry) => entry.queryKey[0] !== meKey[0],
      });
      go("/login", { replace: true });
    } catch (reason) {
      setShellError((reason as Error).message);
    }
  }
  return (
    <div className="shell">
      <a className="skip-link" href="#content">
        {t("К содержанию", "Skip to content")}
      </a>
      {menu && (
        <button
          className="backdrop"
          onClick={() => setMenu(false)}
          aria-label={t("Закрыть меню", "Close menu")}
        />
      )}
      <aside
        className={`sidebar ${menu ? "is-open" : ""}`}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setMenu(false);
            setProfile(false);
            profileButton.current?.focus();
          }
        }}
      >
        <div className="sidebar-brand">
          <Brand />
          <button
            className="icon-button mobile-only"
            aria-label={t("Закрыть меню", "Close menu")}
            onClick={() => setMenu(false)}
          >
            <X size={20} />
          </button>
        </div>
        <nav
          aria-label={t("Основная навигация", "Main navigation")}
          className="sidebar-nav"
        >
          <span className="nav-caption">{t("ОБУЧЕНИЕ", "LEARNING")}</span>
          {nav.map(([path, ru, eng, Icon], index) => (
            <NavLink
              key={path}
              to={"/" + path}
              className={({ isActive }) =>
                `nav-link ${isActive ? "active" : ""} ${index === 7 ? "nav-settings" : ""}`
              }
              end={path === ""}
              onClick={() => {
                setMenu(false);
                setProfile(false);
              }}
            >
              <Icon size={19} strokeWidth={1.75} />
              <span>{t(ru, eng)}</span>
              {index === 7 && <span className="sr-only"> </span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <button
            className="theme-toggle"
            type="button"
            onClick={toggleTheme}
            disabled={themePending}
            aria-label={
              dark
                ? t("Светлая тема", "Light theme")
                : t("Тёмная тема", "Dark theme")
            }
          >
            {dark ? <Sun size={18} /> : <Moon size={18} />}
            {dark
              ? t("Светлая тема", "Light theme")
              : t("Тёмная тема", "Dark theme")}
          </button>
          <div className="profile-wrap">
            {profile && (
              <div className="profile-menu">
                <Link
                  to="/settings"
                  onClick={() => {
                    setProfile(false);
                    setMenu(false);
                  }}
                >
                  <Settings2 size={17} />
                  {t("Настройки", "Settings")}
                </Link>
                <button onClick={logout}>
                  <LogOut size={17} />
                  {t("Выйти", "Sign out")}
                </button>
              </div>
            )}
            <button
              ref={profileButton}
              className="profile"
              type="button"
              aria-expanded={profile}
              onClick={() => setProfile(!profile)}
            >
              <span className="avatar">{initial}</span>
              <span className="profile-copy">
                <strong>{user.name}</strong>
                <small>JLPT {user.settings.level}</small>
              </span>
              <ChevronDown size={16} />
            </button>
          </div>
        </div>
      </aside>
      <div className="body">
        <header className="topbar">
          <div className="topbar-path">
            <button
              className="icon-button mobile-only"
              onClick={() => setMenu(true)}
              aria-expanded={menu}
              aria-label={t("Открыть меню", "Open menu")}
            >
              <Menu size={21} />
            </button>
            <span>{t(section[1], section[2])}</span>
          </div>
          <div className="topbar-tools">
            <span className="topbar-date">
              {new Intl.DateTimeFormat(user.settings.language, {
                day: "numeric",
                month: "long",
                timeZone: user.settings.timezone,
              }).format(new Date())}
            </span>
            <Link
              className="icon-button"
              to="/sources"
              aria-label={t("Источники", "Sources")}
              title={t("Источники", "Sources")}
            >
              <CircleHelp size={20} />
            </Link>
          </div>
        </header>
        <main id="content" className="main-content">
          {shellError && (
            <p className="error-text" role="alert">
              {shellError}
            </p>
          )}
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/dictionary" element={<Dictionary />} />
            <Route path="/dictionary/:id" element={<WordDetail />} />
            <Route path="/my-words" element={<Personal />} />
            <Route path="/kanji" element={<KanjiIndex />} />
            <Route path="/kanji/:literal" element={<KanjiDetail />} />
            <Route path="/training" element={<TrainingSetup />} />
            <Route path="/training/:id" element={<TrainingRun />} />
            <Route path="/reviews" element={<Reviews />} />
            <Route path="/statistics" element={<Statistics />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/sources" element={<Sources t={t} />} />
            <Route path="/register" element={<Navigate to="/" replace />} />
            <Route path="/login" element={<Navigate to="/" replace />} />
            <Route
              path="*"
              element={
                <div className="state">
                  <strong>{t("Страница не найдена", "Page not found")}</strong>
                  <Link to="/" className="button secondary">
                    {t("На главную", "Go home")}
                  </Link>
                </div>
              }
            />
          </Routes>
          <footer className="page-footer">
            <span>
              KOTONOHA · <span lang="ja">言の葉</span>
            </span>
            <Link to="/sources">
              {t("Источники словарных данных", "Dictionary data sources")}
            </Link>
          </footer>
        </main>
      </div>
    </div>
  );
}

function Sources({ t }: { t: Translate }) {
  return (
    <section className="panel prose-panel">
      <h1>{t("Источники словарных данных", "Dictionary data sources")}</h1>
      <ul>
        <li>
          <a href="https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project">
            JMdict
          </a>{" "}
          · James William Breen, EDRDG.
        </li>
        <li>
          <a href="https://www.edrdg.org/wiki/index.php/KANJIDIC_Project">
            KANJIDIC2
          </a>{" "}
          · James William Breen, EDRDG.
        </li>
        <li>
          <a href="https://www.edrdg.org/edrdg/licence.html">
            {t("Лицензия на словари EDRDG", "EDRDG dictionary licence")}
          </a>{" "}
          · CC BY-SA 4.0.
        </li>
        <li>
          JLPT · <a href="https://www.tanos.co.uk/jlpt/">Jonathan Waller</a> ·{" "}
          {t("ориентировочные уровни", "estimated levels")}.
        </li>
        <li>
          <a href="https://tatoeba.org/en/downloads">Tatoeba</a> ·{" "}
          <a href="https://www.manythings.org/anki/">ManyThings</a> · CC BY 2.0
          FR.
        </li>
      </ul>
    </section>
  );
}
