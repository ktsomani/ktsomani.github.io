"use client";
import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowUpRight,
  Menu,
  Pause,
  Play,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import { Toaster } from "@/components/ui/sonner";
import { Poster, WebGlyph } from "./poster";
import { API_BASE, LiveInspector } from "./live-inspector";

const GITHUB = "https://github.com/ktsomani";

const projects = [
  {
    name: "web-kernel",
    url: "https://github.com/ktsomani/web-kernel",
    stack: "RUST · TYPESCRIPT · PLAYWRIGHT · CDP",
    summary:
      "A polite single-node web crawler with a JavaScript-rendering stage.",
    facts: [
      "Disk-based URL dedup 2× faster than a SQLite baseline on 1.1M real Common Crawl URLs",
      "Crawled the top 2,000 Tranco domains at one request per host per second",
      "Prioritized scheduling reached 12% more sites than FIFO",
      "Raw-CDP rendering cut downloaded bytes by 99.7% on its test site, text unchanged",
    ],
    poster: {
      art: "queue" as const,
      variant: 2,
      ink: "#3345bb",
      second: "#df482f",
      top: "CRAWL THE",
      bottom: "WEB. NICELY.",
    },
  },
  {
    name: "dst-kv",
    url: "https://github.com/ktsomani/dst-kv",
    stack: "RUST · RAFT · DETERMINISTIC SIMULATION",
    summary: "A sans-I/O Raft key-value store tested by deterministic simulation.",
    facts: [
      "Seeded fault injection: the same seed replays the same run",
      "Per-key linearizability checking",
      "A real kill -9 failover test",
    ],
    poster: {
      art: "cluster" as const,
      variant: 3,
      ink: "#b2579b",
      second: "#3345bb",
      top: "SAME SEED,",
      bottom: "SAME BUGS.",
    },
  },
];

// Every line is a measured result from web-kernel's README (toscrape.com runs).
const crawlLog: [string, string, string][] = [
  ["404", "GET books.toscrape.com/robots.txt", "no robots.txt: allowed (RFC 9309)"],
  ["200", "GET books.toscrape.com/", "OK_HTML · then 1 s before the next request"],
  ["200", "GET quotes.toscrape.com/js/", "NEEDS_JS · 79 chars, rendered to 1,485"],
  ["304", "GET books.toscrape.com/ (re-crawl)", "72 of 72 pages: Not Modified"],
  ["200", "GET quotes.toscrape.com/ (re-crawl)", "no validators · SimHash: 39 of 39 unchanged"],
];

const nav = [
  ...(API_BASE ? [["Live demo", "inspector"]] : []),
  ["Work", "work"],
  ["Crawl log", "crawl-log"],
  ["How I work", "approach"],
  ["Questions", "questions"],
];

export default function Studio() {
  const [motionPaused, setMotionPaused] = useState(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in-view");
            observer.unobserve(e.target);
          }
        }),
      { threshold: 0.12 },
    );
    document.documentElement.classList.add("motion-ready");
    document.querySelectorAll(".reveal").forEach((el) => observer.observe(el));
    return () => {
      observer.disconnect();
      document.documentElement.classList.remove("motion-ready");
    };
  }, []);
  return (
    <main data-paused={motionPaused}>
      <a className="skip-link" href="#work">
        Skip to the work
      </a>
      <div className="top-strip">
        <span>GET / HTTP/1.1 · USER-AGENT: KTSOMANI/1.0</span>
        <span>200 OK · ROBOTS.TXT HONORED · 1 REQ/S PER HOST</span>
      </div>
      <header>
        <a className="logo" href="#" aria-label="ktsomani home">
          ktsomani
          <span className="logo-dot" />
        </a>
        <nav aria-label="Main navigation">
          {nav.map(([label, id]) => (
            <a key={id} href={`#${id}`}>
              {label}
            </a>
          ))}
        </nav>
        <Button
          nativeButton={false}
          render={<a href={GITHUB} target="_blank" rel="noreferrer" />}
        >
          GitHub <ArrowUpRight size={17} />
        </Button>
        <Sheet open={menu} onOpenChange={setMenu}>
          <SheetTrigger
            render={
              <Button
                variant="ghost"
                className="mobile-menu"
                aria-label="Open menu"
              />
            }
          >
            <Menu size={24} />
          </SheetTrigger>
          <SheetContent>
            <SheetTitle>Hi, I’m Kartik.</SheetTitle>
            <SheetDescription>I build crawlers with good manners.</SheetDescription>
            <nav className="mobile-links">
              {[...nav, ["GitHub", GITHUB]].map(([label, id]) => (
                <a
                  key={id}
                  href={id.startsWith("https://") ? id : `#${id}`}
                  onClick={() => setMenu(false)}
                  {...(id.startsWith("https://")
                    ? { target: "_blank", rel: "noreferrer" }
                    : {})}
                >
                  {label}
                  <ArrowUpRight />
                </a>
              ))}
            </nav>
          </SheetContent>
        </Sheet>
      </header>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">
            <span /> SYSTEMS & WEB-CRAWLING ENGINEER
          </p>
          <h1>
            Crawlers
            <br />
            with good
            <br />
            <span>manners.</span>
          </h1>
          <div className="hero-bottom">
            <p>
              I’m Kartik. I build crawl frontiers,
              <br />
              renderers and consensus you can
              <br />
              test, then measure them for real.
            </p>
            <a href="#work" className="circle-link" aria-label="See the work">
              <ArrowDown size={29} />
            </a>
          </div>
          {API_BASE ? (
            <a href="#inspector" className="hero-try">
              <b>GET</b> /api/inspect · run the crawler live
              <ArrowDown size={14} />
            </a>
          ) : null}
        </div>
        <div
          className="hero-art"
          aria-label="Two risograph-style posters about polite web crawling"
        >
          <div className="hero-poster back">
            <Poster
              art="graph"
              ink="#3345bb"
              second="#df482f"
              id="hero-back"
              top="FOLLOW"
              bottom="THE LINKS."
              caption="KTSOMANI / A CRAWL PATH THROUGH THE LINK GRAPH"
              label="Follow the links: a link graph with one crawl path picked out"
            />
          </div>
          <div className="hero-poster front">
            <Poster
              art="web"
              ink="#df482f"
              second="#3345bb"
              id="hero-front"
              offset={6}
              top="BE NICE"
              bottom="TO HOSTS."
              caption="KTSOMANI / ONE REQUEST PER HOST PER SECOND"
              label="Be nice to hosts: a spider waiting politely on its web"
            />
          </div>
          <div className="round-stamp">
            2K
            <br />
            <span>
              DOMAINS
              <br />
              CRAWLED
            </span>
          </div>
          <span className="scribble">
            1 request/s per host.
            <ArrowDownLeft size={32} />
          </span>
        </div>
        <div className="hero-caption">
          <span>USER-AGENT: KTSOMANI/1.0 (+GITHUB.COM/KTSOMANI)</span>
          <span>
            FOLLOW THE LINKS <ArrowDown size={12} />
          </span>
        </div>
      </section>
      <div className="ticker" aria-label="Fetch. Parse. Be polite.">
        <Button
          variant="unstyled"
          className="ticker-pause"
          aria-label={
            motionPaused ? "Resume ambient motion" : "Pause ambient motion"
          }
          aria-pressed={motionPaused}
          onClick={() => {
            setMotionPaused(!motionPaused);
            toast(motionPaused ? "Motion back on." : "Motion paused.");
          }}
        >
          {motionPaused ? <Play size={14} /> : <Pause size={14} />}
        </Button>
        <div className="ticker-track" aria-hidden="true">
          {[0, 1].map((i) => (
            <div className="ticker-copy" key={i}>
              <span>FETCH.</span>
              <WebGlyph size={40} />
              <span>PARSE.</span>
              <WebGlyph size={40} />
              <span>BE POLITE.</span>
              <WebGlyph size={40} />
            </div>
          ))}
        </div>
      </div>
      {API_BASE ? <LiveInspector /> : null}
      <section className="manifesto reveal" id="approach">
        <span className="section-no">01 / GET /how-i-work · 200</span>
        <div>
          <h2>
            Life’s too short
            <br />
            for{" "}
            <span className="perfect">
              guessed
              <svg viewBox="0 0 400 30" aria-hidden="true">
                <path d="M3 22Q190 -4 397 9M7 9L390 24" />
              </svg>
            </span>
            <br />
            numbers.
          </h2>
          <div className="manifesto-bottom">
            <WebGlyph color="#df482f" size={110} />
            <p>
              Every number in my READMEs comes from a command I ran, and the
              docs say where each design stops working. When a real crawl breaks
              an assumption, I fix it and write down what broke.
              <br />
              <strong>Less “should work”. More “here’s the output”.</strong>
            </p>
          </div>
        </div>
      </section>
      <section className="print-section" id="work">
        <div className="section-top reveal">
          <div>
            <p className="section-no">02 / GET /work · 200</p>
            <h2>
              The work
              <span>
                <ArrowDownLeft size={45} />
              </span>
            </h2>
          </div>
          <p>
            Two projects.
            <br />
            Open the code. Check the numbers.
          </p>
        </div>
        <div className="print-grid project-grid">
          {projects.map((p, i) => (
            <article key={p.name} className="print-card">
              <a
                className={`print-preview print-bg-${i % 3}`}
                href={p.url}
                target="_blank"
                rel="noreferrer"
                aria-label={`${p.name} on GitHub`}
              >
                <div className="paper">
                  <Poster
                    {...p.poster}
                    id={`work-${i}`}
                    caption={`KTSOMANI / PROJECT NO. 00${i + 1} / ${p.name.toUpperCase()}`}
                    label={`Poster for ${p.name}: “${p.poster.top} ${p.poster.bottom}”`}
                  />
                </div>
                <span className="customize-badge">
                  View on GitHub <ArrowUpRight size={17} />
                </span>
              </a>
              <div className="print-meta">
                <div>
                  <h3>{p.name}</h3>
                  <span>{p.stack}</span>
                </div>
                <a
                  className="text-button"
                  href={p.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Open ${p.name} on GitHub`}
                >
                  <ArrowUpRight size={23} />
                </a>
              </div>
              <p className="project-summary">{p.summary}</p>
              <ul className="project-facts">
                {p.facts.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>
      <section className="log-section" id="crawl-log">
        <div className="log-heading reveal">
          <p className="section-no">03 / GET /crawl.log · 200</p>
          <h2>
            Straight from
            <br />
            the crawl log.
          </h2>
          <p>
            Real lines from web-kernel’s two crawls of the toscrape.com
            sandbox, a site built for crawler practice, on 18 Dec 2026.
          </p>
        </div>
        <ol className="crawl-log reveal" aria-label="Excerpt of web-kernel's crawl log">
          {crawlLog.map(([code, request, note]) => (
            <li key={request}>
              <span className={`log-code log-${code[0]}xx`}>{code}</span>
              <span className="log-request">{request}</span>
              <span className="log-note">{note}</span>
            </li>
          ))}
        </ol>
      </section>
      <section className="process-section">
        <div className="process-header reveal">
          <p className="section-no">04 / GET /process · 200</p>
          <h2>
            Read the spec.
            <br />
            Then break it.
          </h2>
          <p>
            Standards first, then the smallest honest version, then the real
            world, which always finds something the tests missed.
          </p>
        </div>
        <div className="process-steps">
          <article className="reveal">
            <div className="process-art art-one">
              <WebGlyph color="#df482f" size={190} />
            </div>
            <span>01 / READ THE SPEC</span>
            <h3>
              RFCs, drafts, papers.
              <br />
              Their test vectors too.
            </h3>
          </article>
          <article className="reveal">
            <div className="process-art art-two">
              <div />
              <div />
            </div>
            <span>02 / BUILD IT SMALL</span>
            <h3>
              One node. Measured.
              <br />
              Honest about its limits.
            </h3>
          </article>
          <article className="reveal">
            <div className="process-art art-three">
              <span>
                304.
                <br />
                nice.
              </span>
            </div>
            <span>03 / BREAK IT FOR REAL</span>
            <h3>
              Live domains find
              <br />
              the bugs tests don’t.
            </h3>
          </article>
        </div>
      </section>
      <section className="workshop-section reveal">
        <div className="workshop-heading">
          <span className="section-no">05 / GET /hire-me · 200</span>
          <h2>
            Building
            <br />
            crawlers?
            <br />
            <span>
              Let’s talk
              <br />
              about yours.
            </span>
          </h2>
          <Button
            nativeButton={false}
            render={<a href={GITHUB} target="_blank" rel="noreferrer" />}
          >
            Find me on GitHub <ArrowUpRight size={18} />
          </Button>
          <p>Looking for software engineering roles in systems and crawling.</p>
        </div>
        <div className="workshop-art">
          <div className="workshop-ticket">
            <span>KTSOMANI / OPEN TO WORK</span>
            <WebGlyph size={130} color="#493264" />
            <strong>
              READ
              <br />
              THE
              <br />
              CODE.
            </strong>
            <div>
              SOFTWARE ENGINEERING ROLES
              <br />
              SYSTEMS · CRAWLING · INFRA
            </div>
            <i />
          </div>
          <span className="sticker">
            OPEN TO
            <br />
            WORK.
          </span>
        </div>
      </section>
      <section className="faq-section" id="questions">
        <div>
          <p className="section-no">06 / GET /questions · 200</p>
          <h2>
            Good
            <br />
            questions.
          </h2>
          <WebGlyph size={85} color="#df482f" />
        </div>
        <Accordion className="faq">
          {[
            [
              "What roles are you looking for?",
              "Software engineering roles in systems and web crawling: crawl frontiers, politeness and scheduling, JavaScript rendering, and the infrastructure around them.",
            ],
            [
              "Is web-kernel Google-scale?",
              "No. It is a single-node crawler built from techniques Google and IRLbot published. Its 2,000-domain crawl ran at about 15 pages per second because it was deliberately limited to 3 pages per site and one request per host per second. Its ARCHITECTURE.md describes how it would shard across machines.",
            ],
            [
              "Where do the numbers come from?",
              "From commands I ran, on the machine named in each README. When a number comes from a local test site rather than the live web, the README says so.",
            ],
            [
              "Does your crawler respect site owners?",
              "Yes. It follows robots.txt (RFC 9309) and noindex, keeps one request in flight per host, and backs off on 429/503 responses and on bot walls, which it records and never tries to get past. Requests can be signed with Web Bot Auth.",
            ],
            [
              "How do I reach you?",
              "Through GitHub: github.com/ktsomani.",
            ],
          ].map(([q, a], i) => (
            <AccordionItem key={q} value={`q-${i}`}>
              <AccordionTrigger>{q}</AccordionTrigger>
              <AccordionContent>{a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>
      <footer>
        <div className="footer-top">
          <p>
            USER-AGENT: *
            <br />
            ALLOW: /
          </p>
          <a href={GITHUB} target="_blank" rel="noreferrer">
            See the code.
            <ArrowUpRight size={30} />
          </a>
        </div>
        <a className="footer-word" href="#">
          ktsomani
          <WebGlyph size={120} />
        </a>
        <div className="footer-bottom">
          <span>© 2026 Kartik Somani</span>
          <a
            href="https://github.com/ln-dev7/landing-pages"
            target="_blank"
            rel="noreferrer"
          >
            Design: Oddpress by LN · MIT <ArrowUpRight size={13} />
          </a>
          <a href={GITHUB} target="_blank" rel="noreferrer">
            GitHub <ArrowUpRight size={13} />
          </a>
        </div>
      </footer>
      <Toaster />
    </main>
  );
}
