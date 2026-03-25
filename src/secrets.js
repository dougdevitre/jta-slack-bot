/**
 * secrets.js — Environment variable loader
 *
 * On Vercel, secrets are stored as environment variables in the project settings.
 * No SSM or AWS SDK needed.
 *
 * Required environment variables:
 *   SLACK_BOT_TOKEN        xoxb-...
 *   SLACK_SIGNING_SECRET   from Slack app settings
 *   ANTHROPIC_API_KEY      sk-ant-...
 *   ADMIN_CHANNEL_ID       Slack channel ID for staff-only commands (optional)
 */

'use strict';

function getSecrets() {
  const required = ['SLACK_BOT_TOKEN', 'SLACK_SIGNING_SECRET', 'ANTHROPIC_API_KEY'];

  for (const key of required) {
    if (!process.env[key]) {
      throw new Error(`Missing required environment variable: ${key}`);
    }
  }

  return {
    SLACK_BOT_TOKEN:      process.env.SLACK_BOT_TOKEN,
    SLACK_SIGNING_SECRET: process.env.SLACK_SIGNING_SECRET,
    ANTHROPIC_API_KEY:    process.env.ANTHROPIC_API_KEY,
    ADMIN_CHANNEL_ID:     process.env.ADMIN_CHANNEL_ID || '',
  };
}

module.exports = { getSecrets };
