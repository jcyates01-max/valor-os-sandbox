import * as React from "react";
import { Link, type LinkProps } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

/**
 * Reusable two-style button system for Valor.
 *
 * - `primary`: solid teal fill, near-white text. Use for forward / "go deeper"
 *   actions (open a page that adds, edits, or drills in).
 * - `secondary`: teal text + teal border, transparent fill. Use for backward /
 *   "go up a level" actions. On hover it fills teal (mirrors primary).
 *
 * Both variants share the same size, padding, sharp corners, and font so they
 * read as a matched pair.
 */
export type ActionButtonVariant = "primary" | "secondary";

const baseClasses =
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-none " +
  "font-display font-semibold tracking-[0.3px] text-[12px] leading-none " +
  "px-3 py-1.5 min-h-[30px] " +
  "cursor-pointer select-none transition-colors duration-[120ms] ease-out " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(4,188,188,0.25)] " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const variantClasses: Record<ActionButtonVariant, string> = {
  primary:
    "bg-[#04bcbc] text-[#f7f8f8] border-[1.5px] border-[#04bcbc] " +
    "hover:bg-[#03a3a3] hover:border-[#03a3a3] active:bg-[#027f7f] active:border-[#027f7f]",
  secondary:
    "bg-transparent text-[#111111] border-[1.5px] border-[#111111] " +
    "hover:bg-[#04bcbc] hover:text-[#f7f8f8] hover:border-[#04bcbc] active:bg-[#027f7f] active:border-[#027f7f]",
};

export function actionButtonClasses(variant: ActionButtonVariant, className?: string) {
  return cn(baseClasses, variantClasses[variant], className);
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant: ActionButtonVariant;
};

export const ActionButton = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, ...props }, ref) => (
    <button ref={ref} className={actionButtonClasses(variant, className)} {...props} />
  ),
);
ActionButton.displayName = "ActionButton";

type ActionLinkProps = LinkProps & {
  variant: ActionButtonVariant;
  className?: string;
  children?: React.ReactNode;
};

export function ActionLink({ variant, className, ...props }: ActionLinkProps) {
  return <Link className={actionButtonClasses(variant, className)} {...(props as LinkProps)} />;
}
