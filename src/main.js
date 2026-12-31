import {
  OWNER_EMAIL,
  auth,
  ensureLocalhostOrigin,
  getStandaloneUrl,
  isEmbeddedPreview,
  isOwnerUser,
  signInWithGoogle,
  signOutUser,
  subscribeAuth
} from './firebase.js';
import {
  compressImageFile,
  createPortfolioItem,
  deletePortfolioItem,
  fetchFullPortfolio,
  recordAppDownload,
  saveSiteProfile,
  seedStarterPortfolioFromClient,
  updatePortfolioItem
} from './data.js';
import { initCommunity } from './communityUi.js';

const state = {
  user: null,
  isOwner: false,
  profile: null,
  projects: [],
  designs: [],
  apps: [],
  photos: [],
  filters: {
    work: 'All',
    design: 'All',
    photo: 'All'
  },
  studioTab: 'photo',
  editingItem: null,
  pendingImageDataUrl: '',
  lightboxItems: [],
  lightboxIndex: 0,
  pendingDelete: null
};

const el = {
  navBrand: document.getElementById('nav-brand-name'),
  footerBrand: document.getElementById('footer-brand'),
  footerYear: document.getElementById('footer-year'),
  studioTriggerBtn: document.getElementById('studio-trigger-btn'),
  footerStudioBtn: document.getElementById('footer-studio-btn'),
  ownerRibbon: document.getElementById('owner-ribbon'),
  ownerRibbonText: document.getElementById('owner-ribbon-text'),
  signOutBtn: document.getElementById('sign-out-btn'),
  heroAvailability: document.getElementById('hero-availability'),
  heroHeadline: document.getElementById('hero-headline'),
  heroSubheadline: document.getElementById('hero-subheadline'),
  heroImage: document.getElementById('hero-image'),
  heroCaption: document.getElementById('hero-caption'),
  metricProjects: document.getElementById('metric-projects'),
  metricDesigns: document.getElementById('metric-designs'),
  metricApps: document.getElementById('metric-apps'),
  metricPhotos: document.getElementById('metric-photos'),
  globalAlert: document.getElementById('global-alert'),
  workFilters: document.getElementById('work-filters'),
  workGrid: document.getElementById('work-grid'),
  designFilters: document.getElementById('design-filters'),
  designGrid: document.getElementById('design-grid'),
  appsList: document.getElementById('apps-list'),
  photoFilters: document.getElementById('photo-filters'),
  photoGrid: document.getElementById('photo-grid'),
  aboutLocation: document.getElementById('about-location'),
  aboutBio: document.getElementById('about-bio'),
  contactLinks: document.getElementById('contact-links'),
  lightboxDialog: document.getElementById('lightbox-dialog'),
  lightboxCounter: document.getElementById('lightbox-counter'),
  lightboxImg: document.getElementById('lightbox-img'),
  lightboxKicker: document.getElementById('lightbox-kicker'),
  lightboxTitle: document.getElementById('lightbox-title'),
  lightboxNotes: document.getElementById('lightbox-notes'),
  lightboxMeta: document.getElementById('lightbox-meta'),
  lightboxPrev: document.getElementById('lightbox-prev'),
  lightboxNext: document.getElementById('lightbox-next'),
  detailDialog: document.getElementById('detail-dialog'),
  detailKicker: document.getElementById('detail-kicker'),
  detailTitle: document.getElementById('detail-title'),
  detailBody: document.getElementById('detail-body'),
  studioDialog: document.getElementById('studio-dialog'),
  studioTitle: document.getElementById('studio-title'),
  studioAuthView: document.getElementById('studio-auth-view'),
  studioAuthMessage: document.getElementById('studio-auth-message'),
  studioAuthError: document.getElementById('studio-auth-error'),
  googleSigninBtn: document.getElementById('google-signin-btn'),
  openStandaloneLink: document.getElementById('open-standalone-link'),
  studioEditorView: document.getElementById('studio-editor-view'),
  studioStatsView: document.getElementById('studio-stats-view'),
  studioForm: document.getElementById('studio-form'),
  studioFormFields: document.getElementById('studio-form-fields'),
  studioFormFeedback: document.getElementById('studio-form-feedback'),
  studioSubmitBtn: document.getElementById('studio-submit-btn'),
  studioSeedBtn: document.getElementById('studio-seed-btn'),
  confirmDialog: document.getElementById('confirm-dialog'),
  confirmMessage: document.getElementById('confirm-message'),
  confirmDeleteBtn: document.getElementById('confirm-delete-btn')
};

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
  if (raw.startsWith('/') || raw.startsWith('#') || raw.startsWith('mailto:')) {
    return raw;
  }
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

function showGlobalAlert(message) {
  if (!message) {
    el.globalAlert.hidden = true;
    el.globalAlert.textContent = '';
    return;
  }
  el.globalAlert.textContent = message;
  el.globalAlert.hidden = false;
}

// Safari light-dismiss fallback per Modern Web Guidance (<dialog closedby="any">)
function attachDialogLightDismissFallback(dialog) {
  if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inside =
      rect.top <= event.clientY &&
      event.clientY <= rect.top + rect.height &&
      rect.left <= event.clientX &&
      event.clientX <= rect.left + rect.width;
    if (!inside) {
      dialog.close();
    }
  });
}

function renderProfile() {
  const p = state.profile;
  if (!p) {
    el.aboutBio.textContent =
      'Sign in via Owner Studio to publish your bio, photos, graphic design pieces, and downloadable applications.';
    return;
  }
  el.navBrand.textContent = p.brandName || 'zzninety7';
  el.footerBrand.textContent = p.brandName || 'zzninety7';
  el.heroAvailability.textContent = p.availability || 'Independent Studio · Portfolio & Archive';
  el.heroHeadline.textContent = p.headline || 'Software, graphic design, and quiet visual studies.';
  el.heroSubheadline.textContent = p.subheadline || '';
  if (p.heroImageUrl) {
    el.heroImage.src = p.heroImageUrl;
  }
  el.heroCaption.textContent = p.heroCaption || '';
  el.aboutLocation.textContent = p.location || 'United States';
  el.aboutBio.textContent = p.aboutBio || '';

  const links = [];
  if (p.contactEmail) {
    links.push(
      `<li><a href="mailto:${escapeHtml(p.contactEmail)}">${escapeHtml(p.contactEmail)}</a></li>`
    );
  }
  const gh = safeHref(p.githubUrl);
  if (gh) {
    links.push(
      `<li><a href="${escapeHtml(gh)}" target="_blank" rel="noopener noreferrer">GitHub</a></li>`
    );
  }
  const ig = safeHref(p.instagramUrl);
  if (ig) {
    links.push(
      `<li><a href="${escapeHtml(ig)}" target="_blank" rel="noopener noreferrer">Portfolio / Social</a></li>`
    );
  }
  el.contactLinks.innerHTML = links.length
    ? links.join('')
    : '<li>Add contact links in Owner Studio</li>';
}

function renderMetrics() {
  el.metricProjects.textContent = String(state.projects.length).padStart(2, '0');
  el.metricDesigns.textContent = String(state.designs.length).padStart(2, '0');
  el.metricApps.textContent = String(state.apps.length).padStart(2, '0');
  el.metricPhotos.textContent = String(state.photos.length).padStart(2, '0');
}

function renderFilterButtons(container, items, field, activeValue, onSelect) {
  const unique = ['All', ...new Set(items.map((item) => item[field]).filter(Boolean))];
  container.innerHTML = unique
    .map(
      (label) => `
      <button
        type="button"
        class="filter-btn"
        role="tab"
        aria-selected="${label === activeValue ? 'true' : 'false'}"
        data-filter="${escapeHtml(label)}"
      >
        ${escapeHtml(label)}
      </button>`
    )
    .join('');

  container.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => onSelect(btn.dataset.filter));
  });
}

function ownerControlsMarkup(collectionName, id, label) {
  if (!state.isOwner) return '';
  return `
    <div class="owner-item-controls">
      <button type="button" class="btn-micro" data-edit-col="${collectionName}" data-edit-id="${escapeHtml(id)}">
        Edit
      </button>
      <button
        type="button"
        class="btn-micro btn-micro-danger"
        data-delete-col="${collectionName}"
        data-delete-id="${escapeHtml(id)}"
        data-delete-label="${escapeHtml(label)}"
      >
        Delete
      </button>
    </div>`;
}

function renderWork() {
  renderFilterButtons(el.workFilters, state.projects, 'category', state.filters.work, (val) => {
    state.filters.work = val;
    renderWork();
  });

  const filtered =
    state.filters.work === 'All'
      ? state.projects
      : state.projects.filter((p) => p.category === state.filters.work);

  if (!filtered.length) {
    el.workGrid.innerHTML = `
      <div class="empty-state">
        No projects published in this category yet.
      </div>`;
    return;
  }

  el.workGrid.innerHTML = filtered
    .map((item) => {
      const tags = String(item.tags || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const href = safeHref(item.projectUrl);
      return `
        <article class="work-card">
          <div class="card-media">
            <img
              src="${escapeHtml(item.imageUrl)}"
              alt="${escapeHtml(item.title)}"
              loading="lazy"
              width="640"
              height="400"
            />
          </div>
          <div class="work-body">
            <div class="meta-row">
              <span>${escapeHtml(item.category)}</span>
              <span>${escapeHtml(item.year)}</span>
            </div>
            <h3 class="card-title">${escapeHtml(item.title)}</h3>
            <p class="card-summary">${escapeHtml(item.summary)}</p>
            ${
              tags.length
                ? `<div class="tag-row">${tags
                    .map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`)
                    .join('')}</div>`
                : ''
            }
            <div class="card-footer">
              <button type="button" class="card-link" data-open-work="${escapeHtml(item.id)}">
                Read Notes &rarr;
              </button>
              ${
                href
                  ? `<a class="card-link" href="${escapeHtml(href)}" ${
                      href.startsWith('http') ? 'target="_blank" rel="noopener noreferrer"' : ''
                    }>Open &nearr;</a>`
                  : ''
              }
            </div>
            ${ownerControlsMarkup('projects', item.id, item.title)}
          </div>
        </article>`;
    })
    .join('');
}

function renderDesigns() {
  renderFilterButtons(
    el.designFilters,
    state.designs,
    'discipline',
    state.filters.design,
    (val) => {
      state.filters.design = val;
      renderDesigns();
    }
  );

  const filtered =
    state.filters.design === 'All'
      ? state.designs
      : state.designs.filter((d) => d.discipline === state.filters.design);

  if (!filtered.length) {
    el.designGrid.innerHTML = `
      <div class="empty-state">
        No graphic design pieces in this discipline yet.
      </div>`;
    return;
  }

  el.designGrid.innerHTML = filtered
    .map(
      (item, idx) => `
      <article class="design-card">
        <button
          type="button"
          class="design-media-btn"
          data-lightbox-group="designs"
          data-lightbox-index="${idx}"
          aria-label="Inspect ${escapeHtml(item.title)}"
        >
          <div class="design-media ${item.aspect === 'portrait' ? 'is-portrait' : ''}">
            <img
              src="${escapeHtml(item.imageUrl)}"
              alt="${escapeHtml(item.title)}"
              loading="lazy"
              width="600"
              height="${item.aspect === 'portrait' ? '750' : '450'}"
            />
          </div>
        </button>
        <div class="design-body">
          <div class="meta-row">
            <span>${escapeHtml(item.discipline)}</span>
            <span>${escapeHtml(item.year)}</span>
          </div>
          <h3 class="card-title">${escapeHtml(item.title)}</h3>
          ${item.medium ? `<p class="design-medium">${escapeHtml(item.medium)}</p>` : ''}
          ${ownerControlsMarkup('designs', item.id, item.title)}
        </div>
      </article>`
    )
    .join('');
}

function renderApps() {
  if (!state.apps.length) {
    el.appsList.innerHTML = `
      <div class="empty-state">
        No applications published yet. Sign in via Owner Studio to add your first downloadable release.
      </div>`;
    return;
  }

  el.appsList.innerHTML = state.apps
    .map((app) => {
      const downloadHref = safeHref(app.downloadUrl);
      const sourceHref = safeHref(app.sourceUrl);
      const dlCount = Number(app.downloads || 0).toLocaleString();
      return `
        <article class="app-row">
          <div>
            <div class="app-heading-line">
              <h3 class="app-name">${escapeHtml(app.name)}</h3>
              <span class="version-pill">${escapeHtml(app.version)}</span>
            </div>
            <p class="app-tagline">${escapeHtml(app.tagline)}</p>
            <div class="app-specs">
              <span>${escapeHtml(app.platform)}</span>
              ${app.fileSize ? `<span>${escapeHtml(app.fileSize)}</span>` : ''}
              ${app.releaseDate ? `<span>Released ${escapeHtml(app.releaseDate)}</span>` : ''}
              <span data-app-count="${escapeHtml(app.id)}">${dlCount} downloads</span>
            </div>
            ${ownerControlsMarkup('apps', app.id, app.name)}
          </div>
          <div class="app-actions">
            <button type="button" class="btn-secondary" data-open-app="${escapeHtml(app.id)}">
              Release Notes
            </button>
            ${
              sourceHref
                ? `<a class="btn-ghost" href="${escapeHtml(sourceHref)}" target="_blank" rel="noopener noreferrer">Source</a>`
                : ''
            }
            ${
              downloadHref
                ? `<a
                    class="btn-primary"
                    href="${escapeHtml(downloadHref)}"
                    download
                    data-download-app="${escapeHtml(app.id)}"
                    ${downloadHref.startsWith('http') ? 'target="_blank" rel="noopener noreferrer"' : ''}
                  >
                    Download &darr;
                  </a>`
                : ''
            }
          </div>
        </article>`;
    })
    .join('');
}

function renderPhotos() {
  renderFilterButtons(el.photoFilters, state.photos, 'series', state.filters.photo, (val) => {
    state.filters.photo = val;
    renderPhotos();
  });

  const filtered =
    state.filters.photo === 'All'
      ? state.photos
      : state.photos.filter((p) => p.series === state.filters.photo);

  if (!filtered.length) {
    el.photoGrid.innerHTML = `
      <div class="empty-state">
        No photographs in this series yet.
      </div>`;
    return;
  }

  el.photoGrid.innerHTML = filtered
    .map(
      (item, idx) => `
      <article class="photo-card">
        <button
          type="button"
          class="photo-media-btn"
          data-lightbox-group="photos"
          data-lightbox-index="${idx}"
          aria-label="Inspect photograph ${escapeHtml(item.title)}"
        >
          <div class="photo-media">
            <img
              src="${escapeHtml(item.imageUrl)}"
              alt="${escapeHtml(item.title)}"
              loading="lazy"
              width="640"
              height="480"
            />
          </div>
        </button>
        <div class="photo-body">
          <div class="meta-row">
            <span>${escapeHtml(item.series || 'Journal')}</span>
            <span>${escapeHtml(item.capturedDate || '')}</span>
          </div>
          <h3 class="photo-title">${escapeHtml(item.title)}</h3>
          ${item.caption ? `<p class="photo-caption">${escapeHtml(item.caption)}</p>` : ''}
          ${ownerControlsMarkup('photos', item.id, item.title)}
        </div>
      </article>`
    )
    .join('');
}

function renderAll() {
  renderProfile();
  renderMetrics();
  renderWork();
  renderDesigns();
  renderApps();
  renderPhotos();
}

function openLightbox(group, index) {
  let items = [];
  if (group === 'designs') {
    const filtered =
      state.filters.design === 'All'
        ? state.designs
        : state.designs.filter((d) => d.discipline === state.filters.design);
    items = filtered.map((d) => ({
      imageUrl: d.imageUrl,
      kicker: `${d.discipline || 'Graphic Design'} · ${d.year || ''}`,
      title: d.title,
      notes: d.notes || '',
      meta: [
        ['Medium', d.medium],
        ['Dimensions', d.dimensions],
        ['Year', d.year]
      ].filter(([, v]) => Boolean(v))
    }));
  } else {
    const filtered =
      state.filters.photo === 'All'
        ? state.photos
        : state.photos.filter((p) => p.series === state.filters.photo);
    items = filtered.map((p) => ({
      imageUrl: p.imageUrl,
      kicker: `${p.series || 'Photography'} · ${p.capturedDate || ''}`,
      title: p.title,
      notes: p.caption || '',
      meta: [
        ['Location', p.location],
        ['Camera / Optics', p.camera],
        ['Captured', p.capturedDate]
      ].filter(([, v]) => Boolean(v))
    }));
  }

  if (!items.length) return;
  state.lightboxItems = items;
  state.lightboxIndex = Math.max(0, Math.min(index, items.length - 1));
  updateLightboxView();
  if (!el.lightboxDialog.open) {
    el.lightboxDialog.showModal();
  }
}

function updateLightboxView() {
  const item = state.lightboxItems[state.lightboxIndex];
  if (!item) return;
  const total = state.lightboxItems.length;
  el.lightboxCounter.textContent = `${String(state.lightboxIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
  el.lightboxImg.src = item.imageUrl;
  el.lightboxImg.alt = item.title;
  el.lightboxKicker.textContent = item.kicker;
  el.lightboxTitle.textContent = item.title;
  el.lightboxNotes.textContent = item.notes;
  el.lightboxMeta.innerHTML = item.meta
    .map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`)
    .join('');
}

function openWorkDetail(id) {
  const item = state.projects.find((p) => p.id === id);
  if (!item) return;
  const href = safeHref(item.projectUrl);
  el.detailKicker.textContent = `${item.category} · ${item.year}`;
  el.detailTitle.textContent = item.title;
  el.detailBody.innerHTML = `
    <img src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.title)}" style="border-radius: 6px; border: 1px solid var(--line-hairline); max-height: 340px; width: 100%; object-fit: cover;" />
    <p>${escapeHtml(item.details || item.summary)}</p>
    ${
      href
        ? `<div><a class="btn-primary" href="${escapeHtml(href)}" ${
            href.startsWith('http') ? 'target="_blank" rel="noopener noreferrer"' : ''
          }>Visit Project &nearr;</a></div>`
        : ''
    }
  `;
  el.detailDialog.showModal();
}

function openAppDetail(id) {
  const app = state.apps.find((a) => a.id === id);
  if (!app) return;
  const downloadHref = safeHref(app.downloadUrl);
  el.detailKicker.textContent = `${app.version} · ${app.platform}`;
  el.detailTitle.textContent = app.name;
  el.detailBody.innerHTML = `
    <p>${escapeHtml(app.description || app.tagline)}</p>
    <div>
      <strong style="display:block; margin-bottom:0.35rem; color: var(--ink-primary);">Release Notes</strong>
      <p style="margin:0;">${escapeHtml(app.releaseNotes || 'Initial public release.')}</p>
    </div>
    ${
      app.sha256
        ? `<div>
            <strong style="display:block; margin-bottom:0.35rem; color: var(--ink-primary);">Verification Note</strong>
            <div class="code-block">${escapeHtml(app.sha256)}</div>
          </div>`
        : ''
    }
    <div style="display:flex; flex-wrap:wrap; gap:0.75rem; padding-top:0.5rem;">
      ${
        downloadHref
          ? `<a class="btn-primary" href="${escapeHtml(downloadHref)}" download data-download-app="${escapeHtml(app.id)}" ${
              downloadHref.startsWith('http') ? 'target="_blank" rel="noopener noreferrer"' : ''
            }>Download ${escapeHtml(app.version)} &darr;</a>`
          : ''
      }
    </div>
  `;
  el.detailDialog.showModal();
}

const SECTION_LABELS = {
  all: 'Home (All)',
  'daycare-featured': 'Daycare Tracker',
  work: 'Selected Work',
  community: 'Community Showcase',
  blog: 'Blog & Chat',
  design: 'Graphic Design',
  apps: 'Apps & Downloads',
  photos: 'Photography',
  about: 'About & Contact'
};

function sendVisitBeacon(type, section = 'all') {
  try {
    const payload = { type, section };
    if (type === 'visit' && document.referrer) {
      payload.referrer = document.referrer;
    }
    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true
    }).catch(() => {});
  } catch {
    // Non-blocking analytics beacon
  }
}

async function renderStudioStats() {
  if (!state.isOwner || !auth.currentUser) return;
  el.studioStatsView.innerHTML = '<p class="mono-meta">Loading site visits &amp; stats...</p>';
  try {
    const token = await auth.currentUser.getIdToken();
    const res = await fetch('/api/stats', {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Could not load visits right now.');
    }

    const t = data.totals || {};
    const days = Array.isArray(data.days) ? data.days : [];
    const maxVisits = Math.max(1, ...days.map((d) => d.visits || 0));
    const sections = Array.isArray(data.sections) ? data.sections : [];
    const referrers = Array.isArray(data.referrers) ? data.referrers : [];

    el.studioStatsView.innerHTML = `
      <div class="stats-topbar">
        <span class="mono-meta">Private owner analytics &middot; Zero cookies &middot; Bots filtered</span>
        <button type="button" class="btn-micro" id="refresh-stats-btn">Refresh</button>
      </div>

      <div class="stats-kpi-grid">
        <div class="stats-kpi">
          <span class="stats-kpi-label">Total Visits</span>
          <strong class="stats-kpi-value">${Number(t.visits || 0).toLocaleString()}</strong>
        </div>
        <div class="stats-kpi">
          <span class="stats-kpi-label">Today (UTC)</span>
          <strong class="stats-kpi-value">${Number(t.todayVisits || 0).toLocaleString()}</strong>
        </div>
        <div class="stats-kpi">
          <span class="stats-kpi-label">Last 7 Days</span>
          <strong class="stats-kpi-value">${Number(t.last7Visits || 0).toLocaleString()}</strong>
        </div>
        <div class="stats-kpi">
          <span class="stats-kpi-label">/daycare/ Opens</span>
          <strong class="stats-kpi-value">${Number(t.daycareOpens || 0).toLocaleString()}</strong>
        </div>
        <div class="stats-kpi">
          <span class="stats-kpi-label">APK Downloads</span>
          <strong class="stats-kpi-value">${Number(t.apkDownloads || 0).toLocaleString()}</strong>
        </div>
        <div class="stats-kpi">
          <span class="stats-kpi-label">Members</span>
          <strong class="stats-kpi-value">${Number(t.members || 0).toLocaleString()}</strong>
        </div>
      </div>

      <div class="stats-section-box">
        <h3 class="thread-subheading">Daily Visits (Last 14 Days)</h3>
        <div class="stats-chart" role="list" aria-label="Daily site visits over the last 14 days">
          ${days
            .map((d) => {
              const pct = Math.round(((d.visits || 0) / maxVisits) * 100);
              const shortDate = d.date.slice(5);
              return `
                <div class="stats-bar-col" role="listitem" title="${escapeHtml(d.date)}: ${d.visits} visits, ${d.daycareOpens} /daycare/ opens, ${d.apkDownloads} APK downloads">
                  <span class="stats-bar-num">${d.visits}</span>
                  <div class="stats-bar-track">
                    <div class="stats-bar-fill" style="height: ${Math.max(pct, d.visits > 0 ? 8 : 2)}%"></div>
                  </div>
                  <span class="stats-bar-date">${escapeHtml(shortDate)}</span>
                </div>`;
            })
            .join('')}
        </div>
      </div>

      <div class="stats-split">
        <div class="stats-section-box">
          <h3 class="thread-subheading">Top Areas Visited</h3>
          ${
            sections.length
              ? `<ul class="stats-list">${sections
                  .map(
                    (s) =>
                      `<li><span>${escapeHtml(SECTION_LABELS[s.name] || s.name)}</span><strong>${s.count.toLocaleString()}</strong></li>`
                  )
                  .join('')}</ul>`
              : '<p class="mono-meta">Section views will appear here as visitors browse.</p>'
          }
        </div>

        <div class="stats-section-box">
          <h3 class="thread-subheading">Referrers &amp; Community</h3>
          <ul class="stats-list">
            <li><span>Community Creations</span><strong>${Number(t.communityWorks || 0).toLocaleString()}</strong></li>
            <li><span>Blog Discussions</span><strong>${Number(t.blogPosts || 0).toLocaleString()}</strong></li>
            <li><span>Catalog App Downloads</span><strong>${Number(t.appCatalogDownloads || 0).toLocaleString()}</strong></li>
          </ul>
          ${
            referrers.length
              ? `<h4 class="stats-sublabel">External Referrers</h4>
                 <ul class="stats-list">${referrers
                   .map((r) => `<li><span>${escapeHtml(r.host)}</span><strong>${r.count.toLocaleString()}</strong></li>`)
                   .join('')}</ul>`
              : '<p class="mono-meta" style="margin-top:0.75rem;">No external referrers logged yet.</p>'
          }
        </div>
      </div>
    `;

    document.getElementById('refresh-stats-btn')?.addEventListener('click', () => {
      renderStudioStats();
    });
  } catch (err) {
    el.studioStatsView.innerHTML = `<p class="form-feedback">${escapeHtml(err.message)}</p>`;
  }
}

// Studio Form Rendering
function renderStudioFields(tab, existing = null) {
  state.studioTab = tab;
  state.editingItem = existing;
  state.pendingImageDataUrl = existing?.imageUrl || existing?.heroImageUrl || '';
  el.studioFormFeedback.textContent = '';

  document.querySelectorAll('.studio-tab').forEach((btn) => {
    btn.setAttribute('aria-selected', btn.dataset.tab === tab ? 'true' : 'false');
  });

  if (tab === 'stats') {
    el.studioTitle.textContent = 'Visits & Site Stats';
    el.studioForm.hidden = true;
    el.studioStatsView.hidden = false;
    renderStudioStats();
    return;
  }

  el.studioStatsView.hidden = true;
  el.studioForm.hidden = false;

  const isEdit = Boolean(existing && tab !== 'profile');
  el.studioTitle.textContent =
    tab === 'profile'
      ? 'Edit Site Profile'
      : isEdit
      ? `Edit ${tab.charAt(0).toUpperCase() + tab.slice(1)}`
      : `Add ${tab === 'design' ? 'Graphic Design' : tab === 'app' ? 'Application' : tab === 'project' ? 'Selected Work' : 'Photograph'}`;
  el.studioSubmitBtn.textContent =
    tab === 'profile' ? 'Save Profile' : isEdit ? 'Save Changes' : 'Publish Entry';

  const val = (k, fallback = '') => escapeHtml(existing?.[k] ?? fallback);

  const imageUploadBlock = (fieldName, label, currentSrc) => `
    <div class="field full">
      <label for="studio-image-file">${label}</label>
      <div class="upload-box">
        <input id="studio-image-file" type="file" accept="image/*" />
        <input
          id="studio-image-url"
          name="${fieldName}"
          type="text"
          placeholder="Or paste an image URL / path (e.g. /images/photo-atrium.jpg)"
          value="${escapeHtml(currentSrc || '')}"
        />
        <span class="field-hint">
          Uploaded photos are automatically resized and compressed for fast gallery loading.
        </span>
        <img
          id="studio-image-preview"
          class="upload-preview"
          src="${escapeHtml(currentSrc || '')}"
          alt="Preview"
          ${currentSrc ? '' : 'hidden'}
        />
      </div>
    </div>`;

  if (tab === 'photo') {
    el.studioFormFields.innerHTML = `
      <div class="field full">
        <label for="f-title">Photo Title *</label>
        <input id="f-title" name="title" required maxlength="120" value="${val('title')}" placeholder="e.g. Evening Shadows on Concrete" />
      </div>
      <div class="field">
        <label for="f-series">Series / Collection</label>
        <input id="f-series" name="series" maxlength="60" value="${val('series', 'Journal')}" placeholder="Architecture, Coast, Street, Studio" />
      </div>
      <div class="field">
        <label for="f-date">Captured Date</label>
        <input id="f-date" name="capturedDate" maxlength="40" value="${val('capturedDate', '2026')}" placeholder="e.g. Winter 2026" />
      </div>
      <div class="field">
        <label for="f-location">Location</label>
        <input id="f-location" name="location" maxlength="120" value="${val('location')}" placeholder="City or place" />
      </div>
      <div class="field">
        <label for="f-camera">Camera / Lens</label>
        <input id="f-camera" name="camera" maxlength="120" value="${val('camera')}" placeholder="e.g. 35mm · f/2.8" />
      </div>
      <div class="field full">
        <label for="f-caption">Caption</label>
        <textarea id="f-caption" name="caption" maxlength="600" placeholder="Short story or visual note">${val('caption')}</textarea>
      </div>
      ${imageUploadBlock('imageUrl', 'Upload Photograph *', existing?.imageUrl || '')}
    `;
  } else if (tab === 'design') {
    el.studioFormFields.innerHTML = `
      <div class="field full">
        <label for="f-title">Artwork Title *</label>
        <input id="f-title" name="title" required maxlength="120" value="${val('title')}" placeholder="e.g. Minimalist Poster Study 04" />
      </div>
      <div class="field">
        <label for="f-discipline">Discipline *</label>
        <select id="f-discipline" name="discipline">
          ${['Posters', 'Brand Identity', 'Editorial', 'Typography', 'Packaging', 'Digital Art']
            .map(
              (opt) =>
                `<option value="${opt}" ${existing?.discipline === opt ? 'selected' : ''}>${opt}</option>`
            )
            .join('')}
        </select>
      </div>
      <div class="field">
        <label for="f-year">Year *</label>
        <input id="f-year" name="year" required maxlength="20" value="${val('year', '2026')}" />
      </div>
      <div class="field">
        <label for="f-medium">Medium / Tools</label>
        <input id="f-medium" name="medium" maxlength="140" value="${val('medium')}" placeholder="e.g. Vector Grid · Risograph Print" />
      </div>
      <div class="field">
        <label for="f-dimensions">Dimensions</label>
        <input id="f-dimensions" name="dimensions" maxlength="80" value="${val('dimensions')}" placeholder="e.g. 50 × 70 cm" />
      </div>
      <div class="field">
        <label for="f-aspect">Frame Orientation</label>
        <select id="f-aspect" name="aspect">
          <option value="portrait" ${existing?.aspect === 'portrait' ? 'selected' : ''}>Portrait (4:5)</option>
          <option value="landscape" ${existing?.aspect !== 'portrait' ? 'selected' : ''}>Landscape (4:3)</option>
        </select>
      </div>
      <div class="field full">
        <label for="f-notes">Design Notes</label>
        <textarea id="f-notes" name="notes" maxlength="1500" placeholder="Concept, grid structure, typography choices">${val('notes')}</textarea>
      </div>
      ${imageUploadBlock('imageUrl', 'Upload Design Artwork *', existing?.imageUrl || '')}
    `;
  } else if (tab === 'app') {
    el.studioFormFields.innerHTML = `
      <div class="field">
        <label for="f-name">Application Name *</label>
        <input id="f-name" name="name" required maxlength="100" value="${val('name')}" placeholder="e.g. GridRuler" />
      </div>
      <div class="field">
        <label for="f-version">Version *</label>
        <input id="f-version" name="version" required maxlength="32" value="${val('version', 'v1.0.0')}" />
      </div>
      <div class="field full">
        <label for="f-tagline">Short Tagline *</label>
        <input id="f-tagline" name="tagline" required maxlength="220" value="${val('tagline')}" placeholder="One crisp sentence describing what the app does" />
      </div>
      <div class="field">
        <label for="f-platform">Platforms *</label>
        <input id="f-platform" name="platform" required maxlength="80" value="${val('platform', 'macOS · Windows')}" />
      </div>
      <div class="field">
        <label for="f-filesize">File Size</label>
        <input id="f-filesize" name="fileSize" maxlength="32" value="${val('fileSize')}" placeholder="e.g. 12.4 MB" />
      </div>
      <div class="field full">
        <label for="f-download">Direct Download URL *</label>
        <input id="f-download" name="downloadUrl" required maxlength="500" value="${val('downloadUrl')}" placeholder="https://github.com/.../releases/download/... or /downloads/app.zip" />
        <span class="field-hint">Tip: Link to GitHub Releases, Google Drive direct download, or any hosted installer archive.</span>
      </div>
      <div class="field">
        <label for="f-source">Source / Docs URL (optional)</label>
        <input id="f-source" name="sourceUrl" maxlength="500" value="${val('sourceUrl')}" placeholder="https://github.com/..." />
      </div>
      <div class="field">
        <label for="f-rdate">Release Date</label>
        <input id="f-rdate" name="releaseDate" maxlength="40" value="${val('releaseDate', 'Dec 2026')}" />
      </div>
      <div class="field full">
        <label for="f-desc">Description</label>
        <textarea id="f-desc" name="description" maxlength="2000" placeholder="Features and overview">${val('description')}</textarea>
      </div>
      <div class="field full">
        <label for="f-rnotes">Release Notes / Install Instructions</label>
        <textarea id="f-rnotes" name="releaseNotes" maxlength="2000" placeholder="What changed in this release">${val('releaseNotes')}</textarea>
      </div>
      <div class="field full">
        <label for="f-sha">SHA-256 Checksum (optional)</label>
        <input id="f-sha" name="sha256" maxlength="128" value="${val('sha256')}" placeholder="Optional verification hash" />
      </div>
    `;
  } else if (tab === 'project') {
    el.studioFormFields.innerHTML = `
      <div class="field full">
        <label for="f-title">Project Title *</label>
        <input id="f-title" name="title" required maxlength="120" value="${val('title')}" />
      </div>
      <div class="field">
        <label for="f-category">Category *</label>
        <select id="f-category" name="category">
          ${['Mobile App', 'Software', 'Web', 'Creative Tech', 'Hardware', 'Experiments']
            .map(
              (opt) =>
                `<option value="${opt}" ${existing?.category === opt ? 'selected' : ''}>${opt}</option>`
            )
            .join('')}
        </select>
      </div>
      <div class="field">
        <label for="f-year">Year *</label>
        <input id="f-year" name="year" required maxlength="20" value="${val('year', '2026')}" />
      </div>
      <div class="field full">
        <label for="f-summary">Summary *</label>
        <textarea id="f-summary" name="summary" required maxlength="600">${val('summary')}</textarea>
      </div>
      <div class="field full">
        <label for="f-details">Extended Notes</label>
        <textarea id="f-details" name="details" maxlength="2000">${val('details')}</textarea>
      </div>
      <div class="field">
        <label for="f-tags">Tags (comma separated)</label>
        <input id="f-tags" name="tags" maxlength="200" value="${val('tags')}" placeholder="Design, Engineering, Open Source" />
      </div>
      <div class="field">
        <label for="f-purl">Project Link (optional)</label>
        <input id="f-purl" name="projectUrl" maxlength="400" value="${val('projectUrl')}" placeholder="https://..." />
      </div>
      ${imageUploadBlock('imageUrl', 'Cover Image *', existing?.imageUrl || '')}
    `;
  } else if (tab === 'profile') {
    const p = state.profile || {};
    el.studioFormFields.innerHTML = `
      <div class="field">
        <label for="f-brand">Brand / Name *</label>
        <input id="f-brand" name="brandName" required maxlength="60" value="${escapeHtml(p.brandName || 'zzninety7')}" />
      </div>
      <div class="field">
        <label for="f-loc">Location *</label>
        <input id="f-loc" name="location" required maxlength="100" value="${escapeHtml(p.location || 'United States')}" />
      </div>
      <div class="field full">
        <label for="f-avail">Top Eyebrow / Availability *</label>
        <input id="f-avail" name="availability" required maxlength="120" value="${escapeHtml(p.availability || '')}" />
      </div>
      <div class="field full">
        <label for="f-headline">Hero Headline *</label>
        <input id="f-headline" name="headline" required maxlength="140" value="${escapeHtml(p.headline || '')}" />
      </div>
      <div class="field full">
        <label for="f-sub">Hero Intro *</label>
        <textarea id="f-sub" name="subheadline" required maxlength="500">${escapeHtml(p.subheadline || '')}</textarea>
      </div>
      <div class="field full">
        <label for="f-about">About Bio *</label>
        <textarea id="f-about" name="aboutBio" required maxlength="2000">${escapeHtml(p.aboutBio || '')}</textarea>
      </div>
      <div class="field">
        <label for="f-email">Contact Email</label>
        <input id="f-email" name="contactEmail" type="email" maxlength="120" value="${escapeHtml(p.contactEmail || '')}" />
      </div>
      <div class="field">
        <label for="f-gh">GitHub URL</label>
        <input id="f-gh" name="githubUrl" maxlength="300" value="${escapeHtml(p.githubUrl || '')}" />
      </div>
      <div class="field full">
        <label for="f-ig">Social / Portfolio URL</label>
        <input id="f-ig" name="instagramUrl" maxlength="300" value="${escapeHtml(p.instagramUrl || '')}" />
      </div>
      <div class="field full">
        <label for="f-hcap">Hero Photo Caption</label>
        <input id="f-hcap" name="heroCaption" maxlength="140" value="${escapeHtml(p.heroCaption || '')}" />
      </div>
      ${imageUploadBlock('heroImageUrl', 'Hero Studio Image', p.heroImageUrl || '/images/hero-studio.jpg')}
    `;
  }

  const fileInput = document.getElementById('studio-image-file');
  const urlInput = document.getElementById('studio-image-url');
  const preview = document.getElementById('studio-image-preview');

  if (fileInput && urlInput && preview) {
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      el.studioFormFeedback.textContent = 'Compressing image...';
      try {
        const compressed = await compressImageFile(file);
        state.pendingImageDataUrl = compressed;
        urlInput.value = compressed;
        preview.src = compressed;
        preview.hidden = false;
        el.studioFormFeedback.textContent = 'Image ready to publish.';
      } catch (err) {
        el.studioFormFeedback.textContent = err.message;
      }
    });

    urlInput.addEventListener('input', () => {
      const v = urlInput.value.trim();
      state.pendingImageDataUrl = v;
      if (v) {
        preview.src = v;
        preview.hidden = false;
      } else {
        preview.hidden = true;
      }
    });
  }
}

function openStudio(tab = 'photo', existing = null) {
  el.studioAuthError.hidden = true;
  if (isEmbeddedPreview()) {
    el.openStandaloneLink.href = getStandaloneUrl();
    el.openStandaloneLink.hidden = false;
  }

  if (!state.user) {
    el.studioAuthView.hidden = false;
    el.studioEditorView.hidden = true;
    el.studioAuthMessage.textContent =
      'Sign in with your Google owner account to upload new photos, publish graphic design pieces, add downloadable applications, or update your bio.';
    el.googleSigninBtn.hidden = false;
  } else if (!state.isOwner) {
    el.studioAuthView.hidden = false;
    el.studioEditorView.hidden = true;
    el.studioAuthMessage.textContent = `Signed in as ${state.user.email}. Publishing controls are restricted to the site owner (${OWNER_EMAIL}).`;
    el.googleSigninBtn.hidden = true;
  } else {
    el.studioAuthView.hidden = true;
    el.studioEditorView.hidden = false;
    renderStudioFields(tab, existing);
  }

  if (!el.studioDialog.open) {
    el.studioDialog.showModal();
  }
}

function updateAuthUI() {
  if (state.isOwner) {
    el.ownerRibbon.hidden = false;
    el.ownerRibbonText.textContent = `Studio Mode · ${state.user.email}`;
    el.studioTriggerBtn.textContent = 'Open Studio';
  } else if (state.user) {
    el.ownerRibbon.hidden = true;
    el.studioTriggerBtn.textContent = 'Account';
  } else {
    el.ownerRibbon.hidden = true;
    el.studioTriggerBtn.textContent = 'Studio';
  }
}

async function loadPortfolio() {
  try {
    showGlobalAlert('');
    const data = await fetchFullPortfolio(state.isOwner);
    state.profile = data.profile;
    state.projects = data.projects;
    state.designs = data.designs;
    state.apps = data.apps;
    state.photos = data.photos;
    renderAll();
  } catch (err) {
    showGlobalAlert(
      'Unable to load portfolio items right now. Please refresh in a moment.'
    );
    console.error(err);
  }
}

async function handleStudioSubmit(event) {
  event.preventDefault();
  if (!state.isOwner) return;

  const fd = new FormData(el.studioForm);
  const tab = state.studioTab;
  el.studioSubmitBtn.disabled = true;
  el.studioFormFeedback.textContent = 'Saving...';

  try {
    if (tab === 'profile') {
      await saveSiteProfile({
        brandName: fd.get('brandName'),
        location: fd.get('location'),
        availability: fd.get('availability'),
        headline: fd.get('headline'),
        subheadline: fd.get('subheadline'),
        aboutBio: fd.get('aboutBio'),
        contactEmail: fd.get('contactEmail'),
        githubUrl: fd.get('githubUrl'),
        instagramUrl: fd.get('instagramUrl'),
        heroCaption: fd.get('heroCaption'),
        heroImageUrl: state.pendingImageDataUrl || fd.get('heroImageUrl') || '/images/hero-studio.jpg'
      });
    } else if (tab === 'photo') {
      const imageUrl = String(state.pendingImageDataUrl || fd.get('imageUrl') || '').trim();
      const title = String(fd.get('title') || '').trim();
      if (!title || !imageUrl) throw new Error('Title and photograph image are required.');
      const payload = {
        title,
        series: String(fd.get('series') || 'Journal').trim(),
        capturedDate: String(fd.get('capturedDate') || '').trim(),
        location: String(fd.get('location') || '').trim(),
        camera: String(fd.get('camera') || '').trim(),
        caption: String(fd.get('caption') || '').trim(),
        imageUrl,
        order: state.editingItem?.order ?? Date.now()
      };
      if (state.editingItem) {
        await updatePortfolioItem('photos', state.editingItem.id, payload);
      } else {
        await createPortfolioItem('photos', payload);
      }
    } else if (tab === 'design') {
      const imageUrl = String(state.pendingImageDataUrl || fd.get('imageUrl') || '').trim();
      const title = String(fd.get('title') || '').trim();
      const year = String(fd.get('year') || '2026').trim();
      if (!title || !imageUrl) throw new Error('Title and artwork image are required.');
      const payload = {
        title,
        discipline: String(fd.get('discipline') || 'Posters').trim(),
        year,
        medium: String(fd.get('medium') || '').trim(),
        dimensions: String(fd.get('dimensions') || '').trim(),
        aspect: String(fd.get('aspect') || 'landscape').trim(),
        notes: String(fd.get('notes') || '').trim(),
        imageUrl,
        order: state.editingItem?.order ?? Date.now()
      };
      if (state.editingItem) {
        await updatePortfolioItem('designs', state.editingItem.id, payload);
      } else {
        await createPortfolioItem('designs', payload);
      }
    } else if (tab === 'app') {
      const name = String(fd.get('name') || '').trim();
      const tagline = String(fd.get('tagline') || '').trim();
      const version = String(fd.get('version') || 'v1.0.0').trim();
      const platform = String(fd.get('platform') || '').trim();
      const downloadUrl = String(fd.get('downloadUrl') || '').trim();
      if (!name || !tagline || !version || !platform || !downloadUrl) {
        throw new Error('Name, version, tagline, platform, and download URL are required.');
      }
      const payload = {
        name,
        tagline,
        version,
        platform,
        fileSize: String(fd.get('fileSize') || '').trim(),
        releaseDate: String(fd.get('releaseDate') || '').trim(),
        downloadUrl,
        sourceUrl: String(fd.get('sourceUrl') || '').trim(),
        description: String(fd.get('description') || '').trim(),
        releaseNotes: String(fd.get('releaseNotes') || '').trim(),
        sha256: String(fd.get('sha256') || '').trim(),
        order: state.editingItem?.order ?? Date.now()
      };
      if (state.editingItem) {
        await updatePortfolioItem('apps', state.editingItem.id, payload);
      } else {
        await createPortfolioItem('apps', { ...payload, downloads: 0 });
      }
    } else if (tab === 'project') {
      const title = String(fd.get('title') || '').trim();
      const summary = String(fd.get('summary') || '').trim();
      const imageUrl = String(state.pendingImageDataUrl || fd.get('imageUrl') || '').trim();
      if (!title || !summary || !imageUrl) {
        throw new Error('Title, summary, and cover image are required.');
      }
      const payload = {
        title,
        category: String(fd.get('category') || 'Software').trim(),
        year: String(fd.get('year') || '2026').trim(),
        summary,
        details: String(fd.get('details') || '').trim(),
        tags: String(fd.get('tags') || '').trim(),
        projectUrl: String(fd.get('projectUrl') || '').trim(),
        imageUrl,
        featured: true,
        order: state.editingItem?.order ?? Date.now()
      };
      if (state.editingItem) {
        await updatePortfolioItem('projects', state.editingItem.id, payload);
      } else {
        await createPortfolioItem('projects', payload);
      }
    }

    await loadPortfolio();
    el.studioDialog.close();
  } catch (err) {
    el.studioFormFeedback.textContent = err.message || 'Could not save entry.';
  } finally {
    el.studioSubmitBtn.disabled = false;
  }
}

function bindEvents() {
  el.footerYear.textContent = String(new Date().getFullYear());

  // Attach Safari fallback to every native modal dialog
  [el.lightboxDialog, el.detailDialog, el.studioDialog, el.confirmDialog].forEach(
    attachDialogLightDismissFallback
  );

  // Close buttons
  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.closeDialog);
      target?.close();
    });
  });

  // Studio openers
  el.studioTriggerBtn.addEventListener('click', () => openStudio('photo'));
  el.footerStudioBtn.addEventListener('click', () => openStudio('photo'));
  document.querySelectorAll('[data-studio-tab]').forEach((btn) => {
    btn.addEventListener('click', () => openStudio(btn.dataset.studioTab));
  });

  // Studio tabs
  document.querySelectorAll('.studio-tab').forEach((btn) => {
    btn.addEventListener('click', () => renderStudioFields(btn.dataset.tab, null));
  });

  // Google Sign-In
  el.googleSigninBtn.addEventListener('click', async () => {
    el.studioAuthError.hidden = true;
    try {
      await signInWithGoogle();
    } catch (err) {
      const code = err?.code || '';
      const popupIssues = [
        'auth/popup-blocked',
        'auth/popup-closed-by-user',
        'auth/cancelled-popup-request',
        'auth/unauthorized-domain'
      ];
      if (popupIssues.includes(code) || isEmbeddedPreview()) {
        el.openStandaloneLink.href = getStandaloneUrl();
        el.openStandaloneLink.hidden = false;
      }
      el.studioAuthError.textContent =
        code === 'auth/unauthorized-domain'
          ? 'Sign-in domain is still propagating. Wait a moment and refresh, or open the site in a browser tab.'
          : err?.message || 'Google Sign-In could not be completed.';
      el.studioAuthError.hidden = false;
    }
  });

  el.signOutBtn.addEventListener('click', async () => {
    await signOutUser();
  });

  el.studioForm.addEventListener('submit', handleStudioSubmit);

  el.studioSeedBtn.addEventListener('click', async () => {
    if (!state.isOwner) return;
    el.studioSeedBtn.disabled = true;
    el.studioFormFeedback.textContent = 'Restoring starter showcase...';
    try {
      await seedStarterPortfolioFromClient();
      await loadPortfolio();
      el.studioFormFeedback.textContent = 'Starter showcase restored.';
    } catch (err) {
      el.studioFormFeedback.textContent = err.message || 'Could not restore showcase.';
    } finally {
      el.studioSeedBtn.disabled = false;
    }
  });

  // Lightbox navigation
  el.lightboxPrev.addEventListener('click', () => {
    if (!state.lightboxItems.length) return;
    state.lightboxIndex =
      (state.lightboxIndex - 1 + state.lightboxItems.length) % state.lightboxItems.length;
    updateLightboxView();
  });

  el.lightboxNext.addEventListener('click', () => {
    if (!state.lightboxItems.length) return;
    state.lightboxIndex = (state.lightboxIndex + 1) % state.lightboxItems.length;
    updateLightboxView();
  });

  document.addEventListener('keydown', (event) => {
    if (!el.lightboxDialog.open) return;
    if (event.key === 'ArrowLeft') el.lightboxPrev.click();
    if (event.key === 'ArrowRight') el.lightboxNext.click();
  });

  // Delegated clicks for cards, downloads, edit & delete
  document.addEventListener('click', async (event) => {
    const lightboxBtn = event.target.closest('[data-lightbox-group]');
    if (lightboxBtn) {
      openLightbox(lightboxBtn.dataset.lightboxGroup, Number(lightboxBtn.dataset.lightboxIndex));
      return;
    }

    const workBtn = event.target.closest('[data-open-work]');
    if (workBtn) {
      openWorkDetail(workBtn.dataset.openWork);
      return;
    }

    const appBtn = event.target.closest('[data-open-app]');
    if (appBtn) {
      openAppDetail(appBtn.dataset.openApp);
      return;
    }

    const downloadLink = event.target.closest('[data-download-app]');
    if (downloadLink) {
      const appId = downloadLink.dataset.downloadApp;
      recordAppDownload(appId).then((res) => {
        if (res && typeof res.downloads === 'number') {
          const item = state.apps.find((a) => a.id === appId);
          if (item) item.downloads = res.downloads;
          const badge = document.querySelector(`[data-app-count="${CSS.escape(appId)}"]`);
          if (badge) badge.textContent = `${res.downloads.toLocaleString()} downloads`;
        }
      });
      return;
    }

    const editBtn = event.target.closest('[data-edit-col]');
    if (editBtn && state.isOwner) {
      const col = editBtn.dataset.editCol;
      const id = editBtn.dataset.editId;
      const map = {
        photos: { tab: 'photo', list: state.photos },
        designs: { tab: 'design', list: state.designs },
        apps: { tab: 'app', list: state.apps },
        projects: { tab: 'project', list: state.projects }
      };
      const entry = map[col]?.list.find((item) => item.id === id);
      if (entry) openStudio(map[col].tab, entry);
      return;
    }

    const deleteBtn = event.target.closest('[data-delete-col]');
    if (deleteBtn && state.isOwner) {
      state.pendingDelete = {
        col: deleteBtn.dataset.deleteCol,
        id: deleteBtn.dataset.deleteId
      };
      el.confirmMessage.textContent = `Permanently delete "${deleteBtn.dataset.deleteLabel}" from zzninety7.com?`;
      el.confirmDialog.showModal();
    }
  });

  el.confirmDeleteBtn.addEventListener('click', async () => {
    if (!state.pendingDelete || !state.isOwner) return;
    el.confirmDeleteBtn.disabled = true;
    try {
      await deletePortfolioItem(state.pendingDelete.col, state.pendingDelete.id);
      state.pendingDelete = null;
      el.confirmDialog.close();
      await loadPortfolio();
    } catch (err) {
      showGlobalAlert(err.message || 'Could not delete entry.');
    } finally {
      el.confirmDeleteBtn.disabled = false;
    }
  });
}

function initSectionMenuBar() {
  const validAreas = new Set([
    'all',
    'daycare-featured',
    'work',
    'design',
    'apps',
    'photos',
    'community',
    'blog',
    'about'
  ]);
  const panels = Array.from(document.querySelectorAll('.area-panel[data-area]'));
  const navLinks = Array.from(document.querySelectorAll('#site-menubar [data-area-link]'));
  const supportsUntilFound = 'onbeforematch' in HTMLElement.prototype;

  function setActiveArea(rawArea, updateHash = true, scrollTop = true) {
    const area = validAreas.has(rawArea) ? rawArea : 'all';

    panels.forEach((panel) => {
      const panelArea = panel.dataset.area;
      const shouldShow = area === 'all' || panelArea === area;
      if (shouldShow) {
        panel.removeAttribute('hidden');
      } else if (supportsUntilFound) {
        panel.setAttribute('hidden', 'until-found');
      } else {
        panel.hidden = true;
      }
    });

    navLinks.forEach((link) => {
      if (link.dataset.areaLink === area) {
        link.setAttribute('aria-current', 'page');
        link.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      } else {
        link.removeAttribute('aria-current');
      }
    });

    if (updateHash) {
      const nextHash = area === 'all' ? '#all' : `#${area}`;
      if (window.location.hash !== nextHash) {
        window.history.pushState(null, '', nextHash);
      }
    }

    if (scrollTop) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-area-link]');
    if (link) {
      event.preventDefault();
      const nextArea = link.dataset.areaLink;
      setActiveArea(nextArea, true, true);
      sendVisitBeacon('section', nextArea);
      return;
    }

    // Intercept internal section hash links (e.g. from cards/hero/footer) so they jump with zero scroll
    const hashAnchor = event.target.closest('a[href^="#"]');
    if (hashAnchor && !hashAnchor.hasAttribute('data-area-link')) {
      const target = hashAnchor.getAttribute('href').slice(1);
      if (target === 'top') {
        event.preventDefault();
        setActiveArea('all', true, true);
      } else if (validAreas.has(target)) {
        event.preventDefault();
        setActiveArea(target, true, true);
        sendVisitBeacon('section', target);
      }
    }
  });

  // Synchronize active area when browser Find-in-page reveals a hidden="until-found" panel
  panels.forEach((panel) => {
    panel.addEventListener('beforematch', () => {
      const area = panel.dataset.area === 'hero' ? 'all' : panel.dataset.area;
      setActiveArea(area, true, false);
    });
  });

  window.addEventListener('hashchange', () => {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash || hash === 'top' || hash === 'all') {
      setActiveArea('all', false, true);
    } else if (validAreas.has(hash)) {
      setActiveArea(hash, false, true);
    }
  });

  const initialHash = window.location.hash.replace(/^#/, '');
  const initialArea = validAreas.has(initialHash) && initialHash !== 'all' ? initialHash : 'all';
  setActiveArea(initialArea, false, false);

  try {
    if (!sessionStorage.getItem('zz97_visited')) {
      sessionStorage.setItem('zz97_visited', '1');
      sendVisitBeacon('visit', initialArea);
    }
  } catch {
    sendVisitBeacon('visit', initialArea);
  }
}

// Initialize app
if (ensureLocalhostOrigin()) {
  bindEvents();
  initSectionMenuBar();
  const community = initCommunity({
    attachDialogLightDismissFallback,
    showGlobalAlert
  });
  loadPortfolio();

  subscribeAuth((user) => {
    state.user = user;
    state.isOwner = isOwnerUser(user);
    updateAuthUI();
    if (el.studioDialog.open) {
      openStudio(state.studioTab, state.editingItem);
    }
    loadPortfolio();
    community.onAuthChanged(user, state.isOwner);
  });
}
