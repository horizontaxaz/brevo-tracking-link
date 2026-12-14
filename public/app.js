const configStatusEl = document.getElementById('config-status');
const configAlertEl = document.getElementById('config-alert');
const configMissingListEl = document.getElementById('config-missing-list');

const formEl = document.getElementById('track-form');
const urlInputEl = document.getElementById('target-url');
const subjectInputEl = document.getElementById('custom-subject');
const recipientInputEl = document.getElementById('custom-recipient');
const submitBtnEl = document.getElementById('submit-btn');

const progressBarEl = document.getElementById('progress-bar');
const progressMessageEl = document.getElementById('progress-message');
const progressMetaEl = document.getElementById('progress-meta');

const errorBannerEl = document.getElementById('error-banner');
const errorMessageEl = document.getElementById('error-message');

const resultSectionEl = document.getElementById('result-section');
const resultMetaEl = document.getElementById('result-meta');
const resultWarningEl = document.getElementById('result-warning');
const linksListEl = document.getElementById('links-list');
const copyAllBtnEl = document.getElementById('copy-all-btn');
const tabUniqueEl = document.getElementById('tab-unique');
const tabAllEl = document.getElementById('tab-all');
const uniqueCountEl = document.getElementById('unique-count');
const allCountEl = document.getElementById('all-count');

const historyEmptyEl = document.getElementById('history-empty');
const historyListEl = document.getElementById('history-list');
const clearHistoryBtnEl = document.getElementById('clear-history-btn');

const curlExampleEl = document.getElementById('curl-example');
const linksCurlExampleEl = document.getElementById('links-curl-example');
const copyCurlBtnEl = document.getElementById('copy-curl-btn');

let currentResult = null;
let currentTab = 'unique';
let historyItems = [];

function formatTime(iso) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

async function copyText(text, buttonEl) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  if (buttonEl) {
    const prev = buttonEl.textContent;
    buttonEl.textContent = 'Copied';
    setTimeout(() => {
      buttonEl.textContent = prev;
    }, 1400);
  }
}

function updateApiSnippets() {
  const origin = window.location.origin;
  curlExampleEl.textContent =
    `curl -X POST ${origin}/api/track \\\n` +
    `  -H "Content-Type: application/json" \\\n` +
    `  -d '{"url":"https://example.com"}'`;
  linksCurlExampleEl.textContent = `curl ${origin}/api/links.txt`;
}

function renderConfig(config) {
  const textEl = configStatusEl.querySelector('.status-text');
  configStatusEl.classList.remove('is-ready', 'is-missing');

  if (config.configured) {
    configStatusEl.classList.add('is-ready');
    textEl.textContent = `${config.senderEmail} → ${config.testRecipient}`;
    configAlertEl.hidden = true;
  } else {
    configStatusEl.classList.add('is-missing');
    textEl.textContent = `Missing ${config.missing.length} env var${config.missing.length === 1 ? '' : 's'}`;
    configMissingListEl.textContent = config.missing.join(', ');
    configAlertEl.hidden = false;
  }
}

function renderLinksList() {
  if (!currentResult) return;
  const list = currentTab === 'unique' ? currentResult.uniqueLinks : currentResult.links;
  linksListEl.innerHTML = '';

  if (!list.length) {
    const empty = document.createElement('li');
    empty.className = 'empty-state';
    empty.textContent = 'No href links were found in the rendered message body.';
    linksListEl.appendChild(empty);
    return;
  }

  for (const link of list) {
    const li = document.createElement('li');
    li.className = 'link-item';

    const span = document.createElement('span');
    span.className = 'link-url';
    span.textContent = link;

    const actions = document.createElement('div');
    actions.className = 'link-actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-secondary btn-xs';
    copyBtn.textContent = 'Copy';
    copyBtn.addEventListener('click', () => copyText(link, copyBtn));

    const openLink = document.createElement('a');
    openLink.className = 'btn btn-ghost btn-xs';
    openLink.href = link;
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    openLink.textContent = 'Open';

    actions.append(copyBtn, openLink);
    li.append(span, actions);
    linksListEl.appendChild(li);
  }
}

function renderResult(result) {
  currentResult = result;
  resultSectionEl.hidden = false;

  const uniqueCount = result.uniqueLinks?.length ?? 0;
  const totalCount = result.links?.length ?? 0;
  uniqueCountEl.textContent = String(uniqueCount);
  allCountEl.textContent = String(totalCount);

  resultMetaEl.textContent = `Target: ${result.target} · Sent to ${result.recipient} · ${formatTime(result.createdAt)}`;

  if (result.warning) {
    resultWarningEl.textContent = result.warning;
    resultWarningEl.hidden = false;
  } else {
    resultWarningEl.hidden = true;
  }

  renderLinksList();
}

function renderHistory(items) {
  historyItems = items || [];
  historyListEl.innerHTML = '';

  if (!historyItems.length) {
    historyEmptyEl.hidden = false;
    historyListEl.hidden = true;
    clearHistoryBtnEl.hidden = true;
    return;
  }

  historyEmptyEl.hidden = true;
  historyListEl.hidden = false;
  clearHistoryBtnEl.hidden = false;

  for (const item of historyItems) {
    const li = document.createElement('li');
    li.className = 'history-item';

    const main = document.createElement('div');
    main.className = 'history-main';

    const targetEl = document.createElement('span');
    targetEl.className = 'history-target';
    targetEl.textContent = item.target;
    targetEl.title = item.target;

    const subEl = document.createElement('span');
    subEl.className = 'history-sub';
    const uniqueCount = item.uniqueLinks?.length ?? 0;
    const wrappedLabel = item.wrapped ? 'Tracked' : 'Unwrapped';
    subEl.textContent = `${formatTime(item.createdAt)} · ${uniqueCount} unique link${uniqueCount === 1 ? '' : 's'} · ${wrappedLabel}`;

    main.append(targetEl, subEl);

    const actions = document.createElement('div');
    actions.className = 'history-actions';

    if (item.uniqueLinks?.[0]) {
      const copyFirstBtn = document.createElement('button');
      copyFirstBtn.type = 'button';
      copyFirstBtn.className = 'btn btn-secondary btn-xs';
      copyFirstBtn.textContent = 'Copy link';
      copyFirstBtn.addEventListener('click', () => copyText(item.uniqueLinks[0], copyFirstBtn));
      actions.appendChild(copyFirstBtn);
    }

    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'btn btn-ghost btn-xs';
    viewBtn.textContent = 'Inspect';
    viewBtn.addEventListener('click', () => {
      renderResult(item);
      resultSectionEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    actions.appendChild(viewBtn);
    li.append(main, actions);
    historyListEl.appendChild(li);
  }
}

function setLoading(isLoading, message = '', meta = '') {
  submitBtnEl.disabled = isLoading;
  urlInputEl.disabled = isLoading;
  progressBarEl.hidden = !isLoading;
  if (isLoading) {
    progressMessageEl.textContent = message || 'Working…';
    progressMetaEl.textContent = meta || '';
  }
}

function showError(message) {
  errorMessageEl.textContent = message;
  errorBannerEl.hidden = false;
}

function clearError() {
  errorBannerEl.hidden = true;
  errorMessageEl.textContent = '';
}

async function loadStatus() {
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    renderConfig(data.config);
    renderHistory(data.history);
    if (data.history?.length && !currentResult) {
      renderResult(data.history[0]);
    }
  } catch (err) {
    showError(`Unable to reach server: ${err.message}`);
  }
}

async function handleTrackSubmit(event) {
  event.preventDefault();
  clearError();

  const url = urlInputEl.value.trim();
  if (!url) {
    showError('Enter a destination URL starting with http:// or https://');
    urlInputEl.focus();
    return;
  }

  const payload = { url };
  if (subjectInputEl.value.trim()) payload.subject = subjectInputEl.value.trim();
  if (recipientInputEl.value.trim()) payload.recipient = recipientInputEl.value.trim();

  setLoading(true, 'Sending test email via Brevo…');

  try {
    const res = await fetch('/api/track', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream',
      },
      body: JSON.stringify(payload),
    });

    const contentType = res.headers.get('content-type') || '';

    if (!res.ok) {
      const errData = contentType.includes('application/json') ? await res.json() : { error: await res.text() };
      throw new Error(errData.error || `Request failed with status ${res.status}`);
    }

    if (!contentType.includes('text/event-stream') || !res.body) {
      const result = await res.json();
      renderResult(result);
      await loadStatus();
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let gotResult = false;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split('\n\n');
      buffer = frames.pop() || '';

      for (const frame of frames) {
        let eventName = 'message';
        let dataLine = '';
        for (const line of frame.split('\n')) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) continue;
        const parsed = JSON.parse(dataLine);

        if (eventName === 'progress') {
          const meta = parsed.messageId ? `messageId: ${parsed.messageId}` : '';
          setLoading(true, parsed.message, meta);
        } else if (eventName === 'result') {
          gotResult = true;
          renderResult(parsed);
          await loadStatus();
        } else if (eventName === 'error') {
          throw new Error(parsed.error || 'Brevo request failed.');
        }
      }
    }

    if (!gotResult) {
      throw new Error('Stream ended before receiving a result.');
    }
  } catch (err) {
    showError(err.message || 'Unexpected error occurred.');
  } finally {
    setLoading(false);
  }
}

tabUniqueEl.addEventListener('click', () => {
  currentTab = 'unique';
  tabUniqueEl.classList.add('is-active');
  tabUniqueEl.setAttribute('aria-selected', 'true');
  tabAllEl.classList.remove('is-active');
  tabAllEl.setAttribute('aria-selected', 'false');
  renderLinksList();
});

tabAllEl.addEventListener('click', () => {
  currentTab = 'all';
  tabAllEl.classList.add('is-active');
  tabAllEl.setAttribute('aria-selected', 'true');
  tabUniqueEl.classList.remove('is-active');
  tabUniqueEl.setAttribute('aria-selected', 'false');
  renderLinksList();
});

copyAllBtnEl.addEventListener('click', () => {
  if (!currentResult) return;
  const list = currentTab === 'unique' ? currentResult.uniqueLinks : currentResult.links;
  copyText(list.join('\n'), copyAllBtnEl);
});

clearHistoryBtnEl.addEventListener('click', async () => {
  await fetch('/api/history', { method: 'DELETE' });
  renderHistory([]);
});

copyCurlBtnEl.addEventListener('click', () => {
  copyText(curlExampleEl.textContent, copyCurlBtnEl);
});

formEl.addEventListener('submit', handleTrackSubmit);

updateApiSnippets();
loadStatus();
