"use client";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * Where web-kernel's inspect API lives. Set NEXT_PUBLIC_API_BASE at build
 * time; `next dev` falls back to a local `web-kernel serve`. With no API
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

/** The server stops an inspection at 8 s; the client allows for slow links. */
const CLIENT_TIMEOUT_MS = 20_000;

// Loose shape of the server's JSON; every field is optional on the wire.
type Data = Record<string, unknown> & {
  elapsed_ms?: number;
  stage_ms?: number;
};

type Failure = {
  kind: "offline" | "rate_limited" | "busy" | "timeout" | "server" | "dropped";
  message: string;
};

/** How the stream ended: `done`, or a structured `error { code, message }`. */
type End = { kind: "done" | "error"; data: Data };

type Run = {
  target: string;
  stages: Partial<Record<Stage, Data>>;
  end: End | null;
  failure: Failure | null;
  running: boolean;
};

type Health = { state: "checking" | "online" | "offline"; cdp?: boolean };

const str = (v: unknown) =>
  typeof v === "string" ? v : v == null ? "" : String(v);
const num = (v: unknown) => (typeof v === "number" ? v : undefined);
const obj = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Data) : {};
const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);
const bytes = (v: unknown) => {
  const n = num(v);
  if (n === undefined) return "–";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
};
const ms = (v: unknown) => (num(v) === undefined ? "–" : `${num(v)} ms`);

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
  const [health, setHealth] = useState<Health>({ state: "checking" });
  const ctrl = useRef<AbortController | null>(null);

  // Is the API up? A real request, shown as-is in the panel header.
  useEffect(() => {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 6000);
    fetch(`${API_BASE}/api/health`, { signal: c.signal, cache: "no-store" })
      .then(async (r) => {
        const h = (await r.json().catch(() => ({}))) as Data;
        setHealth(
          r.ok && h.status === "ok"
            ? { state: "online", cdp: h.cdp_enabled === true }
            : { state: "offline" },
        );
      })
      .catch(() => setHealth({ state: "offline" }))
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
    setRun({ target, stages: {}, end: null, failure: null, running: true });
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
        setHealth({ state: "offline" });
        fail({
          kind: "offline",
          message: `The inspect API at ${API_BASE} is unreachable right now, so nothing was crawled.`,
        });
      }
      return;
    }
    setHealth((h) => ({ ...h, state: "online" }));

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
          if (name === "done" || name === "error") {
            finished = true;
            update((r) => ({
              ...r,
              end: { kind: name, data },
              running: false,
            }));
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

  const status =
    health.state === "checking"
      ? "checking API"
      : health.state === "online"
        ? `API online${health.cdp === undefined ? "" : health.cdp ? " · CDP on" : " · CDP off"}`
        : "API offline";
  const finishedOk =
    run?.end?.kind === "done" && str(run.end.data.outcome) === "ok";

  return (
    <section className="search-hero" id="inspector">
      <div className="search-top">
        <div className="round-stamp search-stamp" aria-hidden="true">
          2K
          <br />
          <span>
            DOMAINS
            <br />
            CRAWLED
          </span>
        </div>
        <p className="eyebrow">
          <span /> SYSTEMS & WEB-CRAWLING ENGINEER
        </p>
        <h1>
          Crawl any URL,
          <br />
          <span>politely.</span>
        </h1>
        <p className="search-lede">
          I’m Kartik. This is web-kernel, my crawler, running live. Give it a
          URL: it reads robots.txt, signs the request, fetches once, and shows
          what its frontier and extractor make of the page.
        </p>

        <form className="request-bar request-bar-lg" onSubmit={onSubmit}>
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
            {run?.running ? "Crawling…" : "Crawl"}
          </button>
        </form>

        <div className="search-meta">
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
          <span className={`api-status api-${health.state}`} role="status">
            <i aria-hidden="true" />
            {status}
          </span>
        </div>
      </div>

      {run ? (
        <div className="inspector search-results" aria-live="polite">
          <div className="results-grid">
            <div className="results-main">
              <p className="timeline-head">
                <span>GET /api/inspect · live</span>
                <span>{run.target}</span>
              </p>
              <Timeline run={run} />
            </div>
            <aside className="results-aside">
              <Outcome run={run} />
              {finishedOk ? <Metrics run={run} /> : null}
              {!finishedOk && !run.end && !run.failure ? (
                <p className="results-wait">Streaming stages…</p>
              ) : null}
            </aside>
          </div>
          {finishedOk ? <Preview run={run} /> : null}
        </div>
      ) : (
        <ol className="pipeline" aria-label="What happens when you press Crawl">
          {STAGES.map(([key, label], i) => (
            <li key={key}>
              <b>{String(i + 1).padStart(2, "0")}</b> {label}
              <span>{PIPELINE_NOTES[key]}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const PIPELINE_NOTES: Record<Stage, string> = {
  validation: "url_norm + SSRF guard",
  robots: "RFC 9309 rules",
  signature: "RFC 9421, Ed25519",
  fetch: "pinned, timed, ≤3 hops",
  frontier: "dedup, trap filter",
  extract: "clean text",
};

/** Failure, polite stop / SSRF callout and cache note: the left column. */
function Outcome({ run }: { run: Run }) {
  const cached = run.end?.data.cached === true;
  return (
    <div className="inspect-outcome">
      {run.failure ? <FailureNote failure={run.failure} /> : null}
      <Callout run={run} />
      {cached ? (
        <p className="cache-note">
          Replayed from the server’s 5-minute cache (inspected{" "}
          {str(run.end?.data.cache_age_s)} s ago); the site was not contacted
          again.
        </p>
      ) : null}
    </div>
  );
}

/** The six stages; all pending until a run starts. */
function Timeline({ run }: { run: Run | null }) {
  const stages = run?.stages ?? {};
  const received = STAGES.filter(([s]) => stages[s]).length;
  const finished = Boolean(run?.end || run?.failure);
  return (
    <ol className="timeline">
      {STAGES.map(([key, label], i) => {
        const d = stages[key];
        let state = "pending";
        if (d) state = d.ok === false ? "fail" : "ok";
        else if (run?.running && i === received) state = "running";
        else if (finished) state = "skipped";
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
  const { end, stages } = run;
  if (!end) return null;
  const d = end.data;
  const r = stages.robots ?? {};
  const f = stages.fetch ?? {};
  const v = stages.validation ?? {};

  if (end.kind === "done" && str(d.outcome) === "polite_stop") {
    const atRedirect = str(d.at_redirect);
    return (
      <div className="callout callout-amber">
        <b>Polite stop</b>
        <p>
          {atRedirect
            ? "The page redirected to a URL robots.txt does not allow, so the crawler stopped there."
            : "robots.txt does not allow this URL, so the crawler stopped before requesting it."}
        </p>
        <dl>
          <dt>Matched rule</dt>
          <dd>
            <code>{str(d.matched_rule) || str(r.matched_rule) || "–"}</code>
            {d.group ? (
              <span>
                {" "}
                in group <code>User-agent: {str(d.group)}</code>
              </span>
            ) : null}
          </dd>
          {atRedirect ? (
            <>
              <dt>Stopped at</dt>
              <dd>
                <code>{atRedirect}</code>
              </dd>
            </>
          ) : null}
          <dt>Page requests sent</dt>
          <dd>
            <code>{str(d.page_requests_sent ?? 0)}</code>
            {atRedirect ? null : (
              <>
                {" "}
                (only <code>/robots.txt</code> was fetched)
              </>
            )}
          </dd>
        </dl>
      </div>
    );
  }
  if (end.kind === "error" && str(d.code) === "ssrf_blocked") {
    // The guard fired on the URL itself or on a redirect hop.
    const where = f.address ? f : v;
    return (
      <div className="callout callout-red">
        <b>SSRF blocked</b>
        <p>{str(d.message)}</p>
        <dl>
          <dt>Resolved address</dt>
          <dd>
            <code>{str(where.address)}</code> ({str(where.address_kind)})
          </dd>
          <dt>Page requests sent</dt>
          <dd>
            <code>{str(d.page_requests_sent ?? 0)}</code>
            {d.redirect_to
              ? ", then the redirect was refused"
              : ", not even robots.txt"}
          </dd>
        </dl>
      </div>
    );
  }
  if (end.kind === "error") {
    return (
      <div className="callout callout-ink">
        <b>{str(d.code).replace(/_/g, " ")}</b>
        <p>{str(d.message)}</p>
      </div>
    );
  }
  if (str(d.outcome) === "not_html") {
    return (
      <div className="callout callout-ink">
        <b>Not HTML</b>
        <p>
          The page is {str(d.content_type) || "not HTML"}; the extractor only
          reads HTML.
        </p>
      </div>
    );
  }
  return null;
}

function StageDetail({ stage, d }: { stage: Stage; d: Data }) {
  switch (stage) {
    case "validation":
      return d.ok === false ? (
        <p className="stage-line">{str(d.message)}</p>
      ) : (
        <p className="stage-line">
          <code>{str(d.normalized)}</code> → <code>{str(d.resolved_ip)}</code> ·
          DNS {ms(d.dns_ms)} · SSRF check <b className="ok">passed</b> · key{" "}
          <code>{str(d.key)}</code>
        </p>
      );
    case "robots":
      return (
        <p className="stage-line">
          <code>
            GET /robots.txt → {d.status == null ? "unreachable" : str(d.status)}
          </code>{" "}
          ·{" "}
          <b className={d.allowed ? "ok" : "no"}>
            {d.allowed ? "allowed" : "disallowed"}
          </b>
          {d.matched_rule ? (
            <>
              {" "}
              by <code>{str(d.matched_rule)}</code>
            </>
          ) : null}
          {d.group ? (
            <>
              {" "}
              (<code>User-agent: {str(d.group)}</code>)
            </>
          ) : null}
          {d.crawl_delay != null ? (
            <> · Crawl-delay {str(d.crawl_delay)} s</>
          ) : null}
          {d.matched_rule ? null : <> · {str(d.note)}</>}
        </p>
      );
    case "signature":
      return d.signed ? (
        <details className="sig-drawer">
          <summary>
            RFC 9421 signature · keyid <code>{str(d.keyid).slice(0, 16)}…</code>
            {d.verified_locally ? (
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
            Verified on the server against the public key before the request
            went out
            {d.web_bot_auth_conformant
              ? "; the parameters match the Web Bot Auth draft."
              : "."}
          </p>
        </details>
      ) : (
        <p className="stage-line">Unsigned: {str(d.message)}</p>
      );
    case "fetch":
      return <FetchDetail d={d} />;
    case "frontier": {
      const traps = list(d.trap_samples).map(obj);
      return (
        <>
          <p className="stage-line">
            {str(d.links_found)} links → {str(d.unique_links)} unique ·{" "}
            {str(d.internal)} same-site · {str(d.external)} external ·{" "}
            <b className={num(d.trap_dropped) ? "no" : undefined}>
              {str(d.trap_dropped)} trap URLs dropped
            </b>{" "}
            · DRUM bucket{" "}
            <code>
              {str(d.drum_bucket)}/{str(d.drum_buckets)}
            </code>
            {d.nofollow ? " · nofollow: links not followed" : ""}
          </p>
          {traps.length ? (
            <ul className="trap-list">
              {traps.map((t) => (
                <li key={str(t.url)}>
                  <code>{str(t.url)}</code> <span>{str(t.reason)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      );
    }
    case "extract":
      return (
        <p className="stage-line">
          <code>{str(d.class)}</code>
          {d.title ? <> · “{str(d.title)}”</> : null} ·{" "}
          {bytes(d.extracted_bytes)} of text from{" "}
          {d.source === "cdp" ? "the rendered page" : "the HTML"}
          {d.noindex ? " · noindex (text withheld)" : ""}
        </p>
      );
  }
}

const ESCALATION: Record<string, string> = {
  http_only: "HTTP only: the HTML already has the content",
  cdp_escalated: "escalated to headless Chromium (raw CDP)",
  cdp_skipped_disabled: "needs JavaScript, but rendering is off on this server",
  cdp_failed: "escalated, but the render failed",
};

function FetchDetail({ d }: { d: Data }) {
  if (d.ok === false) {
    return <p className="stage-line">{str(d.message)}</p>;
  }
  const t = obj(d.timing);
  const dir = obj(d.directives);
  const xrt = list(dir.x_robots_tag).map(str);
  const meta = list(dir.meta_robots).map(str);
  const hops = list(d.redirects).map(obj);
  const cdp = obj(d.cdp);
  return (
    <>
      <p className="stage-line">
        <code>HTTP {str(d.status)}</code> ·{" "}
        {str(d.content_type) || "no content-type"} · {bytes(d.raw_bytes)} ·{" "}
        <code>{str(d.class)}</code>
      </p>
      {hops.length ? (
        <ol className="hop-list">
          {hops.map((h, i) => (
            <li key={i}>
              <code>{str(h.status)}</code> → <code>{str(h.to)}</code>
              {h.blocked ? (
                <b className="no">
                  {" "}
                  refused: {str(h.blocked).replace(/_/g, " ")}
                </b>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
      {d.status != null ? (
        <dl className="timing">
          {(
            [
              ["DNS", t.dns_ms],
              ["TCP", t.tcp_ms],
              ["TLS", t.tls_ms],
              ["TTFB", t.ttfb_ms],
              ["Total", t.total_ms],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v == null ? "n/a" : ms(v)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <p className="stage-line">
        Robots directives:{" "}
        {xrt.length || meta.length ? (
          <>
            {xrt.map((x) => (
              <code key={`h${x}`}>X-Robots-Tag: {x} </code>
            ))}
            {meta.map((m) => (
              <code key={`m${m}`}>&lt;meta robots “{m}”&gt; </code>
            ))}
          </>
        ) : (
          "none"
        )}
        {dir.noindex ? <b className="no"> · noindex</b> : null}
        {dir.nofollow ? <b className="no"> · nofollow</b> : null}
      </p>
      <p className="stage-line">
        JS: <code>{str(d.escalation)}</code> (
        {ESCALATION[str(d.escalation)] ?? ""})
        {cdp.status ? (
          <>
            {" "}
            · <code>{str(cdp.status)}</code> in {ms(cdp.render_ms)},{" "}
            {bytes(cdp.bytes_downloaded)} downloaded,{" "}
            {str(num(cdp.blocked_by_url) ?? 0)} requests blocked by URL,{" "}
            {str(num(cdp.blocked_by_resource_type) ?? 0)} by type
          </>
        ) : null}
        {cdp.message ? <> · {str(cdp.message)}</> : null}
      </p>
    </>
  );
}

function Metrics({ run }: { run: Run }) {
  const f = run.stages.fetch ?? {};
  const fr = run.stages.frontier ?? {};
  const x = run.stages.extract ?? {};
  const t = obj(f.timing);
  const end = run.end?.data ?? {};
  const ratio = num(x.signal_ratio);
  const cells: [string, string][] = [
    ["HTTP", str(f.status)],
    ["TTFB", ms(t.ttfb_ms)],
    ["Raw → text", `${bytes(x.raw_bytes)} → ${bytes(x.extracted_bytes)}`],
    [
      "Signal ratio",
      ratio === undefined ? "–" : `${(ratio * 100).toFixed(1)}%`,
    ],
    ["Links / traps", `${str(fr.outgoing_links)} / ${str(fr.trap_dropped)}`],
    ["DRUM bucket", `${str(fr.drum_bucket)} of ${str(fr.drum_buckets)}`],
    ["Total", ms(end.elapsed_ms)],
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
    </>
  );
}

function Preview({ run }: { run: Run }) {
  const fr = run.stages.frontier ?? {};
  const x = run.stages.extract ?? {};
  const sample = list(fr.sample).map(str);
  return (
    <>
      <Tabs defaultValue="text" className="inspect-tabs">
        <TabsList>
          <TabsTrigger value="text">Clean text</TabsTrigger>
          <TabsTrigger value="links">Links ({sample.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="text">
          <pre className="preview">
            {x.noindex
              ? "The page asks not to be indexed (noindex), so its text is not shown."
              : str(x.preview) || "(no readable text)"}
            {x.preview_truncated ? "\n\n[… preview cut at 4 KB]" : ""}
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
