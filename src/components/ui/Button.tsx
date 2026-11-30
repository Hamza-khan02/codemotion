import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'glow';
type Size = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  loading?: boolean;
  block?: boolean;
  children?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon: Icon, iconRight: IconRight, loading, block, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  const iconSize = size === 'sm' ? 14 : size === 'lg' ? 18 : 16;
  return (
    <button
      ref={ref}
      type={type}
      className={['btn', `btn--${variant}`, `btn--${size}`, block ? 'btn--block' : '', loading ? 'is-loading' : '', className ?? '']
        .filter(Boolean)
        .join(' ')}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <span className="btn__spinner" aria-hidden /> : Icon ? <Icon size={iconSize} strokeWidth={2} aria-hidden /> : null}
      {children != null && <span className="btn__label">{children}</span>}
      {IconRight && <IconRight size={iconSize} strokeWidth={2} aria-hidden />}
    </button>
  );
});

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  size?: 'sm' | 'md' | 'lg';
  tip?: 'top' | 'bottom' | 'left' | 'right' | 'none';
  shortcut?: string;
  tone?: 'default' | 'danger' | 'accent';
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon: Icon, label, active, size = 'md', tip = 'bottom', shortcut, tone = 'default', className, type = 'button', ...rest },
  ref,
) {
  const px = size === 'sm' ? 15 : size === 'lg' ? 20 : 17;
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      data-tip={tip === 'none' ? undefined : shortcut ? `${label}  ·  ${shortcut}` : label}
      data-tip-side={tip}
      className={['icon-btn', `icon-btn--${size}`, `icon-btn--${tone}`, active ? 'is-active' : '', className ?? ''].filter(Boolean).join(' ')}
      {...rest}
    >
      <Icon size={px} strokeWidth={1.9} aria-hidden />
    </button>
  );
});
