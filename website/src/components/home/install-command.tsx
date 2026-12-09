import { Check, Copy } from "lucide-react";
import { useState } from "react";

const command =
  "npm install kasugai @kasugaijs/hono @kasugaijs/zod @kasugaijs/vite";

export function InstallCommand() {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(command).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="group inline-flex max-w-full items-center gap-3 rounded-full border bg-card/80 px-4 py-2 font-mono text-xs text-muted-foreground backdrop-blur transition-colors hover:border-wood/60 hover:text-foreground sm:text-sm"
      aria-label="Copy install command"
    >
      <span className="text-wood">$</span>
      <span className="truncate">{command}</span>
      {copied ? (
        <Check className="size-4 shrink-0 text-wood" />
      ) : (
        <Copy className="size-4 shrink-0 opacity-60 group-hover:opacity-100" />
      )}
    </button>
  );
}
