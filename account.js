// Accounts: signing in with Google, and marking sedarim and verses as learned, kept in Firestore so the
// reader's progress follows them from device to device. Loaded as a module on every page.
//
// Firestore holds one document per reader, users/<uid>:
//     {sedarim: ['בראשית|א', ...], verses: ['בראשית|ב|ג', ...], dates: {'בראשית|א': <time learned>}, updated,
//      numbering: 2}   which numbering of the sedarim the marks and notes are in (see renumber)
// by the seder numbering, and the reader's own commentary, one document per verse:
//     users/<uid>/notes/<'בראשית|ב|ג'>  {book, seder, verse, text, updated} The security rules (see firestore.rules) let each reader read and write only their
// own document; the list of readers is seen only in the Firebase console (Authentication, Users).
//
// The pages show:
//     <button class="learn-seder" data-book data-seder hidden>  in a seder (sdarim.js, the static seder pages)
//     <button class="learn-verse" data-book data-seder data-verse hidden>  in the commentaries of a verse
//     <div class="my-note" data-book data-seder data-verse>  the reader's commentary on it, written there
//     .verse.has-note  on every verse the reader wrote on
//     .verse.learned  on every verse learned, by itself or with its seder
// and the topbar gets a sign-in button, or the reader's name with a link to their progress (progress.html).
// progress.html listens to the 'masdirim:account' event, whose detail is the state below.

import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut} from
    'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {getFirestore, doc, collection, onSnapshot, getDoc, getDocs, runTransaction, setDoc, deleteDoc, arrayUnion, arrayRemove, deleteField, serverTimestamp} from
    'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

// the site's Firebase project; these identify it and are public (the rules protect the data)
const app = initializeApp({
    apiKey: 'AIzaSyDCxp7I5bk1Zzr6uYeqGzp0mDwmm30y7jc',
    authDomain: 'masdirim-bf82c.firebaseapp.com',
    projectId: 'masdirim-bf82c',
    storageBucket: 'masdirim-bf82c.firebasestorage.app',
    messagingSenderId: '880264251658',
    appId: '1:880264251658:web:baf548672293db54c152f3',
});
const auth = getAuth(app);
const db = getFirestore(app);

const state = {ready: false, user: null, sedarim: new Set(), verses: new Set(), dates: {}, notes: new Map(), notesReady: false};
const NOTE_MAX = 20000;   // letters in one note (firestore.rules allows the same)
let pending = null;   // a mark asked for before signing in, done once signed in
let stopListening = null, stopNotes = null;

function track(name, params) {
    try { if (typeof gtag == 'function') gtag('event', name, params || {}); } catch (e) { }
}

export async function signIn() {
    const provider = new GoogleAuthProvider();
    try {
        await signInWithPopup(auth, provider);
    } catch (e) {
        // a blocked popup (some phones, the installed app): the same, by leaving the page and coming back
        if (e && (e.code == 'auth/popup-blocked' || e.code == 'auth/operation-not-supported-in-this-environment'))
            await signInWithRedirect(auth, provider);
        else if (!(e && (e.code == 'auth/popup-closed-by-user' || e.code == 'auth/cancelled-popup-request')))
            alert('לא ניתן להתחבר כרגע. נסו שוב מאוחר יותר.');
    }
}

export function signOutReader() {
    return signOut(auth);
}

const userDoc = () => doc(db, 'users', state.user.uid);

// ~~~ the numbering of the sedarim ~~~
// Seder ב of תרי עשר began at "ושחטה שטים" by mistake; it begins 15 verses later, at "יחינו מימים". Marks and
// notes saved before that are moved once to the same verses in the corrected numbering.
const NUMBERING = 2;
const MOVED = 15, SEDER_A = 59;   // the verses that moved to the end of seder א, and its length before them

const LETTERS = {א: 1, ב: 2, ג: 3, ד: 4, ה: 5, ו: 6, ז: 7, ח: 8, ט: 9, י: 10, כ: 20, ל: 30, מ: 40, נ: 50, ס: 60, ע: 70, פ: 80};
const toNumber = h => [...h].reduce((n, c) => n + LETTERS[c], 0);
function toLetters(n) {   // up to 89
    if (n == 15 || n == 16) return n == 15 ? 'טו' : 'טז';
    return ['', ...'יכלמנסעפ'][Math.floor(n / 10)] + ['', ...'אבגדהוזחט'][n % 10];
}

// 'תרי עשר|ב|כ' -> 'תרי עשר|ב|ה'; any other verse stays as it is
function renumber(key) {
    const m = /^תרי עשר\|ב\|(.+)$/.exec(key);
    if (!m) return key;
    const n = toNumber(m[1]);
    return n <= MOVED ? 'תרי עשר|א|' + toLetters(SEDER_A + n) : 'תרי עשר|ב|' + toLetters(n - MOVED);
}

let ready = Promise.resolve();   // the marks and notes of the reader are in the current numbering

async function prepare(uid) {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists() || !(snap.data().numbering >= NUMBERING)) await migrate(uid);
}

// before every write: a mark in the new numbering must not be saved among marks still in the old one
async function canSave() {
    try { await ready; } catch (e) {
        ready = prepare(state.user.uid);
        try { await ready; } catch (e2) { alert('לא ניתן לשמור כרגע. נסו שוב מאוחר יותר.'); return false; }
    }
    return true;
}

// all in one transaction, so that two open devices do not move the same marks twice
async function migrate(uid) {
    const ref = doc(db, 'users', uid);
    const noteRef = key => doc(db, 'users', uid, 'notes', key);
    const saved = await getDocs(collection(db, 'users', uid, 'notes'));
    const keys = saved.docs.map(d => d.id).filter(key => renumber(key) != key);
    await runTransaction(db, async tx => {
        const snap = await tx.get(ref);
        const data = snap.exists() ? snap.data() : {};
        if (data.numbering >= NUMBERING) return;
        const notes = (await Promise.all(keys.map(key => tx.get(noteRef(key))))).filter(d => d.exists());
        const verses = new Set((data.verses || []).map(renumber));
        const sedarim = data.sedarim || [];
        // whoever learned the whole of seder ב learned the verses that moved out of it too
        if (sedarim.includes('תרי עשר|ב') && !sedarim.includes('תרי עשר|א'))
            for (let n = 1; n <= MOVED; n++) verses.add('תרי עשר|א|' + toLetters(SEDER_A + n));
        tx.set(ref, {verses: [...verses], numbering: NUMBERING}, {merge: true});
        const written = new Set(notes.map(d => renumber(d.id)));
        notes.forEach(d => {
            const [book, seder, verse] = renumber(d.id).split('|');
            tx.set(noteRef(renumber(d.id)), {...d.data(), book, seder, verse});
        });
        notes.forEach(d => { if (!written.has(d.id)) tx.delete(d.ref); });
    });
}

export async function toggleSeder(book, seder) {
    if (!state.user) { pending = {book, seder}; return signIn(); }
    if (!await canSave()) return;
    const key = book + '|' + seder;
    const learned = state.sedarim.has(key);
    await setDoc(userDoc(), learned
        ? {sedarim: arrayRemove(key), dates: {[key]: deleteField()}, updated: serverTimestamp()}
        : {sedarim: arrayUnion(key), dates: {[key]: serverTimestamp()}, updated: serverTimestamp()}, {merge: true});
    track(learned ? 'unmark_seder' : 'mark_seder', {book, seder});
}

export async function toggleVerse(book, seder, verse) {
    if (!state.user) { pending = {book, seder, verse}; return signIn(); }
    if (!await canSave()) return;
    const key = book + '|' + seder + '|' + verse;
    const learned = state.verses.has(key);
    await setDoc(userDoc(), {verses: learned ? arrayRemove(key) : arrayUnion(key), updated: serverTimestamp()}, {merge: true});
    track(learned ? 'unmark_verse' : 'mark_verse', {book, seder, verse});
}

// the reader's commentary on a verse; empty text deletes it
export async function saveNote(book, seder, verse, text) {
    if (!state.user) return signIn();
    if (!await canSave()) throw new Error('not saved');   // the note box says so
    const key = book + '|' + seder + '|' + verse;
    const ref = doc(db, 'users', state.user.uid, 'notes', key);
    text = text.trim().slice(0, NOTE_MAX);
    if (text) await setDoc(ref, {book, seder, verse, text, updated: serverTimestamp()});
    else await deleteDoc(ref);
    track(text ? 'save_note' : 'delete_note', {book, seder, verse});
}

export function getState() {
    return state;
}

// ~~~ the page: the topbar button, the learn buttons and the learned verses ~~~

function topbar() {
    const inner = document.querySelector('.topbar-inner');
    if (!inner || !state.ready) return;
    let box = document.getElementById('account');
    if (!box) {
        box = document.createElement('div');
        box.id = 'account';
        box.className = 'account';
        const install = inner.querySelector('.install');
        inner.insertBefore(box, install || null);
    }
    if (state.user) {
        const name = (state.user.displayName || state.user.email || '').split(' ')[0];
        box.innerHTML = '<a class="account-link" href="/progress.html" title="ההתקדמות שלי">' +
            '<span class="account-mark" aria-hidden="true">✓</span><span class="wide-only"></span></a>';
        box.querySelector('.wide-only').textContent = 'ההתקדמות של ' + name;
    } else {
        // the page that explains what an account gives (following the learning, writing commentary) and signs in
        // on a phone only the icon, so the menu has room
        box.innerHTML = '<a class="account-link" href="/progress.html" title="התחברות: מעקב אחרי הלימוד, ופרשנות משלכם לפסוקים" aria-label="התחברות">' +
            '<span class="account-mark" aria-hidden="true">👤</span><span class="wide-only">התחברות</span></a>';
    }
}

function refresh() {
    document.querySelectorAll('.learn-seder').forEach(b => {
        const on = state.sedarim.has(b.dataset.book + '|' + b.dataset.seder);
        b.hidden = false;
        b.setAttribute('aria-pressed', on);
        b.textContent = on ? '✓ הסדר נלמד' : 'סימון הסדר כנלמד';
    });
    document.querySelectorAll('.learn-verse').forEach(b => {
        const on = state.verses.has(b.dataset.book + '|' + b.dataset.seder + '|' + b.dataset.verse);
        b.hidden = false;
        b.setAttribute('aria-pressed', on);
        b.textContent = on ? '✓ הפסוק נלמד' : 'סימון הפסוק כנלמד';
    });
    document.querySelectorAll('.verse').forEach(v => {
        const n = v.querySelector('.vnum[data-seder]');
        if (!n) return;
        const seder = n.dataset.book + '|' + n.dataset.seder;
        v.classList.toggle('learned', state.sedarim.has(seder) || state.verses.has(seder + '|' + n.dataset.verse));
        v.classList.toggle('has-note', state.notes.has(seder + '|' + n.dataset.verse));
    });
    document.querySelectorAll('.my-note').forEach(noteEditor);
}

// the reader's commentary under the commentaries of a verse: written and saved there
function noteEditor(box) {
    const key = box.dataset.book + '|' + box.dataset.seder + '|' + box.dataset.verse;
    if (!state.ready) return;
    if (!state.user) {
        if (box.dataset.mode == 'out') return;
        box.dataset.mode = 'out';
        box.innerHTML = '<button type="button" class="note-sign-in">כתיבת פרשנות משלכם לפסוק (התחברות)</button> ' +
            '<a class="note-why" href="/progress.html">למה להירשם?</a>';
        box.querySelector('button').addEventListener('click', signIn);
        return;
    }
    const saved = (state.notes.get(key) || {}).text || '';
    if (box.dataset.mode != 'in') {
        box.dataset.mode = 'in';
        box.innerHTML = '<label class="note-label">הפרשנות שלי</label><textarea rows="3" maxlength="' + NOTE_MAX +
            '" placeholder="כתבו כאן את הפירוש שלכם לפסוק"></textarea><div class="note-tools"><button type="button" class="note-save">שמירה</button>' +
            '<span class="note-status" aria-live="polite"></span> <a href="/my-commentary.html">ספר הפרשנות שלי</a></div>';
        const area = box.querySelector('textarea'), status = box.querySelector('.note-status');
        area.value = saved;
        box.dataset.saved = saved;
        area.addEventListener('input', () => { status.textContent = area.value.trim() != box.dataset.saved ? 'לא נשמר' : ''; });
        const save = () => {
            if (area.value.trim() == box.dataset.saved) return;
            status.textContent = 'שומר...';
            saveNote(box.dataset.book, box.dataset.seder, box.dataset.verse, area.value)
                .then(() => { box.dataset.saved = area.value.trim(); status.textContent = 'נשמר ✓'; })
                .catch(() => { status.textContent = 'לא ניתן לשמור כרגע'; });
        };
        box.querySelector('.note-save').addEventListener('click', save);
        area.addEventListener('blur', save);   // leaving the box saves too
        return;
    }
    // changed elsewhere (another device): shown, unless the reader is writing here
    const area = box.querySelector('textarea');
    if (area && document.activeElement != area && area.value.trim() == box.dataset.saved && saved != box.dataset.saved) {
        area.value = saved;
        box.dataset.saved = saved;
    }
}

function changed() {
    topbar();
    refresh();
    document.dispatchEvent(new CustomEvent('masdirim:account', {detail: state}));
}

document.addEventListener('click', event => {
    const seder = event.target.closest && event.target.closest('.learn-seder');
    if (seder) { event.preventDefault(); toggleSeder(seder.dataset.book, seder.dataset.seder); return; }
    const verse = event.target.closest && event.target.closest('.learn-verse');
    if (verse) { event.preventDefault(); toggleVerse(verse.dataset.book, verse.dataset.seder, verse.dataset.verse); }
});

// the text is drawn again and again (a seder, a parasha, the commentaries): mark what is learned in it
let scheduled = false;
new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; refresh(); });
}).observe(document.body, {childList: true, subtree: true});

onAuthStateChanged(auth, async user => {
    if (stopListening) { stopListening(); stopListening = null; }
    if (stopNotes) { stopNotes(); stopNotes = null; }
    document.querySelectorAll('.my-note').forEach(box => { delete box.dataset.mode; });
    state.notes = new Map();
    state.notesReady = false;
    state.user = user;
    state.sedarim = new Set();
    state.verses = new Set();
    state.dates = {};
    state.ready = true;
    if (!user) { changed(); return; }
    track('sign_in');
    ready = prepare(user.uid);
    // a failure (no connection): the reader still sees what is saved, and nothing can be written (see canSave)
    try { await ready; } catch (e) { }
    if (state.user !== user) return;   // signed out, or another reader, meanwhile
    stopNotes = onSnapshot(collection(db, 'users', user.uid, 'notes'), snap => {
        state.notes = new Map(snap.docs.map(d => [d.id, d.data()]));
        state.notesReady = true;
        changed();
    }, () => { state.notesReady = true; changed(); });
    stopListening = onSnapshot(doc(db, 'users', user.uid), snap => {
        const data = snap.exists() ? snap.data() : {};
        state.sedarim = new Set(data.sedarim || []);
        state.verses = new Set(data.verses || []);
        state.dates = data.dates || {};
        changed();
        if (pending) {
            const p = pending;
            pending = null;
            if (p.verse) { if (!state.verses.has(p.book + '|' + p.seder + '|' + p.verse)) toggleVerse(p.book, p.seder, p.verse); }
            else if (!state.sedarim.has(p.book + '|' + p.seder)) toggleSeder(p.book, p.seder);
        }
    }, () => changed());
});

window.masdirimAccount = {signIn, signOut: signOutReader, toggleSeder, toggleVerse, saveNote, getState};
changed();
