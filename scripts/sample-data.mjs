// Made-up records for the test copy, placed around today.
const DAY = 86_400_000;

export function sampleData(now) {
  const list = [];
  const add = (entity, values, id = crypto.randomUUID()) => {
    list.push({ entity, id, ...values });
    return id;
  };
  // Nepal is 5:45 ahead of UTC all year.
  const today = new Date(now.getTime() + 345 * 60_000).toISOString().slice(0, 10);
  const day = (offset) => new Date(Date.parse(today) + offset * DAY).toISOString().slice(0, 10);
  const at = (offset, hour, minute = 0) => new Date(Date.parse(day(offset)) + (hour * 60 + minute - 345) * 60_000).toISOString();
  const past = (offset, hour) => (at(offset, hour) < now.toISOString() ? at(offset, hour) : now.toISOString());

  // Money
  const account = (name, kind, opening_balance) => add('accounts', { name, kind, currency: 'NPR', opening_balance, archived_at: null });
  const [cash, bank, esewa] = [account('Cash', 'cash', '31000.00'), account('Savings', 'bank', '142000.00'), account('eSewa', 'esewa', '27500.00')];
  const money = (kind, account_id, amount, category, offset, note) => add('transactions', { kind, account_id, amount, category, occurred_on: day(offset), note });
  for (let month = 0; month < 5; month++) {
    money('income', bank, '85000.00', 'salary', -3 - month * 30, 'Salary');
    money('expense', bank, `${21000 + month * 150}.00`, 'bills', -5 - month * 30, 'Rent and electricity');
  }
  const daily = [['food', 'Groceries', 1450], ['transport', 'Ride home', 320], ['food', 'Momo with friends', 780], ['shopping', 'Notebook and pens', 560], ['entertainment', 'Cinema', 900], ['health', 'Pharmacy', 640], ['education', 'Online course', 2400], ['food', 'Tea and snacks', 210]];
  for (let i = 0; i < 44; i++) {
    const [category, note, amount] = daily[i % daily.length];
    if (i % 5 !== 3) money('expense', [cash, esewa, bank][i % 3], `${amount + ((i * 37) % 11) * 25}.00`, category, -i * 2, note);
  }

  // Projects
  const project = (name, category, icon, status, start, due, description, more = {}) => add('projects', { name, category, icon, status, priority: 'medium', start_on: day(start), due_on: due === null ? null : day(due), description, progress: null, completed_at: null, ...more });
  const milestone = (project_id, title, due, completed_at = null) => add('project_milestones', { project_id, title, due_on: day(due), completed_at });
  const client = add('project_categories', { name: 'Client work', color: 'purple' });
  project('Website for Himal Cafe', client, 'store', 'active', -8, 18, 'Menu, opening hours and a map.');
  const trek = project('Trip to Mustang', 'travel', 'plane', 'planning', -5, 70, 'Ten days in spring, with Bikash.');
  milestone(trek, 'Dates agreed', -2, past(-2, 18));
  milestone(trek, 'Permits ready', 40);
  const site = project('Portfolio website', 'work', 'code', 'active', -20, 24, 'A small site with my three best projects.', { priority: 'high' });
  milestone(site, 'Design done', -6, past(-6, 17));
  milestone(site, 'First version online', 10);
  project('Paint the kitchen', 'home', 'home', 'completed', -60, -30, '', { completed_at: past(-31, 16) });
  money('expense', bank, '1850.00', 'subscriptions', -4, 'Domain and hosting');
  Object.assign(list.at(-1), { project_id: site });

  // Goals
  const goal = (title, category, priority, due, checkins, description = '', achieved_at = null) => {
    const id = add('goals', { title, category, priority, due_on: day(due), description, achieved_at });
    for (const [offset, progress, note = ''] of checkins) add('goal_checkins', { goal_id: id, checked_at: past(offset, 8), progress, note });
    return id;
  };
  const run = goal('Run a half marathon', 'fitness', 'high', 96, [[-26, 10], [-20, 18], [-6, 40, '10 km without stopping'], [-5, 42], [-4, 45], [-3, 50], [-2, 52], [-1, 57], [0, 60, 'Easy 5 km']], 'Finish under two and a half hours.');
  const app = goal('Launch my portfolio', 'career', 'high', 24, [[-24, 20], [-18, 45], [-3, 50], [-2, 55], [-1, 62]]);
  goal('Read 24 books', 'learning', 'medium', 199, [[-50, 12], [-30, 20], [-20, 25]]);
  goal('Call home every week', 'personal', 'low', 150, [[-14, 30], [-7, 34], [0, 38]]);
  goal('Learn to cook ten dishes', 'personal', 'medium', -12, [[-60, 40], [-20, 100]], '', at(-20, 19));

  // Habits
  const habit = (title, category, more, done) => {
    const id = add('habits', { title, category, description: '', weekdays: [], per_week: 7, start_on: day(-45), goal_id: null, archived_at: null, ...more });
    for (let i = 0; i < 45; i++) if (done(i, new Date(day(-i)).getUTCDay())) add('habit_logs', { habit_id: id, day: day(-i) });
  };
  habit('Read for 20 minutes', 'learning', {}, (i) => i > 0 && i % 9 !== 8);
  habit('Strength training', 'fitness', { weekdays: [1, 3, 5], goal_id: run }, (i, weekday) => [1, 3, 5].includes(weekday) && i !== 14);
  habit('Cook at home', 'personal', { per_week: 4 }, (i, weekday) => weekday < 5);
  habit('No phone after 10', 'personal', {}, (i) => i % 3 !== 1);

  // Notes
  const note = (title, tags, body, offset, pinned = false) => add('notes', { title, tags, body, pinned, archived_at: null, at: past(-offset, 12) });
  const portfolio = note('Portfolio plan', ['work'], 'The site needs three things: [[Project write-ups]], [[Design ideas]] and a short [[About me]].\n\n- [x] Buy a domain\n- [ ] Pick two projects\n- [ ] Ask for feedback', 0, true);
  note('Project write-ups', ['work', 'writing'], 'Each one answers: what was the problem, what did I do, what changed?\n\nSee [[Writing clearly]].', 1);
  note('Design ideas', ['work', 'design'], 'Dark, quiet, one accent. References in [[Colour and contrast]].', 2);
  note('About me', ['writing'], 'Two sentences. No list of tools. [[Writing clearly]]', 6);
  note('Writing clearly', ['writing', 'reading'], '> Say the thing first.\n\nShort words. One idea in each paragraph. From [[On Writing Well]].', 9);
  note('On Writing Well', ['reading'], 'William Zinsser. Cut every word that does no work.', 20);
  note('Colour and contrast', ['design', 'reading'], 'Text needs a contrast of at least **4.5 to 1**.', 12);
  note('Training plan', ['health'], '| Day | Run |\n|---|---|\n| Tue | 5 km |\n| Thu | Intervals |\n| Sat | Long run |\n\nWatch [[Sleep]] and [[Food before running]].', 3);
  note('Sleep', ['health'], 'Asleep by 11. No screens after 10. Helps with [[Training plan]].', 15);
  note('Food before running', ['health', 'cooking'], 'Banana, or [[Oats]] two hours before.', 16);
  note('Oats', ['cooking'], 'Half a cup, milk, honey, salt.', 40);
  note('Trip to Mustang', ['travel'], 'Permits, warm layers, cash. Budget in [[Money rules]].', 25);
  note('Money rules', ['money'], 'Save first. Wait two days before buying anything over Rs 5,000.', 30);
  Object.assign(list.find((r) => r.id === portfolio), { project_id: site });
  note('Gift ideas', ['personal'], 'Scarf, book, good tea.', 5);

  // Tasks
  let position = 0;
  const task = (title, status, priority, due, more = {}) => add('tasks', {
    title, description: '', status, priority, start_on: null, due_on: due === null ? null : day(due), tags: [], subtasks: [], repeats: null, goal_id: null, note_id: null,
    position: position++, completed_at: null, ...more,
  });
  const steps = (...titles) => titles.map((title, i) => ({ id: crypto.randomUUID(), title, done: i === 0 }));
  task('Renew passport', 'todo', 'urgent', -1, { subtasks: steps('Find old passport', 'Take photos', 'Book a date') });
  task('Pay the internet bill', 'todo', 'high', 0, { tags: ['home'], repeats: { unit: 'month', every: 1, weekdays: [], day: Number(today.slice(8)), until: null } });
  task('Buy running shoes', 'todo', 'medium', 3, { goal_id: run });
  task('Plan the Mustang trip', 'todo', 'low', 12, { tags: ['travel'], project_id: trek });
  const writeup = task('Write the first project page', 'doing', 'high', 2, { goal_id: app, note_id: portfolio, project_id: site, subtasks: steps('Outline', 'Draft', 'Screenshots') });
  task('Fix the bathroom tap', 'doing', 'medium', 1, { tags: ['home'] });
  task('Sort the photos from Pokhara', 'todo', 'low', null, { planned_on: today });
  task('Reply from the landlord', 'waiting', 'low', 5);
  task('Buy a domain', 'done', 'medium', -4, { goal_id: app, note_id: portfolio, project_id: site, completed_at: past(-4, 15) });
  task('Long run, 12 km', 'done', 'high', -2, { goal_id: run, completed_at: past(-2, 9) });
  task('Water the plants', 'done', 'low', 0, { completed_at: past(0, 7) });

  // Finished work from the last weeks, for the reports
  const chores = ['Answer the bank', 'Clean the kitchen', 'Book the bus', 'Send the invoice', 'Call the electrician', 'Return the books', 'Fix the bike', 'Print the photos'];
  for (let i = 5; i < 75; i += 1 + (i % 3)) task(chores[i % chores.length], 'done', ['low', 'medium', 'high'][i % 3], -i - (i % 4 === 0 ? 3 : 0), { completed_at: past(-i, 11) });

  // Journal
  const entry = (offset, title, body, mood, tags = [], important = false) => add('journal_entries', { day: day(offset), title, body, mood, tags, important });
  entry(-1, 'Slow Sunday', 'Tea on the roof, then a long walk around Swayambhu. No screens until noon, and I did not miss them.', 4, ['rest']);
  entry(-3, '', 'Tired. Too many meetings, and I forgot lunch. Go to bed early.', 2, ['work']);
  entry(-6, 'The design is done', '## What went well?\nThe portfolio finally looks like mine. Showed it to Sita and she liked the plain version best.\n\n## What did I learn?\nAsk earlier.', 5, ['work'], true);
  entry(-11, 'First 15 km', 'Ran to Budhanilkantha and back. Legs like stone, but I kept going.', 5, ['running'], true);
  entry(-19, 'Rain all day', 'Read half a book and cooked dal.', 3, ['rest']);

  // Focus
  const focus = (offset, hour, minutes, category, task_id = null) => add('focus_sessions', { started_at: at(offset, hour), seconds: minutes * 60, planned_seconds: minutes * 60, category, task_id });
  for (let i = 1; i <= 12; i++) {
    focus(-i, 10, 50, 'work', i < 4 ? writeup : null);
    if (i % 2) focus(-i, 16, 25, 'learning');
    if (i % 3 === 0) focus(-i, 19, 25, 'creative');
  }
  if (at(0, 8) < now.toISOString()) focus(0, 8, 25, 'learning');

  // Calendar
  const event = (title, offset, from, to, more = {}) => add('events', { title, description: '', location: '', all_day: false, starts_at: at(offset, ...from), ends_at: at(offset, ...to), repeats: null, task_id: null, ...more });
  const weekday = new Date(today).getUTCDay();
  event('Team meeting', -7 - weekday + 1, [10], [10, 45], { location: 'Online', repeats: { unit: 'week', every: 1, weekdays: [1, 3], day: 1, until: null } });
  event('Lunch with Sita', 1, [13], [14], { location: 'Jhamsikhel' });
  event('Work on the project page', 1, [15], [17], { task_id: writeup });
  event('Call with the designer', 1, [16], [16, 30]);
  event('Bikash’s wedding', -24, [11], [20], { location: 'Patan', important: true });
  event('Dentist', 4, [9, 30], [10]);
  event('Morning run', 0, [6, 30], [7, 15]);
  add('events', { title: 'Family visit', description: '', location: 'Pokhara', all_day: true, starts_at: `${day(6)}T00:00:00Z`, ends_at: `${day(8)}T00:00:00Z`, repeats: null, task_id: null });

  // Inbox
  for (const [body, offset] of [['Ask Bikash about the camera lens', 0], ['Podcast: how cities plan water', -1], ['Idea: a map of every tea shop I like', -3]]) {
    add('captures', { body, captured_at: past(offset, 10), archived_at: null });
  }
  return list;
}
