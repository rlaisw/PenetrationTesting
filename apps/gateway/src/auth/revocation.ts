import fs from 'node:fs';

export type Revocation = { subjects: string[]; slugs: string[] };

export function loadRevocation(file: string): Revocation {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Revocation>;
    return { subjects: parsed.subjects ?? [], slugs: parsed.slugs ?? [] };
  } catch {
    return { subjects: [], slugs: [] };
  }
}

export function isRevoked(revocation: Revocation, subject: string, slug: string): boolean {
  return revocation.subjects.includes(subject) || revocation.slugs.includes(slug);
}
