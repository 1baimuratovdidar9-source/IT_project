# Заметка для агента (Astra)

Короткая память между чатами. Читай этот файл в начале работы.

## Правила
- Отвечай по-русски, кратко и просто, активный залог.
- Рабочая ветка: `tailwind-redesign`. Коммить и пушь только то, что нужно живому сайту; коммиты — мелкие и по одному смыслу.
- Секреты не пиши в файлы, команды и ответы. Их задают в Render → Environment и в Freebuff → Secrets.
- Не удаляй старую Render Postgres и не меняй лишнее без просьбы.
- Сохраняй контент: 29 тем, 88 навыков, 52 связи, 226 вопросов; i18n ru/en/kk с одинаковыми ключами.

## Что это
Astra — учебная платформа по математике (backend FastAPI/SQLAlchemy/Alembic, frontend React/Vite/Tailwind/Vitest).
- Live: https://astra-eo3x.onrender.com, проверка: `/api/health`.
- Render service id: `srv-dco2vmmc6qcc73etnl80`.
- База — Neon. Render читает `ASTRA_DATABASE_URL` и `ASTRA_DATABASE_URL2`.
- Почта — Brevo HTTPS API (SMTP — запасной путь).
- Сессия — httpOnly cookie `astra_session` (+ Bearer для тестов/API).
- Демо-профиль в production выключен (`ASTRA_SEED_DEMO=0`). Демо: `demo@astra.app` / `astra123` (только для dev/тестов).

## Проверки
- Backend: `cd backend && pytest` (нужно очистить env `ASTRA_TRUSTED_PROXY_HOPS`, `ASTRA_SMTP_*`, `ASTRA_EMAIL_FROM`).
- Frontend: `cd frontend && npm run build && npx eslint src && npx vitest run`.
- Ожидается: ESLint 0 ошибок и 0 предупреждений, 21 тест проходит.

## Что уже сделано (аудит закрыт)
- Безопасность: cookie-auth, CSRF, Secure cookie, валидация настроек, RateLimiter, Docker non-root, 500 с request_id.
- Производительность: N+1 в `public.overview`, `account.export`, `search.py`; составные индексы (миграция `e28fa70e9ff1`); авто-пересчёт мастерства при смене `MODEL_VERSION`.
- Структура: роутеры `knowledge/` и `integrations/` разбиты на пакеты; `common.py`.
- Frontend: `GraphPage` → `useGraphState`, панели; `KnowledgePage` → `useKnowledgePage`, `SkillDetailPanel`, `SkillRow`, `NodeModal`; `Theory.tsx` → `theory/useTheory.ts`, `TheoryBody`, `TheoryCardView`, `TheoryEditor`, `theory/types.ts`.
- Тесты: Vitest + Testing Library (21 тест, включая глубокие для `KnowledgePage` и `AuthPage`), ESLint flat config.
- Версии 1.6 и 1.7 выполнены: слепые зоны, подсказки, полировка, почта/сброс пароля (Brevo), графики на сервере, входная диагностика.

## Что дальше (не начато)
- Версия 2.0 из `docs/roadmap-v1.6-plus.md`: кабинет учителя/родителя (роли), поиск по библиотеке и PDF/DOCX, ИИ-генерация заданий с проверкой, новые типы заданий и информатика, мобильная версия и доступность.
- Опционально: обновить `docs/mvp-v1.7-plan.md` — в нём устарела строка «почта на живом SMTP не проверялась» (проверено через Brevo).

## Полезные файлы
- `docs/roadmap-v1.6-plus.md`, `docs/mvp-v1.7-plan.md`, `docs/deploy-runbook.md`.
- `render.yaml`, `backend/app/config.py`, `backend/alembic/versions/`.
- `frontend/src/knowledge/`, `frontend/src/theory/`, `frontend/src/graph/`.

## Протокол эффективности (выполнять постоянно)

Полный текст: [docs/agent-efficiency-protocol.md](docs/agent-efficiency-protocol.md).
