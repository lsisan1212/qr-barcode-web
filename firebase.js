// Firebase auth + group sharing (same pattern as baby-record-web).
// Loaded lazily; when firebase-config.js is still a placeholder, nothing here runs.
import { firebaseConfig, isConfigured } from './firebase-config.js';
import { makeInviteCode, normalizeInviteCode } from './logic.js';

export { isConfigured };

let fb = null;
async function load() {
  if (fb) return fb;
  const base = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const [appM, authM, fsM] = await Promise.all([
    import(base + 'firebase-app.js'),
    import(base + 'firebase-auth.js'),
    import(base + 'firebase-firestore.js'),
  ]);
  const app = appM.initializeApp(firebaseConfig);
  fb = { ...authM, ...fsM, auth: authM.getAuth(app), db: fsM.getFirestore(app) };
  return fb;
}

// state: { user:{uid,name,email}|null, group:{id,name,inviteCode,memberIds,members}|null }
// onChange(state) fires on auth/group/designs changes; designs via onDesigns(list).
export async function initSharing(onChange, onDesigns) {
  const f = await load();
  let unsubGroup = null, unsubDesigns = null;
  const state = { user: null, group: null };
  const emit = () => onChange({ ...state });

  f.onAuthStateChanged(f.auth, async u => {
    unsubGroup?.(); unsubDesigns?.(); unsubGroup = unsubDesigns = null;
    state.group = null;
    if (!u) { state.user = null; onDesigns(null); emit(); return; }
    state.user = { uid: u.uid, name: u.displayName || u.email.split('@')[0], email: u.email };
    emit();
    const profile = await f.getDoc(f.doc(f.db, 'users', u.uid)).catch(() => null);
    const groupId = profile?.exists() ? profile.data().groupId : null;
    if (!groupId) { onDesigns(null); emit(); return; }
    subscribe(groupId);
  });

  function subscribe(groupId) {
    unsubGroup?.(); unsubDesigns?.();
    unsubGroup = f.onSnapshot(f.doc(f.db, 'groups', groupId), s => {
      state.group = s.exists() ? { id: s.id, ...s.data() } : null;
      emit();
    }, () => { state.group = null; emit(); });
    unsubDesigns = f.onSnapshot(
      f.query(f.collection(f.db, 'groups', groupId, 'designs'), f.orderBy('createdAt', 'desc')),
      snap => onDesigns(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      () => onDesigns(null),
    );
  }

  return {
    get state() { return state; },
    async register(name, email, password) {
      const cred = await f.createUserWithEmailAndPassword(f.auth, email, password);
      if (name) await f.updateProfile(cred.user, { displayName: name });
      await f.setDoc(f.doc(f.db, 'users', cred.user.uid),
        { name: name || email.split('@')[0], email, groupId: null }, { merge: true });
    },
    async login(email, password) {
      await f.signInWithEmailAndPassword(f.auth, email, password);
    },
    async logout() { await f.signOut(f.auth); },
    async createGroup(name) {
      const u = state.user;
      const code = makeInviteCode();
      const ref = await f.addDoc(f.collection(f.db, 'groups'), {
        name: name || 'Shared designs', inviteCode: code,
        memberIds: [u.uid], members: { [u.uid]: u.name },
        createdBy: u.uid, createdAt: f.serverTimestamp(),
      });
      await f.setDoc(f.doc(f.db, 'inviteCodes', code), { groupId: ref.id });
      await f.setDoc(f.doc(f.db, 'users', u.uid), { groupId: ref.id }, { merge: true });
      subscribe(ref.id);
    },
    async joinGroup(rawCode) {
      const u = state.user;
      const code = normalizeInviteCode(rawCode);
      if (!code) throw new Error('Enter an invite code.');
      const inv = await f.getDoc(f.doc(f.db, 'inviteCodes', code));
      if (!inv.exists()) throw new Error('Invite code not found. Check and try again.');
      const groupId = inv.data().groupId;
      await f.updateDoc(f.doc(f.db, 'groups', groupId), {
        memberIds: f.arrayUnion(u.uid), [`members.${u.uid}`]: u.name,
      });
      await f.setDoc(f.doc(f.db, 'users', u.uid), { groupId }, { merge: true });
      subscribe(groupId);
    },
    async saveDesign(design) {
      const { user, group } = state;
      if (!user || !group) throw new Error('Sign in and join a group first.');
      await f.addDoc(f.collection(f.db, 'groups', group.id, 'designs'), {
        ...design, createdBy: { uid: user.uid, name: user.name, email: user.email },
        createdAt: f.serverTimestamp(),
      });
    },
    async deleteDesign(id) {
      await f.deleteDoc(f.doc(f.db, 'groups', state.group.id, 'designs', id));
    },
  };
}
