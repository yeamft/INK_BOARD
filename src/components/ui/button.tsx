import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/utils/cn';

const button = cva(
  'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-[background-color,color,transform] duration-100 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-35 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        ghost: 'text-fg hover:bg-hover data-[state=open]:bg-hover',
        primary: 'bg-primary text-white hover:bg-primary-hover',
        outline: 'border border-line text-fg hover:bg-hover',
        danger: 'bg-danger text-white hover:brightness-95',
      },
      size: { icon: 'size-9', sm: 'size-8', md: 'h-9 px-3' },
      active: { true: 'bg-primary-soft text-primary-fg hover:bg-primary-soft', false: '' },
    },
    defaultVariants: { variant: 'ghost', size: 'icon', active: false },
  },
);

export interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof button> {}

export function Button({ className, variant, size, active, type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={cn(button({ variant, size, active }), className)} {...props} />;
}
