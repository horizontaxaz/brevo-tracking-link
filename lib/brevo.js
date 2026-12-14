import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_TEMPLATE_PATH = resolve(__dirname, '..', 'template.html');
const DEFAULT_API_BASE = 'https://api.brevo.com/v3';
const MAX_HISTORY_ITEMS = 50;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export function getConfig(env = process.env) {
  const apiKey = (env.BREVO_API_KEY || '').trim();
  const senderEmail = (env.SENDER_EMAIL || '').trim();
  const senderName = (env.SENDER_NAME || 'Link Tester').trim();
  const testRecipient = (env.TEST_RECIPIENT || '').trim();
  const apiBase = (env.BREVO_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, '');
  const templatePath = env.TEMPLATE_PATH ? resolve(env.TEMPLATE_PATH) : DEFAULT_TEMPLATE_PATH;
  const dataDir = env.DATA_DIR ? resolve(env.DATA_DIR) : null;
  const pollAttempts = Math.max(1, Number.parseInt(env.POLL_ATTEMPTS || '10', 10) || 10);
  const pollIntervalMs = Math.max(100, Number.parseInt(env.POLL_INTERVAL_MS || '3000', 10) || 3000);

  const missing = [];
  if (!apiKey) missing.push('BREVO_API_KEY');
  if (!senderEmail) missing.push('SENDER_EMAIL');
  if (!testRecipient) missing.push('TEST_RECIPIENT');

  return {
    apiKey,
    senderEmail,
    senderName,
    testRecipient,
    apiBase,
    templatePath,
    dataDir,
    pollAttempts,
    pollIntervalMs,
    missing,
    configured: missing.length === 0,
  };
}

export function getPublicConfigStatus(env = process.env) {
  const cfg = getConfig(env);
  return {
    configured: cfg.configured,
    missing: cfg.missing,
    senderEmail: cfg.senderEmail || null,
    senderName: cfg.senderName,
    testRecipient: cfg.testRecipient || null,
    hasApiKey: Boolean(cfg.apiKey),
  };
}

export function validateTargetUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('A target URL is required.');
  }
  const trimmed = rawUrl.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Not a valid URL: ${trimmed}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('URL must start with http:// or https://');
  }
  return trimmed;
}

export function saveLinksFile(links, outputPath) {
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, links.join('\n') + (links.length ? '\n' : ''), 'utf8');
  return outputPath;
}

export function readHistory(dataDir) {
  if (!dataDir) return [];
  const historyPath = resolve(dataDir, 'history.json');
  if (!existsSync(historyPath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(historyPath, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendHistory(dataDir, entry) {
  if (!dataDir) return [];
  mkdirSync(dataDir, { recursive: true });
  const historyPath = resolve(dataDir, 'history.json');
  const existing = readHistory(dataDir);
  const updated = [entry, ...existing].slice(0, MAX_HISTORY_ITEMS);
  writeFileSync(historyPath, JSON.stringify(updated, null, 2) + '\n', 'utf8');
  return updated;
}

export function clearHistory(dataDir) {
  if (!dataDir) return;
  mkdirSync(dataDir, { recursive: true });
  const historyPath = resolve(dataDir, 'history.json');
  writeFileSync(historyPath, '[]\n', 'utf8');
}

export function readLatestLinksFile(dataDir) {
  if (!dataDir) return '';
  const filePath = resolve(dataDir, 'links.txt');
  if (!existsSync(filePath)) return '';
  return readFileSync(filePath, 'utf8');
}

export async function generateTrackingLinks({
  url,
  subject = 'Tracking link test',
  recipient,
  env = process.env,
  linksOutputPath,
  onProgress = () => {},
}) {
  const target = validateTargetUrl(url);
  const cfg = getConfig(env);
  const finalRecipient = (recipient || cfg.testRecipient || '').trim();

  const missing = [...cfg.missing];
  if (finalRecipient) {
    const idx = missing.indexOf('TEST_RECIPIENT');
    if (idx !== -1) missing.splice(idx, 1);
  }
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  const template = readFileSync(cfg.templatePath, 'utf8');

  async function brevo(path, options = {}) {
    const res = await fetch(`${cfg.apiBase}${path}`, {
      ...options,
      headers: {
        'api-key': cfg.apiKey,
        accept: 'application/json',
        'content-type': 'application/json',
      },
    });
    const text = await res.text();
    let data = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { raw: text };
      }
    }
    if (!res.ok) {
      throw new Error(`${options.method ?? 'GET'} ${path} -> ${res.status}: ${text}`);
    }
    return data;
  }

  onProgress({ stage: 'sending', message: `Sending test email to ${finalRecipient}...` });

  const { messageId } = await brevo('/smtp/email', {
    method: 'POST',
    body: JSON.stringify({
      sender: { email: cfg.senderEmail, name: cfg.senderName },
      to: [{ email: finalRecipient }],
      subject: (subject || 'Tracking link test').trim(),
      htmlContent: template.replace(/href="[^"]*"/gi, `href="${escapeHtml(target)}"`),
    }),
  });

  onProgress({
    stage: 'polling',
    message: `Email queued (${messageId}). Waiting for Brevo to index message...`,
    messageId,
    attempt: 0,
    maxAttempts: cfg.pollAttempts,
  });

  let uuid;
  for (let i = 0; i < cfg.pollAttempts && !uuid; i++) {
    await sleep(cfg.pollIntervalMs);
    onProgress({
      stage: 'polling',
      message: `Checking Brevo transactional log (attempt ${i + 1}/${cfg.pollAttempts})...`,
      messageId,
      attempt: i + 1,
      maxAttempts: cfg.pollAttempts,
    });
    const list = await brevo(`/smtp/emails?messageId=${encodeURIComponent(messageId)}`);
    uuid = list.transactionalEmails?.[0]?.uuid;
  }

  if (!uuid) {
    const err = new Error(
      'Could not find the sent message via the Brevo API yet. Copy the link from the received email.'
    );
    err.code = 'MESSAGE_NOT_FOUND';
    err.messageId = messageId;
    throw err;
  }

  onProgress({
    stage: 'extracting',
    message: 'Reading rendered email body and extracting links...',
    messageId,
    uuid,
  });

  const { body } = await brevo(`/smtp/emails/${uuid}`);
  const links = [...(body ?? '').matchAll(/href=["']([^"']+)["']/gi)].map((m) =>
    m[1].replace(/&amp;/g, '&')
  );
  const uniqueLinks = [...new Set(links)];
  const wrapped = links.length > 0 && !links.every((l) => l === target);

  const outputTarget = linksOutputPath || (cfg.dataDir ? resolve(cfg.dataDir, 'links.txt') : null);
  if (outputTarget) {
    saveLinksFile(links, outputTarget);
  }

  const warning = !wrapped
    ? 'Body holds the original URL (not wrapped). Open the received email and copy the link there, and verify click tracking is enabled under Transactional > Settings in Brevo.'
    : null;

  const result = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    target,
    recipient: finalRecipient,
    subject: (subject || 'Tracking link test').trim(),
    messageId,
    uuid,
    links,
    uniqueLinks,
    wrapped,
    warning,
  };

  if (cfg.dataDir) {
    appendHistory(cfg.dataDir, result);
  }

  return result;
}
