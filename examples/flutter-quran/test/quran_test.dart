import 'dart:convert';
import 'dart:io';

import 'package:flutter_quran/main.dart';
import 'package:flutter_quran/quran_api.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  late Directory folder;
  late List<String> asked;
  var online = true;
  var version = '1.0.0';

  // A stand-in for the API with the same shape of answers, so the tests need no internet.
  final server = MockClient((request) async {
    if (!online) throw const SocketException('no internet');
    final path = request.url.path.replaceFirst('/api/v1', '');
    asked.add(path);
    final answer = switch (path) {
      '/translations/list' => {
        'translations': [
          {
            'key': 'english_saheeh',
            'title': 'English Translation',
            'version': version,
            'language_iso_code': 'en',
            'direction': 'ltr',
          },
        ],
      },
      '/translations/sowar_names' => {
        for (var i = 1; i <= 114; i++)
          '$i': '${request.url.queryParameters['iso_code']} $i',
      },
      _ => {
        'result': [
          {
            'aya': '1',
            'arabic_text': 'قُلۡ هُوَ ٱللَّهُ أَحَدٌ',
            'translation': 'Say, "He is Allāh, [who is] One,[1]',
            'footnotes': '[1] Alone, without another.',
          },
        ],
      },
    };
    return http.Response.bytes(
      utf8.encode(jsonEncode(answer)),
      200,
      headers: {'content-type': 'application/json'},
    );
  });

  setUp(() async {
    folder = await Directory.systemTemp.createTemp('quran');
    asked = [];
    online = true;
    version = '1.0.0';
  });
  tearDown(() => folder.delete(recursive: true));

  test('a surah that was opened once opens again without internet', () async {
    final api = QuranApi(server, folder);
    final translation = (await api.translations()).single;
    await api.surah(translation, 112);
    online = false;
    final verses = await api.surah(translation, 112);
    expect(verses.single.translation, contains('Allāh'));
    await expectLater(
      api.surah(translation, 2),
      throwsA(isA<SocketException>()),
    );
  });

  test('a new version of the translation is downloaded again', () async {
    final api = QuranApi(server, folder);
    await api.surah((await api.translations()).single, 112);
    version = '1.0.1';
    await File('${folder.path}/translations.json')
        .delete(); // as if a day had passed
    await api.surah((await api.translations()).single, 112);
    expect(
      asked.where((path) => path.startsWith('/translation/sura')),
      hasLength(2),
    );
  });

  test('a damaged saved answer is downloaded again', () async {
    final api = QuranApi(server, folder);
    final translation = (await api.translations()).single;
    await File('${folder.path}/english_saheeh-1.0.0-112.json')
        .writeAsString('{not json');
    final verses = await api.surah(translation, 112);
    expect(verses.single.translation, contains('Allāh'));
    expect(
      asked.where((path) => path.startsWith('/translation/sura')),
      hasLength(1),
    );
  });

  test('a translation entry with an unexpected key is rejected', () async {
    final bad = MockClient(
      (request) async => http.Response(
        jsonEncode({
          'translations': [
            {
              'key': '../escape',
              'title': 'X',
              'version': '1.0.0',
              'language_iso_code': 'en',
              'direction': 'ltr',
            },
          ],
        }),
        200,
        headers: {'content-type': 'application/json'},
      ),
    );
    await expectLater(
      QuranApi(bad, folder).translations(),
      throwsA(isA<FormatException>()),
    );
  });

  test('an empty title is rejected before it can be cached', () async {
    final bad = MockClient(
      (request) async => http.Response(
        jsonEncode({
          'translations': [
            {
              'key': 'english_saheeh',
              'title': '',
              'version': '1.0.0',
              'language_iso_code': 'en',
              'direction': 'ltr',
            },
          ],
        }),
        200,
        headers: {'content-type': 'application/json'},
      ),
    );
    await expectLater(
      QuranApi(bad, folder).translations(),
      throwsA(isA<FormatException>()),
    );
  });

  test('a verse with an empty translation is rejected', () async {
    final bad = MockClient(
      (request) async => http.Response(
        jsonEncode({
          'result': [
            {
              'aya': '1',
              'arabic_text': 'x',
              'translation': '',
              'footnotes': '',
            },
          ],
        }),
        200,
        headers: {'content-type': 'application/json'},
      ),
    );
    final translation = Translation({
      'key': 'english_saheeh',
      'title': 'T',
      'version': '1.0.0',
      'language_iso_code': 'en',
      'direction': 'ltr',
    });
    await expectLater(
      QuranApi(bad, folder).surah(translation, 112),
      throwsA(isA<FormatException>()),
    );
  });

  test('an empty translation list is rejected', () async {
    final bad = MockClient(
      (request) async => http.Response(
        jsonEncode({'translations': []}),
        200,
        headers: {'content-type': 'application/json'},
      ),
    );
    await expectLater(
      QuranApi(bad, folder).translations(),
      throwsA(isA<FormatException>()),
    );
  });

  test('an empty verse list is rejected instead of cached', () async {
    final bad = MockClient(
      (request) async => http.Response(
        jsonEncode({'result': []}),
        200,
        headers: {'content-type': 'application/json'},
      ),
    );
    final translation = Translation({
      'key': 'english_saheeh',
      'title': 'T',
      'version': '1.0.0',
      'language_iso_code': 'en',
      'direction': 'ltr',
    });
    await expectLater(
      QuranApi(bad, folder).surah(translation, 112),
      throwsA(isA<FormatException>()),
    );
  });

  test('a zero or negative verse number is rejected', () async {
    final bad = MockClient(
      (request) async => http.Response(
        jsonEncode({
          'result': [
            {
              'aya': '0',
              'arabic_text': 'x',
              'translation': 'y',
              'footnotes': '',
            },
          ],
        }),
        200,
        headers: {'content-type': 'application/json'},
      ),
    );
    final translation = Translation({
      'key': 'english_saheeh',
      'title': 'T',
      'version': '1.0.0',
      'language_iso_code': 'en',
      'direction': 'ltr',
    });
    await expectLater(
      QuranApi(bad, folder).surah(translation, 112),
      throwsA(isA<FormatException>()),
    );
  });

  testWidgets('shows the surah with its footnotes and names the source', (
    tester,
  ) async {
    // Reading files is real work outside the test clock, so the test gives it real time until the text appears.
    Future<void> waitFor(Finder finder) async {
      for (var i = 0; i < 100 && finder.evaluate().isEmpty; i++) {
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 20)),
        );
        await tester.pump(const Duration(milliseconds: 20));
      }
      expect(finder, findsWidgets);
    }

    await tester.pumpWidget(QuranApp(QuranApi(server, folder)));
    await waitFor(find.text('en 1'));
    await tester.scrollUntilVisible(find.text('en 112'), 600);
    await tester.tap(find.text('en 112'));
    await waitFor(find.textContaining('Say, "He is Allāh'));
    await tester.pumpAndSettle();
    expect(
      find.text('QuranEnc.com, English Translation, version 1.0.0'),
      findsOneWidget,
    );
    await tester.tap(find.text('Footnotes'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Alone, without another'), findsOneWidget);
  });
}
