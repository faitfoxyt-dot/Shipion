# Шпион

Игра на одном телефоне: веб-версия Android-игры «Шпион» 1.7 для iPhone. Работает офлайн.

**Установка:** открыть https://faitfoxyt-dot.github.io/Shipion/ в Safari → «Поделиться» → «На экран „Домой“».

- `app.js` — экраны и эффекты, `logic.js` — правила, `packs.js` — слова (собирает `tools/packs.py`), `sw.js` — офлайн.
- Тесты: `node tests/logic.test.js`.
- Новая версия: поменять номер в `sw.js` (`CACHE` и `?v=`) и в `index.html`, иначе телефоны останутся на старой.
