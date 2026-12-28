import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent({ title, description, hideTitle, className, children, ...props }: ComponentProps<typeof DialogPrimitive.Content> & {
  title: string;
  description?: ReactNode;
  hideTitle?: boolean;
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <DialogPrimitive.Content
        className={cn(
          'fixed top-[8vh] left-1/2 z-50 grid max-h-[86vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 gap-4 overflow-y-auto rounded-xl bg-popover p-6 shadow-2xl shadow-black/25 data-[state=open]:animate-in data-[state=open]:zoom-in-98',
          className,
        )}
        {...(description ? {} : { 'aria-describedby': undefined })}
        {...props}
      >
        <div className={cn('grid gap-1.5 pr-8', hideTitle && 'sr-only')}>
          <DialogPrimitive.Title asChild><h2>{title}</h2></DialogPrimitive.Title>
          {description && <DialogPrimitive.Description className="text-muted-foreground">{description}</DialogPrimitive.Description>}
        </div>
        {children}
        {!hideTitle && (
          <DialogPrimitive.Close className="absolute top-5 right-5 rounded-sm p-1 text-muted-foreground hover:text-foreground" aria-label="Close">
            <X className="size-4" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
