import { usernameBase, usernameWithSuffix } from '@/modules/identity/domain/username';

describe('usernameBase', () => {
  it('uses the normalized local part of the email', () => {
    expect(usernameBase(' Ann.Lee@Gmail.com ')).toBe('ann.lee');
  });

  it('keeps only letters, digits, dot, underscore and dash', () => {
    expect(usernameBase('a+b!c_d-e@x.com')).toBe('abc_d-e');
  });

  it('falls back to "user" when nothing usable is left', () => {
    expect(usernameBase('+++@x.com')).toBe('user');
    expect(usernameBase('@x.com')).toBe('user');
  });
});

describe('usernameWithSuffix', () => {
  it('joins base and suffix with a dash', () => {
    expect(usernameWithSuffix('a', '3f9c01')).toBe('a-3f9c01');
  });
});
