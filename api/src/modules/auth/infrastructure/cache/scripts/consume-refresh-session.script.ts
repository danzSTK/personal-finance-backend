/**
 * Atomically rotates a refresh session inside its token family.
 *
 * KEYS: previous session, user session index, family (of the new token), new session.
 * ARGV: previous jti, new jti, ttl seconds, new session payload, mode (`FAMILY` | `LEGACY`).
 *
 * `FAMILY` (token carries `fid`): the family key holds the jti of the only live token of the chain.
 * - missing family -> 0 (revoked, logged out or expired: plain 401);
 * - family jti differs from the presented jti -> 2 (an already-rotated token was replayed);
 * - otherwise the previous session is removed and the new session plus family pointer are written -> 1.
 *
 * `LEGACY` (token issued before families existed): the previous session decides; no replay detection is
 * possible. A successful rotation starts a family for the new token -> 1, missing session -> 0.
 */
export const CONSUME_REFRESH_SESSION_SCRIPT = String.raw`
local previous_session_key = KEYS[1]
local user_sessions_key = KEYS[2]
local family_key = KEYS[3]
local new_session_key = KEYS[4]

local previous_jti = ARGV[1]
local new_jti = ARGV[2]
local ttl_seconds = tonumber(ARGV[3])
local new_session_payload = ARGV[4]
local mode = ARGV[5]

if mode == 'FAMILY' then
  local current_jti = redis.call('GET', family_key)

  if not current_jti then
    return 0
  end

  if current_jti ~= previous_jti then
    return 2
  end
elseif redis.call('EXISTS', previous_session_key) == 0 then
  return 0
end

redis.call('DEL', previous_session_key)
redis.call('SREM', user_sessions_key, previous_jti)

redis.call('SET', new_session_key, new_session_payload, 'EX', ttl_seconds)
redis.call('SADD', user_sessions_key, new_jti)
redis.call('EXPIRE', user_sessions_key, ttl_seconds)
redis.call('SET', family_key, new_jti, 'EX', ttl_seconds)

return 1
`;
