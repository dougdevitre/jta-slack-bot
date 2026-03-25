/**
 * api/slack/events.js — Vercel serverless function
 *
 * Single endpoint that handles:
 *   - Slack URL verification challenge
 *   - Event callbacks (app_mention, message.im)
 *   - Slash commands (/jta)
 *
 * Body parsing is disabled so we can verify the Slack signature
 * against the raw request body.
 */

'use strict';

const crypto = require('crypto');
const { WebClient }             = require('@slack/web-api');
const { getSecrets }            = require('../../src/secrets');
const { buildSystemPrompt }     = require('../../src/system-prompt');
const { chat }                  = require('../../src/claude');
const { getHistory, saveHistory } = require('../../src/history');
const { routeSlashCommand }     = require('../../src/commands');

// Disable Vercel's automatic body parsing so we get the raw body for signature verification
const config = { api: { bodyParser: false } };
module.exports.config = config;

// ---------------------------------------------------------------------------
// Raw body reader
// ---------------------------------------------------------------------------
function getRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// ---------------------------------------------------------------------------
// Slack signature verification
// ---------------------------------------------------------------------------
function verifySlackSignature(rawBody, timestamp, signature, signingSecret) {
  if (!timestamp || !signature) return false;

  // Reject requests older than 5 minutes
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - parseInt(timestamp, 10)) > 300) return false;

  const sigBasestring = `v0:${timestamp}:${rawBody}`;
  const hmac = crypto.createHmac('sha256', signingSecret);
  hmac.update(sigBasestring);
  const mySignature = `v0=${hmac.digest('hex')}`;

  return crypto.timingSafeEqual(
    Buffer.from(mySignature, 'utf8'),
    Buffer.from(signature, 'utf8')
  );
}

// ---------------------------------------------------------------------------
// Parse body based on content type
// ---------------------------------------------------------------------------
function parseBody(rawBody, contentType) {
  const bodyStr = rawBody.toString('utf8');

  if (contentType && contentType.includes('application/x-www-form-urlencoded')) {
    // Slash commands come as form-encoded
    const params = new URLSearchParams(bodyStr);
    const obj = {};
    for (const [key, value] of params) {
      obj[key] = value;
    }
    return obj;
  }

  // Events come as JSON
  return JSON.parse(bodyStr);
}

// ---------------------------------------------------------------------------
// Core message handler (shared by mention, DM, and slash commands)
// ---------------------------------------------------------------------------
async function handleMessage({ userId, teamId, threadTs, channelId, userText, client, say, secrets, isAdminChannel }) {
  const typingMsg = await client.chat.postMessage({
    channel: channelId,
    thread_ts: threadTs,
    text: '_JTA Assistant is thinking..._',
  });

  try {
    const history = await getHistory(teamId, threadTs);
    const scope = isAdminChannel ? 'admin' : 'member';
    const systemPrompt = buildSystemPrompt(scope);

    const response = await chat({
      apiKey:  secrets.ANTHROPIC_API_KEY,
      system:  systemPrompt,
      history,
      userText,
    });

    await saveHistory(teamId, threadTs, history, userText, response);

    await client.chat.update({
      channel:  channelId,
      ts:       typingMsg.ts,
      text:     response,
      mrkdwn:   true,
    });
  } catch (err) {
    console.error('handleMessage error:', err);
    await client.chat.update({
      channel: channelId,
      ts:      typingMsg.ts,
      text:    ':warning: Something went wrong. Please try again or contact the JTA team.',
    });
  }
}

// ---------------------------------------------------------------------------
// Vercel serverless handler
// ---------------------------------------------------------------------------
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawBody = await getRawBody(req);
  const contentType = req.headers['content-type'] || '';
  const body = parseBody(rawBody, contentType);

  // ── Slack URL verification challenge ──────────────────────────────────────
  if (body.type === 'url_verification') {
    return res.status(200).json({ challenge: body.challenge });
  }

  const secrets = getSecrets();

  // ── Verify Slack request signature ────────────────────────────────────────
  const isValid = verifySlackSignature(
    rawBody.toString('utf8'),
    req.headers['x-slack-request-timestamp'],
    req.headers['x-slack-signature'],
    secrets.SLACK_SIGNING_SECRET
  );

  if (!isValid) {
    return res.status(401).json({ error: 'Invalid signature' });
  }

  const client = new WebClient(secrets.SLACK_BOT_TOKEN);

  // ── Slash command (/jta) ──────────────────────────────────────────────────
  if (body.command === '/jta') {
    // Acknowledge immediately — Slack needs 200 within 3s
    res.status(200).send('');

    const respond = async (msg) => {
      await fetch(body.response_url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(msg),
      });
    };

    try {
      await routeSlashCommand({
        command: body,
        respond,
        client,
        secrets,
        handleMessage,
      });
    } catch (err) {
      console.error('Slash command error:', err);
    }

    return;
  }

  // ── Event callback ────────────────────────────────────────────────────────
  if (body.type === 'event_callback') {
    // Acknowledge immediately
    res.status(200).send('ok');

    const event = body.event;

    const say = async ({ text, thread_ts }) => {
      await client.chat.postMessage({
        channel: event.channel,
        thread_ts,
        text,
      });
    };

    try {
      // ── app_mention ───────────────────────────────────────────────────────
      if (event.type === 'app_mention') {
        const threadTs = event.thread_ts || event.ts;
        const userText = event.text.replace(/<@[A-Z0-9]+>/g, '').trim();

        if (!userText) {
          await say({ text: "Hi! Ask me anything about JTA membership, events, grants, or the platform.", thread_ts: threadTs });
          return;
        }

        await handleMessage({
          userId:    event.user,
          teamId:    body.team_id,
          threadTs,
          channelId: event.channel,
          userText,
          client,
          say,
          secrets,
          isAdminChannel: event.channel === secrets.ADMIN_CHANNEL_ID,
        });
        return;
      }

      // ── DM (message.im) ──────────────────────────────────────────────────
      if (event.type === 'message' && event.channel_type === 'im') {
        if (event.subtype || !event.text) return;

        await handleMessage({
          userId:    event.user,
          teamId:    body.team_id,
          threadTs:  event.ts,
          channelId: event.channel,
          userText:  event.text,
          client,
          say,
          secrets,
          isAdminChannel: false,
        });
        return;
      }
    } catch (err) {
      console.error('Event handler error:', err);
    }

    return;
  }

  return res.status(200).send('ok');
};
