# Axiom — MVP

Адаптивная учебная платформа с моделью знаний. Первый предмет — математика.
MVP построен на новой структуре «Предмет → Тема → Понятие → Группа навыков → Навык».
Прототип v1 сохранён отдельно в папке [`prototype/`](prototype/) и остаётся демо.

- Рамки MVP, правила оценки и повторений: [`docs/mvp-scope.md`](docs/mvp-scope.md)
- План работ и разметка навыков: [`docs/mvp-plan.md`](docs/mvp-plan.md)

## Что уже работает

- Аккаунты: регистрация, вход, выход, смена пароля, экспорт данных в JSON, удаление аккаунта.
- Структура знаний: 13 тем, 34 навыка, 84 проверенных задания по математике; свои предметы,
  темы, понятия, группы навыков и навыки можно создавать и менять.
- Два типа заданий: выбор одного варианта и короткий ответ (число или текст). Проверка ответа
  детерминированная, без ИИ. Свои задания сохраняются как непроверенные и видны только автору.
- История попыток: ответ, время, признак подсказки, просмотр решения, уверенность ученика.
- Базовая оценка навыка (модель `mastery-baseline-v1`): мастерство, масса доказательств,
  достаточность данных, неопределённость, состояния навыка. Оценка пересчитывается из истории.
- Повторения по простым правилам: интервалы 1, 3, 7, 14, 30, 60 дней.
- Рекомендации: отдельно выбор навыка и выбор действия, объяснение (кратко, подробно,
  технически). Можно принять или отложить навык до завтра.
- Планировщик: повторения на сегодня, рекомендации, цели.
- Аналитика: наблюдаемые результаты, расчётные оценки, охват навыков, темы, история попыток.
- Интерфейс на русском, английском и казахском. Язык интерфейса и язык материалов —
  разные настройки. Встроенные материалы на русском языке.

## Стек

- Backend: Python 3.12, FastAPI, Pydantic, SQLAlchemy 2, Alembic. Модульный монолит, логика
  в `backend/app/domain/`.
- База: SQLite для разработки, PostgreSQL для продукта (адрес в `AXIOM_DATABASE_URL`).
- Frontend: React 19, TypeScript, Vite. Дизайн-система перенесена из прототипа (CSS).
- Тесты: pytest + httpx TestClient. Автопроверка: GitHub Actions.

## Структура

```
backend/            API, модели, доменная логика, миграции, тесты
  app/core/         настройки, база, безопасность, время
  app/domain/       валидаторы, оценка мастерства, рекомендации, планировщик, аналитика
  app/routers/      HTTP-маршруты по разделам
  app/services/     запись попыток, доступ к заданиям, сиды
  app/content/      math.json — дерево навыков и 84 задания
  scripts/          build_math_content.py — сборка math.json из прототипа
  alembic/          миграции
  tests/            тесты приёмки и API
frontend/           React + TypeScript + Vite
prototype/          прототип v1 (демо, не тронут)
docs/               рамки MVP и план
```

## Быстрый старт (разработка)

Backend (порт 8000):

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --reload --port 8000
```

При первом запуске база создаётся и заполняется автоматически (`AXIOM_AUTO_CREATE=1`):
встроенная математика и демо-профиль.

Frontend (порт 3001, запросы `/api` идут на 8000):

```bash
cd frontend
npm install
npm run dev
```

Открой `http://localhost:3001`.

**Демо-профиль:** `demo@axiom.app` / `axiom123` (кнопка «Открыть демо-профиль» на странице входа).
В демо-профиле есть история ответов и примеры всех состояний навыка.

## Настройки окружения

| Переменная | По умолчанию | Значение |
|---|---|---|
| `AXIOM_DATABASE_URL` | `sqlite:///./axiom_mvp.db` | Адрес базы. Для PostgreSQL: `postgresql+psycopg://user:pass@host/db` (нужен пакет `psycopg[binary]`). |
| `AXIOM_AUTO_CREATE` | `1` | Создавать таблицы при старте (`create_all`). Для продукта: `0` и миграции Alembic. |
| `AXIOM_SEED_DEMO` | `1` | Создавать демо-профиль. Для продукта: `0`. |
| `AXIOM_SEED_ON_START` | `0` | Заполнять встроенный контент при старте, даже если `AXIOM_AUTO_CREATE=0`. |
| `AXIOM_COMMUNITY_URL` | пусто | Внешняя ссылка для раздела «Сообщество» в настройках. |
| `AXIOM_CORS_ORIGINS` | `*` | Список источников через запятую. |
| `AXIOM_TOKEN_TTL_DAYS` | `30` | Срок жизни токена сессии. |

## Тесты и сборка

```bash
cd backend && .venv/bin/python -m pytest -q
cd frontend && npm run build
```

Тесты покрывают 13 пунктов приёмки из раздела 20 документа-передачи: состояния навыка,
вес доказательств, повторения, пересчёт из истории, объяснимость рекомендаций, разделение
фактов и оценок, языки, валидаторы, права доступа, экспорт и удаление данных.

## Миграции и PostgreSQL

```bash
cd backend
AXIOM_DATABASE_URL=sqlite:///./axiom_mvp.db AXIOM_AUTO_CREATE=0 .venv/bin/alembic upgrade head
# затем запустить API с тем же AXIOM_DATABASE_URL=... и AXIOM_SEED_ON_START=1 (один раз)
```

Для PostgreSQL добавь драйвер: `.venv/bin/pip install "psycopg[binary]"`.

## Docker

```bash
docker build -t axiom-mvp .
docker run -p 8000:8000 -v axiom-data:/data axiom-mvp
```

Образ собирает фронтенд, применяет миграции и отдаёт приложение и API на порту 8000.

## API (кратко)

Все маршруты под `/api`, кроме `/api/health` и `/api/auth/*`, требуют заголовок
`Authorization: Bearer <токен>`.

| Группа | Маршруты |
|---|---|
| Здоровье | `GET /health` |
| Аккаунт | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| Настройки и данные | `PATCH /me/preferences`, `PATCH /me/profile`, `POST /me/password`, `GET /me/export`, `DELETE /me` |
| Знания | `GET /knowledge/tree`, `GET /knowledge/skills/{id}`, `GET /knowledge/relations`, `POST /knowledge/recalculate`; CRUD для своих `subjects`, `topics`, `concepts`, `skill-groups`, `skills` |
| Задания | `GET /questions`, `GET /questions/{id}`, `GET /questions/{id}/solution`, `POST /questions`, `PATCH /questions/{id}`, `DELETE /questions/{id}`, `GET /practice/queue` |
| Попытки | `POST /questions/{id}/attempts`, `GET /attempts` |
| Рекомендации и план | `GET /recommendations`, `POST /recommendations/feedback`, `GET /planner/today`, CRUD `/goals` |
| Аналитика | `GET /analytics/overview` |

## Границы MVP

Вне MVP остались: типы ошибок, гипотезы, слепые зоны, адаптивная сессия из прототипа,
библиотека файлов и загрузка PDF/DOCX, ИИ-функции, интеграции, Telegram, граф связей
в интерфейсе, публикация и мониторинг. Подсказки к заданиям: поле `hints_used` в попытке
поддерживается, но текстов подсказок в новом банке заданий пока нет; просмотр решения
работает через кнопку «Показать решение» и снижает вес доказательств.

Оценка мастерства — прозрачный расчёт по правилам, а не научно откалиброванная модель.
Она не является медицинской, психологической или официальной оценкой знаний.
