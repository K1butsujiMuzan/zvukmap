<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Локальный запуск

Установите зависимости командой `npm ci`. Для нового окружения скопируйте `.env.example` в `.env`, задайте пароль PostgreSQL и подставьте его в `DATABASE_URL` с URL-кодированием при необходимости. При повторном запуске используйте учётные данные существующего тома. Сгенерируйте `BETTER_AUTH_SECRET` командой `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` и сохраните его в `.env`.

```text
docker compose up -d --wait postgres
npm run db:deploy
npm run db:status
npm run db:generate
npm run start:dev
```

С настройками из шаблона `GET http://127.0.0.1:5000/api/health` возвращает `200` и `{ "status": "ok" }`. Swagger открывается по `http://127.0.0.1:5000/api/docs`. Запросы авторизации и требования к cookies описаны в [API.md](docs/API.md).

## Импорт географии

Выполняйте команды из каталога backend. Проверьте, что `DATABASE_URL` указывает на нужную локальную БД, и примените миграции по инструкции локального запуска.

```text
npm run db:generate
npm run build
npm run import:geography -- --dry-run
npm run import:geography
```

CLI читает три файла из `data/geography` и подключается к PostgreSQL с настройками `DATABASE_URL`. Dry-run строит прогноз в транзакции только для чтения. Пишущая команда загружает страны, регионы и города одной транзакцией с сессионной блокировкой. Если БД уже занята другим пишущим импортом, команда завершится с ненулевым кодом. После прерывания запустите команду повторно.

Отчёт выводится в stdout в формате JSON. Он содержит число исходных, принятых, созданных, обновлённых, неизменённых и пропущенных записей по типам, покрытие России, Беларуси и Казахстана, коды стран без подтверждённого родителя и список причин по записям. `index` обозначает позицию записи в соответствующем исходном массиве, начиная с нуля. Для машинного чтения используйте `npm run --silent import:geography`.

Правила сопоставления, подтверждённое соответствие `SSD` → `SDS` и список оставшихся кодов описаны в документации источников. Публичное использование данных требует подтверждения их происхождения и лицензий. [DATA_SOURCES.md](docs/DATA_SOURCES.md#4-geographic-data)

## Клиент MusicBrainz

Клиент для будущего CLI находится в `src/integrations/musicbrainz/client.ts`. При создании передайте User-Agent в формате `MusicMap/0.0.1 (contact@example.org)` с действующим публичным email или URL для связи. Таймаут одной попытки по умолчанию 10 секунд, разрешены два повтора. Все экземпляры делят лимит процесса. Параметр `signal` отменяет запрос и ожидание. Для страниц он передаётся в параметрах пагинации, для карточки и территории — вторым аргументом.

Для ручной проверки выполните `npm run build` и следующую команду PowerShell, подставив действующий контакт.

```powershell
$env:MUSICBRAINZ_USER_AGENT = 'MusicMap/0.0.1 (contact@example.org)'
@'
import { MusicBrainzClient } from './dist/integrations/musicbrainz/client.js';
const client = new MusicBrainzClient({
  userAgent: process.env.MUSICBRAINZ_USER_AGENT,
  maxRetries: 0,
});
const { total, items, nextOffset } = await client.searchArtistsByCountry('RU', { limit: 5 });
console.log({ total, received: items.length, nextOffset });
'@ | node --input-type=module
```

Ожидается до пяти записей и следующее смещение для доступной страницы. Поля, ограничения и результаты живой проверки описаны в [DATA_SOURCES.md](docs/DATA_SOURCES.md#5-musicbrainz).

## Проверки

```text
npm run typecheck
npm run build
npm run lint
npm test
```

Для E2E один раз создайте отдельную базу в локальном Compose.

```sh
docker compose exec -T postgres sh -c 'createdb -U "$POSTGRES_USER" music_map_e2e'
```

Задайте `E2E_DATABASE_URL` в `.env` или в окружении. Для того же контейнера используйте учётные данные `DATABASE_URL` и замените имя базы в URL на `music_map_e2e`. `npm run test:e2e` применяет имеющиеся миграции к тестовой БД и запускает HTTP-приложение с реальными настройками bootstrap. Каждый запуск создаёт тестового пользователя с уникальным адресом в выделенной БД.

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

Модуль Observe в текущем HTTP-bootstrap не подключён.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).

## Потоковый импорт MusicBrainz

Из backend после установки зависимостей выполнить `npm run build`. Для архивов нужен системный tar.exe с XZ на Windows или bsdtar из libarchive-tools на Ubuntu. Импорт и отчёт используют DATABASE_URL с применёнными миграциями. Проверить целевую БД до записи. Для анализа БД не нужна.

Команды одинаковы в PowerShell и Linux. При запрете npm.ps1 в PowerShell используйте npm.cmd. Каждая строка ниже — отдельная команда.

```sh
npm run mb -- analyze --limit 50
npm run mb -- analyze --area --limit 10
npm run mb -- analyze --area --file data/musicbrainz/dumps/mbdump/area --limit 10
npm run import:geography -- --dry-run
npm run import:geography
npm run mb -- import --limit 30 --batch 30
npm run mb -- import --countries RU --limit 20
npm run mb -- import --countries RU,KZ --limit 20
npm run mb -- import --file data/musicbrainz/dumps/mbdump/artist --timestamp 2026-12-12T01:31:52.589730Z --limit 20
npm run mb -- report 16
npm run mb -- resume 16
```

Подставить выведенный runId вместо 16. Для resume подходит только PAUSED или оставшийся после сбоя RUNNING. Ctrl+C останавливает чтение. При потере соединения запустить resume отдельно. Сохраните оба исходных файла по тем же путям. Area по умолчанию читается из `data/musicbrainz/dumps/area.tar.xz`. Путь можно задать через `--area-file`. Для архива Artist используйте архив Area с теми же номерами схемы и репликации. Для распакованного Artist допустим распакованный Area из совместимого снимка. Возобновление сравнивает SHA-256 обоих входов. Версии обработки 1 и 2 доступны через `report`. Для обработки их записей с географией создайте новый запуск. Для распакованного Artist укажите реальное время снимка UTC. В архиве оно читается автоматически. Оба режима заново вычисляют SHA-256 и дочитывают поток до последней зафиксированной строки. Проверяйте хеш скачанного архива по SHA256SUMS поставщика до работы.

analyze читает первые N строк (по умолчанию 100). Для Artist отчёт содержит распределение типов, географии и результатов отбора. import требует --limit или --all. Лимит считает входные строки за вычетом отфильтрованных стран, включая повторы и проблемы. Число вставок может быть меньше. Фильтр использует country или единственный код ISO 3166-1 основной area. Это предварительный отбор. Порция по умолчанию 50 строк, допустимо 1–500, также сбрасывается при достижении 8 МиБ. Строки свыше 16 МиБ регистрируются как проблемы. Отчёт группирует проблемы по кодам. `withGeography` и `withoutGeography` считают входные записи исполнителей, прошедшие отбор, проверку идентичности и давности. `mapped` считает записи, для которых сопоставлена хотя бы одна связь. `countries`, `regions` и `cities` считают строки с совпадением соответствующего уровня. Одна строка может попасть в несколько уровней. Счётчики проблем относятся к отдельным полям. `indexMs` измеряет построение индекса Area, `importMs` включает чтение Artist, отбор и запись порций, `ms` охватывает весь запуск, `maxRssKiB` измеряет процесс Node.js.

### Обогащение MusicBrainz Artist

Из корня backend после миграций и базового импорта. Используются DATABASE_URL и тот же `data/musicbrainz/dumps/artist.tar.xz`. Area не нужен. Для жанров в поставку включить `resources/musicbrainz-genres.json`. У базового импорта и обогащения общая блокировка записи. Дождитесь завершения базового импорта.

```sh
npm run build
npm run mb -- enrich --limit 80 --batch 20
npm run mb -- enrich --countries RU,US --limit 50 --batch 25
```

Это ограниченная запись в БД. Лимит считает строки после фильтра стран, включая отсутствующие в каталоге и ошибки. Без фильтра проход глобальный. Пакет по умолчанию 50, допустимо 1–500 строк, досрочная запись при достижении 8 МиБ. Для проверки с жанрами только при соблюдении [условий использования](docs/DATA_SOURCES.md#обогащение-artist-и-лицензии) выполните `npm run mb -- enrich --limit 80 --batch 20 --genres`.

CLI печатает runId после проверки файла. Ctrl+C или SIGTERM приостанавливает начатый проход. Замените 3 своим runId.

```sh
npm run mb -- enrich-report 3
npm run mb -- enrich-resume 3
```

Возобновление PAUSED или прерванного RUNNING сохраняет исходные параметры, включая согласие на жанры. Проверяются SHA-256, версия правил и справочник. Архив перечитывается до курсора. COMPLETED с LIMIT завершён, для расширения выборки начните новый проход. При одинаковом каталоге повтор должен показать нули в полях *Inserted. Статистика withLinks, withGenres и withMembership считает строки с подтверждёнными фактами, включая уже сохранённые.

Массовый запуск вручную, выберите один вариант после проверки. Для некоммерческого использования с жанрами добавьте `--genres` к выбранной команде.

```sh
npm run mb -- enrich-all --countries RU --batch 250
npm run mb -- enrich-all --batch 250
```

Фильтр ограничивает исходных артистов. Для участия второй артист может быть из другой страны, но тоже должен быть в каталоге. При неполной базе глобальный проход создаст много записей NOT_LOCAL и MEMBER_NOT_LOCAL. После пополнения каталога запустите проход заново. Предыдущие факты автоматически не удаляются.

### Запуск на Selectel

Целевая конфигурация для проверки — Ubuntu 24.04 LTS, 4 выделенных vCPU AMD, 8 ГБ RAM, SSD 200 ГБ и PostgreSQL 17 в Docker Compose. Выполняйте команды из `backend/` с проверенным `DATABASE_URL`. Для обоих проходов используйте одну совместимую пару архивов и порцию 50. Сохраните `runId` из stderr каждого процесса. Запускайте глобальный проход после завершения российского с `COMPLETED/EOF`. Российский фильтр читает весь поток Artist, а глобальный проход читает его повторно. Повторные MBID используют существующие записи.

После согласования массового запуска выполните последовательно.

```sh
node --env-file-if-exists=.env dist/importer/musicbrainz/main.js import --countries RU --all --batch 50
node --env-file-if-exists=.env dist/importer/musicbrainz/main.js import --all --batch 50
```

Из второго терминала проверяйте `cursor.line`, `counters`, `state` и `stopCode`. После штатной остановки переднего процесса через Ctrl+C дождитесь выхода Node.js, проверьте `PAUSED/CANCELLED` и используйте прежний `runId`. Для фонового запуска отправляйте `kill -TERM <PID Node.js>`. При аварии дождитесь освобождения сессии PostgreSQL и проверьте отчёт перед попыткой `resume`.

```sh
read -r -p 'runId: ' run_id
node --env-file-if-exists=.env dist/importer/musicbrainz/main.js report "$run_id"
node --env-file-if-exists=.env dist/importer/musicbrainz/main.js resume "$run_id"
```

Перед массовым запуском выполните на Ubuntu следующие проверки в выделенной тестовой БД.

1. Проверьте Node.js (`node --version`, в TASK-010 использовалась `v24.24.0`), установите зависимости через `npm ci`, соберите CLI через `npm run build`. Установите `libarchive-tools`, проверьте `bsdtar --version` и совпадение обоих SHA-256 с `SHA256SUMS` снимка.
2. Проверьте чтение обоих архивов командами `npm run mb -- analyze --area --limit 10` и `npm run mb -- analyze --limit 10`. Проверьте `current_database()` через фактический `DATABASE_URL`, версию PostgreSQL, статус миграций и заполнение `geo_area`. Для тестовых записей используйте `music_map_e2e`.
3. Проведите ограниченные прогоны `npm run mb -- import --countries RU --limit 1000 --batch 50` и `npm run mb -- import --limit 10000 --batch 50`. Во время одного прогона остановите прямой процесс Node.js сигналом INT или TERM после появления ненулевого `cursor.line`. Проверьте `report`, продолжите тот же запуск и подтвердите `COMPLETED/LIMIT` и лимит `processed - filtered`.
4. Снимите пиковую память Node.js из вывода CLI, память и CPU контейнера из `docker stats`, свободное место и WAL до и во время теста. Замерьте задержки HTTP при одновременной нагрузке.

```sh
free -h
vmstat 5
df -h .
docker stats backend-db
docker compose exec -T postgres sh -c 'df -h "$PGDATA"; du -sh "$PGDATA"; du -sh "$PGDATA/pg_wal"'
```

Сверяйте тренд свободного места на томе PostgreSQL и на хосте, объём WAL, `MemAvailable`, активность swap и продвижение курсора. При устойчивом ухудшении остановите CLI штатным сигналом и проверьте причину перед возобновлением. Замеры и ориентиры ёмкости приведены в [отчёте TASK-010](docs/STATUS.md#task-010).

## Потоковый импорт Release Group (TASK-017A)

Выполнять из backend на Ubuntu с установленными зависимостями, bsdtar (libarchive-tools), настроенным DATABASE_URL и загруженными Artist. Архив по умолчанию — `data/musicbrainz/dumps/release-group.tar.xz`. Для другого пути передайте `--file /absolute/path/release-group.tar.xz`. До записи проверьте целевую БД, примените миграции и сверьте архив с SHA256SUMS выбранного снимка.

```bash
npm run db:generate
npm run build
npm run db:deploy
bsdtar --version

# Только анализ первых 100 строк
node --env-file-if-exists=.env dist/importer/musicbrainz/main.js release-group-analyze --limit 100

# Ограниченный импорт, глобальный или с отбором по странам
node --env-file-if-exists=.env dist/importer/musicbrainz/main.js release-group --limit 100 --batch 50
node --env-file-if-exists=.env dist/importer/musicbrainz/main.js release-group --countries RU,DE --limit 100 --batch 50
```

Полный проход запускается отдельно. Чтобы не зависеть от SSH, запустите в сохраняемой сессии терминала, например tmux. Для полного прохода по странам добавьте `--countries RU,DE`.

```bash
node --env-file-if-exists=.env dist/importer/musicbrainz/main.js release-group-all --batch 500
```

CLI печатает runId в stderr. Для остановки используйте Ctrl+C или SIGTERM. Подставьте фактический ID вместо 42.

```bash
node --env-file-if-exists=.env dist/importer/musicbrainz/main.js release-group-report 42
node --env-file-if-exists=.env dist/importer/musicbrainz/main.js release-group-resume 42
```

Возобновляются PAUSED и прерванные RUNNING после освобождения блокировки. SHA-256 вычисляется по всему входу даже при ограничении. XZ читается заново до подтверждённой строки. Завершённый ограниченный запуск не продолжается как полный. Новый запуск безопасно повторяет обработанные группы по MBID.

Порция 1–500 строк (по умолчанию 500), сброс также при достижении 8 МиБ, одна строка до 16 МиБ. Для обычного JSONL при записи укажите `--timestamp` в UTC ISO 8601 из снимка. При импорте limit ограничивает отобранные строки, включая повторы. При редких совпадениях возможен проход до конца файла. processed = selected + invalid + withoutLocalArtists + countryFiltered. selected = inserted + updated + repeated. Счётчики кредитов и годовых ошибок независимы от количества групп. issues показывает число записанных диагностик, точные количества пропусков находятся в counters. [Политика отбора](docs/DATA_SOURCES.md#release-group-task-017a).

## Потоковый импорт Recording (TASK-017B)

Из backend после `npm run build`. Требуются tar.exe на Windows или bsdtar на Ubuntu, для записи — DATABASE_URL с действующей схемой и импортированными Artist. Сверьте официальный архив с SHA256SUMS выбранного снимка. По умолчанию используется `data/musicbrainz/dumps/recording.tar.xz`. Для другого пути укажите `--file`. При записи из JSONL укажите также `--timestamp` в UTC ISO 8601 из снимка.

```bash
npm run mb -- recording-analyze --limit 100
npm run mb -- recording --limit 100 --max-lines 1000 --batch 25
npm run mb -- recording --countries RU,BY,KZ --limit 100 --max-lines 1000
npm run mb -- recording-report 42
npm run mb -- recording-resume 42
```

Анализ без limit читает весь файл без записи в БД. При импорте limit ограничивает отобранные строки, включая повторы. max-lines ограничивает число обработанных исходных строк с начала запуска, включая пропуски и предыдущие порции до resume. Без него поиск редких совпадений может пройти весь архив. SHA-256 всегда требует чтения всего входного файла. Размер порции от 1 до 500, по умолчанию 500.

После согласования массового запуска доступны полный проход и проход с фильтром стран. Для автономного запуска используйте Node.js из каталога backend.

```bash
node --env-file-if-exists=.env dist/importer/musicbrainz/main.js recording-all --batch 500
node --env-file-if-exists=.env dist/importer/musicbrainz/main.js recording-all --countries RU,BY,KZ --batch 500
```

SIGINT или SIGTERM во время обработки приостанавливает запуск. Используйте ID из stderr для report и resume. Для XZ повторно читается начало потока до курсора. COMPLETED означает выполнение заданной работы. MAX_LINES и LIMIT завершают запуск без утверждения о полном проходе. Для других ограничений начните новый идемпотентный запуск. EOF относится только к конкретному входному файлу.

`processed = selected + invalid + video + withoutLocalArtists + countryFiltered`. `selected = inserted + updated + repeated`. Изменение набора кредитов или ISRC также считается обновлением. В порции на один MBID приходится максимум одна вставка или одно обновление, остальные выбранные строки учитываются в repeated. conflicts считает расхождения по полям. counters.issues показывает число сохранённых примеров, report группирует их по кодам.

## Потоковый импорт Release и трек-листов (TASK-017C)

Порядок первичного наполнения после Artist — Release Group → самостоятельный Recording → Release. Для первого прогона используйте тот же снимок и ограниченную выборку. Команды выполняются из backend после сборки. Путь по умолчанию — `data/musicbrainz/dumps/release.tar.xz`. Для другого пути добавьте `--file /absolute/path/release.tar.xz`. Для JSONL без метаданных при записи обязателен `--timestamp` в UTC.

```bash
npm run build
npm run mb -- release-analyze --limit 100
npm run mb -- release-analyze --limit 1000 --match
npm run mb -- release-analyze --limit 1000 --match --countries RU,BY,KZ
```

Анализ ограничивает исходные строки. Без БД selected означает структурно пригодные издания. С `--match` нужны DATABASE_URL и доступ для чтения. Анализ не моделирует появление новых связей от записи предыдущих порций. Каждая команда вычисляет SHA-256 **всего** входного файла до чтения строк. Ограниченный запуск не проверяет целостность хвоста XZ.

Для записи укажите через MB_PG_PATHS абсолютные доступные CLI пути **на файловых системах данных PostgreSQL и WAL**. На Linux разделитель `:`, на Windows `;`. При одном общем томе достаточно одного пути. Учитывайте отдельные tablespace и символьные ссылки. Для Docker используйте доступные пути соответствующих хостовых томов. Проверка диска архива или корня контейнера приложения не заменяет проверку диска PostgreSQL. Для удалённой БД без доступа к томам такой контроль непригоден.

Контрольный запуск Linux. Сначала определите реальные пути по конфигурации БД и монтированиям, сверьте их через df. Значения PG_VOLUME и WAL_VOLUME задаёт оператор. Для одного тома можно задать одинаковые пути.

```bash
export MB_PG_PATHS="${PG_VOLUME:?}:${WAL_VOLUME:?}"
export MB_RESERVE_GIB=30
df -h "$PG_VOLUME" "$WAL_VOLUME"
npm run mb -- release --limit 50 --max-lines 500 --batch 25
npm run mb -- release --countries RU,BY,KZ --limit 50 --max-lines 1000 --batch 25
npm run mb -- release-report 42
npm run mb -- release-resume 42
```

Замените 42 на runId из stderr. `--limit` ограничивает принятые издания, `--max-lines` учитывает пропуски и действует с начала запуска. LIMIT и MAX_LINES завершают запуск. Для другого предела создайте новый запуск. Время, пиковый RSS Node в КиБ и счётчики печатаются при завершении. На Linux оценка максимума памяти распаковщика из /proc выводится в stderr при наличии замеров.

Проверка statfs перед проходом и каждой порцией. По умолчанию резерв 30 ГиБ на каждом томе. При LOW_DISK_SPACE или DISK_CHECK_FAILED запуск переходит в PAUSED. Проверьте место и пути перед resume. Резерв не гарантирует завершения большой транзакции и не учитывает будущий WAL, нагрузку соседних процессов и квоты. SIGINT/SIGTERM позволяют остановиться на зафиксированной границе. После потери сессии проверьте отчёт RUNNING. Resume проверяет параметры и хеш, распаковывает с начала до курсора. Изменённый снимок требует нового запуска.

Строка длиннее 32 МиБ пропускается потоково. Она увеличивает `processed`, `invalid` и `oversize`. Первые пять oversized-записей за запуск, включая превышения лимитов вложенных фактов, получают диагностический пример. Для превышения лимита строки пример имеет код `RELEASE_LINE_TOO_LARGE` и содержит её физический номер. Ошибка распаковки по-прежнему останавливает запуск.

Только после отдельного согласования полного запуска выберите **один** режим. Страновой фильтр экономит запись, но всё равно читает XZ до конца. До решения измерьте свободное место, рост базы и WAL, время SHA-256 и скорость на одинаковом диапазоне. Для ограниченного прохода к release-all можно добавить `--max-lines 1000`.

```bash
npm run mb -- release-all --batch 100
npm run mb -- release-all --countries RU,BY,KZ --batch 100
```

Правила отбора и повторного прохода описаны в [DATA_SOURCES.md](docs/DATA_SOURCES.md).

### Возобновление Release №11 после TASK-017D

На Selectel оператор выполняет команды из каталога backend с проверенной ревизией TASK-017D, используя Node.js проекта, системный `bsdtar` и действующую конфигурацию `DATABASE_URL` для каталога. Убедитесь, что прошлый процесс завершён, и укажите фактические тома PostgreSQL и WAL. Для общего тома можно указать один путь в обеих переменных. Для этого исправления достаточно собрать CLI из новой ревизии.

```bash
set -euo pipefail
bsdtar --version
npm ci
npm run db:generate
npm run build

cli=dist/importer/musicbrainz/main.js
sha=498421f411f49f6408dc65a6a076fb760304c76fd4256772e05648462e1280de
report=$(node --env-file-if-exists=.env "$cli" release-report 11)
release_file=$(node -e '
  const { id, state, stopCode, params: p, counters: c } =
    JSON.parse(require("node:fs").readFileSync(0, "utf8"));
  if (id !== 11 || state !== "PAUSED" || stopCode !== "RELEASE_LINE_TOO_LARGE" ||
      p.sha256 !== process.argv[1] || p.batch !== 100 || p.countries.length !== 0 ||
      p.limit !== null || p.maxLines !== null ||
      c.processed !== 555720 || c.selected !== 544940 || c.inserted !== 535048 ||
      c.repeated !== 9892 || c.batches !== 5724 || c.oversize !== 0) {
    throw new Error("Run 11 differs from the original paused checkpoint");
  }
  console.log(p.file);
' "$sha" <<< "$report")
actual=$(sha256sum < "$release_file")
test "${actual%% *}" = "$sha"

export MB_PG_PATHS="${PG_VOLUME:?}:${WAL_VOLUME:?}"
export MB_RESERVE_GIB=30
df -h -- "$PG_VOLUME" "$WAL_VOLUME"
node --env-file-if-exists=.env "$cli" release-resume 11
node --env-file-if-exists=.env "$cli" release-report 11
```

Этот предварительный контроль предназначен для первой попытки возобновления. Resume использует сохранённый путь и параметры, заново проверяет SHA-256 и читает архив до строки 555 720. До конца этого чтения счётчики не растут. После обработки проблемной строки ожидается рост `oversize` и диагностический пример. После новой паузы проверьте свежий отчёт и причину остановки, затем возобновляйте тот же runId исправленным CLI. Старый CLI снова остановится на oversized-строке, в том числе при её повторном чтении из уже зафиксированного префикса.

## TASK-022C. Уточнение географии на Selectel

Инструкция для оператора. Команды не выполняются автоматически. Работать в отдельной собранной ревизии backend с тем же каталогом PostgreSQL и доступом к архивам. Не заменять dist и node_modules работающего процесса. Нужны проверенная резервная копия, запас места под WAL, Node проекта, bsdtar, PostgreSQL client и Bash. Пока идёт проверка, Release может работать. Оба пишущих CLI используют одну блокировку.

### 1. Перенос

В PowerShell из backend указать существующие SSH-алиас и абсолютный каталог backend сервера без пробелов. Передать только поставку B без .env. Если каталог назначения уже существует, проверить его содержимое и использовать новый путь вместо перезаписи.

```powershell
$Remote = Read-Host 'SSH user@host'
$Backend = Read-Host 'Absolute backend path'
$R = 'data/musicbrainz/dumps/geo-022'
ssh $Remote "mkdir '$Backend/$R'"
if ($LASTEXITCODE -ne 0) { throw 'Check destination' }
scp "$R/ne_10m_populated_places.dbf" "$R/r.dbf" "$R/admin1CodesASCII.txt" "$R/cities5000.txt" "$R/manifest.json" "${Remote}:$Backend/$R/"
```

### 2. Проверка перед паузой

На сервере из каталога backend в Bash. При другом расположении архивов заменить D. Для новой ревизии перед проверкой выполнить npm ci, npm run db:generate и npm run build. База должна содержать карту и базовый каталог. Убедиться, что .env и окружение указывают на нужный экземпляр. Для SQL использовать заранее настроенное подключение psql через PGSERVICE либо PGHOST, PGDATABASE, PGUSER и .pgpass. Проверить совпадение цели с CLI.

```bash
set -euo pipefail
D="$PWD/data/musicbrainz/dumps"
R="$PWD/data/musicbrainz/dumps/geo-022"
A="$D/artist.tar.xz"
B="$D/area.tar.xz"
M="$R/manifest.json"
nodecli=(node --env-file-if-exists=.env)
mb=("${nodecli[@]}" dist/importer/musicbrainz/main.js)
geo=("${nodecli[@]}" dist/importer/musicbrainz/geo-main.js)
inputs=(--artist "$A" --area "$B" --manifest "$M" --batch 500)
bsdtar --version
psql -X -v ON_ERROR_STOP=1 -c 'SELECT current_database(),inet_server_addr(),inet_server_port()'
sha256sum -c <<EOF
94e8b8cebbc0c2612fa79f74e24090e69ccec57a63bd59b5f31eaa3772d1cb3f  $A
09c277232d58067f2840f62ccb1d1de21afe7b549e8f3ad8da551044466c5340  $B
1f7a6c615da82255c0c15a8ee18dd9e1ed8ca1186de7fe257708172ab0a33455  $M
EOF
npm run mb:geo-audit -- --area "$B" --references "$R" --check "$M"
"${mb[@]}" release-report 11
```

Ожидаются 4 580 строк и checked=true. Перед записью снять исходные показатели по разделу 7. Сам geo-main читает два архива и манифест, проверяет их хеши, совместимость и все цели в БД. Оригинальные четыре справочника нужны только для независимой проверки B.

### 3. Корректная пауза Release №11

Если уже COMPLETED, пропустить остановку и последующий resume Release. При PAUSED проверить причину. Для RUNNING сверить PID процесса Node, команду, каталог и журнал с runId 11. При управлении супервизором исключить автоматический перезапуск. В исходном терминале допустим один Ctrl+C. Иначе в Bash отправить сигнал только подтверждённому PID Node, без массового завершения процессов.

```bash
ps -C node -o pid,etime,args | grep 'musicbrainz/main.js release'
read -rp 'Verified Node PID of Release 11: ' release_pid
[[ $release_pid =~ ^[1-9][0-9]*$ ]]
ps -p "$release_pid" -o pid,args
readlink "/proc/$release_pid/cwd"
# После ручной сверки
kill -INT "$release_pid"
while kill -0 "$release_pid" 2>/dev/null; do sleep 2; done
"${mb[@]}" release-report 11
```

Сохранить текущие processed и stopCode. Ожидается PAUSED/CANCELLED либо завершение EOF. При ином состоянии разобраться до записи. Не применять SIGKILL. Не использовать проверку старого checkpoint 555720 из инструкции TASK-017D.

### 4. Проверка 10 000 строк

```bash
"${geo[@]}" dry-run "${inputs[@]}" --limit 10000
```

Ожидаются id=null, COMPLETED/LIMIT и processed=10000. Проверить matchedArtists, groups.world, группы RU/BY/KZ, конфликты, свободное место и нагрузку. Для необязательного полного dry-run заменить --limit 10000 на --all. Режимы dry-run и report используют транзакции READ ONLY.

### 5. Отдельно согласованный пишущий пилот

```bash
"${geo[@]}" apply "${inputs[@]}" --limit 100
"${geo[@]}" dry-run "${inputs[@]}" --limit 100
```

Сохранить выведенный runId. Повтор должен показать ноль inserted и всех трёх переходов. Проверить SQL и HTTP ниже. LIMIT завершает пилот, продолжать его как полный запуск нельзя.

### 6. Массовое применение после согласования

При успешных проверках хешей, БД, ограниченного чтения и пилота, отсутствии неожиданных конфликтов, регрессий API и проблем с ресурсами можно сразу выполнить один полный пишущий проход с начала. Уже применённое пропускается. Без полного dry-run нет предварительной оценки числа изменений и затрат WAL. Следить за местом, нагрузкой, ошибками API и скоростью. У geo-main нет автоматической проверки дискового резерва Release.

```bash
umask 077
logs=$(mktemp -d "$HOME/geo-022.XXXXXX")
nohup "${geo[@]}" apply "${inputs[@]}" --all >"$logs/geo.log" 2>&1 </dev/null &
geo_pid=$!
echo "$geo_pid $logs"
tail -n 5 "$logs/geo.log"
# После появления runId в журнале
read -rp 'Geography runId: ' geo_id
"${geo[@]}" report "$geo_id"
```

Ждать COMPLETED/EOF. Состояние RUNNING само по себе не подтверждает наличие живого процесса. В новой сессии заново задать переменные из раздела 2 и восстановить logs, geo_id и PID по журналу и ps. При WRITER_BUSY выяснить, какой импорт удерживает блокировку.

### 7. SQL и HTTP до и после

```bash
psql -X -v ON_ERROR_STOP=1 <<'SQL'
BEGIN READ ONLY;
WITH facts AS (
 SELECT g.artist_id, a.kind, a.id, c.iso_alpha2 AS country,
        CASE a.kind WHEN 'CITY' THEN 3 WHEN 'REGION' THEN 2 ELSE 1 END AS lvl
 FROM artist_geo g JOIN geo_area a ON a.id=g.area_id
 JOIN geo_area c ON c.id=coalesce(a.country_id,a.id)
 WHERE g.kind IN ('ASSOCIATED_AREA','BIRTH','FORMATION','BASED_IN')
), best AS (SELECT artist_id,max(lvl) AS lvl FROM facts GROUP BY artist_id)
SELECT count(*) AS mapped,(SELECT count(*) FROM artist)-count(*) AS unmapped,
 count(*) FILTER(WHERE lvl=3) AS city,count(*) FILTER(WHERE lvl=2) AS region,
 count(*) FILTER(WHERE lvl=1) AS country FROM best;
SELECT coalesce(c.iso_alpha2,'WORLD') AS scope,a.kind,
 count(DISTINCT g.artist_id) AS artists,count(DISTINCT a.id) AS territories
FROM artist_geo g JOIN geo_area a ON a.id=g.area_id
JOIN geo_area c ON c.id=coalesce(a.country_id,a.id)
WHERE g.kind IN ('ASSOCIATED_AREA','BIRTH','FORMATION','BASED_IN')
GROUP BY GROUPING SETS ((a.kind),(c.iso_alpha2,a.kind))
HAVING grouping(c.iso_alpha2)=1 OR c.iso_alpha2 IN ('RU','BY','KZ')
ORDER BY 1,2;
COMMIT;
SQL
read -rp 'API base including /api without trailing slash: ' api
for pair in RUS:1159150703 BLR:1159145133 KAZ:1159147307; do
  country=${pair%:*}
  city=${pair#*:}
  curl -fsS "$api/map/artist-counts?kind=city&parentKind=country&parentId=$country" |
    node -e 'const r=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(r.items.find(x=>x.id===process.argv[1])??"no item")' "$city"
  curl -fsS "$api/artists?cityId=$city&limit=5"
  curl -fsS "$api/geography/areas/city/$city/passport"
done
```

Сравнивать одинаковые фильтры. Самара, Лида и Петропавловск могут отсутствовать в малом пилоте. Проверить также конкретный изменённый город из применённой порции. Карта исключает DEATH и DISSOLUTION. Падение числа прямых связей страны возможно при уточнении, проверить сохранение членства через родителей.

### 8. Остановка и продолжение

Для паузы географии сверить PID с журналом и ps. Перед возобновлением дождаться выхода старого процесса. Не запускать одновременно два пишущих CLI.

```bash
ps -p "$geo_pid" -o pid,args
# Только для сверенного живого процесса географии
kill -INT "$geo_pid"
while kill -0 "$geo_pid" 2>/dev/null; do sleep 2; done
"${geo[@]}" report "$geo_id"
# Только при PAUSED или после подтверждённой потери процесса RUNNING
nohup "${geo[@]}" resume "$geo_id" >>"$logs/geo.log" 2>&1 </dev/null &
geo_pid=$!
```

После завершения либо согласованной паузы географии вернуть Release. Указать прежние пути томов и резерв. В одной сессии Bash использовать сохранённые массивы команд. После повторной остановки Release применять тот же раздел 3 и resume 11.

```bash
"${mb[@]}" release-report 11
export MB_PG_PATHS="${PG_VOLUME:?}:${WAL_VOLUME:?}"
export MB_RESERVE_GIB=30
df -h -- "$PG_VOLUME" "$WAL_VOLUME"
# Только для приостановленного №11, с исходными путями и архивом
nohup "${mb[@]}" release-resume 11 >>"$logs/release-11.log" 2>&1 </dev/null &
release_pid=$!
"${mb[@]}" release-report 11
```

При отказе до массового запуска создать каталог logs командой из раздела 6 без запуска географии. Подробности и замеры в [GEOGRAPHY_ENRICHMENT.md](docs/GEOGRAPHY_ENRICHMENT.md).

## TASK-024B. Извлечение ссылок Recording → URL

Из каталога backend соберите CLI. Используйте Node.js 24, `tar.exe` на Windows или `bsdtar` на Linux и `DATABASE_URL` изолированной локальной БД с миграциями, импортированными Recording MBID и прямыми кредитами. Каждому проходу нужен новый каталог вывода с уже существующим родителем.

```powershell
npm run build
$extract = @('--recording','data/musicbrainz/dumps/task017b.tar.xz','--release','data/musicbrainz/dumps/mb017c/release.tar.xz','--max-lines','100','--batch','250','--hash-inputs','--dry-run')
node --env-file-if-exists=.env dist/importer/musicbrainz/playback-extract-main.js @extract --countries RU,BY,KZ --output data/musicbrainz/dumps/task024b-priority
node --env-file-if-exists=.env dist/importer/musicbrainz/playback-extract-main.js @extract --global --output data/musicbrainz/dumps/task024b-local
node --env-file-if-exists=.env dist/importer/musicbrainz/playback-extract-main.js @extract --global --approvals data/streaming/task024b-reviewed.json --output data/musicbrainz/dumps/task024b-reviewed-run
$manifest = 'data/musicbrainz/dumps/task024b-reviewed-run/manifest.json'
node --env-file-if-exists=.env dist/importer/playback-main.js --file $manifest --dry-run
node --env-file-if-exists=.env dist/importer/playback-main.js --file $manifest --apply
node --env-file-if-exists=.env dist/importer/playback-main.js --file $manifest --apply
```

`--max-lines` считает физические строки каждого входа, в том числе невалидные и oversized. Можно передать один или оба архива. Для готового JSONL укажите `--timestamp` со временем снимка в UTC ISO 8601. `--global` отбирает все совпадения, включая записи без географии. `--countries` принимает один или несколько кодов RU, BY и KZ и включает запись при подтверждённой географии хотя бы одного её прямого кредита. `--hash-inputs` читает полный сжатый файл для SHA-256 отдельно от ограниченного прохода JSONL.

Каталог вывода содержит уникальные `candidates.jsonl`, происхождение всех прошедших вхождений в `provenance.jsonl`, структурно допустимые, но отклонённые при сопоставлении связи в `rejected-claims.jsonl` и итоговый `report.json`. Отсев по стране учитывается в отчёте. `manifest.json` появляется при совпадении кандидатов с явно проверенным списком `--approvals` в формате TASK-021. Редактор сверяет карточку, запись, версию и прямые кредиты. В опубликованный локально пилот входит один `EXTERNAL_LINK` Spotify. Команды writers из примера предназначены для изолированной БД. [Отчёт, ограничения и сопоставление](docs/MUSIC_ENRICHMENT.md#task-024b-потоковый-отбор)

Код выхода извлечения 0 означает завершённый отчёт, 2 — завершённый отчёт с неподошедшими строками ручного ревью, 1 — ошибку или отмену. Для проверки повтора задайте новый каталог вывода и сравните SHA-256 JSONL и манифеста. В локальном API найдите `Velouria` через `GET /api/artists/<id Pixies>/recordings?limit=50` и `GET /api/geography/areas/country/USA/recordings?playback=ANY&limit=50`. Ожидается Spotify `EXTERNAL_LINK` после локального применения и сохранение ранее добавленного варианта записи.

### Будущий ограниченный dry-run на Selectel

Команда предназначена для оператора после отдельного согласования окна. Используйте уже существующие совместимые архивы, проверьте контрольные суммы снимка и свободное место заранее. Для чтения укажите `DATABASE_URL` отдельной учётной записи с доступом на чтение к каталогу. Подставьте фактические пути архивов и существующий каталог на рабочем томе вне томов PostgreSQL и WAL.

```bash
npm run build
: "${DATABASE_URL:?укажите URL каталога с доступом на чтение}"
recording_file=/path/to/recording.tar.xz
release_file=/path/to/release.tar.xz
output_root=/path/to/playback-dry-runs
run_dir=$(mktemp -d "$output_root/task024b.XXXXXX")
node dist/importer/musicbrainz/playback-extract-main.js \
  --recording "$recording_file" --release "$release_file" \
  --max-lines 10000 --batch 250 --countries RU,BY,KZ --dry-run \
  --output "$run_dir/priority"
```

Для контрольного глобального прохода повторите команду с `--global` и `--output "$run_dir/global"`. Сравните счётчики, пиковый RSS, размеры SQLite и JSONL, время SQL, свободное место и задержки API. Полный `--all` и любое применение в production требуют отдельного согласования.
