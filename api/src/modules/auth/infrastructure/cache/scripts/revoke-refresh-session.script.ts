/**
 * Removes a session from both the versioned ZSET index (`v2`) and the legacy SET index,
 * and removes the family when it still points at this jti.
 *
 * KEYS (4): session, versioned ZSET user session index (`v2`), family, legacy SET user session index.
 * ARGV (1): jti.
 *
 * A family that already points at a newer jti (this jti was rotated away) is left untouched, so presenting
 * a stale token to logout never ends the live session of the same chain.
 */
export const REVOKE_REFRESH_SESSION_SCRIPT = String.raw`
local session_key = KEYS[1]
local sessions_v2_key = KEYS[2]
local family_key = KEYS[3]
local legacy_sessions_key = KEYS[4]

local jti = ARGV[1]

redis.call('DEL', session_key)
redis.call('ZREM', sessions_v2_key, jti)
redis.call('SREM', legacy_sessions_key, jti)

if redis.call('GET', family_key) == jti then
  redis.call('DEL', family_key)
end

return 1
`;
