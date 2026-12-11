import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";

const password = "local-e2e-password";
const email = () => `qa-${randomUUID()}@example.com`;

async function shot(page: Page, name: string, fullPage = false) {
  if (process.env.SCREENSHOTS === "1") {
    await page.locator(".toast").waitFor({ state: "hidden", timeout: 6000 });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: resolve("../docs/screenshots", name + ".png"),
      fullPage,
      animations: "disabled",
    });
  }
}

async function register(page: Page, address: string) {
  await page.goto("/register");
  await expect(
    page.getByRole("heading", { name: "Создать аккаунт" }),
  ).toBeVisible();
  await shot(page, "01-registration");
  await page.getByLabel("Имя", { exact: true }).fill("Аки");
  await page.getByLabel("Электронная почта").fill(address);
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Зарегистрироваться" }).click();
  await expect(
    page.getByRole("heading", { name: "Привет, Аки!" }),
  ).toBeVisible();
}

test("account, vocabulary, kanji, exercises, CSV, statistics and mobile UI", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  const address = email();
  await register(page, address);
  await page.getByRole("button", { name: /Аки/ }).click();
  await page.getByRole("button", { name: "Выйти" }).click();
  await page.waitForURL("**/login");
  await expect(
    page.getByRole("heading", { name: "С возвращением" }),
  ).toBeVisible();
  await shot(page, "02-login");
  await page.getByLabel("Электронная почта").fill(address);
  await page.getByLabel("Пароль", { exact: true }).fill("incorrect-password");
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("Неверная почта или пароль");
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Привет, Аки!" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Словарь", exact: true }).click();
  await expect(page.getByText("Найдено: 285")).toBeVisible();
  await shot(page, "04-dictionary");
  const search = page.getByLabel("Поиск по словарю");
  await search.fill("ガッコウ");
  await page
    .getByRole("button", { name: "Добавить 学校", exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: "В моём словаре", exact: true }).first(),
  ).toBeVisible();
  await search.fill("学生");
  await page
    .getByRole("button", { name: "Добавить 学生", exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: "В моём словаре", exact: true }).first(),
  ).toBeVisible();

  await page.getByRole("link", { name: "Мои слова", exact: true }).click();
  await page.getByRole("button", { name: "Новая коллекция" }).click();
  await page.getByLabel("Название коллекции").fill("Genki I");
  await page.getByRole("button", { name: "Создать коллекцию" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Редактировать 学生" }).click();
  await page.getByRole("checkbox", { name: "Genki I" }).check();
  await page.getByLabel("Теги через запятую").fill("учёба");
  await page.getByLabel("Заметка").fill("Пример для чтения 生");
  await page.getByRole("checkbox", { name: "В избранном" }).check();
  await page.getByRole("button", { name: "Сохранить слово" }).click();
  await expect(page.getByText("Пример для чтения 生")).toBeVisible();
  await page
    .getByRole("button", { name: "Добавить слово", exact: true })
    .click();
  await page.getByLabel("Написание").fill("茶");
  await page.getByLabel("Чтение").fill("ちゃ");
  await page.getByLabel("Перевод", { exact: true }).fill("чай");
  await page.getByRole("button", { name: "Сохранить слово" }).click();
  await expect(
    page.getByRole("button", { name: "Редактировать 茶" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Редактировать 茶" }).click();
  await page.getByLabel("Перевод", { exact: true }).fill("чай (напиток)");
  await page.getByRole("button", { name: "Сохранить слово" }).click();
  await expect(page.getByText("чай (напиток)")).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Экспорт CSV" }).click();
  expect((await downloadPromise).suggestedFilename()).toBe(
    "kotonoha-words.csv",
  );
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Удалить 茶", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Редактировать 茶" }),
  ).toHaveCount(0);
  await page.getByLabel("Выбрать файл CSV").setInputFiles({
    name: "test.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "spelling,reading,translation\n図書館,としょかん,библиотека\n",
    ),
  });
  await expect(
    page.getByRole("button", { name: "Редактировать 図書館" }),
  ).toBeVisible();
  await shot(page, "05-personal");

  await page.getByRole("link", { name: "Кандзи", exact: true }).click();
  await page.getByLabel("Поиск кандзи").fill("生");
  await page.getByRole("link", { name: /生.*жизнь/ }).click();
  await expect(
    page.getByRole("heading", { name: "生", exact: true }),
  ).toBeVisible();
  for (const reading of ["せい", "しょう", "なま", "い"]) {
    await expect(
      page.locator(".context-list").getByText(reading, { exact: true }).first(),
    ).toBeVisible();
  }
  await page.getByRole("button", { name: "Добавить в изучаемые" }).click();
  await expect(
    page.getByRole("button", { name: "Убрать из изучаемых" }),
  ).toBeVisible();
  await shot(page, "06-kanji");

  await page.getByRole("link", { name: "Тренировать кандзи" }).click();
  await expect(page.getByRole("heading", { name: "Тренировки" })).toBeVisible();
  await shot(page, "07-training-setup");
  await page
    .getByLabel("Коллекция", { exact: true })
    .selectOption({ label: "Genki I" });
  await page.getByLabel("Число вопросов").fill("1");
  await page.getByRole("button", { name: "Начать тренировку" }).click();
  await expect(page.locator("mark")).toHaveText("生");
  await shot(page, "09-context-training");
  await page.getByLabel("Ваш ответ").fill("しょう");
  await page.getByRole("button", { name: "Проверить ответ" }).click();
  await expect(page.getByText("Правильный ответ · せい")).toBeVisible();
  await page.getByRole("button", { name: "К результатам" }).click();
  await expect(
    page.getByRole("heading", { name: "Результаты тренировки" }),
  ).toBeVisible();
  await shot(page, "10-training-results");

  await page.goto("/training?mode=reading");
  await page
    .getByLabel("Коллекция", { exact: true })
    .selectOption({ label: "Genki I" });
  await page.getByLabel("Число вопросов").fill("1");
  await page.getByRole("button", { name: "Начать тренировку" }).click();
  await expect(page.locator(".question-prompt")).toHaveText("学生");
  await shot(page, "08-reading-training");
  await page.getByLabel("Ваш ответ").fill("ガクセイ");
  await page.getByRole("button", { name: "Проверить ответ" }).click();
  await expect(page.getByText("Правильный ответ · がくせい")).toBeVisible();
  await page.getByRole("button", { name: "К результатам" }).click();
  await expect(
    page.getByRole("heading", { name: "Результаты тренировки" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Повторение", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Прогноз на 14 дней" }),
  ).toBeVisible();
  await shot(page, "11-reviews");
  await page.getByRole("link", { name: "Статистика", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Статистика" })).toBeVisible();
  await expect(page.getByText("50%", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "7 дн." }).click();
  await expect(page.getByRole("button", { name: "7 дн." })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await shot(page, "12-statistics", true);

  await page.getByRole("link", { name: "Главная", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Привет, Аки!" }),
  ).toBeVisible();
  await page.locator(".chart").first().waitFor();
  await shot(page, "03-dashboard");
  await page.getByRole("button", { name: "Тёмная тема" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await shot(page, "13-dark-theme");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Светлая тема" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("heading", { name: "Привет, Аки!" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await shot(page, "14-mobile", true);
  await page.getByRole("button", { name: "Открыть меню" }).click();
  await expect(
    page.getByRole("navigation", { name: "Основная навигация" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Настройки", exact: true }).click();
  await page.getByLabel("Язык интерфейса").selectOption("en");
  await page.getByRole("button", { name: "Сохранить настройки" }).click();
  await expect(
    page.getByRole("heading", { name: "Settings", exact: true }),
  ).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test("Swagger loads its local assets", async ({ page }) => {
  await page.goto(
    (process.env.BACKEND_URL || "http://localhost:8000") + "/docs",
  );
  await expect(
    page.getByRole("heading", { name: /KOTONOHA API/ }),
  ).toBeVisible();
  await expect(
    page.getByText("/api/v1/auth/register", { exact: true }),
  ).toBeVisible();
  await shot(page, "15-swagger");
});
