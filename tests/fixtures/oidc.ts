import { fakeSession } from '../../apps/gateway/src/auth/fake.js';
import type { Session } from '../../apps/gateway/src/auth/session.js';

export { fakeSession };

export function fakeUser(name: string): Session {
  return fakeSession(name);
}
