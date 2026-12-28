import { categoryColors, projectCategorySchema, type ProjectCategory } from '@/shared';
import { Check, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { save } from '@/data';
import { categoryColorLook } from '@/lib/plans-view';
import { cn, messageOf, plural } from '@/lib/utils';
import { addCategory, useProjects } from '@/records';
import { useWorkspace } from '@/workspace';
import { Button } from './ui/button';
import { Field, Input } from './ui/fields';

type Color = ProjectCategory['color'];

export function ColorChoice({ value, onChange }: { value: Color; onChange: (color: Color) => void }) {
  return (
    <div role="group" aria-label="Category color" className="flex flex-wrap gap-2">
      {categoryColors.map((color) => (
        <button key={color} type="button" aria-label={categoryColorLook[color].name} aria-pressed={value === color} onClick={() => onChange(color)} className="grid size-9 place-items-center rounded-full text-background" style={{ background: categoryColorLook[color].color }}>
          {value === color && <Check className="size-4" />}
        </button>
      ))}
    </div>
  );
}

/** What is wrong with a category name, if anything. */
export const categoryNameError = (name: string) => projectCategorySchema.shape.name.safeParse(name).error?.issues[0]?.message;

function CategoryForm({ existing, done }: { existing?: ProjectCategory; done?: () => void }) {
  const { db } = useWorkspace();
  const categories = useProjects()?.categories;
  const [name, setName] = useState(existing?.name ?? '');
  const [color, setColor] = useState<Color>(existing?.color ?? 'blue');
  const [error, setError] = useState<string>();
  return (
    <form
      noValidate
      className="grid gap-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const wrong = categoryNameError(name) ?? (categories?.some((c) => c.id !== existing?.id && c.name.toLowerCase() === name.trim().toLowerCase()) ? 'You already have this category' : undefined);
        setError(wrong);
        if (wrong) return;
        try {
          if (existing) await save(db, 'project_categories', existing.id, { name, color });
          else await addCategory(db, name, color);
          setName('');
          done?.();
        } catch (failure) {
          toast.error(messageOf(failure));
        }
      }}
    >
      <Field label={existing ? 'Name' : 'New category'} error={error}>
        {(props) => <Input autoComplete="off" autoFocus={Boolean(existing)} placeholder="Such as Client work" {...props} value={name} onChange={(event) => setName(event.target.value)} />}
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ColorChoice value={color} onChange={setColor} />
        <span className="ml-auto flex gap-2">
          {existing && <Button variant="ghost" size="sm" onClick={done}>Cancel</Button>}
          <Button type="submit" size="sm">{existing ? 'Save' : 'Add category'}</Button>
        </span>
      </div>
    </form>
  );
}

/** Adds, renames, recolours and deletes the owner's own project categories. */
export function CategoryManager() {
  const { db } = useWorkspace();
  const data = useProjects();
  const [editing, setEditing] = useState<string>();
  if (!data) return null;

  async function remove(category: ProjectCategory) {
    await save(db, 'project_categories', category.id, { deleted_at: new Date().toISOString() });
    toast.success(`${category.name} deleted`, { action: { label: 'Undo', onClick: () => void save(db, 'project_categories', category.id, { deleted_at: null }) } });
  }

  return (
    <div className="grid gap-5">
      {data.categories.length > 0 && (
        <ul className="divide-y">
          {data.categories.map((category) => {
            const used = data.projects.filter((p) => p.category === category.id).length;
            return (
              <li key={category.id} className="py-2.5">
                {editing === category.id ? <CategoryForm existing={category} done={() => setEditing(undefined)} /> : (
                  <div className="flex items-center gap-3">
                    <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: categoryColorLook[category.color]?.color }} />
                    <span className="min-w-0 flex-1 break-words">{category.name}<span className="block text-sm text-muted-foreground">{plural(used, 'project')}</span></span>
                    <Button variant="ghost" size="icon" aria-label={`Edit ${category.name}`} onClick={() => setEditing(category.id)}><Pencil /></Button>
                    <Button variant="ghost" size="icon" aria-label={`Delete ${category.name}`} onClick={() => void remove(category).catch((error) => toast.error(messageOf(error)))}><Trash2 /></Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <CategoryForm />
    </div>
  );
}

/** Buttons that show one category at a time. */
export function CategoryFilter({ options, value, onChange }: { options: { id: string; name: string; color: string }[]; value: string; onChange: (id: string) => void }) {
  return [{ id: 'all', name: 'All', color: '' }, ...options].map(({ id, name, color }) => (
    <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className={cn('inline-flex max-w-full items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium', value === id ? 'border-foreground bg-foreground text-background' : 'bg-card text-muted-foreground hover:text-foreground')}>
      {color && <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color }} />}
      <span className="truncate">{name}</span>
    </button>
  ));
}
