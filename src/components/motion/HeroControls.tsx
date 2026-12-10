// The hero typewriter control bar: the two ink swatches, Type, Carriage return, Line feed, New
// sheet and Sound. It is the mockup's glass bar with no Pause, Play, Replay or Download control
// (owner feedback), 44 px targets on phones and 36 px from 768 px. The ink swatches are a roving
// toggle group: arrows move and select, Home and End jump, one stop in the tab order.
import type { Ink } from "./typewriter";

type Props = {
  ink: Ink;
  sound: boolean;
  onAction: (name: "type" | "return" | "feed" | "sheet" | "sound") => void;
  onInk: (ink: Ink) => void;
  onHover: (action: string | null, fromFocus?: boolean) => void;
};

const INKS: { id: Ink; label: string; swatch: string }[] = [
  { id: "type", label: "Black ink", swatch: "swatch-type" },
  { id: "cite", label: "Vermilion ink", swatch: "swatch-cite" },
];

function Icon({ path }: { path: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5 shrink-0"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: path }}
    />
  );
}

const GLYPH = {
  type: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14.5h8"/>',
  return: '<path d="M19 5.5v6a3 3 0 0 1-3 3H6M10 10.5l-4 4 4 4"/>',
  feed: '<path d="M12 19.5v-11M7.5 12.5 12 8l4.5 4.5M5 4.5h14"/>',
  sheet: '<path d="M6.5 3.5h7l4 4v12a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z"/><path d="M13.5 3.5v4h4M12 11v6M9 14h6"/>',
  volumeOff: '<path d="M4.5 9.5h3l4.5-4v13l-4.5-4h-3z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  volume: '<path d="M4.5 9.5h3l4.5-4v13l-4.5-4h-3z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
};

export default function HeroControls({ ink, sound, onAction, onInk, onHover }: Props) {
  const hover = (action: string) => ({
    onFocus: () => onHover(action, true),
    onBlur: () => onHover(null),
    onPointerEnter: () => onHover(action),
    onPointerLeave: () => onHover(null),
  });
  return (
    <div className="glass-bar tw-controls" role="group" aria-label="Typewriter controls">
      <div className="tw-inks" role="group" aria-label="Ink">
        {INKS.map((entry, index) => (
          <button
            key={entry.id}
            id={`tw-ink-${entry.id}`}
            type="button"
            className="tw-ink"
            data-tw-ink={entry.id}
            aria-pressed={ink === entry.id}
            aria-label={entry.label}
            tabIndex={ink === entry.id ? 0 : -1}
            onClick={() => onInk(entry.id)}
            {...hover("ink")}
            onKeyDown={(event) => {
              const next = (
                {
                  ArrowRight: index + 1,
                  ArrowDown: index + 1,
                  ArrowLeft: index - 1,
                  ArrowUp: index - 1,
                  Home: 0,
                  End: INKS.length - 1,
                } as Record<string, number>
              )[event.key];
              if (next === undefined) return;
              event.preventDefault();
              const target = INKS[(next + INKS.length) % INKS.length];
              onInk(target.id);
              document.getElementById(`tw-ink-${target.id}`)?.focus();
            }}
          >
            <span className={`swatch ${entry.swatch}`} aria-hidden="true" />
          </button>
        ))}
      </div>
      <span className="tw-sep" aria-hidden="true" />
      <button
        type="button"
        className="tw-btn tw-tip"
        data-tw-action="type"
        aria-label="Stop the sample and type"
        data-motion="Typing"
        onClick={() => onAction("type")}
        {...hover("type")}
      >
        <Icon path={GLYPH.type} />
        Type
      </button>
      <button
        type="button"
        className="tw-btn is-icon tw-tip"
        data-tw-action="return"
        aria-label="Carriage return"
        data-motion="Carriage return"
        onClick={() => onAction("return")}
        {...hover("return")}
      >
        <Icon path={GLYPH.return} />
      </button>
      <button
        type="button"
        className="tw-btn is-icon tw-tip"
        data-tw-action="feed"
        aria-label="Line feed"
        data-motion="Line feed"
        onClick={() => onAction("feed")}
        {...hover("feed")}
      >
        <Icon path={GLYPH.feed} />
      </button>
      <button
        type="button"
        className="tw-btn is-icon tw-tip"
        data-tw-action="sheet"
        aria-label="New sheet"
        aria-pressed={false}
        onClick={() => onAction("sheet")}
        {...hover("sheet")}
      >
        <Icon path={GLYPH.sheet} />
      </button>
      <button
        type="button"
        className="tw-btn is-icon tw-tip"
        data-tw-action="sound"
        aria-label="Sound"
        aria-pressed={sound}
        onClick={() => onAction("sound")}
        {...hover("sound")}
      >
        <span hidden={sound}>
          <Icon path={GLYPH.volumeOff} />
        </span>
        <span hidden={!sound}>
          <Icon path={GLYPH.volume} />
        </span>
      </button>
    </div>
  );
}
