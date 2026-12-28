# Quran reader page

A complete reader in one page: every QuranEnc translation, footnotes, a link to each verse, light and dark colours, and the place you stopped at. No packages and no build step.

**[Open it](https://islamhouse-api.github.io/multilingual-quran-hadith-islamic-content-database-api-hub/examples/web-quran-reader/)**

## Run it on your computer

```bash
python -m http.server 8000 --bind 127.0.0.1
```

Then open <http://localhost:8000>. Run the command from this folder so only its files are served. Opening the file directly does not work, because browsers do not load JavaScript modules from `file://` addresses.

## How it works

| Request | What it gives |
|---|---|
| `GET /translations/list` | All translations with their direction, version and last update |
| `GET /translations/sowar_names?iso_code=en` | Surah names |
| `GET /translations/sowar_names?iso_code=ar` | Arabic surah names |
| `GET /translation/sura/{key}/{sura}` | The Arabic text, the translation and the footnotes of a surah |

## Ideas for the next step

- Play audio for the translations that have it: `https://d.quranenc.com/data/audio/{key}/002255.mp3`.
- Make it work without internet by storing each surah you open. The [offline example](../python-offline-quran) shows the ready-made databases.
- Publish it for free with GitHub Pages.

The font is the official [Hafs font package](https://quranenc.com/downloads/assets/Hafs_20.zip) offered by QuranEnc. It matches the characters in `arabic_text`; many other fonts show some of them as empty boxes.
