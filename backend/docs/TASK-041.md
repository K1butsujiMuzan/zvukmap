# TASK-041. Точный подсчёт каталога — REVIEW

## Production-релиз a7aeb670

По данным владельца, production работает на порту 5007. Nginx переключён, конфигурация PM2 сохранена. Приоритетный порядок активирован (ready=true, pending=false, обработано 2 356 590 исполнителей).

Вручную проверены глобальный каталог, географические, жанровые и ресурсные фильтры, курсорная пагинация без повторений. В проверенных сценариях глобальный каталог отвечал за 18–21 мс, географическая выдача с ресурсными фильтрами — за 37–636 мс.

Точный totalCount при сочетаниях ресурсных фильтров остаётся открытым. Ранее глобальный запрос с hasRecordings=true, hasMusicLinks=true и includeTotal=true завершался P2028. Указанные замеры выдачи не подтверждают время точного подсчёта. Frontend временно использует nextCursor без includeTotal при ресурсной фильтрации.

Ниже приведена история диагностики и отдельного развёртывания до переключения production.

## Уточнение SQL для сочетаний ресурсных фильтров

Страница, карточки и точный итог используют один снимок Repeatable Read. Страница проверяет несколько кандидатов в порядке курсора, а итог обходит полное множество по тем же ограничениям. Объединение этих проходов потребовало бы обрабатывать весь набор ещё до выбора страницы. В прежнем подсчёте единственный неопределённый тип заставлял повторно читать URL всех запрошенных типов для этого исполнителя.

Подсчёт сохраняет отдельное состояние каждого запрошенного типа. Определённые несовпадения исключаются в SQL, определённые совпадения суммируются. Курсор передаёт Node только ссылки неопределённых типов. Существующие частичные индексы HTTPS и остальных URL используются также для дополнительных фильтров музыки и соцсетей. CONTACT по-прежнему учитывает mailto. Node проверяет нестандартные URI тем же валидатором. Серверный курсор ограничивает объём передаваемых строк на FETCH, но исключает параллельный план подсчёта.

Локальный EXPLAIN DECLARE подтвердил частичные индексы ресурсов и индекс artist_geo_area_id_kind_artist_id_idx. Суммарное время DECLARE, FETCH и CLOSE после прогрева для записей + музыки + отсутствия соцсетей составило 10,83 → 10,60 мс глобально и 14,22 → 13,27 мс для RUS. Локальная статистика содержит около 10 тыс. исполнителей, 388 ресурсов и 134 связей с записями. В RUS проверенный набор пуст. Эти замеры не подтверждают ускорение на production. Глобальные комбинации по-прежнему могут обрабатывать много исполнителей, а отдельные проверки recording_artist остаются частью плана.

Если повторяемые серверные замеры покажут, что этот подход не укладывается в бюджет, возможна отдельная таблица наличия ресурсов по artist_id. Очередь приоритетов подходит по механике пакетного заполнения и контрольных точек. Она асинхронна, не отслеживает artist_resource и не даёт точности в каждом снимке. Для точных итогов потребуется синхронное обновление в транзакции изменения первичных данных или чтение первичных фактов для всех грязных ID в снимке запроса. Для ссылок нужен тот же Node-валидатор, поэтому SQL-триггер сам по себе недостаточен. Фотографии можно исключить из актуализации по kind. Перед согласованием такого изменения нужны замеры на репрезентативной копии и оценка write amplification. Локальная БД слишком мала для оценки длительности заполнения 2,36 млн строк.

Локально прошли build, typecheck, lint, 32 unit-теста каталога и 29 профильных e2e. Матрица покрывает 324 сочетания флагов с географией и жанром. Проверены URL с Unicode-доменом, IPv6 и портом, mailto, ссылки с учётными данными, повторяющиеся URL, а также постоянство точного итога при переходе по курсору с активной приоритетной сортировкой.

## Повторная проверка 27d3eda и локальная доработка

5007 работает из ~/projects/api041/repo/backend. Первоначальную инструкцию создания каталога ниже повторно не выполнять. По данным владельца P2028 при закрытии курсора возникла глобально с двумя флагами (18,384 с) и для RUS с музыкой (5,021 с). Ошибка CLOSE фиксирует истечение срока после выборки. Время самого CLOSE не измерено.

Selectel, READ ONLY, statement_timeout 3500 мс. EXPLAIN DECLARE и EXPLAIN SELECT для двух исходных запросов показали следующее.

- Глобально два Unique по частичным индексам → Append → агрегат с оценкой 200 ID → коррелированный Limit / Index Only Scan recording_artist_artist_id_recording_id_idx. Без курсора появляется Gather Merge для агрегирования ссылок, поиск записей остаётся последовательным. Замер отдельного SELECT по обычным HTTPS в порядке artist_id без параллелизма дал 651 215 проверок, 242 181 совпадение, 76 978 прочитанных блоков, 1566 мс. Это часть запроса. Для исходного глобального SQL полный ANALYZE не запускали.
- RUS с курсором и без него — Hash Join и Seq Scan artist_geo. Исходный SELECT в последовательном ANALYZE прочитал 1 932 558 строк для 671 территории, осталось 25 265 уникальных ID. 97 719 блоков прочитано, 759 мс. Это время SQL без страницы и карточек. Серверные 5 с в этом замере не воспроизведены.

Локально добавлен порядок artist_id перед проверкой записей для улучшения локальности чтений. LATERAL с OFFSET 0 сохраняет отдельный поиск по каждой территории. Локальный EXPLAIN DECLARE подтвердил сортировку и artist_geo_area_id_kind_artist_id_idx. Курсор, точность, URL и снимок сохранены. Новых признаков и миграций нет.

Прошли build, typecheck, lint, npm test -- src/catalog (32), профильные e2e (26, включая сочетание обычной и нестандартной ссылки). Полный новый SQL на Selectel не проверен из-за таймаутов SSH до обмена приветствиями. После согласования повторить два проблемных запроса, проверить отрицательные фильтры и базовую выдачу. Не переключать трафик до приёмки.

Цель — устранить HTTP 500 при includeTotal, сохранить точные итоги до пагинации и единый Repeatable Read. [TASK-032](PERFORMANCE.md), [TASK-039](TASK-039.md), [TASK-040](TASK-040.md).

## Диагностика

На canary по данным владельца глобальный hasRecordings=true с итогом занял 14,1 с и вернул 500, RUS с hasMusicLinks=true — 6,6 с и 500. С обоими фильтрами падали оба запроса. При превышении 5 с Prisma закрывает транзакцию. Подсчёт идёт после карточек, поэтому сбой в publicArtistLinks возможен уже после медленной страницы. Локально после pg_sleep за пределами срока транзакции смешанный пакет Promise.all дал undefined в await сырого запроса и P2028 в соседнем запросе. Итерация по undefined скрывала P2028. Отдельный await ссылок в той же транзакции перед пакетом сохраняет исходную ошибку.

Исходный EXISTS мог агрегировать связи и соединять их с artist. Теперь глобальный итог записей считает уникальные artist_id напрямую по FK, отрицательный — разницу с числом исполнителей. При положительном ресурсном фильтре достаточно первой записи для каждого кандидата. Для одной отрицательной проверки музыки LEFT JOIN различает отсутствие строки и неопределённый URL. Для стран и регионов без дополнительных ограничений сначала выбираются уникальные ID территории. Вместо max с регулярным выражением по всем ссылкам исполнителя для музыки и соцсетей используются проверки по двум частичным индексам. Неоднозначные URL по-прежнему проверяет Node. Курсор читает по 512 строк один раз, включая партнёров. Раньше 513 строк запускали весь SQL повторно. Частота этого случая на сервере неизвестна.

Локальные EXPLAIN (ANALYZE, BUFFERS) тела SELECT на music_map_e2e до и после изменений. Для записей глобально исчезло соединение с artist (192 → 2 попадания в буфер), для RUS с музыкой появились два Index Only Scan вместо агрегата (3679 → 1542). Для обоих фильтров глобально Hash Join сменился на Limit с Seq Scan по маленькой таблице (35 → 155 попаданий). В локальной статистике всего 134 связи. Это проверка формы SQL, серверный план неизвестен. DECLARE отключает параллелизм. Риски — стоимость DISTINCT на 19 млн связей, временные файлы и число обращений по индексу. Выборка страницы и сортировка не менялись.

## Проверки

Пройдены `npm run build`, `npm run typecheck`, `npm run lint`, `npm test` (119), `npm run test:e2e -- catalog-presence catalog-order catalog.e2e tours` (26, отдельная локальная music_map_e2e). Проверены 18 вариантов двух флагов глобально и по стране, дубли, неоднозначные URL на нескольких порциях, конкурентная запись, P2028, активная сортировка с отрицательными фильтрами и курсоры. Полный набор e2e не запускался.

## Отдельная сборка владельцем

После ручного коммита из каталога backend в PowerShell. Нужны SSH-адрес владельца и свободный порт 5007. Оставить 5005 и 5006 без изменений.

```powershell
$server = Read-Host 'user@host'
git archive --format=tar.gz --output="$env:TEMP/api041.tar.gz" HEAD:backend
if ($LASTEXITCODE -ne 0) { throw 'archive failed' }
Get-FileHash "$env:TEMP/api041.tar.gz"
scp "$env:TEMP/api041.tar.gz" "${server}:api041.tar.gz"
```

На сервере сверить `sha256sum $HOME/api041.tar.gz` с Get-FileHash. Нужны Node, npm и PM2 как у 040, свободные каталог и имя процесса. Миграции, пересчёт, активация и переключение Nginx не нужны.

```bash
set -e
mkdir "$HOME/projects/api041"
cd "$HOME/projects/api041"
tar xzf "$HOME/api041.tar.gz"
install -m 600 ../api040/.env .env
npm ci
npm run db:generate
npm run build
PORT=5007 MAIN_BIND_HOST=127.0.0.1 NODE_ENV=production pm2 start dist/main.js --cwd "$PWD" --name music-map-api-041
curl -fsS --retry 8 --retry-connrefused --retry-delay 1 http://127.0.0.1:5007/api/health
```

Проверять последовательно при стабильном каталоге. При ошибке посмотреть логи. После отдельного решения владельца об активации TASK-039 повторить проверку. Активация влияет на общую БД.

```bash
cd "$HOME/projects/api041"
node <<'NODE'
const assert = require('node:assert/strict')
async function check(params) {
  const start = Date.now()
  const res = await fetch('http://127.0.0.1:5007/api/artists?' + new URLSearchParams({limit:20,...params}))
  const body = await res.json()
  console.log(res.status, Date.now()-start, 'ms', params, body.totalCount)
  assert.equal(res.status,200)
  assert.ok(Array.isArray(body.items))
  return body
}
async function run() {
  const flags=['','true','false']
  for(const geo of [{},{countryCode:'RUS'}]) {
    const totals={}
    for(const r of flags) for(const m of flags) {
      const q={...geo,...(r && {hasRecordings:r}),...(m && {hasMusicLinks:m})}
      if(r===m && r!=='false') await check(q)
      const page=await check({...q,includeTotal:true})
      assert.ok(Number.isInteger(page.totalCount))
      totals[r+','+m]=page.totalCount
      if(r==='true' && m==='true' && page.nextCursor) {
        const next=await check({...q,cursor:page.nextCursor,includeTotal:true})
        assert.equal(next.totalCount,page.totalCount)
        assert.ok(!next.items.some(b=>page.items.some(a=>a.id===b.id)))
      }
    }
    for(const f of flags) {
      assert.equal(totals[f+','],totals[f+',true']+totals[f+',false'])
      assert.equal(totals[','+f],totals['true,'+f]+totals['false,'+f])
    }
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
NODE
pm2 logs music-map-api-041 --lines 80 --nostream
```

Ожидаются 200, совпадение сумм и отсутствие P2028 и TypeError. Ориентиры TASK-032 — до 2–3 с глобально и до 1 с для RUS. Если они не достигнуты, сохранить планы перед дальнейшими изменениями. Пример для глобальных записей и проверки плана курсора без выполнения тяжёлого запроса.

```bash
cd "$HOME/projects/api041"
node --env-file=.env <<'NODE'
const {catalogCount}=require('./dist/catalog/catalog-sql.js')
const db=new (require('pg').Client)({connectionString:process.env.DATABASE_URL})
async function plans(){
  await db.connect()
  await db.query('BEGIN READ ONLY')
  const {rows:[ru]}=await db.query("SELECT id,kind FROM geo_area WHERE kind='COUNTRY' AND map_id='RUS'")
  if(!ru) throw Error('RUS missing')
  for(const area of [undefined,ru]) for(const [hasRecordings,music] of [[true,false],[true,true],[undefined,true]]){
    const q=catalogCount({area,hasRecordings,genreIds:[],artistKinds:[],resources:music?[['MUSIC_LINK',true]]:[]})
    const prefix=music?'EXPLAIN DECLARE presence_links NO SCROLL CURSOR FOR ':'EXPLAIN '
    console.log(area,hasRecordings,music,(await db.query(prefix+q.text,q.values)).rows.map(x=>x['QUERY PLAN']).join('\n'))
  }
  await db.query('ROLLBACK')
}
plans().finally(()=>db.end())
NODE
```

Откат отдельного запуска — `pm2 delete music-map-api-041`. Проверить `curl -fsS http://127.0.0.1:5005/api/health`. Не переключать production до приёмки.
