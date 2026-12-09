import {
  ArrowRight,
  FolderTree,
  Layers,
  Radio,
  Server,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { InstallCommand } from "./install-command";
import { Pipeline } from "./pipeline";
import { Reveal } from "./reveal";
import { RouteTree } from "./route-tree";

const base = import.meta.env.BASE_URL.replace(/\/$/, "");
const withBasePath = (path: string) => `${base}${path}`;

const features = [
  {
    icon: FolderTree,
    title: "File-based routing",
    body: "The file path is the URL. Adding a route is adding a file.",
  },
  {
    icon: ShieldCheck,
    title: "Validated input and output",
    body: "Any Standard Schema library validates both the request and the response.",
  },
  {
    icon: Zap,
    title: "Generated, not inferred",
    body: "The frontend imports plain generated code, so type checking stays fast as routes grow.",
  },
  {
    icon: Layers,
    title: "One definition, many outputs",
    body: "A fetch client, TanStack Query options, SWR keys and fetchers, and an OpenAPI 3.1 document.",
  },
  {
    icon: Radio,
    title: "Streaming",
    body: "Async generator handlers become Server-Sent Events and for-await loops on the client.",
  },
  {
    icon: Server,
    title: "Bring your own server",
    body: "Hono, h3 or Express. Kasugai does routing, context and validation; auth, transactions and middleware stay in your code.",
  },
];

function fadeUp(delay: number) {
  return { style: { animationDelay: `${delay}ms` } };
}

function Hero() {
  return (
    <section className="relative isolate overflow-hidden px-4 pt-20 pb-16 sm:pt-28">
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[linear-gradient(to_right,var(--color-border)_1px,transparent_1px),linear-gradient(to_bottom,var(--color-border)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_60%_55%_at_50%_35%,black,transparent)] bg-[size:48px_48px] opacity-60"
      />
      <div
        aria-hidden
        className="absolute top-0 left-1/2 -z-10 h-[28rem] w-[48rem] -translate-x-1/2 rounded-full bg-wood/20 blur-3xl"
      />

      <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 text-center">
        <div {...fadeUp(0)} className="motion-safe:animate-fade-up">
          <img
            src={withBasePath("/logo.svg")}
            alt=""
            width={88}
            height={88}
            className="drop-shadow-[0_12px_24px_rgba(154,103,56,0.35)] motion-safe:animate-float"
          />
        </div>
        <p
          {...fadeUp(80)}
          className="rounded-full border bg-card/70 px-3 py-1 text-xs text-muted-foreground backdrop-blur motion-safe:animate-fade-up"
        >
          Kasugai (鎹) — the iron staple that joins two pieces of timber
        </p>
        <h1
          {...fadeUp(160)}
          className="text-4xl font-bold tracking-tight text-balance motion-safe:animate-fade-up sm:text-6xl"
        >
          Join your server and your{" "}
          <span className="bg-gradient-to-r from-wood to-wood-deep bg-clip-text text-transparent">
            frontend
          </span>
        </h1>
        <p
          {...fadeUp(240)}
          className="max-w-2xl text-lg text-balance text-muted-foreground motion-safe:animate-fade-up"
        >
          File-based API routes that generate a typed client, TanStack Query and
          SWR options, and OpenAPI.
        </p>
        <div
          {...fadeUp(320)}
          className="flex flex-wrap justify-center gap-3 motion-safe:animate-fade-up"
        >
          <a
            href={withBasePath("/docs/quick-start")}
            className="group inline-flex items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-transform hover:-translate-y-0.5"
          >
            Get started
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </a>
          <a
            href={withBasePath("/docs")}
            className="rounded-full border bg-background/60 px-5 py-2.5 text-sm font-medium backdrop-blur transition-colors hover:bg-accent"
          >
            Introduction
          </a>
        </div>
        <div
          {...fadeUp(400)}
          className="max-w-full motion-safe:animate-fade-up"
        >
          <InstallCommand />
        </div>
      </div>
    </section>
  );
}

function SectionHeading({
  eyebrow,
  title,
  body,
}: {
  eyebrow: string;
  title: string;
  body: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="font-mono text-xs tracking-widest text-wood uppercase">
        {eyebrow}
      </p>
      <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
        {title}
      </h2>
      <p className="text-muted-foreground">{body}</p>
    </div>
  );
}

export function HomePage({
  highlighted,
}: {
  highlighted: { route: string; outputs: string[] };
}) {
  return (
    <main className="flex flex-1 flex-col">
      <Hero />

      <section className="mx-auto w-full max-w-6xl px-4 py-16">
        <Reveal>
          <div className="mb-10 max-w-2xl">
            <SectionHeading
              eyebrow="One definition"
              title="Write a route once. Call it from anywhere."
              body="A route declares its method, input and output. Kasugai validates both sides on the server and writes plain TypeScript for the frontend."
            />
          </div>
        </Reveal>
        <Reveal delay={100}>
          <Pipeline highlighted={highlighted} />
        </Reveal>
      </section>

      <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-16 lg:grid-cols-2">
        <Reveal>
          <SectionHeading
            eyebrow="File-based routing"
            title="Add a file. Get a route."
            body="The file path is the URL, and the Vite plugin picks new files up as you save them. Turn off fileNameInPath for REST-style URLs built from directories."
          />
        </Reveal>
        <Reveal delay={100}>
          <RouteTree />
        </Reveal>
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 py-16">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f, i) => (
            <Reveal key={f.title} delay={(i % 3) * 80}>
              <div className="group h-full rounded-xl border bg-card p-5 transition-[transform,border-color,box-shadow] duration-300 hover:-translate-y-1 hover:border-wood/50 hover:shadow-[0_12px_32px_-12px_rgba(154,103,56,0.35)]">
                <div className="mb-4 flex size-9 items-center justify-center rounded-lg border bg-background text-wood transition-colors group-hover:bg-wood/10">
                  <f.icon className="size-4.5" />
                </div>
                <h3 className="mb-1.5 font-semibold">{f.title}</h3>
                <p className="text-sm text-muted-foreground">{f.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="px-4 pt-8 pb-24">
        <Reveal>
          <div className="relative mx-auto flex max-w-3xl flex-col items-center gap-5 overflow-hidden rounded-2xl border bg-card px-6 py-12 text-center">
            <div
              aria-hidden
              className="absolute -bottom-24 left-1/2 h-48 w-[32rem] -translate-x-1/2 rounded-full bg-wood/20 blur-3xl"
            />
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Put a file in{" "}
              <code className="font-mono text-wood">src/routes</code>
            </h2>
            <p className="max-w-lg text-muted-foreground">
              Set up a router, the Vite plugin and your server in five steps.
            </p>
            <a
              href={withBasePath("/docs/quick-start")}
              className="group inline-flex items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-transform hover:-translate-y-0.5"
            >
              Read the quick start
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </a>
          </div>
        </Reveal>
      </section>
    </main>
  );
}
