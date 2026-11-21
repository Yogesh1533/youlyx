async function loadAudit() {
  const response = await chrome.runtime.sendMessage({ type: 'YOULYX_GET_AUDIT' });
  const audit = response?.data;
  if (!audit) return;

  document.getElementById('sp-video-title').textContent = audit.title;
  document.getElementById('sp-seo-score').textContent = `${audit.seoScore}/100`;
  document.getElementById('sp-vph').textContent = `${audit.vph} VPH`;
  document.getElementById('sp-outlier').textContent = audit.outlierScore;
  renderTitleSuggestions(audit.title);
}

function renderTitleSuggestions(baseTitle) {
  const shortTopic = (baseTitle || 'Local AI Coding Agents').slice(0, 36);
  const container = document.getElementById('sp-coach-ideas');
  container.textContent = '';
  for (const line of [
    `1. I Replaced My Stack With ${shortTopic} (96/100)`,
    `2. ${shortTopic} in 10 Minutes — Zero Boilerplate (93/100)`,
    `3. Why 90% of Devs Misconfigure ${shortTopic} (91/100)`
  ]) {
    const p = document.createElement('p');
    p.style.margin = '6px 0';
    p.textContent = line;
    container.appendChild(p);
  }
}

document.getElementById('sp-refresh-btn').addEventListener('click', loadAudit);
document.getElementById('sp-generate-btn').addEventListener('click', () => {
  const title = document.getElementById('sp-video-title').textContent;
  renderTitleSuggestions(title);
});

loadAudit();
