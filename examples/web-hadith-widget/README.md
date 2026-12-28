# Hadith of the day

A small web component that shows one hadith a day with its grade, its source and a link to the full explanation. It works in any website: plain HTML, WordPress, Blogger, React and others.

**[Open it](https://islamhouse-api.github.io/multilingual-quran-hadith-islamic-content-database-api-hub/examples/web-hadith-widget/)**

## Add it to your site

Copy `widget.js` to your site (adjust the path in the snippet if it sits in another folder), then paste this where the hadith should appear:

```html
<script type="module" src="./widget.js"></script>
<hadith-of-the-day lang="en"></hadith-of-the-day>
```

To try it without copying anything, [open the demo page](https://islamhouse-api.github.io/multilingual-quran-hadith-islamic-content-database-api-hub/examples/web-hadith-widget/). Do not load `widget.js` on a production site from the `main` branch of this repository: that file can change without notice. Copy `widget.js` into your site, or load a versioned copy that you control.

| Attribute | Meaning | Default |
|---|---|---|
| `lang` | Language of the text. See [the list](https://hadeethenc.com/api/v1/languages) | The language of the page |
| `topic` | A category number. See [the categories](https://hadeethenc.com/api/v1/categories/roots?language=en) | `5`, Virtues and Manners |

## Good to know

- On the same day, everyone reading in the same language sees the same hadith. Each visitor loads it once a day (up to three API requests on the first load; later visits use the browser cache).
- On a site with a strict Content-Security-Policy, allow `style-src 'unsafe-inline'` for the widget's shadow style and `connect-src https://hadeethenc.com`.
- If the API cannot be reached, the box stays hidden and your page is not affected.
- The text is shown exactly as published, with its source. Please keep it that way when you change the design.
