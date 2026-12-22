// A Quran reader on top of the QuranEnc API. Plain JavaScript: open index.html through any web server.
const API = "https://quranenc.com/api/v1";
const $ = (id) => document.getElementById(id);

const get = async (path) => {
  const response = await fetch(API + path);
  if (!response.ok) throw new Error(`The API answered ${response.status}`);
  return response.json();
};

/** Text from the API is added as text, never as HTML. */
const element = (tag, props, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

// The address remembers the place, so it can be bookmarked and shared: #english_saheeh/2/255
const place = () => {
  const [translation, sura, aya] = (location.hash.slice(1) || localStorage.getItem("place") || "").split("/");
  return { translation, sura: Number(sura) || 1, aya: Number(aya) || 0 };
};

const [{ translations }, names, arabicNames] = await Promise.all([
  get("/translations/list"),
  get("/translations/sowar_names?iso_code=en"),
  get("/translations/sowar_names?iso_code=ar"),
]);
const mine = navigator.language.split("-")[0];
const fallback = translations.find((entry) => entry.language_iso_code === mine) ?? translations.find((entry) => entry.key === "english_saheeh");

$("sura").append(...Object.entries(names).map(([number, name]) => new Option(`${number}. ${name}`, number)));
$("translation").append(...[...translations].sort((a, b) => a.title.localeCompare(b.title)).map((entry) => new Option(entry.title, entry.key)));

async function show() {
  const now = place();
  const translation = translations.find((entry) => entry.key === now.translation) ?? fallback;
  $("sura").value = now.sura;
  $("translation").value = translation.key;
  $("name").textContent = arabicNames[now.sura];
  // The basmala opens every surah but two: it is the first verse of Al-Fatihah, and At-Tawbah has none.
  $("basmala").hidden = now.sura === 1 || now.sura === 9;
  $("message").textContent = "Loading";
  $("verses").replaceChildren();
  try {
    const { result } = await get(`/translation/sura/${translation.key}/${now.sura}`);
    $("verses").replaceChildren(...result.map((verse) =>
      element("li", { id: `aya-${verse.aya}` },
        element("p", { className: "arabic", lang: "ar", dir: "rtl" }, `${verse.arabic_text} `, element("a", { href: `#${translation.key}/${now.sura}/${verse.aya}`, title: "Link to this verse" }, Number(verse.aya).toLocaleString("ar-EG"))),
        element("p", { lang: translation.language_iso_code, dir: translation.direction }, verse.translation),
        ...(verse.footnotes ? [element("details", {}, element("summary", {}, "Footnotes"), element("p", { lang: translation.language_iso_code, dir: translation.direction }, verse.footnotes))] : []))));
    $("source").replaceChildren("Source: ", element("a", { href: `https://quranenc.com/en/browse/${translation.key}/${now.sura}` }, "QuranEnc.com"), `, ${translation.title}, version ${translation.version}`);
    $("message").textContent = "";
    localStorage.setItem("place", `${translation.key}/${now.sura}/${now.aya}`);
    if (now.aya) $(`aya-${now.aya}`)?.scrollIntoView({ block: "center" });
    else scrollTo(0, 0);
  } catch (error) {
    $("message").textContent = `${error.message}. Check your connection, then choose the surah again.`;
  }
}

const go = () => { location.hash = `${$("translation").value}/${$("sura").value}`; };
$("sura").onchange = go;
$("translation").onchange = go;
addEventListener("hashchange", show);
show();
