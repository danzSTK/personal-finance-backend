import { z } from 'zod'
import {
  PASSWORD_VALIDATION_MESSAGES,
  passwordSchema,
} from '../schemas/password.schema'

const PROFILE_NAME_MIN_LENGTH = 2
const PROFILE_NAME_MAX_LENGTH = 255
const FIRST_NAME_MIN_LENGTH = 2
const FIRST_NAME_MAX_LENGTH = 50
const USERNAME_MIN_LENGTH = 3
const USERNAME_MAX_LENGTH = 50

// Espelha `FIRST_NAME_REGEX` do backend (personal-finance-backend#180): letras e
// marcas Unicode separadas por UM espaço, hífen ou apóstrofo, sem palavras
// `http`, `https` ou `www`.
const FIRST_NAME_REGEX =
  /^(?!.*\b(?:https?|www)\b)[\p{L}\p{M}]+(?:[ '’-][\p{L}\p{M}]+)*$/iu

const firstNameSchema = z
  .string()
  .trim()
  .max(
    FIRST_NAME_MAX_LENGTH,
    `Nome deve ter no máximo ${FIRST_NAME_MAX_LENGTH} caracteres`
  )
  .refine(
    (value) => value.length === 0 || value.length >= FIRST_NAME_MIN_LENGTH,
    `Nome deve ter pelo menos ${FIRST_NAME_MIN_LENGTH} caracteres`
  )
  .refine(
    (value) => value.length === 0 || FIRST_NAME_REGEX.test(value),
    'Use apenas letras, espaços, hífen ou apóstrofo, até 50 caracteres'
  )

const optionalLastName = z
  .string()
  .trim()
  .max(
    PROFILE_NAME_MAX_LENGTH,
    `Sobrenome deve ter no máximo ${PROFILE_NAME_MAX_LENGTH} caracteres`
  )
  .refine(
    (value) => value.length === 0 || value.length >= PROFILE_NAME_MIN_LENGTH,
    `Sobrenome deve ter pelo menos ${PROFILE_NAME_MIN_LENGTH} caracteres`
  )

export const signUpSchema = z
  .object({
    userName: z
      .string()
      .min(3, 'Username deve ter pelo menos 3 caracteres')
      .max(50, 'Username deve ter no máximo 50 caracteres')
      .regex(
        /^[a-zA-Z0-9_-]+$/,
        'Username pode conter apenas letras, números, _ e -'
      ),
    email: z.string().min(1, 'Email é obrigatório').email('Email inválido'),
    password: passwordSchema,
    confirmPassword: passwordSchema,
    firstName: firstNameSchema.optional(),
    lastName: z
      .string()
      .min(2, 'Sobrenome deve ter pelo menos 2 caracteres')
      .max(255, 'Sobrenome deve ter no máximo 255 caracteres')
      .optional()
      .or(z.literal('')),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: PASSWORD_VALIDATION_MESSAGES.confirmation,
    path: ['confirmPassword'],
  })

export const signInSchema = z.object({
  email: z.string().min(1, 'Email é obrigatório').email('Email inválido'),
  password: z.string().min(1, PASSWORD_VALIDATION_MESSAGES.required),
})

export const linkEmailSchema = z.object({
  email: z.string().min(1, 'Email é obrigatório').email('Email inválido'),
  password: passwordSchema,
})

export const changePasswordSchema = z
  .object({
    currentPassword: passwordSchema,
    newPassword: passwordSchema,
    confirmNewPassword: passwordSchema,
  })
  .superRefine((data, context) => {
    if (data.newPassword === data.currentPassword) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: PASSWORD_VALIDATION_MESSAGES.mustDiffer,
        path: ['newPassword'],
      })
    }

    if (data.confirmNewPassword !== data.newPassword) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: PASSWORD_VALIDATION_MESSAGES.confirmation,
        path: ['confirmNewPassword'],
      })
    }
  })

export const updateProfileSchema = z.object({
  firstName: firstNameSchema,
  lastName: optionalLastName,
})

export const updateUsernameSchema = z.object({
  username: z
    .string()
    .trim()
    .min(
      USERNAME_MIN_LENGTH,
      `Usuário deve ter pelo menos ${USERNAME_MIN_LENGTH} caracteres`
    )
    .max(
      USERNAME_MAX_LENGTH,
      `Usuário deve ter no máximo ${USERNAME_MAX_LENGTH} caracteres`
    )
    .regex(/^[A-Za-z0-9_-]+$/, 'Use apenas letras, números, _ ou -'),
})

export type SignUpFormData = z.infer<typeof signUpSchema>
export type SignInFormData = z.infer<typeof signInSchema>
export type LinkEmailFormData = z.infer<typeof linkEmailSchema>
export type ChangePasswordFormData = z.infer<typeof changePasswordSchema>
export type UpdateProfileFormData = z.infer<typeof updateProfileSchema>
export type UpdateUsernameFormData = z.infer<typeof updateUsernameSchema>
