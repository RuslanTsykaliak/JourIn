import { finishWriting, noPost, startWriting, type PostState } from '@/modules/posts/domain/postState';

const PROMPT = 'Write a post';
const failed = { kind: 'failed' } as const;
const post = { kind: 'post', post: 'An AI post' } as const;
const writingAfter = (failures: number): PostState => ({ kind: 'writing', failed: failures });

describe('startWriting', () => {
  it('starts with no failed attempts', () => {
    expect(startWriting(noPost, PROMPT)).toEqual({ kind: 'writing', failed: 0 });
  });

  it('a reflection too long for jourIn AI is never sent', () => {
    expect(startWriting(noPost, 'a'.repeat(30_000)).kind).toBe('writing');
    expect(startWriting(noPost, 'a'.repeat(30_001))).toEqual({ kind: 'tooLong' });
  });

  it('a goal too long for the route is too long, also when the template does not use it', () => {
    expect(startWriting(noPost, PROMPT, ['g'.repeat(30_001)])).toEqual({ kind: 'tooLong' });
    expect(startWriting(noPost, PROMPT, ['g'.repeat(30_000)]).kind).toBe('writing');
  });

  it('trying again keeps the count of failed attempts', () => {
    expect(startWriting({ kind: 'failed', failed: 2 }, PROMPT)).toEqual({ kind: 'writing', failed: 2 });
  });

  it.each<PostState>([
    { kind: 'ready', post: 'An AI post' }, // A finished post cannot be generated again
    { kind: 'unavailable' },
    { kind: 'tooLong' },
    { kind: 'writing', failed: 1 },
  ])('changes nothing when the post is $kind', state => {
    expect(startWriting(state, PROMPT)).toBe(state);
  });
});

describe('finishWriting', () => {
  it('a finished post is ready, also after failed attempts', () => {
    expect(finishWriting(writingAfter(2), post)).toEqual({ kind: 'ready', post: 'An AI post' });
  });

  it('The third failure points to another AI chat', () => {
    const kinds: PostState[] = [];
    let state: PostState = noPost;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      state = finishWriting(startWriting(state, PROMPT), failed);
      kinds.push(state);
    }
    expect(kinds).toEqual([{ kind: 'failed', failed: 1 }, { kind: 'failed', failed: 2 }, { kind: 'unavailable' }]);
  });

  it('too long is final, also when the server says it', () => {
    expect(finishWriting(writingAfter(0), { kind: 'too-long' })).toEqual({ kind: 'tooLong' });
  });

  it('a refusal that would repeat ends the attempts at once', () => {
    expect(finishWriting(writingAfter(0), { kind: 'refused' })).toEqual({ kind: 'unavailable' });
  });

  it.each<PostState>([noPost, { kind: 'ready', post: 'First' }, { kind: 'failed', failed: 1 }, { kind: 'unavailable' }])(
    'ignores an answer nobody waits for: $kind',
    state => {
      expect(finishWriting(state, post)).toBe(state);
      expect(finishWriting(state, failed)).toBe(state);
    }
  );
});
