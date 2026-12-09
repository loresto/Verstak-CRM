<div align="center">

# Верстак

**CRM для автосервиса: записи, заказ-наряды, касса, зарплата, склад, документы и MAX-бот — на одном компьютере сервиса.**

[![Лицензия: MIT](https://img.shields.io/badge/лицензия-MIT-5b5bd6?style=flat-square)](LICENSE)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React 19](https://img.shields.io/badge/React-19-087ea4?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![SQLite](https://img.shields.io/badge/SQLite-better--sqlite3-003b57?style=flat-square&logo=sqlite&logoColor=white)](https://github.com/WiseLibs/better-sqlite3)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org)

</div>

<p align="center">
  <img src="docs/screenshots/01-obzor.png" width="370" alt="Экран «Обзор»: записи на сегодня, выручка и загрузка мастеров">
  <img src="docs/screenshots/03-naryad.png" width="370" alt="Экран «Заказ-наряд»: этапы приёмки, согласование работ, оплата и закрытие">
</p>
<p align="center">
  <sub><b>Обзор</b> — весь день сервиса на одном экране &nbsp;·&nbsp; <b>Заказ-наряд</b> — этапы от приёмки до закрытия</sub>
</p>

CRM для автосервиса: рабочий инструмент администратора и мастера — записи на приём,
заказ-наряды, отметки выполненных работ, касса, зарплата, склад, документы по ГОСТ
и MAX-бот с ИИ-ассистентом. Работает на одном компьютере сервиса и открывается
с телефонов мастеров в той же локальной сети.

---

## 🧭 Содержание

- [Возможности](#-возможности)
- [Интерфейс](#-интерфейс)
- [Примеры документов](#-примеры-документов)
- [Стек](#-стек)
- [Быстрый старт](#-быстрый-старт)
- [Демо на GitHub Pages](#-демо-на-github-pages)
- [Переменные окружения](#-переменные-окружения)
- [Структура репозитория](#-структура-репозитория)
- [Участие в разработке](#-участие-в-разработке)
- [Лицензия](#-лицензия)

---

## 🚀 Возможности

- **Приём и записи** — календарь по постам и мастерам, свободные окна, лист ожидания,
  онлайн-запись клиентом (`/book`) и подтверждение записи.
- **Заказ-наряды** — работы и запчасти, скидки, фотографии, диагностика, согласование
  дополнительных работ с клиентом, статусы от «Новый» до «Закрыт».
- **Работа мастеров** — отметки по пунктам наряда, план смены, загрузка постов.
- **Деньги** — касса и частичные оплаты, долги, прибыль, зарплата мастеров по проценту
  и расчётные листки.
- **Документы** — акт, счёт, УПД (ТОРГ-12, альбомная), договор; PDF через pdfmake,
  QR на оплату по СБП, печать на принтер сервиса через локальный агент.
- **Клиенты** — карточка с историей визитов, автомобили, избранное, личный кабинет
  по секретной ссылке `/my/<токен>`.
- **MAX-бот** — запись и перенос, напоминания, рассылки, сводки админу, ответы с ИИ.
- **Служебное** — резервные копии базы, журнал действий, роли admin/manager/master.

---

## 🖼 Интерфейс

Экраны сняты на демо-данных из `npm run db:seed`.

**Заказ-наряды** — список с фильтрами по статусам, готовностью и оплатой.

<p align="center">
  <img src="docs/screenshots/02-naryady.png" width="760" alt="Список заказ-нарядов с фильтрами по статусам">
</p>

**Карточка наряда** — этапы: приёмка, согласование доп. работ, оплата и закрытие.
Вверху степпер этапов, справа справка о клиенте, авто и деньгах, внизу — действие этапа.

<p align="center">
  <img src="docs/screenshots/03-naryad.png" width="370" alt="Наряд, этап «Приёмка»: чек-лист, повреждения, фото и диагностика">
  <img src="docs/screenshots/03a-naryad-soglasovanie.png" width="370" alt="Наряд, этап «Согласование»: решения клиента по позициям">
</p>
<p align="center">
  <img src="docs/screenshots/03b-naryad-oplata.png" width="370" alt="Наряд, этап «Оплата»: суммы и приём оплаты">
  <img src="docs/screenshots/03c-naryad-zakrytie.png" width="370" alt="Наряд, этап «Закрытие»: сводка готовности и документы">
</p>

**Записи** — доска записей по статусам с перетаскиванием карточек.

<p align="center">
  <img src="docs/screenshots/04-zapisi.png" width="760" alt="Доска записей по статусам">
</p>

**Клиенты** — история визитов, автомобили, избранное и суммы оплат.

<p align="center">
  <img src="docs/screenshots/05-klienty.png" width="760" alt="Карточки клиентов с историей визитов">
</p>

**Выполнение работ** — отметки мастеров по пунктам наряда и прогресс.

<p align="center">
  <img src="docs/screenshots/06-raboty.png" width="760" alt="Экран выполнения работ мастерами">
</p>

**Зарплата** — процент мастера, расчётные листки и история начислений.

<p align="center">
  <img src="docs/screenshots/07-zarplata.png" width="760" alt="Экран зарплаты мастеров">
</p>

---

## 🧾 Примеры документов

PDF-файлы, собранные самой CRM из демо-наряда №2026-0006 (Павел Никитин, Ford Focus).
Откройте файл — GitHub покажет его прямо в браузере.

| Документ | Файл |
| --- | --- |
| Акт выполненных работ | [01-akt.pdf](docs/examples/01-akt.pdf) |
| Счёт на оплату | [02-schet.pdf](docs/examples/02-schet.pdf) |
| Договор-заказ | [03-dogovor.pdf](docs/examples/03-dogovor.pdf) |
| УПД (ТОРГ-12, альбомная) | [04-upd.pdf](docs/examples/04-upd.pdf) |
| Гарантийный талон | [05-garantiya.pdf](docs/examples/05-garantiya.pdf) |
| Дефектная ведомость | [06-defektnaya-vedomost.pdf](docs/examples/06-defektnaya-vedomost.pdf) |

---

## 🧱 Стек

Next.js 15 (App Router, server actions) · React 19 · better-sqlite3 · Tailwind CSS 4 ·
Radix UI (диалоги, меню) · pdfmake · Node 22+

---

## ⚡ Быстрый старт

```bash
npm install
npm run db:push     # схема из db/migrations
npm run db:seed     # демо-данные: 5 клиентов, 4 наряда, услуги и запчасти
npm run dev         # http://localhost:3100
```

Демо-вход: `admin` / `admin` (мастера — `ivan` / `ivan`, `sergey` / `sergey`).
Перед любым публичным запуском смените пароли в разделе «Настройки».

<details>
<summary><b>Все команды и работа с миграциями</b></summary>

| Команда | Что делает |
| --- | --- |
| `npm run dev` | dev-сервер на `:3100`, доступен в локальной сети |
| `npm run build` / `npm start` | прод-сборка и её запуск на `:3100` |
| `npm run db:push` | применить новые миграции из `db/migrations` по порядку |
| `npm run db:seed` | демо-данные для первого запуска |
| `npm run print-agent` | агент печати на компьютере с принтером |
| `npm run bot` | MAX-бот через long polling |

Миграции — только новым файлом `db/migrations/NNNN_*.sql`; применяются один раз и записываются
в служебную таблицу. База `data/crm3.db` при миграции копируется в `data/backups`.
</details>

---

## 🖥 Демо на GitHub Pages

В репозитории есть статическая демо-версия: лендинг и интерактивная карточка наряда
на вымышленных данных. Сервер и база не нужны, этапы и суммы считаются в браузере.

- **Сайт из папки `docs/`:** `docs/index.html` — лендинг, `docs/demo.html` — демо наряда.
- **Публикация:** workflow `.github/workflows/pages.yml` собирает артефакт из `docs/`
  при каждом пуше в `main` (только если менялась `docs/`).

Как включить (один раз, у владельца репозитория):

1. Откройте **Settings → Pages**.
2. В поле **Source** выберите **GitHub Actions** (не «Deploy from a branch»).
3. Запустите workflow: вкладка **Actions → Pages → Run workflow** или сделайте пуш в `docs/`.

Адрес после публикации: `https://loresto.github.io/Verstak-CRM/`
(демо — `https://loresto.github.io/Verstak-CRM/demo.html`).

Посмотреть локально: `npx serve docs` и открыть `http://localhost:3000/`.
Основное приложение при этом не меняется — это отдельная статика.

---

## 🔧 Переменные окружения

Все настройки необязательны: CRM запускается на локальной SQLite без единой переменной.
Токен бота и параметры печати можно задать и в разделе «Настройки».

<details>
<summary><b>Список переменных и значения по умолчанию</b></summary>

| Переменная | Зачем |
| --- | --- |
| `CRM_DB` | путь к файлу базы (по умолчанию `data/crm3.db`) |
| `CRM_HTTPS` | включает HTTPS-режим за прокси (защищённые cookie) |
| `MAX_BOT_TOKEN` | токен MAX-бота для `npm run bot` и вебхука |
| `MAX_WEBHOOK_SECRET` | секрет вебхука `/api/bot/webhook`; без него вебхук отвечает 503 |
| `AI_API_KEY` | ключ OpenAI-совместимого API для ИИ-ассистента |
| `AI_BASE_URL` | адрес API ИИ (по умолчанию — OpenAI) |
| `AI_MODEL` | модель ИИ для ассистента и ответов бота |
| `PRINT_PRINTER` | имя принтера для агента печати |
| `PRINT_POLL_MS` | интервал опроса очереди печати, мс |

Секреты не храните в репозитории: используйте окружение или настройки приложения.
</details>

---

## 🗂 Структура репозитория

Коротко: `app/` — маршруты и server actions, `components/` — интерфейс, `lib/` — логика и БД,
`db/migrations/` — схема, `bot/` и `print-agent/` — фоновые процессы.

Полная карта каталогов, назначение модулей и порядок миграций — в
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## 🤝 Участие в разработке

Правила сборки, проверок и оформления изменений — в [CONTRIBUTING.md](CONTRIBUTING.md).
Кодекс поведения — [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

---

## 📄 Лицензия

MIT — см. файл [LICENSE](LICENSE). Используйте, изменяйте и распространяйте свободно, сохраняя уведомление об авторских правах.
