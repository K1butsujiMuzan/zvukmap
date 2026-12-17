# ZvukMap

## Локальный запуск

Из каталога `frontend` с Node.js 22 и Bun 1.3.3 выполните команды.

```bash
bun install --frozen-lockfile
npm run dev
```

Сайт откроется на [localhost:3000](http://localhost:3000). По умолчанию frontend использует [production API ZvukMap](https://zvukmap-api.duckdns.org/api/docs).

## Публикация приложения

Укажите `frontend` в качестве корня проекта на хостинге с поддержкой серверного Next.js. Настройте установку командой `bun install --frozen-lockfile`, сборку командой `npm run build` и запуск командой `npm start`. На управляемом хостинге можно выбрать готовый пресет Next.js.

### Переменные окружения для сборки

| Переменная         | Значение                                                                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `ZVUKMAP_SITE_URL` | Публичный HTTPS-адрес frontend, например `https://zvukmap.example`. Он используется в canonical, sitemap и карточках для соцсетей. |
| `ZVUKMAP_API_URL`  | `https://zvukmap-api.duckdns.org`                                                                                                  |

После запуска откройте главную, `/artists`, карточку исполнителя, `/manifest.webmanifest` и `/sitemap.xml`. Проверьте вход и восстановление пароля с тестовой учётной записью на конечном домене. Если API отвечает `INVALID_ORIGIN`, добавьте этот origin в список доверенных адресов backend. Проверьте также, что email со сбросом пароля ведёт на публичный frontend.

## Публикация через SEA Space

SEA Space проверяет готовый статический каталог и ищет `index.html` в корне. ZvukMap использует серверные маршруты Next.js для авторизации, каталога и динамических страниц. Полное приложение запускается на хостинге Next.js, а статическая публикация в Space открывает его по HTTPS. [Документация SEA Space](https://space.sea-ailab.ru/developers) · [Ограничения статического экспорта Next.js](https://nextjs.org/docs/app/guides/static-exports)

1. Разверните приложение по инструкции выше и убедитесь, что его HTTPS-адрес открывается.
2. Из каталога `frontend` подставьте этот адрес и создайте ZIP в PowerShell.

   ```powershell
   npm run build:space -- https://zvukmap.example
   Compress-Archive -Path out/space/index.html -DestinationPath out/zvukmap-space.zip -Force
   ```

3. В проекте SEA Space откройте «Подготовить первую публикацию», выберите загрузку ZIP и загрузите `out/zvukmap-space.zip`. После проверки выберите эту версию для публичного окружения. Если используете готовые файлы из Git, указанный в Space каталог должен содержать сгенерированный `index.html` на первом уровне.
4. Откройте публичную ссылку проекта в Space. Она должна перевести браузер на HTTPS-адрес приложения. На странице также есть ссылка для ручного перехода.
