// Usage: node --env-file=.env index.js <url>
// Sends ONE transactional email to TEST_RECIPIENT containing <url>, then reads
// the sent message back from Brevo and prints the links found in its body.

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateTrackingLinks, getConfig, validateTargetUrl } from './lib/brevo.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2];
const cfg = getConfig(process.env);

if (!target || !cfg.configured) {
  console.error('Usage: node --env-file=.env index.js <url>');
  console.error('Required in .env: BREVO_API_KEY, SENDER_EMAIL, TEST_RECIPIENT');
  process.exit(1);
}

try {
  validateTargetUrl(target);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const linksOutputPath = cfg.dataDir
  ? resolve(cfg.dataDir, 'links.txt')
  : resolve(__dirname, 'links.txt');

try {
  const result = await generateTrackingLinks({
    url: target,
    linksOutputPath,
    onProgress: (event) => {
      if (event.stage === 'polling' && event.attempt === 0) {
        console.log(`Sent test email to ${cfg.testRecipient} (messageId ${event.messageId})`);
      }
    },
  });

  console.log('Links in sent message body:');
  result.links.forEach((l) => console.log(`  ${l}`));
  console.log(`Saved ${result.links.length} links to ${linksOutputPath}`);

  if (result.warning) {
    console.log(`\n${result.warning}`);
  }
} catch (err) {
  console.error(err.message);
  process.exit(err.code === 'MESSAGE_NOT_FOUND' ? 2 : 1);
}
