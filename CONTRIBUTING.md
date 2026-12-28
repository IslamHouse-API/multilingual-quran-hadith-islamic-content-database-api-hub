# How to help

You do not need to be an expert. Correcting one word is a real contribution.

## You found a mistake in a text

Texts are corrected at their source, so that everyone gets the correction:

| Text | The quickest way |
|---|---|
| Quran translation | The note button beside the verse on [QuranEnc.com](https://quranenc.com), or the [contact page](https://quranenc.com/en/home/contact_us) |
| Hadith or its explanation | The comment button on the hadith page on [HadeethEnc.com](https://hadeethenc.com), or the [contact page](https://hadeethenc.com/en/home/contact) |
| Book, article, audio or video | <admin@islamhouse.com>, with the link of the item |
| Not sure, or many corrections in one list | [Open an issue](https://github.com/IslamHouse-API/multilingual-quran-hadith-islamic-content-database-api-hub/issues/new?template=content-correction.yml) here |

Please write the place exactly (surah and verse, or the link), the text as it is now, and the text you suggest with its reason.

## An API does not work

First look at [when something does not work](docs/RECIPES.md#when-something-does-not-work). If your case is not there, [report it](https://github.com/IslamHouse-API/multilingual-quran-hadith-islamic-content-database-api-hub/issues/new?template=api-problem.yml) with the address you called and the answer you got.

## A security problem

Please do not open a public issue. Follow [SECURITY.md](SECURITY.md) and write to <admin@islamhouse.com>.

## Add an example

Examples in languages we do not have yet are very welcome: Kotlin, Swift, PHP, C#, Go, Rust and others. An example is accepted when:

- it runs from its folder with one or two commands, written in its `README.md`;
- it does one useful thing and can be read in a few minutes;
- it names the source beside the text, and does not change the text;
- it has no keys, tokens or personal information;
- it uses as few packages as possible.

Open a pull request with a new folder under `examples/`, and add a line to `examples/README.md`.

## Improve the documentation

Small corrections can go straight to a pull request. The API descriptions in `openapi/` have two origins:

- `quranenc.json` and `hadeethenc.json` are copies of the files published by the sites. Do not edit them here; `node tools/sync-openapi.mjs` refreshes them.
- `islamhouse.json` is maintained here. After a change, run:

```bash
node tools/build-postman.mjs   # writes the Postman collections again
node tools/check.mjs           # calls every documented GET endpoint and reports the ones that fail
```

## Add your project to the showcase

[Fill in this form](https://github.com/IslamHouse-API/multilingual-quran-hadith-islamic-content-database-api-hub/issues/new?template=add-your-project.yml). [How a project is listed](SHOWCASE.md#how-a-project-is-listed).

---

By taking part you agree to our [code of conduct](CODE_OF_CONDUCT.md). Code you contribute is published under the [MIT License](LICENSE).
