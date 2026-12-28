// The live panel, the list of updates and the service check. No framework and no build step.
import { AR, STARTERS, WORDS } from "./text.js";

const QURAN = "https://quranenc.com/api/v1";
const HADITH = "https://hadeethenc.com/api/v1";
// The public key printed in the official IslamHouse documentation.
const LIBRARY = "https://api3.islamhouse.com/v3/paV29H2gm56kvLPy";
const REPO = "https://github.com/IslamHouse-API/multilingual-quran-hadith-islamic-content-database-api-hub";
const AYAT = [7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6];
const TYPES = ["books", "articles", "audios", "videos", "fatwa", "showall"];
const MAX_BYTES = 5_000_000;

const $ = (selector) => document.querySelector(selector);
const params = new URLSearchParams(location.search);
const preferred = (Array.isArray(navigator.languages) ? navigator.languages : [navigator.language || "en"]).map((tag) => tag.split("-")[0].toLowerCase());
const storedUi = localStorageGet("ui");
const chosenUi = params.get("ui") ?? storedUi;
let ui = chosenUi === "ar" || chosenUi === "en" ? chosenUi : (preferred[0] === "ar" ? "ar" : "en");
const word = (key) => WORDS[key][ui === "ar" ? 1 : 0];

function localStorageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function localStorageSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private window */ }
}

const UNSAFE_PROPS = new Set(["innerHTML", "outerHTML", "insertAdjacentHTML", "srcdoc", "style"]);

/** Builds an element. Content from the APIs is only ever added as text. */
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false || UNSAFE_PROPS.has(key)) continue;
    if (/^on/i.test(key) && typeof value !== "function") continue;
    if (key in node) node[key] = value;
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  node.append(...children.flat().filter((child) => child != null));
  return node;
}

/** Accepts only absolute HTTPS links from API data. */
const safeHref = (raw) => {
  try {
    const url = new URL(String(raw));
    return url.protocol === "https:" ? url.href : null;
  } catch { return null; }
};

// ---------------------------------------------------------------- requests

const answers = new Map();
/** Calls an address once and remembers the answer with its time and size. */
function get(url) {
  if (!answers.has(url)) {
    const answer = request(url);
    answers.set(url, answer);
    answer.catch(() => answers.delete(url));
    if (answers.size > 50) answers.delete(answers.keys().next().value);
  }
  return answers.get(url);
}
async function readText(response) {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BYTES) throw new Error("The answer is too large.");
  if (!response.body?.getReader) {
    const text = await response.text();
    if (new Blob([text]).size > MAX_BYTES) throw new Error("The answer is too large.");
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
      throw new Error("The answer is too large.");
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}
async function request(url) {
  const start = performance.now();
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await readText(response);
  const body = JSON.parse(text);
  if (body && typeof body === "object" && body.error) throw new Error(String(body.error));
  return { body, ms: Math.round(performance.now() - start), bytes: new Blob([text]).size };
}
const translations = async () => {
  const body = (await get(`${QURAN}/translations/list`)).body;
  if (!body || !Array.isArray(body.translations)) throw new Error("There is no data here.");
  return body.translations;
};

const nativeName = (code) => {
  try {
    const name = new Intl.DisplayNames([code], { type: "language", fallback: "none" }).of(code);
    return name ? name[0].toLocaleUpperCase(code) + name.slice(1) : null;
  } catch { return null; }
};
const rtl = new Set(["ar", "fa", "ur", "ps", "ug", "ku", "sd", "ks", "prs", "nqo", "rhg", "bal", "he", "dv"]);
const direction = (code) => (rtl.has(code) ? "rtl" : "ltr");
// Someone reading the page in Arabic sees Arabic content first, where it exists.
const firstOf = (codes, fallback) => [ui === "ar" ? "ar" : null, ...preferred].find((code) => codes.includes(code)) ?? fallback;

// ---------------------------------------------------------------- the three sources

const state = {
  source: ["quran", "hadith", "library"].includes(params.get("source")) ? params.get("source") : "quran",
  code: "JavaScript",
  quran: { lang: null, key: null, sura: 13, aya: 28 },
  // "Deeds are judged by intentions" in Virtues and Manners.
  hadith: { lang: null, topic: "5", number: 26 },
  library: { lang: null, type: "books", page: 1 },
};

const sources = {
  async quran(own) {
    const [list, names] = await Promise.all([translations(), get(`${QURAN}/translations/sowar_names?iso_code=${encodeURIComponent(ui)}`)]);
    const languages = [...new Set(list.map((entry) => entry.language_iso_code))]
      .map((code) => [code, nativeName(code) ?? list.find((entry) => entry.language_iso_code === code).title.split(" Translation")[0]])
      .sort((a, b) => a[1].localeCompare(b[1]));
    own.lang ??= firstOf(languages.map(([code]) => code), "en");
    const choices = list.filter((entry) => entry.language_iso_code === own.lang);
    if (!choices.length) throw new Error("There is no data here.");
    if (!choices.some((entry) => entry.key === own.key)) own.key = choices[0].key;
    own.aya = Math.min(own.aya, AYAT[own.sura - 1]);
    const chosen = choices.find((entry) => entry.key === own.key);
    const url = `${QURAN}/translation/aya/${encodeURIComponent(own.key)}/${own.sura}/${own.aya}`;
    const answer = await get(url);
    const verse = answer.body?.result;
    if (!verse) throw new Error("There is no data here.");
    return {
      url, answer,
      hint: word("quranHint").replace("{n}", list.length).replace("{m}", languages.length),
      fields: [
        select(word("language"), languages, own.lang, (value) => { own.lang = value; }),
        select(word("translation"), choices.map((entry) => [entry.key, entry.title.split(" - ").slice(1).join(" - ") || entry.title]), own.key, (value) => { own.key = value; }),
        select(word("sura"), Object.entries(names.body && typeof names.body === "object" ? names.body : {}).map(([number, name]) => [number, `${number}. ${name}`]), String(own.sura), (value) => { own.sura = Number(value); own.aya = 1; }),
        stepper(word("aya"), own.aya, AYAT[own.sura - 1], (value) => { own.aya = value; }),
      ],
      view: [
        h("p", { className: "ayah", lang: "ar", dir: "rtl" }, verse.arabic_text),
        h("p", { className: "reading", lang: own.lang, dir: chosen.direction }, verse.translation),
        verse.footnotes ? more(word("footnotes"), verse.footnotes, own.lang, chosen.direction) : null,
        credit("QuranEnc.com", `https://quranenc.com/en/browse/${encodeURIComponent(own.key)}/${own.sura}/${own.aya}`, chosen.title, `${word("version")} ${chosen.version}`),
      ],
      code: { root: "result", name: "result", print: ["arabic_text", "translation"] },
    };
  },

  async hadith(own) {
    const languageList = (await get(`${HADITH}/languages`)).body;
    if (!Array.isArray(languageList)) throw new Error("There is no data here.");
    const languages = languageList.map((entry) => [entry.code, entry.native]);
    own.lang ??= firstOf(languages.map(([code]) => code), "en");
    const rootTopics = (await get(`${HADITH}/categories/roots?language=${encodeURIComponent(own.lang)}`)).body;
    const topics = (Array.isArray(rootTopics) ? rootTopics : []).filter((topic) => Number(topic.hadeeths_count) > 0);
    if (!topics.length) throw new Error("There is no data here.");
    const topic = topics.find((entry) => entry.id === own.topic) ?? topics[0];
    own.topic = topic.id;
    own.number = Math.min(own.number, Number(topic.hadeeths_count));
    const list = (await get(`${HADITH}/hadeeths/list?language=${encodeURIComponent(own.lang)}&category_id=${encodeURIComponent(own.topic)}&page=${own.number}&per_page=1`)).body;
    const total = Number(list?.meta?.total_items) || 0;
    const first = list?.data?.[0];
    if (!first?.id) throw new Error("There is no data here.");
    const url = `${HADITH}/hadeeths/one?language=${encodeURIComponent(own.lang)}&id=${encodeURIComponent(first.id)}`;
    const answer = await get(url);
    const hadith = answer.body;
    if (!hadith || typeof hadith.hadeeth !== "string" || hadith.id == null) throw new Error("There is no data here.");
    return {
      url, answer,
      hint: word("hadithHint").replace("{m}", languages.length),
      fields: [
        select(word("language"), languages.sort((a, b) => a[1].localeCompare(b[1])), own.lang, (value) => { own.lang = value; }),
        select(word("topic"), topics.map((entry) => [entry.id, `${entry.title} (${entry.hadeeths_count})`]), own.topic, (value) => { own.topic = value; own.number = 1; }),
        stepper(word("hadith"), own.number, total, (value) => { own.number = value; }),
      ],
      view: [
        h("p", { className: "reading", lang: own.lang, dir: direction(own.lang) }, hadith.hadeeth),
        hadith.explanation ? more(word("explanation"), hadith.explanation, own.lang, direction(own.lang)) : null,
        credit("HadeethEnc.com", `https://hadeethenc.com/${encodeURIComponent(own.lang)}/browse/hadith/${encodeURIComponent(hadith.id)}`, hadith.grade, hadith.attribution),
      ],
      code: { root: null, name: "hadith", print: ["hadeeth", "grade"] },
    };
  },

  async library(own) {
    const homeBody = (await get(`${LIBRARY}/main/home/json`)).body;
    const home = (Array.isArray(homeBody?.data) ? homeBody.data : []).filter((entry) => entry.active && entry.total_items > 0);
    if (!home.length) throw new Error("There is no data here.");
    const languages = home.map((entry) => [entry.language_code, `${nativeName(entry.language_code) ?? entry.title} (${entry.total_items.toLocaleString("en")})`]).sort((a, b) => a[1].localeCompare(b[1]));
    own.lang ??= firstOf(languages.map(([code]) => code), "en");
    const blocks = (await get(`${LIBRARY}/main/sitecontent/${encodeURIComponent(own.lang)}/${encodeURIComponent(own.lang)}/json`)).body;
    const types = Array.isArray(blocks) ? TYPES.map((type) => blocks.find((block) => block.block_name === type)).filter(Boolean) : [];
    if (!types.length) throw new Error("There is no data here.");
    const type = types.find((block) => block.block_name === own.type) ?? types[0];
    own.type = type.block_name;
    const count = Number(type.items_count);
    const pages = Math.max(1, Math.ceil((Number.isFinite(count) ? count : 0) / 4));
    own.page = Math.min(own.page, pages);
    const url = `${LIBRARY}/main/${encodeURIComponent(own.type)}/${encodeURIComponent(own.lang)}/${encodeURIComponent(own.lang)}/${own.page}/4/json`;
    const answer = await get(url);
    const items = Array.isArray(answer.body?.data) ? answer.body.data : [];
    return {
      url, answer,
      hint: word("libraryHint").replace("{m}", languages.length),
      fields: [
        select(word("language"), languages, own.lang, (value) => { own.lang = value; own.page = 1; }),
        select(word("type"), types.map((block) => [block.block_name, `${word(block.block_name)} (${block.items_count.toLocaleString("en")})`]), own.type, (value) => { own.type = value; own.page = 1; }),
        stepper(word("page"), own.page, pages, (value) => { own.page = value; }),
      ],
      view: [
        h("ul", { className: "shelf", lang: own.lang, dir: direction(own.lang) }, items.map((item) => {
          const people = [...new Set((Array.isArray(item.prepared_by) ? item.prepared_by : []).map((person) => person?.title).filter(Boolean))].slice(0, 2).join(" · ");
          const file = item.attachments?.[0];
          const href = file ? safeHref(file.url) : null;
          const label = file ? `${file.extension_type}${/^0 /.test(file.size ?? "0 ") ? "" : ` ${file.size}`}` : "";
          return h("li", {},
            h("span", {}, h("b", {}, item.title), people ? h("small", {}, people) : null),
            file ? (href ? h("a", { href, dir: "ltr" }, label) : h("small", {}, label)) : null);
        })),
        credit("IslamHouse.com", `https://islamhouse.com/${encodeURIComponent(own.lang)}/${encodeURIComponent(own.type)}/${encodeURIComponent(own.lang)}/${own.page}/`, word("keyNote")),
      ],
      code: { root: "data", name: "item", each: true, print: ["title"] },
    };
  },
};

const credit = (name, href, ...parts) =>
  h("p", { className: "credit" }, h("strong", {}, h("a", { href }, name)), ...parts.filter(Boolean).map((part) => h("span", {}, h("bdi", {}, part))));

const more = (label, text, lang, dir) => h("details", {}, h("summary", {}, label), h("p", { lang, dir }, text));

function select(label, options, value, change) {
  const field = h("select", { onchange: () => { change(field.value); run(); } }, options.map(([key, name]) => h("option", { value: key, selected: key === value, dir: "auto" }, name)));
  return h("label", {}, label, field);
}

function stepper(label, value, max, change) {
  const clamp = (next) => Math.min(max, Math.max(1, Math.trunc(Number(next)) || 1));
  const go = (next) => { change(clamp(next)); run(); };
  // The label names the number field, not the first button beside it.
  const input = h("input", { type: "number", id: "number", min: 1, max, value, inputMode: "numeric", onchange: () => go(input.value) });
  return h("div", { className: "field" },
    h("label", { htmlFor: "number" }, `${label} (1–${max.toLocaleString("en")})`),
    h("div", { className: "stepper", dir: "ltr" },
      h("button", { type: "button", disabled: value <= 1, "aria-label": word("previous"), onclick: () => go(Number(input.value) - 1) }, "‹"),
      input,
      h("button", { type: "button", disabled: value >= max, "aria-label": word("next"), onclick: () => go(Number(input.value) + 1) }, "›")));
}

// ---------------------------------------------------------------- the code to copy

// Quotes a URL for the generated code, so a value that contains quotes, backslashes or $ cannot break out.
const quoted = (value, dollar = false) => {
  const text = JSON.stringify(String(value));
  return dollar ? text.replace(/\$/g, "\\$") : text;
};
const phpQuoted = (value) => `'${String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
const shellQuoted = (value) => `"${String(value).replace(/(["\\$`])/g, "\\$1")}"`;

const codes = {
  JavaScript: (url, { root, name, each, print }) => [
    `const response = await fetch(${quoted(url)});`,
    root ? `const { ${root} } = await response.json();` : `const ${name} = await response.json();`,
    each ? `for (const ${name} of ${root}) {\n  console.log(${name}.title, ${name}.attachments?.[0]?.url);\n}` : print.map((field) => `console.log(${name}.${field});`).join("\n"),
  ].join("\n"),
  Python: (url, { root, name, each, print }) => [
    "import requests  # pip install requests", "",
    `${each ? root : name} = requests.get(${quoted(url)}, timeout=30).json()${root ? `["${root}"]` : ""}`,
    each ? `for ${name} in ${root}:\n    files = ${name}.get("attachments") or []\n    print(${name}.get("title", ""), files[0].get("url", "") if files else "")` : print.map((field) => `print(${name}.get("${field}", ""))`).join("\n"),
  ].join("\n"),
  Dart: (url, { root, name, each, print }) => [
    "import 'dart:convert';", "import 'package:http/http.dart' as http; // flutter pub add http", "",
    "Future<void> main() async {",
    `  final response = await http.get(Uri.parse(${quoted(url, true)}));`,
    `  final ${each ? root : name} = jsonDecode(utf8.decode(response.bodyBytes))${root ? `['${root}']` : ""};`,
    each ? `  for (final ${name} in ${root}) {\n    final files = (${name}['attachments'] as List?) ?? const [];\n    print('\${${name}['title']} \${files.isEmpty ? '' : files.first['url']}');\n  }` : print.map((field) => `  print(${name}['${field}']);`).join("\n"),
    "}",
  ].join("\n"),
  Kotlin: (url, { root, name, each, print }) => [
    "import java.net.URI", "import org.json.JSONObject", "",
    "// On Android, call this away from the main thread.", "fun main() {",
    `    val answer = JSONObject(URI(${quoted(url, true)}).toURL().readText())`,
    each
      ? `    val ${root} = answer.getJSONArray("${root}")\n    for (i in 0 until ${root}.length()) {\n        val ${name} = ${root}.getJSONObject(i)\n        val file = ${name}.optJSONArray("attachments")?.optJSONObject(0)\n        println(${name}.optString("title", "") + " " + (file?.optString("url", "") ?: ""))\n    }`
      : [root ? `    val ${name} = answer.getJSONObject("${root}")` : null, ...print.map((field) => `    println(${root ? name : "answer"}.optString("${field}", ""))`)].filter(Boolean).join("\n"),
    "}",
  ].join("\n"),
  PHP: (url, { root, name, each, print }) => [
    "<?php",
    `$${each ? root : name} = json_decode(file_get_contents(${phpQuoted(url)}), true)${root ? `["${root}"]` : ""};`,
    each ? `foreach ($${root} as $${name}) {\n    echo $${name}["title"] ?? "", " ", $${name}["attachments"][0]["url"] ?? "", PHP_EOL;\n}` : print.map((field) => `echo $${name}["${field}"] ?? "", PHP_EOL;`).join("\n"),
  ].join("\n"),
  cURL: (url) => `curl ${shellQuoted(url)}`,
  JSON: (url, shape, body) => JSON.stringify(body, null, 2),
};

let shown = null;
function showCode() {
  if (shown) $("[data-code]").textContent = codes[state.code](shown.url, shown.code, shown.answer.body);
}

// ---------------------------------------------------------------- running a request

let turn = 0;
async function run() {
  const mine = ++turn;
  const panel = $("[data-playground]");
  const preview = $("[data-preview]");
  panel.dataset.source = state.source;
  preview.setAttribute("aria-busy", "true");
  try {
    const result = await sources[state.source](state[state.source]);
    if (mine !== turn) return;
    // Rebuilding the fields loses the keyboard position, so it is put back on the same control.
    const controls = "select, input, button";
    const focused = [...$("[data-fields]").querySelectorAll(controls)].indexOf(document.activeElement);
    $("[data-fields]").replaceChildren(...result.fields);
    const replacement = focused >= 0 ? $("[data-fields]").querySelectorAll(controls)[focused] : null;
    if (replacement && !replacement.disabled) replacement.focus({ preventScroll: true });
    else if (replacement?.disabled) $("#number")?.focus({ preventScroll: true });
    $("[data-hint]").textContent = result.hint;
    $("[data-url]").textContent = result.url;
    $("[data-meta]").textContent = `${result.answer.ms} ms · ${(result.answer.bytes / 1024).toFixed(1)} KB`;
    preview.replaceChildren(...result.view.filter(Boolean));
    shown = result;
    showCode();
  } catch (error) {
    if (mine !== turn) return;
    shown = null;
    $("[data-code]").textContent = "";
    $("[data-url]").textContent = "";
    $("[data-meta]").textContent = "";
    $("[data-hint]").textContent = "";
    // "There is no Data" is an answer, not a broken connection.
    const empty = /no data/i.test(error.message);
    preview.replaceChildren(...[
      h("p", { className: "problem" }, word(empty ? "empty" : "failed")),
      empty ? null : h("p", { className: "problem", dir: "ltr" }, String(error.message)),
      empty ? null : h("p", { className: "retry" }, h("button", { type: "button", className: "chip", onclick: run }, word("retry"))),
    ].filter(Boolean));
  } finally {
    if (mine === turn) preview.setAttribute("aria-busy", "false");
  }
}

/** Arrow keys move between tabs, as people using a keyboard or a screen reader expect. */
function tabs(list, buttons, choose) {
  const activate = (button) => {
    for (const other of buttons) {
      other.setAttribute("aria-selected", String(other === button));
      other.tabIndex = other === button ? 0 : -1;
    }
    choose(button);
  };
  for (const button of buttons) button.onclick = () => activate(button);
  list.onkeydown = (event) => {
    const at = buttons.indexOf(document.activeElement);
    if (at < 0) return;
    let nextAt;
    if (event.key === "Home") nextAt = 0;
    else if (event.key === "End") nextAt = buttons.length - 1;
    else {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!step) return;
      const horizontal = event.key === "ArrowRight" || event.key === "ArrowLeft";
      const direction = horizontal && getComputedStyle(list).direction === "rtl" ? -1 : 1;
      nextAt = (at + step * direction + buttons.length) % buttons.length;
    }
    event.preventDefault();
    const next = buttons[nextAt];
    next.focus();
    activate(next);
  };
}

const sourceButtons = [...document.querySelectorAll("[data-source-tab]")];
tabs($(".tabs"), sourceButtons, (button) => {
  state.source = button.dataset.sourceTab;
  $("[data-preview]").setAttribute("aria-labelledby", button.id);
  run();
});
for (const button of sourceButtons) {
  const active = button.dataset.sourceTab === state.source;
  button.setAttribute("aria-selected", String(active));
  button.tabIndex = active ? 0 : -1;
  if (active) $("[data-preview]").setAttribute("aria-labelledby", button.id);
}

const codeButtons = Object.keys(codes).map((name) => h("button", { type: "button", role: "tab", id: `code-tab-${name}`, "aria-controls": "code-panel", "aria-selected": String(name === state.code), tabIndex: name === state.code ? 0 : -1 }, name));
const codePanel = $("[data-code]").closest("pre");
codePanel.id = "code-panel";
codePanel.setAttribute("role", "tabpanel");
codePanel.setAttribute("aria-labelledby", `code-tab-${state.code}`);
$("[data-code-tabs]").append(...codeButtons);
tabs($("[data-code-tabs]"), codeButtons, (button) => {
  state.code = button.textContent;
  codePanel.setAttribute("aria-labelledby", button.id);
  showCode();
});

const copyTimers = new WeakMap();
async function copy(button, text) {
  const label = button.querySelector("span");
  clearTimeout(copyTimers.get(button));
  try {
    await navigator.clipboard.writeText(text);
    label.textContent = word("copied");
  } catch {
    label.textContent = word("copyFailed");
  }
  copyTimers.set(button, setTimeout(() => { label.textContent = word("copy"); }, 1600));
}
$("[data-copy]").onclick = (event) => copy(event.currentTarget, $("[data-code]").textContent);
for (const button of document.querySelectorAll("[data-copy-next]")) button.onclick = () => copy(button, button.closest(".code").querySelector("code").textContent);

// ---------------------------------------------------------------- lists below the panel

function showStarters() {
  $("[data-starters]").replaceChildren(...STARTERS.map(({ dir, title, text, stack, demo }) => {
    const at = ui === "ar" ? 1 : 0;
    return h("li", {},
      h("a", { href: `${REPO}/tree/main/examples/${dir}` }, title[at]),
      h("span", {}, text[at], demo ? " " : null, demo ? h("a", { href: `examples/${dir}/` }, word("open")) : null),
      h("small", { dir: "ltr" }, stack));
  }));
}

async function showUpdates() {
  const box = $("[data-updates]");
  try {
    const latest = [...(await translations())].sort((a, b) => b.last_update - a.last_update).slice(0, 7);
    const date = new Intl.DateTimeFormat(ui === "ar" ? "ar-u-nu-latn-ca-gregory" : "en", { day: "numeric", month: "short", year: "numeric" });
    box.replaceChildren(...latest.map((entry) => h("li", {},
      h("b", {}, h("bdi", { lang: "en" }, entry.title)),
      h("span", { dir: "ltr" }, `${entry.version} · ${date.format(entry.last_update * 1000)}`))));
  } catch {
    box.replaceChildren(h("li", {}, h("span", {}, word("failed"))));
  }
}

const probes = [
  ["QuranEnc.com", `${QURAN}/translation/aya/english_saheeh/1/1`],
  ["HadeethEnc.com", `${HADITH}/languages`],
  ["IslamHouse.com", `${LIBRARY}/main/sitecontent/en/en/json`],
];
function showStatus() {
  $("[data-status]").replaceChildren(...probes.map(([name, url]) => {
    const outcome = h("span", {}, word("checking"));
    request(url).then(
      ({ ms }) => { outcome.dataset.state = "ok"; outcome.textContent = `${word("works")} · ${ms} ms`; },
      () => { outcome.dataset.state = "bad"; outcome.textContent = word("down"); });
    return h("li", {}, h("b", { dir: "ltr" }, name), outcome);
  }));
}
$("[data-status-again]").onclick = showStatus;

// ---------------------------------------------------------------- language and theme

const META = {
  title: document.title,
  description: document.querySelector('meta[name="description"]')?.content ?? "",
  ogTitle: document.querySelector('meta[property="og:title"]')?.content ?? "",
  ogDescription: document.querySelector('meta[property="og:description"]')?.content ?? "",
};
function translate() {
  document.documentElement.lang = ui;
  document.documentElement.dir = ui === "ar" ? "rtl" : "ltr";
  document.title = ui === "ar" ? AR["meta.title"] : META.title;
  const setMeta = (selector, value) => { const node = document.querySelector(selector); if (node) node.content = value; };
  setMeta('meta[name="description"]', ui === "ar" ? AR["meta.description"] : META.description);
  setMeta('meta[property="og:title"]', ui === "ar" ? AR["meta.ogTitle"] : META.ogTitle);
  setMeta('meta[property="og:description"]', ui === "ar" ? AR["meta.ogDescription"] : META.ogDescription);
  for (const node of document.querySelectorAll("[data-i18n]")) {
    node.dataset.en ??= node.textContent;
    node.textContent = ui === "ar" ? AR[node.dataset.i18n] : node.dataset.en;
  }
  for (const node of document.querySelectorAll("[data-i18n-label]")) {
    node.dataset.en ??= node.getAttribute("aria-label") ?? "";
    node.setAttribute("aria-label", ui === "ar" ? AR[node.dataset.i18nLabel] : node.dataset.en);
  }
  for (const image of document.querySelectorAll("[data-badge]")) {
    image.src = `assets/badges/${image.dataset.badge}${ui === "ar" ? "-ar" : ""}.svg`;
    image.alt = (ui === "ar" ? image.dataset.altAr : image.dataset.altEn) ?? image.alt;
  }
  const toggle = $("[data-lang-toggle]");
  toggle.textContent = ui === "ar" ? "English" : "العربية";
  toggle.lang = ui === "ar" ? "en" : "ar";
}
$("[data-lang-toggle]").onclick = () => {
  ui = ui === "ar" ? "en" : "ar";
  localStorageSet("ui", ui);
  translate();
  showStarters();
  showUpdates();
  showStatus();
  run();
};
const currentTheme = () => document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
function syncThemeButton() {
  $("[data-theme-toggle]").setAttribute("aria-pressed", String(currentTheme() === "dark"));
}
const themeQuery = matchMedia("(prefers-color-scheme: dark)");
if (themeQuery.addEventListener) themeQuery.addEventListener("change", syncThemeButton);
$("[data-theme-toggle]").onclick = () => {
  document.documentElement.dataset.theme = currentTheme() === "dark" ? "light" : "dark";
  localStorageSet("theme", document.documentElement.dataset.theme);
  syncThemeButton();
};
$("[data-fields]").addEventListener("submit", (event) => event.preventDefault());

translate();
syncThemeButton();
showStarters();
run();
showUpdates();
showStatus();
