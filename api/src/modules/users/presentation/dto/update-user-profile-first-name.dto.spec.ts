import { UpdateUserProfileDto } from '@/modules/users/presentation/dto/update-user-profile.dto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

const validateFirstName = async (firstName: unknown): Promise<{ errors: string[]; value: unknown }> => {
  const instance = plainToInstance(UpdateUserProfileDto, { firstName });
  const errors = await validate(instance);

  return {
    errors: errors
      .filter(error => error.property === 'firstName')
      .flatMap(error => Object.keys(error.constraints ?? {})),
    value: instance.firstName,
  };
};

describe('UpdateUserProfileDto firstName validation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each(['José', 'Ana-Maria', "D'Ávila", 'Müller', 'João Pedro', 'a'.repeat(50)])('accepts %s', async firstName => {
    await expect(validateFirstName(firstName)).resolves.toMatchObject({ errors: [] });
  });

  it('trims surrounding whitespace before validating', async () => {
    await expect(validateFirstName('  José  ')).resolves.toEqual({ errors: [], value: 'José' });
  });

  it.each([
    ['<', '<script>'],
    ['>', 'Ana>'],
    ['/', 'Ana/Maria'],
    [':', 'Aviso: Ana'],
    ['http', 'http'],
    ['a URL phrase', 'Sua conta foi suspensa http://golpe.com'],
    ['a line break', 'Ana\nMaria'],
    ['digits', 'Ana2'],
    ['more than 50 characters', 'a'.repeat(51)],
    ['a single character', 'A'],
    ['a non-string value', 123],
  ])('rejects %s', async (_label, firstName) => {
    const { errors } = await validateFirstName(firstName);

    expect(errors.length).toBeGreaterThan(0);
  });

  it('keeps firstName optional', async () => {
    await expect(validateFirstName(undefined)).resolves.toMatchObject({ errors: [] });
  });

  it('accepts null to remove the name', async () => {
    await expect(validateFirstName(null)).resolves.toEqual({ errors: [], value: null });
  });
});
