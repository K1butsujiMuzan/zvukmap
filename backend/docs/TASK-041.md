# TASK-041. Точный подсчёт каталога — REVIEW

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
