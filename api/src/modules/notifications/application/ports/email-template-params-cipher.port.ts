/**
 * Encrypts sensitive e-mail template parameters at rest.
 *
 * `aad` binds an envelope to its template/version/parameter so it cannot be moved to another field.
 * `decrypt` throws `EmailTemplateParamsDecryptionError` for any invalid, tampered or undecryptable envelope.
 */
export abstract class EmailTemplateParamsCipher {
  abstract encrypt(plaintext: string, aad: string): string;
  abstract decrypt(envelope: string, aad: string): string;
  abstract isEnvelope(value: unknown): value is string;
}
