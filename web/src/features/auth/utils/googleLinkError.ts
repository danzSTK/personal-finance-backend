import { GOOGLE_LINK_ERROR_MESSAGES } from '../constants/auth.constants'

const UNKNOWN_GOOGLE_LINK_ERROR_MESSAGE =
  'Não foi possível concluir o vínculo da conta Google.'

const isGoogleLinkErrorCode = (
  value: string
): value is keyof typeof GOOGLE_LINK_ERROR_MESSAGES =>
  Object.prototype.hasOwnProperty.call(GOOGLE_LINK_ERROR_MESSAGES, value)

/** O código vem da URL: só os conhecidos viram mensagem, o valor nunca é exibido. */
export const resolveGoogleLinkError = (
  errorCode: string | undefined
): string =>
  errorCode !== undefined && isGoogleLinkErrorCode(errorCode)
    ? GOOGLE_LINK_ERROR_MESSAGES[errorCode]
    : UNKNOWN_GOOGLE_LINK_ERROR_MESSAGE
