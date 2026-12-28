// Checks a hadith that an AI assistant (or anyone) quoted, against HadeethEnc.com.
//   node check-quote.mjs en "Religion is sincerity"
// It talks to the hosted MCP server directly, so it also shows what an assistant does behind the scenes.
// Node.js 18 or newer. Nothing to install and no key.
const SERVER = "https://hadeethenc.com/mcp/";
const MAX_CHARS = 5_000_000;
const LANGUAGE = /^[a-z]{2,3}$/i;
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;

const clean = (value) => String(value ?? "").replace(CONTROL, "");

async function readTextLimited(response) {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_CHARS) throw new Error("The answer is too large");
  if (!response.body?.getReader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > MAX_CHARS) throw new Error("The answer is too large");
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
    if (size > MAX_CHARS) {
      await reader.cancel().catch(() => {});
      throw new Error("The answer is too large");
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

main().catch((error) => {
  console.error(clean(error?.message ?? error));
  process.exitCode = 1;
});

async function main() {
  const [languageArg = "en", ...rest] = process.argv.slice(2);
  const language = languageArg.toLowerCase();
  const quote = rest.join(" ").trim();
  if (!quote) {
    console.log('Write a language and a quote: node check-quote.mjs en "Religion is sincerity"');
    process.exitCode = 1;
    return;
  }
  if (!LANGUAGE.test(language)) {
    console.log('Write a language code such as en or ar: node check-quote.mjs en "Religion is sincerity"');
    process.exitCode = 1;
    return;
  }
  const characters = [...quote];
  if (characters.length < 3) {
    console.log("The quote must contain at least 3 characters.");
    process.exitCode = 1;
    return;
  }
  if (characters.length > 4000) {
    console.log("The quote is too long to check (limit 4000 characters).");
    process.exitCode = 1;
    return;
  }

  const lower = (text) => {
    try { return text.toLocaleLowerCase(language); } catch { return text.toLowerCase(); }
  };
  const words = (text) => lower(String(text ?? "")).normalize("NFKD").replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]+/gu) ?? [];
  const quoteWords = words(quote);
  if (quoteWords.length < 2) {
    console.log("The quote is too short to verify reliably. Write at least two words.");
    process.exitCode = 1;
    return;
  }
  const asked = [...new Set(quoteWords)];

  let id = 0;
  let sessionId = null;
  let initialized = false;
  function headers() {
    const value = { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18" };
    if (sessionId) value["Mcp-Session-Id"] = sessionId;
    return value;
  }
  function parseSse(text) {
    const events = [];
    let data = [];
    const push = () => {
      if (!data.length) return;
      const raw = data.join("\n");
      data = [];
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) events.push(...parsed);
        else events.push(parsed);
      } catch {
        // Ignore non-JSON events (comments, keep-alives).
      }
    };
    for (const line of text.split(/\r?\n/)) {
      if (line === "") push();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
    push();
    return events;
  }
  async function rpc(method, params) {
    const requestId = ++id;
    for (let attempt = 0; ; attempt++) {
      let response;
      try {
        response = await fetch(SERVER, {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({ jsonrpc: "2.0", id: requestId, method, params }),
          signal: AbortSignal.timeout(30_000),
        });
      } catch (error) {
        if (attempt === 0) continue;
        throw error;
      }
      if (response.status >= 500 && attempt === 0) continue;
      if (!response.ok) throw new Error(`The server answered ${response.status}`);
      sessionId = response.headers.get("mcp-session-id") ?? sessionId;
      const text = await readTextLimited(response);
      let answers;
      if ((response.headers.get("content-type") ?? "").includes("text/event-stream")) {
        answers = parseSse(text);
      } else {
        try {
          const parsed = JSON.parse(text);
          answers = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
          throw new Error("The server did not answer with JSON");
        }
      }
      const answer = answers.find((entry) => entry && entry.id === requestId);
      if (!answer) throw new Error("The server did not return a matching response");
      if (answer.error) throw new Error(clean(answer.error.message ?? "The server reported an error"));
      return answer.result;
    }
  }
  async function notify(method, params) {
    const response = await fetch(SERVER, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ jsonrpc: "2.0", method, params }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
    sessionId = response.headers.get("mcp-session-id") ?? sessionId;
    await response.text();
  }
  async function tool(name, args) {
    if (!initialized) {
      await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check-quote", version: "1.0" } });
      await notify("notifications/initialized", {});
      initialized = true;
    }
    const result = await rpc("tools/call", { name, arguments: args });
    if (result?.isError) throw new Error(clean(result.content?.[0]?.text ?? "The server reported an error"));
    const content = result?.content?.[0]?.text ?? "";
    if (!content) return null;
    try { return JSON.parse(content); } catch { return null; } // A plain sentence means that nothing was found.
  }

  function likeness(text) {
    const all = words(text);
    const total = asked.reduce((sum, word) => sum + word.length, 0);
    if (!total) return 0;
    const size = Math.ceil(asked.length * 1.6) + 2;
    let best = 0;
    for (let start = 0; start === 0 || start + size <= all.length; start++) {
      const place = new Set(all.slice(start, start + size));
      best = Math.max(best, asked.reduce((sum, word) => sum + (place.has(word) ? word.length : 0), 0));
    }
    return best / total;
  }

  function hasInOrder(sequence, haystack) {
    if (sequence.length > haystack.length) return false;
    outer: for (let start = 0; start + sequence.length <= haystack.length; start++) {
      for (let offset = 0; offset < sequence.length; offset++) {
        if (haystack[start + offset] !== sequence[offset]) continue outer;
      }
      return true;
    }
    return false;
  }

  function score(entry) {
    const title = String(entry?.title ?? "");
    const text = String(entry?.hadith_text ?? "");
    let share = Math.max(likeness(title), likeness(text));
    // A reordered bag of words is at most "similar", never "found".
    if (share > 0.9 && !hasInOrder(quoteWords, words(text)) && !hasInOrder(quoteWords, words(title))) share = 0.85;
    return { ...entry, share };
  }

  const phrase = characters.slice(0, 120).join("");
  const found = await tool("search_hadeeths", { language, phrase });
  const entries = Array.isArray(found) ? found : Array.isArray(found?.data) ? found.data : [];
  const best = entries.map(score).sort((a, b) => b.share - a.share)[0];

  if (!best || best.share < 0.6) {
    // The site publishes a selection of hadiths, so "not found" is not a judgement on the hadith.
    console.log("Not found in HadeethEnc.com. Do not present it as a verified hadith.");
    console.log("This does not mean that it is weak or fabricated: the site publishes a selection.");
    process.exitCode = 2;
    return;
  }
  if (best.id == null || best.id === "") throw new Error("The server returned a match without an id.");
  const hadith = await tool("get_hadeeth_by_id", { language, id: String(best.id) });
  if (!hadith || typeof hadith !== "object" || typeof hadith.hadeeth !== "string") {
    throw new Error("The server did not return the text of the hadith.");
  }
  console.log(best.share > 0.9 ? "Found. The published text:\n" : "A similar hadith was found. Use the published wording, not the quote:\n");
  console.log(clean(hadith.hadeeth));
  console.log(`\n${clean([hadith.grade, hadith.attribution].filter(Boolean).join(", "))}`);
  console.log(`https://hadeethenc.com/${encodeURIComponent(language)}/browse/hadith/${encodeURIComponent(best.id)}`);
}
