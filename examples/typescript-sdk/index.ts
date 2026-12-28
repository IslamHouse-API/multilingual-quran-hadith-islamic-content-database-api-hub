// A verse, a hadith and the newest books, in the language you choose:
//   npm start            English
//   npm start fr         another language code, such as fr or ar
import { IslamicContentSdk } from "islamic-content-sdk";

// The package describes what you send. These types describe the parts of the answers used below.
type Translation = { key: string; title: string; version: string };
type Verse = { arabic_text?: string; translation?: string };
type Hadith = { hadeeth?: string; grade?: string; attribution?: string };
type Book = { title?: string | null; prepared_by?: { title?: string | null }[]; attachments?: { url?: string }[] };

const language = (process.argv[2] ?? "en").trim().toLowerCase();
if (!/^[a-z]{2,3}$/i.test(language)) {
  console.error('Write a language code such as en or fr: npm start fr');
  process.exit(1);
}
const sdk = new IslamicContentSdk();
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;
const clean = (value: unknown): string => String(value ?? "").replace(CONTROL, "");

try {
  const list = await sdk.quranenc.translationList({ language });
  const translations: Translation[] = Array.isArray(list?.translations) ? list.translations : [];
  const translation = translations[0];
  if (!translation) {
    print("Quran 94:6", `No Quran translation was found for "${language}".`);
  } else {
    const answer = await sdk.quranenc.translationAya(translation.key, 94, 6);
    const verse: Verse | undefined = answer?.result;
    if (verse?.arabic_text && verse.translation) {
      print("Quran 94:6", verse.arabic_text, verse.translation, `QuranEnc.com, ${translation.title}, version ${translation.version}`);
    } else {
      print("Quran 94:6", "QuranEnc.com returned no verse.");
    }
  }
} catch (error) {
  print("Quran 94:6", `Could not read QuranEnc.com: ${message(error)}`);
}

try {
  const hadith: Hadith = await sdk.hadeethenc.hadithDetails({ id: 4560, language });
  const credit = [hadith?.grade, hadith?.attribution].filter((value): value is string => typeof value === "string" && value.length > 0).join(", ");
  if (hadith?.hadeeth) print("Hadith", hadith.hadeeth, ["HadeethEnc.com", credit].filter(Boolean).join(", "));
  else print("Hadith", `No hadith was found for "${language}".`);
} catch (error) {
  print("Hadith", `Could not read HadeethEnc.com: ${message(error)}`);
}

try {
  const books: { error?: string; data?: Book[] } = await sdk.islamhouse.items.listItems("books", language, language, 1, 3);
  const items = Array.isArray(books?.data) ? books.data.filter((book): book is Book => Boolean(book) && typeof book === "object") : [];
  if (books?.error || items.length === 0) {
    print("Newest books", `No books were found for "${language}".`);
  } else {
    print("Newest books", ...items.map((book) => {
      const people = (Array.isArray(book.prepared_by) ? book.prepared_by : [])
        .map((person) => person?.title)
        .filter((value): value is string => typeof value === "string" && value.length > 0)
        .join(", ");
      const file = Array.isArray(book.attachments) && typeof book.attachments[0]?.url === "string" ? book.attachments[0].url : undefined;
      const title = typeof book.title === "string" ? book.title : "";
      return `${title}${people ? `\n  ${people}` : ""}\n  ${file ?? "no file"}`;
    }));
  }
} catch (error) {
  print("Newest books", `Could not read IslamHouse.com: ${message(error)}`);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function print(title: string, ...parts: string[]) {
  console.log(`\n${clean(title)}\n${"-".repeat(clean(title).length)}\n${parts.map(clean).join("\n\n")}`);
}
