/**
 * Removes a session and, when the family still points at it, the family too.
 *
 * KEYS: session, user session index, family. ARGV: jti.
 *
 * A family that already points at a newer jti (this jti was rotated away) is left untouched, so presenting
 * a stale token to logout never ends the live session of the same chain.
 */
export const REVOKE_REFRESH_SESSION_SCRIPT = String.raw`
local session_key = KEYS[1]
local user_sessions_key = KEYS[2]
local family_key = KEYS[3]

local jti = ARGV[1]

redis.call('DEL', session_key)
redis.call('SREM', user_sessions_key, jti)

if redis.call('GET', family_key) == jti then
  redis.call('DEL', family_key)
end

return 1
`;
