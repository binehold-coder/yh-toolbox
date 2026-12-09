# yh-toolbox — личный набор инструментов Жени (фото, PDF, звук)

Читать первым. Затем `docs/HANDOFF.md` (где остановились) и `docs/ID_PHOTO.md`.
Общие правила Жени: `../CLAUDE.md` и `../Обо_мне_и_инфраструктура.md`, если папка лежит рядом с ними.

## Правила
- По-русски, на «ты», прямо, без воды. Код и комментарии можно на английском.
- Не знаешь — так и скажи. Никаких догадок про версии, размеры документов, цены.
- Женя читает код, пишет слабо: объяснять, что сделано, как проверить, как откатить.
- Только бесплатное / open source. Секреты не писать ни в чат, ни в файлы, ни в коммиты.
- Всё локально: документы и фото не уходят на сторонние серверы.

## Что это
Одно общее ядро `core/` (чистый JS/CSS, без сборки) и две оболочки:
1. Вкладка «🔄 Конвертер» в Telegram мини-приложении «Семья» (репозиторий `family-panel`, папка `web/app/conv/`). Для телефона.
2. Приложение для Mac на Electron (`desktop/`, v0.1 с 09.12.2026, установлено в `/Applications/YH Toolbox.app`). Подробно: `desktop/README.md`. Использует программы Мака: sips (HEIC), ffmpeg 9.1 из Homebrew (M4B→MP3); Ghostscript, tesseract, whisper.cpp — в планах. «Убрать фон» — только в приложении для Мака, в Telegram-вкладку не переносить (решение Жени 09.12.2026).

Правка ядра должна попадать в обе оболочки (скрипт синхронизации — в планах).

## Раскладка
- `core/index.js` — список инструментов `TOOLS`, группы, `mount(root, host)`. Контракт `host` описан в шапке файла.
- `core/tools/*.js` — инструменты: photo, idphoto, merge, split, fill (анкета + подпись + дата), compress, clean (закраска + метаданные), audio (M4B→MP3).
- `core/lib/` — util, libs (pdf-lib, pdf.js, fontkit), signpad, editor, bgremove (убрать фон, модель в `core/vendor/bgremove/`, ~100 МБ).
- `core/vendor/` — сторонние библиотеки и шрифт DejaVuSans.
- `tests/web/run.py` — Playwright-тест всех инструментов в браузере. Веб-сервер не нужен: файлы отдаёт сам Playwright. Нужны `pip install playwright` + `python -m playwright install chromium` и poppler (`brew install poppler`). Запуск из корня: `python3 tests/web/run.py`. Результаты в `/tmp/yh-out`. Шаг «убрать фон» ~10–20 с.

- `desktop/` — оболочка для Мака: `main.js`, `preload.cjs`, `web/`, тест `test/smoke.mjs`, сборка `scripts/build-mac.sh --clean`.
- После работы на Маке не оставлять лишнего: временные установки и кэши удалять (`--clean` у сборки).

## Добавить инструмент
Написать `core/tools/x.js` (`export default {id, group, icon, title, mount(root, ctx)}`) и добавить в `TOOLS` в `core/index.js`. Если нужен Мак — `needs: 'native'`.
