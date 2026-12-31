import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  writeBatch
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isOwnerUser, OperationType } from './firebase.js';

export const HANDLE_REGEX = /^[a-z0-9_]{3,24}$/;
export const RESERVED_HANDLES = new Set([
  'zzninety7',
  'zzninety7_studio',
  'admin',
  'owner',
  'support',
  'moderator'
]);

export function normalizeHandle(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '');
}

export async function fetchMemberProfile(uid) {
  if (!uid) return null;
  const path = `members/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'members', uid));
    return snap.exists() ? snap.data() : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function checkHandleAvailable(rawHandle) {
  const handle = normalizeHandle(rawHandle);
  if (!HANDLE_REGEX.test(handle)) {
    return { valid: false, available: false, reserved: false, handle };
  }
  if (RESERVED_HANDLES.has(handle) && !isOwnerUser(auth.currentUser)) {
    return { valid: true, available: false, reserved: true, handle };
  }
  if (!auth.currentUser) {
    return { valid: true, available: null, reserved: false, handle };
  }
  const path = `handles/${handle}`;
  try {
    const snap = await getDoc(doc(db, 'handles', handle));
    return { valid: true, available: !snap.exists(), reserved: false, handle };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function claimMemberProfile({ handle: rawHandle, displayName, bio = '' }) {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google first.');

  const handle = normalizeHandle(rawHandle);
  if (!HANDLE_REGEX.test(handle)) {
    throw new Error('Handle must be 3–24 characters using lowercase letters, numbers, or underscores.');
  }
  if (RESERVED_HANDLES.has(handle) && !isOwnerUser(user)) {
    throw new Error(`@${handle} is reserved for the site studio. Please pick another handle.`);
  }
  const cleanName = String(displayName || '').trim().slice(0, 60);
  if (!cleanName) {
    throw new Error('Please enter a display name.');
  }

  const handleRef = doc(db, 'handles', handle);
  const existingHandle = await getDoc(handleRef);
  if (existingHandle.exists()) {
    throw new Error(`@${handle} is already taken. Try another handle.`);
  }

  const now = new Date().toISOString();
  const memberPayload = {
    uid: user.uid,
    handle,
    displayName: cleanName,
    bio: String(bio || '').trim().slice(0, 300),
    createdAt: now
  };
  const handlePayload = {
    uid: user.uid,
    handle,
    createdAt: now
  };

  try {
    const batch = writeBatch(db);
    batch.set(handleRef, handlePayload);
    batch.set(doc(db, 'members', user.uid), memberPayload);
    await batch.commit();
    return memberPayload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `members/${user.uid}`);
  }
}

export async function updateMemberProfile({ displayName, bio = '' }) {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  const cleanName = String(displayName || '').trim().slice(0, 60);
  if (!cleanName) throw new Error('Display name is required.');
  const path = `members/${user.uid}`;
  try {
    await updateDoc(doc(db, 'members', user.uid), {
      displayName: cleanName,
      bio: String(bio || '').trim().slice(0, 300)
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

function sortByNewest(items) {
  return [...items].sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );
}

function sortByOldest(items) {
  return [...items].sort((a, b) =>
    String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
  );
}

export async function fetchCommunityWorks(includePrivate = false) {
  try {
    const colRef = collection(db, 'communityWorks');
    const q = includePrivate ? colRef : query(colRef, where('isPublic', '==', true));
    const snap = await getDocs(q);
    return sortByNewest(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'communityWorks');
  }
}

export async function createCommunityWork(data, memberHandle) {
  const user = auth.currentUser;
  if (!user || !memberHandle) throw new Error('Join with a @handle first to share your work.');

  const shareMode = data.shareMode === 'feedback' ? 'feedback' : 'showcase';
  const payload = {
    title: String(data.title || '').trim().slice(0, 120),
    category: String(data.category || 'Other').trim().slice(0, 50),
    summary: String(data.summary || '').trim().slice(0, 1500),
    imageUrl: String(data.imageUrl || '').trim().slice(0, 750000),
    projectUrl: String(data.projectUrl || '').trim().slice(0, 400),
    shareMode,
    feedbackPrompt:
      shareMode === 'feedback'
        ? String(data.feedbackPrompt || '').trim().slice(0, 300)
        : '',
    likedBy: [],
    likesCount: 0,
    isPublic: true,
    ownerId: user.uid,
    ownerHandle: memberHandle,
    createdAt: new Date().toISOString()
  };

  try {
    const ref = await addDoc(collection(db, 'communityWorks'), payload);
    return { id: ref.id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'communityWorks');
  }
}

export async function deleteCommunityWork(workId) {
  const path = `communityWorks/${workId}`;
  try {
    await deleteDoc(doc(db, 'communityWorks', workId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchWorkTips(workId) {
  const path = `communityWorks/${workId}/tips`;
  try {
    const snap = await getDocs(collection(db, 'communityWorks', workId, 'tips'));
    return sortByOldest(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addWorkTip(workId, { kind, body }, memberHandle) {
  const user = auth.currentUser;
  if (!user || !memberHandle) throw new Error('Join with a @handle to share tips or advice.');
  const allowedKinds = ['Tip', 'Trick', 'Advice', 'Encouragement'];
  const safeKind = allowedKinds.includes(kind) ? kind : 'Tip';
  const cleanBody = String(body || '').trim().slice(0, 1500);
  if (!cleanBody) throw new Error('Please write a helpful tip, trick, or note.');

  const payload = {
    kind: safeKind,
    body: cleanBody,
    authorId: user.uid,
    authorHandle: memberHandle,
    createdAt: new Date().toISOString()
  };
  const path = `communityWorks/${workId}/tips`;
  try {
    const ref = await addDoc(collection(db, 'communityWorks', workId, 'tips'), payload);
    return { id: ref.id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteWorkTip(workId, tipId) {
  const path = `communityWorks/${workId}/tips/${tipId}`;
  try {
    await deleteDoc(doc(db, 'communityWorks', workId, 'tips', tipId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchBlogPosts(includePrivate = false) {
  try {
    const colRef = collection(db, 'blogPosts');
    const q = includePrivate ? colRef : query(colRef, where('isPublic', '==', true));
    const snap = await getDocs(q);
    return sortByNewest(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'blogPosts');
  }
}

export async function createBlogPost(data, memberHandle) {
  const user = auth.currentUser;
  if (!user || !memberHandle) throw new Error('Join with a @handle to start a blog thread.');

  const allowedTopics = [
    'General Chat',
    'Site Feedback',
    'Daycare Tracker',
    'Graphic Design',
    'App Ideas',
    'Show & Tell'
  ];
  const topic = allowedTopics.includes(data.topic) ? data.topic : 'General Chat';
  const payload = {
    title: String(data.title || '').trim().slice(0, 140),
    topic,
    body: String(data.body || '').trim().slice(0, 5000),
    projectTag: String(data.projectTag || '').trim().slice(0, 80),
    likedBy: [],
    likesCount: 0,
    isPublic: true,
    authorId: user.uid,
    authorHandle: memberHandle,
    createdAt: new Date().toISOString()
  };

  try {
    const ref = await addDoc(collection(db, 'blogPosts'), payload);
    return { id: ref.id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'blogPosts');
  }
}

export async function deleteBlogPost(postId) {
  const path = `blogPosts/${postId}`;
  try {
    await deleteDoc(doc(db, 'blogPosts', postId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchBlogComments(postId) {
  const path = `blogPosts/${postId}/comments`;
  try {
    const snap = await getDocs(collection(db, 'blogPosts', postId, 'comments'));
    return sortByOldest(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addBlogComment(postId, body, memberHandle) {
  const user = auth.currentUser;
  if (!user || !memberHandle) throw new Error('Join with a @handle to reply to threads.');
  const cleanBody = String(body || '').trim().slice(0, 1500);
  if (!cleanBody) throw new Error('Please write a reply before posting.');

  const payload = {
    body: cleanBody,
    authorId: user.uid,
    authorHandle: memberHandle,
    createdAt: new Date().toISOString()
  };
  const path = `blogPosts/${postId}/comments`;
  try {
    const ref = await addDoc(collection(db, 'blogPosts', postId, 'comments'), payload);
    return { id: ref.id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteBlogComment(postId, commentId) {
  const path = `blogPosts/${postId}/comments/${commentId}`;
  try {
    await deleteDoc(doc(db, 'blogPosts', postId, 'comments', commentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Safe peer Like / Unlike toggle aligned with Firestore .toSet() + +/- 1 rules.
 */
export async function togglePeerLike(collectionName, item) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to like community posts.');

  const creatorUid = item.ownerId || item.authorId;
  if (creatorUid === user.uid) {
    throw new Error('You cannot like your own post.');
  }

  const currentLikedBy = Array.isArray(item.likedBy) ? item.likedBy : [];
  const currentCount = typeof item.likesCount === 'number' ? item.likesCount : currentLikedBy.length;
  const alreadyLiked = currentLikedBy.includes(user.uid);

  const nextLikedBy = alreadyLiked
    ? currentLikedBy.filter((uid) => uid !== user.uid)
    : [...currentLikedBy, user.uid];
  const nextCount = alreadyLiked ? Math.max(0, currentCount - 1) : currentCount + 1;

  const path = `${collectionName}/${item.id}`;
  try {
    await updateDoc(doc(db, collectionName, item.id), {
      likedBy: nextLikedBy,
      likesCount: nextCount
    });
    return { likedBy: nextLikedBy, likesCount: nextCount, liked: !alreadyLiked };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
