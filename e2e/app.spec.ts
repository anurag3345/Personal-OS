import { expect, test, type Browser, type Page } from '@playwright/test';
import { APP_URL, OWNER } from './settings.ts';

async function signIn(page: Page, password = OWNER.password) {
  await page.goto('/');
  await page.getByLabel('Email').fill(OWNER.email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** A separate browser profile: its own cookies, storage and service worker. */
async function newDevice(browser: Browser, options = {}) {
  const context = await browser.newContext({ baseURL: APP_URL, timezoneId: 'America/New_York', ...options });
  const page = await context.newPage();
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  // Shows the sync state on a phone too.
  await page.goto('/settings/sync');
  await synced(page);
  await page.goto('/inbox');
  return { context, page };
}

const synced = (page: Page) => expect(page.getByText('Synced', { exact: true }).filter({ visible: true }).first()).toBeVisible();
const item = (page: Page, text: string) => page.getByRole('listitem').filter({ hasText: text });

async function capture(page: Page, text: string) {
  await page.getByRole('textbox', { name: 'Capture' }).fill(text);
  await page.getByRole('button', { name: 'Save to Inbox' }).click();
  await expect(item(page, text)).toBeVisible();
}

async function edit(page: Page, from: string, to: string) {
  await item(page, from).hover();
  await item(page, from).getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Edit capture').fill(to);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(item(page, to)).toBeVisible();
}

/** Syncs and waits for the server's answer, so the next step can rely on it. */
async function syncNow(page: Page) {
  // The shortcut works once the page has drawn.
  await expect(page.locator('main h1').first()).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  const answered = page.waitForResponse(/api\/sync\/pull/);
  await page.getByRole('option', { name: 'Sync now' }).click();
  await answered;
  await synced(page);
}

test('the first start asks for an account', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  await page.getByLabel('Your name').fill(OWNER.name);
  await page.getByLabel('Email').fill(OWNER.email);
  await page.getByLabel('Password', { exact: true }).fill('too short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Use at least 12 characters')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(OWNER.password);
  await page.getByLabel('Repeat password').fill('something else');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('The passwords don’t match')).toBeVisible();
  await page.getByLabel('Repeat password').fill(OWNER.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await synced(page);

  const signUp = (email: string, origin: string) => request.post('/api/auth/sign-up/email', { data: { ...OWNER, email }, headers: { origin } });
  expect((await signUp(OWNER.email, APP_URL)).status()).toBe(422);
  expect((await signUp('x@example.com', 'https://example.com')).status()).toBe(403);
});

test('two accounts on one computer never see each other’s records', async ({ browser }) => {
  const { context, page } = await newDevice(browser);
  await capture(page, 'only for the owner');
  await syncNow(page);
  await page.goto('/focus');
  await page.getByRole('button', { name: /^start/i }).first().click();
  const mine = await page.evaluate(() => JSON.parse(localStorage.getItem('pos-user')!).id as string);
  const other = await context.newPage();
  await other.goto('/inbox');
  await expect(item(other, 'only for the owner')).toBeVisible();

  await page.goto('/settings/account');
  await page.getByRole('button', { name: 'Sign out', exact: true }).last().click();
  // The other tab follows, because the login is shared.
  await expect(other.getByRole('heading', { name: 'Sign in to Personal OS' })).toBeVisible();
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Your name').fill('Second');
  await page.getByLabel('Email').fill('second@example.com');
  await page.getByLabel('Password', { exact: true }).fill('a second long password');
  await page.getByLabel('Repeat password').fill('a second long password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await synced(page);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pos-focus') ?? 'null'))).toBeNull();
  await page.goto('/inbox');
  await expect(page.getByRole('textbox', { name: 'Capture' })).toBeVisible();
  await expect(item(page, 'only for the owner')).toHaveCount(0);
  await capture(page, 'only for the second');
  await syncNow(page);
  // Nor by asking the server for the first account by its id.
  const pull = (owner: string) => page.request.post('/api/sync/pull', { data: { owner, cursor: 0, limit: 500 }, headers: { origin: APP_URL } });
  expect((await pull(mine)).status()).toBe(401);
  const second = await page.evaluate(() => JSON.parse(localStorage.getItem('pos-user')!).id as string);
  const answer = await (await pull(second)).text();
  expect(answer).toContain('only for the second');
  expect(answer).not.toContain('only for the owner');
  await context.close();

  const first = await newDevice(browser);
  await expect(item(first.page, 'only for the owner')).toBeVisible();
  await expect(item(first.page, 'only for the second')).toHaveCount(0);
  await first.context.close();
});

test('only the right password gets in, and requests need a login', async ({ page, request }) => {
  await signIn(page, 'not the password');
  await expect(page.getByText(/invalid email or password/i)).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(OWNER.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await synced(page);
  await page.reload();
  await synced(page);

  const data = { owner: crypto.randomUUID(), cursor: 0, limit: 10 };
  expect((await request.post('/api/sync/pull', { data, headers: { origin: APP_URL } })).status()).toBe(401);
  expect((await request.get('/api/sync/history')).status()).toBe(401);
});

test('shows the date in Kathmandu, whatever the browser says', async ({ page }) => {
  await page.clock.setFixedTime('2026-12-27T19:00:00Z');
  await signIn(page);
  await expect(page.getByText('Monday, 28 December').filter({ visible: true })).toBeVisible();
});

test('work done offline survives a reload and reaches the other device', async ({ browser }) => {
  const phone = await newDevice(browser);
  const mac = await newDevice(browser);
  const text = `offline ${Date.now()}`;

  await phone.page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await synced(phone.page);
  await phone.context.setOffline(true);
  await phone.page.reload();
  await capture(phone.page, text);
  await expect(phone.page.getByText('Offline', { exact: true }).first()).toBeVisible();
  await phone.page.reload();
  await expect(item(phone.page, text)).toBeVisible();

  await phone.context.setOffline(false);
  await synced(phone.page);
  await syncNow(mac.page);
  await expect(item(mac.page, text)).toHaveCount(1);

  await item(mac.page, text).hover();
  await item(mac.page, text).getByRole('button', { name: 'Delete' }).click();
  await expect(item(mac.page, text)).toHaveCount(0);
  await syncNow(mac.page);
  await syncNow(phone.page);
  await expect(item(phone.page, text)).toHaveCount(0);
  await phone.context.close();
  await mac.context.close();
});

test('when both devices edit the same thing, the newest wins and the other is kept', async ({ browser }) => {
  const phone = await newDevice(browser);
  const mac = await newDevice(browser);
  const id = Date.now();
  await capture(phone.page, `plan ${id}`);
  await syncNow(phone.page);
  await syncNow(mac.page);

  await phone.context.setOffline(true);
  await edit(phone.page, `plan ${id}`, `Friday ${id}`);
  await edit(mac.page, `plan ${id}`, `Monday ${id}`);
  await syncNow(mac.page);
  await phone.context.setOffline(false);
  await synced(phone.page);

  await expect(item(phone.page, `Monday ${id}`)).toBeVisible();
  await phone.page.goto('/settings/sync');
  await expect(phone.page.getByText(`Friday ${id}`)).toBeVisible();
  await phone.context.close();
  await mac.context.close();
});

async function addExpense(page: Page, amount: string, note: string) {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Amount').fill(amount);
  await dialog.getByLabel('Account').selectOption({ label: 'Pocket' });
  await dialog.getByLabel('Note').fill(note);
  await dialog.getByRole('button', { name: 'Add expense' }).click();
  await expect(dialog).toHaveCount(0);
}
async function editAmount(page: Page, note: string, amount: string) {
  await page.getByRole('button', { name: new RegExp(note) }).click();
  await page.getByRole('dialog').getByLabel('Amount').fill(amount);
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('money reaches the other device, and two different edits wait for the owner', async ({ browser }) => {
  const phone = await newDevice(browser);
  const mac = await newDevice(browser);
  await mac.page.goto('/finance');
  await mac.page.getByRole('button', { name: 'Add account' }).click();
  await mac.page.getByLabel('Name').fill('Pocket');
  await mac.page.getByLabel('Opening balance').fill('1,000.50');
  await mac.page.getByRole('dialog').getByRole('button', { name: 'Add account' }).click();
  await addExpense(mac.page, '250.25', 'Momo lunch');
  const balance = (page: Page) => page.getByRole('region', { name: 'Total balance' });
  await expect(balance(mac.page)).toContainText('Rs 750.25');
  await syncNow(mac.page);
  await syncNow(phone.page);
  await phone.page.goto('/finance');
  await expect(balance(phone.page)).toContainText('Rs 750.25');

  await phone.context.setOffline(true);
  await editAmount(phone.page, 'Momo lunch', '300');
  await expect(balance(phone.page)).toContainText('Rs 700.50');
  await editAmount(mac.page, 'Momo lunch', '200');
  await syncNow(mac.page);
  await phone.context.setOffline(false);
  await synced(phone.page);

  // Nothing is decided by itself: the first value stays, although the other is not lost.
  await expect(balance(phone.page)).toContainText('Rs 800.50');
  await phone.page.getByRole('alert').getByRole('link', { name: 'Review' }).click();
  await phone.page.getByRole('listitem').filter({ hasText: '300' }).getByRole('button', { name: 'Use the other version' }).click();
  await expect(phone.page.getByRole('alert').getByRole('link', { name: 'Review' })).toHaveCount(0);
  await phone.page.goto('/finance');
  await expect(balance(phone.page)).toContainText('Rs 700.50');
  await syncNow(phone.page);
  await syncNow(mac.page);
  await expect(balance(mac.page)).toContainText('Rs 700.50');
  await phone.context.close();
  await mac.context.close();
});

test('settings follow the owner to another device', async ({ browser }) => {
  const first = await newDevice(browser);
  await first.page.goto('/settings/appearance');
  await first.page.getByRole('radio', { name: 'Dark' }).click();
  await first.page.getByRole('button', { name: 'Pine' }).click();
  await expect(first.page.getByRole('button', { name: 'Pine' })).toHaveAttribute('aria-pressed', 'true');
  await first.page.getByRole('button', { name: 'Danphe' }).click();
  await expect(first.page.getByRole('button', { name: 'Danphe' })).toHaveAttribute('aria-pressed', 'true');
  // The browser tab shows the same logo in the colors of the theme.
  const icon = first.page.locator('link[rel="icon"]').first();
  await expect(icon).toHaveAttribute('href', /^data:image\/svg\+xml/);
  const pine = await icon.getAttribute('href');
  await first.page.getByRole('button', { name: 'Lapis' }).click();
  await expect(icon).not.toHaveAttribute('href', pine!);
  await first.page.getByRole('button', { name: 'Pine' }).click();
  await expect(icon).toHaveAttribute('href', pine!);
  await first.page.goto('/settings/overview');
  await first.page.getByRole('switch', { name: 'Show This week' }).click();
  await expect(first.page.getByRole('switch', { name: 'Show This week' })).not.toBeChecked();
  // Only what is shown has a place in the order.
  await expect(first.page.getByRole('button', { name: 'Move This week earlier' })).toHaveCount(0);
  await expect(first.page.getByRole('button', { name: 'Move Welcome earlier' })).toBeDisabled();
  await first.page.getByRole('button', { name: 'Move Focus earlier' }).click();
  await expect(first.page.getByRole('listitem').filter({ has: first.page.getByRole('switch') }).nth(1)).toContainText('Focus');
  // The previews are made-up and never reach the owner's records.
  await expect(first.page.getByText('Pay the internet bill').first()).toBeVisible();
  await syncNow(first.page);

  const second = await newDevice(browser);
  await expect(second.page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(second.page.locator('html')).toHaveAttribute('data-accent', 'pine');
  await expect(second.page.locator('link[rel="icon"]').first()).toHaveAttribute('href', pine!);
  await expect(second.page.getByRole('region', { name: 'This week' })).toHaveCount(0);

  await second.page.goto('/settings/overview');
  await second.page.getByRole('switch', { name: 'Show This week' }).click();
  await expect(second.page.getByRole('switch', { name: 'Show This week' })).toBeChecked();
  await second.page.goto('/settings/appearance');
  await second.page.getByRole('radio', { name: 'Match system' }).click();
  await expect(second.page.getByRole('radio', { name: 'Match system' })).toBeChecked();
  await syncNow(second.page);
  await first.context.close();
  await second.context.close();
});

test('changing the password signs out other devices without losing their work', async ({ browser }) => {
  const here = await newDevice(browser);
  const there = await newDevice(browser);
  const changed = `${OWNER.password} 2`;
  const change = async (current: string, next: string) => {
    await here.page.goto('/settings/account');
    await here.page.getByLabel('Current password').fill(current);
    await here.page.getByLabel('New password', { exact: true }).fill(next);
    await here.page.getByLabel('Repeat new password').fill(next);
    await here.page.getByRole('button', { name: 'Change password' }).click();
    await expect(here.page.getByText('Password changed')).toBeVisible();
  };
  await change(OWNER.password, changed);

  await there.page.reload();
  await expect(there.page.getByText('You were signed out')).toBeVisible();
  const text = `kept ${Date.now()}`;
  await capture(there.page, text);
  await there.page.getByRole('alert').getByRole('button', { name: 'Sign in' }).click();
  await expect(there.page.getByLabel('Email')).toHaveValue(OWNER.email);
  await there.page.getByLabel('Password', { exact: true }).fill(changed);
  await there.page.getByRole('button', { name: 'Sign in' }).click();
  await synced(there.page);
  await expect(item(there.page, text)).toBeVisible();

  await change(changed, OWNER.password);
  await here.context.close();
  await there.context.close();
});

test('data from before there was an account moves into the account', async ({ browser }) => {
  const { context, page } = await newDevice(browser);
  const text = `from before ${Date.now()}`;
  await page.evaluate(async (body) => {
    // The state the app leaves behind when it is used without a database.
    localStorage.setItem('pos-local', '1');
    const open = (name: string, upgrade?: (db: IDBDatabase) => void) =>
      new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name, 10);
        request.onupgradeneeded = () => upgrade?.(request.result);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const db = await open('personal-os:00000000-0000-4000-8000-000000000000', (created) => {
      created.createObjectStore('captures', { keyPath: 'id' }).createIndex('captured_at', 'captured_at');
      for (const name of ['preferences', 'devices']) created.createObjectStore(name, { keyPath: 'id' });
      created.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true }).createIndex('record_id', 'record_id');
      created.createObjectStore('meta', { keyPath: 'key' });
    });
    const now = new Date().toISOString();
    const write = db.transaction('captures', 'readwrite');
    write.objectStore('captures').add({ id: crypto.randomUUID(), rev: 0, body, captured_at: now, created_at: now, updated_at: now, deleted_at: null, archived_at: null });
    await new Promise((resolve) => (write.oncomplete = resolve));
    db.close();
  }, text);
  await page.reload();
  await expect(item(page, text)).toHaveCount(1);
  await page.reload();
  await expect(item(page, text)).toHaveCount(1);
  await context.close();
});

test('signing out removes the data from the browser', async ({ browser }) => {
  const { context, page } = await newDevice(browser);
  await capture(page, 'private');
  await page.goto('/settings/account');
  await page.getByRole('button', { name: 'Sign out', exact: true }).last().click();
  await expect(page.getByRole('heading', { name: 'Sign in to Personal OS' })).toBeVisible();
  expect(await page.evaluate(async () => (await indexedDB.databases()).filter((d) => d.name?.startsWith('personal-os')))).toEqual([]);
  await context.close();
});

test('works on a phone screen', async ({ browser }) => {
  const { context, page } = await newDevice(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  for (const kind of ['Task', 'Project', 'Capture']) {
    await page.getByRole('dialog').getByRole('radio', { name: kind }).click();
    expect(await page.getByRole('dialog').evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);
  }
  await page.getByRole('dialog').getByRole('textbox').fill('from the phone');
  await page.getByRole('dialog').getByRole('button', { name: 'Save to Inbox' }).click();
  await expect(item(page, 'from the phone').first()).toBeVisible();
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  for (const path of ['/', '/inbox', '/tasks', '/calendar', '/calendar?view=week', '/calendar?view=agenda', '/mind-space', '/goals', '/habits', '/my-day', '/projects', '/journal', '/journal?view=timeline', `/journal/${crypto.randomUUID()}?day=2026-12-28`, '/reports', '/reports?view=habits', '/reports?view=projects', '/reports?view=money', '/focus', '/finance/home', '/finance/categories', '/finance/monthly', '/finance/transactions', '/settings/region', '/settings/sync']) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  await context.close();
});

test('tasks move across the board, repeat, and reach the other device', async ({ browser }) => {
  const { context, page } = await newDevice(browser);
  const other = await newDevice(browser);
  const name = `Pay rent ${Date.now()}`;
  await page.goto('/tasks');
  await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible();
  // Every column is there before the first task, and a new task starts in the column it was added to.
  for (const [title, status] of [['To Do', 'todo'], ['In Progress', 'doing'], ['Done', 'done']] as const) {
    await page.getByRole('button', { name: `Add task to ${title}` }).click();
    await expect(page.getByRole('dialog').getByLabel('Status')).toHaveValue(status);
    await page.keyboard.press('Escape');
  }
  await page.keyboard.press('t');
  await expect(page.getByRole('dialog').getByLabel('Status')).toHaveValue('todo');
  const form = page.getByRole('dialog');
  await form.getByLabel('Task', { exact: true }).fill(name);
  await form.getByLabel('Due date').fill('2026-01-31');
  await form.getByLabel('Repeat', { exact: true }).selectOption('month');
  await form.getByRole('button', { name: 'Add task' }).click();
  const column = (title: string) => page.getByRole('region', { name: title });
  await expect(column('To Do').getByText(name)).toBeVisible();
  await expect(column('To Do').getByText(/Overdue/).first()).toBeVisible();

  await column('To Do').getByRole('listitem').filter({ hasText: name }).dragTo(column('In Progress'));
  await expect(column('In Progress').getByText(name)).toBeVisible();
  await page.getByRole('button', { name: `Complete ${name}` }).click();
  await expect(column('Done').getByText(name)).toBeVisible();
  // The next one is waiting.
  await expect(column('To Do').getByText(name)).toBeVisible();

  await syncNow(page);
  await syncNow(other.page);
  await other.page.goto('/tasks');
  await expect(other.page.getByRole('region', { name: 'Done' }).getByText(name)).toBeVisible();
  await context.close();
  await other.context.close();
});

test('notes link to each other, show in the graph, and turn into tasks', async ({ browser }) => {
  const { context, page } = await newDevice(browser);
  await page.goto('/mind-space');
  await page.getByRole('button', { name: 'New note' }).first().click();
  await page.getByLabel('Title').fill('Trip plan');
  await page.getByLabel('Note', { exact: true }).fill('Pack using [[Packing');
  await page.getByRole('button', { name: 'Packing (new note)' }).click();
  await expect(page.getByLabel('Note', { exact: true })).toHaveValue('Pack using [[Packing]]');
  await page.getByLabel('Note', { exact: true }).blur();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Read' }).click();
  await page.getByRole('link', { name: 'Packing' }).click();
  await expect(page.getByRole('heading', { name: 'Packing', level: 1 }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Trip plan' })).toBeVisible();
  await page.getByLabel('New task from this note').fill('Buy a bag');
  await page.getByRole('button', { name: 'Add', exact: true }).last().click();
  await expect(page.getByText('Buy a bag', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'All notes' }).click();
  await expect(page.getByRole('group', { name: 'Graph of 2 notes and 1 link' })).toBeVisible();
  await expect(page.getByText('Referenced in 1 note')).toBeVisible();
  await expect(page.getByText('1 open task')).toBeVisible();
  await context.close();
});

test('notes are deleted from the list or the graph, restored, and deleted forever on every device', async ({ browser }) => {
  const here = await newDevice(browser);
  const { page } = here;
  for (const title of ['Keep me', 'Gone one', 'Gone two']) {
    await page.goto('/mind-space');
    await page.getByRole('button', { name: 'New note' }).first().click();
    await page.getByLabel('Title').fill(title);
    await page.getByLabel('Title').blur();
    await expect(page.getByRole('heading', { name: title, level: 1 }).first()).toBeVisible();
  }
  await syncNow(page);
  const there = await newDevice(browser);
  await there.page.goto('/mind-space?view=list');
  await expect(item(there.page, 'Gone one')).toBeVisible();

  await page.goto('/mind-space');
  await page.getByRole('button', { name: 'Keep me', exact: true }).first().click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  // Leaving the page at once would stop it from being saved.
  await expect(page.getByRole('button', { name: 'Keep me', exact: true }).first()).toBeVisible();
  await page.goto('/mind-space?view=list');
  await expect(item(page, 'Keep me')).toBeVisible();
  await page.getByRole('button', { name: 'Delete Gone one', exact: true }).click();
  await page.getByRole('button', { name: 'Delete Gone two', exact: true }).click();
  await page.getByRole('button', { name: 'Delete Keep me', exact: true }).click();
  await page.getByRole('radio', { name: 'Trash' }).click();
  await page.getByRole('button', { name: 'Restore Keep me' }).click();
  await expect(item(page, 'Keep me')).toHaveCount(0);

  await page.getByRole('button', { name: 'Delete Gone one forever' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(item(page, 'Gone one')).toBeVisible();
  await page.getByRole('button', { name: 'Delete Gone one forever' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete forever' }).click();
  await expect(item(page, 'Gone one')).toHaveCount(0);
  await page.getByRole('button', { name: 'Empty trash' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete forever' }).click();
  await expect(page.getByText('Trash is empty')).toBeVisible();
  await syncNow(page);

  await syncNow(there.page);
  await expect(item(there.page, 'Keep me')).toBeVisible();
  await expect(item(there.page, 'Gone one')).toHaveCount(0);
  await there.page.getByRole('radio', { name: 'Trash' }).click();
  await expect(there.page.getByText('Trash is empty')).toBeVisible();
  await page.reload();
  await synced(page);
  await expect(item(page, 'Keep me')).toBeVisible();
  await expect(item(page, 'Gone two')).toHaveCount(0);
  await here.context.close();
  await there.context.close();
});

test('a project gathers its tasks, milestones, notes and expenses, and reaches the calendar and the other device', async ({ browser }) => {
  const { context, page } = await newDevice(browser);
  const dialog = page.getByRole('dialog');
  const area = (name: string) => page.getByRole('region', { name, exact: true });
  await page.goto('/projects');
  await page.getByRole('button', { name: 'New project' }).first().click();
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect(dialog.getByText('Name this project')).toBeVisible();
  await dialog.getByLabel('Project name').fill('Garden');
  await dialog.getByLabel('Start date').fill('2026-12-10');
  await dialog.getByLabel('Deadline').fill('2026-12-01');
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect(dialog.getByText('The deadline is before the start')).toBeVisible();
  await dialog.getByLabel('Deadline').fill('2026-12-31');
  await dialog.getByRole('button', { name: 'Plane' }).click();
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Garden', level: 1 })).toBeVisible();

  for (const title of ['Buy seeds', 'Dig']) {
    await area('Tasks').getByLabel('New task').fill(title);
    await area('Tasks').getByRole('button', { name: 'Add task' }).click();
    await expect(area('Tasks').getByText(title)).toBeVisible();
  }
  await area('Timeline').getByLabel('New milestone').fill('First flowers');
  await area('Timeline').getByLabel('Milestone date').fill('2026-12-30');
  await area('Timeline').getByRole('button', { name: 'Add milestone' }).click();
  await area('Tasks').getByRole('button', { name: 'Complete Buy seeds' }).click();
  await expect(area('Summary').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '33');
  await area('Timeline').getByRole('button', { name: 'Reach First flowers' }).click();
  await expect(area('Summary').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '67');
  await expect(area('Finished').getByRole('listitem')).toHaveCount(2);

  // The forms start in the project, and forget it afterwards.
  await area('Money').getByRole('button', { name: 'Add expense' }).click();
  await expect(dialog.getByLabel('Project')).toHaveValue(/.+/);
  await dialog.getByLabel('Amount').fill('450');
  await dialog.getByLabel('Account').selectOption({ label: 'Pocket' });
  await dialog.getByRole('button', { name: 'Add expense' }).click();
  await expect(area('Money')).toContainText('Rs 450 spent');
  await page.keyboard.press('t');
  await expect(dialog.getByLabel('Project')).toHaveValue('');
  await page.keyboard.press('Escape');
  await area('Notes').getByRole('button', { name: 'New note' }).click();
  await page.getByLabel('Title').fill('Which plants');
  await page.getByLabel('Title').blur();
  await expect(page.getByLabel('Project')).toHaveValue(/.+/);
  await syncNow(page);

  await page.goto('/calendar?view=agenda&day=2026-12-28');
  await expect(page.getByRole('button', { name: /First flowers/ })).toContainText('Milestone of Garden');
  await page.getByRole('button', { name: /^Garden/ }).click();
  await expect(area('Notes').getByRole('link', { name: /Which plants/ })).toBeVisible();

  const other = await newDevice(browser);
  await other.page.goto('/projects');
  await other.page.getByRole('link', { name: 'Garden' }).click();
  await expect(other.page.getByRole('region', { name: 'Money', exact: true })).toContainText('Rs 450 spent');
  await other.page.getByRole('combobox', { name: 'Status' }).selectOption('completed');
  await syncNow(other.page);
  await syncNow(page);
  await expect(area('Summary').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  await page.getByRole('button', { name: 'Edit project' }).click();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Start your first project')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('radio', { name: 'Completed' }).click();
  await expect(page.getByRole('link', { name: 'Garden' })).toBeVisible();
  await context.close();
  await other.context.close();
});

test('a project can have a category of your own, which is renamed, filtered by and deleted', async ({ browser }) => {
  const { context, page } = await newDevice(browser);
  const other = await newDevice(browser);
  await page.goto('/projects');
  await page.getByRole('button', { name: /New project|Create project/ }).first().click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Project name').fill('Cafe website');
  await form.getByLabel('Category', { exact: true }).selectOption({ label: '+ New category' });
  await form.getByRole('button', { name: 'Create project' }).click();
  await expect(form.getByText('Name this category')).toBeVisible();
  await form.getByLabel('Name of the new category').fill('Client 1');
  await form.getByRole('button', { name: 'Purple' }).click();
  await form.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByText('Client 1 project').first()).toBeVisible();
  // It is in the list of the next project too.
  await page.getByRole('button', { name: 'Edit project' }).click();
  await expect(form.getByLabel('Category', { exact: true }).locator('option:checked')).toHaveText('Client 1');
  await page.keyboard.press('Escape');

  await page.goto('/projects');
  await page.getByRole('button', { name: 'Edit categories' }).click();
  await form.getByLabel('New category').fill('client 1');
  await form.getByRole('button', { name: 'Add category' }).click();
  await expect(form.getByText('You already have this category')).toBeVisible();
  await form.getByLabel('New category').fill('Wedding');
  await form.getByRole('button', { name: 'Add category' }).click();
  await expect(form.getByRole('button', { name: 'Edit Wedding' })).toBeVisible();
  await form.getByRole('button', { name: 'Edit Client 1' }).click();
  await form.getByLabel('Name', { exact: true }).fill('Clients');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByRole('button', { name: 'Edit Clients' })).toBeVisible();
  await page.keyboard.press('Escape');
  const filter = page.getByRole('group', { name: 'Category' });
  await page.goto('/projects');
  await expect(page.getByRole('link', { name: 'Cafe website' })).toBeVisible();
  await syncNow(page);

  await other.page.goto('/projects');
  await syncNow(other.page);
  await expect(item(other.page, 'Cafe website').getByText('Clients')).toBeVisible();
  // The other tests may have added projects, and the filter only shows when there is something to choose.
  if (await filter.getByRole('button', { name: 'Clients' }).count()) {
    await filter.getByRole('button', { name: 'Clients' }).click();
    await expect(page.getByRole('link', { name: 'Cafe website' })).toBeVisible();
    await expect(page.locator('article')).toHaveCount(1);
  }
  await page.getByRole('button', { name: 'Edit categories' }).click();
  await form.getByRole('button', { name: 'Delete Clients' }).click();
  await expect(form.getByRole('button', { name: 'Edit Clients' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(item(page, 'Cafe website').getByText('Other')).toBeVisible();
  await context.close();
  await other.context.close();
});

test('a habit is ticked, keeps its streak, and reaches the other device', async ({ browser }) => {
  const { context, page } = await newDevice(browser);
  const dialog = page.getByRole('dialog');
  const history = (name: string) => page.getByRole('region', { name: 'History' }).getByText(name, { exact: true }).locator('xpath=following-sibling::dd');
  await page.goto('/habits');
  await page.getByRole('button', { name: 'New habit' }).first().click();
  await dialog.getByLabel('Habit', { exact: true }).fill('Stretch');
  await dialog.getByLabel('How often').selectOption('weekdays');
  await dialog.getByRole('button', { name: 'Add habit' }).click();
  await expect(dialog.getByText('Choose at least one day')).toBeVisible();
  await dialog.getByLabel('How often').selectOption('daily');
  await dialog.getByRole('button', { name: 'Add habit' }).click();
  const days = page.getByRole('region', { name: 'Last 7 days' }).getByRole('button', { name: /^Stretch, / });
  await expect(days).toHaveCount(7);
  await days.nth(5).click();
  await days.nth(6).click();
  await expect(history('Current streak')).toHaveText('2 days');
  await syncNow(page);

  const other = await newDevice(browser);
  await other.page.goto('/my-day');
  const tick = other.page.getByRole('region', { name: 'Habits' }).getByRole('button', { name: /Stretch/ });
  await expect(tick).toHaveAttribute('aria-pressed', 'true');
  await tick.click();
  await expect(tick).toHaveAttribute('aria-pressed', 'false');
  await syncNow(other.page);
  await syncNow(page);
  await expect(days.nth(6)).toHaveAttribute('aria-pressed', 'false');
  // Today is not missed yet, so yesterday still counts.
  await expect(history('Current streak')).toHaveText('1 day');

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await dialog.getByRole('button', { name: 'Stop this habit' }).click();
  await expect(page.getByText('No habits are running.')).toBeVisible();
  await page.getByRole('radio', { name: 'Stopped' }).click();
  await expect(history('Times done')).toHaveText('1');
  await context.close();
  await other.context.close();
});

test('My Day takes tasks in, and an unfinished one stays until it is moved or cancelled', async ({ browser }) => {
  const { context, page } = await newDevice(browser);
  const area = (name: string) => page.getByRole('region', { name, exact: true });
  await page.goto('/my-day');
  await page.getByRole('radio', { name: 'Plan the day' }).click();
  for (const title of ['Day one', 'Day two', 'Day three']) {
    await area('Today’s tasks').getByLabel('New task for today').fill(title);
    await area('Today’s tasks').getByRole('button', { name: 'Add', exact: true }).click();
    await expect(area('Today’s tasks').getByText(title)).toBeVisible();
  }
  await area('Today’s tasks').getByRole('button', { name: 'Take Day two out of today' }).click();
  await expect(area('Today’s tasks').getByText('Day two')).toHaveCount(0);
  await area('Pick from your tasks').getByRole('button', { name: 'Do Day two today' }).click();
  await area('Today’s tasks').getByRole('button', { name: 'Complete Day one' }).click();

  await page.getByRole('radio', { name: 'Evening review' }).click();
  await expect(area('Done today').getByText('Day one')).toBeVisible();
  await area('Not finished').getByRole('button', { name: 'Move Day two to tomorrow' }).click();
  await expect(area('Tomorrow').getByText('Day two')).toBeVisible();
  await expect(area('Not finished').getByText('Day two')).toHaveCount(0);
  await expect(area('Not finished').getByText('Day three')).toBeVisible();
  await syncNow(page);

  // Two days later nothing has moved or finished by itself.
  await page.clock.setFixedTime(Date.now() + 2 * 86_400_000);
  await page.reload();
  await page.getByRole('radio', { name: 'Evening review' }).click();
  await expect(area('Not finished').getByText('Day two')).toBeVisible();
  await area('Not finished').getByRole('button', { name: 'Cancel Day three' }).click();
  await expect(area('Not finished').getByText('Day three')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(area('Not finished').getByText('Day three')).toBeVisible();
  await context.close();
});

test('a journal entry saves by itself, joins the life timeline, and is deleted forever on both devices', async ({ browser }) => {
  const { context, page } = await newDevice(browser);
  const other = await newDevice(browser);
  // An entry nobody wrote in is not kept.
  await page.goto('/journal');
  await page.getByRole('button', { name: 'New entry' }).click();
  await expect(page.getByText('Not saved yet')).toBeVisible();
  await page.getByRole('link', { name: 'All entries' }).click();
  await expect(page.getByRole('heading', { name: 'How is today going?' })).toBeVisible();

  await page.getByRole('button', { name: 'Write about today' }).click();
  await page.getByLabel('Entry', { exact: true }).fill('Walked to the lake.');
  await page.getByRole('button', { name: 'What went well?' }).click();
  await page.keyboard.type('The weather');
  await expect(page.getByLabel('Entry', { exact: true })).toHaveValue('Walked to the lake.\n\n## What went well?\nThe weather');
  await page.getByRole('button', { name: 'Great' }).click();
  await page.getByLabel('Tags').fill('Family, walks');
  await page.getByRole('button', { name: /A moment to remember/ }).click();
  await expect(page.getByRole('status').getByText('Saved', { exact: true })).toBeVisible();
  // Typing goes on while the first save is under way, and nothing is lost.
  await page.getByLabel('Title').pressSequentially('The lake', { delay: 180 });
  await page.getByRole('link', { name: 'All entries' }).click();
  await expect(item(page, 'The lake').getByText('#family')).toBeVisible();
  await page.getByLabel('Mood').selectOption({ label: 'Low' });
  await expect(page.getByText('No entries match.')).toBeVisible();
  await syncNow(page);

  await other.page.goto('/journal?view=timeline');
  await syncNow(other.page);
  await other.page.getByRole('link', { name: 'The lake' }).click();
  await expect(other.page.getByRole('heading', { name: 'What went well?' })).toBeVisible();
  // A change from one device shows on an entry that is open on the other.
  await page.goto('/journal');
  await page.getByRole('link', { name: 'The lake' }).click();
  await page.getByRole('radio', { name: 'Write' }).click();
  await page.getByLabel('Entry', { exact: true }).fill('Swam in the lake.');
  await expect(page.getByRole('status').getByText('Saved', { exact: true })).toBeVisible();
  await syncNow(page);
  await syncNow(other.page);
  await expect(other.page.getByText('Swam in the lake.')).toBeVisible();

  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('radio', { name: 'Trash' }).click();
  await page.getByRole('button', { name: 'Delete forever' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete forever' }).click();
  await expect(page.getByText('Trash is empty.')).toBeVisible();
  await syncNow(page);
  await syncNow(other.page);
  await other.page.goto('/journal?view=trash');
  await expect(other.page.getByText('Trash is empty.')).toBeVisible();
  await context.close();
  await other.context.close();
});

test('reports count what was recorded in the chosen period', async ({ browser }) => {
  const { context, page } = await newDevice(browser);
  const figure = (name: string) => page.locator('dl div').filter({ has: page.getByText(name, { exact: true }) }).locator('dd').first();
  await page.goto('/reports');
  // The other tests add records too, so compare before and after.
  await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible();
  const count = async () => Number((await figure('Finished').count()) ? await figure('Finished').textContent() : 0);
  await page.goto('/my-day');
  await page.getByRole('radio', { name: 'Plan the day' }).click();
  await page.getByLabel('New task for today').fill('Count me');
  await page.getByRole('region', { name: 'Today’s tasks' }).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Complete Count me' })).toBeVisible();
  await page.goto('/reports');
  await expect(figure('Finished')).toBeVisible();
  const before = await count();
  await page.goto('/my-day');
  await page.getByRole('radio', { name: 'Plan the day' }).click();
  await page.getByRole('button', { name: 'Complete Count me' }).click();
  await expect(page.getByRole('button', { name: 'Reopen Count me' })).toBeVisible();
  await page.goto('/reports');
  await expect(figure('Finished')).toHaveText(String(before + 1));
  const slider = page.getByRole('region', { name: 'Tasks finished' }).getByRole('slider');
  await slider.focus();
  const last = await slider.getAttribute('aria-valuetext');
  await page.keyboard.press('ArrowLeft');
  await expect(slider).not.toHaveAttribute('aria-valuetext', last!);

  await page.getByLabel('Period').selectOption({ label: 'Choose dates' });
  await page.getByLabel('From').fill('2020-01-05');
  await expect(page.getByText('Choose at most three years.')).toBeVisible();
  await page.getByLabel('To', { exact: true }).fill('2020-01-20');
  await expect(figure('Finished')).toHaveText('0');
  await expect(page.getByText('No tasks finished in this period.')).toBeVisible();
  for (const name of ['Habits', 'Projects', 'Money']) {
    await page.getByRole('radio', { name }).click();
    await expect(page.getByRole('radio', { name })).toBeChecked();
    await expect(page.getByText('5 Jan 2020 to 20 Jan 2020')).toBeVisible();
    await expect(page.locator('main').getByText(/in this period|Start a habit|Create a project|Record income/).first()).toBeVisible();
  }
  await context.close();
});

test('a goal check-in counts, and events, tasks and goals share the calendar', async ({ browser }) => {
  const { context, page } = await newDevice(browser);
  await page.goto('/goals');
  await page.getByRole('button', { name: 'New goal' }).first().click();
  await page.getByRole('dialog').getByLabel('Goal', { exact: true }).fill('Read more');
  await page.getByRole('dialog').getByRole('button', { name: 'Add goal' }).click();
  await page.getByRole('button', { name: 'Check in' }).click();
  await page.getByRole('slider').fill('35');
  await page.getByRole('dialog').getByRole('button', { name: 'Check in' }).click();
  await expect(page.getByRole('button', { name: 'Checked in today' })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Progress of Read more' }).first()).toHaveAttribute('aria-valuenow', '35');

  await page.goto('/calendar?view=day&day=2026-12-30');
  await page.getByRole('button', { name: 'Add an event on 30 December at 9 AM' }).click();
  await page.getByRole('dialog').getByLabel('Event', { exact: true }).fill('Dentist');
  await page.getByRole('dialog').getByRole('button', { name: 'Add event' }).click();
  await expect(page.getByRole('button', { name: /Dentist/ })).toContainText('9 AM');
  await page.reload();
  await page.getByRole('button', { name: /Dentist/ }).click();
  await expect(page.getByLabel('Start time')).toHaveValue('09:00');
  await context.close();
});

test('the switch changes between light and dark on every screen', async ({ browser }) => {
  const { context, page } = await newDevice(browser);
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const before = await theme();
  await page.goto('/finance');
  await page.getByRole('button', { name: 'Switch between light and dark' }).click();
  await expect.poll(theme).not.toBe(before);
  await page.goto('/goals');
  await expect.poll(theme).not.toBe(before);
  await context.close();
});

test('a focus session keeps running across screens, is saved once, and moves on to a break', async ({ browser }) => {
  const { context, page } = await newDevice(browser);
  await page.clock.install();
  await page.goto('/focus');
  await page.getByRole('button', { name: 'Start focus' }).click();
  await page.goto('/tasks');
  await page.clock.runFor(10 * 60_000);
  await page.getByRole('link', { name: /left in this session/ }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.clock.runFor(60 * 60_000);
  await expect(page.getByRole('timer')).toContainText(/1[45]:\d\d/);
  await page.getByRole('button', { name: 'Full view' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Resume' }).click();
  await page.clock.runFor(16 * 60_000);
  await expect(page.getByRole('dialog').getByRole('timer')).toContainText('Break');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Skip break' }).click();
  await expect(page.getByRole('button', { name: 'Delete session' })).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'Your focus time' })).toContainText('25m');
  await context.close();
});
