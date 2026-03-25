/**
 * claude.js — Anthropic API wrapper
 *
 * Maintains multi-turn conversation using the messages array.
 * History is loaded from Vercel KV and passed in on every call.
 */

'use strict';

const Anthropic = require('@anthropic-ai/sdk');

const MAX_TOKENS = 1024;
const MODEL      = 'claude-sonnet-4-6';

// Max history turns to include (each turn = 1 user + 1 assistant message)
const MAX_HISTORY_TURNS = 10;

/**
 * Send a message to Claude and return the response text.
 *
 * @param {object} opts
 * @param {string} opts.apiKey        Anthropic API key
 * @param {string} opts.system        System prompt (skill context)
 * @param {Array}  opts.history       Prior messages [{role, content}, ...]
 * @param {string} opts.userText      Current user message
 * @returns {Promise<string>}         Claude's response text
 */
async function chat({ apiKey, system, history, userText }) {
  const client = new Anthropic({ apiKey });

  const trimmed = history.slice(-(MAX_HISTORY_TURNS * 2));

  const messages = [
    ...trimmed,
    { role: 'user', content: userText },
  ];

  const response = await client.messages.create({
    model:      MODEL,
    max_tokens: MAX_TOKENS,
    system,
    messages,
  });

  const text = response.content
    .filter(block => block.type === 'text')
    .map(block => block.text)
    .join('');

  if (!text) throw new Error('Empty response from Claude');
  return text;
}

module.exports = { chat };
