// Vane: the HVAC Expert
// A Supabase Edge Function named "expert". It keeps your Claude API key off the phones.
// Secrets it uses (Edge Functions > Secrets):
//   ANTHROPIC_API_KEY  required. Never put this in the app or on GitHub.
//   CLAUDE_MODEL       optional. claude-opus-5-6 if left out. claude-sonnet-5-6 also works.
// Only people signed in to the app can use it. Set a monthly spend limit in the Claude Console too.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json" } });

// The built-in JWT check also lets the app's public key through, so ask Supabase who is really calling.
async function signedIn(req: Request): Promise<boolean> {
  const auth = req.headers.get("authorization") ?? "", apikey = req.headers.get("apikey") ?? "";
  if (!auth.startsWith("Bearer ") || !apikey) return false;
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, { headers: { authorization: auth, apikey } });
  if (!r.ok) return false;
  const u = await r.json();
  if (!u?.id || u.role !== "authenticated" || u.is_anonymous) return false;
  // Being able to sign in isn't enough: they have to be on the shop's team list. (An older setup without that list answers 404, which is fine.)
  const t = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/vane_role`, { method: "POST", headers: { authorization: auth, apikey, "content-type": "application/json" }, body: "{}" });
  if (t.status === 404) return true;
  return t.ok && !!(await t.json());
}

type Block = Record<string, any>;
type Msg = { role: "user" | "assistant"; content: string | Block[] };

function checkMessages(m: unknown): Msg[] | null {
  if (!Array.isArray(m) || !m.length || m.length > 30) return null;
  for (const x of m) {
    if (x?.role !== "user" && x?.role !== "assistant") return null;
    if (typeof x.content === "string") continue;
    if (!Array.isArray(x.content) || !x.content.every((b: Block) => b?.type === "text" || b?.type === "image")) return null;
  }
  return m[0].role === "user" && m[m.length - 1].role === "user" ? (m as Msg[]) : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "POST only" });
  if (!(await signedIn(req))) return json(401, { error: "Please sign in again." });
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json(503, { code: "no_key", error: "The Claude key isn't set up yet." });

  const raw = await req.text();
  if (raw.length > 6_000_000) return json(413, { error: "Those photos are too big. Send fewer at once." });
  let body: any;
  try { body = JSON.parse(raw); } catch { return json(400, { error: "Bad request" }); }
  const messages = checkMessages(body.messages);
  if (!messages) return json(400, { error: "Bad request" });

  const model = Deno.env.get("CLAUDE_MODEL") || "claude-opus-5-6";
  const ask = (msgs: Msg[]) =>
    fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: req.signal,
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model,
        max_tokens: 16000,
        output_config: { effort: "low" },
        stream: true,
        system: String(body.system ?? "").slice(0, 60_000),
        messages: msgs,
        ...(body.search
          ? { tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 4, allowed_callers: ["direct"] }] }
          : {}),
      }),
    });

  const first = await ask(messages);
  if (!first.ok || !first.body) {
    const e = await first.json().catch(() => ({}));
    console.error("Claude API", first.status, e?.error?.message);
    if (first.status === 401) return json(503, { code: "no_key", error: "Claude didn't accept the API key. Check the ANTHROPIC_API_KEY secret." });
    if (first.status === 429 || first.status === 529) return json(429, { code: "rate_limited", error: "Claude is busy. Try again in a minute." });
    return json(502, { error: e?.error?.message ?? "Claude didn't answer." });
  }

  // Send simple one-line events to the app: text, search, src, done, err
  const enc = new TextEncoder();
  const out = new ReadableStream({
    async start(ctrl) {
      const send = (o: unknown) => ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        let res: Response = first;
        const convo = [...messages];
        for (let turn = 0; turn < 4; turn++) {
          const { blocks, stop } = await readTurn(res, send);
          if (stop !== "pause_turn") { send({ t: "done", stop }); break; }
          // A long search was paused. Hand the turn back unchanged so Claude can finish it.
          convo.push({ role: "assistant", content: blocks });
          res = await ask(convo);
          if (!res.ok) throw new Error("Claude stopped partway through. Try again.");
          if (turn === 3) send({ t: "done", stop: "max_tokens" });
        }
      } catch (e) {
        send({ t: "err", m: e instanceof Error ? e.message : "Something went wrong" });
      }
      ctrl.close();
    },
  });
  return new Response(out, { headers: { ...CORS, "content-type": "application/x-ndjson", "cache-control": "no-store" } });
});

async function readTurn(res: Response, send: (o: unknown) => void) {
  const blocks: Block[] = [], partial: string[] = [];
  let stop = "end_turn", buf = "";
  const dec = new TextDecoder(), rd = res.body!.getReader();
  const handle = (e: any) => {
    if (e.type === "content_block_start") {
      blocks[e.index] = { ...e.content_block };
      partial[e.index] = "";
      // keep words on either side of a search from running together
      if (e.content_block.type === "text" && blocks.slice(0, e.index).some((b) => b?.type === "web_search_tool_result") && blocks[e.index - 1]?.type !== "text") send({ t: "text", v: "\n\n" });
    } else if (e.type === "content_block_delta") {
      const b = blocks[e.index], d = e.delta;
      if (d.type === "text_delta") { b.text = (b.text ?? "") + d.text; send({ t: "text", v: d.text }); }
      else if (d.type === "input_json_delta") partial[e.index] += d.partial_json;
      else if (d.type === "thinking_delta") b.thinking = (b.thinking ?? "") + d.thinking;
      else if (d.type === "signature_delta") b.signature = d.signature;
      else if (d.type === "citations_delta") {
        (b.citations = b.citations ?? []).push(d.citation);
        if (d.citation?.url) send({ t: "src", url: d.citation.url, title: d.citation.title ?? d.citation.url });
      }
    } else if (e.type === "content_block_stop") {
      const b = blocks[e.index];
      if (partial[e.index]) { try { b.input = JSON.parse(partial[e.index]); } catch { /* leave as sent */ } }
      if (b?.type === "server_tool_use" && b.input?.query) send({ t: "search", v: String(b.input.query) });
    } else if (e.type === "message_delta") { if (e.delta?.stop_reason) stop = e.delta.stop_reason; }
    else if (e.type === "error") throw new Error(e.error?.message ?? "Claude had a problem");
  };
  for (;;) {
    const { value, done } = await rd.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      const data = chunk.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
      if (data) handle(JSON.parse(data));
    }
  }
  return { blocks: blocks.filter(Boolean), stop };
}
