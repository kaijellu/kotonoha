<img src="frontend/public/mark.svg" width="56" alt="Эмблема KOTONOHA">

# KOTONOHA · 言の葉

Веб-приложение для изучения японской лексики и чтений кандзи в контексте. В словах 学生, 一生 и 生きる один и тот же кандзи 生 читается по-разному. Справочник показывает эти различия, тренировки проверяют чтение в конкретном слове, а PostgreSQL сохраняет отдельный прогресс по навыкам.

## Запуск через Docker

Понадобятся Docker Engine или Docker Desktop с Compose v2 и свободные локальные порты 3000, 8000 и 5432. Из корня репозитория:

```sh
docker compose up --build
```

- [Приложение](http://localhost:3000)
- [Swagger](http://localhost:8000/docs)
- [Готовность Backend](http://localhost:8000/api/v1/health)

Создайте аккаунт через интерфейс. Backend применяет миграции Alembic и загружает начальный словарь при старте. Данные хранятся в именованном томе `postgres-data`. Остановка с помощью `docker compose down` сохраняет этот том. Команда `docker compose down -v` удаляет его вместе с аккаунтами и прогрессом.

Чтобы проверить готовность отдельно, выполните `docker compose up --build --wait`, затем `sh scripts/health.sh`. Переменные можно переопределить в копии `.env.example` с именем `.env`. В Compose сервисы публикуют порты только на loopback.

## Что входит

- Регистрация, сессии, изменение имени и пароля, язык RU/EN, темы и учебные цели.
- Словарь на 285 слов с поиском на японском, русском и английском. Локальная подборка содержит 348 кандзи и 208 примеров предложений.
- Персональные слова, коллекции, заметки, теги, избранное и CSV.
- Восемь режимов, включая чтение кандзи в контексте, предложения, карточки и работу над ошибками.
- Адаптация SM-2 с четырьмя навыками, очередью повторений и прогнозом.
- Графики активности, точности и сложности по реальным ответам.

## Архитектура и структура

```text
Браузер → React / Vite или Nginx → FastAPI / SQLAlchemy → PostgreSQL
```

| Каталог | Назначение |
| --- | --- |
| `frontend/` | React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Recharts, Lucide, Vitest, RTL и Playwright |
| `backend/` | Python 3.12, FastAPI, Pydantic, SQLAlchemy, Alembic, Ruff и Pytest |
| `data/` | Воспроизводимый начальный словарь, редакционные глоссы, указатели источников |
| `docs/screenshots/` | Снимок главной страницы |
| `.gitverse/workflows/` | Сборка, проверки, подготовка и условная публикация образов |

## Запуск без контейнеров приложения

Установите Python 3.12, Node.js 22 LTS и PostgreSQL 16. Создайте отдельную базу `kotonoha` и роль с правами владельца. Подставьте значение `DATABASE_URL` или настройте `DB_HOST`, `DB_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD` и `POSTGRES_DB`.

Backend, в первом терминале macOS/Linux:

```sh
cd backend
python3.12 -m venv .venv
. .venv/bin/activate
pip install -r requirements-dev.txt
export DATABASE_URL=postgresql+psycopg://kotonoha:ваш_пароль@127.0.0.1:5432/kotonoha
alembic upgrade head
python -m scripts.seed
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

В Windows PowerShell используйте `py -3.12`, `.venv\Scripts\Activate.ps1` и `$env:DATABASE_URL = "…"`. На отдельном порту задайте `API_PROXY` перед запуском Vite.

Frontend, во втором терминале:

```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

| Переменная | Назначение |
| --- | --- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Роль, пароль и база. Значения по умолчанию предназначены для локального запуска |
| `DB_HOST`, `DB_PORT` | Адрес БД для нативного Backend. В Compose внутри сети используется `db:5432`, а `DB_PORT` меняет опубликованный порт |
| `DATABASE_URL` | Полное переопределение строки подключения Backend |
| `FRONTEND_PORT`, `BACKEND_PORT` | Опубликованные порты Compose |
| `APP_ORIGINS`, `COOKIE_SECURE` | Допустимые origin через запятую и параметр Secure cookie при HTTPS |
| `API_PROXY` | Цель прокси при работе через Vite |
| `FRONTEND_URL`, `BACKEND_URL`, `PLAYWRIGHT_CHROME`, `SCREENSHOTS` | Адреса тестовой системы, путь к установленному Chromium/Chrome, запись снимков при значении 1 |

## API и CSV

[OpenAPI JSON](http://localhost:8000/openapi.json) и [Swagger](http://localhost:8000/docs) доступны после запуска. Синтаксис фильтров и схемы форм показаны в Swagger. Сессия передаётся через HttpOnly cookie. Ответ для оценки тренировки вычисляется на сервере.

Обязательные колонки UTF-8 CSV — `spelling,reading,translation`. Дополнительные поля — `level,pos,notes,favorite,tags,collections`. Пишите несколько тегов и коллекций через `|`. Импорт принимает экспорт KOTONOHA, пропускает дубликаты и сообщает номер строки при ошибке.

## Тесты и GitVerse

```sh
cd backend
ruff check .
ruff format --check .
pytest -q
KOTONOHA_INTEGRATION=1 pytest -q
```

Переменная включает интеграционные тесты на подготовленной тестовой PostgreSQL. Укажите её через `DATABASE_URL`. Фикстуры создают временные тестовые аккаунты. В каталоге `frontend`:

```sh
npm run lint
npm run format:check
npm run typecheck
npm run test
npm run build
npx playwright install chromium
npm run e2e
```

Для Playwright необходим запущенный стек. На macOS можно использовать установленный Google Chrome. При `SCREENSHOTS=1` Playwright пишет 15 снимков в `docs/screenshots/`. Перед записью карточек сценарий реально регистрирует пользователя и выполняет тренировки.

Workflow GitVerse использует облачный раннер для статических проверок и выделенный self-hosted Linux x64 с Docker для Compose и E2E. Этот сценарий предназначен для GitVerse и не запускается автоматически на GitHub.

## Данные и ограничения

Подробная атрибуция, лицензии и сборка выборки приведены в [data/SOURCES.md](data/SOURCES.md). Границы JLPT приблизительны. Связи кандзи с чтением сегмента заданы для ограниченного набора. Примеры Tatoeba в стартовом наборе имеют английские переводы, русские глоссы доступны для всех 285 слов. В некоторых записях кандзи определения приведены на английском.

Для учебного проекта предусмотрен локальный запуск. Аккаунты восстанавливаются через резервную копию PostgreSQL. Самостоятельного сброса пароля по почте и озвучивания пока нет. Перспективы: расширить контекстную разметку и добавить русскоязычные пары предложений с подходящей лицензией.

![Главная страница KOTONOHA](docs/screenshots/03-dashboard.png)
