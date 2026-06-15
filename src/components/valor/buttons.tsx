import * as React from "react";
import { cn } from "@/lib/utils";

const base =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[4px] " +
  "font-sans font-semibold uppercase tracking-[0.5px] text-[13px] leading-none " +
  "cursor-pointer select-none transition-colors duration-[120ms] ease-out " +
  "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(4,188,188,0.20)] " +
  "disabled:cursor-not-allowed";

type CommonProps = React.ButtonHTMLAttributes<HTMLButtonElement>;

export const PrimaryButton = React.forwardRef<HTMLButtonElement, CommonProps & { trailingArrow?: boolean }>(
  ({ className, children, trailingArrow = false, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        base,
        "group px-[20px] py-[11px] text-white bg-[#04bcbc] hover:bg-[#03a3a3] active:bg-[#027f7f]",
        "disabled:bg-[#cfeeee] disabled:text-white disabled:hover:bg-[#cfeeee]",
        className,
      )}
      {...props}
    >
      <span>{children}</span>
      {trailingArrow && (
        <span
          aria-hidden
          className="inline-block transition-transform duration-[120ms] ease-out group-hover:translate-x-[2px]"
        >
          →
        </span>
      )}
    </button>
  ),
);
PrimaryButton.displayName = "PrimaryButton";

export const SecondaryButton = React.forwardRef<HTMLButtonElement, CommonProps & { onDark?: boolean }>(
  ({ className, onDark = false, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        base,
        "px-[20px] py-[11px] bg-transparent border-[1.5px] border-[#04bcbc]",
        onDark ? "text-white" : "text-[#111]",
        "hover:bg-[rgba(4,188,188,0.10)]",
        "disabled:opacity-50",
        className,
      )}
      {...props}
    />
  ),
);
SecondaryButton.displayName = "SecondaryButton";

export const TertiaryButton = React.forwardRef<HTMLButtonElement, CommonProps>(
  ({ className, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        base,
        "px-2 py-[11px] bg-transparent text-[#04bcbc] hover:underline underline-offset-4",
        "disabled:opacity-50",
        className,
      )}
      {...props}
    />
  ),
);
TertiaryButton.displayName = "TertiaryButton";

export const DestructiveButton = React.forwardRef<HTMLButtonElement, CommonProps>(
  ({ className, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        base,
        "px-[20px] py-[11px] text-white bg-[#d64545] hover:bg-[#b93838] active:bg-[#992c2c]",
        "disabled:opacity-50",
        className,
      )}
      {...props}
    />
  ),
);
DestructiveButton.displayName = "DestructiveButton";
