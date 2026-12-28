// Reads a verse or a hadith from its publisher, with the reference that must appear beside it.
//   node source.mjs verse 2:255 en                  a language, or the key of a translation such as english_saheeh
//   node source.mjs verse 112:1-4 french_montada
//   node source.mjs hadith 4560 en                  by its number
//   node source.mjs hadith "good character" en      search, up to 10 results
//   node source.mjs translations fr                 the translations of a language
// Node.js 18 or newer. Nothing to install and no key.
const QURAN = "https://quranenc.com/api/v1";
const HADITH = "https://hadeethenc.com/api/v1";
const LANGUAGE = /^[a-z]{2,3}$/;
const KEY = /^[a-z0-9_]+$/;
const MAX_CHARS = 5_000_000;
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;
const clean = (value) => String(value ?? "").replace(CONTROL, "");

async function readTextLimited(response) {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_CHARS) throw new Error("The answer is too large");
  if (!response.body?.getReader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > MAX_CHARS) throw new Error("The answer is too large");
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_CHARS) {
      await reader.cancel().catch(() => {});
      throw new Error("The answer is too large");
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

async function get(url) {
  const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
  if (response.status === 204) return [];
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return JSON.parse(await readTextLimited(response));
}

function checkLanguage(language) {
  const code = String(language ?? "").toLowerCase();
  if (!LANGUAGE.test(code)) throw new Error(`Write a language code such as en or fr (got "${language ?? ""}").`);
  return code;
}

const validTranslation = (entry) => entry && typeof entry === "object" && typeof entry.key === "string" && KEY.test(entry.key) && typeof entry.title === "string" && entry.title && typeof entry.version === "string" && entry.version;

const translations = async (language = "") => {
  if (language) language = checkLanguage(language);
  const suffix = language ? `/${encodeURIComponent(language)}` : "";
  const answer = await get(`${QURAN}/translations/list${suffix}`);
  if (!Array.isArray(answer?.translations)) throw new Error("QuranEnc.com did not return a translation list.");
  return answer.translations;
};

async function verse(reference = "", wanted = "en") {
  const [, sura, from, to = from] = String(reference).match(/^(\d+):(\d+)(?:-(\d+))?$/) ?? [];
  if (!sura) throw new Error("Write the verse as 2:255 or 112:1-4.");
  if (Number(sura) < 1 || Number(sura) > 114 || Number(from) < 1 || Number(to) > 286 || Number(from) > Number(to)) {
    throw new Error(`The verse reference ${reference} is outside the Quran.`);
  }
  wanted = String(wanted);
  const isKey = wanted.includes("_");
  if (isKey ? !KEY.test(wanted) : !LANGUAGE.test(wanted.toLowerCase())) throw new Error(`Unexpected translation or language: "${wanted}".`);
  if (!isKey) wanted = checkLanguage(wanted);
  const all = (await translations(isKey ? "" : wanted)).filter(validTranslation);
  const chosen = isKey ? all.find(({ key }) => key === wanted) : all[0];
  if (!chosen) throw new Error("No translation matched. Run: node source.mjs translations");
  const answer = await get(`${QURAN}/translation/sura/${encodeURIComponent(chosen.key)}/${Number(sura)}`);
  const result = Array.isArray(answer?.result) ? answer.result : [];
  const verses = result.filter(({ aya }) => Number(aya) >= Number(from) && Number(aya) <= Number(to));
  if (!verses.length) throw new Error(`Surah ${sura} has ${result.length} verses.`);
  return {
    verses: verses.map(({ aya, arabic_text, translation, footnotes }) => ({ verse: `${sura}:${aya}`, arabic_text, translation, ...(footnotes && { footnotes }) })),
    source: `${chosen.title}, version ${chosen.version}, QuranEnc.com`,
    url: `https://quranenc.com/en/browse/${encodeURIComponent(chosen.key)}/${Number(sura)}/${Number(from)}`,
  };
}

async function hadith(asked = "", language = "en") {
  language = checkLanguage(language);
  const query = String(asked).trim();
  if (!query) throw new Error('Write a number or words to search: node source.mjs hadith "good character" en');
  if (!/^\d+$/.test(query)) {
    if ([...query].length < 3) throw new Error("Write at least 3 characters to search.");
    if ([...query].length > 120) throw new Error("The search phrase is limited to 120 characters.");
    const found = await get(`${HADITH}/hadeeths/search?${new URLSearchParams({ language, phrase: query })}`);
    const list = (Array.isArray(found) ? found : Array.isArray(found?.data) ? found.data : []).filter((entry) => entry && entry.id != null).slice(0, 10);
    // The site publishes a selection, so finding nothing is not a judgement on the hadith.
    return list.length
      ? { results: list.map(({ id, title }) => ({ id, title })), next: `node source.mjs hadith ${list[0].id} ${language}` }
      : { results: [], note: "Not found on HadeethEnc.com. This does not mean that a hadith is weak or fabricated." };
  }
  let one;
  try {
    one = await get(`${HADITH}/hadeeths/one?${new URLSearchParams({ language, id: query })}`);
  } catch (error) {
    if (error?.status === 404) throw new Error(`There is no hadith ${query}.`);
    throw error;
  }
  if (!one || typeof one.hadeeth !== "string") throw new Error(`There is no hadith ${query}.`);
  return {
    hadith: one.hadeeth, arabic: one.hadeeth_ar ?? one.hadeeth, grade: one.grade, attribution: one.attribution, explanation: one.explanation,
    source: "HadeethEnc.com", url: `https://hadeethenc.com/${encodeURIComponent(language)}/browse/hadith/${encodeURIComponent(query)}`,
  };
}

const commands = {
  verse,
  hadith,
  translations: async (language) => {
    language = checkLanguage(language);
    return (await translations(language)).filter(validTranslation).map(({ key, language_iso_code, title, version }) => ({ key, language: language_iso_code, title, version }));
  },
};
const [command, ...args] = process.argv.slice(2);
try {
  if (!Object.hasOwn(commands, command)) throw new Error("Commands: verse, hadith, translations. The examples are at the top of this file.");
  console.log(JSON.stringify(await commands[command](...args), null, 2));
} catch (error) {
  console.error(clean(error?.message ?? error));
  process.exitCode = 1;
}
