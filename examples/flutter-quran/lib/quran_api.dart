import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

class Translation {
  Translation(Map<String, dynamic> json)
    : key = json['key'],
      title = json['title'],
      version = json['version'],
      language = json['language_iso_code'],
      rightToLeft = json['direction'] == 'rtl';

  final String key, title, version, language;
  final bool rightToLeft;
}

class Verse {
  // Numbers arrive as text: "255", not 255.
  Verse(Map<String, dynamic> json)
    : number = int.parse(json['aya']),
      arabic = json['arabic_text'],
      translation = json['translation'],
      footnotes = json['footnotes'] ?? '';

  final int number;
  final String arabic, translation, footnotes;
}

/// Reads from the QuranEnc API and keeps every answer in a file, so what was opened once also opens without internet.
class QuranApi {
  QuranApi(this.client, this.folder);

  static const address = 'https://quranenc.com/api/v1';
  final http.Client client;
  final Directory folder;

  Future<List<Translation>> translations() async {
    final answer = await _get(
      '/translations/list',
      'translations',
      keep: const Duration(days: 1),
    );
    return [for (final entry in answer['translations']) Translation(entry)];
  }

  /// The names of the 114 surahs: index 0 is Al-Fatihah.
  Future<List<String>> surahNames(String language) async {
    final answer = await _get(
      '/translations/sowar_names?iso_code=$language',
      'names-$language',
      keep: const Duration(days: 30),
    );
    return [for (var number = 1; number <= 114; number++) answer['$number']];
  }

  Future<List<Verse>> surah(Translation translation, int number) async {
    // The version is part of the file name: when the reviewers publish a new version, the surah is downloaded again.
    final answer = await _get(
      '/translation/sura/${translation.key}/$number',
      '${translation.key}-${translation.version}-$number',
    );
    return [for (final verse in answer['result']) Verse(verse)];
  }

  Future<dynamic> _get(String path, String name, {Duration? keep}) async {
    final file = File('${folder.path}/$name.json');
    final saved = await file.exists();
    final fresh =
        saved &&
        (keep == null ||
            DateTime.now().difference(await file.lastModified()) < keep);
    if (fresh) return jsonDecode(await file.readAsString());
    try {
      final response = await client
          .get(Uri.parse('$address$path'))
          .timeout(const Duration(seconds: 20));
      if (response.statusCode != 200)
        throw http.ClientException(
          'QuranEnc.com answered ${response.statusCode}',
        );
      final text = utf8.decode(response.bodyBytes);
      final answer = jsonDecode(text);
      await file.writeAsString(text);
      return answer;
    } catch (_) {
      // Without internet, an older copy is better than an error.
      if (saved) return jsonDecode(await file.readAsString());
      rethrow;
    }
  }
}
