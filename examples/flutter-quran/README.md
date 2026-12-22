# Quran app with Flutter

An app for Android and iOS with the 114 surahs, every QuranEnc translation, the footnotes, and light and dark colours. A surah that was opened once also opens without internet.

It needs [Flutter 3.47](https://docs.flutter.dev/get-started/install) or newer.

```bash
flutter create --platforms=android,ios --empty .
flutter run
```

The first command adds the Android and iOS folders, which are long and the same in every project, so they are not kept here. It does not touch the code.

## Before you publish

- **Android needs permission to use the internet.** Flutter adds it only while you develop, so an app that worked on your computer shows no text after publishing. Add this line above `<application` in `android/app/src/main/AndroidManifest.xml`:

  ```xml
  <uses-permission android:name="android.permission.INTERNET"/>
  ```

- Choose your own name, icon and colours.
- Keep the line that names QuranEnc.com, the translation and its version. It is the condition for using the text.

## The files

| File | What it does |
|---|---|
| `lib/quran_api.dart` | Asks the API and saves every answer. The version is part of the file name, so a corrected translation is downloaded again by itself |
| `lib/main.dart` | The list of surahs, the page of a surah and the choice of translation |
| `test/quran_test.dart` | Tests without internet: `flutter test` |
| `fonts/Hafs_20.ttf` | The official Quran font |

## Ideas for the next step

- Include a [ready database](../../docs/RECIPES.md#work-without-internet) in the app, so that it works without internet from the first moment.
- Add [the audio of a translation](../../docs/RECIPES.md#audio-of-a-translation).
- Remember the last verse that was read.
- Add hadiths: the [recipes](../../docs/RECIPES.md#hadith) have the addresses.
