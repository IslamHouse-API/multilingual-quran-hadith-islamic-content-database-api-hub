// <hadith-of-the-day lang="en"></hadith-of-the-day>
// Shows one hadith a day from HadeethEnc.com, the same one for everyone reading in that language. No packages, no tracking.
//   lang    language of the text (default: the language of the page)
//   topic   number of a HadeethEnc category (default: 5, Virtues and Manners)
const API = "https://hadeethenc.com/api/v1";
const RTL = new Set(["ar", "fa", "ur", "ps", "ug", "ku", "sd", "prs", "nqo"]);

const STYLE = `
  :host { display: block; font: inherit; color: inherit; }
  :host([hidden]) { display: none; }
  figure { margin: 0; padding: 1.25rem 1.5rem; border: 1px solid color-mix(in srgb, currentColor 18%, transparent); border-radius: 14px; }
  blockquote { margin: 0; line-height: 1.75; white-space: pre-line; }
  figcaption { margin-top: .9rem; font-size: .88em; opacity: .8; }
  a { color: inherit; }`;

class HadithOfTheDay extends HTMLElement {
  async connectedCallback() {
    this.hidden = true;
    try {
      const hadith = await this.today();
      const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
      const make = (tag, props, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
      const link = make("a", { href: `https://hadeethenc.com/${this.language}/browse/hadith/${hadith.id}` }, "HadeethEnc.com");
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

  get language() { return (this.getAttribute("lang") || document.documentElement.lang || "en").split("-")[0]; }

  async today() {
    const day = Math.floor(Date.now() / 86_400_000);
    const topic = this.getAttribute("topic") || "5";
    // One visitor asks the API once a day.
    const key = `hadith-of-the-day/${this.language}/${topic}`;
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (saved?.day === day) return saved.hadith;

    const list = (page) => ask(`/hadeeths/list?language=${this.language}&category_id=${topic}&per_page=1&page=${page}`);
    const total = Number((await list(1)).meta.total_items);
    const { data } = await list((day % total) + 1);
    const { id, hadeeth, grade, attribution } = await ask(`/hadeeths/one?language=${this.language}&id=${data[0].id}`);
    const hadith = { id, hadeeth, grade, attribution };
    localStorage.setItem(key, JSON.stringify({ day, hadith }));
    return hadith;
  }
}

async function ask(path) {
  const response = await fetch(API + path);
  if (!response.ok) throw new Error(`the API answered ${response.status}`);
  return response.json();
}

customElements.define("hadith-of-the-day", HadithOfTheDay);
