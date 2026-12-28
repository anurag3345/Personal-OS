import { repeatUnits, type Repeat } from '@/shared';
import { cn } from '@/lib/utils';
import { useWorkspace } from '@/workspace';
import { Field, Input, Select } from './ui/fields';

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The days of the week as buttons, from the owner's first day. */
export function Weekdays({ chosen, choose }: { chosen: number[]; choose: (days: number[]) => void }) {
  const { preferences: { week_start } } = useWorkspace();
  return (
    <fieldset className="grid grid-cols-7 gap-1.5">
      <legend className="sr-only">On these days</legend>
      {weekdays.map((_, i) => (i + week_start) % 7).map((day) => {
        const on = chosen.includes(day);
        return (
          <button key={day} type="button" aria-pressed={on} aria-label={weekdays[day]} className={cn('h-9 rounded-md text-sm', on ? 'bg-primary text-primary-foreground' : 'bg-muted')} onClick={() => choose(on ? chosen.filter((d) => d !== day) : [...chosen, day].sort())}>
            {weekdays[day]!.slice(0, 2)}
          </button>
        );
      })}
    </fieldset>
  );
}

/** How often a task or an event comes back. */
export function RepeatFields({ repeat, setRepeat }: { repeat: Repeat | null; setRepeat: (repeat: Repeat | null) => void }) {
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Repeat">
          {(props) => (
            <Select {...props} value={repeat?.unit ?? ''} onChange={(event) => {
              const unit = event.target.value as Repeat['unit'] | '';
              setRepeat(unit ? { unit, every: repeat?.every ?? 1, weekdays: [], day: repeat?.day ?? 1, until: repeat?.until ?? null } : null);
            }}>
              <option value="">Never</option>
              {repeatUnits.map((unit) => <option key={unit} value={unit}>By {unit}</option>)}
            </Select>
          )}
        </Field>
        {repeat && (
          <Field label={`Every how many ${repeat.unit}s`}>
            {(props) => <Input type="number" min={1} max={365} {...props} value={repeat.every} onChange={(event) => setRepeat({ ...repeat, every: Math.min(365, Math.max(1, Math.trunc(Number(event.target.value)) || 1)) })} />}
          </Field>
        )}
      </div>
      {repeat?.unit === 'week' && <Weekdays chosen={repeat.weekdays} choose={(days) => setRepeat({ ...repeat, weekdays: days })} />}
      {repeat && (
        <Field label="Repeat until" hint="Leave empty to repeat with no end.">
          {(props) => <Input type="date" {...props} value={repeat.until ?? ''} onChange={(event) => setRepeat({ ...repeat, until: event.target.value || null })} />}
        </Field>
      )}
    </div>
  );
}
