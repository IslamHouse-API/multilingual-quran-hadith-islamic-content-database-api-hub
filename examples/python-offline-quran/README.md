# Offline Quran

Reads and searches any QuranEnc translation without internet, and replaces the saved copy when a new version is released. One file, no packages to install.

```bash
python quran.py list en
python quran.py read english_saheeh 2:255
python quran.py search english_saheeh patience
python quran.py update
```

## Use the same database in your app

Each translation is a ZIP archive that contains a ready SQLite file. Unzip it, then put the `.sqlite` file in your Android, iOS, Flutter or desktop app as it is:

```sql
SELECT translation, footnotes FROM translations WHERE sura = 2 AND aya = 255;
```

| Column | Meaning |
|---|---|
| `id` | Number of the verse from 1 to 6236 |
| `sura`, `aya` | Surah and verse |
| `translation` | The text of the translation. In the databases it begins with the verse number, such as `(255)`; the API gives it without the number |
| `footnotes` | The translator's notes. `[1]` in the text points to `[1]` here |

The address of the ZIP archive is `database_url` in [`/translations/list`](https://quranenc.com/api/v1/translations/list). The Arabic text and its font are in the [official package](https://quranenc.com/downloads/assets/Hafs_20.zip).

## Keep it up to date

Translations are corrected all the time. The example does what every app should do:

1. It saves the version next to the database.
2. It compares it with [`/translations/updates?key=…`](https://quranenc.com/api/v1/translations/updates?key=english_saheeh), which is a very small request.
3. It downloads again only when the version is different, and keeps the old copy until the new one is complete.

## "403 Forbidden"?

The server refuses the default name of Python's `urllib`. Send your own `User-Agent`, as `quran.py` does here, or use the `requests` package. With pandas: `pd.read_csv(url, storage_options={"User-Agent": "my-app/1.0"})`.
