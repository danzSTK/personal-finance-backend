import { escapeLikePattern, toContainsLikePattern } from '@/common/utils/like-pattern.util';

describe('like-pattern util', () => {
  it('escapes %, _ and backslash so they match literally', () => {
    expect(escapeLikePattern('100%_a\\b')).toBe('100\\%\\_a\\\\b');
  });

  it('keeps text without wildcards unchanged', () => {
    expect(escapeLikePattern('Mercado Pão')).toBe('Mercado Pão');
  });

  it('wraps the escaped text in a contains pattern', () => {
    expect(toContainsLikePattern('50%')).toBe('%50\\%%');
  });
});
