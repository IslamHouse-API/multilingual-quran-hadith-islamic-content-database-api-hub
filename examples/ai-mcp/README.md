# AI assistant with sources

Checks a hadith that an assistant quoted. It asks the hosted HadeethEnc server and prints the published text with its grade and link, or says plainly that it was not found. No key, no packages, Node.js 18 or newer.

```bash
node check-quote.mjs en "Religion is sincerity"
```

```text
Found. The published text:

Abu Ruqayyah Tamīm ibn Aws ad-Dāri (may Allah be pleased with him) reported that the Prophet (ﷺ) said: "Religion is sincerity." …

Authentic, Narrated by Muslim
https://hadeethenc.com/en/browse/hadith/66516
```

The exit code is `0` when it is found, `2` when it is not, and `1` for a malformed question or a server error, so you can use it in tests of your own assistant.

## Give your assistant the same server

One line connects it to Claude Code; [the guide](../../docs/AI.md) has the others:

```bash
claude mcp add --transport http hadeethenc https://hadeethenc.com/mcp/
```

Then ask: *Find an authentic hadith about kindness to neighbours, with its source.*

## How it works

1. `search_hadeeths` finds hadiths close to the quote.
2. The program compares the quote with each result, one place of the text at a time, and long words count more than short ones.
3. `get_hadeeth_by_id` brings the published text of the best result.
4. Below 60% likeness it says "not found". It never says that a hadith is weak: the site publishes a selection of hadiths, not all of them.
