import { Terminal, Trash2, FileText } from "lucide-react";

interface CodeOutputProps {
  output: string[];
  onClear: () => void;
  input: string;
  onInputChange: (value: any) => void;
}

export const CodeOutput = ({ output, onClear, input, onInputChange }: CodeOutputProps) => {
  const hasOutput = output.length > 0;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
        <div className="flex items-center gap-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Run console
          </h2>
          <span
            className={`size-1.5 rounded-full ${hasOutput ? "bg-emerald-500" : "bg-zinc-500"}`}
            title={hasOutput ? "Completed" : "Ready"}
          />
        </div>
        <button
          type="button"
          aria-label="Clear output"
          onClick={onClear}
          className="inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-red-400"
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>

      <div className="border-b border-border p-3">
        <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
          <FileText className="size-3" /> Standard input
        </label>
        <textarea
          value={input}
          onChange={(event) => onInputChange(event)}
          placeholder={"Input for this run\n5\n10"}
          className="h-20 w-full resize-none rounded-md border border-border bg-muted/60 p-2 font-mono text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col p-3">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
          <Terminal className="size-3" /> Output
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto rounded-md border border-border bg-[#111111] p-2.5 font-mono text-xs">
          {hasOutput ? (
            <div className="space-y-1">
              {output.map((line, index) => (
                <pre key={index} className="whitespace-pre-wrap break-all text-zinc-200">
                  {line}
                </pre>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              Run your code to see output and errors here.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
