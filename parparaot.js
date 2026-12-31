// parparaot.html: the places in the Tanakh where a run of words spells a word in their first letters
// (ראשי תיבות) or their last letters (סופי תיבות), from the first word to the last or from the last to
// the first. A final letter counts as the plain letter (ם as מ); spaces, gershayim and dots in the word are
// ignored (רמב"ם, ר.מ.ב.ם).
// The run may go on from verse to verse, but not from one book to the next.
// Also: the verses for a name, which start with its first letter and end with its last one, or have the name in them;
// the words found once in the Tanakh and special verses (API/words.json, made by build_words.py); the words two parashot have in common, and how many times each appears in each of them; and
// gematria: the verses with the same gematria as a verse, and the words with the same gematria as a word.

(function () {
    const form = document.getElementById('search-form');
    const input = document.getElementById('word');
    const results = document.getElementById('results');
    const SHOWN = 100;   // places shown in each group before "show all"
    const FINALS = {'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ'};
    const plain = s => s.replace(/[ךםןףץ]/g, c => FINALS[c]);

    function track(name, params) {
        try { if (typeof gtag == 'function') gtag('event', name, params || {}); } catch (e) { }
    }
    function escapeHtml(str) {
        return String(str).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
    }

    // the text of every verse without nikud (API/text.json) and where it is (API/map.json), in the same order.
    // first / last: the first and last letter of every word, one character per word, with "|" between books
    // so a run does not go from one book to the next; at: [verse, word] of each character
    let data = null, texts = null;
    const loadTexts = () => {
        if (!texts) {
            texts = fetch('/API/text.json').then(r => r.json());
            texts.catch(() => { texts = null; });
        }
        return texts;
    };
    function load() {
        if (!data) {
            data = Promise.all([loadTexts(), fetch('/API/map.json').then(r => r.json())])
                .then(([texts, map]) => {
                    const f = name => map.fields.indexOf(name);
                    const verses = map.verses.map((row, i) => ({
                        book: row[f('bookseder')], seder: row[f('seder')], verse: row[f('verseseder')],
                        chapterBook: row[f('bookchapter')], words: texts[i].split(' ').filter(Boolean)}));
                    let first = '', last = '';
                    const at = [];
                    verses.forEach((v, i) => {
                        if (i > 0 && v.chapterBook != verses[i - 1].chapterBook) { first += '|'; last += '|'; at.push(null); }
                        v.words.forEach((w, j) => {
                            first += plain(w[0]);
                            last += plain(w[w.length - 1]);
                            at.push([i, j]);
                        });
                    });
                    return {verses, first, last, at};
                });
            data.catch(() => { data = null; });
        }
        return data;
    }

    function find(letters, pattern) {
        const found = [];
        for (let i = letters.indexOf(pattern); i >= 0; i = letters.indexOf(pattern, i + 1)) found.push(i);
        return found;
    }

    // the twelve prophets are one book of sedarim: name the prophet too
    const bookName = v => v.book == 'תרי עשר' ? v.book + ' (' + v.chapterBook + ')' : v.book;
    const href = v => '/seder/' + encodeURIComponent(v.book.replace(/ /g, '_')) + '/' + encodeURIComponent(v.seder) + '.html#' +
        encodeURIComponent(v.verse);

    // one place: where it is, and its verses with the words of the run marked and their letter in bold
    function placeHtml(d, start, length, ends) {
        const from = d.at[start], to = d.at[start + length - 1];
        const a = d.verses[from[0]], b = d.verses[to[0]];
        let where = bookName(a) + ' סדר ' + a.seder + ' פסוק ' + a.verse;
        if (to[0] != from[0]) where += a.seder == b.seder ? '-' + b.verse : ' עד סדר ' + b.seder + ' פסוק ' + b.verse;
        let text = '';
        for (let i = from[0]; i <= to[0]; i++) {
            const v = d.verses[i];
            if (i > from[0]) text += ' <span class="verse-sep">(' + escapeHtml(v.verse) + ')</span> ';
            text += v.words.map((w, j) => {
                const inRun = (i > from[0] || j >= from[1]) && (i < to[0] || j <= to[1]);
                if (!inRun) return escapeHtml(w);
                const marked = ends ? escapeHtml(w.slice(0, -1)) + '<b>' + escapeHtml(w.slice(-1)) + '</b>'
                                    : '<b>' + escapeHtml(w[0]) + '</b>' + escapeHtml(w.slice(1));
                return '<mark>' + marked + '</mark>';
            }).join(' ');
        }
        return '<li><a href="' + href(a) + '">' + escapeHtml(where) + '</a><div class="parparaot-text">' + text + '</div></li>';
    }

    async function search(word) {
        // only the letters count: not spaces, gershayim (" ״) or dots
        const target = plain(word.replace(/[^א-ת]/g, ''));
        if (target.length < 2) {
            results.innerHTML = '<p>יש להקליד לפחות שתי אותיות.</p>';
            return;
        }
        results.innerHTML = '<p>טוען את טקסט התנ"ך ומחפש...</p>';
        let d;
        try { d = await load(); } catch (e) {
            results.innerHTML = '<p>לא ניתן לטעון את טקסט התנ"ך כרגע. נסו שוב מאוחר יותר.</p>';
            return;
        }
        const reverse = [...target].reverse().join('');
        const groups = [
            {title: 'ראשי תיבות', letters: d.first, pattern: target, ends: false},
            {title: 'ראשי תיבות מהסוף להתחלה', letters: d.first, pattern: reverse, ends: false, back: true},
            {title: 'סופי תיבות', letters: d.last, pattern: target, ends: true},
            {title: 'סופי תיבות מהסוף להתחלה', letters: d.last, pattern: reverse, ends: true, back: true},
        ].filter(g => !g.back || reverse != target);   // a word that reads the same both ways: once
        let total = 0;
        let html = '';
        groups.forEach((g, n) => {
            const found = find(g.letters, g.pattern);
            total += found.length;
            html += '<section class="parparaot-group"><h2>' + escapeHtml(g.title) + ' <span class="converter-count">' +
                (found.length == 0 ? 'לא נמצא' : found.length == 1 ? 'מקום אחד' : found.length + ' מקומות') + '</span></h2>';
            if (found.length) {
                html += '<ol>' + found.slice(0, SHOWN).map(i => placeHtml(d, i, target.length, g.ends)).join('') + '</ol>';
                if (found.length > SHOWN)
                    html += '<button type="button" class="btn btn-outline" data-more="' + n + '">הצגת כל ' + found.length + ' המקומות</button>';
            }
            html += '</section>';
            g.found = found;
        });
        const shown = escapeHtml(word.replace(/[^א-ת ]/g, '').replace(/\s+/g, ' ').trim());
        results.innerHTML = '<p class="parparaot-summary">' + (total == 0 ? 'לא נמצאו מקומות' : total == 1 ? 'נמצא מקום אחד' :
            'נמצאו ' + total + ' מקומות') + ' שבהם "' + shown + '" כתוב בראשי התיבות או בסופי התיבות.</p>' + html;
        results.querySelectorAll('[data-more]').forEach(button => button.addEventListener('click', () => {
            const g = groups[Number(button.dataset.more)];
            button.previousElementSibling.innerHTML = g.found.map(i => placeHtml(d, i, target.length, g.ends)).join('');
            button.remove();
        }));
        track('parparaot_search', {search_term: target, results: total});
    }

    form.addEventListener('submit', event => {
        event.preventDefault();
        const word = input.value.trim();
        // the address keeps the search, so it can be shared
        const params = new URLSearchParams(location.search);
        if (word) params.set('q', word); else params.delete('q');
        try { history.replaceState(null, '', params.toString() ? '?' + params.toString() : location.pathname); } catch (e) { }
        search(word);
    });

    // ~~~ the words two parashot have in common ~~~
    const commonForm = document.getElementById('common-form');
    const selectA = document.getElementById('parasha-a');
    const selectB = document.getElementById('parasha-b');
    const common = document.getElementById('common');

    // words are compared by a base form: without the ו of "and" ("ואת" is "את"), without the ה of "the"
    // ("הארץ" is "ארץ"; only when three letters or more are left, so "הלך" and "היה" stay), and in the
    // singular: "ים" goes ("מלכים" is "מלך") and "ות" becomes "ה" ("תורות" is "תורה"); final letters count
    // as plain ones. Nouns that only look plural (שמים, מים, אלהים...) stay as they are.
    const NOT_PLURAL = new Set(['אלהים', 'שמים', 'מים', 'פנים', 'חיים', 'מצרים', 'ירושלים', 'רחמים', 'אפרים', 'כפרים',
        'בכורים', 'כלאים', 'נעורים', 'מלואים', 'עשרים', 'שלשים', 'ארבעים', 'חמשים', 'ששים', 'שבעים', 'שמנים', 'תשעים',
        'מאתים', 'שנים', 'שתים', 'אלפים', 'תאומים']);
    function base(word) {
        let w = word;
        if (w.length > 2 && w[0] == 'ו') w = w.slice(1);
        if (w.length > 3 && w[0] == 'ה') w = w.slice(1);
        // at least three letters are left, so "כלים" and "אלים" do not become "כל" and "אל"
        if (!NOT_PLURAL.has(w) && w.length > 4) {
            if (w.endsWith('ים')) w = w.slice(0, -2);
            else if (w.endsWith('ות')) w = w.slice(0, -2) + 'ה';
        }
        return plain(w);
    }

    // each base form of a parasha (a double one, ויקהל-פקודי, is both): how many times it appears, and
    // in which forms, from API/parashot.json: the verses of each parasha, as places in API/text.json
    let ranges = null;
    function loadRanges() {
        if (!ranges) {
            ranges = fetch('/API/parashot.json').then(r => r.json());
            ranges.catch(() => { ranges = null; });
        }
        return ranges;
    }
    async function countWords(parasha) {
        const [all, places] = await Promise.all([loadTexts(), loadRanges()]);
        const counts = new Map();
        parasha.split('-').forEach(name => {
            const [first, last] = places[name];
            for (let i = first; i <= last; i++)
                all[i].split(' ').filter(Boolean).forEach(word => {
                    const key = base(word);
                    if (!counts.has(key)) counts.set(key, {count: 0, forms: new Map()});
                    const c = counts.get(key);
                    c.count++;
                    c.forms.set(word, (c.forms.get(word) || 0) + 1);
                });
        });
        return counts;
    }

    // the forms of a word in both parashot, the most frequent first
    function forms(x, y) {
        const all = new Map(x.forms);
        y.forms.forEach((n, w) => all.set(w, (all.get(w) || 0) + n));
        return [...all.entries()].sort((p, q) => q[1] - p[1]).map(e => e[0]);
    }

    async function compare(a, b) {
        if (!a || !b) {
            common.innerHTML = '<p>יש לבחור שתי פרשות.</p>';
            return;
        }
        if (a == b) {
            common.innerHTML = '<p>יש לבחור שתי פרשות שונות.</p>';
            return;
        }
        common.innerHTML = '<p>טוען את הפרשות ומשווה...</p>';
        let ca, cb;
        try { [ca, cb] = await Promise.all([countWords(a), countWords(b)]); } catch (e) {
            ranges = null;
            common.innerHTML = '<p>לא ניתן לטעון את הפרשות כרגע. נסו שוב מאוחר יותר.</p>';
            return;
        }
        // the common words, the most frequent (in both parashot together) first
        const total = w => ca.get(w).count + cb.get(w).count;
        const words = [...ca.keys()].filter(w => cb.has(w)).sort((x, y) => total(y) - total(x) || x.localeCompare(y, 'he'));
        // the word as its most frequent form, with its other forms after it in small print
        const row = w => {
            const [first, ...rest] = forms(ca.get(w), cb.get(w));
            return '<tr><td>' + escapeHtml(first) + (rest.length ? ' <small>' + escapeHtml(rest.join(', ')) + '</small>' : '') +
                '</td><td>' + ca.get(w).count + '</td><td>' + cb.get(w).count + '</td></tr>';
        };
        common.innerHTML = '<p class="parparaot-summary">' + (words.length == 1 ? 'מילה אחת משותפת' : words.length + ' מילים משותפות') +
            ' לפרשת ' + escapeHtml(a) + ' (' + ca.size + ' מילים שונות) ולפרשת ' + escapeHtml(b) + ' (' + cb.size + ' מילים שונות).</p>' +
            (words.length ? '<table class="parparaot-common"><thead><tr><th>מילה</th><th>פרשת ' + escapeHtml(a) + '</th><th>פרשת ' +
                escapeHtml(b) + '</th></tr></thead><tbody>' +
                words.map(row).join('') +
                '</tbody></table>' : '');
        track('parparaot_common', {parasha_a: a, parasha_b: b, words: words.length});
    }

    commonForm.addEventListener('submit', event => {
        event.preventDefault();
        const params = new URLSearchParams(location.search);
        params.set('a', selectA.value);
        params.set('b', selectB.value);
        try { history.replaceState(null, '', '?' + params.toString()); } catch (e) { }
        compare(selectA.value, selectB.value);
    });

    // ~~~ gematria: א = 1 ... ת = 400; a final letter is worth its plain letter (ך = 20, ם = 40) ~~~
    const VALUES = {};
    'אבגדהוזחטיכלמנסעפצקרשת'.split('').forEach((c, i) => { VALUES[c] = i < 10 ? i + 1 : i < 19 ? (i - 8) * 10 : (i - 17) * 100; });
    const gematria = text => [...plain(text)].reduce((sum, c) => sum + (VALUES[c] || 0), 0);
    const where = v => bookName(v) + ' סדר ' + v.seder + ' פסוק ' + v.verse;
    const verseItem = v => '<li><a href="' + href(v) + '">' + escapeHtml(where(v)) + '</a><div class="parparaot-text">' +
        escapeHtml(v.words.join(' ')) + '</div></li>';
    // a list of places, the first SHOWN of them and a button for the rest
    function listHtml(items, render, id, shown = SHOWN) {
        return '<ol id="' + id + '">' + items.slice(0, shown).map(render).join('') + '</ol>' +
            (items.length > shown ? '<button type="button" class="btn btn-outline" data-all="' + id + '">הצגת כל ' + items.length + '</button>' : '');
    }
    function showAll(box, items, render) {
        const button = box.querySelector('[data-all]');
        if (button) button.addEventListener('click', () => {
            document.getElementById(button.dataset.all).innerHTML = items.map(render).join('');
            button.remove();
        });
    }

    // ~~~ a verse for a name: it starts with the first letter of the name and ends with the last one, or has the name in it ~~~
    const nameBox = document.getElementById('name-verses');
    const NAME_SHOWN = 10;
    const length = v => v.words.join('').length;
    // the letters that count are in bold, and the name itself is marked
    const nameItem = (name, ends) => v => '<li><a href="' + href(v) + '">' + escapeHtml(where(v)) + '</a><div class="parparaot-text">' +
        v.words.map((w, j) => {
            const from = ends && j == 0 ? 1 : 0, to = ends && j == v.words.length - 1 ? w.length - 1 : w.length;
            const text = (from ? '<b>' + escapeHtml(w[0]) + '</b>' : '') + escapeHtml(w.slice(from, Math.max(from, to))) +
                (to < w.length && to >= from ? '<b>' + escapeHtml(w.slice(to)) + '</b>' : '');
            return w == name ? '<mark>' + text + '</mark>' : text;
        }).join(' ') + '</div></li>';
    async function nameVerses(text) {
        const names = [...new Set(text.replace(/[-־]/g, ' ').replace(/[^א-ת ]/g, '').split(' ').filter(n => n.length > 1))];
        if (!names.length) {
            nameBox.innerHTML = '<p>יש להקליד שם של שתי אותיות לפחות.</p>';
            return;
        }
        nameBox.innerHTML = '<p>טוען את טקסט התנ"ך ומחפש...</p>';
        let d;
        try { d = await load(); } catch (e) {
            nameBox.innerHTML = '<p>לא ניתן לטעון את טקסט התנ"ך כרגע. נסו שוב מאוחר יותר.</p>';
            return;
        }
        const lists = [];
        nameBox.innerHTML = names.map(name => {
            const first = plain(name[0]), last = plain(name[name.length - 1]);
            const matching = v => plain(v.words[0][0]) == first && plain(v.words[v.words.length - 1].slice(-1)) == last;
            // the verses of Tehillim first, as they suit a prayer, and the short ones first: they are easy to remember
            const byPrayer = (a, b) => (b.book == 'תהילים') - (a.book == 'תהילים') || length(a) - length(b);
            const letters = d.verses.filter(matching).sort(byPrayer);
            const written = d.verses.filter(v => v.words.includes(name)).sort(byPrayer);
            const group = (title, items, ends) => {
                const id = 'name-list-' + lists.length;
                lists.push({items, render: nameItem(name, ends)});
                return '<section class="parparaot-group"><h3>' + title + ' <span class="converter-count">' +
                    (items.length == 0 ? 'לא נמצא' : items.length == 1 ? 'פסוק אחד' : items.length + ' פסוקים') + '</span></h3>' +
                    (items.length ? listHtml(items, nameItem(name, ends), id, NAME_SHOWN) : '') + '</section>';
            };
            return '<p class="parparaot-summary">פסוקים לשם ' + escapeHtml(name) + '</p>' +
                group('מתחילים באות ' + escapeHtml(name[0]) + ' ומסתיימים באות ' + escapeHtml(name[name.length - 1]), letters, true) +
                group('השם ' + escapeHtml(name) + ' כתוב בהם', written, false);
        }).join('');
        nameBox.querySelectorAll('.parparaot-group').forEach((box, i) => showAll(box, lists[i].items, lists[i].render));
        // people type their own name: it is not sent to Analytics and not kept in the address
        track('parparaot_name', {names: names.length});
    }
    document.getElementById('name-form').addEventListener('submit', event => {
        event.preventDefault();
        nameVerses(document.getElementById('name-word').value);
    });

    // ~~~ the words found once in the Tanakh, and special verses: API/words.json, where a verse is its place in d.verses ~~~
    let wordLists = null;
    async function loadLists(box) {
        box.innerHTML = '<p>טוען את טקסט התנ"ך...</p>';
        if (!wordLists) {
            wordLists = fetch('/API/words.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
            wordLists.catch(() => { wordLists = null; });
        }
        try {
            const [d, lists, places] = await Promise.all([load(), wordLists, loadRanges()]);
            return {d, lists, places};
        } catch (e) {
            box.innerHTML = '<p>לא ניתן לטעון את הנתונים כרגע. נסו שוב מאוחר יותר.</p>';
            return null;
        }
    }

    const onceBox = document.getElementById('once'), onceBook = document.getElementById('once-book'),
        onceSeder = document.getElementById('once-seder'), onceParasha = document.getElementById('once-parasha');
    // of a parasha, or of a book and a seder in it, or of the whole Tanakh
    async function showOnce(book, seder, parasha) {
        const loaded = await loadLists(onceBox);
        if (!loaded) return;
        const verses = loaded.d.verses;
        const parts = parasha ? parasha.split('-').map(name => loaded.places[name]).filter(Boolean) : [];
        const items = loaded.lists.once.filter(([i]) => parasha ? parts.some(([first, last]) => i >= first && i <= last) : (!book || verses[i].book == book) && (!book || !seder || verses[i].seder == seder));
        const item = ([i, word]) => '<li><b>' + escapeHtml(word) + '</b>: <a href="' + href(verses[i]) + '">' + escapeHtml(where(verses[i])) +
            '</a><div class="parparaot-text">' + verses[i].words.map(w => w == word ? '<mark>' + escapeHtml(w) + '</mark>' : escapeHtml(w)).join(' ') +
            '</div></li>';
        const place = parasha ? 'בפרשת ' + escapeHtml(parasha) : !book ? 'בתנ"ך' : 'בספר ' + escapeHtml(book) + (seder ? ' סדר ' + escapeHtml(seder) : '');
        onceBox.innerHTML = '<p class="parparaot-summary">' + (items.length == 0 ? 'לא נמצאו מילים כאלה ' : items.length == 1 ? 'מילה אחת ' :
            items.length + ' מילים ') + place + '.</p>' + (items.length ? listHtml(items, item, 'once-list') : '');
        showAll(onceBox, items, item);
        track('parparaot_once', {book: parasha ? '' : book || 'הכל', seder: seder, parasha: parasha, results: items.length});
    }
    document.getElementById('once-form').addEventListener('submit', event => {
        event.preventDefault();
        const book = onceBook.value, seder = book ? number(onceSeder.value) : '', parasha = onceParasha.value;
        // the address keeps the choice, so it can be shared
        keep({once: '1', book: book, seder: seder, parasha: parasha});
        showOnce(book, seder, parasha);
    });
    // a parasha, or a book: choosing one clears the other
    onceParasha.addEventListener('change', () => { if (onceParasha.value) { onceBook.value = ''; onceSeder.value = ''; } });
    onceBook.addEventListener('change', () => { if (onceBook.value) onceParasha.value = ''; });

    const specialBox = document.getElementById('special'), specialKind = document.getElementById('special-kind');
    async function showSpecial() {
        const kind = specialKind.value, title = specialKind.selectedOptions[0].text;
        const loaded = await loadLists(specialBox);
        if (!loaded) return;
        const items = loaded.lists[kind].map(i => loaded.d.verses[i]);
        specialBox.innerHTML = '<p class="parparaot-summary">' + escapeHtml(title) + ': ' +
            (items.length == 1 ? 'פסוק אחד' : items.length + ' פסוקים') + '</p>' + listHtml(items, verseItem, 'special-list');
        track('parparaot_special', {kind: kind});
    }
    document.getElementById('special-form').addEventListener('submit', event => {
        event.preventDefault();
        keep({special: specialKind.value});
        showSpecial();
    });

    // the value of every verse, computed once
    let verseValues = null;
    async function valued() {
        const d = await load();
        if (!verseValues) verseValues = d.verses.map(v => gematria(v.words.join('')));
        return d;
    }

    const verseBox = document.getElementById('verse-gematria');
    const number = s => s.replace(/[^א-ת]/g, '');
    async function verseGematria(book, seder, verse) {
        if (!book || !seder || !verse) {
            verseBox.innerHTML = '<p>יש לבחור ספר ולהקליד סדר ופסוק.</p>';
            return;
        }
        verseBox.innerHTML = '<p>טוען את טקסט התנ"ך ומחשב...</p>';
        let d;
        try { d = await valued(); } catch (e) {
            verseBox.innerHTML = '<p>לא ניתן לטעון את טקסט התנ"ך כרגע. נסו שוב מאוחר יותר.</p>';
            return;
        }
        const i = d.verses.findIndex(v => v.book == book && v.seder == number(seder) && v.verse == number(verse));
        if (i < 0) {
            verseBox.innerHTML = '<p>לא נמצא פסוק ' + escapeHtml(number(verse)) + ' בסדר ' + escapeHtml(number(seder)) + ' בספר ' +
                escapeHtml(book) + '.</p>';
            return;
        }
        const value = verseValues[i];
        const same = d.verses.filter((v, j) => j != i && verseValues[j] == value);
        verseBox.innerHTML = '<p class="parparaot-summary">הגימטריה של ' + escapeHtml(where(d.verses[i])) + ': ' + value + '.</p>' +
            '<div class="parparaot-text">' + escapeHtml(d.verses[i].words.join(' ')) + '</div>' +
            '<h3>' + (same.length == 0 ? 'אין פסוק אחר עם גימטריה זו' : same.length == 1 ? 'פסוק אחד נוסף עם גימטריה זו' :
                same.length + ' פסוקים נוספים עם גימטריה זו') + '</h3>' + (same.length ? listHtml(same, verseItem, 'same-verses') : '');
        showAll(verseBox, same, verseItem);
        track('gematria_verse', {book: book, seder: number(seder), verse: number(verse), value: value, results: same.length});
    }

    const wordBox = document.getElementById('word-gematria');
    async function wordGematria(text) {
        const value = /^\s*\d+\s*$/.test(text) ? Number(text) : gematria(text.replace(/[^א-ת]/g, ''));
        if (!value) {
            wordBox.innerHTML = '<p>יש להקליד מילה, שם או מספר.</p>';
            return;
        }
        wordBox.innerHTML = '<p>טוען את טקסט התנ"ך ומחפש...</p>';
        let d;
        try { d = await load(); } catch (e) {
            wordBox.innerHTML = '<p>לא ניתן לטעון את טקסט התנ"ך כרגע. נסו שוב מאוחר יותר.</p>';
            return;
        }
        // every word of the Tanakh with this value, and how many times it is written, the most frequent first
        const counts = new Map();
        d.verses.forEach(v => v.words.forEach(w => { if (gematria(w) == value) counts.set(w, (counts.get(w) || 0) + 1); }));
        const words = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'he'));
        // each word is a link to the word search of the home page, which shows where it is written
        const item = ([w, n]) => '<li><a href="/?q=' + encodeURIComponent(w) + '">' + escapeHtml(w) + '</a> <small>' +
            (n == 1 ? 'פעם אחת' : n + ' פעמים') + '</small></li>';
        const lead = /^\s*\d+\s*$/.test(text) ? 'גימטריה ' + value + ': ' :
            'הגימטריה של "' + escapeHtml(text.replace(/[^א-ת"״' ]/g, '').trim()) + '" היא ' + value + '. ';
        wordBox.innerHTML = '<p class="parparaot-summary">' + lead +
            (words.length == 0 ? 'אין בתנ"ך מילה עם גימטריה זו.' : words.length == 1 ? 'בתנ"ך יש מילה אחת עם גימטריה זו.' :
                'בתנ"ך יש ' + words.length + ' מילים שונות עם גימטריה זו.') + '</p>' +
            (words.length ? '<ul class="parparaot-words" id="same-words">' + words.slice(0, 300).map(item).join('') + '</ul>' +
                (words.length > 300 ? '<button type="button" class="btn btn-outline" data-all="same-words">הצגת כל ' + words.length + '</button>' : '') : '');
        showAll(wordBox, words, item);
        track('gematria_word', {search_term: text.trim(), value: value, results: words.length});
    }

    const keep = (pairs) => {
        const params = new URLSearchParams(location.search);
        Object.entries(pairs).forEach(([k, v]) => { if (v) params.set(k, v); else params.delete(k); });
        try { history.replaceState(null, '', params.toString() ? '?' + params.toString() : location.pathname); } catch (e) { }
    };
    const gBook = document.getElementById('g-book'), gSeder = document.getElementById('g-seder'), gVerse = document.getElementById('g-verse');
    document.getElementById('verse-form').addEventListener('submit', event => {
        event.preventDefault();
        keep({vb: gBook.value, vs: number(gSeder.value), vv: number(gVerse.value)});
        verseGematria(gBook.value, gSeder.value, gVerse.value);
    });
    [...gBook.options].filter(o => o.value).forEach(o => onceBook.append(o.cloneNode(true)));
    [...selectA.options].filter(o => o.value).forEach(o => onceParasha.append(o.cloneNode(true)));
    const gWord = document.getElementById('g-word');
    document.getElementById('word-form').addEventListener('submit', event => {
        event.preventDefault();
        keep({g: gWord.value.trim()});
        wordGematria(gWord.value);
    });

    const params = new URLSearchParams(location.search);
    if (params.get('vb') && params.get('vs') && params.get('vv')) {
        gBook.value = params.get('vb');
        gSeder.value = params.get('vs');
        gVerse.value = params.get('vv');
        verseGematria(gBook.value, gSeder.value, gVerse.value);
    }
    if (params.get('once')) {
        onceParasha.value = params.get('parasha') || '';
        if (!onceParasha.value) {   // also when there is no such parasha
            onceParasha.value = '';
            onceBook.value = params.get('book') || '';
            if (!onceBook.value) onceBook.value = '';
            onceSeder.value = onceBook.value ? number(params.get('seder') || '') : '';
        }
        showOnce(onceBook.value, number(onceSeder.value), onceParasha.value);
    }
    if (params.get('special')) {
        specialKind.value = params.get('special');
        if (specialKind.value) showSpecial(); else specialKind.selectedIndex = 0;
    }
    if (params.get('g')) {
        gWord.value = params.get('g');
        wordGematria(gWord.value);
    }
    const query = params.get('q');
    if (query) {
        input.value = query;
        search(query);
    }
    if (params.get('a') && params.get('b')) {
        selectA.value = params.get('a');
        selectB.value = params.get('b');
        compare(selectA.value, selectB.value);
    }
})();
