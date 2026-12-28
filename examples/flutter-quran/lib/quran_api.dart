import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

final _keyPattern = RegExp(r'^[a-z0-9_]+$');
final _versionPattern = RegExp(r'^[A-Za-z0-9._-]+$');
final _languagePattern = RegExp(r'^[a-z]{2,3}$');
final _cacheNamePattern = RegExp(r'^[A-Za-z0-9._-]+$');

String _requiredText(Map<String, dynamic> json, String key) {
  final value = json[key];
  if (value is! String || value.isEmpty) {
    throw FormatException('The answer has no "$key".');
  }
  return value;
}

String _safeKey(Object? value) {
  if (value is! String || !_keyPattern.hasMatch(value)) {
    throw const FormatException('Unexpected translation key.');
  }
  return value;
}

String _safeVersion(Object? value) {
  if (value is! String ||
      !_versionPattern.hasMatch(value) ||
      value.contains('..')) {
    throw const FormatException('Unexpected translation version.');
  }
  return value;
}

String _safeLanguage(Object? value) {
  if (value is! String || !_languagePattern.hasMatch(value)) {
    throw const FormatException('Unexpected language code.');
  }
  return value;
}

int _ayahNumber(Object? value) {
  final number = int.tryParse('$value');
  if (number == null || number < 1 || number > 286) {
    throw const FormatException('Unexpected verse number.');
  }
  return number;
}

class Translation {
  Translation(Map<String, dynamic> json)
    : key = _safeKey(json['key']),
      title = _requiredText(json, 'title'),
      version = _safeVersion(json['version']),
      language = _safeLanguage(json['language_iso_code']),
      rightToLeft = json['direction'] == 'rtl';

  final String key, title, version, language;
  final bool rightToLeft;
}

class Verse {
  // Numbers arrive as text: "255", not 255.
  Verse(Map<String, dynamic> json)
    : number = _ayahNumber(json['aya']),
      arabic = _requiredText(json, 'arabic_text'),
      translation = _requiredText(json, 'translation'),
      footnotes = json['footnotes'] is String
          ? json['footnotes'] as String
          : '';

  final int number;
  final String arabic, translation, footnotes;
}

/// Reads from the QuranEnc API and keeps every answer in a file, so what was opened once also opens without internet.
class QuranApi {
  QuranApi(this.client, this.folder);

  static const address = 'https://quranenc.com/api/v1';
  static const maxAnswerBytes = 5000000;
  static int _writeVersion = 0;
  final http.Client client;
  final Directory folder;

  static bool _validTranslations(dynamic body) {
    if (body is! Map || body['translations'] is! List) return false;
    final translations = body['translations'] as List;
    if (translations.isEmpty) return false;
    return translations.every(
      (entry) =>
          entry is Map &&
          entry['key'] is String &&
          _keyPattern.hasMatch(entry['key'] as String) &&
          entry['title'] is String &&
          (entry['title'] as String).isNotEmpty &&
          entry['version'] is String &&
          _versionPattern.hasMatch(entry['version'] as String) &&
          !(entry['version'] as String).contains('..') &&
          entry['language_iso_code'] is String &&
          _languagePattern.hasMatch(entry['language_iso_code'] as String),
    );
  }

  static bool _validNames(dynamic body) {
    if (body is! Map) return false;
    for (var number = 1; number <= 114; number++) {
      if (body['$number'] is! String || (body['$number'] as String).isEmpty) {
        return false;
      }
    }
    return true;
  }

  static bool _validSurah(dynamic body) {
    if (body is! Map || body['result'] is! List) return false;
    final result = body['result'] as List;
    if (result.isEmpty) return false;
    return result.every((entry) {
      if (entry is! Map) return false;
      final aya = int.tryParse('${entry['aya']}');
      return aya != null &&
          aya >= 1 &&
          aya <= 286 &&
          entry['arabic_text'] is String &&
          (entry['arabic_text'] as String).isNotEmpty &&
          entry['translation'] is String &&
          (entry['translation'] as String).isNotEmpty &&
          (entry['footnotes'] == null || entry['footnotes'] is String);
    });
  }

  File _cacheFile(String name) {
    if (!_cacheNamePattern.hasMatch(name) ||
        name == '.' ||
        name == '..' ||
        name.startsWith('.')) {
      throw FormatException('Unexpected cache name: $name');
    }
    return File('${folder.path}/$name.json');
  }

  Future<dynamic> _readCache(File file) async {
    try {
      return jsonDecode(await file.readAsString());
    } catch (_) {
      return null;
    }
  }

  Future<List<Translation>> translations() async {
    final answer = await _get(
      '/translations/list',
      'translations',
      keep: const Duration(days: 1),
      valid: _validTranslations,
    );
    final result = <Translation>[];
    for (final entry in (answer as Map)['translations'] as List) {
      if (entry is! Map<String, dynamic>) {
        throw const FormatException('Unexpected translation entry.');
      }
      result.add(Translation(entry));
    }
    return result;
  }

  /// The names of the 114 surahs: index 0 is Al-Fatihah.
  Future<List<String>> surahNames(String language) async {
    _safeLanguage(language);
    final answer = await _get(
      '/translations/sowar_names?iso_code=${Uri.encodeQueryComponent(language)}',
      'names-$language',
      keep: const Duration(days: 30),
      valid: _validNames,
    );
    return [
      for (var number = 1; number <= 114; number++)
        (answer as Map)['$number'] as String,
    ];
  }

  Future<List<Verse>> surah(Translation translation, int number) async {
    if (number < 1 || number > 114) {
      throw RangeError.range(number, 1, 114, 'number');
    }
    // The version is part of the file name: when the reviewers publish a new version, the surah is downloaded again.
    final answer = await _get(
      '/translation/sura/${Uri.encodeComponent(translation.key)}/$number',
      '${translation.key}-${translation.version}-$number',
      valid: _validSurah,
    );
    final result = <Verse>[];
    for (final entry in (answer as Map)['result'] as List) {
      if (entry is! Map<String, dynamic>) {
        throw const FormatException('Unexpected verse entry.');
      }
      result.add(Verse(entry));
    }
    return result;
  }

  Future<dynamic> _get(
    String path,
    String name, {
    Duration? keep,
    required bool Function(dynamic value) valid,
  }) async {
    final file = _cacheFile(name);
    final exists = await file.exists();
    var reusable = false;
    if (exists) {
      if (keep == null) {
        reusable = true;
      } else {
        final age = DateTime.now().difference(await file.lastModified());
        reusable = !age.isNegative && age < keep;
      }
    }
    if (reusable) {
      final cached = await _readCache(file);
      if (valid(cached)) return cached;
    }
    try {
      final request = http.Request('GET', Uri.parse('$address$path'));
      request.followRedirects = false;
      final response = await client
          .send(request)
          .timeout(const Duration(seconds: 20));
      if (response.statusCode != 200) {
        await response.stream
            .timeout(const Duration(seconds: 20))
            .drain<void>();
        throw http.ClientException(
          'QuranEnc.com answered ${response.statusCode}',
        );
      }
      if (response.contentLength != null &&
          response.contentLength! > maxAnswerBytes) {
        await response.stream
            .timeout(const Duration(seconds: 20))
            .drain<void>();
        throw const FormatException('The answer is too large.');
      }
      final bytes = <int>[];
      await for (final chunk in response.stream.timeout(
        const Duration(seconds: 20),
      )) {
        if (bytes.length + chunk.length > maxAnswerBytes) {
          throw const FormatException('The answer is too large.');
        }
        bytes.addAll(chunk);
      }
      final text = utf8.decode(bytes);
      final answer = jsonDecode(text);
      if (!valid(answer)) {
        throw const FormatException('The answer has an unexpected shape.');
      }
      await folder.create(recursive: true);
      final temporary = File('${file.path}.tmp-$pid-${++_writeVersion}');
      await temporary.writeAsString(text, flush: true);
      try {
        await temporary.rename(file.path);
      } on FileSystemException {
        // Dart's rename does not replace an existing file on every platform (notably Windows).
        if (await temporary.exists()) {
          final backup = File('${file.path}.old-$pid-${++_writeVersion}');
          var moved = false;
          if (await file.exists()) {
            await file.rename(backup.path);
            moved = true;
          }
          try {
            await temporary.rename(file.path);
          } catch (_) {
            if (moved) await backup.rename(file.path);
            rethrow;
          }
          if (moved) await backup.delete();
        } else {
          rethrow;
        }
      }
      return answer;
    } catch (_) {
      // Without internet, an older copy is better than an error.
      if (exists) {
        final cached = await _readCache(file);
        if (valid(cached)) return cached;
      }
      rethrow;
    }
  }
}
