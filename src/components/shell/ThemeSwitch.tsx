import * as React from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { cn } from "@/lib/utils";
import { applyTheme, readTheme, storeTheme, type Theme } from "../../scripts/theme";

const ITEMS: Array<{ value: Theme; label: string }> = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

function Icon({ value }: { value: Theme }) {
  if (value === "dark") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden="true">
        <path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z" />
      </svg>
    );
  }
  if (value === "system") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden="true">
        <rect x="3.5" y="4.5" width="17" height="12" rx="2" />
        <path d="M9 20h6M12 16.5V20" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden="true">
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6" />
    </svg>
  );
}

function ThemeSwitchControl() {
  const [theme, setTheme] = React.useState<Theme>("system");
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    const stored = readTheme();
    setTheme(stored);
    applyTheme(stored);
    setReady(true);
  }, []);

  function choose(value: Theme): void {
    setTheme(value);
    storeTheme(value);
    applyTheme(value);
  }

  return (
    <div
      role="group"
      aria-label="Theme"
      data-testid="theme-switch"
      data-ready={ready ? "true" : undefined}
      className="inline-flex items-center gap-1 rounded-full border border-border bg-surface p-1"
    >
      {ITEMS.map((item) => (
        <button
          key={item.value}
          type="button"
          aria-pressed={theme === item.value}
          onClick={() => choose(item.value)}
          className={cn(
            "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors",
            theme === item.value
              ? "bg-action text-action-text"
              : "text-text-muted hover:bg-surface-subtle hover:text-text",
          )}
        >
          <Icon value={item.value} />
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}

/** The shell's theme island: one React root so the boundary can catch a failed switch render. */
export function ThemeSwitch() {
  return (
    <ErrorBoundary component="ThemeSwitch">
      <ThemeSwitchControl />
    </ErrorBoundary>
  );
}
