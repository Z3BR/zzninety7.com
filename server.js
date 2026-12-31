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

// Simple per-IP rate limit map for download counter endpoint
const downloadRateLimit = new Map();
function isRateLimited(ip, appId) {
  const key = `${ip}:${appId}`;
  const now = Date.now();
  const prev = downloadRateLimit.get(key) || 0;
  if (now - prev < 5000) return true;
  downloadRateLimit.set(key, now);
  if (downloadRateLimit.size > 5000) {
    downloadRateLimit.clear();
  }
  return false;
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

// Increment public app download counter safely server-side
app.post('/api/apps/:id/download', async (req, res) => {
  const appId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(appId)) {
    return res.status(400).json({ error: 'Invalid application identifier' });
  }
  if (!adminDb) {
    return res.status(503).json({ error: 'Download counter temporarily unavailable' });
  }
  const ip = req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() || req.ip || 'unknown';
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
