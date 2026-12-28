# AI assistants and agents

A language model that quotes from memory mixes real hadiths with invented ones, and changes the words of Quran translations. Give it the sources instead: it reads the published text and names where it comes from.

## Connect a ready server (MCP)

| Server | What it gives | How it connects |
|---|---|---|
| **HadeethEnc** | Search the hadiths; read a hadith with its grade, attribution and explanation | `https://hadeethenc.com/mcp/` (hosted, nothing to install, no key) |
| **[islamic-content-mcp-server](https://www.npmjs.com/package/islamic-content-mcp-server)** | Quran translations, hadiths and other sites (npm package published by an independent maintainer; not reviewed by IslamHouse.com) | `npx -y islamic-content-mcp-server@1.1.12` (runs on your computer, needs Node.js) |

**Claude Code**

```bash
claude mcp add --transport http hadeethenc https://hadeethenc.com/mcp/
claude mcp add islamic-content -- npx -y islamic-content-mcp-server@1.1.12
```

**Codex**

```bash
codex mcp add hadeethenc --url https://hadeethenc.com/mcp/
codex mcp add islamic-content -- npx -y islamic-content-mcp-server@1.1.12
```

**Cursor and others** that read an `mcp.json` file:

```json
{
  "mcpServers": {
    "hadeethenc": { "url": "https://hadeethenc.com/mcp/" },
    "islamic-content": { "command": "npx", "args": ["-y", "islamic-content-mcp-server@1.1.12"] }
  }
}
```

**VS Code**, in `.vscode/mcp.json`:

```json
{
  "servers": {
    "hadeethenc": { "type": "http", "url": "https://hadeethenc.com/mcp/" }
  }
}
```

**Claude on the web and other apps with connectors:** open the settings for connectors, add a custom connector and paste `https://hadeethenc.com/mcp/`.

## Teach your coding agent

An agent that writes your app needs to know the requests, not only the content. The skill [`quran-hadith-api`](../skills/quran-hadith-api/SKILL.md) gives it the addresses, the rules for quoting and the things that surprise developers, with a script that prints any verse or hadith with its source.

```bash
npx skills@1.12.2 add IslamHouse-API/multilingual-quran-hadith-islamic-content-database-api-hub
```

It needs Node.js 22.20 or newer.

It works with Claude Code, Codex, Cursor, GitHub Copilot and many others. In Claude Code you can also install it as a plugin, which connects the HadeethEnc server as well:

```text
/plugin install quran-hadith-api --marketplace IslamHouse-API/multilingual-quran-hadith-islamic-content-database-api-hub
```

Or copy the folder `skills/quran-hadith-api` to the skills folder of your agent. Then ask it, for example: *Add a page that shows Surah Al-Kahf with an Indonesian translation.*

## Instructions for the assistant

Add these to the system prompt of an assistant that answers questions about Islam. The assistant finds the text and shows it as it was published. It does not write its own version, because one wrong word can change the meaning of a verse or a hadith:

```text
Quran and hadith:
- Quote only text returned by the tools. Never quote a verse or a hadith from memory.
- Copy the published text exactly as it was returned. Do not present your own translation, summary or explanation as the published text.
- If the person asks what a hadith means, give the published explanation, also exactly as it was returned.
- If there is no translation in the person's language, say so and offer the languages that exist.
- With a verse, give the surah and verse number, the name of the translation and its version.
- With a hadith, give its grade, its attribution and the link to its page.
- If the tools find nothing, say that you did not find it in the source. Do not call a hadith weak or fabricated because it was not found.
- For a personal religious ruling, advise the person to ask a qualified scholar.
```

## Build your own search (RAG)

1. **Download, do not crawl.** Use the [ready databases](RECIPES.md#work-without-internet): one ZIP archive for each translation and one for all hadiths of a language.
2. **One verse or one hadith is one record.** Do not cut texts at a number of characters: half a hadith can say the opposite of the whole.
3. **Save the reference with each record:** surah and verse, or hadith number, with the language, the translation key, the version, the grade and the attribution.
4. **Search the translation and the explanation, show the text.** The explanation is what makes a hadith easy to find; the hadith is what you quote.
5. **Check the quotes before you show them.** Compare every quoted sentence with the saved text and remove the ones that do not match. [`check-quote.mjs`](../examples/ai-mcp) shows one way.
6. **Update by version,** as described in [Keep a copy up to date](RECIPES.md#keep-a-copy-up-to-date).

## Read the documentation with an assistant

- [`llms.txt`](../llms.txt) of this repository, and of the sites: [QuranEnc](https://quranenc.com/llms.txt), [HadeethEnc](https://hadeethenc.com/llms.txt), [IslamHouse](https://islamhouse.com/llms.txt).
- OpenAPI descriptions, from which an assistant can write a client in any language: [QuranEnc](../openapi/quranenc.json), [HadeethEnc](../openapi/hadeethenc.json), [IslamHouse](../openapi/islamhouse.json).
- Every hadith page has a clean text version: add `.md` to its address, for example <https://hadeethenc.com/en/browse/hadith/4560.md>.

## What is allowed

Search, indexing, RAG and assistants are allowed without prior permission, under the [usage policy](../README.md#-apps-and-artificial-intelligence). The assistant retrieves the texts and quotes them exactly. It may write its own summaries or explanations only when clearly marked as its own, and must not present them as the published text or as approved by the platforms. A paid app must keep the content free for readers and not behind a paywall.
