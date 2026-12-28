import { RadioGroup } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** A small set of choices where exactly one is on. */
export function Segmented<T extends string>({ label, value, onChange, options, className }: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode }[];
  className?: string;
}) {
  return (
    <RadioGroup.Root aria-label={label} value={value} onValueChange={(next) => onChange(next as T)} orientation="horizontal" className={cn('inline-flex w-fit rounded-control bg-card p-1', className)}>
      {options.map((option) => (
        <RadioGroup.Item
          key={option.value}
          value={option.value}
          className="flex-1 rounded-control px-4 py-2 text-sm whitespace-nowrap font-medium text-muted-foreground hover:text-foreground data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
        >
          {option.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
