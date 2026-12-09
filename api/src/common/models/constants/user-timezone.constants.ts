export const DEFAULT_USER_TIMEZONE = 'America/Sao_Paulo' as const;

export const SUPPORTED_USER_TIMEZONES = [
  'America/Sao_Paulo',
  'America/Manaus',
  'America/Rio_Branco',
  'America/Noronha',
  'UTC',
  'Europe/Lisbon',
  'Europe/London',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Asia/Tokyo',
] as const;

export type SupportedUserTimezone = (typeof SUPPORTED_USER_TIMEZONES)[number];

export interface UserTimezoneOption {
  readonly value: SupportedUserTimezone;
  readonly label: string;
}

export const USER_TIMEZONE_CATALOG: ReadonlyArray<UserTimezoneOption> = [
  { value: 'America/Sao_Paulo', label: 'Brasília / São Paulo (UTC-3)' },
  { value: 'America/Manaus', label: 'Manaus / Amazonas (UTC-4)' },
  { value: 'America/Rio_Branco', label: 'Rio Branco / Acre (UTC-5)' },
  { value: 'America/Noronha', label: 'Fernando de Noronha (UTC-2)' },
  { value: 'UTC', label: 'Tempo Universal Coordenado (UTC+0)' },
  { value: 'Europe/Lisbon', label: 'Lisboa / Portugal' },
  { value: 'Europe/London', label: 'Londres / Reino Unido' },
  { value: 'America/New_York', label: 'Nova York (EUA Leste)' },
  { value: 'America/Chicago', label: 'Chicago (EUA Central)' },
  { value: 'America/Los_Angeles', label: 'Los Angeles (EUA Oeste)' },
  { value: 'Asia/Tokyo', label: 'Tóquio / Japão' },
];

const SUPPORTED_USER_TIMEZONE_SET: ReadonlySet<string> = new Set(SUPPORTED_USER_TIMEZONES);

export function isSupportedUserTimezone(value: string): value is SupportedUserTimezone {
  return SUPPORTED_USER_TIMEZONE_SET.has(value);
}

export function resolveSupportedUserTimezone(timezone?: string | null): SupportedUserTimezone {
  if (typeof timezone === 'string' && isSupportedUserTimezone(timezone)) {
    return timezone;
  }

  return DEFAULT_USER_TIMEZONE;
}
