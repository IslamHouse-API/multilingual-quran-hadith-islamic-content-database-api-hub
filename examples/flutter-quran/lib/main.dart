import 'dart:async';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';

import 'quran_api.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    final folder = await getApplicationSupportDirectory();
    runApp(QuranApp(QuranApi(http.Client(), folder)));
  } catch (_) {
    runApp(
      const MaterialApp(
        home: Scaffold(
          body: Center(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Text(
                'The app could not open its storage folder. Restart the app or reinstall it.',
                textAlign: TextAlign.center,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class QuranApp extends StatelessWidget {
  const QuranApp(this.api, {super.key});
  final QuranApi api;

  @override
  Widget build(BuildContext context) {
    ThemeData theme(Brightness brightness) => ThemeData(
      colorScheme: ColorScheme.fromSeed(
        seedColor: const Color(0xFF0B70B5),
        brightness: brightness,
      ),
    );
    return MaterialApp(
      title: 'Quran',
      theme: theme(Brightness.light),
      darkTheme: theme(Brightness.dark),
      home: HomePage(api),
    );
  }
}

class HomePage extends StatefulWidget {
  const HomePage(this.api, {super.key});
  final QuranApi api;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  late Future<(List<Translation>, List<String>, List<String>)> _data = _load();
  Translation? _chosen;

  Future<(List<Translation>, List<String>, List<String>)> _load() async {
    final results = await Future.wait<dynamic>([
      widget.api.translations(),
      widget.api.surahNames('en'),
      widget.api.surahNames('ar'),
    ]);
    final all = results[0] as List<Translation>;
    final names = results[1] as List<String>;
    final arabicNames = results[2] as List<String>;
    if (all.isEmpty) throw StateError('No translations are available.');
    if (names.length != 114 || arabicNames.length != 114) {
      throw StateError('Surah names are incomplete.');
    }
    return (all, names, arabicNames);
  }

  /// The first translation in the language of the phone, or an English one.
  Translation _initial(List<Translation> all) {
    final language =
        WidgetsBinding.instance.platformDispatcher.locale.languageCode;
    return all.firstWhere(
      (entry) => entry.language == language,
      orElse: () => all.firstWhere(
        (entry) => entry.key == 'english_saheeh',
        orElse: () => all.first,
      ),
    );
  }

  Future<void> _choose(List<Translation> available) async {
    final all = [...available]..sort((a, b) => a.title.compareTo(b.title));
    final picked = await showModalBottomSheet<Translation>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (context) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: .7,
        maxChildSize: .95,
        builder: (context, controller) => ListView.builder(
          controller: controller,
          itemCount: all.length,
          itemBuilder: (context, index) => ListTile(
            title: Text(all[index].title),
            selected: all[index].key == _chosen!.key,
            onTap: () => Navigator.pop(context, all[index]),
          ),
        ),
      ),
    );
    if (!mounted || picked == null) return;
    setState(() => _chosen = picked);
  }

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: _data,
    builder: (context, snapshot) {
      final data = snapshot.data;
      if (snapshot.connectionState == ConnectionState.waiting || data == null) {
        return Scaffold(
          appBar: AppBar(title: const Text('Quran')),
          body: Waiting(
            error: snapshot.connectionState == ConnectionState.waiting
                ? null
                : snapshot.error,
            retry: () => setState(() => _data = _load()),
          ),
        );
      }
      final (all, names, arabicNames) = data;
      final translation = _chosen ??= _initial(all);
      return Scaffold(
        appBar: AppBar(
          title: const Text('Quran'),
          bottom: PreferredSize(
            preferredSize: const Size.fromHeight(56),
            child: ListTile(
              leading: const Icon(Icons.translate),
              title: Text(
                translation.title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              trailing: const Icon(Icons.expand_more),
              onTap: () => _choose(all),
            ),
          ),
        ),
        body: ListView.builder(
          itemCount: names.length,
          itemBuilder: (context, index) => ListTile(
            leading: SizedBox(
              width: 32,
              child: Text('${index + 1}', textAlign: TextAlign.end),
            ),
            title: Text(names[index]),
            trailing: Text(
              arabicNames[index],
              textDirection: TextDirection.rtl,
              style: const TextStyle(fontFamily: 'Hafs', fontSize: 22),
            ),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(
                builder: (context) =>
                    SurahPage(widget.api, translation, index + 1, names[index]),
              ),
            ),
          ),
        ),
      );
    },
  );
}

class SurahPage extends StatefulWidget {
  const SurahPage(
    this.api,
    this.translation,
    this.number,
    this.name, {
    super.key,
  });
  final QuranApi api;
  final Translation translation;
  final int number;
  final String name;

  @override
  State<SurahPage> createState() => _SurahPageState();
}

class _SurahPageState extends State<SurahPage> {
  late Future<List<Verse>> _verses = _load();
  Future<List<Verse>> _load() =>
      widget.api.surah(widget.translation, widget.number);

  // It opens every surah but two: in Al-Fatihah it is the first verse, and At-Tawbah has none.
  bool get _basmala => widget.number != 1 && widget.number != 9;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.name)),
    body: FutureBuilder(
      future: _verses,
      builder: (context, snapshot) {
        final verses = snapshot.data;
        if (snapshot.connectionState == ConnectionState.waiting ||
            verses == null) {
          return Waiting(
            error: snapshot.connectionState == ConnectionState.waiting
                ? null
                : snapshot.error,
            retry: () => setState(() => _verses = _load()),
          );
        }
        return SelectionArea(
          child: ListView.separated(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
            itemCount: verses.length + 2,
            separatorBuilder: (context, index) => index == 0
                ? const SizedBox.shrink()
                : const Divider(height: 40),
            itemBuilder: (context, index) => switch (index) {
              0 =>
                _basmala
                    ? const Padding(
                        padding: EdgeInsets.symmetric(vertical: 12),
                        child: Text(
                          'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ',
                          textAlign: TextAlign.center,
                          textDirection: TextDirection.rtl,
                          style: TextStyle(fontFamily: 'Hafs', fontSize: 26),
                        ),
                      )
                    : const SizedBox.shrink(),
              // Naming the source, the translator and the version is the condition for using the text.
              _ when index > verses.length => Text(
                'QuranEnc.com, ${widget.translation.title}, version ${widget.translation.version}',
                style: Theme.of(context).textTheme.bodySmall,
              ),
              _ => VerseView(verses[index - 1], widget.translation),
            },
          ),
        );
      },
    ),
  );
}

class VerseView extends StatelessWidget {
  const VerseView(this.verse, this.translation, {super.key});
  final Verse verse;
  final Translation translation;

  @override
  Widget build(BuildContext context) {
    final direction = translation.rightToLeft
        ? TextDirection.rtl
        : TextDirection.ltr;
    final style = Theme.of(context).textTheme;
    // The Quran font draws the circle around a number written in Arabic digits.
    final number = verse.number
        .toString()
        .split('')
        .map((digit) => '٠١٢٣٤٥٦٧٨٩'[int.parse(digit)])
        .join();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          '${verse.arabic} $number',
          textDirection: TextDirection.rtl,
          style: const TextStyle(fontFamily: 'Hafs', fontSize: 28, height: 1.9),
        ),
        const SizedBox(height: 12),
        Text(
          verse.translation,
          textDirection: direction,
          style: style.bodyLarge?.copyWith(height: 1.6),
        ),
        if (verse.footnotes.isNotEmpty)
          ExpansionTile(
            title: Text('Footnotes', style: style.labelLarge),
            tilePadding: EdgeInsets.zero,
            shape: const Border(),
            children: [
              SizedBox(
                width: double.infinity,
                child: Text(
                  verse.footnotes,
                  textDirection: direction,
                  style: style.bodyMedium?.copyWith(height: 1.6),
                ),
              ),
            ],
          ),
      ],
    );
  }
}

class Waiting extends StatelessWidget {
  const Waiting({this.error, required this.retry, super.key});
  final Object? error;
  final VoidCallback retry;

  bool get _connectionError =>
      error is IOException ||
      error is TimeoutException ||
      error is http.ClientException;

  @override
  Widget build(BuildContext context) => Center(
    child: error == null
        ? const CircularProgressIndicator()
        : Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  _connectionError
                      ? 'QuranEnc.com could not be reached. Check your connection.'
                      : 'Something went wrong while loading the text.',
                  textAlign: TextAlign.center,
                ),
                if (!_connectionError && error != null) ...[
                  const SizedBox(height: 8),
                  Text(
                    '$error',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
                const SizedBox(height: 16),
                FilledButton(onPressed: retry, child: const Text('Try again')),
              ],
            ),
          ),
  );
}
