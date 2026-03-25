/**
 * commands.js — /jta slash command router
 *
 * Usage:
 *   /jta benefits               → membership benefits by tier
 *   /jta grant                  → grant credential language (copy-paste)
 *   /jta amplify <description>  → co-marketing request template
 *   /jta events                 → upcoming events + how to join
 *   /jta volunteer              → volunteer tiers + how to sign up
 *   /jta spotlight              → Member Spotlight info + nomination
 *   /jta help                   → command list
 *   /jta <free text>            → send to Claude directly
 */

'use strict';

const COMMANDS = {
  benefits:  'What are the JTA membership tiers and the specific benefits at each tier?',
  grant:     'Give me the copy-paste JTA membership credential language for a grant application, both the basic and stronger versions.',
  amplify:   null,
  events:    'What JTA events and working groups are coming up, and how does a member join them?',
  volunteer: 'What are the JTA volunteer tiers, the hour requirements for each, and how does a member sign up to volunteer?',
  spotlight: 'How does the JTA Member Spotlight work? What are the selection criteria and how do I nominate my organization?',
  help:      null,
};

const HELP_TEXT = `*JTA Assistant — Slash Commands*

\`/jta benefits\`             Membership tiers and what each includes
\`/jta grant\`                Grant credential language (copy-paste ready)
\`/jta amplify <description>\`  Co-marketing request template for your announcement
\`/jta events\`               Upcoming events and how to join working groups
\`/jta volunteer\`            Volunteer tiers, hours, and how to sign up
\`/jta spotlight\`            Member Spotlight info and how to nominate
\`/jta help\`                 This list

Or just *@mention the JTA bot* (or DM it) with any question and it will respond in a thread.`;

/**
 * Route a /jta slash command to the appropriate handler.
 */
async function routeSlashCommand({ command, respond, client, secrets, handleMessage }) {
  const raw       = (command.text || '').trim();
  const [sub, ...rest] = raw.split(/\s+/);
  const subCmd    = sub?.toLowerCase();
  const remaining = rest.join(' ');

  if (!subCmd || subCmd === 'help') {
    await respond({ text: HELP_TEXT, response_type: 'ephemeral' });
    return;
  }

  if (subCmd === 'amplify') {
    const description = remaining || '[describe your announcement here]';
    const userText = `Generate a co-marketing amplification request template for this announcement: "${description}". Include what JTA will share, where, and the template message the member should send to request it.`;
    await invokeAssistant({ command, client, userText, secrets, handleMessage });
    return;
  }

  if (COMMANDS[subCmd]) {
    await invokeAssistant({ command, client, userText: COMMANDS[subCmd], secrets, handleMessage });
    return;
  }

  const userText = raw;
  await invokeAssistant({ command, client, userText, secrets, handleMessage });
}

async function invokeAssistant({ command, client, userText, secrets, handleMessage }) {
  const anchorMsg = await client.chat.postMessage({
    channel: command.channel_id,
    text:    `<@${command.user_id}> asked: _${userText.substring(0, 120)}${userText.length > 120 ? '...' : ''}_`,
  });

  const threadTs = anchorMsg.ts;

  const say = async ({ text, thread_ts }) => {
    await client.chat.postMessage({
      channel: command.channel_id,
      thread_ts: thread_ts || threadTs,
      text,
    });
  };

  await handleMessage({
    userId:         command.user_id,
    teamId:         command.team_id,
    threadTs,
    channelId:      command.channel_id,
    userText,
    client,
    say,
    secrets,
    isAdminChannel: command.channel_id === secrets.ADMIN_CHANNEL_ID,
  });
}

module.exports = { routeSlashCommand };
