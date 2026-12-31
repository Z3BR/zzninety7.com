import {
  OWNER_EMAIL,
  getStandaloneUrl,
  isEmbeddedPreview,
  signInWithGoogle,
  signOutUser
} from './firebase.js';
import { compressImageFile } from './data.js';
import {
  HANDLE_REGEX,
  addBlogComment,
  addWorkTip,
  checkHandleAvailable,
  claimMemberProfile,
  createBlogPost,
  createCommunityWork,
  deleteBlogComment,
  deleteBlogPost,
  deleteCommunityWork,
  deleteWorkTip,
  fetchBlogComments,
  fetchBlogPosts,
  fetchCommunityWorks,
  fetchMemberProfile,
  fetchWorkTips,
  normalizeHandle,
  togglePeerLike,
  updateMemberProfile
} from './communityData.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function safeHref(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (raw.startsWith('/') || raw.startsWith('#')) return raw;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatParagraphs(text) {
  return String(text || '')
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p.trim()).replaceAll('\n', '<br />')}</p>`)
    .join('');
}

export function initCommunity({ attachDialogLightDismissFallback, showGlobalAlert }) {
  const cState = {
    user: null,
    isOwner: false,
    member: null,
    works: [],
    posts: [],
    workFilter: 'All',
    blogFilter: 'All',
    pendingImageDataUrl: '',
    activeWorkId: null,
    activePostId: null,
    pendingActionAfterJoin: null
  };

  const dom = {
    memberTriggerBtn: document.getElementById('member-trigger-btn'),
    footerJoinBtn: document.getElementById('footer-join-btn'),
    shareWorkBtn: document.getElementById('share-work-btn'),
    newBlogBtn: document.getElementById('new-blog-btn'),
    communityFilters: document.getElementById('community-filters'),
    communityGrid: document.getElementById('community-grid'),
    blogFilters: document.getElementById('blog-filters'),
    blogList: document.getElementById('blog-list'),

    memberDialog: document.getElementById('member-dialog'),
    memberDialogTitle: document.getElementById('member-dialog-title'),
    memberSigninStep: document.getElementById('member-signin-step'),
    memberGoogleSigninBtn: document.getElementById('member-google-signin-btn'),
    memberStandaloneLink: document.getElementById('member-standalone-link'),
    memberAuthError: document.getElementById('member-auth-error'),
    memberProfileForm: document.getElementById('member-profile-form'),
    memberHandleInput: document.getElementById('member-handle-input'),
    memberHandleStatus: document.getElementById('member-handle-status'),
    memberNameInput: document.getElementById('member-name-input'),
    memberBioInput: document.getElementById('member-bio-input'),
    memberFormFeedback: document.getElementById('member-form-feedback'),
    memberSignoutBtn: document.getElementById('member-signout-btn'),
    memberSaveBtn: document.getElementById('member-save-btn'),

    shareWorkDialog: document.getElementById('share-work-dialog'),
    shareWorkAuthorLabel: document.getElementById('share-work-author-label'),
    shareWorkForm: document.getElementById('share-work-form'),
    cwPromptField: document.getElementById('cw-prompt-field'),
    cwImageFile: document.getElementById('cw-image-file'),
    cwImageUrl: document.getElementById('cw-image-url'),
    cwImagePreview: document.getElementById('cw-image-preview'),
    cwFormFeedback: document.getElementById('cw-form-feedback'),
    cwSubmitBtn: document.getElementById('cw-submit-btn'),

    workThreadDialog: document.getElementById('work-thread-dialog'),
    workThreadKicker: document.getElementById('work-thread-kicker'),
    workThreadTitle: document.getElementById('work-thread-title'),
    workThreadImg: document.getElementById('work-thread-img'),
    workThreadSummary: document.getElementById('work-thread-summary'),
    workThreadActions: document.getElementById('work-thread-actions'),
    workThreadPromptBox: document.getElementById('work-thread-prompt-box'),
    workThreadShowcaseNote: document.getElementById('work-thread-showcase-note'),
    workTipsSection: document.getElementById('work-tips-section'),
    workTipsList: document.getElementById('work-tips-list'),
    workTipForm: document.getElementById('work-tip-form'),
    tipFormFeedback: document.getElementById('tip-form-feedback'),
    tipSubmitBtn: document.getElementById('tip-submit-btn'),

    blogComposeDialog: document.getElementById('blog-compose-dialog'),
    blogComposeAuthorLabel: document.getElementById('blog-compose-author-label'),
    blogComposeForm: document.getElementById('blog-compose-form'),
    bpFormFeedback: document.getElementById('bp-form-feedback'),
    bpSubmitBtn: document.getElementById('bp-submit-btn'),

    blogThreadDialog: document.getElementById('blog-thread-dialog'),
    blogThreadKicker: document.getElementById('blog-thread-kicker'),
    blogThreadTitle: document.getElementById('blog-thread-title'),
    blogThreadBody: document.getElementById('blog-thread-body'),
    blogThreadActions: document.getElementById('blog-thread-actions'),
    blogCommentsList: document.getElementById('blog-comments-list'),
    blogCommentForm: document.getElementById('blog-comment-form'),
    blogCommentFeedback: document.getElementById('blog-comment-feedback'),
    blogCommentSubmitBtn: document.getElementById('blog-comment-submit-btn')
  };

  [
    dom.memberDialog,
    dom.shareWorkDialog,
    dom.workThreadDialog,
    dom.blogComposeDialog,
    dom.blogThreadDialog
  ].forEach(attachDialogLightDismissFallback);

  // Sync ARIA aria-invalid and aria-describedby with :user-invalid (Modern Web Guidance)
  const syncFieldAria = (input) => {
    if (!input?.matches?.('input, select, textarea')) return;
    const isInvalid = input.matches(':user-invalid');
    input.setAttribute('aria-invalid', isInvalid ? 'true' : 'false');
    const errorId = input.dataset?.error;
    if (!errorId) return;
    const ids = (input.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (isInvalid) ids.push(errorId);
    if (ids.length) input.setAttribute('aria-describedby', ids.join(' '));
    else input.removeAttribute('aria-describedby');
  };

  [dom.memberProfileForm, dom.shareWorkForm, dom.blogComposeForm].forEach((form) => {
    if (!form) return;
    form.querySelectorAll('input, select, textarea').forEach((el) =>
      el.setAttribute('aria-invalid', 'false')
    );
    form.addEventListener('blur', (e) => syncFieldAria(e.target), true);
    form.addEventListener('input', (e) => syncFieldAria(e.target));
    form.addEventListener('invalid', (e) => syncFieldAria(e.target), true);
  });

  function updateMemberButton() {
    if (cState.member?.handle) {
      dom.memberTriggerBtn.textContent = `@${cState.member.handle}`;
      dom.footerJoinBtn.textContent = `Member (@${cState.member.handle})`;
    } else if (cState.user) {
      dom.memberTriggerBtn.textContent = 'Claim @handle';
      dom.footerJoinBtn.textContent = 'Finish Joining';
    } else {
      dom.memberTriggerBtn.textContent = 'Join';
      dom.footerJoinBtn.textContent = 'Join Community';
    }
  }

  function renderMemberDialog() {
    dom.memberAuthError.hidden = true;
    dom.memberFormFeedback.textContent = '';
    if (isEmbeddedPreview()) {
      dom.memberStandaloneLink.href = getStandaloneUrl();
      dom.memberStandaloneLink.hidden = false;
    }

    if (!cState.user) {
      dom.memberDialogTitle.textContent = 'Join with your @handle';
      dom.memberSigninStep.hidden = false;
      dom.memberProfileForm.hidden = true;
      return;
    }

    dom.memberSigninStep.hidden = true;
    dom.memberProfileForm.hidden = false;

    if (cState.member) {
      dom.memberDialogTitle.textContent = `Member Profile (@${cState.member.handle})`;
      dom.memberHandleInput.value = cState.member.handle;
      dom.memberHandleInput.disabled = true;
      dom.memberHandleStatus.textContent = 'Your handle is reserved and linked to your posts.';
      dom.memberNameInput.value = cState.member.displayName || '';
      dom.memberBioInput.value = cState.member.bio || '';
      dom.memberSaveBtn.textContent = 'Save Profile';
    } else {
      dom.memberDialogTitle.textContent = 'Choose your unique @handle';
      dom.memberHandleInput.disabled = false;
      if (!dom.memberHandleInput.value) {
        const suggested =
          cState.user.email === OWNER_EMAIL
            ? 'zzninety7'
            : normalizeHandle(cState.user.displayName?.replaceAll(/\s+/g, '_') || '');
        if (HANDLE_REGEX.test(suggested)) {
          dom.memberHandleInput.value = suggested;
        }
      }
      if (!dom.memberNameInput.value) {
        dom.memberNameInput.value = cState.user.displayName || '';
      }
      dom.memberHandleStatus.textContent = '';
      dom.memberSaveBtn.textContent = 'Claim @handle & Join';
    }
  }

  function openMemberDialog(afterJoinCallback = null) {
    cState.pendingActionAfterJoin = afterJoinCallback;
    renderMemberDialog();
    if (!dom.memberDialog.open) {
      dom.memberDialog.showModal();
    }
  }

  function requireMember(action) {
    if (cState.user && cState.member?.handle) {
      action();
    } else {
      openMemberDialog(action);
    }
  }

  function renderCommunityWorks() {
    const filterOptions = [
      'All',
      'Open for Tips & Advice',
      'Simply Share',
      ...new Set(cState.works.map((w) => w.category).filter(Boolean))
    ];
    dom.communityFilters.innerHTML = filterOptions
      .map(
        (label) => `
        <button
          type="button"
          class="filter-btn"
          role="tab"
          aria-selected="${label === cState.workFilter ? 'true' : 'false'}"
          data-cw-filter="${escapeHtml(label)}"
        >${escapeHtml(label)}</button>`
      )
      .join('');

    dom.communityFilters.querySelectorAll('[data-cw-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cState.workFilter = btn.dataset.cwFilter;
        renderCommunityWorks();
      });
    });

    const filtered = cState.works.filter((w) => {
      if (cState.workFilter === 'All') return true;
      if (cState.workFilter === 'Open for Tips & Advice') return w.shareMode === 'feedback';
      if (cState.workFilter === 'Simply Share') return w.shareMode === 'showcase';
      return w.category === cState.workFilter;
    });

    if (!filtered.length) {
      dom.communityGrid.innerHTML = `
        <div class="empty-state">
          No community creations in this view yet. Click <strong>+ Share Creation</strong> to post yours!
        </div>`;
      return;
    }

    dom.communityGrid.innerHTML = filtered
      .map((item) => {
        const isFeedback = item.shareMode === 'feedback';
        const likedBy = Array.isArray(item.likedBy) ? item.likedBy : [];
        const hasLiked = Boolean(cState.user && likedBy.includes(cState.user.uid));
        const isMine = Boolean(cState.user && item.ownerId === cState.user.uid);
        const canDelete = isMine || cState.isOwner;
        const likes = Number(item.likesCount ?? likedBy.length);

        return `
          <article class="community-card">
            <button
              type="button"
              class="community-media-btn"
              data-open-cw="${escapeHtml(item.id)}"
              aria-label="Inspect ${escapeHtml(item.title)}"
            >
              <div class="card-media">
                <img
                  src="${escapeHtml(item.imageUrl)}"
                  alt="${escapeHtml(item.title)}"
                  loading="lazy"
                  width="640"
                  height="400"
                />
              </div>
            </button>
            <div class="work-body">
              <div class="meta-row">
                <span>@${escapeHtml(item.ownerHandle)} &middot; ${escapeHtml(item.category)}</span>
                <span class="mode-badge ${isFeedback ? 'is-feedback' : 'is-showcase'}">
                  ${isFeedback ? 'Open for Tips & Advice' : 'Simply Share'}
                </span>
              </div>
              <h3 class="card-title">${escapeHtml(item.title)}</h3>
              <p class="card-summary">${escapeHtml(item.summary)}</p>
              ${
                isFeedback && item.feedbackPrompt
                  ? `<p class="card-advice-hint"><strong>Looking for:</strong> ${escapeHtml(item.feedbackPrompt)}</p>`
                  : ''
              }
              <div class="card-footer">
                <button
                  type="button"
                  class="like-btn ${hasLiked ? 'is-liked' : ''}"
                  data-like-col="communityWorks"
                  data-like-id="${escapeHtml(item.id)}"
                  ${isMine ? 'disabled title="You cannot like your own creation"' : ''}
                >
                  <span aria-hidden="true">${hasLiked ? '&#x2665;' : '&#x2661;'}</span>
                  <span>${likes}</span>
                </button>
                <button type="button" class="card-link" data-open-cw="${escapeHtml(item.id)}">
                  ${isFeedback ? 'Tips &amp; Advice &rarr;' : 'View Details &rarr;'}
                </button>
              </div>
              ${
                canDelete
                  ? `<div class="owner-item-controls">
                      <button type="button" class="btn-micro btn-micro-danger" data-delete-cw="${escapeHtml(item.id)}">
                        Delete Creation
                      </button>
                    </div>`
                  : ''
              }
            </div>
          </article>`;
      })
      .join('');
  }

  function renderBlogPosts() {
    const topics = [
      'All',
      'General Chat',
      'Site Feedback',
      'Daycare Tracker',
      'Graphic Design',
      'App Ideas',
      'Show & Tell'
    ];
    dom.blogFilters.innerHTML = topics
      .map(
        (label) => `
        <button
          type="button"
          class="filter-btn"
          role="tab"
          aria-selected="${label === cState.blogFilter ? 'true' : 'false'}"
          data-blog-filter="${escapeHtml(label)}"
        >${escapeHtml(label)}</button>`
      )
      .join('');

    dom.blogFilters.querySelectorAll('[data-blog-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cState.blogFilter = btn.dataset.blogFilter;
        renderBlogPosts();
      });
    });

    const filtered =
      cState.blogFilter === 'All'
        ? cState.posts
        : cState.posts.filter((p) => p.topic === cState.blogFilter);

    if (!filtered.length) {
      dom.blogList.innerHTML = `
        <div class="empty-state">
          No discussions in this topic yet. Start the first thread!
        </div>`;
      return;
    }

    dom.blogList.innerHTML = filtered
      .map((post) => {
        const likedBy = Array.isArray(post.likedBy) ? post.likedBy : [];
        const hasLiked = Boolean(cState.user && likedBy.includes(cState.user.uid));
        const isMine = Boolean(cState.user && post.authorId === cState.user.uid);
        const canDelete = isMine || cState.isOwner;
        const likes = Number(post.likesCount ?? likedBy.length);
        const excerpt =
          post.body.length > 220 ? `${post.body.slice(0, 220).trim()}…` : post.body;

        return `
          <article class="blog-card">
            <div class="blog-card-main">
              <div class="blog-meta-line">
                <span class="version-pill">${escapeHtml(post.topic)}</span>
                ${post.projectTag ? `<span class="tag-chip">${escapeHtml(post.projectTag)}</span>` : ''}
                <span class="mono-meta">by @${escapeHtml(post.authorHandle)} &middot; ${escapeHtml(formatDate(post.createdAt))}</span>
              </div>
              <h3 class="blog-card-title">
                <button type="button" class="blog-title-btn" data-open-blog="${escapeHtml(post.id)}">
                  ${escapeHtml(post.title)}
                </button>
              </h3>
              <p class="blog-card-excerpt">${escapeHtml(excerpt)}</p>
              ${
                canDelete
                  ? `<div class="owner-item-controls">
                      <button type="button" class="btn-micro btn-micro-danger" data-delete-blog="${escapeHtml(post.id)}">
                        Delete Post
                      </button>
                    </div>`
                  : ''
              }
            </div>
            <div class="blog-card-actions">
              <button
                type="button"
                class="like-btn ${hasLiked ? 'is-liked' : ''}"
                data-like-col="blogPosts"
                data-like-id="${escapeHtml(post.id)}"
                ${isMine ? 'disabled title="You cannot like your own post"' : ''}
              >
                <span aria-hidden="true">${hasLiked ? '&#x2665;' : '&#x2661;'}</span>
                <span>${likes}</span>
              </button>
              <button type="button" class="btn-secondary" data-open-blog="${escapeHtml(post.id)}">
                Read &amp; Chat &rarr;
              </button>
            </div>
          </article>`;
      })
      .join('');
  }

  async function openWorkThread(workId) {
    const item = cState.works.find((w) => w.id === workId);
    if (!item) return;
    cState.activeWorkId = workId;
    const isFeedback = item.shareMode === 'feedback';
    const likedBy = Array.isArray(item.likedBy) ? item.likedBy : [];
    const hasLiked = Boolean(cState.user && likedBy.includes(cState.user.uid));
    const isMine = Boolean(cState.user && item.ownerId === cState.user.uid);
    const likes = Number(item.likesCount ?? likedBy.length);
    const href = safeHref(item.projectUrl);

    dom.workThreadKicker.textContent = `@${item.ownerHandle} · ${item.category} · ${
      isFeedback ? 'Open for Tips, Tricks & Advice' : 'Simply Share'
    }`;
    dom.workThreadTitle.textContent = item.title;
    dom.workThreadImg.src = item.imageUrl;
    dom.workThreadImg.alt = item.title;
    dom.workThreadSummary.textContent = item.summary;

    dom.workThreadActions.innerHTML = `
      <button
        type="button"
        class="like-btn ${hasLiked ? 'is-liked' : ''}"
        data-like-col="communityWorks"
        data-like-id="${escapeHtml(item.id)}"
        ${isMine ? 'disabled title="You cannot like your own creation"' : ''}
      >
        <span aria-hidden="true">${hasLiked ? '&#x2665;' : '&#x2661;'}</span>
        <span>${likes} ${likes === 1 ? 'Like' : 'Likes'}</span>
      </button>
      ${
        href
          ? `<a class="btn-secondary" href="${escapeHtml(href)}" ${
              href.startsWith('http') ? 'target="_blank" rel="noopener noreferrer"' : ''
            }>Open Link &nearr;</a>`
          : ''
      }
    `;

    if (isFeedback) {
      dom.workThreadShowcaseNote.hidden = true;
      dom.workTipsSection.hidden = false;
      if (item.feedbackPrompt) {
        dom.workThreadPromptBox.innerHTML = `<strong>Creator's Prompt:</strong> ${escapeHtml(item.feedbackPrompt)}`;
        dom.workThreadPromptBox.hidden = false;
      } else {
        dom.workThreadPromptBox.hidden = true;
      }
      dom.tipFormFeedback.textContent = '';
      await loadAndRenderTips(workId, item.ownerId);
    } else {
      dom.workThreadPromptBox.hidden = true;
      dom.workTipsSection.hidden = true;
      dom.workThreadShowcaseNote.hidden = false;
    }

    if (!dom.workThreadDialog.open) {
      dom.workThreadDialog.showModal();
    }
  }

  async function loadAndRenderTips(workId, workOwnerId) {
    dom.workTipsList.innerHTML = '<p class="mono-meta">Loading tips &amp; advice...</p>';
    try {
      const tips = await fetchWorkTips(workId);
      if (!tips.length) {
        dom.workTipsList.innerHTML =
          '<p class="thread-empty">Be the first to share a helpful tip, trick, advice, or encouragement!</p>';
        return;
      }
      dom.workTipsList.innerHTML = tips
        .map((tip) => {
          const canDelete =
            cState.isOwner ||
            (cState.user &&
              (tip.authorId === cState.user.uid || workOwnerId === cState.user.uid));
          return `
            <div class="thread-item">
              <div class="thread-item-head">
                <span class="tip-kind-badge">${escapeHtml(tip.kind)}</span>
                <span class="mono-meta">@${escapeHtml(tip.authorHandle)} &middot; ${escapeHtml(formatDate(tip.createdAt))}</span>
                ${
                  canDelete
                    ? `<button type="button" class="link-button mono-meta" data-delete-tip="${escapeHtml(tip.id)}">Remove</button>`
                    : ''
                }
              </div>
              <p class="thread-item-body">${escapeHtml(tip.body)}</p>
            </div>`;
        })
        .join('');
    } catch (err) {
      dom.workTipsList.innerHTML = `<p class="form-feedback">${escapeHtml(err.message)}</p>`;
    }
  }

  async function openBlogThread(postId) {
    const post = cState.posts.find((p) => p.id === postId);
    if (!post) return;
    cState.activePostId = postId;
    const likedBy = Array.isArray(post.likedBy) ? post.likedBy : [];
    const hasLiked = Boolean(cState.user && likedBy.includes(cState.user.uid));
    const isMine = Boolean(cState.user && post.authorId === cState.user.uid);
    const likes = Number(post.likesCount ?? likedBy.length);

    dom.blogThreadKicker.textContent = `${post.topic} · by @${post.authorHandle} · ${formatDate(post.createdAt)}`;
    dom.blogThreadTitle.textContent = post.title;
    dom.blogThreadBody.innerHTML = formatParagraphs(post.body);
    dom.blogThreadActions.innerHTML = `
      <button
        type="button"
        class="like-btn ${hasLiked ? 'is-liked' : ''}"
        data-like-col="blogPosts"
        data-like-id="${escapeHtml(post.id)}"
        ${isMine ? 'disabled title="You cannot like your own post"' : ''}
      >
        <span aria-hidden="true">${hasLiked ? '&#x2665;' : '&#x2661;'}</span>
        <span>${likes} ${likes === 1 ? 'Like' : 'Likes'}</span>
      </button>
      ${post.projectTag ? `<span class="tag-chip">${escapeHtml(post.projectTag)}</span>` : ''}
    `;

    dom.blogCommentFeedback.textContent = '';
    await loadAndRenderBlogComments(postId, post.authorId);

    if (!dom.blogThreadDialog.open) {
      dom.blogThreadDialog.showModal();
    }
  }

  async function loadAndRenderBlogComments(postId, postAuthorId) {
    dom.blogCommentsList.innerHTML = '<p class="mono-meta">Loading discussion...</p>';
    try {
      const comments = await fetchBlogComments(postId);
      if (!comments.length) {
        dom.blogCommentsList.innerHTML =
          '<p class="thread-empty">No replies yet &mdash; kick off the conversation below!</p>';
        return;
      }
      dom.blogCommentsList.innerHTML = comments
        .map((c) => {
          const canDelete =
            cState.isOwner ||
            (cState.user &&
              (c.authorId === cState.user.uid || postAuthorId === cState.user.uid));
          return `
            <div class="thread-item">
              <div class="thread-item-head">
                <span class="mono-meta"><strong>@${escapeHtml(c.authorHandle)}</strong> &middot; ${escapeHtml(formatDate(c.createdAt))}</span>
                ${
                  canDelete
                    ? `<button type="button" class="link-button mono-meta" data-delete-comment="${escapeHtml(c.id)}">Remove</button>`
                    : ''
                }
              </div>
              <p class="thread-item-body">${escapeHtml(c.body)}</p>
            </div>`;
        })
        .join('');
    } catch (err) {
      dom.blogCommentsList.innerHTML = `<p class="form-feedback">${escapeHtml(err.message)}</p>`;
    }
  }

  async function loadCommunityData() {
    try {
      const [works, posts] = await Promise.all([
        fetchCommunityWorks(cState.isOwner),
        fetchBlogPosts(cState.isOwner)
      ]);
      cState.works = works;
      cState.posts = posts;
      renderCommunityWorks();
      renderBlogPosts();
    } catch (err) {
      console.error('[community] Load failed:', err);
    }
  }

  // Event bindings
  dom.memberTriggerBtn.addEventListener('click', () => openMemberDialog(null));
  dom.footerJoinBtn.addEventListener('click', () => openMemberDialog(null));

  dom.memberGoogleSigninBtn.addEventListener('click', async () => {
    dom.memberAuthError.hidden = true;
    try {
      await signInWithGoogle();
    } catch (err) {
      const code = err?.code || '';
      if (
        ['auth/popup-blocked', 'auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/unauthorized-domain'].includes(code) ||
        isEmbeddedPreview()
      ) {
        dom.memberStandaloneLink.href = getStandaloneUrl();
        dom.memberStandaloneLink.hidden = false;
      }
      dom.memberAuthError.textContent = err?.message || 'Google Sign-In failed.';
      dom.memberAuthError.hidden = false;
    }
  });

  dom.memberSignoutBtn.addEventListener('click', async () => {
    await signOutUser();
    dom.memberDialog.close();
  });

  let handleCheckTimer = null;
  dom.memberHandleInput.addEventListener('input', () => {
    if (dom.memberHandleInput.disabled) return;
    const clean = normalizeHandle(dom.memberHandleInput.value);
    if (dom.memberHandleInput.value !== clean) {
      dom.memberHandleInput.value = clean;
    }
    clearTimeout(handleCheckTimer);
    if (!HANDLE_REGEX.test(clean)) {
      dom.memberHandleStatus.textContent = '';
      return;
    }
    dom.memberHandleStatus.textContent = 'Checking availability...';
    handleCheckTimer = setTimeout(async () => {
      try {
        const res = await checkHandleAvailable(clean);
        if (normalizeHandle(dom.memberHandleInput.value) !== res.handle) return;
        dom.memberHandleStatus.textContent = res.reserved
          ? `@${res.handle} is reserved for the site studio.`
          : res.available
          ? `@${res.handle} is available!`
          : `@${res.handle} is already taken.`;
      } catch {
        dom.memberHandleStatus.textContent = '';
      }
    }, 350);
  });

  dom.memberProfileForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!dom.memberProfileForm.reportValidity()) return;
    dom.memberSaveBtn.disabled = true;
    dom.memberFormFeedback.textContent = 'Saving...';

    try {
      const fd = new FormData(dom.memberProfileForm);
      if (cState.member) {
        await updateMemberProfile({
          displayName: fd.get('displayName'),
          bio: fd.get('bio')
        });
        cState.member = {
          ...cState.member,
          displayName: String(fd.get('displayName') || '').trim(),
          bio: String(fd.get('bio') || '').trim()
        };
      } else {
        cState.member = await claimMemberProfile({
          handle: fd.get('handle'),
          displayName: fd.get('displayName'),
          bio: fd.get('bio')
        });
      }
      updateMemberButton();
      dom.memberDialog.close();
      const next = cState.pendingActionAfterJoin;
      cState.pendingActionAfterJoin = null;
      if (typeof next === 'function') next();
    } catch (err) {
      dom.memberFormFeedback.textContent = err.message || 'Could not save profile.';
    } finally {
      dom.memberSaveBtn.disabled = false;
    }
  });

  // Share Creation modal
  dom.shareWorkBtn.addEventListener('click', () => {
    requireMember(() => {
      dom.shareWorkForm.reset();
      cState.pendingImageDataUrl = '';
      dom.cwImagePreview.hidden = true;
      dom.cwPromptField.hidden = false;
      dom.cwFormFeedback.textContent = '';
      dom.shareWorkAuthorLabel.textContent = `Sharing as @${cState.member.handle}`;
      dom.shareWorkDialog.showModal();
    });
  });

  dom.shareWorkForm.querySelectorAll('input[name="shareMode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      dom.cwPromptField.hidden = radio.value !== 'feedback';
    });
  });

  dom.cwImageFile.addEventListener('change', async () => {
    const file = dom.cwImageFile.files?.[0];
    if (!file) return;
    dom.cwFormFeedback.textContent = 'Compressing image...';
    try {
      const compressed = await compressImageFile(file);
      cState.pendingImageDataUrl = compressed;
      dom.cwImageUrl.value = compressed;
      dom.cwImagePreview.src = compressed;
      dom.cwImagePreview.hidden = false;
      dom.cwFormFeedback.textContent = 'Image ready to publish.';
    } catch (err) {
      dom.cwFormFeedback.textContent = err.message;
    }
  });

  dom.cwImageUrl.addEventListener('input', () => {
    const val = dom.cwImageUrl.value.trim();
    cState.pendingImageDataUrl = val;
    if (val) {
      dom.cwImagePreview.src = val;
      dom.cwImagePreview.hidden = false;
    } else {
      dom.cwImagePreview.hidden = true;
    }
  });

  dom.shareWorkForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!cState.member?.handle) return;
    const fd = new FormData(dom.shareWorkForm);
    const title = String(fd.get('title') || '').trim();
    const summary = String(fd.get('summary') || '').trim();
    const imageUrl = String(cState.pendingImageDataUrl || fd.get('imageUrl') || '').trim();
    if (!title || !summary || !imageUrl) {
      dom.cwFormFeedback.textContent = 'Title, description, and an uploaded or linked image are required.';
      return;
    }

    dom.cwSubmitBtn.disabled = true;
    dom.cwFormFeedback.textContent = 'Publishing...';
    try {
      await createCommunityWork(
        {
          title,
          category: fd.get('category'),
          projectUrl: fd.get('projectUrl'),
          shareMode: fd.get('shareMode'),
          feedbackPrompt: fd.get('feedbackPrompt'),
          summary,
          imageUrl
        },
        cState.member.handle
      );
      await loadCommunityData();
      dom.shareWorkDialog.close();
    } catch (err) {
      dom.cwFormFeedback.textContent = err.message || 'Could not publish creation.';
    } finally {
      dom.cwSubmitBtn.disabled = false;
    }
  });

  // Post Tip / Advice on a feedback creation
  dom.workTipForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!cState.activeWorkId) return;
    const fd = new FormData(dom.workTipForm);
    const kind = String(fd.get('kind') || 'Tip');
    const body = String(fd.get('body') || '').trim();
    if (!body) return;

    requireMember(async () => {
      dom.tipSubmitBtn.disabled = true;
      dom.tipFormFeedback.textContent = 'Posting...';
      try {
        await addWorkTip(cState.activeWorkId, { kind, body }, cState.member.handle);
        dom.workTipForm.reset();
        dom.tipFormFeedback.textContent = 'Shared!';
        const item = cState.works.find((w) => w.id === cState.activeWorkId);
        await loadAndRenderTips(cState.activeWorkId, item?.ownerId);
      } catch (err) {
        dom.tipFormFeedback.textContent = err.message || 'Could not post feedback.';
      } finally {
        dom.tipSubmitBtn.disabled = false;
      }
    });
  });

  // Blog compose modal
  dom.newBlogBtn.addEventListener('click', () => {
    requireMember(() => {
      dom.blogComposeForm.reset();
      dom.bpFormFeedback.textContent = '';
      dom.blogComposeAuthorLabel.textContent = `Posting as @${cState.member.handle}`;
      dom.blogComposeDialog.showModal();
    });
  });

  dom.blogComposeForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!cState.member?.handle) return;
    if (!dom.blogComposeForm.reportValidity()) return;
    const fd = new FormData(dom.blogComposeForm);
    dom.bpSubmitBtn.disabled = true;
    dom.bpFormFeedback.textContent = 'Publishing...';
    try {
      await createBlogPost(
        {
          title: fd.get('title'),
          topic: fd.get('topic'),
          projectTag: fd.get('projectTag'),
          body: fd.get('body')
        },
        cState.member.handle
      );
      await loadCommunityData();
      dom.blogComposeDialog.close();
    } catch (err) {
      dom.bpFormFeedback.textContent = err.message || 'Could not publish discussion.';
    } finally {
      dom.bpSubmitBtn.disabled = false;
    }
  });

  // Post Blog Comment
  dom.blogCommentForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!cState.activePostId) return;
    const fd = new FormData(dom.blogCommentForm);
    const body = String(fd.get('body') || '').trim();
    if (!body) return;

    requireMember(async () => {
      dom.blogCommentSubmitBtn.disabled = true;
      dom.blogCommentFeedback.textContent = 'Posting...';
      try {
        await addBlogComment(cState.activePostId, body, cState.member.handle);
        dom.blogCommentForm.reset();
        dom.blogCommentFeedback.textContent = 'Reply posted!';
        const post = cState.posts.find((p) => p.id === cState.activePostId);
        await loadAndRenderBlogComments(cState.activePostId, post?.authorId);
      } catch (err) {
        dom.blogCommentFeedback.textContent = err.message || 'Could not post reply.';
      } finally {
        dom.blogCommentSubmitBtn.disabled = false;
      }
    });
  });

  // Delegated clicks for community cards, likes, blog threads, and deletions
  document.addEventListener('click', async (event) => {
    const openCwBtn = event.target.closest('[data-open-cw]');
    if (openCwBtn) {
      await openWorkThread(openCwBtn.dataset.openCw);
      return;
    }

    const openBlogBtn = event.target.closest('[data-open-blog]');
    if (openBlogBtn) {
      await openBlogThread(openBlogBtn.dataset.openBlog);
      return;
    }

    const likeBtn = event.target.closest('[data-like-col]');
    if (likeBtn && !likeBtn.disabled) {
      const col = likeBtn.dataset.likeCol;
      const id = likeBtn.dataset.likeId;
      if (!cState.user) {
        openMemberDialog(null);
        return;
      }
      const list = col === 'communityWorks' ? cState.works : cState.posts;
      const item = list.find((entry) => entry.id === id);
      if (!item) return;
      likeBtn.disabled = true;
      try {
        const res = await togglePeerLike(col, item);
        item.likedBy = res.likedBy;
        item.likesCount = res.likesCount;
        renderCommunityWorks();
        renderBlogPosts();
        if (col === 'communityWorks' && dom.workThreadDialog.open && cState.activeWorkId === id) {
          await openWorkThread(id);
        }
        if (col === 'blogPosts' && dom.blogThreadDialog.open && cState.activePostId === id) {
          await openBlogThread(id);
        }
      } catch (err) {
        showGlobalAlert(err.message || 'Could not update like.');
      } finally {
        likeBtn.disabled = false;
      }
      return;
    }

    const delCw = event.target.closest('[data-delete-cw]');
    if (delCw) {
      if (!window.confirm('Delete this community creation permanently?')) return;
      try {
        await deleteCommunityWork(delCw.dataset.deleteCw);
        await loadCommunityData();
      } catch (err) {
        showGlobalAlert(err.message || 'Could not delete creation.');
      }
      return;
    }

    const delBlog = event.target.closest('[data-delete-blog]');
    if (delBlog) {
      if (!window.confirm('Delete this blog discussion permanently?')) return;
      try {
        await deleteBlogPost(delBlog.dataset.deleteBlog);
        await loadCommunityData();
      } catch (err) {
        showGlobalAlert(err.message || 'Could not delete blog post.');
      }
      return;
    }

    const delTip = event.target.closest('[data-delete-tip]');
    if (delTip && cState.activeWorkId) {
      try {
        await deleteWorkTip(cState.activeWorkId, delTip.dataset.deleteTip);
        const item = cState.works.find((w) => w.id === cState.activeWorkId);
        await loadAndRenderTips(cState.activeWorkId, item?.ownerId);
      } catch (err) {
        showGlobalAlert(err.message || 'Could not remove feedback.');
      }
      return;
    }

    const delComment = event.target.closest('[data-delete-comment]');
    if (delComment && cState.activePostId) {
      try {
        await deleteBlogComment(cState.activePostId, delComment.dataset.deleteComment);
        const post = cState.posts.find((p) => p.id === cState.activePostId);
        await loadAndRenderBlogComments(cState.activePostId, post?.authorId);
      } catch (err) {
        showGlobalAlert(err.message || 'Could not remove reply.');
      }
    }
  });

  // Initial public load
  loadCommunityData();

  return {
    async onAuthChanged(user, isOwner) {
      cState.user = user;
      cState.isOwner = isOwner;
      cState.member = user ? await fetchMemberProfile(user.uid) : null;
      updateMemberButton();
      if (dom.memberDialog.open) {
        renderMemberDialog();
      }
      await loadCommunityData();
    }
  };
}
