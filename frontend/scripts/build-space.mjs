import { mkdir, writeFile } from 'node:fs/promises'

const value = process.argv[2] ?? process.env.ZVUKMAP_SITE_URL
let url

try {
  url = new URL(value)
  if (url.protocol !== 'https:' || url.href !== `${url.origin}/`) {
    throw new Error('Expected an HTTPS origin')
  }
} catch {
  process.stderr.write(
    'Укажите HTTPS-адрес опубликованного Next.js, например npm run build:space -- https://zvukmap.example\n'
  )
  process.exitCode = 1
}

if (url && !process.exitCode) {
  const site = url.href
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
  const directory = new URL('../out/space/', import.meta.url)
  await mkdir(directory, { recursive: true })
  await writeFile(
    new URL('index.html', directory),
    `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <meta http-equiv="refresh" content="0;url=${site}">
    <title>ZvukMap — музыкальная карта мира</title>
    <style>
      body { display: grid; place-items: center; min-height: 100dvh; margin: 0; padding: 1rem; box-sizing: border-box; background: #0b171d; color: #eef7fa; font-family: system-ui, sans-serif; text-align: center; }
      a { color: #00cfe7; }
    </style>
  </head>
  <body>
    <main>
      <h1>ZvukMap</h1>
      <a href="${site}">Открыть музыкальную карту мира</a>
    </main>
  </body>
</html>
`
  )

  process.stdout.write('Готово: out/space/index.html\n')
}
