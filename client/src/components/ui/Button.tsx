import * as React from 'react';
import { cn } from '@/lib/utils';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger' | 'icon';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active shadow-glow-primary',
  secondary:
    'bg-surface-elevated text-text-primary hover:bg-surface-hover border border-border',
  ghost: 'bg-transparent text-text-secondary hover:bg-glass-hover hover:text-text-primary',
  outline:
    'bg-transparent border border-border-strong text-text-primary hover:bg-glass hover:border-border-accent',
  danger: 'bg-danger/90 text-danger-foreground hover:bg-danger',
  icon: 'bg-glass text-text-secondary hover:bg-glass-hover hover:text-text-primary border border-border',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs rounded-sm gap-1.5',
  md: 'h-9 px-4 text-sm rounded-md gap-2',
  lg: 'h-11 px-5 text-sm rounded-md gap-2',
  icon: 'h-9 w-9 p-0 rounded-full',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size, type = 'button', ...props }, ref) => {
    const resolvedSize = size ?? (variant === 'icon' ? 'icon' : 'md');
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center font-medium transition-all duration-150 cursor-pointer select-none',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          'disabled:pointer-events-none disabled:opacity-45',
          variantClasses[variant],
          sizeClasses[resolvedSize],
          className,
        )}
        {...props}
      />
    );
  },
);

Button.displayName = 'Button';
