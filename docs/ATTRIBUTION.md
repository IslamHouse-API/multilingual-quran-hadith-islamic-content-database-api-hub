# Naming the source

The content is free. In return, people who read it in your app should know where it comes from and who translated it. Copy what suits your design: the wording and the badges are ready.

## What to write

| Content | Beside the text | In "About" or the footer |
|---|---|---|
| Quran translation | QuranEnc.com, *translation title*, version *1.1.2* | Quran translations: QuranEnc.com |
| Hadith | HadeethEnc.com, *grade*, *attribution* | Hadiths and their explanations: HadeethEnc.com |
| Book, article, audio or video | *Author or translator*, IslamHouse.com | Books and media: IslamHouse.com |

`title`, `version`, `grade` and `attribution` come with the API answers, so the line can be written by code and stays correct after an update.

In other languages: «المصدر: QuranEnc.com» · « Source : QuranEnc.com » · «Kaynak: QuranEnc.com» · «Sumber: QuranEnc.com».

## Badges

| | English | Arabic |
|---|---|---|
| QuranEnc | ![Quran translations: QuranEnc.com](../assets/badges/quranenc.svg) | ![ترجمات معاني القرآن: QuranEnc.com](../assets/badges/quranenc-ar.svg) |
| HadeethEnc | ![Hadith: HadeethEnc.com](../assets/badges/hadeethenc.svg) | ![الأحاديث: HadeethEnc.com](../assets/badges/hadeethenc-ar.svg) |
| IslamHouse | ![Content: IslamHouse.com](../assets/badges/islamhouse.svg) | ![المحتوى: IslamHouse.com](../assets/badges/islamhouse-ar.svg) |

For a website:

```html
<a href="https://quranenc.com"><img src="https://islamhouse-api.github.io/multilingual-quran-hadith-islamic-content-database-api-hub/assets/badges/quranenc.svg" alt="Quran translations: QuranEnc.com" height="32"></a>
```

For the README of your project:

```markdown
[![Quran translations: QuranEnc.com](https://islamhouse-api.github.io/multilingual-quran-hadith-islamic-content-database-api-hub/assets/badges/quranenc.svg)](https://quranenc.com)
```

Replace `quranenc` with `hadeethenc` or `islamhouse`, and add `-ar` for the Arabic badge. For a mobile app, download the SVG file.

## What the badge does not mean

It says where the text comes from. It does not say that we reviewed, approved or produced your app, so please do not present it that way.

The complete rules are in the [usage policy](../README.md#-what-is-allowed).
