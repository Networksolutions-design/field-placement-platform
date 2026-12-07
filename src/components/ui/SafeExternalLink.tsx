import type { ReactNode } from "react";
import { safeExternalUrl } from "@/utils/safeUrl";

interface SafeExternalLinkProps {
  href: string | null | undefined;
  children: ReactNode;
  className?: string;
  unavailableLabel?: string;
}

export function SafeExternalLink({
  href,
  children,
  className = "",
  unavailableLabel = "Link unavailable",
}: SafeExternalLinkProps) {
  const safe = safeExternalUrl(href);

  if (!safe) {
    return (
      <span className="inline-flex items-center rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-300 cursor-not-allowed">
        {unavailableLabel}
      </span>
    );
  }

  return (
    <a href={safe} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}