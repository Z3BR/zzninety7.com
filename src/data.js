import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase.js';

function sortEntries(items) {
  return [...items].sort((a, b) => {
    const orderA = typeof a.order === 'number' ? a.order : 9999;
    const orderB = typeof b.order === 'number' ? b.order : 9999;
    if (orderA !== orderB) return orderA - orderB;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

export async function fetchSiteProfile() {
  const path = 'siteProfile/main';
  try {
    const snap = await getDoc(doc(db, 'siteProfile', 'main'));
    return snap.exists() ? snap.data() : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchCollectionItems(collectionName, includePrivate = false) {
  try {
    const colRef = collection(db, collectionName);
    const q = includePrivate
      ? colRef
      : query(colRef, where('isPublic', '==', true));
    const snap = await getDocs(q);
    return sortEntries(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, collectionName);
  }
}

export async function fetchFullPortfolio(includePrivate = false) {
  const [profile, projects, designs, apps, photos] = await Promise.all([
    fetchSiteProfile(),
    fetchCollectionItems('projects', includePrivate),
    fetchCollectionItems('designs', includePrivate),
    fetchCollectionItems('apps', includePrivate),
    fetchCollectionItems('photos', includePrivate)
  ]);
  return { profile, projects, designs, apps, photos };
}

export async function saveSiteProfile(profileData) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to update site profile.');
  const path = 'siteProfile/main';
  const profileRef = doc(db, 'siteProfile', 'main');

  try {
    const existingSnap = await getDoc(profileRef);
    const existingOwnerId = existingSnap.exists() ? existingSnap.data()?.ownerId : null;
    const resolvedOwnerId =
      existingOwnerId && existingOwnerId !== 'zzninety7-studio'
        ? existingOwnerId
        : user.uid;

    const payload = {
      brandName: String(profileData.brandName || 'zzninety7').trim().slice(0, 60),
      headline: String(profileData.headline || '').trim().slice(0, 140),
      subheadline: String(profileData.subheadline || '').trim().slice(0, 500),
      aboutBio: String(profileData.aboutBio || '').trim().slice(0, 2000),
      location: String(profileData.location || '').trim().slice(0, 100),
      availability: String(profileData.availability || '').trim().slice(0, 120),
      contactEmail: String(profileData.contactEmail || '').trim().slice(0, 120),
      githubUrl: String(profileData.githubUrl || '').trim().slice(0, 300),
      instagramUrl: String(profileData.instagramUrl || '').trim().slice(0, 300),
      heroImageUrl: String(profileData.heroImageUrl || '/images/hero-studio.jpg').trim().slice(0, 750000),
      heroCaption: String(profileData.heroCaption || '').trim().slice(0, 140),
      ownerId: resolvedOwnerId,
      updatedAt: new Date().toISOString()
    };

    await setDoc(profileRef, payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createPortfolioItem(collectionName, rawData) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to publish items.');
  const payload = {
    ...rawData,
    isPublic: rawData.isPublic !== false,
    ownerId: user.uid,
    createdAt: new Date().toISOString()
  };

  try {
    const ref = await addDoc(collection(db, collectionName), payload);
    return { id: ref.id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, collectionName);
  }
}

export async function updatePortfolioItem(collectionName, id, rawData) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to edit items.');
  const path = `${collectionName}/${id}`;
  try {
    await updateDoc(doc(db, collectionName, id), rawData);
    return { id, ...rawData };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deletePortfolioItem(collectionName, id) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to delete items.');
  const path = `${collectionName}/${id}`;
  try {
    await deleteDoc(doc(db, collectionName, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function seedStarterPortfolioFromClient() {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to load starter showcase.');
  const token = await user.getIdToken();
  const response = await fetch('/api/seed', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.error || 'Could not restore starter showcase.');
  }
  return body;
}

export async function recordAppDownload(appId) {
  try {
    const response = await fetch(`/api/apps/${encodeURIComponent(appId)}/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Compresses a user-selected image file to WebP/JPEG data URL safely under 650 KB
 * so personal photos and graphic design exports store cleanly in Firestore documents.
 */
export function compressImageFile(file, maxDimension = 1400, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Please choose a valid image file (JPG, PNG, or WebP).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode image file.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        let dataUrl = canvas.toDataURL('image/webp', quality);
        if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > 680000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        }
        if (dataUrl.length > 720000) {
          const smaller = document.createElement('canvas');
          smaller.width = Math.round(width * 0.75);
          smaller.height = Math.round(height * 0.75);
          smaller.getContext('2d').drawImage(canvas, 0, 0, smaller.width, smaller.height);
          dataUrl = smaller.toDataURL('image/jpeg', 0.72);
        }
        if (dataUrl.length > 740000) {
          reject(new Error('Image is too large even after compression. Try a smaller resolution image.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
