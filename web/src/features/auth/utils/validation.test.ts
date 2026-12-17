import { describe, expect, it } from 'vitest'
import {
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH,
  passwordSchema,
} from '../schemas/password.schema'
import { buildChangePasswordDto, buildSignUpDto } from './formDtos'
import {
  changePasswordSchema,
  signInSchema,
  signUpSchema,
  updateProfileSchema,
  updateUsernameSchema,
} from './validation'

describe('política de senha de auth', () => {
  it('aceita somente senhas entre 6 e 50 caracteres', () => {
    expect(
      passwordSchema.safeParse('a'.repeat(AUTH_PASSWORD_MIN_LENGTH - 1)).success
    ).toBe(false)
    expect(
      passwordSchema.safeParse('a'.repeat(AUTH_PASSWORD_MIN_LENGTH)).success
    ).toBe(true)
    expect(
      passwordSchema.safeParse('a'.repeat(AUTH_PASSWORD_MAX_LENGTH)).success
    ).toBe(true)
    expect(
      passwordSchema.safeParse('a'.repeat(AUTH_PASSWORD_MAX_LENGTH + 1)).success
    ).toBe(false)
  })

  it('mantém o sign-in sem validação estrutural da senha', () => {
    expect(
      signInSchema.safeParse({ email: 'user@danfy.test', password: 'x' })
        .success
    ).toBe(true)
    expect(
      signInSchema.safeParse({ email: 'user@danfy.test', password: '' }).success
    ).toBe(false)
  })

  it('associa a divergência do cadastro ao campo de confirmação', () => {
    const result = signUpSchema.safeParse({
      userName: 'danfy_user',
      email: 'user@danfy.test',
      password: 'secret1',
      confirmPassword: 'secret2',
      firstName: '',
      lastName: '',
    })

    expect(result.success).toBe(false)
    expect(result.success ? [] : result.error.issues[0]?.path).toEqual([
      'confirmPassword',
    ])
  })

  it('valida confirmação e diferença na alteração de senha', () => {
    const equalToCurrent = changePasswordSchema.safeParse({
      currentPassword: 'secret1',
      newPassword: 'secret1',
      confirmNewPassword: 'secret1',
    })
    const mismatchedConfirmation = changePasswordSchema.safeParse({
      currentPassword: 'secret1',
      newPassword: 'secret2',
      confirmNewPassword: 'secret3',
    })

    expect(equalToCurrent.success).toBe(false)
    expect(
      equalToCurrent.success ? [] : equalToCurrent.error.issues[0]?.path
    ).toEqual(['newPassword'])
    expect(mismatchedConfirmation.success).toBe(false)
    expect(
      mismatchedConfirmation.success
        ? []
        : mismatchedConfirmation.error.issues[0]?.path
    ).toEqual(['confirmNewPassword'])
  })

  it('remove confirmações ao montar os DTOs', () => {
    expect(
      buildSignUpDto({
        userName: 'danfy_user',
        email: 'user@danfy.test',
        password: 'secret1',
        confirmPassword: 'secret1',
        firstName: '',
        lastName: '',
      })
    ).toEqual({
      userName: 'danfy_user',
      email: 'user@danfy.test',
      password: 'secret1',
      firstName: undefined,
      lastName: undefined,
    })

    expect(
      buildChangePasswordDto({
        currentPassword: 'secret1',
        newPassword: 'secret2',
        confirmNewPassword: 'secret2',
      })
    ).toEqual({ currentPassword: 'secret1', newPassword: 'secret2' })
  })
})

const signUpBase = {
  userName: 'danfy_user',
  email: 'user@danfy.test',
  password: 'secret1',
  confirmPassword: 'secret1',
}

const parseFirstName = (firstName: string | undefined) => ({
  signUp: signUpSchema.safeParse({ ...signUpBase, firstName }),
  profile: updateProfileSchema.safeParse({
    firstName: firstName ?? '',
    lastName: '',
  }),
})

describe('regra de firstName (espelha o backend)', () => {
  it.each([
    'Ana',
    'Ana Maria',
    'Ana-Maria',
    "D'Ávila",
    'D’Ávila',
    'José',
    '  Ana  ',
    'a'.repeat(50),
  ])('aceita %j no cadastro e no perfil', (firstName) => {
    const { signUp, profile } = parseFirstName(firstName)

    expect(signUp.success).toBe(true)
    expect(profile.success).toBe(true)
  })

  it('devolve o nome sem espaços nas bordas', () => {
    const { signUp, profile } = parseFirstName('  Ana  ')

    expect(signUp.success && signUp.data.firstName).toBe('Ana')
    expect(profile.success && profile.data.firstName).toBe('Ana')
  })

  it.each([
    'A',
    'a'.repeat(51),
    'Ana1',
    'Ana  Maria',
    '-Ana',
    'Ana-',
    'www',
    'Ana http',
    'Ana.',
  ])('rejeita %j no cadastro e no perfil', (firstName) => {
    const { signUp, profile } = parseFirstName(firstName)

    expect(signUp.success).toBe(false)
    expect(profile.success).toBe(false)
    expect(
      profile.success ? [] : profile.error.issues.map((issue) => issue.path)
    ).toContainEqual(['firstName'])
  })

  it('usa mensagem específica para caracteres inválidos e para o limite', () => {
    const invalid = parseFirstName('Ana1').profile
    const tooLong = parseFirstName('a'.repeat(51)).profile

    expect(invalid.success ? [] : invalid.error.issues[0]?.message).toBe(
      'Use apenas letras, espaços, hífen ou apóstrofo, até 50 caracteres'
    )
    expect(tooLong.success ? [] : tooLong.error.issues[0]?.message).toBe(
      'Nome deve ter no máximo 50 caracteres'
    )
  })

  it('permite nome vazio ou ausente', () => {
    expect(parseFirstName('').signUp.success).toBe(true)
    expect(parseFirstName('').profile.success).toBe(true)
    expect(parseFirstName(undefined).signUp.success).toBe(true)
    expect(parseFirstName('   ').profile.success).toBe(true)
  })

  it('mantém sobrenome entre 2 e 255 caracteres', () => {
    const lastName = (value: string) =>
      updateProfileSchema.safeParse({ firstName: '', lastName: value }).success

    expect(lastName('A')).toBe(false)
    expect(lastName('Si')).toBe(true)
    expect(lastName('a'.repeat(255))).toBe(true)
    expect(lastName('a'.repeat(256))).toBe(false)
  })
})

describe('username do cadastro (espelha o backend)', () => {
  const parseUserName = (userName: string) =>
    signUpSchema.safeParse({ ...signUpBase, userName }).success

  it('aceita de 3 a 50 caracteres com letras, números, _ e -', () => {
    expect(parseUserName('a'.repeat(50))).toBe(true)
    expect(parseUserName('ana-silva')).toBe(true)
    expect(parseUserName('ana_silva')).toBe(true)
    expect(parseUserName('ab')).toBe(false)
  })

  it('rejeita mais de 50 caracteres e caracteres fora do conjunto', () => {
    expect(parseUserName('a'.repeat(51))).toBe(false)
    expect(parseUserName('ana.silva')).toBe(false)
  })

  it('mantém o username de perfil alinhado (3–50, mesmo conjunto)', () => {
    const profileUserName = (username: string) =>
      updateUsernameSchema.safeParse({ username }).success

    expect(profileUserName('a'.repeat(50))).toBe(true)
    expect(profileUserName('a'.repeat(51))).toBe(false)
    expect(profileUserName('ana-silva')).toBe(true)
    expect(profileUserName('ana.silva')).toBe(false)
  })
})
