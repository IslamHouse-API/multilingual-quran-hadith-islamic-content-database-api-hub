# Recipes

Short answers to what developers ask most. Every address below works as it is: open it in the browser first, then change it.

**Quran:** [translations](#which-translations-exist) · [a verse or a surah](#a-verse-or-a-whole-surah) · [footnotes](#footnotes) · [surah names](#surah-names) · [audio](#audio-of-a-translation) · [Arabic font](#show-the-arabic-text-correctly)<br>
**Hadith:** [one or many](#one-hadith-or-many) · [by topic](#hadiths-of-a-topic) · [search](#search) · [with the Arabic text](#show-the-arabic-beside-the-translation)<br>
**Library:** [lists](#books-articles-audio-and-video) · [files](#files-of-an-item) · [topics](#items-of-a-topic)<br>
**All:** [without internet](#work-without-internet) · [keep a copy up to date](#keep-a-copy-up-to-date) · [when something does not work](#when-something-does-not-work)

---

## Quran

Base address: `https://quranenc.com/api/v1`

### Which translations exist?

<https://quranenc.com/api/v1/translations/list> returns all of them. Add a language to narrow the list: <https://quranenc.com/api/v1/translations/list/fr>.

The fields you will need: `key` (used in every other request), `title`, `direction` (`rtl` or `ltr`), `version`, `last_update`.

### A verse or a whole surah

- One verse: <https://quranenc.com/api/v1/translation/aya/english_saheeh/2/255>
- A whole surah: <https://quranenc.com/api/v1/translation/sura/english_saheeh/112>

The answer is in `result`, with `arabic_text`, `translation` and `footnotes`. One request for a surah is much faster than a request for each verse.

### Footnotes

A mark such as `[1]` in `translation` points to the note that begins with `[1]` in `footnotes`. Show the notes when you can: translators use them to explain words that have no exact equivalent.

If your design has no place for notes, ask for the text without the marks: <https://quranenc.com/api/v1/translation/aya/english_saheeh/2/3?without_footnotes_symbols=1>.

### Surah names

<https://quranenc.com/api/v1/translations/sowar_names?iso_code=en>. The languages that have names are in <https://quranenc.com/api/v1/translations/sowar_locales>.

### Audio of a translation

Some translations are also recorded, verse by verse. They have an `audio_path` in the list of translations. Add three digits for the surah, three for the verse, and `.mp3`:

```text
https://d.quranenc.com/data/audio/english_rwwad/002255.mp3
```

### Show the Arabic text correctly

`arabic_text` uses Quranic signs that most fonts do not have. Use the [official Hafs font](https://quranenc.com/downloads/assets/Hafs_20.zip): the package has the font for the web (`woff2`) and for apps (`ttf`), and the whole Arabic text in one CSV file. The font also draws the circle around a verse number when the number is written in Arabic digits.

---

## Hadith

Base address: `https://hadeethenc.com/api/v1`

### One hadith or many

- One: <https://hadeethenc.com/api/v1/hadeeths/one?language=en&id=4560>
- Several in one request: <https://hadeethenc.com/api/v1/hadeeths/multiple?language=en&ids=4560,2962>

A hadith comes with its `grade`, `attribution` (who narrated it), `explanation` and `hints` (lessons). Show the grade and the attribution with the text.

### Hadiths of a topic

1. The main topics: <https://hadeethenc.com/api/v1/categories/roots?language=en>. All topics: <https://hadeethenc.com/api/v1/categories/list?language=en>.
2. The hadiths of a topic: <https://hadeethenc.com/api/v1/hadeeths/list?language=en&category_id=5&page=1&per_page=20>. The number of pages is in `meta.last_page`.

### Search

<https://hadeethenc.com/api/v1/hadeeths/search?language=en&phrase=mercy>

The phrase has 3 to 120 characters. In Arabic it matches with or without diacritics. When nothing is found, the answer is `204` with no content, so check the status before you read the JSON.

### Show the Arabic beside the translation

Each answer also has `hadeeth_ar`, `explanation_ar`, `grade_ar` and `attribution_ar`, so no second request is needed.

---

## Library

Base address: `https://api3.islamhouse.com/v3/paV29H2gm56kvLPy`. The key in the address is public: use it as it is.

Most addresses have two languages: the first is the language of titles and labels, the second is the language of the content itself. Write the same code twice unless you need them to differ.

### Books, articles, audio and video

[`/main/books/en/en/1/20/json`](https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main/books/en/en/1/20/json) means: books, English, English content, page 1, 20 items.

- Types: `books`, `articles`, `audios`, `videos`, `fatwa`, `khotab`, `poster`, `apps`, and `showall` for everything.
- A page has 50 items at most. The number of pages is in `links.pages_number`.
- How many items a language has, by type: [`/main/sitecontent/fr/fr/json`](https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main/sitecontent/fr/fr/json).
- What was added lately: [`/main/get-latest/month/showall/en/en/1/20/json`](https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main/get-latest/month/showall/en/en/1/20/json).

### Files of an item

Each item has `attachments` with `url`, `extension_type` (PDF, DOCX, EPUB, MP3, MP4 and others) and `size`. Link to the file at its address: when a book is corrected, your readers get the corrected copy.

### Items of a topic

1. The tree of topics: [`/main/get-object-category-tree/en/json`](https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main/get-object-category-tree/en/json).
2. The items of one: [`/main/get-category-items/5366/showall/en/en/1/20/json`](https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main/get-category-items/5366/showall/en/en/1/20/json).

---

## Work without internet

Do not collect the content request by request. Ready databases exist:

| Content | Ready file | Other formats |
|---|---|---|
| A Quran translation | ZIP with a SQLite database, from `database_url` in [the list](https://quranenc.com/api/v1/translations/list) | CSV, XML and Excel in the same list; PDF and EPUB for some |
| All hadiths of a language | ZIP with a SQLite database: `https://hadeethenc.com/en/browse/download/en/sqlite` (change the second `en`) | [CSV, Excel and PDF](https://hadeethenc.com/en/home#downloads) |
| The Arabic text of the Quran with its font | | [CSV and font package](https://quranenc.com/downloads/assets/Hafs_20.zip) |

Both ready files are ZIP archives: unzip the `.sqlite` file inside before opening it.

```sql
-- Quran translation
SELECT translation, footnotes FROM translations WHERE sura = 2 AND aya = 255;

-- Hadiths of a topic
SELECT h.title, h.hadeeth, h.grade, h.attribution
FROM hadeeths h JOIN category_hadeeth c ON c.hadeeth_id = h.id
WHERE c.category_id = 554;
```

The [Python example](../examples/python-offline-quran) shows the whole cycle: download, read, search and update.

## Keep a copy up to date

Reviewers correct the texts continuously. Save the version with your copy, then compare it from time to time, for example once a week:

<https://quranenc.com/api/v1/translations/updates?key=english_saheeh>

Download again only if `version` is different, and replace the old copy only after the new one is complete.

For the text you ask for online, save the answers for a day. Your app becomes faster and keeps working when the connection is weak.

---

## When something does not work

| What you see | Reason and solution |
|---|---|
| `403 Forbidden` in Python | The servers refuse the default name of `urllib`. Send your own `User-Agent`, or use `requests` or the [community package](https://pypi.org/project/islamic-content-sdk/) (not reviewed by IslamHouse.com). In pandas: `pd.read_csv(url, storage_options={"User-Agent": "my-app/1.0"})` |
| Empty boxes in the Arabic text | The font has no Quranic signs. Use the [official font](#show-the-arabic-text-correctly) |
| Strange characters in Flutter | Read the answer as UTF-8: `jsonDecode(utf8.decode(response.bodyBytes))` |
| A comparison with a number is always false | QuranEnc and HadeethEnc send numbers as text: `"255"`, not `255` |
| `404` | There is no such translation key, verse, hadith or language. Check the spelling of the key in the list |
| `{"error":"Error: There is no Data"}` with status `200` | IslamHouse has nothing for this request. Check for `error` before you read `data` |
| The answer is an HTML page | The page number is past the last one. Check `links.pages_number` |
| It works on your computer but not on the phone | On Android, add the `INTERNET` permission to `AndroidManifest.xml` |

Still stuck? [Ask in Discussions](https://github.com/IslamHouse-API/multilingual-quran-hadith-islamic-content-database-api-hub/discussions) and write the address you called and the answer you got.
