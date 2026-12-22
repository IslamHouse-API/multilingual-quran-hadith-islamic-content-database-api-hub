// A verse, a hadith and the newest books, in the language you choose:
//   npm start            English
//   npm start fr         any other language code
import { IslamicContentSdk } from "islamic-content-sdk";

// The package describes what you send. These types describe the parts of the answers used below.
type Translation = { key: string; title: string; version: string };
type Verse = { arabic_text: string; translation: string; footnotes: string | null };
type Hadith = { id: string; hadeeth: string; grade: string; attribution: string };
type Book = { title: string; prepared_by: { title: string | null }[]; attachments: { url: string; extension_type: string }[] };

const language = process.argv[2] ?? "en";
const sdk = new IslamicContentSdk();

const { translations }: { translations: Translation[] } = await sdk.quranenc.translationList({ language });
const [translation] = translations;
if (translation) {
  const { result }: { result: Verse } = await sdk.quranenc.translationAya(translation.key, 94, 6);
  print("Quran 94:6", result.arabic_text, result.translation, `QuranEnc.com, ${translation.title}, version ${translation.version}`);
}

const hadith: Hadith = await sdk.hadeethenc.hadithDetails({ id: 4560, language });
print("Hadith", hadith.hadeeth, `HadeethEnc.com, ${hadith.grade}, ${hadith.attribution}`);

const books: { data: Book[] } = await sdk.islamhouse.items.listItems("books", language, language, 1, 3);
print("Newest books", ...books.data.map((book) => {
  const people = book.prepared_by.map((person) => person.title).filter(Boolean).join(", ");
  return `${book.title}${people ? `\n  ${people}` : ""}\n  ${book.attachments[0]?.url ?? "no file"}`;
}));

function print(title: string, ...parts: string[]) {
  console.log(`\n${title}\n${"-".repeat(title.length)}\n${parts.join("\n\n")}`);
}
