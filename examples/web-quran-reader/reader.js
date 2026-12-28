// A Quran reader on top of the QuranEnc API. Plain JavaScript: open index.html through any web server.
const API = "https://quranenc.com/api/v1";
const MAX_BYTES = 5_000_000;
const $ = (id) => document.getElementById(id);

async function readText(response) {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BYTES) throw new Error("The answer is too large");
  if (!response.body?.getReader) {
    const text = await response.text();
    if (new Blob([text]).size > MAX_BYTES) throw new Error("The answer is too large");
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
    if (size > MAX_BYTES) {
      await reader.cancel().catch(() => {});
      throw new Error("The answer is too large");
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}
const get = async (path) => {
  const response = await fetch(API + path, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`The API answered ${response.status}`);
  const text = await readText(response);
  const body = JSON.parse(text);
  if (body?.error) throw new Error(typeof body.error === "string" ? body.error : "The API returned an error.");
  return body;
};

const storageGet = (key) => {
  try { return localStorage.getItem(key) ?? ""; } catch { return ""; }
};
const storageSet = (key, value) => {
  try { localStorage.setItem(key, value); } catch { /* storage can be disabled */ }
};

/** Text from the API is added as text, never as HTML. */
const UNSAFE = new Set(["innerHTML", "outerHTML", "insertAdjacentHTML", "srcdoc", "style"]);
const element = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || UNSAFE.has(key)) continue;
    if (/^on/i.test(key) && typeof value !== "function") continue;
    if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
};

const whole = (value, min, max, fallback) => {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

// The address remembers the place, so it can be bookmarked and shared: #english_saheeh/2/255
const place = () => {
  const [rawTranslation, sura, aya] = (location.hash.slice(1) || storageGet("place")).split("/");
  let translation = rawTranslation ?? "";
  try { translation = decodeURIComponent(translation); } catch { /* keep the raw value */ }
  return { translation, sura: whole(sura, 1, 114, 1), aya: whole(aya, 0, 286, 0) };
};

let translations = [];
let names = {};
let arabicNames = {};
let loaded = false;
$("message").textContent = "Loading";
try {
  const [list, surahNames, arabicSurahNames] = await Promise.all([
    get("/translations/list"),
    get("/translations/sowar_names?iso_code=en"),
    get("/translations/sowar_names?iso_code=ar"),
  ]);
  translations = Array.isArray(list?.translations) ? list.translations : [];
  names = surahNames && typeof surahNames === "object" ? surahNames : {};
  arabicNames = arabicSurahNames && typeof arabicSurahNames === "object" ? arabicSurahNames : {};
  loaded = true;
} catch (error) {
  $("message").textContent = `${error.message}. Check your connection, then reload the page.`;
}

const mine = navigator.language.split("-")[0];
const fallback = translations.find((entry) => entry.language_iso_code === mine) ?? translations.find((entry) => entry.key === "english_saheeh");

$("sura").append(...Object.entries(names).map(([number, name]) => new Option(`${number}. ${name}`, number)));
$("translation").append(...[...translations].sort((a, b) => a.title.localeCompare(b.title)).map((entry) => new Option(entry.title, entry.key)));

let turn = 0;
let lastRequest = "";
let lastAnswer = null;

async function show() {
  const mine = ++turn;
  const now = place();
  const translation = translations.find((entry) => entry.key === now.translation) ?? fallback;
  if (!translation) {
    $("message").textContent = translations.length ? "Choose a translation." : "No translations are available right now. Reload the page later.";
    return;
  }
  $("sura").value = String(now.sura);
  $("translation").value = translation.key;
  $("name").textContent = arabicNames[now.sura] ?? "";
  // The basmala opens every surah but two: it is the first verse of Al-Fatihah, and At-Tawbah has none.
  $("basmala").hidden = now.sura === 1 || now.sura === 9;
  $("source").replaceChildren();
  $("message").textContent = "Loading";
  $("verses").setAttribute("aria-busy", "true");
  $("verses").replaceChildren();
  try {
    const key = encodeURIComponent(translation.key);
    const requestKey = `${translation.key}/${now.sura}`;
    const answer = lastRequest === requestKey && lastAnswer ? lastAnswer : await get(`/translation/sura/${key}/${now.sura}`);
    if (mine !== turn) return;
    if (!Array.isArray(answer?.result)) throw new Error("The API returned an unexpected answer");
    lastRequest = requestKey;
    lastAnswer = answer;
    const result = answer.result;
    $("verses").replaceChildren(...result.map((verse) =>
      element("li", { id: `aya-${verse.aya}`, className: Number(verse.aya) === now.aya ? "current" : "" },
        element("p", { className: "arabic", lang: "ar", dir: "rtl" }, `${verse.arabic_text} `, element("a", { href: `#${key}/${now.sura}/${verse.aya}`, title: "Link to this verse" }, Number(verse.aya).toLocaleString("ar-EG"))),
        element("p", { lang: translation.language_iso_code, dir: translation.direction }, verse.translation),
        ...(verse.footnotes ? [element("details", {}, element("summary", {}, "Footnotes"), element("p", { lang: translation.language_iso_code, dir: translation.direction }, verse.footnotes))] : []))));
    $("verses").setAttribute("aria-busy", "false");
    $("source").replaceChildren("Source: ", element("a", { href: `https://quranenc.com/en/browse/${key}/${now.sura}` }, "QuranEnc.com"), `, ${translation.title}, version ${translation.version}`);
    $("message").textContent = "";
    storageSet("place", `${translation.key}/${now.sura}/${now.aya}`);
    if (now.aya) $(`aya-${now.aya}`)?.scrollIntoView({ block: "center" });
    else scrollTo(0, 0);
  } catch (error) {
    if (mine !== turn) return;
    $("verses").setAttribute("aria-busy", "false");
    $("message").textContent = `${error.message}. Check your connection, then choose the surah again.`;
  }
}

const go = () => { location.hash = `${encodeURIComponent($("translation").value)}/${$("sura").value}`; };
$("sura").onchange = go;
$("translation").onchange = go;
addEventListener("hashchange", show);
if (translations.length) {
  show();
} else {
  $("verses").setAttribute("aria-busy", "false");
  if (loaded) $("message").textContent = "No translations are available right now. Reload the page later.";
}
