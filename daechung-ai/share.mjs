// 대충AI 문지기: 다른 사람이 내 컴퓨터의 AI와 대화만 할 수 있게 해 줘요.
//   node share.mjs            이 컴퓨터에서만 시험
//   node share.mjs --open     인터넷에 열기 (Tailscale Funnel). 창을 닫으면 같이 닫혀요
// 모델 받기, 지우기, 목록 전체 보기는 막혀 있고, 대화 내용은 저장하지 않아요.
import http from "node:http";
import { spawn } from "node:child_process";

const PORT = Number(process.env.SHARE_PORT || 11500);
const OLLAMA = process.env.SHARE_OLLAMA || "http://127.0.0.1:11434";
const SITES = (process.env.SHARE_SITES || "https://afteroceanfrank.github.io").split(",");
const MODELS = ["gemma3:1b", "gemma4:e2b-it-qat", "gemma4:e4b-it-qat", "gemma4:12b-it-qat"];
const MAX_BODY = 48 * 1024, MAX_MESSAGES = 90, MAX_TEXT = 14000;
const PER_MINUTE = 40, MAX_WAITING = 12, TIMEOUT = 180000;

const hits = new Map(), waiting = [];
let running = false, count = 0, loaded = "", streak = 0;
setInterval(() => { const old = Date.now() - 60000; for (const [ip, t] of hits) if (t.at(-1) < old) hits.delete(ip); }, 60000).unref();

function tooMany(ip) {
  const now = Date.now(), t = (hits.get(ip) || []).filter(x => x > now - 60000);
  if (t.length >= PER_MINUTE) return true;
  t.push(now); hits.set(ip, t); return false;
}
// 한 번에 한 명씩: 그래픽카드가 버틸 수 있게 줄을 세워요.
// 모델을 갈아 끼우면 10초쯤 걸려서, 지금 올라간 모델을 쓰는 사람을 6번까지 먼저 받아요
function next() {
  const same = streak < 6 ? waiting.findIndex(w => w.model === loaded) : -1;
  waiting.splice(Math.max(same, 0), 1)[0]?.go();
}
function turn(model, signal) {
  return new Promise((ok, no) => {
    const go = () => {
      signal.removeEventListener("abort", out); running = true;
      streak = model === loaded ? streak + 1 : 0; loaded = model;
      ok(() => { running = false; next(); });
    };
    const me = { model, go };
    const out = () => { const i = waiting.indexOf(me); if (i >= 0) waiting.splice(i, 1); no(new Error("aborted")); };
    if (!running) return go();
    waiting.push(me); signal.addEventListener("abort", out, { once: true });
  });
}
function readBody(req) {
  return new Promise((ok, no) => {
    let size = 0; const parts = [];
    req.on("data", d => { size += d.length; if (size > MAX_BODY) { no(new Error("big")); req.pause(); } else parts.push(d); });
    req.on("end", () => ok(Buffer.concat(parts).toString("utf8"))); req.on("error", no);
  });
}
// 받은 값을 그대로 넘기지 않고, 허락된 것만 골라 새로 만들어요
function safeChat(b) {
  if (!b || !MODELS.includes(b.model) || !Array.isArray(b.messages) || b.messages.length > MAX_MESSAGES) return null;
  let total = 0; const messages = [];
  for (const m of b.messages) {
    if (!m || !["system", "user", "assistant"].includes(m.role) || typeof m.content !== "string") return null;
    total += m.content.length; messages.push({ role: m.role, content: m.content });
  }
  if (total > MAX_TEXT) return null;
  const num = (v, lo, hi, d) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d, o = b.options || {};
  return { model: b.model, messages, stream: b.stream !== false, think: false, keep_alive: "30m",
    options: { num_ctx: 4096, num_predict: Math.round(num(o.num_predict, 1, 450, 100)), temperature: num(o.temperature, 0, 1.3, .8), top_p: .95 } };
}
const server = http.createServer(async (req, res) => {
  const send = (code, data) => { if (res.headersSent) return res.end(); res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(data)); };
  try {
    const origin = req.headers.origin;
    if (!SITES.includes(origin)) return send(403, { error: "대충AI 사이트에서만 쓸 수 있어요" });
    res.setHeader("Access-Control-Allow-Origin", origin); res.setHeader("Vary", "Origin");
    if (req.method === "OPTIONS") { res.writeHead(204, { "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "3600" }); return res.end(); }
    const path = req.url.split("?")[0];
    if (req.method === "GET" && path === "/api/tags") {
      const r = await fetch(OLLAMA + "/api/tags", { signal: AbortSignal.timeout(4000) });
      const have = ((await r.json()).models || []).map(m => m.name).filter(n => MODELS.includes(n));
      return send(200, { models: have.map(name => ({ name })) });
    }
    if (req.method !== "POST" || path !== "/api/chat") return send(404, { error: "없는 기능이에요" });
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress).split(",").pop().trim();
    if (tooMany(ip)) return send(429, { error: "너무 빨리 물어보고 있어요" });
    let body; try { body = safeChat(JSON.parse(await readBody(req))); } catch (e) { return send(e.message === "big" ? 413 : 400, { error: "잘못된 요청이에요" }); }
    if (!body) return send(400, { error: "잘못된 요청이에요" });
    if (waiting.length >= MAX_WAITING) return send(503, { error: "지금 사람이 많아요" });
    const stop = new AbortController(); res.on("close", () => stop.abort());
    const done = await turn(body.model, stop.signal);
    try {
      const r = await fetch(OLLAMA + "/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.any([stop.signal, AbortSignal.timeout(TIMEOUT)]) });
      if (!r.ok) { await r.body?.cancel(); return send(502, { error: "AI가 대답하지 못했어요" }); }
      res.writeHead(200, { "Content-Type": body.stream ? "application/x-ndjson" : "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
      for await (const part of r.body) res.write(part);
      res.end(); process.stdout.write(`\r지금까지 ${++count}번 대답했어요. 기다리는 사람 ${waiting.length}명   `);
    } finally { done(); }
  } catch (e) { if (e.message !== "aborted" && e.name !== "AbortError") send(502, { error: "Ollama가 꺼져 있어요" }); else res.end(); }
});
server.headersTimeout = 10000; server.requestTimeout = 20000;
server.on("error", e => { console.error(e.code === "EADDRINUSE" ? "이미 켜져 있어요." : e.message); process.exit(1); });
server.listen(PORT, "127.0.0.1", () => {
  console.log("대충AI 문지기가 켜졌어요. 이 창을 닫으면 다른 사람은 못 써요.");
  if (!process.argv.includes("--open")) return;
  const t = spawn("tailscale", ["funnel", String(PORT)], { stdio: "inherit" });
  t.on("error", () => { console.error("Tailscale을 찾지 못했어요."); process.exit(1); });
  t.on("exit", c => { console.log("\n인터넷 연결이 닫혔어요."); process.exit(c || 0); });
  for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => { t.kill(); process.exit(0); });
});
