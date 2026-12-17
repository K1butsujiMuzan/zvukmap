# TASK-042. Исторический приоритет каталога

## Правило

Для PERSON требуется сохранённый год смерти или окончания деятельности, для GROUP — год окончания существования. Все известные годы должны быть положительными, согласованными и строго меньше 1950. У GROUP годы жизни должны отсутствовать. Неизвестный тип, отсутствующий конечный год, жанр и один лишь год начала не дают исторического приоритета. Дата смерти и период деятельности хранятся независимо.

После отдельной активации ключ стандартной выдачи — релевантность при поиске, география, `historical_order` (0 перед 1), популярность, редакционный порядок, наполненность, ID. Изменение касается `GET /api/artists` без `sort`. До активации и после отката читается прежний индекс TASK-039. Переключение повышает `revision`, поэтому старые курсоры стандартной выдачи требуют перезапроса первой страницы. Явные сортировки используют прежние форматы курсоров.

Базовый импорт версии `mb-artist-4` заполняет только неизвестные годы жизни PERSON из корректного `life-span`. Если в дампе и профиле разные известные годы или нарушена хронология, writer сохраняет профиль без записи дат. Возобновлённые запуски `mb-artist-3` сохраняют исходное поведение.

Команда дополнения дат выделяет существующие PERSON с возможным окончанием до 1950 года по сохранённым данным или дампу. Более поздняя смерть из дампа может исключить понижение при наличии раннего окончания деятельности. Сопоставление использует только `musicbrainz/artist_mbid/MBID`. Профиль с несколькими MBID, несовпадением типа или противоречивыми датами попадает в отчёт. Идентичные записи архива сворачиваются, спорные повторы исключаются. Команда обновляет только пустые поля существующих исполнителей. Журнал `artist_life_date_change` хранит прежние и новые значения, MBID, строку архива и ID запуска. Параметры запуска содержат SHA-256 архива и SQLite-манифеста.

Даты, журнал, исторический признак изменённого артиста и позиция записи фиксируются одной транзакцией. Изменения типа или годов поступают в отдельную очередь и обновляют только этот признак. Порционное заполнение обходит существующие ID и записывает только отличающиеся значения. Исторический индекс строится операционным SQL после заполнения. Обычный `prisma migrate deploy` применяется перед заполнением, поэтому локальное сравнение схемы после ручной установки обнаружит этот индекс.

## Будущее развёртывание после приёмки

По ручной проверке владельца в первых 100 000 ID у всех 50 345 PERSON поля дат пусты. Из 49 187 GROUP у 26 383 заполнено начало и у 9 032 окончание. На сервере было около 120 ГБ свободного места и архив около 1,7 ГБ. Wikimedia run 14 остановился в штатной точке DURATION, позиция 60 640. Перед развёртыванием повторно проверить диск, активные запуски и базу назначения. В локальной реализации подключений к production не было.

Локально выполнены `npm run db:validate`, `npm run typecheck`, `npm run lint`, `npm run build`, 129 unit и 112 E2E на PostgreSQL 18.4. Целевые 4 E2E повторены на свежей базе после последних изменений. Проверены аддитивная миграция, операционный SQL создания индекса и подготовка с dry-run на реальном фрагменте Artist из 79 строк. Измерения на полном снимке остаются этапом будущего развёртывания.

### 1. Подготовить совместимый релиз

Из каталога утверждённого артефакта на сервере. Настроить окружение CLI и `PGSERVICE=zvukmap_prod` на одну и ту же БД, используя существующий способ хранения доступа. Имя сервиса ниже — пример локальной настройки оператора. Проверить резервную копию и возможность восстановления, размер БД и свободное место для WAL, индекса и SQLite. Сохранить действующий upstream и сборку для отката по [TASK-040](TASK-040.md).

```bash
npm ci
npm run db:generate
npm run build
psql -X -v ON_ERROR_STOP=1 -c 'SELECT current_database(), inet_server_addr(), inet_server_port();'
npm run db:deploy
npm run catalog:order -- --history-status
```

Ожидается `baseReady=true`, `active=false`. Миграция аддитивна и ограничивает ожидание блокировки 500 мс. При таймауте проверить причину блокировки и атомарный откат DDL. Если Prisma записала миграцию как неуспешную, после проверки схемы выполнить `npx prisma migrate resolve --rolled-back 20261217130000_historical_artist_order` и повторить `npm run db:deploy`. Не переключать upstream при ошибке миграции.

Запустить новую сборку как canary на отдельном порту способом из TASK-040. Проверить `/api/health`, первую и следующую страницы каталога, поиск и явные сортировки. После smoke-проверки можно переключить upstream на новую сборку с `historical_active=false`. Смешанные версии допустимы только до включения нового режима. В момент включения весь публичный трафик должен обслуживаться новой сборкой.

### 2. Подготовить архив и измерить пилот

```bash
archive="$HOME/projects/zvukmap/backend/data/musicbrainz/dumps/artist.tar.xz"
work="$HOME/projects/task042"
mkdir -p "$work"
df -h "$work"
ls -lh "$archive"
time npm run mb:life-dates -- prepare --file "$archive" --manifest "$work/pilot.sqlite" --max-lines 100000
time npm run mb:life-dates -- dry-run --manifest "$work/pilot.sqlite"
```

Проверить `complete=true`, `totals.updated` (предлагаемые записи), `totals.conflicts` и `sampleConflicts`. Итог пилота — `LIMIT`. Активация требует полного манифеста, который нужно подготовить отдельным запуском.

```bash
time npm run mb:life-dates -- prepare --file "$archive" --manifest "$work/artist.sqlite"
time npm run mb:life-dates -- dry-run --manifest "$work/artist.sqlite"
```

Для проверки полного манифеста ожидаются `finished=EOF` и `complete=true`. Если распаковка прервана, повторить `prepare` с теми же путями и прежним `--max-lines`, если он был указан. Контрольная точка сохраняется каждые 5 000 строк. Поток XZ начинается заново и пропускает зафиксированный префикс. Исходный архив и готовый манифест оставить неизменными до конца работы.

По предыдущей серверной обработке этого источника ориентир — около 3,07 млн строк Artist. Время подготовки складывается из чтения сжатого архива для SHA-256 и обработки всех строк со скоростью пилота. Из замера 100 000 строк перед экстраполяцией нужно вычесть время проверки файла. При 1 500 строках/с обработка потока займёт около 34 минут плюс проверка файла. Для записи использовать число `examined` полного dry-run и скорость записи первой порции. Для исторического прохода отдельно использовать `highWater`, движение `lastArtistId` и длительность первых 20 порций. Полные времена TASK-042 на production пока не измерены.

### 3. Записать даты и заполнить новый ключ

Подготовка манифеста и dry-run могут идти параллельно с Wikimedia. Запись берёт общую сессионную блокировку ADR-006. Если блокировка занята, команда возвращает `WRITER_BUSY`. Повторить запуск в следующее свободное окно.

```bash
npm run mb:life-dates -- apply --manifest "$work/artist.sqlite" --batch 500 --batches 20 --interval-ms 100
# Подставить числовой runId из вывода apply.
run_id=123
npm run mb:life-dates -- status --run "$run_id"
npm run mb:life-dates -- apply --manifest "$work/artist.sqlite" --resume "$run_id" --batch 500 --batches 200 --interval-ms 100
```

Повторять последнюю команду с тем же манифестом и ID до `state=COMPLETED`, `stopCode=EOF`. `PAUSED/BATCH_LIMIT` означает штатную остановку ограниченного окна. При таймауте запись текущей порции откатывается, следующая команда продолжает с ранее сохранённой позиции. После потери сессии проверять статус и продолжать через `--resume`.

```bash
psql -X -v run_id="$run_id" <<'SQL'
SELECT code, count(*) FROM import_issue
WHERE run_id = :run_id AND stage = 'PERSON_LIFE_DATES' GROUP BY code ORDER BY code;
SELECT artist_id, mbid, before_birth_year, after_birth_year, before_death_year, after_death_year
FROM artist_life_date_change WHERE run_id = :run_id ORDER BY artist_id LIMIT 20;
SQL

time npm run catalog:order -- --history-refresh --batch 500 --batches 20 --interval-ms 100
npm run catalog:order -- --history-status
npm run catalog:order -- --history-refresh --batch 1000 --batches 200 --interval-ms 100
```

Продолжать порционное заполнение до `lastArtistId >= highWater` и `pending=false`. Проверить выборку композиторов и конфликтов из ручной диагностики. Карточка начнёт отображать дописанные даты сразу после фиксации порции, а порядок пока прежний. После завершения записи дат Wikimedia можно возобновить по его штатной процедуре, учитывая нагрузку от индекса и API.

### 4. Построить индекс и проверить переключение

```bash
psql -X -v ON_ERROR_STOP=1 -f ops/task-042-history-index.sql
npm run catalog:order -- --history-status
```

Файл запускается в обычном режиме psql, вне `BEGIN` и `--single-transaction`. В отдельной сессии можно проверять `SELECT phase, blocks_done, blocks_total FROM pg_stat_progress_create_index WHERE relid = 'artist_catalog_order'::regclass;`. Если создание оборвалось, посмотреть `indisvalid` и `indisready` в `pg_index`. Только для невалидного нового индекса при `active=false` удалить его командой `DROP INDEX CONCURRENTLY IF EXISTS artist_catalog_order_history_page_idx;` и повторить SQL-файл. Старый `artist_catalog_order_page_idx` нужен для отката.

Ожидаются `ready=true`, `indexReady=true`, `completedDateRunId` полного запуска. Для проверки индексного плана до переключения:

```bash
psql -X -v ON_ERROR_STOP=1 <<'SQL'
BEGIN READ ONLY;
SET LOCAL statement_timeout = '4s';
EXPLAIN (COSTS OFF)
SELECT artist_id FROM artist_catalog_order
ORDER BY tier, historical_order, popularity_order, editorial_order, missing_facts, artist_id
LIMIT 51;
EXPLAIN (COSTS OFF)
SELECT artist_id FROM artist_catalog_order
WHERE (tier, historical_order, popularity_order, editorial_order, missing_facts, artist_id)
    > (1, 0, 1, 2147483647, 3, 1000000)
ORDER BY tier, historical_order, popularity_order, editorial_order, missing_facts, artist_id
LIMIT 51;
ROLLBACK;
SQL
```

Для запроса с курсором ожидается условие `Index Cond` по новому индексу. Это замер плана ключа, без чтения карточек и HTTP. В согласованное окно сброса курсоров выполнить:

```bash
npm run catalog:order -- --history-activate
npm run catalog:order -- --history-status
base=https://zvukmap-api.duckdns.org
curl -fsS "$base/api/health"
curl -fsS --get "$base/api/artists" --data-urlencode 'limit=10'
curl -fsS --get "$base/api/artists" --data-urlencode 'q=Johann Sebastian Bach' --data-urlencode 'limit=5'
curl -fsS --get "$base/api/artists" --data-urlencode 'countryCode=RUS' --data-urlencode 'sort=name' --data-urlencode 'limit=5'
```

Ожидаются `active=true`, увеличение `revision` на единицу и прежняя география. Точное имя исторического артиста должно опережать менее точные совпадения. Пройти следующую страницу по новому курсору и проверить неизменность алфавитной сортировки и ресурсных фильтров. Существующая периодическая команда `npm run catalog:order -- --batch 500 --batches 20 --interval-ms 100` обслуживает и очередь дат. Отдельный `--history-refresh` доступен для догоняющего обновления только дат.

### 5. Откат

```bash
npm run catalog:order -- --history-rollback
npm run catalog:order -- --history-status
curl -fsS "$base/api/health"
curl -fsS --get "$base/api/artists" --data-urlencode 'limit=10'
```

Ожидаются `active=false`, ещё одно увеличение `revision` и прежний порядок TASK-039. Листание стандартной выдачи нужно начать с первой страницы. Если потребуется откат сборки, после выключения режима переключить Nginx на сохранённый upstream, запустить `nginx -t`, применить конфигурацию и повторить health и smoke-проверки по TASK-040. Аддитивная миграция, оба индекса и журнал сохраняются. Подтверждённые даты тоже сохраняются. Выборочный откат ошибочных дат согласовать отдельно по журналу с проверкой последующих правок.
