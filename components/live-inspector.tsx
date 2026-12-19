"use client";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * Where web-kernel's inspect API lives. Set NEXT_PUBLIC_API_BASE at build
 * time; `next dev` falls back to a local `drum-frontier serve`. With no API
 * configured the inspector does not render at all: it never fakes a crawl.
 */
export const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE ??
  (process.env.NODE_ENV === "development" ? "http://localhost:8080" : "")
).replace(/\/+$/, "");

const STAGES = [
  ["validation", "Validate"],
  ["robots", "robots.txt"],
  ["signature", "Sign"],
  ["fetch", "Fetch"],
  ["frontier", "Frontier"],
  ["extract", "Extract"],
] as const;
type Stage = (typeof STAGES)[number][0];

const PRESETS = [
  { url: "https://exa.ai/", label: "exa.ai", note: "polite crawl" },
  {
    url: "https://thinkingmachines.ai/",
    label: "thinkingmachines.ai",
    note: "modern site",
  },
  {
    url: "https://www.google.com/search?q=crawler",
    label: "google.com/search",
    note: "robots disallow",
  },
  { url: "http://127.0.0.1/", label: "127.0.0.1", note: "SSRF test" },
];

/** The client gives up if the stream has not finished by then. */
const CLIENT_TIMEOUT_MS = 35_000;

// Loose shape of the server's JSON; every field is optional on the wire.
type Data = Record<string, unknown> & {
  elapsed_ms?: number;
  stage_ms?: number;
};

type Failure = {
  kind: "offline" | "rate_limited" | "busy" | "timeout" | "server" | "dropped";
  message: string;
};

type Run = {
  target: string;
  stages: Partial<Record<Stage, Data>>;
  done: Data | null;
  streamError: Data | null;
  failure: Failure | null;
  running: boolean;
};

const str = (v: unknown) =>
  typeof v === "string" ? v : v == null ? "" : String(v);
const num = (v: unknown) => (typeof v === "number" ? v : undefined);
const bytes = (v: unknown) => {
  const n = num(v);
  if (n === undefined) return "–";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
};

/** Parse one SSE block ("event: x\ndata: {...}"). */
function parseBlock(block: string): [string, Data] | null {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:"))
      data.push(line.slice(5).replace(/^ /, ""));
  }
  if (!data.length) return null; // keep-alive comment
  try {
    return [event, JSON.parse(data.join("\n")) as Data];
  } catch {
    return null;
  }
}

export function LiveInspector() {
  const [input, setInput] = useState(PRESETS[0].url);
  const [run, setRun] = useState<Run | null>(null);
  const [health, setHealth] = useState<"checking" | "online" | "offline">(
    "checking",
  );
  const ctrl = useRef<AbortController | null>(null);

  // Is the API up? A real request, shown as-is in the panel header.
  useEffect(() => {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 6000);
    fetch(`${API_BASE}/api/health`, { signal: c.signal, cache: "no-store" })
      .then((r) => setHealth(r.ok ? "online" : "offline"))
      .catch(() => setHealth("offline"))
      .finally(() => clearTimeout(t));
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, []);

  // Cancel any in-flight inspection when the component unmounts.
  useEffect(() => () => ctrl.current?.abort(), []);

  const inspect = useCallback(async (raw: string) => {
    const target = raw.trim();
    if (!target) return;
    ctrl.current?.abort(); // a new inspection replaces the old one
    const c = new AbortController();
    ctrl.current = c;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      c.abort();
    }, CLIENT_TIMEOUT_MS);
    const fresh: Run = {
      target,
      stages: {},
      done: null,
      streamError: null,
      failure: null,
      running: true,
    };
    setRun(fresh);
    const update = (f: (r: Run) => Run) =>
      setRun((r) => (ctrl.current === c && r ? f(r) : r));
    const fail = (failure: Failure) =>
      update((r) => ({ ...r, failure, running: false }));

    let res: Response;
    try {
      res = await fetch(
        `${API_BASE}/api/inspect?url=${encodeURIComponent(target)}`,
        {
          signal: c.signal,
          headers: { Accept: "text/event-stream" },
          cache: "no-store",
        },
      );
    } catch {
      clearTimeout(timer);
      if (timedOut)
        fail({
          kind: "timeout",
          message: "The inspector did not answer in time.",
        });
      else if (!c.signal.aborted) {
        setHealth("offline");
        fail({
          kind: "offline",
          message: `The inspect API at ${API_BASE} is unreachable right now, so nothing was crawled.`,
        });
      }
      return;
    }
    setHealth("online");

    if (!res.ok) {
      clearTimeout(timer);
      let body: Data = {};
      try {
        body = (await res.json()) as Data;
      } catch {
        /* not JSON */
      }
      const retry = res.headers.get("Retry-After");
      const message =
        str(body.message) ||
        `The API answered HTTP ${res.status}${retry ? `; retry in ${retry} s` : ""}.`;
      fail({
        kind:
          res.status === 429
            ? "rate_limited"
            : res.status === 503
              ? "busy"
              : "server",
        message,
      });
      return;
    }

    const reader = res.body?.getReader();
    if (!reader) {
      clearTimeout(timer);
      fail({
        kind: "server",
        message: "This browser cannot read a streamed response.",
      });
      return;
    }
    const decoder = new TextDecoder();
    let buf = "";
    let finished = false;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const blocks = buf.split(/\r?\n\r?\n/);
        buf = blocks.pop() ?? "";
        for (const block of blocks) {
          const ev = parseBlock(block);
          if (!ev) continue;
          const [name, data] = ev;
          if (name === "done") {
            finished = true;
            update((r) => ({ ...r, done: data, running: false }));
          } else if (name === "error") {
            update((r) => ({ ...r, streamError: data }));
          } else if (STAGES.some(([s]) => s === name)) {
            update((r) => ({ ...r, stages: { ...r.stages, [name]: data } }));
          }
        }
      }
    } catch {
      if (timedOut)
        fail({
          kind: "timeout",
          message: "The inspection took too long and was cancelled.",
        });
      else if (!c.signal.aborted)
        fail({
          kind: "dropped",
          message: "The connection to the inspector dropped mid-stream.",
        });
      return;
    } finally {
      clearTimeout(timer);
    }
    if (!finished && !c.signal.aborted)
      fail({
        kind: "dropped",
        message: "The stream ended before the inspection finished.",
      });
  }, []);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void inspect(input);
  };

  return (
    <div className="inspector" id="inspector">
      <div className="inspector-head">
        <div>
          <p className="section-no">03.1 / GET /api/inspect · live</p>
          <h3>Run it yourself.</h3>
          <p>
            Point web-kernel at one URL. Each stage streams back as it happens,
            from a real server: robots.txt first, a signed request, then what
            the frontier and extractor make of the page.
          </p>
        </div>
        <span className={`api-status api-${health}`} role="status">
          <i aria-hidden="true" />
          {health === "checking"
            ? "checking API"
            : health === "online"
              ? "API online"
              : "API offline"}
        </span>
      </div>

      <form className="request-bar" onSubmit={onSubmit}>
        <span className="method" aria-hidden="true">
          GET
        </span>
        <label className="sr-only" htmlFor="inspect-url">
          URL to inspect
        </label>
        <input
          id="inspect-url"
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="https://example.com/"
        />
        <button type="submit" className="button">
          {run?.running ? "Inspecting…" : "Inspect"}
        </button>
      </form>

      <div className="presets" aria-label="Try one of these">
        {PRESETS.map((p) => (
          <button
            key={p.url}
            type="button"
            className={`preset${p.note === "SSRF test" ? " preset-alert" : ""}`}
            onClick={() => {
              setInput(p.url);
              void inspect(p.url);
            }}
          >
            {p.label} <span>{p.note}</span>
          </button>
        ))}
      </div>

      {run ? (
        <RunView run={run} />
      ) : (
        <p className="inspector-empty">Pick a preset or enter a URL.</p>
      )}
    </div>
  );
}

function RunView({ run }: { run: Run }) {
  const { stages, done, failure, streamError } = run;
  const outcome = str(done?.outcome);
  const firstFailed = STAGES.findIndex(([s]) => stages[s]?.ok === false);
  const received = STAGES.filter(([s]) => stages[s]).length;
  const stoppedAt = done || failure ? received : -1;

  return (
    <div className="inspect-run" aria-live="polite">
      {failure ? <FailureNote failure={failure} /> : null}
      <Callout run={run} />

      <ol className="timeline">
        {STAGES.map(([key, label], i) => {
          const d = stages[key];
          let state = "pending";
          if (d) state = d.ok === false ? "fail" : "ok";
          else if (run.running && i === received) state = "running";
          else if (stoppedAt >= 0 && i >= stoppedAt) state = "skipped";
          if (firstFailed >= 0 && i > firstFailed && !d) state = "skipped";
          return (
            <li key={key} className={`stage stage-${state}`}>
              <span className="stage-dot" aria-hidden="true" />
              <div className="stage-body">
                <div className="stage-top">
                  <span className="stage-name">{label}</span>
                  {d ? (
                    <span
                      className="ms"
                      title={`${d.elapsed_ms} ms since the request`}
                    >
                      {d.stage_ms} ms
                    </span>
                  ) : (
                    <span className="ms ms-muted">
                      {state === "running"
                        ? "…"
                        : state === "skipped"
                          ? "not run"
                          : ""}
                    </span>
                  )}
                </div>
                {d ? <StageDetail stage={key} d={d} /> : null}
              </div>
            </li>
          );
        })}
      </ol>

      {streamError ? (
        <p className="inspect-note">
          <b>{str(streamError.stage)} failed:</b> {str(streamError.message)}
        </p>
      ) : null}
      {outcome === "ok" ? <Metrics run={run} /> : null}
    </div>
  );
}

function FailureNote({ failure }: { failure: Failure }) {
  const title = {
    offline: "API offline",
    rate_limited: "Slow down: 429",
    busy: "Inspector busy: 503",
    timeout: "Timed out",
    server: "API error",
    dropped: "Stream dropped",
  }[failure.kind];
  return (
    <div
      className={`callout callout-${failure.kind === "rate_limited" ? "amber" : "ink"}`}
      role="alert"
    >
      <b>{title}</b>
      <p>{failure.message}</p>
      {failure.kind === "offline" ? (
        <p className="callout-meta">
          No results are shown unless the live server produced them.
        </p>
      ) : null}
    </div>
  );
}

function Callout({ run }: { run: Run }) {
  const { done, stages } = run;
  if (!done) return null;
  const outcome = str(done.outcome);
  const v = stages.validation ?? {};
  const r = stages.robots ?? {};
  if (outcome === "polite_stop") {
    return (
      <div className="callout callout-amber">
        <b>Polite stop</b>
        <p>
          robots.txt does not allow this URL, so the crawler stopped before
          requesting it.
        </p>
        <dl>
          <dt>Matched rule</dt>
          <dd>
            <code>{str(r.rule) || "–"}</code>
            {r.group ? (
              <span>
                {" "}
                in group <code>User-agent: {str(r.group)}</code>
              </span>
            ) : null}
          </dd>
          <dt>Page requests sent</dt>
          <dd>
            <code>{str(done.page_requests_sent ?? 0)}</code> (only{" "}
            <code>
              {new URL(str(r.robots_url) || "https://x/robots.txt").pathname}
            </code>{" "}
            was fetched)
          </dd>
        </dl>
      </div>
    );
  }
  if (outcome === "ssrf_blocked") {
    return (
      <div className="callout callout-red">
        <b>SSRF blocked</b>
        <p>{str(v.message)}</p>
        <dl>
          <dt>Resolved address</dt>
          <dd>
            <code>{str(v.address)}</code> ({str(v.address_kind)})
          </dd>
          <dt>Requests sent</dt>
          <dd>
            <code>0</code>, not even robots.txt
          </dd>
        </dl>
      </div>
    );
  }
  const notes: Record<string, string> = {
    cooldown: str(v.message),
    invalid: str(v.message),
    redirect: `HTTP ${str(done.status)} to ${str(done.location)}. ${str(done.message)}`,
    not_html: `The page is ${str(done.content_type) || "not HTML"}; the extractor only reads HTML.`,
    timeout: "The server stopped this inspection at its time limit.",
    error: "The inspection failed; see the stage above.",
  };
  if (!notes[outcome]) return null;
  return (
    <div className="callout callout-ink">
      <b>{outcome.replace("_", " ")}</b>
      <p>{notes[outcome]}</p>
    </div>
  );
}

function StageDetail({ stage, d }: { stage: Stage; d: Data }) {
  switch (stage) {
    case "validation":
      return d.ok === false ? (
        <p className="stage-line">{str(d.message)}</p>
      ) : (
        <p className="stage-line">
          <code>{str(d.normalized)}</code> → <code>{str(d.resolved_ip)}</code> ·
          DRUM bucket{" "}
          <code>
            {str(d.drum_bucket)}/{str(d.drum_buckets)}
          </code>{" "}
          · key <code>{str(d.key)}</code>
        </p>
      );
    case "robots":
      return (
        <p className="stage-line">
          <code>
            GET /robots.txt →{" "}
            {d.robots_status == null ? "unreachable" : str(d.robots_status)}
          </code>{" "}
          ·{" "}
          <b className={d.allowed ? "ok" : "no"}>
            {d.allowed ? "allowed" : "disallowed"}
          </b>
          {d.rule ? (
            <>
              {" "}
              by <code>{str(d.rule)}</code>
            </>
          ) : null}
          {d.group ? (
            <>
              {" "}
              (<code>User-agent: {str(d.group)}</code>)
            </>
          ) : null}
          {d.rule ? null : <> · {str(d.note)}</>}
        </p>
      );
    case "signature":
      return d.signed ? (
        <details className="sig-drawer">
          <summary>
            RFC 9421 signature · keyid <code>{str(d.keyid).slice(0, 16)}…</code>
            {d.verified ? (
              <span className="verified">
                <ShieldCheck size={13} aria-hidden="true" /> verified
              </span>
            ) : (
              <span className="verified verified-no">not verified</span>
            )}
          </summary>
          <dl>
            <dt>Signature-Input</dt>
            <dd>
              <code>{str(d.signature_input)}</code>
            </dd>
            <dt>Signature</dt>
            <dd>
              <code>{str(d.signature)}</code>
            </dd>
            {d.signature_agent ? (
              <>
                <dt>Signature-Agent</dt>
                <dd>
                  <code>{str(d.signature_agent)}</code>
                </dd>
              </>
            ) : null}
            <dt>keyid (Ed25519, JWK thumbprint)</dt>
            <dd>
              <code>{str(d.keyid)}</code>
            </dd>
          </dl>
          <p className="stage-line">
            Verified by re-checking the signature against the public key before
            the request went out
            {d.web_bot_auth_conformant
              ? "; the parameters match the Web Bot Auth draft."
              : "."}
          </p>
        </details>
      ) : (
        <p className="stage-line">Unsigned: {str(d.message)}</p>
      );
    case "fetch":
      return (
        <p className="stage-line">
          <code>HTTP {str(d.status)}</code> · TTFB {str(d.ttfb_ms)} ms ·{" "}
          {str(d.content_type) || "no content-type"} · {bytes(d.raw_bytes)}
          {d.truncated ? " (capped)" : ""}
        </p>
      );
    case "frontier":
      return (
        <p className="stage-line">
          {str(d.links_found)} links → {str(d.unique_links)} unique ·{" "}
          {str(d.internal)} same-site · {str(d.external)} external ·{" "}
          <b className="no">{str(d.trap_dropped)} trap URLs dropped</b>
        </p>
      );
    case "extract":
      return (
        <p className="stage-line">
          <code>{str(d.class)}</code>
          {d.title ? <> · “{str(d.title)}”</> : null} · {str(d.text_chars)}{" "}
          chars of text
          {d.noindex ? " · noindex (text withheld)" : ""}
        </p>
      );
  }
}

function Metrics({ run }: { run: Run }) {
  const v = run.stages.validation ?? {};
  const f = run.stages.fetch ?? {};
  const fr = run.stages.frontier ?? {};
  const x = run.stages.extract ?? {};
  const done = run.done ?? {};
  const sample = Array.isArray(fr.sample)
    ? (fr.sample as unknown[]).map(str)
    : [];
  const cells: [string, string][] = [
    ["HTTP", str(f.status)],
    ["TTFB", `${str(f.ttfb_ms)} ms`],
    ["Raw → text", `${bytes(f.raw_bytes)} → ${bytes(x.extracted_bytes)}`],
    ["Links / traps", `${str(fr.unique_links)} / ${str(fr.trap_dropped)}`],
    ["DRUM bucket", `${str(v.drum_bucket)} of ${str(v.drum_buckets)}`],
    ["Total", `${str(done.elapsed_ms)} ms`],
  ];
  return (
    <>
      <dl className="metrics">
        {cells.map(([k, val]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{val}</dd>
          </div>
        ))}
      </dl>
      <Tabs defaultValue="text" className="inspect-tabs">
        <TabsList>
          <TabsTrigger value="text">Clean text</TabsTrigger>
          <TabsTrigger value="links">Links ({sample.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="text">
          <pre className="preview">
            {x.noindex
              ? "The page asks not to be indexed (noindex), so its text is not shown."
              : str(x.text_preview) || "(no readable text)"}
            {x.text_truncated ? "\n\n[… preview cut]" : ""}
          </pre>
        </TabsContent>
        <TabsContent value="links">
          <ul className="preview link-list">
            {sample.length ? (
              sample.map((u) => (
                <li key={u}>
                  <a href={u} target="_blank" rel="noreferrer nofollow">
                    {u} <ArrowUpRight size={12} />
                  </a>
                </li>
              ))
            ) : (
              <li>No followable links.</li>
            )}
          </ul>
        </TabsContent>
      </Tabs>
    </>
  );
}
