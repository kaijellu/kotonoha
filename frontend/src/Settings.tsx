import { Check, KeyRound, UserRound } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api } from "./api";
import { meKey } from "./App";
import { levels, modes, modeLabels, type Settings, type User } from "./model";
import { PageHeader, Panel, useAction, useApp } from "./ui";

export function SettingsPage() {
  const { user, t, notify } = useApp();
  const query = useQueryClient();
  const action = useAction();
  const [draft, setDraft] = useState(user.settings);
  function set<K extends keyof Settings>(key: K, value: Settings[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  return (
    <>
      <PageHeader
        title={t("Настройки", "Settings")}
        description={t(
          "Управляйте аккаунтом и настройте обучение под себя.",
          "Manage your account and personalise your study.",
        )}
      />
      <div className="equal-grid settings-grid">
        <Panel
          title={t("Профиль", "Profile")}
          action={<UserRound size={20} className="accent" />}
        >
          <form
            className="form-grid"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              const name = new FormData(event.currentTarget).get("name");
              void action.run(async () => {
                const updated = await api<User>("/users/me", "PATCH", { name });
                query.setQueryData(meKey, updated);
                notify(t("Профиль обновлён", "Profile updated"));
              });
            }}
          >
            <label>
              {t("Имя", "Name")}
              <input
                name="name"
                defaultValue={user.name}
                required
                maxLength={80}
              />
            </label>
            <label>
              {t("Электронная почта", "Email address")}
              <input readOnly value={user.email} />
            </label>
            <button className="button secondary" disabled={action.pending}>
              {t("Сохранить имя", "Save name")}
            </button>
          </form>
        </Panel>
        <Panel
          title={t("Изменить пароль", "Change password")}
          action={<KeyRound size={20} className="accent" />}
        >
          <form
            className="form-grid"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              const target = event.currentTarget;
              const values = Object.fromEntries(new FormData(target).entries());
              void action.run(async () => {
                await api("/users/me/password", "PUT", values);
                target.reset();
                notify(t("Пароль изменён", "Password changed"));
              });
            }}
          >
            <label>
              {t("Текущий пароль", "Current password")}
              <input
                type="password"
                autoComplete="current-password"
                name="current_password"
                required
                minLength={8}
                maxLength={128}
              />
            </label>
            <label>
              {t("Новый пароль", "New password")}
              <input
                type="password"
                autoComplete="new-password"
                name="new_password"
                required
                minLength={8}
                maxLength={128}
              />
            </label>
            <button className="button secondary" disabled={action.pending}>
              {t("Обновить пароль", "Update password")}
            </button>
          </form>
        </Panel>
      </div>
      <Panel title={t("Обучение и отображение", "Learning and display")}>
        <form
          className="form-grid"
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            void action.run(async () => {
              const settings = await api<Settings>("/settings", "PATCH", draft);
              query.setQueryData(meKey, { ...user, settings });
              await query.invalidateQueries({ queryKey: ["statistics"] });
              notify(
                settings.language === "ru"
                  ? "Настройки сохранены"
                  : "Settings saved",
              );
            });
          }}
        >
          <div className="settings-fields">
            <label>
              {t("Текущий уровень JLPT", "Current JLPT level")}
              <select
                value={draft.level}
                onChange={(e) =>
                  set("level", e.target.value as Settings["level"])
                }
              >
                {levels.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
            <label>
              {t("Новые слова в день", "New words per day")}
              <input
                type="number"
                min={1}
                max={100}
                required
                value={draft.new_goal || ""}
                onChange={(e) => set("new_goal", Number(e.target.value))}
              />
            </label>
            <label>
              {t("Повторения в день", "Reviews per day")}
              <input
                type="number"
                min={1}
                max={200}
                required
                value={draft.review_goal || ""}
                onChange={(e) => set("review_goal", Number(e.target.value))}
              />
            </label>
            <label>
              {t("Язык интерфейса", "Interface language")}
              <select
                aria-label={t("Язык интерфейса", "Interface language")}
                value={draft.language}
                onChange={(e) =>
                  set("language", e.target.value as Settings["language"])
                }
              >
                <option value="ru">Русский</option>
                <option value="en">English</option>
              </select>
            </label>
            <label>
              {t("Тема", "Theme")}
              <select
                value={draft.theme}
                onChange={(e) =>
                  set("theme", e.target.value as Settings["theme"])
                }
              >
                <option value="light">{t("Светлая", "Light")}</option>
                <option value="dark">{t("Тёмная", "Dark")}</option>
              </select>
            </label>
            <label>
              {t("Часовой пояс", "Time zone")}
              <input
                value={draft.timezone}
                required
                maxLength={80}
                onChange={(e) => set("timezone", e.target.value)}
              />
            </label>
          </div>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={draft.furigana}
              onChange={(e) => set("furigana", e.target.checked)}
            />
            {t("Показывать фуригану", "Show furigana")}
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={draft.romaji}
              onChange={(e) => set("romaji", e.target.checked)}
            />
            {t("Показывать ромадзи", "Show romaji")}
          </label>
          <fieldset className="check-list">
            <legend>
              {t("Предпочтительные тренировки", "Preferred practice modes")}
            </legend>
            {modes.map((mode) => (
              <label key={mode}>
                <input
                  type="checkbox"
                  checked={draft.preferred_modes.includes(mode)}
                  onChange={(e) =>
                    set(
                      "preferred_modes",
                      e.target.checked
                        ? [...draft.preferred_modes, mode]
                        : draft.preferred_modes.filter((m) => m !== mode),
                    )
                  }
                />
                {t(modeLabels[mode][0], modeLabels[mode][1])}
              </label>
            ))}
          </fieldset>
          <button className="button primary" disabled={action.pending}>
            <Check size={17} />
            {t("Сохранить настройки", "Save settings")}
          </button>
        </form>
      </Panel>
    </>
  );
}
