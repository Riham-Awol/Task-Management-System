import { cn } from "@/lib/utils";

/*
 * TaskFlow logo: the woven "flow" mark plus the TASK FLOW wordmark.
 * tone="light" is for light backgrounds (navy + burgundy), tone="dark" is a
 * brightened version that stays readable on navy surfaces.
 */
const SIZES = {
  xs: { mark: "h-5", word: "h-[9px]", gap: "gap-1.5" },
  sm: { mark: "h-7", word: "h-3", gap: "gap-2" },
  md: { mark: "h-9", word: "h-[15px]", gap: "gap-2.5" },
  lg: { mark: "h-14", word: "h-5", gap: "gap-3" },
  xl: { mark: "h-24", word: "h-7", gap: "gap-4" },
};

export function BrandMark({ tone = "light", className }) {
  return <img src={tone === "dark" ? "/brand/taskflow-mark-dark.webp" : "/brand/taskflow-mark.webp"} alt="" width={384} height={189} className={cn("w-auto shrink-0 select-none", className)} draggable={false} />;
}

export function BrandWordmark({ tone = "light", className }) {
  return <img src={tone === "dark" ? "/brand/taskflow-wordmark-dark.webp" : "/brand/taskflow-wordmark.webp"} alt="" width={420} height={58} className={cn("w-auto shrink-0 select-none", className)} draggable={false} />;
}

/** Mark + wordmark, side by side (or stacked). Labelled "TaskFlow" for screen readers.
 *  wordClassName can hide the wordmark on small screens, e.g. "hidden sm:block". */
export function BrandLogo({ tone = "light", size = "md", stacked = false, word = true, wordClassName, className }) {
  const s = SIZES[size] || SIZES.md;
  return (
    <span role="img" aria-label="TaskFlow" className={cn("inline-flex items-center", stacked ? "flex-col" : "flex-row", s.gap, className)}>
      <BrandMark tone={tone} className={s.mark} />
      {word && <BrandWordmark tone={tone} className={cn(s.word, wordClassName)} />}
    </span>
  );
}
