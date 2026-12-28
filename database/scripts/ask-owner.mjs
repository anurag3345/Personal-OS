import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

/** Asks for the owner's details in the terminal, without showing the password. */
export async function askOwner() {
  let hidden = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!hidden) process.stdout.write(chunk);
      done();
    },
  });
  const prompt = createInterface({ input: process.stdin, output, terminal: true });
  const email = (await prompt.question('Email: ')).trim();
  const name = (await prompt.question('Name: ')).trim();
  process.stdout.write('Password (at least 12 characters, not shown): ');
  hidden = true;
  const password = await prompt.question('');
  hidden = false;
  process.stdout.write('\n');
  prompt.close();

  if (!email.includes('@') || !name) throw new Error('Enter an email address and a name.');
  if (password.length < 12) throw new Error('Use at least 12 characters for the password.');
  return { email, name, password };
}
