# API Contract

## 1. Общие сведения

Локальный адрес с настройками из `.env.example` — `http://127.0.0.1:5000`. REST-маршруты находятся под `/api`, обработчик Better Auth — под `/api/auth`.

Swagger UI доступен по `/api/docs`, JSON — по `/api/docs-json`. Swagger описывает контроллеры Nest. Маршруты Better Auth монтируются отдельно и описаны ниже. `SWAGGER_ENABLED` переопределяет настройку по умолчанию, при которой документация включена в development и test и выключена в production.

## 2. Аутентификация

Регистрация и вход используют email/password. Better Auth устанавливает сессионную cookie. Передавайте `credentials: 'include'` в браузерных запросах, которым нужна сессия или которые устанавливают или удаляют cookie.

При локальном HTTP cookie `better-auth.session_token` имеет `HttpOnly`, `SameSite=Lax`, `Path=/` и привязана к хосту API. Используйте один hostname для frontend и backend, например `127.0.0.1` на портах `3000` и `5000`. `APP_CORS_ORIGINS` перечисляет разрешённые frontend origin с портами для CORS и проверки origin в Better Auth. Для HTTPS Better Auth устанавливает `Secure` и добавляет префикс `__Secure-` к имени cookie.

Глобальный guard Nest требует сессию. Публичные контроллеры и методы явно помечаются `@AllowAnonymous()`. Маршруты `/api/auth/*` проверяются самим Better Auth.

Google и GitHub доступны при наличии пары `CLIENT_ID` и `CLIENT_SECRET` для конкретного провайдера. Сохранён TOTP в существующем плагине 2FA для пользователей, которые его включили. Для остальных пользователей достаточно пароля. Почтовые OTP и другие сценарии с отправкой почты недоступны.

## 3. Формат ошибок

Контроллеры Nest используют стандартный JSON Nest с `statusCode` и `message`. Better Auth возвращает собственные JSON-ошибки с `code` и `message`.

- `401 INVALID_EMAIL_OR_PASSWORD` при неверных данных входа.
- `400` при невалидных данных регистрации или входа, `422 USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL` при повторной регистрации с тем же email.
- `403 INVALID_ORIGIN` при недоверенном origin для запроса авторизации, требующего такой проверки.
- `404 PROVIDER_NOT_FOUND` при попытке входа через ненастроенный Google или GitHub.

## 4. Общие соглашения

- Pagination:
- Filtering:
- Sorting:
- Date format:

## 5. Endpoints

| Method | Path | Назначение | Auth | Статус |
| ------ | ---- | ---------- | ---- | ------ |
| GET | `/api/health` | Проверка HTTP-приложения. `200 { "status": "ok" }` | Публичный | Реализован |
| GET | `/api` | Стартовый маршрут. `200 Hello World!`, без сессии `401` | Сессия | Реализован |
| POST | `/api/auth/sign-up/email` | JSON с `name`, `email`, `password` длиной 8–128 символов. `200` с `{ user, token }` и cookie новой сессии | Публичный | Реализован |
| POST | `/api/auth/sign-in/email` | JSON с `email`, `password`, опционально `rememberMe`. Обычный вход возвращает `200` с `{ user, token, redirect }` и cookie сессии | Публичный | Реализован |
| GET | `/api/auth/get-session` | `200` с `{ user, session }` или `null` при отсутствии действующей сессии | Публичный, читает cookie при наличии | Реализован |
| POST | `/api/auth/sign-out` | Для входа по паролю `200 { "success": true }`. Удаляет текущую сессию по cookie и очищает cookie. Без сессии также возвращает успех | Cookie для завершения текущей сессии | Реализован |

Клиенту с cookie достаточно использовать `user` и `session` из ответа. Поля `token` и `session.token` Better Auth содержат чувствительные данные. Не логируйте их и не сохраняйте в браузерное хранилище.

`GET /api/health` проверяет доступность HTTP и отвечает без запроса к БД. Настройку и начальное подключение Prisma приложение проверяет при запуске.

## 6. Асинхронные операции

## 7. Загрузка и скачивание файлов

## 8. Обновления в реальном времени

## 9. Breaking Changes

## 10. Известные ограничения
