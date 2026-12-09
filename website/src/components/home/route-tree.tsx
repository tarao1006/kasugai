import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

const rows = [
  { file: "users/getUser.ts", method: "GET", url: "/api/users/getUser" },
  { file: "users/updateUser.ts", method: "PUT", url: "/api/users/updateUser" },
  { file: "posts/listPosts.ts", method: "GET", url: "/api/posts/listPosts" },
  { file: "files/upload.ts", method: "POST", url: "/api/files/upload" },
  { file: "chat/complete.ts", method: "SSE", url: "/api/chat/complete" },
];

const STEP = 1100;
const HOLD = 2800;

const methodColor: Record<string, string> = {
  GET: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10",
  PUT: "text-amber-600 dark:text-amber-400 bg-amber-500/10",
  POST: "text-sky-600 dark:text-sky-400 bg-sky-500/10",
  SSE: "text-fuchsia-600 dark:text-fuchsia-400 bg-fuchsia-500/10",
};

export function RouteTree() {
  const [count, setCount] = useState(1);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (reduced) {
      setCount(rows.length);
      return;
    }
    const done = count >= rows.length;
    const id = setTimeout(
      () => setCount(done ? 1 : count + 1),
      done ? HOLD : STEP,
    );
    return () => clearTimeout(id);
  }, [count, reduced]);

  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex items-center gap-1.5 border-b px-4 py-2.5">
        <span className="size-2.5 rounded-full bg-muted-foreground/25" />
        <span className="size-2.5 rounded-full bg-muted-foreground/25" />
        <span className="size-2.5 rounded-full bg-muted-foreground/25" />
        <span className="ml-3 font-mono text-xs text-muted-foreground">
          src/routes
        </span>
      </div>
      <ul className="flex min-h-[15.5rem] flex-col gap-1 p-3 font-mono text-xs sm:text-sm">
        {rows.slice(0, count).map((row, i) => {
          const latest = i === count - 1 && !reduced;
          return (
            <li
              key={`${row.file}-${i < count - 1 ? "old" : count}`}
              className={cn(
                "grid grid-cols-[1fr_auto] items-center gap-3 rounded-md px-2 py-1.5 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]",
                latest && "bg-wood/10 motion-safe:animate-row-in",
              )}
            >
              <span className="truncate">
                <span className="text-muted-foreground">routes/</span>
                {row.file}
                {latest && (
                  <span className="ml-0.5 inline-block h-[1em] w-px translate-y-0.5 bg-wood motion-safe:animate-caret" />
                )}
              </span>
              <span
                className={cn(
                  "hidden rounded px-1.5 py-0.5 text-[10px] font-semibold sm:inline",
                  methodColor[row.method],
                )}
              >
                {row.method}
              </span>
              <span className="hidden truncate text-muted-foreground sm:inline">
                {row.url}
              </span>
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 text-[10px] font-semibold sm:hidden",
                  methodColor[row.method],
                )}
              >
                {row.method}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
