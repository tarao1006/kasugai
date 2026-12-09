import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

const INTERVAL = 3600;

export const routeCode = `// src/routes/users/getUser.ts
export default r.query({
  method: "get",
  input: z.object({ id: z.string() }),
  output: z.object({
    id: z.string(),
    name: z.string(),
  }),
  handler: async ({ ctx, input }) =>
    ctx.db.users.find(input.id),
});`;

export const outputs = [
  {
    file: "client.gen.ts",
    label: "Fetch client",
    lang: "ts",
    code: `const api = createApiClient({ baseUrl: "" });

const user = await api.users.getUser({ id: "1" });
//    ^? { id: string; name: string }`,
  },
  {
    file: "query.gen.ts",
    label: "TanStack Query",
    lang: "ts",
    code: `const queries = createQueries(api);

const { data } = useQuery(
  queries.users.getUser({ id: "1" }),
);`,
  },
  {
    file: "swr.gen.ts",
    label: "SWR",
    lang: "ts",
    code: `const swr = createSWR(api);

const { key, fetcher } = swr.users.getUser({ id: "1" });
const { data } = useSWR(key, fetcher);`,
  },
  {
    file: "openapi.json",
    label: "OpenAPI 3.1",
    lang: "json",
    code: `"/api/users/getUser": {
  "get": {
    "operationId": "usersGetUser",
    "parameters": [{ "name": "id", "in": "query" }],
    "responses": { "200": { ... } }
  }
}`,
  },
];

function CodeBox({ html }: { html: string }) {
  return (
    <div
      className="home-code h-full overflow-x-auto rounded-xl border bg-card p-4 font-mono text-[13px] leading-relaxed"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function Connector() {
  return (
    <div
      className="relative hidden w-28 shrink-0 items-center justify-center lg:flex"
      aria-hidden
    >
      <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 overflow-hidden bg-border">
        <span className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-wood to-transparent motion-safe:animate-beam" />
      </div>
      <div className="relative flex size-14 items-center justify-center rounded-full border bg-background shadow-lg">
        <span className="absolute inset-0 rounded-full border border-wood/60 motion-safe:animate-ring" />
        <img
          src={`${import.meta.env.BASE_URL.replace(/\/$/, "")}/logo.svg`}
          alt=""
          width={32}
          height={32}
        />
      </div>
    </div>
  );
}

export function Pipeline({
  highlighted,
}: {
  highlighted: { route: string; outputs: string[] };
}) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(media.matches);
    const onChange = () => setReduced(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (paused || reduced) return;
    const id = setTimeout(
      () => setActive((a) => (a + 1) % outputs.length),
      INTERVAL,
    );
    return () => clearTimeout(id);
  }, [active, paused, reduced]);

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-stretch">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
          You write
        </p>
        <div className="min-w-0 flex-1 [&_figure]:my-0 [&_figure]:h-full">
          <CodeBox html={highlighted.route} />
        </div>
      </div>

      <Connector />

      <div
        className="flex min-w-0 flex-1 flex-col gap-3"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
          Kasugai generates
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="tablist">
          {outputs.map((o, i) => (
            <button
              key={o.file}
              type="button"
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={cn(
                "relative overflow-hidden rounded-lg border px-3 py-2 text-left transition-colors",
                i === active
                  ? "border-wood/60 bg-wood/10 text-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              <span className="block font-mono text-[11px]">{o.file}</span>
              <span className="block text-xs font-medium">{o.label}</span>
              {i === active && !reduced && (
                <span
                  key={active}
                  className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-wood"
                  style={{
                    animation: `progress ${INTERVAL}ms linear both`,
                    animationPlayState: paused ? "paused" : "running",
                  }}
                />
              )}
            </button>
          ))}
        </div>
        <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)]">
          {outputs.map((o, i) => (
            <div
              key={o.file}
              aria-hidden={i !== active}
              className={cn(
                "min-w-0 [grid-area:1/1] [&_figure]:my-0 [&_figure]:h-full",
                i === active
                  ? "translate-y-0 opacity-100 transition-[opacity,transform] duration-500"
                  : "pointer-events-none invisible translate-y-2 opacity-0",
              )}
            >
              <CodeBox html={highlighted.outputs[i] ?? ""} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
