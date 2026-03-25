/**
 * scripts/test-local.js
 * Quick smoke test — calls Claude directly with the system prompt.
 * Does not require Slack; useful for verifying API key and prompt quality.
 *
 * Run: node scripts/test-local.js
 */

'use strict';

require('dotenv').config({ path: '.env.local' });

const { buildSystemPrompt } = require('../src/system-prompt');
const { chat }              = require('../src/claude');

const TEST_CASES = [
  {
    label:  'Member: benefits question',
    scope:  'member',
    input:  'What are my membership benefits and what tier should I be aiming for?',
  },
  {
    label:  'Member: grant credential language',
    scope:  'member',
    input:  'I need grant language for a Ford Foundation proposal about our eviction prevention tool.',
  },
  {
    label:  'Member: amplification request',
    scope:  'member',
    input:  'We just launched a new AI-powered legal aid matching tool. How do I get JTA to amplify this?',
  },
  {
    label:  'Admin: at-risk member outreach',
    scope:  'admin',
    input:  'Draft an at-risk email for a member called Acme Legal Tech who has not engaged in 4 months and renews in 6 weeks.',
  },
];

async function run() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error('ANTHROPIC_API_KEY not set. Create .env.local or export it.');
    process.exit(1);
  }

  for (const tc of TEST_CASES) {
    console.log(`\n${'='.repeat(60)}`);
    console.log(`TEST: ${tc.label}`);
    console.log(`INPUT: ${tc.input}`);
    console.log('-'.repeat(60));

    try {
      const response = await chat({
        apiKey,
        system:   buildSystemPrompt(tc.scope),
        history:  [],
        userText: tc.input,
      });
      console.log('RESPONSE:\n', response);
    } catch (err) {
      console.error('ERROR:', err.message);
    }
  }

  console.log(`\n${'='.repeat(60)}`);
  console.log('All tests complete.');
}

run();
