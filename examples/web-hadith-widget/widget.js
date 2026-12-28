// <hadith-of-the-day lang="en"></hadith-of-the-day>
// Shows one hadith a day from HadeethEnc.com, the same one for everyone reading in that language. No packages, no tracking.
//   lang    language of the text (default: the language of the page)
//   topic   number of a HadeethEnc category (default: 5, Virtues and Manners)
const API = "https://hadeethenc.com/api/v1";
const RTL = new Set(["ar", "fa", "ur", "ps", "ug", "ku", "sd", "prs", "nqo", "ks", "rhg", "bla", "he", "dv"]);
const MAX_CHARS = 5_000_000;

const STYLE = `
  :host { display: block; font: inherit; color: inherit; }
  :host([hidden]) { display: none; }
  figure { margin: 0; padding: 1.25rem 1.5rem; border: 1px solid color-mix(in srgb, currentColor 18%, transparent); border-radius: 14px; }
  blockquote { margin: 0; line-height: 1.75; white-space: pre-line; }
  figcaption { margin-top: .9rem; font-size: .88em; opacity: .8; }
  a { color: inherit; }`;

const cacheGet = (key) => {
  try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; }
};
const cacheSet = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage can be disabled */ }
};

class HadithOfTheDay extends HTMLElement {
  async connectedCallback() {
    this.hidden = true;
    try {
      const hadith = await this.today();
      const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
      const make = (tag, props = {}, ...children) => {
        const node = document.createElement(tag);
        for (const [key, value] of Object.entries(props)) {
          if (key in node) node[key] = value;
          else node.setAttribute(key, value);
        }
        node.append(...children);
        return node;
      };
      const link = make("a", { href: `https://hadeethenc.com/${encodeURIComponent(this.language)}/browse/hadith/${encodeURIComponent(hadith.id)}` }, "HadeethEnc.com");
      root.replaceChildren(
        make("style", {}, STYLE),
        make("figure", { lang: this.language, dir: RTL.has(this.language) ? "rtl" : "ltr" },
          make("blockquote", {}, hadith.hadeeth),
          make("figcaption", {}, [hadith.grade, hadith.attribution].filter(Boolean).join(" · "), " · ", link)));
      this.hidden = false;
    } catch (error) {
      // A widget must never break the page around it: without an answer it stays hidden.
      console.warn("hadith-of-the-day:", error.message);
    }
  }

  get language() {
    const candidate = (this.getAttribute("lang") || document.documentElement.lang || "en").split("-")[0].toLowerCase();
    return /^[a-z]{2,3}$/.test(candidate) ? candidate : "en";
  }

  async today() {
    const now = new Date();
    // A local calendar day, so the hadith changes at local midnight.
    const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
    const topicAttribute = this.getAttribute("topic") ?? "5";
    const topic = /^\d+$/.test(topicAttribute) ? topicAttribute : "5";
    // One visitor asks the API once a day.
    const key = `hadith-of-the-day/${this.language}/${topic}`;
    const saved = cacheGet(key);
    if (saved?.day === day && saved.hadith) return saved.hadith;

    const language = encodeURIComponent(this.language);
    const list = (page) => ask(`/hadeeths/list?language=${language}&category_id=${topic}&per_page=1&page=${page}`);
    const total = Number((await list(1))?.meta?.total_items) || 0;
    if (total <= 0) throw new Error("no hadiths for this language");
    const listing = await list((day % total) + 1);
    const first = listing?.data?.[0];
    if (!first?.id) throw new Error("no hadith in the answer");
    const entry = await ask(`/hadeeths/one?language=${language}&id=${encodeURIComponent(first.id)}`);
    if (!entry || typeof entry.hadeeth !== "string") throw new Error("the API answer has no hadith text");
    const hadith = { id: entry.id ?? first.id, hadeeth: entry.hadeeth, grade: entry.grade, attribution: entry.attribution };
    cacheSet(key, { day, hadith });
    return hadith;
  }
}

async function ask(path) {
  const response = await fetch(API + path, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`the API answered ${response.status}`);
  const text = await response.text();
  if (text.length > MAX_CHARS) throw new Error("the answer is too large");
  return JSON.parse(text);
}

customElements.define("hadith-of-the-day", HadithOfTheDay);
