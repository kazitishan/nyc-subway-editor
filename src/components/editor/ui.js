// Shared building blocks for the editor's floating panels.

export const panelClass =
  "rounded-2xl border border-black/10 bg-white/95 text-neutral-900 shadow-lg shadow-black/5 backdrop-blur";

export function Kbd({ children, className = "" }) {
  return (
    <kbd
      className={`inline-flex min-w-[1.25rem] items-center justify-center rounded-md border border-black/10 bg-neutral-50 px-1 font-sans text-[10px] font-medium leading-4 text-neutral-500 ${className}`}
    >
      {children}
    </kbd>
  );
}

export function IconButton({ label, shortcut, className = "", children, ...props }) {
  return (
    <button
      type="button"
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-label={label}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:pointer-events-none disabled:opacity-35 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function SectionLabel({ children, action }) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
        {children}
      </h3>
      {action}
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-40 ${
        checked ? "bg-[#34C759]" : "bg-neutral-300"
      }`}
    >
      <span
        className={`absolute left-0 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-[18px]" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

export function Segmented({ value, options, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-neutral-100 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
            value === o.value
              ? "bg-white text-neutral-900 shadow-sm"
              : "text-neutral-500 hover:text-neutral-800"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const inputClass =
  "w-full rounded-lg border border-black/10 bg-white px-2.5 py-1.5 text-sm outline-none transition-shadow placeholder:text-neutral-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20";

export const primaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-40";

export const secondaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50";

export const dangerButton =
  "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-red-600 transition-colors hover:bg-red-50";

// Line color choice: MTA-style swatches plus a custom color well.
export function ColorPicker({ value, palette, onChange }) {
  const isCustom = !palette.some((hex) => hex.toLowerCase() === value.toLowerCase());
  return (
    <div className="flex flex-wrap gap-1.5">
      {palette.map((hex) => {
        const on = hex.toLowerCase() === value.toLowerCase();
        return (
          <button
            key={hex}
            type="button"
            title={hex}
            aria-label={`Color ${hex}`}
            aria-pressed={on}
            onClick={() => onChange(hex)}
            className={`h-6 w-6 rounded-full ring-offset-2 transition-transform hover:scale-110 ${
              on ? "ring-2 ring-neutral-900" : ""
            }`}
            style={{ background: hex }}
          />
        );
      })}
      <label
        title="Custom color"
        className={`relative flex h-6 w-6 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-dashed border-neutral-400 text-neutral-500 ring-offset-2 hover:scale-110 ${
          isCustom ? "ring-2 ring-neutral-900" : ""
        }`}
        style={isCustom ? { background: value, borderStyle: "solid" } : undefined}
      >
        {!isCustom && <span className="text-sm leading-none">+</span>}
        <input
          type="color"
          value={value.length === 7 ? value : "#000000"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="absolute inset-0 cursor-pointer opacity-0"
          aria-label="Custom color"
        />
      </label>
    </div>
  );
}
