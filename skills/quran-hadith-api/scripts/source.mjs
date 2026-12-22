// Reads a verse or a hadith from its publisher, with the reference that must appear beside it.
//   node source.mjs verse 2:255 en                  a language, or the key of a translation such as english_saheeh
//   node source.mjs verse 112:1-4 french_montada
//   node source.mjs hadith 4560 en                  by its number
//   node source.mjs hadith "good character" en      search, up to 10 results
//   node source.mjs translations fr                 the translations of a language
// Node.js 18 or newer. Nothing to install and no key.
const QURAN = "https://quranenc.com/api/v1";
const HADITH = "https://hadeethenc.com/api/v1";

async function get(url) {
  const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
  if (response.status === 204) return [];
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
  return response.json();
}
const translations = async (language) => (await get(`${QURAN}/translations/list${language ? `/${language}` : ""}`)).translations;

async function verse(reference = "", wanted = "en") {
  const [, sura, from, to = from] = reference.match(/^(\d+):(\d+)(?:-(\d+))?$/) ?? [];
  if (!sura) throw new Error("Write the verse as 2:255 or 112:1-4.");
  const all = await translations(wanted.includes("_") ? "" : wanted);
  const chosen = wanted.includes("_") ? all.find(({ key }) => key === wanted) : all[0];
  if (!chosen) throw new Error(`No translation for "${wanted}". Run: node source.mjs translations`);
  const { result } = await get(`${QURAN}/translation/sura/${chosen.key}/${sura}`);
  const verses = result.filter(({ aya }) => Number(aya) >= Number(from) && Number(aya) <= Number(to));
  if (!verses.length) throw new Error(`Surah ${sura} has ${result.length} verses.`);
  return {
    verses: verses.map(({ aya, arabic_text, translation, footnotes }) => ({ verse: `${sura}:${aya}`, arabic_text, translation, ...(footnotes && { footnotes }) })),
    source: `${chosen.title}, version ${chosen.version}, QuranEnc.com`,
    url: `https://quranenc.com/en/browse/${chosen.key}/${sura}/${from}`,
  };
}

async function hadith(asked = "", language = "en") {
  if (!asked) throw new Error('Write a number or words to search: node source.mjs hadith "good character" en');
  if (!/^\d+$/.test(asked)) {
    const found = await get(`${HADITH}/hadeeths/search?${new URLSearchParams({ language, phrase: asked })}`);
    const list = (Array.isArray(found) ? found : found.data ?? []).slice(0, 10);
    // The site publishes a selection, so finding nothing is not a judgement on the hadith.
    return list.length ? { results: list.map(({ id, title }) => ({ id, title })), next: `node source.mjs hadith ${list[0].id} ${language}` } : { results: [], note: "Not found on HadeethEnc.com. This does not mean that a hadith is weak or fabricated." };
  }
  const one = await get(`${HADITH}/hadeeths/one?${new URLSearchParams({ language, id: asked })}`);
  return {
    hadith: one.hadeeth, arabic: one.hadeeth_ar ?? one.hadeeth, grade: one.grade, attribution: one.attribution, explanation: one.explanation,
    source: "HadeethEnc.com", url: `https://hadeethenc.com/${language}/browse/hadith/${asked}`,
  };
}

const commands = { verse, hadith, translations: async (language) => (await translations(language)).map(({ key, language_iso_code, title, version }) => ({ key, language: language_iso_code, title, version })) };
const [command, ...args] = process.argv.slice(2);
try {
  if (!commands[command]) throw new Error("Commands: verse, hadith, translations. The examples are at the top of this file.");
  console.log(JSON.stringify(await commands[command](...args), null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
