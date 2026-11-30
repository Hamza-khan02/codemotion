import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';

/* ------------------------------------------------------------------ Slider */

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
  hint?: string;
  disabled?: boolean;
}

export function Slider({ label, value, min, max, step = 0.01, onChange, format, hint, disabled }: SliderProps) {
  const id = useId();
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <div className={`field slider${disabled ? ' is-disabled' : ''}`}>
      <div className="field__row">
        <label htmlFor={id} className="field__label">
          {label}
        </label>
        <output htmlFor={id} className="field__value mono">
          {format ? format(value) : value}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ['--fill' as string]: `${Math.max(0, Math.min(100, fill))}%` }}
      />
      {hint && <p className="field__hint">{hint}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ Toggle */

export interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: string;
  icon?: LucideIcon;
  disabled?: boolean;
}

export function Toggle({ label, checked, onChange, description, icon: Icon, disabled }: ToggleProps) {
  const id = useId();
  return (
    <div className={`toggle${disabled ? ' is-disabled' : ''}`}>
      {Icon && (
        <span className="toggle__icon" aria-hidden>
          <Icon size={15} strokeWidth={1.9} />
        </span>
      )}
      <label htmlFor={id} className="toggle__text">
        <span className="toggle__label">{label}</span>
        {description && <span className="toggle__desc">{description}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        className={`switch${checked ? ' is-on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="switch__thumb" />
      </button>
    </div>
  );
}

/* --------------------------------------------------------------- Segmented */

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  title?: string;
}

export interface SegmentedProps<T extends string> {
  value: T | null;
  options: SegmentOption<T>[];
  onChange: (value: T) => void;
  label?: string;
  size?: 'sm' | 'md';
  iconOnly?: boolean;
  columns?: number;
}

export function Segmented<T extends string>({ value, options, onChange, label, size = 'md', iconOnly, columns }: SegmentedProps<T>) {
  const id = useId();
  return (
    <div className="field">
      {label && (
        <span className="field__label" id={id}>
          {label}
        </span>
      )}
      <div
        className={`segmented segmented--${size}${columns ? ' segmented--grid' : ''}`}
        role="radiogroup"
        aria-labelledby={label ? id : undefined}
        style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}
      >
        {options.map((o) => {
          const Icon = o.icon;
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={iconOnly ? o.label : undefined}
              title={o.title ?? (iconOnly ? o.label : undefined)}
              className={`segmented__opt${active ? ' is-active' : ''}`}
              onClick={() => onChange(o.value)}
            >
              {Icon && <Icon size={14} strokeWidth={2} aria-hidden />}
              {!iconOnly && <span>{o.label}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Select */

export interface SelectProps<T extends string> {
  label?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  compact?: boolean;
  ariaLabel?: string;
}

export function Select<T extends string>({ label, value, options, onChange, compact, ariaLabel }: SelectProps<T>) {
  const id = useId();
  return (
    <div className={`field${compact ? ' field--compact' : ''}`}>
      {label && (
        <label htmlFor={id} className="field__label">
          {label}
        </label>
      )}
      <div className="select">
        <select id={id} value={value} aria-label={ariaLabel} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown size={14} className="select__chev" aria-hidden />
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- TextField */

export interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
  hint?: string;
}

export function TextField({ label, value, onChange, placeholder, maxLength = 120, hint }: TextFieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id} className="field__label">
        {label}
      </label>
      <input
        id={id}
        className="input"
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint && <p className="field__hint">{hint}</p>}
    </div>
  );
}

/* -------------------------------------------------------------- ColorField */

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (v: string) => {
    const hex = v.trim().startsWith('#') ? v.trim() : `#${v.trim()}`;
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) onChange(hex.toLowerCase());
    setDraft(null);
  };
  return (
    <div className="field">
      <label htmlFor={id} className="field__label">
        {label}
      </label>
      <div className="color-field">
        <span className="color-field__swatch" style={{ background: value }}>
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={`${label} picker`} />
        </span>
        <input
          id={id}
          className="input mono"
          value={draft ?? value}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit((e.target as HTMLInputElement).value);
          }}
          spellCheck={false}
          maxLength={7}
        />
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- Section */

export interface SectionProps {
  title: string;
  icon?: LucideIcon;
  children: ReactNode;
  defaultOpen?: boolean;
  aside?: ReactNode;
}

export function Section({ title, icon: Icon, children, defaultOpen = true, aside }: SectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className={`section${open ? ' is-open' : ''}`}>
      <div className="section__head">
        <button type="button" className="section__toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
          {Icon && <Icon size={14} strokeWidth={2} aria-hidden />}
          <span>{title}</span>
          <ChevronDown size={14} className="section__chev" aria-hidden />
        </button>
        {aside}
      </div>
      {open && (
        <div className="section__body" id={id}>
          {children}
        </div>
      )}
    </section>
  );
}

/* --------------------------------------------------------------------- Kbd */

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}
