// Checks a hadith that an AI assistant (or anyone) quoted, against HadeethEnc.com.
//   node check-quote.mjs en "Religion is sincerity"
// It talks to the hosted MCP server directly, so it also shows what an assistant does behind the scenes.
// Node.js 18 or newer. Nothing to install and no key.
const SERVER = "https://hadeethenc.com/mcp/";
const [language = "en", ...rest] = process.argv.slice(2);
const quote = rest.join(" ").trim();
if (!quote) {
  console.log('Write a language and a quote: node check-quote.mjs en "Religion is sincerity"');
  process.exit(1);
}

let id = 0;
async function tool(name, args) {
  const response = await fetch(SERVER, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } }),
  });
  const { result, error } = await response.json();
  if (error || result.isError) throw new Error(error?.message ?? result.content[0].text);
  const text = result.content[0]?.text ?? "";
  // "No matching hadeeths were found." comes as a plain sentence, the results as JSON.
  return /^[[{]/.test(text) ? JSON.parse(text) : [];
}

const words = (text) => text.toLocaleLowerCase(language).normalize("NFKD").replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]+/gu) ?? [];
/**
 * How much of the quote appears together in one place of the text: 1 means all of it. Long words count more than short
 * ones, and looking at one place at a time keeps a long hadith from matching only because it contains many common words.
 */
function likeness(text) {
  const asked = [...new Set(words(quote))];
  const all = words(text);
  const size = Math.ceil(asked.length * 1.6) + 2;
  let best = 0;
  for (let start = 0; start === 0 || start + size <= all.length; start++) {
    const place = new Set(all.slice(start, start + size));
    best = Math.max(best, asked.reduce((sum, word) => sum + (place.has(word) ? word.length : 0), 0));
  }
  return best / asked.reduce((sum, word) => sum + word.length, 0);
}

const found = await tool("search_hadeeths", { language, phrase: Buffer.from(quote).subarray(0, 120).toString().replace(/\uFFFD$/, "") });
const best = found.map((entry) => ({ ...entry, share: Math.max(likeness(entry.title), likeness(entry.hadith_text)) })).sort((a, b) => b.share - a.share)[0];

if (!best || best.share < 0.6) {
  // The site publishes a selection of hadiths, so "not found" is not a judgement on the hadith.
  console.log("Not found in HadeethEnc.com. Do not present it as a verified hadith.");
  console.log("This does not mean that it is weak or fabricated: the site publishes a selection.");
  process.exitCode = 2;
} else {
  const hadith = await tool("get_hadeeth_by_id", { language, id: String(best.id) });
  console.log(best.share > 0.9 ? "Found. The published text:\n" : "A similar hadith was found. Use the published wording, not the quote:\n");
  console.log(hadith.hadeeth);
  console.log(`\n${[hadith.grade, hadith.attribution].filter(Boolean).join(", ")}`);
  console.log(`https://hadeethenc.com/${language}/browse/hadith/${best.id}`);
}
