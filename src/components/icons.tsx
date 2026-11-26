const strokeProps = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function GitGraphIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true" {...strokeProps}>
      <circle cx="4.5" cy="3.5" r="1.6" />
      <circle cx="4.5" cy="12.5" r="1.6" />
      <circle cx="11.5" cy="7.5" r="1.6" />
      <path d="M4.5 5.1v5.8" />
      <path d="M4.5 8.5h4.2a1.3 1.3 0 0 0 1.3-1.3V9" />
    </svg>
  );
}

export function BranchIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true" {...strokeProps}>
      <circle cx="5" cy="4" r="1.5" />
      <circle cx="5" cy="12" r="1.5" />
      <circle cx="11" cy="6" r="1.5" />
      <path d="M5 5.5v5" />
      <path d="M11 7.5v1A2.5 2.5 0 0 1 8.5 11H6.5" />
      <path d="M5 7.5h4.5" />
    </svg>
  );
}

export function TagIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true" {...strokeProps}>
      <path d="M7.6 2.2H3.1a.9.9 0 0 0-.9.9v4.5c0 .24.1.47.26.64l5.1 5.1a.9.9 0 0 0 1.27 0l3.9-3.9a.9.9 0 0 0 0-1.27l-5.1-5.1a.9.9 0 0 0-.63-.27Z" />
      <circle cx="5.6" cy="5.6" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function MergeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true" {...strokeProps}>
      <circle cx="4" cy="3.6" r="1.5" />
      <circle cx="4" cy="12.4" r="1.5" />
      <circle cx="12" cy="8" r="1.5" />
      <path d="M4 5.1v5.8" />
      <path d="M4 6.4c0 1.6 1.3 1.6 2.7 1.6H10.5" />
    </svg>
  );
}

export function RefreshIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true" {...strokeProps}>
      <path d="M13.2 8a5.2 5.2 0 1 1-1.6-3.73" />
      <path d="M13.4 2.6v2.9h-2.9" />
    </svg>
  );
}

export function SunIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true" {...strokeProps}>
      <circle cx="8" cy="8" r="3.1" />
      <path d="M8 1.2v1.6M8 13.2v1.6M1.2 8h1.6M13.2 8h1.6M3.2 3.2l1.1 1.1M11.7 11.7l1.1 1.1M12.8 3.2l-1.1 1.1M4.3 11.7l-1.1 1.1" />
    </svg>
  );
}

export function MoonIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true" {...strokeProps}>
      <path d="M13.4 9.6A5.8 5.8 0 0 1 6.4 2.6a5.9 5.9 0 1 0 7 7Z" />
    </svg>
  );
}
