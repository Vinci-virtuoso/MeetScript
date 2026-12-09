import * as React from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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

  function choose(next: string[]): void {
    const value = next[0];
    if (value !== "light" && value !== "dark" && value !== "system") return;
    setTheme(value);
    storeTheme(value);
    applyTheme(value);
  }

  return (
    <ToggleGroup
      aria-label="Theme"
      value={[theme]}
      onValueChange={choose}
      data-testid="theme-switch"
      data-ready={ready ? "true" : undefined}
    >
      {ITEMS.map((item) => (
        <ToggleGroupItem key={item.value} value={item.value} aria-label={item.label}>
          <Icon value={item.value} />
          <span>{item.label}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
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
