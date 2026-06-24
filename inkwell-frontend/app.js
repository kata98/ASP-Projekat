/* =============================================================================
   Inkwell — vanilla-JS frontend for the ASPBlog (ASP.NET Core) API
   -----------------------------------------------------------------------------
   Contract notes baked into this client (verified against the backend source):
     • JSON responses are camelCase. Login is { email, password } -> { token }.
     • REGISTRATION and CREATE-POST are multipart/form-data (they take a file).
       Everything else (comment, grading, category, tag, user PATCH) is JSON.
     • Images come back as a BARE filename; the URL is `${HOST}/images/<file>`.
     • Roles: 1=Admin, 2=Moderator, 3=Reader. Role/identity is read from the JWT.
     • PATCH /api/user only promotes a Reader(3) -> Moderator(2); body is {userId}.
     • There is NO list endpoint for categories or tags (only category-by-id).
   ============================================================================ */

'use strict';

/* -------------------------------------------------------------------------- */
/* Config — easily editable. Overridable at runtime via the ⚙ settings modal.  */
/* -------------------------------------------------------------------------- */
// Served from the API's own wwwroot, so use a same-origin RELATIVE path.
// This always resolves to "<whatever host:port served this page>/api" — which
// means no CORS and no port mismatch, regardless of the dev port (e.g. :5270).
const DEFAULT_API_URL = '/api';

// Ignore a stale absolute URL saved by an older build (e.g. http://localhost:5000/api),
// which would otherwise point the client at the wrong port and break every request.
const storedApiUrl = localStorage.getItem('apiUrl');
let API_URL = (storedApiUrl && !/^https?:\/\/localhost:5000/i.test(storedApiUrl))
  ? storedApiUrl
  : DEFAULT_API_URL;
// Host root (strip a trailing "/api") used to build image URLs from bare filenames.
const hostRoot = () => API_URL.replace(/\/api\/?$/, '');
const imgUrl = (file) => (file ? `${hostRoot()}/images/${encodeURIComponent(file)}` : '');

/* -------------------------------------------------------------------------- */
/* Auth state                                                                 */
/* -------------------------------------------------------------------------- */
const Auth = {
  get token() { return localStorage.getItem('token'); },
  get isIn() { return !!this.token && !!this.claims; },

  // Decode the JWT payload (UserId, Username, Email, RoleId, UseCases).
  get claims() {
    const t = this.token;
    if (!t) return null;
    try {
      const payload = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      // expiry check (exp is unix seconds; ASPBlog tokens last 30 min)
      if (payload.exp && Date.now() / 1000 > payload.exp) return null;
      return payload;
    } catch { return null; }
  },

  get roleId() { return Number(this.claims?.RoleId) || null; },
  get isStaff() { return [1, 2].includes(this.roleId); }, // Admin or Moderator
  get username() { return this.claims?.Username || this.claims?.Email || 'You'; },

  login(token) { localStorage.setItem('token', token); paintAuth(); },
  logout() {
    localStorage.removeItem('token');
    paintAuth();
    toast('Logged out.', 'ok');
    go('#/feed');
  },
};

/* -------------------------------------------------------------------------- */
/* Fetch wrapper with auth + uniform error handling                           */
/* -------------------------------------------------------------------------- */
async function api(path, { method = 'GET', body, form, auth = false } = {}) {
  const headers = {};
  if (auth) {
    if (!Auth.token) throw new ApiError('You must be logged in.', 401);
    headers['Authorization'] = `Bearer ${Auth.token}`;
  }

  let payload;
  if (form instanceof FormData) {
    payload = form;                         // let the browser set the multipart boundary
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: payload });
  } catch (networkErr) {
    throw new ApiError(
      'Network error — is the API running, and is CORS enabled? (See settings ⚙)', 0
    );
  }

  if (res.status === 401) { // token rejected/expired
    if (Auth.token && !Auth.claims) Auth.logout();
    throw new ApiError('Unauthorized — please log in again.', 401);
  }
  if (!res.ok) {
    let msg = `Request failed (${res.status}).`;
    const text = await res.text().catch(() => '');
    if (text) { try { msg = JSON.parse(text).message || JSON.parse(text).title || text; } catch { msg = text; } }
    throw new ApiError(msg, res.status);
  }

  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
class ApiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

/* -------------------------------------------------------------------------- */
/* Toasts                                                                     */
/* -------------------------------------------------------------------------- */
function toast(message, kind = 'ok') {
  const box = document.getElementById('toasts');
  const palette = {
    ok:   'border-emerald-200 bg-emerald-50 text-emerald-900',
    err:  'border-red-200 bg-red-50 text-red-900',
    info: 'border-line bg-card text-ink',
  }[kind] || 'border-line bg-card';
  const el = document.createElement('div');
  el.className = `view-enter flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-card ${palette}`;
  el.innerHTML = `<span class="mt-0.5">${kind === 'err' ? '⚠️' : kind === 'ok' ? '✓' : 'ℹ︎'}</span>
    <span class="flex-1">${escapeHtml(message)}</span>`;
  box.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .4s'; }, 3600);
  setTimeout(() => el.remove(), 4100);
}

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */
const $app = () => document.getElementById('app');
const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const go = (hash) => { if (location.hash === hash) router(); else location.hash = hash; };
const qs = (obj) => Object.entries(obj).filter(([, v]) => v !== '' && v != null)
  .map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

function stars(avg) {
  const v = Math.round((avg || 0) * 2) / 2;
  let out = '';
  for (let i = 1; i <= 5; i++) {
    const fill = v >= i ? 'text-accent-ring' : (v >= i - .5 ? 'text-accent-ring/60' : 'text-line');
    out += `<span class="${fill}">★</span>`;
  }
  return out;
}
function spinner(label = 'Loading…') {
  return `<div class="flex items-center justify-center gap-3 py-20 text-muted">
    <svg class="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path stroke-linecap="round" d="M12 3a9 9 0 1 0 9 9" /></svg>${escapeHtml(label)}</div>`;
}
function emptyState(title, sub) {
  return `<div class="rounded-2xl border border-dashed border-line bg-card/50 py-16 text-center">
    <p class="font-serif text-lg font-semibold">${escapeHtml(title)}</p>
    <p class="mt-1 text-sm text-muted">${escapeHtml(sub || '')}</p></div>`;
}

/* Reflect auth state into the navbar [data-auth] elements. */
function paintAuth() {
  const state = Auth.isIn ? (Auth.isStaff ? ['in', 'staff'] : ['in']) : ['out'];
  document.querySelectorAll('[data-auth]').forEach((el) => {
    el.hidden = !state.includes(el.getAttribute('data-auth'));
  });
  const nu = document.getElementById('navUser');
  if (nu) nu.textContent = Auth.isIn ? `@${Auth.username}` : '';
}

/* =============================================================================
   VIEWS
   ============================================================================ */

/* ----------------------------- Feed (home) -------------------------------- */
const FeedState = { keyword: '', page: 1, perPage: 5 };

async function viewFeed() {
  $app().innerHTML = `
    <section class="view-enter">
      <div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 class="font-serif text-4xl font-bold tracking-tight">The Feed</h1>
          <p class="mt-1 text-muted">Stories, notes, and ideas from the community.</p>
        </div>
        <form id="searchForm" class="flex w-full max-w-xs items-center gap-2">
          <div class="relative flex-1">
            <input id="searchInput" type="search" placeholder="Search posts & tags…"
              value="${escapeHtml(FeedState.keyword)}"
              class="w-full rounded-lg border border-line bg-card px-3 py-2 pl-9 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft" />
            <span class="pointer-events-none absolute left-3 top-2.5 text-muted">⌕</span>
          </div>
          <button class="rounded-lg bg-ink px-3 py-2 text-sm font-medium text-paper hover:bg-ink/90">Go</button>
        </form>
      </div>
      <div id="feedList">${spinner()}</div>
      <div id="feedPager" class="mt-8"></div>
    </section>`;

  document.getElementById('searchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    FeedState.keyword = document.getElementById('searchInput').value.trim();
    FeedState.page = 1;
    loadFeed();
  });
  loadFeed();
}

async function loadFeed() {
  const list = document.getElementById('feedList');
  const pager = document.getElementById('feedPager');
  list.innerHTML = spinner();
  pager.innerHTML = '';
  try {
    const query = qs({ keyword: FeedState.keyword, page: FeedState.page, perPage: FeedState.perPage });
    const res = await api(`/posts?${query}`);
    const posts = res?.data || [];
    if (!posts.length) {
      list.innerHTML = emptyState('No posts found',
        FeedState.keyword ? 'Try a different keyword, or seed the database from the Manage panel.'
                          : 'Seed the database from the Manage panel to get started.');
      return;
    }
    list.innerHTML = `<div class="grid gap-5">${posts.map(postCard).join('')}</div>`;
    pager.innerHTML = pagerHtml(res.currentPage, res.pagesCount, res.totalCount);
    pager.querySelectorAll('[data-page]').forEach((b) =>
      b.addEventListener('click', () => { FeedState.page = Number(b.dataset.page); loadFeed(); window.scrollTo({ top: 0, behavior: 'smooth' }); }));
  } catch (e) {
    list.innerHTML = emptyState('Could not load the feed', e.message);
    // The backend's list query throws on posts with zero ratings — hint at it.
    toast(e.message, 'err');
  }
}

function postCard(p) {
  const cover = p.images?.[0];
  const tags = (p.tagList || []).map((t) =>
    `<span class="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent">${escapeHtml(t.trim())}</span>`).join('');
  return `
    <article class="group overflow-hidden rounded-2xl border border-line bg-card shadow-card transition hover:-translate-y-0.5 hover:shadow-lg">
      <a href="#/post/${p.id}" class="flex flex-col sm:flex-row">
        ${cover ? `<div class="sm:w-52 sm:shrink-0">
          <img src="${imgUrl(cover)}" alt="" class="h-44 w-full object-cover sm:h-full"
               onerror="this.parentElement.style.display='none'"></div>` : ''}
        <div class="flex flex-1 flex-col p-5">
          <div class="flex items-center gap-2 text-xs text-muted">
            <span>${stars(p.avgGrade)}</span>
            <span>${p.avgGrade ? p.avgGrade.toFixed(1) : '—'}</span>
          </div>
          <h2 class="mt-1 font-serif text-2xl font-bold leading-snug group-hover:text-accent">${escapeHtml(p.title)}</h2>
          <p class="mt-2 line-clamp-3 text-sm leading-relaxed text-muted">${escapeHtml(p.body)}</p>
          <div class="mt-3 flex flex-wrap gap-1.5">${tags}</div>
        </div>
      </a>
    </article>`;
}

function pagerHtml(current, pages, total) {
  if (!pages || pages <= 1) return `<p class="text-center text-xs text-muted">${total || 0} post(s)</p>`;
  const btn = (label, page, disabled, active) =>
    `<button data-page="${page}" ${disabled ? 'disabled' : ''}
      class="min-w-[2.5rem] rounded-lg border px-3 py-2 text-sm font-medium
        ${active ? 'border-ink bg-ink text-paper'
                 : 'border-line bg-card hover:bg-line/60 disabled:opacity-40 disabled:hover:bg-card'}">${label}</button>`;
  let nums = '';
  for (let i = 1; i <= pages; i++) nums += btn(i, i, false, i === current);
  return `<div class="flex flex-wrap items-center justify-center gap-2">
      ${btn('‹ Prev', current - 1, current <= 1, false)}
      ${nums}
      ${btn('Next ›', current + 1, current >= pages, false)}
    </div>
    <p class="mt-2 text-center text-xs text-muted">Page ${current} of ${pages} · ${total} post(s)</p>`;
}

/* --------------------------- Single post view ----------------------------- */
async function viewPost(id) {
  $app().innerHTML = `<div class="view-enter">${spinner('Loading post…')}</div>`;
  let p;
  try { p = await api(`/posts/${id}`); }
  catch (e) { $app().innerHTML = emptyState('Post not found', e.message); return; }

  const tags = (p.tagList || []).map((t) =>
    `<span class="rounded-full bg-accent-soft px-3 py-1 text-xs font-medium text-accent">${escapeHtml(t.trim())}</span>`).join('');

  const gallery = (p.images || []).map((f) =>
    `<img src="${imgUrl(f)}" alt="" class="w-full rounded-xl border border-line object-cover"
          onerror="this.style.display='none'">`).join('');

  $app().innerHTML = `
    <article class="view-enter mx-auto max-w-3xl">
      <a href="#/feed" class="text-sm text-muted hover:text-ink">← Back to feed</a>

      <header class="mt-4">
        <div class="flex flex-wrap items-center gap-2">${tags}</div>
        <h1 class="mt-3 font-serif text-4xl font-bold leading-tight sm:text-5xl">${escapeHtml(p.title)}</h1>
        <div class="mt-4 flex flex-wrap items-center gap-4 text-sm text-muted">
          <span>By <strong class="text-ink">${escapeHtml(p.author || 'Unknown')}</strong></span>
          <span class="flex items-center gap-1.5">${stars(p.avgGrade)}
            <span>${p.avgGrade ? p.avgGrade.toFixed(1) + ' / 5' : 'No ratings yet'}</span></span>
        </div>
      </header>

      ${gallery ? `<div class="mt-6 grid gap-3 sm:grid-cols-2">${gallery}</div>` : ''}

      <div class="post-body mt-8 font-serif text-lg text-ink/90">
        ${escapeHtml(p.body).split('\n').filter(Boolean).map((para) => `<p>${para}</p>`).join('') || '<p class="text-muted">No content.</p>'}
      </div>

      <!-- Owner / staff actions -->
      <div data-auth="in" class="mt-8 flex justify-end border-t border-line pt-4">
        <button id="deletePostBtn" class="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50">
          Delete post
        </button>
      </div>

      <!-- Rating widget -->
      <section class="mt-8 rounded-2xl border border-line bg-card p-6 shadow-card">
        <h3 class="font-serif text-xl font-bold">Rate this post</h3>
        <div data-auth="out" class="mt-2 text-sm text-muted">Please <a href="#/login" class="font-medium text-accent underline">log in</a> to rate.</div>
        <div data-auth="in" class="mt-3">
          <div id="rateStars" class="flex items-center gap-1 text-3xl">
            ${[1,2,3,4,5].map((n) => `<span class="star text-line" data-val="${n}">★</span>`).join('')}
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-3">
            <p class="text-xs text-muted">Click a star to submit your 1–5 rating.</p>
            <button id="removeGradeBtn" class="text-xs font-medium text-red-600 hover:underline">Remove my rating…</button>
          </div>
        </div>
      </section>

      <!-- Comments -->
      <section class="mt-8">
        <h3 class="font-serif text-2xl font-bold">Comments
          <span class="text-base font-normal text-muted">(${p.comments?.length || 0})</span></h3>

        <div data-auth="in" class="mt-4">
          <form id="commentForm" class="flex flex-col gap-2 rounded-xl border border-line bg-card p-4 shadow-card">
            <textarea id="commentText" rows="3" required placeholder="Share your thoughts…"
              class="w-full resize-y rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft"></textarea>
            <button class="self-end rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink/90">Post comment</button>
          </form>
        </div>
        <div data-auth="out" class="mt-4 rounded-xl border border-dashed border-line p-4 text-sm text-muted">
          <a href="#/login" class="font-medium text-accent underline">Log in</a> to join the conversation.
        </div>

        <ul id="commentList" class="mt-5 flex flex-col gap-3">
          ${(p.comments || []).map(commentItem).join('') || `<li class="text-sm text-muted">No comments yet — be the first.</li>`}
        </ul>
      </section>
    </article>`;

  paintAuth();
  wirePostActions(p);
}

function commentItem(c) {
  const initial = (c.user || '?').trim().charAt(0).toUpperCase();
  return `<li class="flex gap-3 rounded-xl border border-line bg-card p-4">
      <div class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent-soft font-semibold text-accent">${escapeHtml(initial)}</div>
      <div class="flex-1">
        <p class="text-sm font-semibold">${escapeHtml(c.user || 'Anonymous')}</p>
        <p class="mt-0.5 text-sm text-ink/90">${escapeHtml(c.text)}</p>
      </div>
      <button data-auth="in" data-comment="${c.id}" title="Delete comment"
        class="self-start text-muted hover:text-red-600">✕</button>
    </li>`;
}

function wirePostActions(p) {
  // Delete post
  document.getElementById('deletePostBtn')?.addEventListener('click', async () => {
    if (!confirm('Delete this post permanently?')) return;
    try {
      await api(`/posts/${p.id}`, { method: 'DELETE', auth: true });
      toast('Post deleted.', 'ok'); go('#/feed');
    } catch (e) { toast(e.message, 'err'); }
  });

  // Star rating -> POST /api/grading
  const starEls = [...document.querySelectorAll('#rateStars .star')];
  const paintStars = (val) => starEls.forEach((s) => {
    const on = Number(s.dataset.val) <= val;
    s.classList.toggle('text-accent-ring', on);
    s.classList.toggle('text-line', !on);
  });
  starEls.forEach((s) => {
    s.addEventListener('mouseenter', () => paintStars(Number(s.dataset.val)));
    s.addEventListener('mouseleave', () => paintStars(0));
    s.addEventListener('click', async () => {
      const grade = Number(s.dataset.val);
      try {
        await api('/grading', { method: 'POST', auth: true, body: { postId: p.id, grade } });
        toast(`Rated ${grade} ★ — thanks!`, 'ok');
        viewPost(p.id); // refresh to show new average
      } catch (e) { toast(e.message, 'err'); }
    });
  });

  // Remove rating (the API requires the grading id, which the post payload does
  // not expose — so we ask for it explicitly).
  document.getElementById('removeGradeBtn')?.addEventListener('click', async () => {
    const id = prompt('Enter the grading ID to remove (visible on your Profile page):');
    if (!id) return;
    try {
      await api(`/grading/${Number(id)}`, { method: 'DELETE', auth: true });
      toast('Rating removed.', 'ok'); viewPost(p.id);
    } catch (e) { toast(e.message, 'err'); }
  });

  // Add comment
  document.getElementById('commentForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = document.getElementById('commentText').value.trim();
    if (!text) return;
    try {
      await api('/comment', { method: 'POST', auth: true, body: { postId: p.id, text } });
      toast('Comment posted.', 'ok'); viewPost(p.id);
    } catch (e) { toast(e.message, 'err'); }
  });

  // Delete comments
  document.querySelectorAll('[data-comment]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!confirm('Delete this comment?')) return;
      try {
        await api(`/comment/${b.dataset.comment}`, { method: 'DELETE', auth: true });
        toast('Comment deleted.', 'ok'); viewPost(p.id);
      } catch (e) { toast(e.message, 'err'); }
    }));
}

/* ------------------------------- Create post ------------------------------ */
function viewCreate() {
  if (!Auth.isIn) { toast('Please log in to write a post.', 'err'); return go('#/login'); }
  // Backend authorizes post authoring (use case 2) only for Admins/Moderators;
  // Readers get a 403. Gate the page so they aren't shown a form they can't submit.
  if (!Auth.isStaff) { toast('Only admins and moderators can publish posts.', 'err'); return go('#/feed'); }
  $app().innerHTML = `
    <section class="view-enter mx-auto max-w-2xl">
      <h1 class="font-serif text-4xl font-bold">Write a post</h1>
      <p class="mt-1 text-muted">Publish a new story to the feed.</p>
      <form id="createForm" class="mt-6 flex flex-col gap-4 rounded-2xl border border-line bg-card p-6 shadow-card">
        ${field('Title', `<input name="title" required maxlength="200" class="${inputCls}">`)}
        ${field('Body', `<textarea name="body" rows="8" required class="${inputCls} resize-y"></textarea>`)}
        <div class="grid gap-4 sm:grid-cols-2">
          ${field('Category ID', `<input name="categoryId" type="number" min="1" required class="${inputCls}" placeholder="e.g. 1">`)}
          ${field('Tags <span class="font-normal text-muted">(comma-separated)</span>', `<input name="tags" class="${inputCls}" placeholder="travel, food">`)}
        </div>
        ${field('Cover image <span class="font-normal text-muted">(optional · png/jpg/jpeg)</span>',
          `<input name="image" type="file" accept=".png,.jpg,.jpeg" class="${inputCls} file:mr-3 file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-paper">`)}
        <button class="mt-2 rounded-lg bg-ink px-5 py-2.5 font-medium text-paper hover:bg-ink/90">Publish</button>
      </form>
    </section>`;

  document.getElementById('createForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const fd = new FormData();
    fd.append('Title', f.title.value.trim());
    fd.append('Body', f.body.value.trim());
    fd.append('CategoryId', f.categoryId.value);
    // The backend binds IEnumerable<string> Tags — append one entry per tag.
    f.tags.value.split(',').map((t) => t.trim()).filter(Boolean).forEach((t) => fd.append('Tags', t));
    if (f.image.files[0]) fd.append('Image', f.image.files[0]);
    try {
      await api('/posts', { method: 'POST', auth: true, form: fd });
      toast('Post published!', 'ok'); go('#/feed');
    } catch (err) { toast(err.message, 'err'); }
  });
}

/* --------------------------------- Login ---------------------------------- */
function viewLogin() {
  $app().innerHTML = `
    <section class="view-enter mx-auto max-w-md">
      <h1 class="font-serif text-4xl font-bold">Welcome back</h1>
      <p class="mt-1 text-muted">Log in with your email and password.</p>
      <form id="loginForm" class="mt-6 flex flex-col gap-4 rounded-2xl border border-line bg-card p-6 shadow-card">
        ${field('Email', `<input name="email" type="email" required class="${inputCls}" placeholder="admin@gmail.com">`)}
        ${field('Password', `<input name="password" type="password" required class="${inputCls}" placeholder="••••••••">`)}
        <button class="mt-2 rounded-lg bg-ink px-5 py-2.5 font-medium text-paper hover:bg-ink/90">Log in</button>
        <p class="text-center text-sm text-muted">No account?
          <a href="#/register" class="font-medium text-accent underline">Sign up</a></p>
      </form>
    </section>`;

  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      const res = await api('/token', { method: 'POST', body: { email: f.email.value.trim(), password: f.password.value } });
      if (!res?.token) throw new ApiError('No token returned.', 500);
      Auth.login(res.token);
      toast(`Logged in as @${Auth.username}.`, 'ok');
      go('#/feed');
    } catch (err) { toast(err.message, 'err'); }
  });
}

/* ------------------------------- Register --------------------------------- */
const PW_RULES = [
  { test: (v) => v.length >= 8, label: 'At least 8 characters' },
  { test: (v) => /[A-Z]/.test(v), label: 'An uppercase letter' },
  { test: (v) => /[a-z]/.test(v), label: 'A lowercase letter' },
  { test: (v) => /[0-9]/.test(v), label: 'A number' },
  // Must match the backend regex's accepted set exactly: @ $ ! # % * ? &
  // (a broader /[^A-Za-z0-9]/ let users pick e.g. "_" and then get a 422).
  { test: (v) => /[@$!#%*?&]/.test(v), label: 'A special character (@ $ ! # % * ? &)' },
];

function viewRegister() {
  $app().innerHTML = `
    <section class="view-enter mx-auto max-w-lg">
      <h1 class="font-serif text-4xl font-bold">Create your account</h1>
      <p class="mt-1 text-muted">Join Inkwell to write, comment, and rate.</p>
      <form id="regForm" class="mt-6 flex flex-col gap-4 rounded-2xl border border-line bg-card p-6 shadow-card">
        <div class="grid gap-4 sm:grid-cols-2">
          ${field('First name', `<input name="firstName" required class="${inputCls}">`)}
          ${field('Last name', `<input name="lastName" required class="${inputCls}">`)}
        </div>
        ${field('Username', `<input name="username" required class="${inputCls}">`)}
        ${field('Email', `<input name="email" type="email" required class="${inputCls}">`)}
        ${field('Password', `<input name="password" type="password" required class="${inputCls}">`)}
        <ul id="pwRules" class="grid grid-cols-2 gap-1 text-xs text-muted">
          ${PW_RULES.map((r, i) => `<li data-rule="${i}" class="flex items-center gap-1.5"><span>○</span>${r.label}</li>`).join('')}
        </ul>
        ${field('Profile image <span class="font-normal text-muted">(optional · png/jpg/jpeg)</span>',
          `<input name="image" type="file" accept=".png,.jpg,.jpeg" class="${inputCls} file:mr-3 file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-paper">`)}
        <button id="regSubmit" disabled class="mt-2 rounded-lg bg-ink px-5 py-2.5 font-medium text-paper hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-40">Sign up</button>
        <p class="text-center text-sm text-muted">Already have an account?
          <a href="#/login" class="font-medium text-accent underline">Log in</a></p>
      </form>
    </section>`;

  const form = document.getElementById('regForm');
  const pw = form.password;
  const submit = document.getElementById('regSubmit');

  const validatePw = () => {
    const v = pw.value;
    let allOk = true;
    PW_RULES.forEach((r, i) => {
      const ok = r.test(v);
      allOk = allOk && ok;
      const li = form.querySelector(`[data-rule="${i}"]`);
      li.firstElementChild.textContent = ok ? '●' : '○';
      li.classList.toggle('text-emerald-600', ok);
      li.classList.toggle('text-muted', !ok);
    });
    submit.disabled = !allOk;
    return allOk;
  };
  pw.addEventListener('input', validatePw);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validatePw()) { toast('Password does not meet the requirements.', 'err'); return; }
    const fd = new FormData();
    fd.append('Username', form.username.value.trim());
    fd.append('FirstName', form.firstName.value.trim());
    fd.append('LastName', form.lastName.value.trim());
    fd.append('Email', form.email.value.trim());
    fd.append('Password', form.password.value);
    if (form.image.files[0]) fd.append('ImagePath', form.image.files[0]); // field name is ImagePath
    try {
      await api('/registration', { method: 'POST', form: fd });
      toast('Account created — please log in.', 'ok');
      go('#/login');
    } catch (err) { toast(err.message, 'err'); }
  });
}

/* ---------------------------- Profile (me / user) ------------------------- */
async function viewUser(id) {
  // #/me resolves the current user's id from the JWT.
  if (!id) {
    if (!Auth.isIn) { toast('Please log in.', 'err'); return go('#/login'); }
    id = Auth.claims.UserId;
  }
  $app().innerHTML = `<div class="view-enter">${spinner('Loading profile…')}</div>`;
  let u;
  try { u = await api(`/user/${id}`, { auth: true }); }
  catch (e) { $app().innerHTML = emptyState('Could not load user', e.message); return; }

  const section = (title, items, render) => `
    <div class="rounded-2xl border border-line bg-card p-5 shadow-card">
      <h3 class="font-serif text-lg font-bold">${title} <span class="text-sm font-normal text-muted">(${items?.length || 0})</span></h3>
      <ul class="mt-3 flex flex-col gap-2 text-sm">
        ${(items?.length ? items.map(render).join('') : `<li class="text-muted">None yet.</li>`)}
      </ul>
    </div>`;

  $app().innerHTML = `
    <section class="view-enter">
      <div class="flex flex-col items-center gap-4 rounded-2xl border border-line bg-card p-8 text-center shadow-card sm:flex-row sm:text-left">
        ${u.image
          ? `<img src="${imgUrl(u.image)}" class="h-24 w-24 rounded-full border border-line object-cover" onerror="this.replaceWith(avatarFallback('${escapeHtml((u.firstName||'?')[0])}'))">`
          : avatarFallback((u.firstName || '?')[0]).outerHTML}
        <div class="flex-1">
          <h1 class="font-serif text-3xl font-bold">${escapeHtml(u.firstName)} ${escapeHtml(u.lastName)}</h1>
          <p class="text-muted">@${escapeHtml(u.username)} · ${escapeHtml(u.email)}</p>
          <span class="mt-2 inline-block rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">${escapeHtml(u.role)}</span>
        </div>
      </div>

      <div class="mt-6 grid gap-5 md:grid-cols-3">
        ${section('Posts', u.posts, (p) => `<li class="border-b border-line pb-2 last:border-0"><strong>${escapeHtml(p.title)}</strong><br><span class="text-muted">${escapeHtml(p.contentExcerpt || '')}</span></li>`)}
        ${section('Comments', u.comments, (c) => `<li class="border-b border-line pb-2 last:border-0">“${escapeHtml(c.text)}”<br><span class="text-xs text-muted">on ${escapeHtml(c.postTitle)}</span></li>`)}
        ${section('Ratings', u.gradings, (g) => `<li class="flex items-center justify-between border-b border-line pb-2 last:border-0"><span class="truncate text-muted">${escapeHtml(g.postTitle)}</span><span class="ml-2 shrink-0 text-accent-ring">${'★'.repeat(g.grade)}</span></li>`)}
      </div>
    </section>`;
}
function avatarFallback(letter) {
  const d = document.createElement('div');
  d.className = 'grid h-24 w-24 place-items-center rounded-full bg-ink text-3xl font-bold text-paper';
  d.textContent = (letter || '?').toUpperCase();
  return d;
}

/* ----------------------------- Admin / Manage ----------------------------- */
function viewAdmin() {
  if (!Auth.isStaff) { toast('Admins & moderators only.', 'err'); return go('#/feed'); }

  $app().innerHTML = `
    <section class="view-enter">
      <h1 class="font-serif text-4xl font-bold">Management</h1>
      <p class="mt-1 text-muted">Categories, tags, users, and database seeding.</p>

      <!-- Seed -->
      <div class="mt-6 flex flex-col items-start justify-between gap-3 rounded-2xl border border-accent/30 bg-accent-soft/50 p-5 sm:flex-row sm:items-center">
        <div>
          <h2 class="font-serif text-xl font-bold text-accent">Seed the database</h2>
          <p class="text-sm text-accent/80">Populate roles, users, categories, tags, posts, comments & ratings.</p>
        </div>
        <button id="seedBtn" class="rounded-lg bg-accent px-5 py-2.5 font-medium text-white hover:bg-accent/90">Run seed</button>
      </div>

      <div class="mt-6 grid gap-6 lg:grid-cols-2">

        <!-- Categories -->
        <div class="rounded-2xl border border-line bg-card p-6 shadow-card">
          <h2 class="font-serif text-xl font-bold">Categories</h2>
          <form id="catCreate" class="mt-3 flex gap-2">
            <input name="name" required placeholder="New category name" class="${inputCls}">
            <button class="rounded-lg bg-ink px-4 text-sm font-medium text-paper hover:bg-ink/90">Add</button>
          </form>
          <div class="mt-4 border-t border-line pt-4">
            <p class="text-xs font-semibold uppercase tracking-wide text-muted">Look up / delete by ID</p>
            <form id="catLookup" class="mt-2 flex gap-2">
              <input name="id" type="number" min="1" required placeholder="Category ID" class="${inputCls}">
              <button class="rounded-lg border border-line px-4 text-sm font-medium hover:bg-line/60">View</button>
              <button type="button" id="catDelete" class="rounded-lg border border-red-200 px-4 text-sm font-medium text-red-700 hover:bg-red-50">Delete</button>
            </form>
            <div id="catResult" class="mt-3 text-sm"></div>
          </div>
        </div>

        <!-- Tags -->
        <div class="rounded-2xl border border-line bg-card p-6 shadow-card">
          <h2 class="font-serif text-xl font-bold">Tags</h2>
          <form id="tagCreate" class="mt-3 flex gap-2">
            <input name="name" required placeholder="New tag name" class="${inputCls}">
            <button class="rounded-lg bg-ink px-4 text-sm font-medium text-paper hover:bg-ink/90">Add</button>
          </form>
          <div class="mt-4 border-t border-line pt-4">
            <p class="text-xs font-semibold uppercase tracking-wide text-muted">Delete by ID</p>
            <form id="tagDelete" class="mt-2 flex gap-2">
              <input name="id" type="number" min="1" required placeholder="Tag ID" class="${inputCls}">
              <button class="rounded-lg border border-red-200 px-4 text-sm font-medium text-red-700 hover:bg-red-50">Delete</button>
            </form>
            <p class="mt-2 text-xs text-muted">The API has no tag-list endpoint, so manage tags by ID.</p>
          </div>
        </div>

        <!-- Users -->
        <div class="rounded-2xl border border-line bg-card p-6 shadow-card lg:col-span-2">
          <h2 class="font-serif text-xl font-bold">Users</h2>
          <div class="mt-3 grid gap-4 sm:grid-cols-3">
            <form id="userLookup" class="flex gap-2 sm:col-span-1">
              <input name="id" type="number" min="1" required placeholder="User ID" class="${inputCls}">
              <button class="rounded-lg border border-line px-4 text-sm font-medium hover:bg-line/60">View</button>
            </form>
            <form id="userPromote" class="flex gap-2 sm:col-span-1">
              <input name="id" type="number" min="1" required placeholder="User ID" class="${inputCls}">
              <button class="rounded-lg bg-ink px-4 text-sm font-medium text-paper hover:bg-ink/90">Promote</button>
            </form>
            <form id="userDelete" class="flex gap-2 sm:col-span-1">
              <input name="id" type="number" min="1" required placeholder="User ID" class="${inputCls}">
              <button class="rounded-lg border border-red-200 px-4 text-sm font-medium text-red-700 hover:bg-red-50">Delete</button>
            </form>
          </div>
          <p class="mt-2 text-xs text-muted">Note: the backend's role update only promotes <strong>Reader → Moderator</strong> (it ignores any other target role).</p>
          <div id="userResult" class="mt-4"></div>
        </div>
      </div>
    </section>`;

  wireAdmin();
}

function wireAdmin() {
  const guard = async (fn, okMsg) => { try { await fn(); if (okMsg) toast(okMsg, 'ok'); } catch (e) { toast(e.message, 'err'); } };

  // Seed
  document.getElementById('seedBtn').addEventListener('click', () =>
    guard(async () => { await api('/adddata', { method: 'POST' }); }, 'Database seeded.'));

  // Categories
  document.getElementById('catCreate').addEventListener('submit', (e) => {
    e.preventDefault(); const name = e.target.name.value.trim();
    guard(async () => { await api('/category', { method: 'POST', auth: true, body: { name } }); e.target.reset(); }, `Category “${name}” created.`);
  });
  document.getElementById('catLookup').addEventListener('submit', (e) => {
    e.preventDefault(); const id = e.target.id.value;
    guard(async () => {
      const c = await api(`/category/${id}`);
      document.getElementById('catResult').innerHTML = `
        <div class="rounded-lg border border-line bg-paper p-3">
          <p class="font-semibold">#${c.id} · ${escapeHtml(c.name)}</p>
          <p class="mt-1 text-xs text-muted">${(c.posts?.length || 0)} post(s)</p>
          <ul class="mt-2 list-disc pl-5 text-sm">${(c.posts || []).map((p) => `<li>${escapeHtml(p.title)}</li>`).join('') || '<li class="text-muted list-none">No posts</li>'}</ul>
        </div>`;
    });
  });
  document.getElementById('catDelete').addEventListener('click', () => {
    const id = document.querySelector('#catLookup [name="id"]').value;
    if (!id) return toast('Enter a category ID first.', 'err');
    if (!confirm(`Delete category #${id}?`)) return;
    guard(async () => { await api(`/category/${id}`, { method: 'DELETE', auth: true }); document.getElementById('catResult').innerHTML = ''; }, `Category #${id} deleted.`);
  });

  // Tags
  document.getElementById('tagCreate').addEventListener('submit', (e) => {
    e.preventDefault(); const name = e.target.name.value.trim();
    guard(async () => { await api('/tag', { method: 'POST', auth: true, body: { name } }); e.target.reset(); }, `Tag “${name}” created.`);
  });
  document.getElementById('tagDelete').addEventListener('submit', (e) => {
    e.preventDefault(); const id = e.target.id.value;
    if (!confirm(`Delete tag #${id}?`)) return;
    guard(async () => { await api(`/tag/${id}`, { method: 'DELETE', auth: true }); e.target.reset(); }, `Tag #${id} deleted.`);
  });

  // Users
  document.getElementById('userLookup').addEventListener('submit', (e) => {
    e.preventDefault(); const id = e.target.id.value;
    guard(async () => {
      const u = await api(`/user/${id}`, { auth: true });
      document.getElementById('userResult').innerHTML = `
        <div class="flex items-center gap-4 rounded-lg border border-line bg-paper p-4">
          ${u.image ? `<img src="${imgUrl(u.image)}" class="h-12 w-12 rounded-full object-cover" onerror="this.style.display='none'">` : ''}
          <div>
            <p class="font-semibold">${escapeHtml(u.firstName)} ${escapeHtml(u.lastName)} <span class="text-muted">@${escapeHtml(u.username)}</span></p>
            <p class="text-sm text-muted">${escapeHtml(u.email)} · role: <strong>${escapeHtml(u.role)}</strong> · id ${u.id}</p>
          </div>
          <a href="#/user/${u.id}" class="ml-auto text-sm font-medium text-accent underline">Full profile →</a>
        </div>`;
    });
  });
  document.getElementById('userPromote').addEventListener('submit', (e) => {
    e.preventDefault(); const id = Number(e.target.id.value);
    guard(async () => { await api('/user', { method: 'PATCH', auth: true, body: { userId: id } }); e.target.reset(); }, `User #${id} promoted to Moderator.`);
  });
  document.getElementById('userDelete').addEventListener('submit', (e) => {
    e.preventDefault(); const id = e.target.id.value;
    if (!confirm(`Delete user #${id}? This cannot be undone.`)) return;
    guard(async () => { await api(`/user/${id}`, { method: 'DELETE', auth: true }); e.target.reset(); document.getElementById('userResult').innerHTML = ''; }, `User #${id} deleted.`);
  });
}

/* Shared form helpers */
const inputCls = 'w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft';
const field = (label, control) =>
  `<label class="block"><span class="mb-1 block text-sm font-medium">${label}</span>${control}</label>`;

/* =============================================================================
   ROUTER  (hash-based view switching)
   ============================================================================ */
function router() {
  const hash = location.hash || '#/feed';
  const [, route, param] = hash.split('/'); // "#/post/3" -> ['#', 'post', '3']
  paintAuth();
  window.scrollTo(0, 0);

  switch (route) {
    case '': case undefined: case 'feed': viewFeed(); break;
    case 'post':     viewPost(param); break;
    case 'create':   viewCreate(); break;
    case 'login':    viewLogin(); break;
    case 'register': viewRegister(); break;
    case 'admin':    viewAdmin(); break;
    case 'me':       viewUser(null); break;
    case 'user':     viewUser(param); break;
    default:         $app().innerHTML = emptyState('Page not found', 'That route does not exist.');
  }
}

/* =============================================================================
   BOOTSTRAP
   ============================================================================ */
function initSettings() {
  const modal = document.getElementById('settingsModal');
  const input = document.getElementById('apiInput');
  const label = document.getElementById('apiLabel');
  label.textContent = API_URL;

  const open = () => { input.value = API_URL; modal.hidden = false; };
  const close = () => { modal.hidden = true; };

  document.getElementById('settingsBtn').addEventListener('click', open);
  document.getElementById('apiCancel').addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  document.getElementById('apiSave').addEventListener('click', () => {
    const v = input.value.trim().replace(/\/$/, '');
    if (!v) return;
    API_URL = v; localStorage.setItem('apiUrl', v); label.textContent = v;
    close(); toast('API URL updated.', 'ok'); router();
  });
}

function init() {
  initSettings();
  document.getElementById('logoutBtn').addEventListener('click', () => Auth.logout());
  window.addEventListener('hashchange', router);
  paintAuth();
  router();
}

document.addEventListener('DOMContentLoaded', init);
