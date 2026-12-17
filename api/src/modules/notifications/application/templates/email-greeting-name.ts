import { isValidUserFirstName } from '@/common/utils/user-first-name.util';
import { EMAIL_GREETING_FALLBACK_NAME } from '@/modules/notifications/domain/constants/email-greeting.constants';

/**
 * Nome exibido no cabeçalho do destinatário: apenas nomes que respeitam a allowlist de `firstName`.
 * Contas legadas com texto livre resultam em `null` (sem nome).
 */
export function resolveEmailRecipientName(firstName: string | null | undefined): string | null {
  const normalized = firstName?.trim();

  return normalized && isValidUserFirstName(normalized) ? normalized : null;
}

/**
 * Nome usado na saudação (`first_name`) dos templates. Nunca falha o envio:
 * - nome válido: usado como está;
 * - nome ausente: parte local do e-mail, somente se também respeitar a allowlist;
 * - nome legado fora da regra ou parte local inválida: saudação neutra.
 */
export function resolveEmailGreetingName(firstName: string | null | undefined, email: string): string {
  const normalizedFirstName = firstName?.trim();

  if (normalizedFirstName) {
    return isValidUserFirstName(normalizedFirstName) ? normalizedFirstName : EMAIL_GREETING_FALLBACK_NAME;
  }

  const localPart = email.split('@')[0]?.trim();

  return localPart && isValidUserFirstName(localPart) ? localPart : EMAIL_GREETING_FALLBACK_NAME;
}
