import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
} from "lucide-react";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Language, Level, Status, User } from "./model";
import { statusLabels } from "./model";

export type Translate = (ru: string, en: string) => string;

interface AppState {
  user: User;
  t: Translate;
  notify: (message: string, kind?: "success" | "error") => void;
}

export const AppContext = createContext<AppState | null>(null);
export const LocaleContext = createContext<Language>("ru");

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("App context is unavailable");
  return context;
}

export function useLocale() {
  const locale = useContext(LocaleContext);
  return { locale, t: (ru: string, en: string) => (locale === "en" ? en : ru) };
}

export function useAction() {
  const [pending, setPending] = useState(false);
  const { notify } = useApp();
  async function run(action: () => Promise<void>) {
    if (pending) return;
    setPending(true);
    try {
      await action();
    } catch (error) {
      notify((error as Error).message, "error");
    } finally {
      setPending(false);
    }
  }
  return { run, pending };
}

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link className="brand" to={href} aria-label="KOTONOHA">
      <img src="/mark.svg" width="44" height="44" alt="" />
      <span>
        <strong>KOTONOHA</strong>
        <small lang="ja">言の葉</small>
      </span>
    </Link>
  );
}

export function Toast({
  message,
  kind,
}: {
  message: string;
  kind: "success" | "error";
}) {
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={`toast ${kind}`}
    >
      {kind === "error" ? (
        <AlertCircle size={19} />
      ) : (
        <CheckCircle2 size={19} />
      )}
      {message}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="heading-actions">{children}</div>}
    </header>
  );
}

export function Panel({
  title,
  children,
  action,
  className = "",
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      {title && (
        <div className="panel-heading">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Loading() {
  const { t } = useLocale();
  return (
    <div className="state" role="status">
      <LoaderCircle className="spin" />
      {t("Загрузка…", "Loading…")}
    </div>
  );
}

export function Failed({ error, retry }: { error: Error; retry?: () => void }) {
  const { t } = useLocale();
  return (
    <div className="state" role="alert">
      <AlertCircle />
      <span>{error.message}</span>
      {retry && (
        <button className="button secondary" onClick={retry}>
          {t("Повторить запрос", "Retry")}
        </button>
      )}
    </div>
  );
}

export function Empty({
  title,
  text,
  action,
}: {
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="state empty">
      <BookOpen size={23} />
      <strong>{title}</strong>
      {text && <span>{text}</span>}
      {action}
    </div>
  );
}

export function Badge({ level }: { level: Level | null }) {
  return level ? (
    <span className={`badge level-${level.toLowerCase()}`}>{level}</span>
  ) : null;
}

export function StatusPill({ status }: { status: Status }) {
  const { t } = useLocale();
  return (
    <span className={`badge status-${status}`}>
      {t(...statusLabels[status])}
    </span>
  );
}

export function Back({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link className="back-link" to={to}>
      <ArrowLeft size={16} />
      {children}
    </Link>
  );
}

export function ArrowLink({
  to,
  children,
}: {
  to: string;
  children: ReactNode;
}) {
  return (
    <Link className="text-link" to={to}>
      {children}
      <ArrowRight size={16} />
    </Link>
  );
}

export function Pager({
  page,
  size,
  total,
  onChange,
}: {
  page: number;
  size: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const { t } = useLocale();
  if (total <= size) return null;
  const pages = Math.ceil(total / size);
  return (
    <nav className="pager" aria-label={t("Пагинация", "Pagination")}>
      <button
        className="icon-button"
        disabled={page === 1}
        onClick={() => onChange(page - 1)}
        aria-label={t("Назад", "Previous")}
      >
        <ChevronLeft size={18} />
      </button>
      <span>
        {page} / {pages}
      </span>
      <button
        className="icon-button"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
        aria-label={t("Вперёд", "Next")}
      >
        <ChevronRight size={18} />
      </button>
    </nav>
  );
}

export function Japanese({
  text,
  reading,
  furigana = false,
}: {
  text: string;
  reading?: string;
  furigana?: boolean;
}) {
  return (
    <span lang="ja" className="japanese" data-testid="japanese-text">
      {furigana && reading && reading !== text ? (
        <ruby>
          {text}
          <rt>{reading}</rt>
        </ruby>
      ) : (
        text
      )}
    </span>
  );
}
