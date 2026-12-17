/**
 * Atomically creates a refresh session in the versioned ZSET index (`auth:sessions:v2:{userId}`),
 * prunes expired/orphan entries, accounts for live legacy SET sessions (`auth:sessions:{userId}`),
 * and evicts the oldest session(s) — along with their `rt` key and conditional `rt-family` key —
 * whenever the user exceeds `max_sessions`.
 *
 * KEYS (4):
 * 1. new_session_key (`auth:rt:{userId}:{jti}`)
 * 2. sessions_v2_key (`auth:sessions:v2:{userId}`)
 * 3. family_key (`auth:rt-family:{userId}:{familyId}`)
 * 4. legacy_sessions_key (`auth:sessions:{userId}`)
 *
 * ARGV (7):
 * 1. jti
 * 2. login_at_ms (numeric ZSET score)
 * 3. ttl_seconds
 * 4. session_payload (JSON)
 * 5. max_sessions
 * 6. rt_key_prefix (`auth:rt:{userId}:`)
 * 7. family_key_prefix (`auth:rt-family:{userId}:`)
 *
 * Returns the number of evicted sessions.
 */
export const CREATE_REFRESH_SESSION_SCRIPT = String.raw`
local new_session_key = KEYS[1]
local sessions_v2_key = KEYS[2]
local family_key = KEYS[3]
local legacy_sessions_key = KEYS[4]

local jti = ARGV[1]
local login_at_ms = tonumber(ARGV[2])
local ttl_seconds = tonumber(ARGV[3])
local session_payload = ARGV[4]
local max_sessions = tonumber(ARGV[5])
local rt_key_prefix = ARGV[6]
local family_key_prefix = ARGV[7]

local function delete_session_and_family(target_jti)
  local target_rt_key = rt_key_prefix .. target_jti
  local raw = redis.call('GET', target_rt_key)

  if raw then
    local ok, decoded = pcall(cjson.decode, raw)

    if ok and type(decoded) == 'table' and type(decoded.familyId) == 'string' and decoded.familyId ~= '' then
      local target_family_key = family_key_prefix .. decoded.familyId

      if redis.call('GET', target_family_key) == target_jti then
        redis.call('DEL', target_family_key)
      end
    end
  end

  redis.call('DEL', target_rt_key)
end

-- 1. Prune expired/orphan entries from the versioned ZSET index.
local v2_members = redis.call('ZRANGE', sessions_v2_key, 0, -1)
local v2_live_set = {}

for _, member in ipairs(v2_members) do
  if redis.call('EXISTS', rt_key_prefix .. member) == 0 then
    redis.call('ZREM', sessions_v2_key, member)
  else
    v2_live_set[member] = true
  end
end

-- 2. Account for live legacy SET sessions (DB-COMPAT-007) and prune legacy orphans.
local live_legacy = {}

if redis.call('EXISTS', legacy_sessions_key) == 1 then
  local legacy_members = redis.call('SMEMBERS', legacy_sessions_key)

  for _, member in ipairs(legacy_members) do
    if member == jti then
      redis.call('SREM', legacy_sessions_key, member)
    elseif not v2_live_set[member] then
      local raw = redis.call('GET', rt_key_prefix .. member)

      if not raw then
        redis.call('SREM', legacy_sessions_key, member)
      else
        local sort_key = ''
        local ok, decoded = pcall(cjson.decode, raw)

        if ok and type(decoded) == 'table' and type(decoded.loginAt) == 'string' then
          sort_key = decoded.loginAt
        end

        table.insert(live_legacy, { jti = member, login_at = sort_key })
      end
    end
  end

  table.sort(live_legacy, function(a, b)
    if a.login_at == b.login_at then
      return a.jti < b.jti
    end

    return a.login_at < b.login_at
  end)
end

-- 3. Persist the new session, its family pointer, and its ZSET index entry.
redis.call('SET', new_session_key, session_payload, 'EX', ttl_seconds)
redis.call('SET', family_key, jti, 'EX', ttl_seconds)
redis.call('ZADD', sessions_v2_key, login_at_ms, jti)
redis.call('EXPIRE', sessions_v2_key, ttl_seconds)

-- 4. Enforce the active session cap by evicting oldest legacy sessions first, then oldest v2 sessions.
local v2_count = redis.call('ZCARD', sessions_v2_key)
local excess = (v2_count + #live_legacy) - max_sessions
local evicted = 0
local legacy_index = 1

while excess > 0 do
  if legacy_index <= #live_legacy then
    local old_jti = live_legacy[legacy_index].jti
    legacy_index = legacy_index + 1

    delete_session_and_family(old_jti)
    redis.call('SREM', legacy_sessions_key, old_jti)
    evicted = evicted + 1
    excess = excess - 1
  else
    local victim_jti = nil

    if max_sessions >= 1 then
      local candidates = redis.call('ZRANGE', sessions_v2_key, 0, 1)

      for _, candidate in ipairs(candidates) do
        if candidate ~= jti then
          victim_jti = candidate
          break
        end
      end

      if not victim_jti then
        break
      end

      redis.call('ZREM', sessions_v2_key, victim_jti)
    else
      local popped = redis.call('ZPOPMIN', sessions_v2_key, 1)

      if not popped or #popped == 0 then
        break
      end

      victim_jti = popped[1]
    end

    delete_session_and_family(victim_jti)
    evicted = evicted + 1
    excess = excess - 1
  end
end

return evicted
`;
