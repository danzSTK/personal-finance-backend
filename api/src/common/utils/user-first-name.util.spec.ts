import { isValidUserFirstName } from '@/common/utils/user-first-name.util';

describe('isValidUserFirstName', () => {
  it.each(['José', 'Ana-Maria', "D'Ávila", 'D’Ávila', 'Müller', 'João Pedro', 'Zoë', 'Jo', '李雷', 'José'])(
    'accepts %s',
    value => {
      expect(isValidUserFirstName(value)).toBe(true);
    },
  );

  it('trims before validating', () => {
    expect(isValidUserFirstName('  José  ')).toBe(true);
  });

  it.each([
    ['URL', 'Sua conta foi suspensa http://golpe.com'],
    ['less-than', '<b>Ana</b>'],
    ['greater-than', 'Ana>'],
    ['slash', 'Ana/Maria'],
    ['colon', 'Aviso: Ana'],
    ['scheme without symbols', 'http'],
    ['line break', 'Ana\nMaria'],
    ['tab', 'Ana\tMaria'],
    ['digits', 'Ana2'],
    ['dot', 'Ana.Maria'],
    ['double separator', 'Ana--Maria'],
    ['trailing separator', 'Ana-'],
    ['leading separator', "'Ana"],
    ['single character', 'A'],
    ['blank', '   '],
    ['empty', ''],
    ['51 characters', 'a'.repeat(51)],
  ])('rejects %s', (_label, value) => {
    expect(isValidUserFirstName(value)).toBe(false);
  });

  it('accepts exactly 50 characters', () => {
    expect(isValidUserFirstName('a'.repeat(50))).toBe(true);
  });
});
