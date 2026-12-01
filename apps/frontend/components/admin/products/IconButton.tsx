import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/** Small square button with an icon; `label` is read out by screen readers. */
export function IconButton({ label, danger, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; danger?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-md disabled:cursor-not-allowed disabled:opacity-30",
        danger ? "text-danger hover:bg-danger/10" : "text-ink/70 hover:bg-parchment",
        className
      )}
      {...rest}
    />
  );
}
