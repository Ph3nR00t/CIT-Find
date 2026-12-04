function escapeHtml(text) {
  if (text === null || text === undefined) return '';
  // Escape quotes too: this value is also used inside HTML attributes such as
  // alt="...", where an unescaped double quote would allow attribute breakout.
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function getCurrentUser() {
  try {
    const res = await fetch('/api/auth', { credentials: 'same-origin' });
    if (!res.ok) return null;
    const data = await res.json();
    return data.authenticated ? data.user : null;
  } catch {
    return null;
  }
}

async function requireAuth({ adminOnly = false, loginPath = '/admin' } = {}) {
  const user = await getCurrentUser();
  if (!user) {
    window.location.href = loginPath;
    return null;
  }
  if (adminOnly && user.user_type !== 'admin') {
    window.location.href = '/';
    return null;
  }
  return user;
}

async function logoutUser(loginPath = '/admin') {
  try {
    await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ action: 'logout' }),
    });
  } finally {
    window.location.href = loginPath;
  }
}

function getTimeAgo(dateString) {
  const now = new Date();
  const past = new Date(dateString);
  if (Number.isNaN(past.getTime())) return '';
  const diffMins = Math.floor((now - past) / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} min ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} hr ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} days ago`;
  return past.toLocaleDateString();
}

function formatShortDate(dateString) {
  if (!dateString) return '';
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
}
