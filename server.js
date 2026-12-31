import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { buildStarterSeed, buildCommunityStarterSeed, OWNER_EMAIL } from './src/seedData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

let adminDb = null;
let adminAuth = null;

try {
  const adminApp = getApps().length
    ? getApps()[0]
    : initializeApp({ projectId: firebaseConfig.projectId });
  adminDb = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
  adminAuth = getAuth(adminApp);
} catch (err) {
  console.warn('[zzninety7] Admin SDK initialization deferred:', err.message);
}

const app = express();
app.use(express.json({ limit: '1mb' }));

// Simple per-IP rate limit map for download counter & analytics endpoints
const downloadRateLimit = new Map();
function isRateLimited(ip, keyId, windowMs = 5000) {
  const key = `${ip}:${keyId}`;
  const now = Date.now();
  const prev = downloadRateLimit.get(key) || 0;
  if (now - prev < windowMs) return true;
  downloadRateLimit.set(key, now);
  if (downloadRateLimit.size > 5000) {
    downloadRateLimit.clear();
  }
  return false;
}

const BOT_UA_REGEX = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|whatsapp|headless|lighthouse|uptime|healthcheck|curl|wget|python-requests/i;
const VALID_SECTIONS = new Set([
  'all',
  'daycare-featured',
  'work',
  'community',
  'blog',
  'design',
  'apps',
  'photos',
  'about'
]);

function isLikelyBot(req) {
  const ua = String(req.headers['user-agent'] || '');
  return !ua || BOT_UA_REGEX.test(ua);
}

function getClientIp(req) {
  return req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() || req.ip || 'unknown';
}

function getUtcDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function sanitizeReferrerHost(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';
  try {
    const u = new URL(str);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (!host || host === 'zzninety7.com' || host.endsWith('.run.app')) return '';
    return host.replace(/[^a-z0-9.-]/g, '').slice(0, 64);
  } catch {
    return '';
  }
}

async function recordSiteStat({ type, section = '', referrer = '' }) {
  if (!adminDb) return;
  try {
    const dayKey = getUtcDateKey();
    const summaryRef = adminDb.collection('_siteStats').doc('summary');
    const dayRef = adminDb.collection('_siteStatsDays').doc(dayKey);
    const summaryUpdate = { updatedAt: new Date().toISOString() };
    const dayUpdate = { date: dayKey, updatedAt: new Date().toISOString() };

    if (type === 'visit') {
      summaryUpdate.totalVisits = FieldValue.increment(1);
      dayUpdate.visits = FieldValue.increment(1);
      const refHost = sanitizeReferrerHost(referrer);
      if (refHost) {
        const safeRefKey = refHost.replaceAll('.', '_');
        summaryUpdate[`referrers.${safeRefKey}`] = FieldValue.increment(1);
      }
      if (VALID_SECTIONS.has(section)) {
        summaryUpdate[`sections.${section}`] = FieldValue.increment(1);
      }
    } else if (type === 'section' && VALID_SECTIONS.has(section)) {
      summaryUpdate[`sections.${section}`] = FieldValue.increment(1);
      dayUpdate.sectionViews = FieldValue.increment(1);
    } else if (type === 'daycare_open') {
      summaryUpdate.daycareOpens = FieldValue.increment(1);
      dayUpdate.daycareOpens = FieldValue.increment(1);
    } else if (type === 'apk_download') {
      summaryUpdate.apkDownloads = FieldValue.increment(1);
      dayUpdate.apkDownloads = FieldValue.increment(1);
    } else {
      return;
    }

    const batch = adminDb.batch();
    batch.set(summaryRef, summaryUpdate, { merge: true });
    batch.set(dayRef, dayUpdate, { merge: true });
    await batch.commit();
  } catch (err) {
    console.warn('[zzninety7] Stat tracking skipped:', err.message);
  }
}

// Force attachment download headers for packaged app downloads
app.use(
  '/downloads',
  express.static(path.join(__dirname, 'public', 'downloads'), {
    setHeaders(res, filePath) {
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${path.basename(filePath)}"`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
    }
  })
);

app.use(
  '/images',
  express.static(path.join(__dirname, 'public', 'images'), {
    maxAge: '7d'
  })
);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', site: 'www.zzninety7.com' });
});

// Privacy-friendly visit & section view beacon (no cookies, no IP storage)
app.post('/api/track', async (req, res) => {
  if (isLikelyBot(req)) {
    return res.status(204).end();
  }
  const type = String(req.body?.type || '').trim();
  const section = String(req.body?.section || '').trim();
  const referrer = String(req.body?.referrer || '').trim();
  const ip = getClientIp(req);

  if (type === 'visit') {
    if (!isRateLimited(ip, 'visit', 30000)) {
      recordSiteStat({ type: 'visit', section, referrer }).catch(() => {});
    }
    return res.status(204).end();
  }
  if (type === 'section' && VALID_SECTIONS.has(section)) {
    if (!isRateLimited(ip, `sec:${section}`, 3000)) {
      recordSiteStat({ type: 'section', section }).catch(() => {});
    }
    return res.status(204).end();
  }
  return res.status(400).json({ error: 'Invalid tracking event' });
});

// Owner-only private analytics endpoint (verifies Firebase ID token + verified owner email)
app.get('/api/stats', async (req, res) => {
  if (!adminDb || !adminAuth) {
    return res.status(503).json({ error: 'Stats service unavailable' });
  }
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ error: 'Missing authorization token' });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    if (!decoded.email_verified || decoded.email !== OWNER_EMAIL) {
      return res.status(403).json({ error: 'Owner permissions required' });
    }

    const last14Keys = [];
    const now = new Date();
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 86400000);
      last14Keys.push(getUtcDateKey(d));
    }

    const [
      summarySnap,
      daySnaps,
      membersCountSnap,
      worksCountSnap,
      blogCountSnap,
      appsSnap
    ] = await Promise.all([
      adminDb.collection('_siteStats').doc('summary').get(),
      Promise.all(last14Keys.map((k) => adminDb.collection('_siteStatsDays').doc(k).get())),
      adminDb.collection('members').count().get(),
      adminDb.collection('communityWorks').count().get(),
      adminDb.collection('blogPosts').count().get(),
      adminDb.collection('apps').get()
    ]);

    const summary = summarySnap.exists ? summarySnap.data() : {};
    const days = last14Keys.map((dateKey, idx) => {
      const d = daySnaps[idx].exists ? daySnaps[idx].data() : {};
      return {
        date: dateKey,
        visits: Number(d.visits || 0),
        daycareOpens: Number(d.daycareOpens || 0),
        apkDownloads: Number(d.apkDownloads || 0)
      };
    });

    const todayVisits = days[days.length - 1]?.visits || 0;
    const last7Visits = days.slice(-7).reduce((sum, d) => sum + d.visits, 0);
    const totalAppDownloads = appsSnap.docs.reduce(
      (sum, docSnap) => sum + Number(docSnap.data()?.downloads || 0),
      0
    );

    const sectionsRaw = summary.sections || {};
    const sections = Object.entries(sectionsRaw)
      .map(([name, count]) => ({ name, count: Number(count || 0) }))
      .sort((a, b) => b.count - a.count);

    const referrersRaw = summary.referrers || {};
    const referrers = Object.entries(referrersRaw)
      .map(([key, count]) => ({ host: key.replaceAll('_', '.'), count: Number(count || 0) }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    return res.json({
      totals: {
        visits: Number(summary.totalVisits || 0),
        todayVisits,
        last7Visits,
        daycareOpens: Number(summary.daycareOpens || 0),
        apkDownloads: Number(summary.apkDownloads || 0),
        appCatalogDownloads: totalAppDownloads,
        members: membersCountSnap.data().count,
        communityWorks: worksCountSnap.data().count,
        blogPosts: blogCountSnap.data().count
      },
      days,
      sections,
      referrers,
      generatedAt: new Date().toISOString()
    });
  } catch (err) {
    console.error('[zzninety7] Stats fetch failed:', err.message);
    return res.status(401).json({ error: 'Could not verify owner session' });
  }
});

// Increment public app download counter safely server-side
app.post('/api/apps/:id/download', async (req, res) => {
  const appId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(appId)) {
    return res.status(400).json({ error: 'Invalid application identifier' });
  }
  if (!adminDb) {
    return res.status(503).json({ error: 'Download counter temporarily unavailable' });
  }
  const ip = getClientIp(req);
  if (isRateLimited(ip, appId)) {
    return res.status(429).json({ error: 'Please wait a moment before downloading again' });
  }

  try {
    const ref = adminDb.collection('apps').doc(appId);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.isPublic !== true) {
      return res.status(404).json({ error: 'Application not found' });
    }
    await ref.update({ downloads: FieldValue.increment(1) });
    const updated = await ref.get();
    return res.json({ id: appId, downloads: updated.data()?.downloads ?? 0 });
  } catch (err) {
    console.error('[zzninety7] Download increment error:', err.message);
    return res.status(500).json({ error: 'Could not record download' });
  }
});

// Authenticated owner-only seed endpoint (verifies Firebase ID token)
app.post('/api/seed', async (req, res) => {
  if (!adminDb || !adminAuth) {
    return res.status(503).json({ error: 'Database service unavailable' });
  }
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ error: 'Missing authorization token' });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    if (!decoded.email_verified || decoded.email !== OWNER_EMAIL) {
      return res.status(403).json({ error: 'Owner permissions required' });
    }
    const seeded = await seedFirestoreIfEmpty(decoded.uid, true);
    return res.json({ ok: true, seeded });
  } catch (err) {
    console.error('[zzninety7] Seed verification failed:', err.message);
    return res.status(401).json({ error: 'Invalid authorization token' });
  }
});

async function seedFirestoreIfEmpty(ownerUid = 'zzninety7-studio', force = false) {
  if (!adminDb) return false;
  try {
    const profileRef = adminDb.collection('siteProfile').doc('main');
    const profileSnap = await profileRef.get();
    if (profileSnap.exists && !force) {
      return false;
    }
    const seed = buildStarterSeed(ownerUid);
    const batch = adminDb.batch();

    if (profileSnap.exists) {
      const existingOwner = profileSnap.data()?.ownerId;
      const keepOwner =
        existingOwner && existingOwner !== 'zzninety7-studio'
          ? existingOwner
          : ownerUid;
      batch.set(profileRef, { ...seed.siteProfile, ownerId: keepOwner }, { merge: true });
    } else {
      batch.set(profileRef, seed.siteProfile);
    }

    const upsertCollection = async (colName, items, preserveDownloads = false) => {
      for (const item of items) {
        const { id, ...data } = item;
        const ref = adminDb.collection(colName).doc(id);
        const snap = await ref.get();
        if (snap.exists) {
          const prev = snap.data() || {};
          const next = {
            ...data,
            ownerId: prev.ownerId && prev.ownerId !== 'zzninety7-studio' ? prev.ownerId : ownerUid,
            createdAt: prev.createdAt || data.createdAt
          };
          if (preserveDownloads && typeof prev.downloads === 'number') {
            next.downloads = prev.downloads;
          }
          batch.set(ref, next, { merge: true });
        } else {
          batch.set(ref, data);
        }
      }
    };

    await upsertCollection('projects', seed.projects);
    await upsertCollection('designs', seed.designs);
    await upsertCollection('apps', seed.apps, true);
    await upsertCollection('photos', seed.photos);

    await batch.commit();
    console.log('[zzninety7] Initialized starter portfolio in Firestore.');
    return true;
  } catch (err) {
    console.warn('[zzninety7] Auto-seed skipped (local credentials unavailable or rules pending):', err.message);
    return false;
  }
}

// Serve Daycare Tracker installable PWA, Android APK, and privacy policy at /daycare/
app.use((req, res, next) => {
  if (req.path === '/daycare') {
    return res.redirect(301, '/daycare/');
  }
  if (req.method === 'GET' && !isLikelyBot(req)) {
    const ip = getClientIp(req);
    if ((req.path === '/daycare/' || req.path === '/daycare/index.html') && !isRateLimited(ip, 'daycare_open', 30000)) {
      recordSiteStat({ type: 'daycare_open' }).catch(() => {});
    } else if (req.path.startsWith('/daycare/downloads/') && req.path.endsWith('.apk') && !isRateLimited(ip, 'apk_dl', 15000)) {
      recordSiteStat({ type: 'apk_download' }).catch(() => {});
    }
  }
  return next();
});

app.use(
  '/daycare',
  express.static(path.join(__dirname, 'public', 'daycare'), {
    setHeaders(res, filePath) {
      if (filePath.endsWith('.apk')) {
        res.setHeader('Content-Type', 'application/vnd.android.package-archive');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${path.basename(filePath)}"`
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
      } else if (filePath.endsWith('.webmanifest')) {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      } else if (filePath.endsWith('sw.js') || filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      }
    }
  })
);

async function syncDaycareTrackerOnce() {
  if (!adminDb) return;
  try {
    const markerRef = adminDb.collection('_serverMigrations').doc('daycare-tracker-v2');
    const markerSnap = await markerRef.get();
    if (markerSnap.exists) return;

    const seed = buildStarterSeed('zzninety7-studio');
    const daycareProject = seed.projects.find((p) => p.id === 'proj-daycare-tracker');
    const daycareApp = seed.apps.find((a) => a.id === 'app-daycare-tracker');
    const batch = adminDb.batch();

    if (daycareProject) {
      const { id, ...data } = daycareProject;
      const ref = adminDb.collection('projects').doc(id);
      const snap = await ref.get();
      if (snap.exists) {
        const prev = snap.data() || {};
        batch.set(
          ref,
          {
            ...data,
            ownerId: prev.ownerId || data.ownerId,
            createdAt: prev.createdAt || data.createdAt
          },
          { merge: true }
        );
      } else {
        batch.set(ref, data);
      }
    }
    if (daycareApp) {
      const { id, ...data } = daycareApp;
      const ref = adminDb.collection('apps').doc(id);
      const snap = await ref.get();
      if (snap.exists) {
        const prev = snap.data() || {};
        batch.set(
          ref,
          {
            ...data,
            ownerId: prev.ownerId || data.ownerId,
            createdAt: prev.createdAt || data.createdAt,
            downloads: typeof prev.downloads === 'number' ? prev.downloads : 0
          },
          { merge: true }
        );
      } else {
        batch.set(ref, data);
      }
    }
    batch.set(markerRef, { appliedAt: new Date().toISOString() });
    await batch.commit();
    console.log('[zzninety7] Synced Daycare Tracker v2 PWA/APK links into Firestore.');
  } catch (err) {
    console.warn('[zzninety7] Daycare Tracker migration skipped:', err.message);
  }
}

async function syncCommunityStarterOnce() {
  if (!adminDb) return;
  try {
    const markerRef = adminDb.collection('_serverMigrations').doc('community-v1');
    if ((await markerRef.get()).exists) return;

    const seed = buildCommunityStarterSeed('zzninety7-studio');
    const batch = adminDb.batch();
    for (const item of seed.communityWorks) {
      const { id, ...data } = item;
      const ref = adminDb.collection('communityWorks').doc(id);
      if (!(await ref.get()).exists) {
        batch.set(ref, data);
      }
    }
    for (const post of seed.blogPosts) {
      const { id, ...data } = post;
      const ref = adminDb.collection('blogPosts').doc(id);
      if (!(await ref.get()).exists) {
        batch.set(ref, data);
      }
    }
    batch.set(markerRef, { appliedAt: new Date().toISOString() });
    await batch.commit();
    console.log('[zzninety7] Synced starter Community Showcase & Blog posts into Firestore.');
  } catch (err) {
    console.warn('[zzninety7] Community starter migration skipped:', err.message);
  }
}

async function reserveStudioHandleOnce() {
  if (!adminDb) return;
  try {
    const markerRef = adminDb.collection('_serverMigrations').doc('reserve-studio-handle-v1');
    if ((await markerRef.get()).exists) return;

    const handleRef = adminDb.collection('handles').doc('zzninety7_studio');
    const batch = adminDb.batch();
    if (!(await handleRef.get()).exists) {
      batch.set(handleRef, {
        uid: 'zzninety7-studio',
        handle: 'zzninety7_studio',
        createdAt: new Date().toISOString()
      });
    }
    batch.set(markerRef, { appliedAt: new Date().toISOString() });
    await batch.commit();
  } catch (err) {
    console.warn('[zzninety7] Studio handle reservation skipped:', err.message);
  }
}

const distDir = path.join(__dirname, 'dist');
app.use(
  '/assets',
  express.static(path.join(distDir, 'assets'), {
    maxAge: '7d',
    immutable: true
  })
);
app.use(
  express.static(distDir, {
    index: false,
    maxAge: 0
  })
);

app.get('*', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`[zzninety7] Server running at http://localhost:${port}`);
  if (process.env.K_SERVICE) {
    seedFirestoreIfEmpty()
      .then(() => syncDaycareTrackerOnce())
      .then(() => syncCommunityStarterOnce())
      .then(() => reserveStudioHandleOnce())
      .catch(() => {});
  }
});
