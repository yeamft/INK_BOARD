import { Switch as S } from 'radix-ui';

export const Switch = ({ label, checked, onChange }: { label: string; checked: boolean; onChange(checked: boolean): void }) => (
  <S.Root aria-label={label} checked={checked} onCheckedChange={onChange} className="h-5 w-9 shrink-0 rounded-full bg-line transition-colors data-[state=checked]:bg-primary">
    <S.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-[18px]" />
  </S.Root>
);
