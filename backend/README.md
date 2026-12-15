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
