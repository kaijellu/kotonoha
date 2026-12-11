import { useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Download,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, endpoint, useApi } from "./api";
import {
  levels,
  posLabels,
  statusLabels,
  type Collection,
  type Level,
  type Page,
  type PersonalWord,
  type Status,
  type WordDraft,
} from "./model";
import {
  Badge,
  Empty,
  Failed,
  Japanese,
  Loading,
  PageHeader,
  Pager,
  StatusPill,
  useAction,
  useApp,
} from "./ui";

function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useApp();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="dialog-title"
      onCancel={close}
    >
      <div className="dialog-heading">
        <h2 id="dialog-title">{title}</h2>
        <button
          className="icon-button"
          type="button"
          onClick={close}
          aria-label={t("Закрыть", "Close")}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

function WordForm({
  word,
  collections,
  close,
}: {
  word?: PersonalWord;
  collections: Collection[];
  close: () => void;
}) {
  const { t, notify } = useApp();
  const action = useAction();
  const query = useQueryClient();
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const draft: WordDraft = {
      spelling: String(form.get("spelling") ?? word?.spelling ?? ""),
      reading: String(form.get("reading") ?? word?.reading ?? ""),
      translation: String(form.get("translation") ?? ""),
      notes: String(form.get("notes") ?? ""),
      level: (form.get("level") || null) as Level | null,
      pos: (form.get("pos") || null) as string | null,
      favorite: form.has("favorite"),
      tags: String(form.get("tags") ?? "")
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
      collections: form.getAll("collections").map(Number),
    };
    void action.run(async () => {
      await api(
        word ? `/user-words/${word.id}` : "/user-words",
        word ? "PATCH" : "POST",
        draft,
      );
      await query.invalidateQueries();
      notify(
        word
          ? t("Слово обновлено", "Word updated")
          : t("Слово добавлено", "Word added"),
      );
      close();
    });
  }
  return (
    <Dialog
      title={
        word
          ? t("Редактировать слово", "Edit word")
          : t("Добавить слово", "Add word")
      }
      close={close}
    >
      <form className="form-grid" onSubmit={save}>
        <div className="two-fields">
          <label>
            {t("Написание", "Spelling")}
            <input
              name="spelling"
              required
              defaultValue={word?.spelling}
              readOnly={!!word?.word_id}
              lang="ja"
              maxLength={120}
            />
          </label>
          <label>
            {t("Чтение", "Reading")}
            <input
              name="reading"
              required
              defaultValue={word?.reading}
              readOnly={!!word?.word_id}
              lang="ja"
              maxLength={180}
            />
          </label>
        </div>
        <label>
          {t("Перевод", "Translation")}
          <input
            name="translation"
            required
            maxLength={500}
            defaultValue={word?.translation}
          />
        </label>
        <div className="two-fields">
          <label>
            JLPT
            <select name="level" defaultValue={word?.level ?? ""}>
              <option value="">—</option>
              {levels.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
          <label>
            {t("Часть речи", "Part of speech")}
            <select name="pos" defaultValue={word?.pos ?? ""}>
              <option value="">—</option>
              {Object.entries(posLabels).map(([field, names]) => (
                <option key={field} value={field}>
                  {t(...names)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          {t("Теги через запятую", "Tags, separated by commas")}
          <input name="tags" defaultValue={word?.tags.join(", ")} />
        </label>
        <label>
          {t("Заметка", "Note")}
          <textarea
            name="notes"
            rows={3}
            maxLength={2000}
            defaultValue={word?.notes}
          />
        </label>
        {collections.length > 0 && (
          <fieldset className="check-list">
            <legend>{t("Коллекции", "Collections")}</legend>
            {collections.map((c) => (
              <label key={c.id}>
                <input
                  type="checkbox"
                  name="collections"
                  value={c.id}
                  defaultChecked={word?.collections.includes(c.id)}
                />
                {c.name}
              </label>
            ))}
          </fieldset>
        )}
        <label className="checkbox">
          <input
            type="checkbox"
            name="favorite"
            defaultChecked={word?.favorite}
          />
          {t("В избранном", "Favourite")}
        </label>
        <div className="actions dialog-actions">
          <button type="button" className="button secondary" onClick={close}>
            {t("Отмена", "Cancel")}
          </button>
          <button className="button primary" disabled={action.pending}>
            {t("Сохранить слово", "Save word")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function Personal() {
  const { user, t, notify } = useApp();
  const query = useQueryClient();
  const action = useAction();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<PersonalWord | null>(null);
  const [collectionDialog, setCollectionDialog] = useState(false);
  const [filters, set] = useState({
    q: "",
    status: "",
    favorite: false,
    collection: "",
    tag: "",
    level: "",
    sort: "recent",
    page: 1,
  });
  const result = useApi<Page<PersonalWord>>(
    endpoint("/user-words", { ...filters, size: 15 }),
    "personal",
  );
  const collections = useApi<Collection[]>("/collections");
  const csv = useRef<HTMLInputElement>(null);
  function close() {
    setEditing(null);
    if (params.get("add")) setParams({}, { replace: true });
  }
  function change<K extends keyof typeof filters>(
    key: K,
    value: (typeof filters)[K],
  ) {
    set((current) => ({ ...current, [key]: value, page: 1 }));
  }
  function saveCollection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = new FormData(event.currentTarget).get("name");
    void action.run(async () => {
      await api("/collections", "POST", { name });
      await query.invalidateQueries();
      setCollectionDialog(false);
      notify(t("Коллекция создана", "Collection created"));
    });
  }
  async function importCsv(file: File) {
    await action.run(async () => {
      if (file.size > 2_000_000)
        throw new Error(t("Файл слишком большой", "File is too large"));
      const result = await api<{ added: number; skipped: number }>(
        "/user-words/import",
        "POST",
        { csv: await file.text() },
      );
      await query.invalidateQueries();
      notify(
        t(
          `Добавлено: ${result.added}. Дубликатов пропущено: ${result.skipped}.`,
          `Added: ${result.added}. Duplicates skipped: ${result.skipped}.`,
        ),
      );
    });
  }
  return (
    <>
      <PageHeader
        title={t("Мои слова", "My words")}
        description={t(
          "Управляйте своим словарём, заметками и коллекциями.",
          "Manage your vocabulary, notes, and collections.",
        )}
      >
        <button
          className="button primary"
          onClick={() => setParams({ add: "1" })}
        >
          <Plus size={18} />
          {t("Добавить слово", "Add word")}
        </button>
      </PageHeader>
      <div className="personal-tools">
        <button
          className="button secondary"
          onClick={() => setCollectionDialog(true)}
        >
          <FolderPlus size={17} />
          {t("Новая коллекция", "New collection")}
        </button>
        <button
          className="button secondary"
          disabled={action.pending}
          onClick={() => csv.current?.click()}
        >
          <Upload size={16} />
          {t("Импорт CSV", "Import CSV")}
        </button>
        <input
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          aria-label={t("Выбрать файл CSV", "Choose CSV file")}
          tabIndex={-1}
          ref={csv}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importCsv(file);
          }}
        />
        <a
          className="button secondary"
          href="/api/v1/user-words/export"
          download="kotonoha-words.csv"
        >
          <Download size={16} />
          {t("Экспорт CSV", "Export CSV")}
        </a>
      </div>
      <div className="filter-toolbar">
        <label className="search-field">
          <Search size={19} />
          <span className="sr-only">
            {t("Поиск моих слов", "Search my words")}
          </span>
          <input
            type="search"
            placeholder={t("Поиск моих слов", "Search my words")}
            value={filters.q}
            onChange={(e) => change("q", e.target.value)}
          />
        </label>
        <select
          aria-label={t("Коллекция", "Collection")}
          value={filters.collection}
          onChange={(e) => change("collection", e.target.value)}
        >
          <option value="">{t("Все коллекции", "All collections")}</option>
          {collections.data?.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} ({item.count})
            </option>
          ))}
        </select>
        <select
          aria-label={t("Статус", "Status")}
          value={filters.status}
          onChange={(e) => change("status", e.target.value)}
        >
          <option value="">{t("Все статусы", "All statuses")}</option>
          {Object.entries(statusLabels).map(([key, title]) => (
            <option key={key} value={key}>
              {t(...title)}
            </option>
          ))}
        </select>
        <button
          className="button secondary"
          aria-pressed={filters.favorite}
          onClick={() => change("favorite", !filters.favorite)}
        >
          <Star size={16} fill={filters.favorite ? "currentColor" : "none"} />
          {t("Избранное", "Favourites")}
        </button>
      </div>
      <div className="extra-filters">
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
          aria-label={t("Сортировка", "Sort")}
          value={filters.sort}
          onChange={(e) => change("sort", e.target.value)}
        >
          <option value="recent">{t("Недавние", "Most recent")}</option>
          <option value="spelling">{t("По написанию", "Spelling")}</option>
          <option value="level">JLPT</option>
          <option value="due">{t("Срок повторения", "Next review")}</option>
        </select>
        <input
          value={filters.tag}
          onChange={(e) => change("tag", e.target.value)}
          aria-label={t("Точный тег", "Exact tag")}
          placeholder={t("Точный тег", "Exact tag")}
        />
        {filters.collection && (
          <button
            className="button danger-plain"
            disabled={action.pending}
            onClick={() => {
              if (
                !window.confirm(
                  t(
                    "Удалить коллекцию? Слова останутся в словаре.",
                    "Delete collection? Its words will stay in your vocabulary.",
                  ),
                )
              )
                return;
              void action.run(async () => {
                await api(`/collections/${filters.collection}`, "DELETE");
                change("collection", "");
                await query.invalidateQueries();
                notify(t("Коллекция удалена", "Collection deleted"));
              });
            }}
          >
            <Trash2 size={16} />
            {t("Удалить коллекцию", "Delete collection")}
          </button>
        )}
      </div>
      {collections.error && (
        <Failed error={collections.error} retry={collections.refetch} />
      )}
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
              result.data.items.map((word) => (
                <article className="personal-row" key={word.id}>
                  <div className="personal-script">
                    {word.word_id ? (
                      <Link to={`/dictionary/${word.word_id}`}>
                        <Japanese
                          text={word.spelling}
                          reading={word.reading}
                          furigana={user.settings.furigana}
                        />
                      </Link>
                    ) : (
                      <Japanese
                        text={word.spelling}
                        reading={word.reading}
                        furigana={user.settings.furigana}
                      />
                    )}
                    {(!user.settings.furigana ||
                      word.spelling === word.reading) && (
                      <small lang="ja">{word.reading}</small>
                    )}
                  </div>
                  <div className="personal-gloss">
                    <strong>{word.translation}</strong>
                    {word.notes && <small>{word.notes}</small>}
                    {word.tags.length > 0 && (
                      <div className="tags">
                        {word.tags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => change("tag", tag)}
                          >
                            {tag}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="personal-status">
                    <Badge level={word.level} />
                    <StatusPill status={word.status as Status} />
                  </div>
                  <div className="row-actions">
                    <button
                      type="button"
                      aria-label={t(
                        `Избранное: ${word.spelling}`,
                        `Favourite: ${word.spelling}`,
                      )}
                      aria-pressed={word.favorite}
                      className="icon-button"
                      disabled={action.pending}
                      onClick={() =>
                        action.run(async () => {
                          await api(`/user-words/${word.id}`, "PATCH", {
                            favorite: !word.favorite,
                          });
                          await query.invalidateQueries();
                        })
                      }
                    >
                      <Star
                        size={17}
                        fill={word.favorite ? "currentColor" : "none"}
                      />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={t(
                        `Редактировать ${word.spelling}`,
                        `Edit ${word.spelling}`,
                      )}
                      onClick={() => setEditing(word)}
                    >
                      <Pencil size={17} />
                    </button>
                    <button
                      type="button"
                      className="icon-button danger-plain"
                      aria-label={t(
                        `Удалить ${word.spelling}`,
                        `Delete ${word.spelling}`,
                      )}
                      disabled={action.pending}
                      onClick={() => {
                        if (
                          !window.confirm(
                            t(
                              `Удалить «${word.spelling}» из словаря?`,
                              `Delete “${word.spelling}” from your vocabulary?`,
                            ),
                          )
                        )
                          return;
                        void action.run(async () => {
                          await api(`/user-words/${word.id}`, "DELETE");
                          await query.invalidateQueries();
                          notify(t("Слово удалено", "Word deleted"));
                        });
                      }}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <Empty
                title={t("Здесь пока нет слов", "No words here yet")}
                text={t(
                  "Добавьте слово вручную или найдите его в каталоге.",
                  "Add a word by hand or find it in the dictionary.",
                )}
                action={
                  <Link className="button secondary" to="/dictionary">
                    <BookOpen size={16} />
                    {t("Открыть словарь", "Open dictionary")}
                  </Link>
                }
              />
            )}
          </section>
          <Pager
            {...result.data}
            onChange={(page) => set((current) => ({ ...current, page }))}
          />
        </>
      )}
      {(params.get("add") || editing) && (
        <WordForm
          word={editing ?? undefined}
          collections={collections.data ?? []}
          close={close}
        />
      )}
      {collectionDialog && (
        <Dialog
          title={t("Новая коллекция", "New collection")}
          close={() => setCollectionDialog(false)}
        >
          <form className="form-grid" onSubmit={saveCollection}>
            <label>
              {t("Название коллекции", "Collection name")}
              <input name="name" required maxLength={80} />
            </label>
            <div className="actions dialog-actions">
              <button
                className="button secondary"
                type="button"
                onClick={() => setCollectionDialog(false)}
              >
                {t("Отмена", "Cancel")}
              </button>
              <button className="button primary" disabled={action.pending}>
                {t("Создать коллекцию", "Create collection")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
