/**
 * Atomically rotates a refresh session inside its token family.
 *
 * KEYS (5): previous session, versioned ZSET user session index (`v2`), family (of the new token),
 * new session, legacy SET user session index.
 * ARGV (6): previous jti, new jti, ttl seconds, new session payload, mode (`FAMILY` | `LEGACY`),
 * fallback score in epoch ms (used when migrating a legacy session that has no ZSET score yet).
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
local sessions_v2_key = KEYS[2]
local family_key = KEYS[3]
local new_session_key = KEYS[4]
local legacy_sessions_key = KEYS[5]

local previous_jti = ARGV[1]
local new_jti = ARGV[2]
local ttl_seconds = tonumber(ARGV[3])
local new_session_payload = ARGV[4]
local mode = ARGV[5]
local fallback_score_ms = tonumber(ARGV[6])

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

local existing_score = redis.call('ZSCORE', sessions_v2_key, previous_jti)
local session_score = existing_score and tonumber(existing_score) or fallback_score_ms

redis.call('DEL', previous_session_key)
redis.call('ZREM', sessions_v2_key, previous_jti)
redis.call('SREM', legacy_sessions_key, previous_jti)

redis.call('SET', new_session_key, new_session_payload, 'EX', ttl_seconds)
redis.call('ZADD', sessions_v2_key, session_score, new_jti)
redis.call('EXPIRE', sessions_v2_key, ttl_seconds)
redis.call('SET', family_key, new_jti, 'EX', ttl_seconds)

return 1
`;
