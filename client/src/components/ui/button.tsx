import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#05d7a0] disabled:pointer-events-none disabled:opacity-45',
  {
    variants: {
      variant: {
        default:
          'bg-[#10b981] text-[#04120e] font-semibold hover:bg-[#05d7a0] shadow-sm shadow-emerald-950/50',
        secondary:
          'bg-[#18181b] text-zinc-200 border border-[#222226] hover:bg-[#222226] hover:text-white',
        outline:
          'border border-[#222226] bg-[#111113] text-zinc-200 hover:bg-[#18181b] hover:text-white',
        ghost: 'text-zinc-400 hover:bg-[#18181b] hover:text-zinc-100',
        danger:
          'bg-red-500/10 text-red-400 border border-red-500/25 hover:bg-red-500/20 hover:text-red-300',
      },
      size: {
        default: 'h-9 px-3.5 py-2',
        sm: 'h-8 rounded-md px-2.5 text-xs',
        lg: 'h-10 rounded-md px-5',
        icon: 'h-8 w-8',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
