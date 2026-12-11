"use client";

import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

/**
 * Shared page header ensuring consistent 28-32px title + single dimmer 14px description line across all routes.
 */
export function PageHeader({ title, description, action, className = "" }: PageHeaderProps) {
  return (
    <div
      className={`page-header-block flex flex-col sm:flex-row sm:items-end justify-between gap-4 ${className}`}
    >
      <div className="min-w-0">
        <h1 className="page-title">{title}</h1>
        <p className="page-desc">{description}</p>
      </div>
      {action && <div className="flex-shrink-0">{action}</div>}
    </div>
  );
}

interface SectionProps {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}

/**
 * Shared section container enforcing the 32px vertical section rhythm and consistent card spacing.
 */
export function Section({
  title,
  subtitle,
  action,
  children,
  className = "",
  ariaLabel,
}: SectionProps) {
  return (
    <section
      className={`page-section ${className}`}
      aria-label={ariaLabel ?? title}
    >
      {(title || action) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            {title && <h2 className="h2">{title}</h2>}
            {subtitle && (
              <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
                {subtitle}
              </p>
            )}
          </div>
          {action && <div className="flex-shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
