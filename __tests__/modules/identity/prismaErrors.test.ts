import { isUniqueViolation } from '@/modules/identity/adapters/prismaErrors';

function p2002(target: unknown) {
  return Object.assign(new Error('Unique constraint failed'), { code: 'P2002', meta: { target } });
}

describe('isUniqueViolation', () => {
  it('detects a MongoDB index name target', () => {
    expect(isUniqueViolation(p2002('User_email_key'), 'email')).toBe(true);
    expect(isUniqueViolation(p2002('User_username_key'), 'username')).toBe(true);
    expect(isUniqueViolation(p2002('User_username_key'), 'email')).toBe(false);
  });

  it('detects an array target', () => {
    expect(isUniqueViolation(p2002(['email']), 'email')).toBe(true);
    expect(isUniqueViolation(p2002(['username']), 'email')).toBe(false);
  });

  it('ignores other errors', () => {
    expect(isUniqueViolation(new Error('boom'), 'email')).toBe(false);
    expect(isUniqueViolation({ code: 'P2025', meta: { target: 'email' } }, 'email')).toBe(false);
    expect(isUniqueViolation(null, 'email')).toBe(false);
    expect(isUniqueViolation('P2002', 'email')).toBe(false);
  });
});
