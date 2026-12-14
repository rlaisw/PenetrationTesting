import { deriveSlug } from './slug.js';
import type { Session } from './session.js';

const fakeUsers: Record<string, string> = {
  alice: 'alice@example.test',
  bob: 'bob@example.test'
};

export function fakeSession(name: string): Session {
  const user = name.toLowerCase();
  const subject = fakeUsers[user] ?? `${user}@example.test`;
  return {
    subject,
    tenantId: 'fake-tenant',
    displayName: user.charAt(0).toUpperCase() + user.slice(1),
    slug: deriveSlug('fake-tenant', subject)
  };
}
