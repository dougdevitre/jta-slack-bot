/**
 * history.js — Upstash Redis conversation history
 *
 * Replaces DynamoDB with Upstash Redis (Vercel's recommended KV store).
 * Key format: jta:{teamId}#{threadTs}
 * TTL: 7 days (auto-expires)
 *
 * Requires environment variables (auto-set when you add Upstash Redis integration):
 *   KV_REST_API_URL    (or UPSTASH_REDIS_REST_URL)
 *   KV_REST_API_TOKEN  (or UPSTASH_REDIS_REST_TOKEN)
 */

'use strict';

const { Redis } = require('@upstash/redis');

const TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

let redis;

function getRedis() {
  if (redis) return redis;

  const url   = process.env.KV_REST_API_URL   || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN  || process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!url || !token) {
    console.warn('Redis not configured — conversation history will not persist between requests');
    return null;
  }

  redis = new Redis({ url, token });
  return redis;
}

/**
 * Load conversation history for a Slack thread.
 * Returns empty array if no history exists or Redis is not configured.
 */
async function getHistory(teamId, threadTs) {
  const r = getRedis();
  if (!r) return [];

  const key = `jta:${teamId}#${threadTs}`;
  try {
    const data = await r.get(key);
    return data || [];
  } catch (err) {
    console.error('getHistory error:', err);
    return [];
  }
}

/**
 * Append the latest exchange to Redis.
 */
async function saveHistory(teamId, threadTs, existingHistory, userText, assistantText) {
  const r = getRedis();
  if (!r) return;

  const key = `jta:${teamId}#${threadTs}`;
  const messages = [
    ...existingHistory,
    { role: 'user',      content: userText },
    { role: 'assistant', content: assistantText },
  ];

  try {
    await r.set(key, messages, { ex: TTL_SECONDS });
  } catch (err) {
    console.error('saveHistory error:', err);
  }
}

module.exports = { getHistory, saveHistory };
