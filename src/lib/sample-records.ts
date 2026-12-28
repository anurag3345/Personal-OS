import { addDays, type Entity, type EntityRecord } from '@/shared';

type Values<E extends Entity> = Omit<EntityRecord<E>, 'id' | 'rev' | 'created_at' | 'updated_at' | 'deleted_at'>;

/** Made-up records around today, so a preview of a widget has something to show. They never leave this device. */
export function sampleRecords(now: Date, today: string, currency: string) {
  const list: { entity: Entity; record: EntityRecord }[] = [];
  const day = (offset: number) => addDays(today, offset);
  const at = (offset: number, hours = 0) => new Date(now.getTime() + offset * 86_400_000 + hours * 3_600_000).toISOString();
  const add = <E extends Entity>(entity: E, values: Values<E>, saved = at(-1)) => {
    const id = `sample-${list.length}`;
    list.push({ entity, record: { ...values, id, rev: 0, created_at: saved, updated_at: saved, deleted_at: null } as unknown as EntityRecord });
    return id;
  };

  const account = (name: string, kind: Values<'accounts'>['kind'], opening_balance: string) => add('accounts', { name, kind, currency, opening_balance, archived_at: null });
  const bank = account('Savings', 'bank', '96000.00');
  const cash = account('Cash', 'cash', '18500.00');
  const wallet = account('Wallet', 'wallet', '21400.00');
  const money = (kind: 'income' | 'expense', account_id: string, amount: number, category: string, offset: number, note: string) =>
    add('transactions', { kind, account_id, amount: `${amount}.00`, category, occurred_on: day(offset), note, project_id: null });
  money('income', bank, 85000, 'salary', -6, 'Salary');
  const spent = [['food', 'Groceries', 1450], ['transport', 'Ride home', 620], ['food', 'Lunch with friends', 980], ['shopping', 'Notebook', 760], ['health', 'Pharmacy', 540], ['entertainment', 'Cinema', 1200], ['bills', 'Internet', 1600]] as const;
  for (let i = 0; i < 22; i++) {
    const [category, note, amount] = spent[i % spent.length]!;
    money('expense', [cash, wallet, bank][i % 3]!, amount + ((i * 7) % 5) * 90, category, -Math.floor(i * 1.35), note);
  }

  const goal = (title: string, category: Values<'goals'>['category'], due: number, progress: number) => {
    const goal_id = add('goals', { title, category, description: '', priority: 'medium', due_on: day(due), achieved_at: null, project_id: null });
    for (const back of [2, 1, 0]) add('goal_checkins', { goal_id, checked_at: at(-back), progress: progress - back * 4, note: '' });
  };
  goal('Launch my portfolio', 'career', 24, 62);
  goal('Run a half marathon', 'fitness', 96, 45);
  goal('Read 24 books', 'learning', 150, 30);

  const project = (name: string, category: string, icon: Values<'projects'>['icon'], due: number, progress: number) =>
    add('projects', { name, category, icon, description: '', status: 'active', priority: 'medium', start_on: day(-10), due_on: day(due), progress, completed_at: null });
  project('New website', 'work', 'code', 18, 55);
  project('Trip to the hills', 'travel', 'plane', 40, 25);

  const habit = (title: string, category: Values<'habits'>['category'], doneToday: boolean) => {
    const habit_id = add('habits', { title, category, description: '', weekdays: [], per_week: 7, start_on: day(-20), goal_id: null, archived_at: null });
    for (let back = doneToday ? 0 : 1; back < 9; back++) add('habit_logs', { habit_id, day: day(-back) });
  };
  habit('Read for 20 minutes', 'learning', true);
  habit('Morning walk', 'fitness', true);
  habit('No phone after 10', 'personal', false);

  const task = (title: string, priority: Values<'tasks'>['priority'], due: number, done = false) =>
    add('tasks', {
      title, priority, description: '', status: done ? 'done' : 'todo', start_on: null, due_on: day(due), tags: [], subtasks: [], repeats: null, goal_id: null, note_id: null,
      position: list.length, completed_at: done ? at(due) : null, project_id: null, planned_on: null,
    });
  task('Pay the internet bill', 'high', 0);
  task('Book the dentist', 'medium', 0);
  task('Buy running shoes', 'medium', 3);
  task('Write the first page', 'low', 6);
  for (const [i, title] of ['Water the plants', 'Send the invoice', 'Clean the desk', 'Call the bank', 'Fix the bike'].entries()) task(title, 'medium', -i, true);

  const event = (title: string, offset: number, hour: number) =>
    // Hours in UTC. A preview only needs them on the right day.
    add('events', { title, description: '', location: '', all_day: false, starts_at: `${day(offset)}T0${hour}:15:00.000Z`, ends_at: `${day(offset)}T0${hour + 1}:15:00.000Z`, repeats: null, task_id: null, project_id: null, important: false });
  event('Lunch with a friend', 1, 7);
  event('Team meeting', 2, 4);
  event('Dentist', 4, 5);

  const note = (title: string, body: string) => add('notes', { title, body, tags: [], pinned: false, archived_at: null, project_id: null });
  note('Website plan', 'Start with [[Design ideas]].');
  note('Design ideas', 'Quiet and warm.');
  note('Packing list', 'Warm layers, cash.');

  for (const [i, body] of ['Ask about the camera lens', 'Podcast: how cities plan water', 'Idea: a map of tea shops'].entries()) add('captures', { body, captured_at: at(-i, -1), archived_at: null }, at(-i, -1));
  add('captures', { body: 'Gift idea: a scarf', captured_at: at(-3), archived_at: at(-2) }, at(-3));

  const focus = (offset: number, minutes: number, category: Values<'focus_sessions'>['category']) =>
    add('focus_sessions', { started_at: at(offset, -1), seconds: minutes * 60, planned_seconds: minutes * 60, category, task_id: null });
  for (let i = 0; i < 9; i++) focus(-i, i % 2 ? 50 : 25, i % 3 ? 'work' : 'learning');
  return list;
}
