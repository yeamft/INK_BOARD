import { Check, ChevronRight } from 'lucide-react';
import { DropdownMenu as M } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/utils/cn';

const surface = 'z-50 min-w-52 rounded-xl border border-line bg-surface p-1 shadow-float outline-none';
const item = 'relative flex h-8 select-none items-center gap-2.5 rounded-lg px-2 text-[13px] outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-40 data-[highlighted]:bg-hover data-[state=open]:bg-hover [&_svg]:size-4 [&_svg]:text-muted';

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;
export const MenuRadioGroup = M.RadioGroup;

export function MenuContent({ className, ...props }: ComponentProps<typeof M.Content>) {
  return <M.Portal><M.Content sideOffset={8} collisionPadding={8} className={cn(surface, className)} {...props} /></M.Portal>;
}

interface MenuItemProps extends ComponentProps<typeof M.Item> { icon?: ReactNode; shortcut?: string }

export function MenuItem({ icon, shortcut, className, children, ...props }: MenuItemProps) {
  if (props.asChild) return <M.Item className={cn(item, className)} {...props}>{children}</M.Item>;
  return (
    <M.Item className={cn(item, className)} {...props}>
      {icon}
      <span className="flex-1">{children}</span>
      {shortcut && <kbd className="font-sans text-xs text-muted">{shortcut}</kbd>}
    </M.Item>
  );
}

export function MenuCheckItem({ children, ...props }: ComponentProps<typeof M.CheckboxItem>) {
  return (
    <M.CheckboxItem className={cn(item, 'pl-8')} onSelect={(e) => e.preventDefault()} {...props}>
      <M.ItemIndicator className="absolute left-2"><Check /></M.ItemIndicator>
      {children}
    </M.CheckboxItem>
  );
}

export function MenuRadioItem({ children, ...props }: ComponentProps<typeof M.RadioItem>) {
  return (
    <M.RadioItem className={cn(item, 'pl-8')} onSelect={(e) => e.preventDefault()} {...props}>
      <M.ItemIndicator className="absolute left-2"><Check /></M.ItemIndicator>
      {children}
    </M.RadioItem>
  );
}

export function MenuSub({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <M.Sub>
      <M.SubTrigger className={item}>{icon}<span className="flex-1">{label}</span><ChevronRight /></M.SubTrigger>
      <M.Portal><M.SubContent sideOffset={6} collisionPadding={8} className={surface}>{children}</M.SubContent></M.Portal>
    </M.Sub>
  );
}

export const MenuSeparator = () => <M.Separator className="mx-2 my-1 h-px bg-line" />;
