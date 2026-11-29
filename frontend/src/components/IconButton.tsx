import type { ButtonHTMLAttributes, ReactNode } from "react";

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tooltip: string;
  variant?: "default" | "danger";
  children: ReactNode;
};

export function IconButton({
  tooltip,
  variant = "default",
  children,
  className = "",
  ...props
}: IconButtonProps) {
  return (
    <span className={`icon-btn-wrap ${className}`.trim()}>
      <button
        type="button"
        className={`icon-action-btn icon-action-btn-${variant}`}
        aria-label={tooltip}
        {...props}
      >
        {children}
      </button>
      <span className="icon-tooltip" role="tooltip">
        {tooltip}
      </span>
    </span>
  );
}

export function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14Z" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

export function RadiusFilterIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M12 4v2M12 18v2M4 12h2M18 12h2" />
    </svg>
  );
}
