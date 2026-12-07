import { entryFingerprint } from '@/modules/reflection/domain/entryFingerprint';

describe('entryFingerprint', () => {
  const answers = [
    { key: 'whatWentWell', answer: 'a' },
    { key: 'customField_1', answer: 'b' },
  ];

  it('is the same for the same second and the same answers in any order', () => {
    expect(entryFingerprint(1_000_500, answers)).toBe(entryFingerprint(1_000_999, [...answers].reverse()));
  });

  it('differs for another second or other answers', () => {
    expect(entryFingerprint(1_000_500, answers)).not.toBe(entryFingerprint(1_001_000, answers));
    expect(entryFingerprint(1_000_500, answers)).not.toBe(entryFingerprint(1_000_500, [{ key: 'whatWentWell', answer: 'a' }]));
    expect(entryFingerprint(1_000_500, answers)).not.toBe(
      entryFingerprint(1_000_500, [{ key: 'whatWentWell', answer: 'a ' }, { key: 'customField_1', answer: 'b' }])
    );
  });

  it('ignores blank answers', () => {
    expect(entryFingerprint(0, [...answers, { key: 'nextStep', answer: '  ' }])).toBe(entryFingerprint(0, answers));
  });
});
