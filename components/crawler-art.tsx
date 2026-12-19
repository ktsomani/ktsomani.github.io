// Crawler-themed artwork in the same two-ink, risograph style as the
// original Oddpress posters: one ink layer, a second ink layer offset by a
// small misregistration, both multiplied over paper, then grain.

export type CrawlerArt = "web" | "graph" | "queue" | "cluster";

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Points on a circle of `r` around (cx, cy), starting at 12 o'clock. */
function ring(cx: number, cy: number, r: number, n: number, wobble = 0) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const rr = r * (1 + wobble * Math.sin(i * 2.3 + r));
    return [r1(cx + rr * Math.cos(a)), r1(cy + rr * Math.sin(a))] as const;
  });
}

/** A small spider web, used where the template had its flower. */
export function WebGlyph({
  color = "currentColor",
  size = 100,
}: {
  color?: string;
  size?: number;
}) {
  const spokes = ring(100, 100, 96, 12);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      aria-hidden="true"
      fill="none"
      stroke={color}
      strokeWidth={7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {spokes.map(([x, y], i) => (
        <line key={i} x1="100" y1="100" x2={x} y2={y} />
      ))}
      {[30, 55, 78, 96].map((r) => (
        <polygon
          key={r}
          points={ring(100, 100, r, 12)
            .map((p) => p.join(","))
            .join(" ")}
        />
      ))}
      <circle cx="100" cy="100" r="11" fill={color} stroke="none" />
    </svg>
  );
}

const GRAPH_NODES: [number, number][] = [
  [78, 150], [205, 118], [335, 165], [118, 262], [248, 238],
  [358, 292], [88, 382], [222, 368], [334, 420], [168, 455],
];
const GRAPH_EDGES: [number, number][] = [
  [0, 1], [1, 2], [0, 3], [1, 4], [2, 5], [3, 4], [4, 5],
  [3, 6], [4, 7], [5, 8], [6, 7], [7, 8], [7, 9], [6, 9],
];
/** The crawl path picked out in the second ink. */
const GRAPH_PATH = [0, 1, 4, 7, 8];

function inkLayer(art: CrawlerArt, ink: string) {
  switch (art) {
    case "web":
      return (
        <g fill="none" stroke={ink} strokeWidth={7} strokeLinejoin="round">
          {ring(210, 300, 192, 12).map(([x, y], i) => (
            <line key={i} x1="210" y1="300" x2={x} y2={y} />
          ))}
          {[48, 94, 140, 186].map((r) => (
            <polygon
              key={r}
              points={ring(210, 300, r, 12, 0.05)
                .map((p) => p.join(","))
                .join(" ")}
            />
          ))}
        </g>
      );
    case "graph":
      return (
        <g>
          {GRAPH_EDGES.map(([a, b]) => (
            <line
              key={`${a}-${b}`}
              x1={GRAPH_NODES[a][0]}
              y1={GRAPH_NODES[a][1]}
              x2={GRAPH_NODES[b][0]}
              y2={GRAPH_NODES[b][1]}
              stroke={ink}
              strokeWidth={7}
            />
          ))}
          {GRAPH_NODES.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={17} />
          ))}
        </g>
      );
    case "queue":
      return (
        <g>
          {Array.from({ length: 6 }, (_, i) => (
            <rect
              key={i}
              x={i % 2 ? 70 : 45}
              y={118 + i * 56}
              width={i % 2 ? 305 : 330}
              height={40}
              rx={20}
            />
          ))}
        </g>
      );
    case "cluster": {
      const nodes = ring(210, 300, 128, 5);
      return (
        <g>
          <polygon
            points={nodes.map((p) => p.join(",")).join(" ")}
            fill="none"
            stroke={ink}
            strokeWidth={8}
          />
          {nodes.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={36} />
          ))}
        </g>
      );
    }
  }
}

function secondLayer(art: CrawlerArt, second: string) {
  switch (art) {
    case "web": {
      // A spider on its thread.
      const cx = 286,
        cy = 238;
      return (
        <g>
          <line x1={cx} y1={96} x2={cx} y2={cy - 30} stroke={second} strokeWidth={5} />
          <ellipse cx={cx} cy={cy + 6} rx={20} ry={26} />
          <circle cx={cx} cy={cy - 24} r={13} />
          <g fill="none" stroke={second} strokeWidth={6} strokeLinecap="round">
            {[-1, 1].map((s) =>
              [
                [-26, -30],
                [-6, -38],
                [16, -36],
                [36, -26],
              ].map(([dy, ey], i) => (
                <path
                  key={`${s}-${i}`}
                  d={`M${cx} ${cy + dy / 4} Q${cx + s * 34} ${cy + dy} ${cx + s * 52} ${cy + dy + ey / 2 + 30}`}
                />
              )),
            )}
          </g>
        </g>
      );
    }
    case "graph":
      return (
        <g>
          {GRAPH_PATH.slice(1).map((n, i) => {
            const [x1, y1] = GRAPH_NODES[GRAPH_PATH[i]],
              [x2, y2] = GRAPH_NODES[n];
            return (
              <line key={n} x1={x1} y1={y1} x2={x2} y2={y2} stroke={second} strokeWidth={16} strokeLinecap="round" />
            );
          })}
          {GRAPH_PATH.map((n) => (
            <circle key={n} cx={GRAPH_NODES[n][0]} cy={GRAPH_NODES[n][1]} r={27} />
          ))}
        </g>
      );
    case "queue":
      return (
        <g>
          {Array.from({ length: 6 }, (_, i) => (
            <circle key={i} cx={i % 2 ? 98 : 73} cy={138 + i * 56} r={13} fill="#f5efcf" />
          ))}
          {[0, 1, 2].map((i) => (
            <path
              key={i}
              d={`M${(i % 2 ? 300 : 325) - 18} ${138 + i * 56} l12 12 l22 -24`}
              fill="none"
              stroke={second}
              strokeWidth={8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          <path d="M30 422 l26 16 l-26 16 z" />
        </g>
      );
    case "cluster": {
      const [leader, ...followers] = ring(210, 300, 128, 5);
      return (
        <g>
          {followers.map(([x, y], i) => (
            <line key={i} x1={leader[0]} y1={leader[1]} x2={x} y2={y} stroke={second} strokeWidth={8} />
          ))}
          <circle cx={leader[0]} cy={leader[1]} r={48} />
          <circle cx={leader[0]} cy={leader[1]} r={16} fill="#f5efcf" />
        </g>
      );
    }
  }
}

export function CrawlerPoster({
  art,
  ink,
  second,
  offset,
  id,
  top,
  bottom,
  caption,
  label,
}: {
  art: CrawlerArt;
  ink: string;
  second: string;
  offset: number;
  id: string;
  top: string;
  bottom: string;
  caption: string;
  label: string;
}) {
  return (
    <svg className="poster-art" viewBox="0 0 420 560" role="img" aria-label={label}>
      <defs>
        <pattern id={`${id}-grain`} width="5" height="5" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r=".45" fill="#433b2b" opacity=".14" />
          <circle cx="4" cy="3" r=".3" fill="#fff" opacity=".5" />
        </pattern>
      </defs>
      <rect width="420" height="560" fill="#f5efcf" />
      <g fill={ink} style={{ mixBlendMode: "multiply" }}>
        {inkLayer(art, ink)}
        <text x="24" y="72" fontSize="54" fontWeight="900" letterSpacing="-2">
          {top}
        </text>
        <text x="24" y="522" fontSize="56" fontWeight="900" letterSpacing="-2">
          {bottom}
        </text>
      </g>
      <g
        fill={second}
        style={{ mixBlendMode: "multiply" }}
        transform={`translate(${offset} ${offset * 0.6})`}
      >
        {secondLayer(art, second)}
      </g>
      <rect width="420" height="560" fill={`url(#${id}-grain)`} />
      <text x="20" y="550" fontSize="7" letterSpacing="1.5" fill="#322b2a">
        {caption}
      </text>
    </svg>
  );
}
