# akt.susu.ru — дизайн-система и страницы

## Структура

| Путь | Что это |
|---|---|
| `wp-plugin/akt-design-system/` | Плагин WordPress: общий CSS (`assets/akt.css`, классы `akt-*`), шорткоды `[akt_archive]`, `[akt_gallery]`, `[akt_video]` и API безопасной выкладки (`includes/deploy.php`) |
| `elementor/build-conference-14.mjs` | Описание страницы XIV конференции → шаблон Elementor + локальный макет |
| `elementor/serve.mjs` | Сервер макета: `node elementor/serve.mjs` → http://localhost:5178/ |
| `tools/akt-deploy.mjs` | Клиент выкладки на сайт |
| `dev/` | Локальный WordPress в Docker для проверки (не связан с боевым сайтом) |
| `dist/akt-design-system.zip` | Плагин для загрузки в WordPress |
| `dist/akt-conference-14.json` | Шаблон страницы (для выкладки или ручного импорта в Elementor) |
| `deploy/state.json` | Какие страницы выложены (slug → id, версия) |
| `backups/` | Копии страниц с сайта перед каждой записью |

Сборка: `node elementor/build-conference-14.mjs`, упаковка плагина (PowerShell):
`& "$env:SystemRoot\System32\tar.exe" -a -cf dist\akt-design-system.zip -C wp-plugin akt-design-system`.
Именно Windows-овский tar: tar из Git Bash молча собирает tar с расширением .zip, и WordPress отвечает «Архив несовместим».

В репозитории нет `dist/`, `preview/` и `backups/` — они создаются сборкой и выкладкой локально.
Доступы (`.env.local`, `dev/.env.dev`) в репозиторий не попадают и передаются отдельно; образец — `.env.local.example`.

На боевом сайте должна быть включена функция Elementor «Flexbox Container» — страницы собраны из контейнеров.

## Безопасная выкладка

### Что гарантирует сервер (плагин), а не дисциплина

- Работает отдельный пользователь с ролью **AKT Deployer**: у роли нет прав редактировать обычные
  страницы, ставить плагины, менять настройки, тему и пользователей (проверено: стандартный API отвечает 403).
- Через API можно менять **только страницы, созданные этим же API**. Остальные страницы недоступны даже для чтения.
- Новая страница — **всегда черновик**. Публикация — только явным `--publish`. Удаление через API невозможно.
- Перед каждой записью прежняя версия сохраняется (10 версий на сервере + копия в `backups/`), есть `rollback`.
- Если страницу правили в админке после последней выкладки — запись **останавливается с конфликтом**.
- Контент чистится: разрешены только обычные виджеты, текст проходит `wp_kses_post`, ссылки — `esc_url_raw`,
  шорткоды — только `[akt_*]`; виджет «HTML», `<script>`, `on*=`, `javascript:` отбрасываются.
- CSS дизайн-системы подключается **только на страницах из блоков akt-***; на остальных страницах его нет.
- Черновик можно посмотреть по подписанной ссылке (действует 2 часа, `noindex`).

### Подключение (один раз, делает администратор сайта)

1. **Плагины → Добавить новый → Загрузить плагин** → `dist/akt-design-system.zip`
   (если стоит старая версия — «Заменить текущую версию загруженной») → Активировать.
2. **Пользователи → Добавить нового**: логин, например `claude-deploy`, роль **AKT Deployer**.
3. Открыть этого пользователя → **Пароли приложений** → имя «claude» → Добавить → скопировать пароль.
4. Скопировать `.env.local.example` в `.env.local`, вписать логин и пароль приложения.
   **Не пересылать пароль в чат.** Отозвать доступ — удалить пароль приложения в профиле.

Если `status` отвечает 401 при верном пароле — хостинг срезает заголовок Authorization; в `.htaccess`
перед правилами WordPress добавить `SetEnvIf Authorization "(.*)" HTTP_AUTHORIZATION=$1`.

### Команды

```
node tools/akt-deploy.mjs status
node tools/akt-deploy.mjs push dist/akt-conference-14.json --slug conference_meteor14_new
node tools/akt-deploy.mjs push dist/akt-conference-14.json --slug conference_meteor14_new --rename conference_meteor14_test --publish --noindex   # тестовая публикация: открыта по ссылке, скрыта от поисковиков
node tools/akt-deploy.mjs preview conference_meteor14_new
node tools/akt-deploy.mjs rollback conference_meteor14_new
node tools/akt-deploy.mjs pull conference_meteor14_new
node tools/akt-deploy.mjs css push        # CSS из плагина без переустановки плагина
node tools/akt-deploy.mjs css rollback
```

### Проверка на локальном WordPress

```
docker compose -f dev/docker-compose.yml up -d
bash dev/setup.sh
AKT_ENV_FILE=dev/.env.dev node tools/akt-deploy.mjs push dist/akt-conference-14.json --slug conference_meteor14_new
docker compose -f dev/docker-compose.yml down        # остановить
```

## Ручная установка без выкладки (альтернатива)

1. Установить плагин (как выше).
2. **Шаблоны → Сохранённые шаблоны → Импортировать** → `dist/akt-conference-14.json`.
3. **Страницы → Добавить** → «Атрибуты → Шаблон: Elementor Полная ширина» → **Сохранить черновик**.
4. **Редактировать в Elementor** → папка «Добавить шаблон» → «Мои шаблоны» → Вставить → Сохранить черновик.

## Что правится в веб-редакторе Elementor

| Что | Где |
|---|---|
| Тексты, заголовки, кнопки и их ссылки | клик по элементу → «Содержимое» |
| Документы | список «Необходимые документы» → пункт → текст и ссылка (URL файла — «Медиафайлы → Копировать URL») |
| Фото галереи | галерея → «Добавить изображения» (медиатека), порядок перетаскиванием |
| Видео | виджет «AKT · Видео» → обычная ссылка Rutube/YouTube |
| Архив конференций | виджет «AKT · Архив конференций» — собирается сам |
| Картинка шапки | шестерёнка (настройки страницы) → «Изображение записи» |
| Новый раздел | папка «Добавить шаблон» → «Мои шаблоны» → «AKT · …» → Вставить |
| Порядок/удаление разделов | Навигатор Elementor (блоки подписаны) |

После того как редакторы правят страницу на сайте, источник правды по содержимому — сайт:
выкладка из репозитория остановится с конфликтом, правки с сайта забираются `pull`.
Блоки библиотеки обновляются командой `node tools/akt-deploy.mjs blocks`.

## Правила для редакторов

- Внешний вид задаётся классом в «Дополнительно → CSS-классы», а не вкладкой «Стиль».
- Новые блоки берутся из «Мои шаблоны» или копируются с этой страницы.
- Галерея — виджет «Базовая галерея» с классом `akt-photos`: в Elementor клик по галерее →
  «Добавить изображения» → выбрать/загрузить в медиатеке, порядок — перетаскиванием. Первое фото крупное.
  При выкладке из репозитория подборка фото берётся с сайта (`--reset-gallery` — взять из исходников).
- Старый вариант `[akt_gallery ids="…"]` (ID через запятую) по-прежнему работает.
- Видео: `[akt_video rutube="ID"]` или `[akt_video youtube="ID"]`.
- Архив конференций строится сам по страницам `conference_meteorN`.

### Классы

Контейнеры: `akt-hero`, `akt-section` (+`akt-section--alt`, `--strip`, `--dark`), `akt-grid akt-grid--2/3/6`,
`akt-row`, `akt-panel`, `akt-card` (+`akt-card--center`), `akt-stack`.
Виджеты: `akt-kicker`, `akt-lead`, `akt-small`, `akt-notice`, `akt-btn` (+`akt-btn--ghost`),
`akt-list akt-list--meta/--facts/--docs`, `akt-icon`, `akt-card__num`, `akt-map`,
`akt-hero__num`, `akt-hero__sub`, `akt-hero__name`.
