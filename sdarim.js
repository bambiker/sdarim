async function start(){
   await Promise.all([lettersReady, sectionsReady, songsReady, summariesReady]);

   // the tools of the static pages (layout.js) open their result here: ?q= a word search,
   // ?cbook=&chapter=&cverse= a chapter to convert
   const query = GetURLParameter('q');
   if (query) {
       document.getElementById("free").value = decode(query);
       await findfree();
       document.getElementById("result").scrollIntoView();
       return;
   }
   const chapterParam = GetURLParameter('chapter');
   if (chapterParam && GetURLParameter('cbook')) {
       document.getElementById("cbook").value = removeunderscore(decode(GetURLParameter('cbook')));
       document.getElementById("chapter").value = decode(chapterParam);
       document.getElementById("cverse").value = decode(GetURLParameter('cverse') || '');
       await chapter2seder();
       const mark = document.querySelector("#result mark");
       if (mark && document.getElementById("sverse").value != 'א') mark.scrollIntoView({block: "center"});
       else document.getElementById("result").scrollIntoView();
       return;
   }

   try{
          book  = removeunderscore(decode(GetURLParameter('book')));
          seder = decode(GetURLParameter('seder'));
          verse = decode(GetURLParameter('verse'));
      
          const filtArray2 = await getSederVerses(book, seder);
          userSeder(filtArray2, book, seder, verse)
          document.title=" מסדירים בספר " + book + " סדר " + seder;
          urlname = siteUrl(book, seder, verse);
          setUrlLink(urlname);
          document.getElementById("sbook").value  = book;
          document.getElementById("seder").value  = seder;
          document.getElementById("sverse").value  = verse;      
          // opened from a link: go straight to the text (on a phone it starts below the header and forms).
          // A link to a verse puts it in the middle of the screen, with the verses before it above it,
          // so it is clear where the reader is
          const mark = document.querySelector("#result mark");
          if (filtArray2.length && mark && verse && verse != 'א') mark.scrollIntoView({block: "center"});
          else if (filtArray2.length) document.getElementById("result").scrollIntoView();
      }
      catch (err)
    {
       try{
          parasha  = removeunderscore(decode(GetURLParameter('parasha')));
          document.getElementById("parasha").value = parasha;
          findparasha().then(() => document.getElementById("result").scrollIntoView());
       }
          catch{
       urlname = "https://www.masdirim.org";
       setUrlLink(urlname); 
       const result = document.getElementById("result");
       if (result) result.innerHTML  = "";
               }
    }

    return;
 }

let sdarimPromise = null;
function loadSdarim() {
    if (!sdarimPromise) {
        sdarimPromise = fetch("/sdarim.json").then(response => response.json());
        sdarimPromise.catch(() => { sdarimPromise = null; });
    }
    return sdarimPromise;
}

// ~~~~~~~~ data access ~~~~~~~~
// Showing a seder, a parasha or converting a verse only needs the small files in API/
// (a seder is about 20KB); the full sdarim.json (15MB) is only downloaded for free search,
// or if a small file can't be loaded.

const jsonCache = {};
function loadJson(path) {
    if (!jsonCache[path]) {
        jsonCache[path] = fetch(path).then(response => {
            if (response.status == 404) return null;   // no such seder / verse
            if (!response.ok) throw new Error(response.status);
            return response.json();
        });
        jsonCache[path].catch(() => { delete jsonCache[path]; });
    }
    return jsonCache[path];
}

function apiPath(...parts) {
    return '/API/' + encodeURIComponent(parts.join('_').replace(/ /g, '_') + '.json');
}

async function getSederVerses(book, seder) {
    try {
        return (await loadJson(apiPath('seder', seder, book))) || [];
    } catch (err) {
        const json = await loadSdarim();
        return json.seder.filter(v => v.bookseder === book && v.seder === seder);
    }
}

async function getChapterVerse(book, chapter, verse) {
    try {
        return await loadJson(apiPath('chapter', verse, chapter, book));
    } catch (err) {
        const json = await loadSdarim();
        return json.seder.find(v => v.bookchapter === book && v.chapter === chapter && v.versechapter === verse) || null;
    }
}

// all sedarim in order: [{book, seder, parashot, ...}], from API/sedarim.json (236KB)
async function getSederIndex() {
    try {
        const index = await loadJson('/API/sedarim.json');
        if (index) return index;
    } catch (err) { }
    const json = await loadSdarim();
    const index = [];
    json.seder.forEach(v => {
        let last = index[index.length - 1];
        if (!last || last.book !== v.bookseder || last.seder !== v.seder) index.push(last = {book: v.bookseder, seder: v.seder, parashot: []});
        if (v.parasha && !last.parashot.includes(v.parasha)) last.parashot.push(v.parasha);
    });
    return index;
}

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
}

// the link shown under the text ("קישור ישיר לדף זה") and sent on WhatsApp: it opens the whole site,
// with the seder shown and the verse marked (the static page stays the canonical page for search engines)
function siteUrl(book, seder, verse) {
    return "https://www.masdirim.org/?book=" + addunderscore(book) + "&seder=" + seder + "&verse=" + (verse || 'א');
}

// the static page of a seder (made by build_pages.py): it has the text in the page itself,
// so it shows a proper preview when shared and can be found by search engines
function sederPageUrl(book, seder, verse) {
    return "https://www.masdirim.org/seder/" + addunderscore(book) + "/" + seder + ".html" + (verse && verse != 'א' ? "#" + verse : "");
}

// tell search engines that the static page is the main copy of what is shown here
function setCanonical(url) {
    const link = document.getElementById("canonical");
    if (link) link.href = url;
}

// ~~~ the big, small and raised letters (API/letters.json, made by build_letters.py), in their size ~~~
let specialLetters = null;
const lettersReady = loadJson('/API/letters.json').then(data => { specialLetters = data || {}; }).catch(() => { specialLetters = {}; });

// ~~~ the open and closed sections (API/sections.json, made by build_sections.py): after the last verse of a
// section, a new line (פתוחה) or a space of nine letters (סתומה), as in a Torah scroll ~~~
let sections = {};
const sectionsReady = loadJson('/API/sections.json').then(data => { sections = data || {}; }).catch(() => { });
function sectionAfter(v) {
    const kind = sections[v.bookchapter + '|' + v.chapter + '|' + v.versechapter];
    return kind == 'פ' ? '<br class="petucha">' : kind == 'ס' ? '<span class="setuma" aria-hidden="true"></span>' : '';
}
// ~~~ a short summary of each seder (API/summaries.json, for now only for some of the books), above its text ~~~
let summaries = {};
const summariesReady = loadJson('/API/summaries.json').then(data => { summaries = data || {}; }).catch(() => { });

// as summary_html() in build_pages.py
function summaryHtml(book, seder) {
    const summary = summaries[book + '|' + seder];
    if (!summary) return '';
    return '<section class="seder-summary" aria-label="סיכום הסדר"><p><strong>סיכום הסדר:</strong> ' + escapeHtml(summary) + '</p>' +
        '<p class="seder-summary-note">הסיכום לפי פשט הפסוקים, ואינו תחליף ללימוד הפסוקים, חז"ל והמפרשים.</p></section>';
}

// ~~~ the songs written in a special form (API/songs.json, made by build_songs.py): a gap between the parts
// of a line, and a new line where the source has it, as in a Torah scroll ~~~
let songs = {};
const songsReady = loadJson('/API/songs.json').then(data => { songs = data || {}; }).catch(() => { });
const SONG_MARK = {gap: '\uE004', line: '\uE005'};
const SONG_HTML = {'\uE004': '<span class="song-gap" aria-hidden="true"></span>', '\uE005': '<br class="song-line">'};
function songMarks(v) {
    return songs[v.bookchapter + '|' + v.chapter + '|' + v.versechapter] || [];
}
// the gap or new line before the verse
function songBefore(v) {
    return songMarks(v).filter(m => m[0] == 0).map(m => SONG_HTML[SONG_MARK[m[1]]]).join('');
}
// the lines of a song are kept whole: on a narrow screen (or a big font) the song's verses are made smaller,
// step by step, until none of its lines goes on to a second line
// the lines of a song that have gaps (a line of the song, between new lines), each as [range, its gaps]; none
// in a song whose lines are not known (only gaps)
function songLines(run, gaps) {
    const box = run[0].parentNode;
    const range = document.createRange();
    let start = run[0], end = run[run.length - 1];
    while (start.previousElementSibling && start.previousElementSibling.matches('.song-gap, br')) start = start.previousElementSibling;
    while (end.nextElementSibling && end.nextElementSibling.matches('br')) end = end.nextElementSibling;
    range.setStartBefore(start);
    range.setEndAfter(end);
    const breaks = [...box.querySelectorAll('br')].filter(b => range.intersectsNode(b)).map(b => [b, false]);
    if (!breaks.some(([b]) => b.matches('.song-line'))) return [];
    // the song at the top of the text, or before a title or the end of a chapter: a line ends there too
    const notText = el => !el || !el.matches('.verse, mark, .song-gap, br');
    if (notText(start.previousElementSibling) && (!breaks.length || breaks[0][0] != start)) breaks.unshift([start, true]);
    if (notText(end.nextElementSibling) && (!breaks.length || breaks[breaks.length - 1][0] != end)) breaks.push([end, true]);
    const lines = [];
    for (let i = 0; i + 1 < breaks.length; i++) {
        const line = document.createRange();
        if (breaks[i][1]) line.setStartBefore(breaks[i][0]); else line.setStartAfter(breaks[i][0]);
        if (breaks[i + 1][1]) line.setEndAfter(breaks[i + 1][0]); else line.setEndBefore(breaks[i + 1][0]);
        const inLine = gaps.filter(g => line.intersectsNode(g));
        if (inLine.length) lines.push([line, inLine]);
    }
    return lines;
}
// the rectangles of a line, and whether it is shown on one line of the screen
function lineRects(line, size) {
    const rects = [...line.getClientRects()].filter(r => r.width > 0 && r.height > 0);
    const bottoms = rects.map(r => r.bottom);
    return [rects, rects.length && Math.max(...bottoms) - Math.min(...bottoms) <= size];
}
function fitSongs() {
    // the songs on the page: runs of song verses one after the other
    // (the verse asked for, on the home page, is marked: <mark><span class="verse">; the mark stands for it)
    const runs = [];
    document.querySelectorAll('.verse.song').forEach(v => {
        const unit = v.parentElement.tagName == 'MARK' ? v.parentElement : v;
        let prev = unit.previousElementSibling;
        while (prev && (prev.matches('br') || prev.matches('.song-gap, .setuma'))) prev = prev.previousElementSibling;
        if (prev && runs.length && runs[runs.length - 1].includes(prev)) runs[runs.length - 1].push(unit);
        else runs.push([unit]);
    });
    runs.forEach(run => {
        if (!run[0].offsetParent) return;   // not shown (a closed tab)
        const gaps = songGaps(run);
        gaps.forEach(g => { g.style.width = ''; });
        run.forEach(v => { v.style.fontSize = ''; });
        const lines = songLines(run, gaps);
        if (!lines.length) return;   // a song whose lines are not known: as it is
        for (const size of [1, .95, .9, .85, .8, .75, .7]) {
            run.forEach(v => { v.style.fontSize = size == 1 ? '' : size + 'em'; });
            const px = parseFloat(getComputedStyle(run[0]).fontSize);
            if (lines.every(([line]) => lineRects(line, px)[1])) break;
        }
        bricks(run, lines);
    });
}
// the gaps of a song, from the one before its first verse to the last one in it
function songGaps(run) {
    const range = document.createRange();
    let first = run[0];
    while (first.previousElementSibling && first.previousElementSibling.matches('.song-gap, br.song-line')) first = first.previousElementSibling;
    range.setStartBefore(first);
    range.setEndAfter(run[run.length - 1]);
    return [...run[0].parentNode.querySelectorAll('.song-gap')].filter(g => range.intersectsNode(g));
}
// "a half brick over a whole brick" (אריח על גבי לבנה), as in a Torah scroll: each line of the song fills the
// width, the room left in it shared by its gaps, so its first part is at the right edge and its last at the
// left, and the middle part of a line in three parts stands over the gap of the line above it
function bricks(run, lines) {
    const box = run[0].parentNode;
    const style = getComputedStyle(box);
    const left = box.getBoundingClientRect().left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
    const px = parseFloat(getComputedStyle(run[0]).fontSize);
    const wide = [];
    lines.forEach(([line, inLine]) => {
        const [rects, one] = lineRects(line, px);
        if (!one) return;   // too long for the width: as it is
        const room = Math.min(...rects.map(r => r.left)) - left - 2;
        if (room > 0) wide.push([inLine, room / inLine.length]);
    });
    // all measured first, then widened (a wider gap does not move the other lines)
    wide.forEach(([inLine, more]) => inLine.forEach(g => { g.style.width = (g.getBoundingClientRect().width + more) + 'px'; }));
}
let songsScheduled = false;
function scheduleFitSongs() {
    if (songsScheduled) return;
    songsScheduled = true;
    requestAnimationFrame(() => { songsScheduled = false; if (document.querySelector('.verse.song')) fitSongs(); });
}
new MutationObserver(scheduleFitSongs).observe(document.documentElement, {childList: true, subtree: true});
window.addEventListener('resize', scheduleFitSongs);
window.addEventListener('beforeprint', () => { if (document.querySelector('.verse.song')) fitSongs(); });   // the width of the page
window.addEventListener('afterprint', scheduleFitSongs);
if (document.fonts) document.fonts.ready.then(scheduleFitSongs);

function songSpans(html) {
    return html.replace(/([\uE004\uE005]) ?/g, (m, mark) => SONG_HTML[mark]);
}
const LETTER_START = {big: '\uE000', small: '\uE001', raised: '\uE002'};
const LETTER_END = '\uE003';

// the verse's text with the special letters (and their nikud) between marks; letterSpans() makes them spans
function withLetters(v) {
    const marks = (specialLetters && specialLetters[v.bookchapter + '|' + v.chapter + '|' + v.versechapter]) || [];
    const inside = songMarks(v).filter(m => m[0] > 0);
    if ((!marks.length && !inside.length) || !v.versenikud) return v.versenikud;
    const words = v.versenikud.split(' ');
    marks.slice().sort((a, b) => b[1] - a[1]).forEach(([w, n, kind]) => {
        const word = words[w];
        const at = [...word].reduce((list, c, i) => (c >= 'א' && c <= 'ת' ? list.concat(i) : list), [])[n];
        if (at === undefined) return;
        let end = at + 1;
        while (end < word.length && /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/.test(word[end])) end++;
        words[w] = word.slice(0, at) + LETTER_START[kind] + word.slice(at, end) + LETTER_END + word.slice(end);
    });
    // a token of its own before the word, after the letters are marked
    inside.forEach(([w, kind]) => { if (w < words.length) words[w] = SONG_MARK[kind] + ' ' + words[w]; });
    return words.join(' ');
}

function letterSpans(html) {
    const kinds = {'\uE000': 'big', '\uE001': 'small', '\uE002': 'raised'};
    return html.replace(/([\uE000-\uE002])(.*?)\uE003/g, (m, mark, text) => '<span class="letter-' + kinds[mark] + '">' + text + '</span>');
}

// a verse with its number; clicking the number opens the commentaries (commentary.js)
// after: not the first verse in its block (a song's gap or new line between verses is not put at the top)
function verseHtml(v, after) {
    // the number is not a link: a click on it, or on the verse, opens the commentaries (commentary.js),
    // which also show where the verse is by the chapters (data-chapter)
    return (after ? songBefore(v) : '') + '<span class="verse' + (songMarks(v).length ? ' song' : '') + '"><span class="vnum" role="button" tabindex="0" title="פירושים" data-book="' + escapeHtml(v.bookseder) +
        '" data-seder="' + escapeHtml(v.seder) + '" data-verse="' + escapeHtml(v.verseseder) +
        '" data-chapter="' + escapeHtml(v.bookchapter + ' ' + v.chapter + ', ' + v.versechapter) + '">' +
        "<sup>(" + v.verseseder + ")</sup> " + '</span>' +
        // the few marks in sdarim.json at the end of a verse are in sections.json too
        songSpans(letterSpans(cleanverse((withLetters(v) || '').replace(/\s*\{[פס]\}\s*$/, ' ')))) + '</span>' + sectionAfter(v);
}

const PRINT_BUTTON = '<button class="print-button" onclick="window.print()">הדפסה / שמירה כ-PDF</button>';

function setUrlLink(url) {
    const a = document.createElement("a");
    a.href = url;
    a.textContent = url;
    // api.html and fame.html share this script but have no link area
    const urlname = document.getElementById("urlname");
    if (urlname) urlname.replaceChildren(a);
}

// "send on WhatsApp" next to the link: the message is the page title and the link shown at that moment
document.addEventListener('click', function (event) {
    const button = event.target.closest && event.target.closest('#whatsapp');
    if (!button) return;
    const link = document.querySelector('#urlname a');
    const url = link ? link.href : location.href;
    const title = document.title.trim();
    button.href = 'https://wa.me/?text=' + encodeURIComponent((title ? title + '\n' : '') + url);
});

  function decode(str) {
            return decodeURIComponent(str.replace(/\+/g,  " "));
   }

function GetURLParameter(sParam)
{
    var sPageURL = window.location.search.substring(1);
    var sURLVariables = sPageURL.split('&');
    for (var i = 0; i < sURLVariables.length; i++) 
    {
        var sParameterName = sURLVariables[i].split('=');
        if (sParameterName[0] == sParam) 
        {
            return sParameterName[1];
        }
    }
}

async function chapter2seder(){

    document.getElementById("result").innerHTML  = " אנו מחפשים עבורך את המקור, נא להמתין בסבלנות ";

    
    var cbook = document.getElementById("cbook").value;
    var chapter = document.getElementById("chapter").value;         
    var cverse = document.getElementById("cverse").value;  
    if (chapter.trim()=="") chapter="א";
    if (cverse.trim()=="") cverse="א";
    
 
    const found = await getChapterVerse(cbook, chapter, cverse);
    const filtArray = found ? [found] : [];

    try{  
    document.getElementById("sbook").value = filtArray[0].bookseder;
    document.getElementById("seder").value = filtArray[0].seder;
    document.getElementById("sverse").value = filtArray[0].verseseder;
    const filtArray2 = await getSederVerses(filtArray[0].bookseder, filtArray[0].seder);
    userSeder(filtArray2, filtArray[0].bookseder, filtArray[0].seder, filtArray[0].verseseder)
    urlname = siteUrl(filtArray[0].bookseder, filtArray[0].seder, filtArray[0].verseseder);
    setUrlLink(urlname);
    document.title = "מסדירים - ספר " + filtArray[0].bookseder + " סדר " + filtArray[0].seder;
 
    }
    catch (err)
    {
    document.getElementById("result").innerHTML  = " הפרק לא נמצא ";
    }
    return;
}

async function seder2chapter(){

        document.getElementById("result").innerHTML  = " אנו מחפשים עבורך את המקור, נא להמתין בסבלנות ";

    
    var sbook = document.getElementById("sbook").value;
    var seder = document.getElementById("seder").value;         
    var sverse = document.getElementById("sverse").value; 
    if (seder.trim()=="") seder="א";
    if (sverse.trim()=="") sverse="א";
   
    const filtArray2 = await getSederVerses(sbook, seder);
    const filtArray = filtArray2.filter(item => item.verseseder === sverse);
    try{
    document.getElementById("cbook").value = filtArray[0].bookchapter;
    document.getElementById("chapter").value = filtArray[0].chapter;
    document.getElementById("cverse").value = filtArray[0].versechapter;
    userSeder(filtArray2, filtArray[0].bookseder, filtArray[0].seder, filtArray[0].verseseder)
    urlname = siteUrl(filtArray[0].bookseder, filtArray[0].seder, filtArray[0].verseseder);
    setUrlLink(urlname);
    document.title = " ספר " + sbook + " סדר " + seder;

    }
    catch (err)
    {
    document.getElementById("result").innerHTML  = " הסדר לא נמצא ";
    }
    return ;

}

// the special readings (Shekalim, Rosh Chodesh, the festivals, the fasts...) are in the groups of the
// parasha list marked data-special; their readings are in calendar/haftarot.json (build_haftarot.mjs)
function isSpecialReading(name) {
    const option = Array.from(document.getElementById("parasha").options).find(o => o.value == name);
    return !!(option && option.parentElement.hasAttribute('data-special'));
}

// "פרשת נח", but "ראש חודש" or "פרשת שקלים" as they are in the list
function parashaTitle(name) {
    return isSpecialReading(name) ? name : 'פרשת ' + name;
}

// pieces [book, chapter, first verse, last verse] -> the verses, from API/chapter_<chapter>_<book>.json
async function piecesVerses(pieces) {
    return (await Promise.all(pieces.map(async ([book, chapter, first, last]) =>
        ((await loadJson(apiPath('chapter', chapter, book))) || []).slice(first - 1, last)))).flat();
}

// verses with the name of the seder above the first verse of each seder
function versesBySeder(verses) {
    let html = '', lastSeder = '';
    verses.forEach(v => {
        const seder = v.bookseder + ' סדר ' + v.seder;
        const first = seder != lastSeder;
        if (first) html += '<h3>' + escapeHtml(seder) + '</h3>';
        lastSeder = seder;
        html += verseHtml(v, !first);
    });
    return html;
}

async function findreading(name) {
    const data = await loadJson('/calendar/haftarot.json');
    const reading = data && data.readings && data.readings[name];
    if (!reading) {
        document.getElementById("result").innerHTML = "לא נמצאה הקריאה";
        return;
    }
    let output = "<h2>" + escapeHtml(name) + " " + PRINT_BUTTON + "</h2>";
    if (reading.note) output += '<p class="haftarah-note">' + escapeHtml(reading.note) + '</p>';
    if (reading.torah) output += versesBySeder(await piecesVerses(reading.torah));
    if (reading.maftir) output += '<h2 class="reading-part">מפטיר</h2>' + versesBySeder(await piecesVerses(reading.maftir));
    document.getElementById("result").innerHTML = output + await haftarahHtml(name);

    urlname = "https://www.masdirim.org/?parasha=" + addunderscore(name);
    setCanonical(urlname);
    setUrlLink(urlname);
    document.title = " " + name + " לפי החלוקה לסדרים ";
}

async function findparasha(){
    document.getElementById("result").innerHTML  = " אנו מחפשים עבורך את המקור, נא להמתין בסבלנות ";

    var parasha = document.getElementById("parasha").value;
    if (isSpecialReading(parasha)) return findreading(parasha);

    // a double portion (ויקהל-פקודי) is both parashot, one after the other
    const names = parasha.split('-');
    // load only the sedarim this parasha falls in
    const sedarim = (await getSederIndex()).filter(s => s.parashot.some(p => names.includes(p)));
    const verses = await Promise.all(sedarim.map(s => getSederVerses(s.book, s.seder)));
    const filteredArray = verses.flat().filter(item => names.includes(item.parasha));

    output = "<h2>" + "פרשת " + escapeHtml(parasha) + " " + PRINT_BUTTON + "</h2>";
    oldseder='-1' 
    for (let i = 0; i < filteredArray.length; i++) {
         const first = filteredArray[i].seder!=oldseder;
         if (first) output += "<h3>"+ filteredArray[i].bookseder +" סדר " + filteredArray[i].seder + "</h3>";
         output += verseHtml(filteredArray[i], !first);
         oldseder = filteredArray[i].seder
    }
    document.getElementById("result").innerHTML  = output + await haftarahHtml(parasha);

    urlname = "https://www.masdirim.org/?parasha=" + addunderscore(parasha);
    setCanonical(urlname);
    setUrlLink(urlname);
    document.title = " פרשת " + parasha + " לפי החלוקה לסדרים ";
    return ;

}

async function findfree(){

    var freetext = document.getElementById("free").value;
    // the search runs on the text without nikud, so remove nikud, cantillation and maqaf from the query too
    const searchtext = removenikud(freetext);
    if (searchtext.length < 2) {
        document.getElementById("result").innerHTML  = " יש להקליד לפחות 2 אותיות לחיפוש ";
        return;
    }
    document.getElementById("result").innerHTML  = " אנו מחפשים עבורך את המקור, נא להמתין בסבלנות ";

    const json = await loadSdarim();

    var results = "";

    for (let index = 0; index < json.seder.length; ++index) {
        const entry = json.seder[index];
        try{        
            if (entry.versenonikud.indexOf(searchtext) !== -1) {
                const urltext = "https://www.masdirim.org/?book="+addunderscore(entry.bookseder)+"&seder="+entry.seder+"&verse="+entry.verseseder;

                results += '<a href="'+urltext+'">' +
                    '<u>' + entry.bookseder + ' סדר ' + entry.seder + ' פסוק ' + entry.verseseder + '</u></a><br>' + entry.versenonikud + '<br>'
            }
        }
            catch (err)
    {
        // verse without text
    }
    }
    if (results == "") results = "לא נמצאו תוצאות"
    document.getElementById("result").innerHTML  = results;

    urlname = "https://www.masdirim.org";
    setUrlLink(urlname);
    setCanonical("https://www.masdirim.org/");
    document.title = "מסדירים - חלוקת התנך היהודית, חיפוש חופשי של " + freetext;
    return ;

}

function removenikud(str)
{
     return str.replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, "").replace(/\u05BE/g, " ").replace(/\s+/g, " ").trim();
}

function addunderscore(str)
{
     return str.replace(/ /g, "_");
}
function removeunderscore(str)
{
     return str.replace(/_/g, " ");
}

function mgketer(bookname, chapter, verse)
{
//https://www.mgketer.org/tanach/27/119/165
url='https://www.mgketer.org/tanach/'
 if (bookname=='בראשית')
   mgbook=1
 if (bookname=='שמות')
   mgbook=2
 if (bookname=='ויקרא')
   mgbook=3
 if (bookname=='במדבר')
   mgbook=4
 if (bookname=='דברים')
   mgbook=5
 if (bookname=='יהושע')
   mgbook=6
 if (bookname=='שופטים')
   mgbook=7
 if (bookname=='שמואל א')
     mgbook=8
 if (bookname=='שמואל ב')
   mgbook=9
  if (bookname=='מלכים א')
    mgbook=10
   if (bookname=='מלכים ב')
   mgbook=11
 if (bookname=='ישעיהו')
   mgbook=12
 if (bookname=='ירמיהו')
   mgbook=13
 if (bookname=='יחזקאל')
   mgbook=14
 if (bookname=='הושע')
   mgbook=15
 if (bookname=='יואל')
   mgbook=16
 if (bookname=='עמוס')
   mgbook=17
 if (bookname=='עובדיה')
   mgbook=18
 if (bookname=='יונה')
   mgbook=19
 if (bookname=='מיכה')
   mgbook=20
 if (bookname=='נחום')
   mgbook=21
 if (bookname=='חבקוק')
   mgbook=22
 if (bookname=='צפניה')
   mgbook=23
 if (bookname=='חגי')
   mgbook=24
 if (bookname=='זכריה')
   mgbook=25
 if (bookname=='מלאכי')
   mgbook=26
 if (bookname=='תהילים')
   mgbook=27
 if (bookname=='משלי')
   mgbook=28
 if (bookname=='איוב')
   mgbook=29
 if (bookname=='שיר השירים')
   mgbook=30
 if (bookname=='רות')
   mgbook=31
 if (bookname=='איכה')
   mgbook=32
 if (bookname=='קהלת')
   mgbook=33
 if (bookname=='אסתר')
   mgbook=34
 if (bookname=='דניאל')
   mgbook=35
 if (bookname=='עזרא')
   mgbook=36
 if (bookname=='נחמיה')
   mgbook=37
 if (bookname=='דברי הימים א')
   mgbook=38
 if (bookname=='דברי הימים ב')
   mgbook=39
 
 url=url+mgbook+'/'+heb2num(chapter,2) +'/' + heb2num(verse, 2)
// url = 'http://ynet.co.il'
 return url
}
function mamre(bookname, chapter){
  
 offset=''
 url='https://www.mechon-mamre.org/i/t/t'
 if (bookname=='בראשית')
   book='01'
 if (bookname=='שמות')
   book='02'
 if (bookname=='ויקרא')
   book='03'
 if (bookname=='במדבר')
   book='04'
 if (bookname=='דברים')
   book='05'
 if (bookname=='יהושע')
   book='06'
 if (bookname=='שופטים')
   book='07'
   if (bookname=='שמואל א'){
     offset='a'
     book='08'}
   if (bookname=='שמואל ב'){
   book='08'
   offset = 'b'}
  if (bookname=='מלכים א'){
    offset='a'
    book='09'}
   if (bookname=='מלכים ב'){
   book='09'
   offset = 'b'}
 if (bookname=='ישעיהו')
   book='10'
 if (bookname=='ירמיהו')
   book='11'
 if (bookname=='יחזקאל')
   book='12'
 if (bookname=='הושע')
   book='13'
 if (bookname=='יואל')
   book='14'
 if (bookname=='עמוס')
   book='15'
 if (bookname=='עובדיה')
   book='16'
 if (bookname=='יונה')
   book='17'
 if (bookname=='מיכה')
   book='18'
 if (bookname=='נחום')
   book='19'
 if (bookname=='חבקוק')
   book='20'
 if (bookname=='צפניה')
   book='21'
 if (bookname=='חגי')
   book='22'
 if (bookname=='זכריה')
   book='23'
 if (bookname=='מלאכי')
   book='24'
   if (bookname=='דברי הימים א'){
     offset='a'
     book='25'}
   if (bookname=='דברי הימים ב'){
   book='25'
   offset = 'b'}
 if (bookname=='תהילים')
   book='26'
 if (bookname=='איוב')
   book='27'
 if (bookname=='משלי')
   book='28'
 if (bookname=='רות')
   book='29'
 if (bookname=='שיר השירים')
   book='30'
 if (bookname=='קהלת')
   book='31'
 if (bookname=='איכה')
   book='32'
 if (bookname=='אסתר')
   book='33'
 if (bookname=='דניאל')
   book='34'
   if (bookname=='עזרא'){
   book='35'
   offset='a'
   }
   if (bookname=='נחמיה'){
   book='35'
   offset = 'b'}
   
 chapternum = heb2num(chapter, 1)
 url += book + offset + chapternum + '.htm'
 
 return url
}

function heb2num(lword, site){
  if (lword[2]=='ק')
//    if (lword.length==3)
//      word = lword[0]+lword[1]
//    else
//      word = lword[0]
     word = 'א'
  else
    word = lword
  num='01'
 if (word=='א')
   num = '01'
 if (word=='ב')
   num = '02'
 if (word=='ג')
   num = '03'
 if (word=='ד')
   num = '04'
 if (word=='ה')
   num = '05'
 if (word=='ו')
   num = '06'
 if (word=='ז')
   num = '07'
 if (word=='ח')
   num = '08'
 if (word=='ט')
   num = '09'
 if (word=='י')
   num = '10'
 if (word=='יא')
   num = '11'
 if (word=='יב')
   num = '12'
 if (word=='יג')
   num = '13'
 if (word=='יד')
   num = '14'
 if (word=='טו')
   num = '15'
 if (word=='טז')
   num = '16'
 if (word=='יז')
   num = '17'
 if (word=='יח')
   num = '18'
 if (word=='יט')
   num = '19'
 if (word=='כ')
   num = '20'
 if (word=='כא')
   num = '21'
 if (word=='כב')
   num = '22'
 if (word=='כג')
   num = '23'
 if (word=='כד')
   num = '24'
 if (word=='כה')
   num = '25'
 if (word=='כו')
   num = '26'
 if (word=='כז')
   num = '27'
 if (word=='כח')
   num = '28'
 if (word=='כט')
   num = '29'
 if (word=='ל')
   num = '30'
 if (word=='לא')
   num = '31'
 if (word=='לב')
   num = '32'
 if (word=='לג')
   num = '33'
 if (word=='לד')
   num = '34'
 if (word=='לה')
   num = '35'
 if (word=='לו')
   num = '36'
 if (word=='לז')
   num = '37'
 if (word=='לח')
   num = '38'
 if (word=='לט')
   num = '39'
 if (word=='מ')
   num = '40'
 if (word=='מא')
   num = '41'
 if (word=='מב')
   num = '42'
 if (word=='מג')
   num = '43'
 if (word=='מד')
   num = '44'
 if (word=='מה')
   num = '45'
 if (word=='מו')
   num = '46'
 if (word=='מז')
   num = '47'
 if (word=='מח')
   num = '48'
 if (word=='מט')
   num = '49'
 if (word=='נ')
   num = '50'
 if (word=='נא')
   num = '51'
 if (word=='נב')
   num = '52'
 if (word=='נג')
   num = '53'
 if (word=='נד')
   num = '54'
 if (word=='נה')
   num = '55'
 if (word=='נו')
   num = '56'
 if (word=='נז')
   num = '57'
 if (word=='נח')
   num = '58'
 if (word=='נט')
   num = '59'
 if (word=='ס')
   num = '60'
 if (word=='סא')
   num = '61'
 if (word=='סב')
   num = '62'
 if (word=='סג')
   num = '63'
 if (word=='סד')
   num = '64'
 if (word=='סה')
   num = '65'
 if (word=='סו')
   num = '66'
 if (word=='סז')
   num = '67'
 if (word=='סח')
   num = '68'
 if (word=='סט')
   num = '69'
 if (word=='ע')
   num = '70'
 if (word=='עא')
   num = '71'
 if (word=='עב')
   num = '72'
 if (word=='עג')
   num = '73'
 if (word=='עד')
   num = '74'
 if (word=='עה')
   num = '75'
 if (word=='עו')
   num = '76'
 if (word=='עז')
   num = '77'
 if (word=='עח')
   num = '78'
 if (word=='עט')
   num = '79'
 if (word=='פ')
   num = '80'
 if (word=='פא')
   num = '81'
 if (word=='פב')
   num = '82'
 if (word=='פג')
   num = '83'
 if (word=='פד')
   num = '84'
 if (word=='פה')
   num = '85'
 if (word=='פו')
   num = '86'
 if (word=='פז')
   num = '87'
 if (word=='פח')
   num = '88'
 if (word=='פט')
   num = '89'
 if (word=='צ')
   num = '90'
 if (word=='צא')
   num = '91'
 if (word=='צב')
   num = '92'
 if (word=='צג')
   num = '93'
 if (word=='צד')
   num = '94'
 if (word=='צה')
   num = '95'
 if (word=='צו')
   num = '96'
 if (word=='צז')
   num = '97'
 if (word=='צח')
   num = '98'
 if (word=='צט')
   num = '99'
 if (word=='ק')
   num = 'a0'  
 if (word=='קא')
   num = 'a1'
 if (word=='קב')
   num = 'a2'
 if (word=='קג')
   num = 'a3'
 if (word=='קד')
   num = 'a4'
 if (word=='קה')
   num = 'a5'
 if (word=='קו')
   num = 'a6'
 if (word=='קז')
   num = 'a7'
 if (word=='קח')
   num = 'a8'
 if (word=='קט')
   num = 'a9'
 if (word=='קי')
   num = 'b0'
 if (word=='קיא')
   num = 'b1'
 if (word=='קיב')
   num = 'b2'
 if (word=='קיג')
   num = 'b3'
 if (word=='קיד')
   num = 'b4'
 if (word=='קטו')
   num = 'b5'
 if (word=='קטז')
   num = 'b6'
 if (word=='קיז')
   num = 'b7'
 if (word=='קיח')
   num = 'b8'
 if (word=='קיט')
   num = 'b9'
 if (word=='קכ')
   num = 'c0'
 if (word=='קכא')
   num = 'c1'
 if (word=='קכב')
   num = 'c2'
 if (word=='קכג')
   num = 'c3'
 if (word=='קכד')
   num = 'c4'
 if (word=='קכה')
   num = 'c5'
 if (word=='קכו')
   num = 'c6'
 if (word=='קכז')
   num = 'c7'
 if (word=='קכח')
   num = 'c8'
 if (word=='קכט')
   num = 'c9'
 if (word=='קל')
   num = 'd0'
 if (word=='קלא')
   num = 'd1'
 if (word=='קלב')
   num = 'd2'
 if (word=='קלג')
   num = 'd3'
 if (word=='קלד')
   num = 'd4'
 if (word=='קלה')
   num = 'd5'
 if (word=='קלו')
   num = 'd6'
 if (word=='קלז')
   num = 'd7'
 if (word=='קלח')
   num = 'd8'
 if (word=='קלט')
   num = 'd9'
 if (word=='קמ')
   num = 'e0'
 if (word=='קמא')
   num = 'e1'
 if (word=='קמב')
   num = 'e2'
 if (word=='קמג')
   num = 'e3'
 if (word=='קמד')
   num = 'e4'
 if (word=='קמה')
   num = 'e5'
 if (word=='קמו')
   num = 'e6'
 if (word=='קמז')
   num = 'e7'
 if (word=='קמח')
   num = 'e8'
 if (word=='קמט')
   num = 'e9'
 if (word=='קנ')
   num = 'f0'
 if (word=='קנא')
   num = 'f1'
 if (word=='קנב')
   num = 'f2'
 if (word=='קנג')
   num = 'f3'
 if (word=='קנד')
   num = 'f4'
 if (word=='קנה')
   num = 'f5'
 if (word=='קנו')
   num = 'f6'
 if (word=='קנז')
   num = 'f7'
 if (word=='קנח')
   num = 'f8'
 if (word=='קנט')
   num = 'f9'
 if (word=='קס')
   num = 'g0'
 if (word=='קסא')
   num = 'g1'
 if (word=='קסב')
   num = 'g2'
 if (word=='קסג')
   num = 'g3'
 if (word=='קסד')
   num = 'g4'
 if (word=='קסה')
   num = 'g5'
 if (word=='קסו')
   num = 'g6'
 if (word=='קסז')
   num = 'g7'
 if (word=='קסח')
   num = 'g8'
 if (word=='קסט')
   num = 'g9'
 if (word=='קע')
   num = 'h0'
 if (word=='קעא')
   num = 'h1'
 if (word=='קעב')
   num = 'h2'
 if (word=='קעג')
   num = 'h3'
 if (word=='קעד')
   num = 'h4'
 if (word=='קעה')
   num = 'h5'
 if (word=='קעו')
   num = 'h6'
 if (site==2)
 {
   if (num[0]=='a')
     num = '10'+num[1]
   if (num[0]=='b')
     num = '11'+num[1]
   if (num[0]=='c')
     num = '12'+num[1]
   if (num[0]=='d')
     num = '13'+num[1]
   if (num[0]=='e')
     num = '14'+num[1]
   if (num[0]=='f')
     num = '15'+num[1]
   if (num[0]=='g')
     num = '16'+num[1]
   if (num[0]=='h')
     num = '17'+num[1]
  }
   return num
}
function num2heb(num){
 word = "" 
 if (num>99)
 {word = "ק";
  num = num - 100;
 }
 if (num==1)
   word +=  "א"
 if (num==2)
   word +=  "ב"
 if (num==3)
   word +=  "ג"
 if (num==4)
   word +=  "ד"
 if (num==5)
   word +=  "ה"
 if (num==6)
   word +=  "ו"
 if (num==7)
   word +=  "ז"
 if (num==8)
   word +=  "ח"
 if (num==9)
   word +=  "ט"
 if (num==10)
   word +=  "י"
 if (num==11)
   word +=  "יא"
 if (num==12)
   word +=  "יב"
 if (num==13)
   word +=  "יג"
 if (num==14)
   word +=  "יד"
 if (num==15)
   word +=  "טו"
 if (num==16)
   word +=  "טז"
 if (num==17)
   word +=  "יז"
 if (num==18)
   word +=  "יח"
 if (num==19)
   word +=  "יט"
 if (num==20)
   word +=  "כ"
 if (num==21)
   word +=  "כא"
 if (num==22)
   word +=  "כב"
 if (num==23)
   word +=  "כג"
 if (num==24)
   word +=  "כד"
 if (num==25)
   word +=  "כה"
 if (num==26)
   word +=  "כו"
 if (num==27)
   word +=  "כז"
 if (num==28)
   word +=  "כח"
 if (num==29)
   word +=  "כט"
 if (num==30)
   word +=  "ל"
  if (num==31)
   word +=  "לא"
 if (num==32)
   word +=  "לב"
 if (num==33)
   word +=  "לג"
 if (num==34)
   word +=  "לד"
 if (num==35)
   word +=  "לה"
 if (num==36)
   word +=  "לו"
 if (num==37)
   word +=  "לז"
 if (num==38)
   word +=  "לח"
 if (num==39)
   word +=  "לט"
 if (num==40)
   word +=  "מ"
 if (num==41)
   word +=  "מא"
 if (num==42)
   word +=  "מב"
 if (num==43)
   word +=  "מג"
 if (num==44)
   word +=  "מד"
 if (num==45)
   word +=  "מה"
 if (num==46)
   word +=  "מו"
 if (num==47)
   word +=  "מז"
 if (num==48)
   word +=  "מח"
 if (num==49)
   word +=  "מט"
 if (num==50)
   word +=  "נ"
 if (num==51)
   word +=  "נא"
 if (num==52)
   word +=  "נב"
 if (num==53)
   word +=  "נג"
 if (num==54)
   word +=  "נד"
 if (num==55)
   word +=  "נה"
 if (num==56)
   word +=  "נו"
 if (num==57)
   word +=  "נז"
 if (num==58)
   word +=  "נח"
 if (num==59)
   word +=  "נט"
 if (num==60)
   word +=  "ס"
 if (num==61)
   word +=  "סא"
 if (num==62)
   word +=  "סב"
 if (num==63)
   word +=  "סג"
 if (num==64)
   word +=  "סד"
 if (num==65)
   word +=  "סה"
 if (num==66)
   word +=  "סו"
 if (num==67)
   word +=  "סז"
 if (num==68)
   word +=  "סח"
 if (num==69)
   word +=  "סט"
 if (num==70)
   word +=  "ע"
 if (num==71)
   word +=  "עא"
 if (num==72)
   word +=  "עב"
 if (num==73)
   word +=  "עג"
 if (num==74)
   word +=  "עד"
 if (num==75)
   word +=  "עה"
 if (num==76)
   word +=  "עו"
 if (num==77)
   word +=  "עז"
 if (num==78)
   word +=  "עח"
 if (num==79)
   word +=  "עט"
 if (num==80)
   word +=  "פ"
 if (num==81)
   word +=  "פא"
 if (num==82)
   word +=  "פב"
 if (num==83)
   word +=  "פג"
 if (num==84)
   word +=  "פד"
 if (num==85)
   word +=  "פה"
 if (num==86)
   word +=  "פו"
 if (num==87)
   word +=  "פז"
 if (num==88)
   word +=  "פח"
 if (num==89)
   word +=  "פט"
 if (num==90)
   word +=  "צ"
 if (num==91)
   word +=  "צא"
 if (num==92)
   word +=  "צב"
 if (num==93)
   word +=  "צג"
 if (num==94)
   word +=  "צד"
 if (num==95)
   word +=  "צה"
 if (num==96)
   word +=  "צו"
 if (num==97)
   word +=  "צז"
 if (num==98)
   word +=  "צח"
 if (num==99)
   word +=  "צט"
   
 word +="'"  
 return word 
  
}

function clean(word){
  newword=''
    for (i=0;i<word.length;i++)
    {
      if (word[i]!="/")
        newword += word[i];
    }
  return newword
}


// a word written without nikud is a ketiv (written form); the vocalized qere (reading) follows it.
// show the ketiv in parentheses and grey so it is not read as part of the verse
function markketiv(para){
  return para.replace(/(^|\s)([\u05D0-\u05EA]{2,}(?:\s+[\u05D0-\u05EA]{2,})*)(?=[\s\u05BE]|$)/g, '$1<span class="ketiv" title="כתיב">($2)</span>');
}

function cleanverse(para){
  if (!para) return '';
  para = markketiv(para);
  paraclean = '';
  for (var m=0;m<para.length;m++)
  {
    if (para.substr(m,3)=='{פ}' || para.substr(m,3)=='{ש}')
    {
      paraclean = paraclean + '<br>';
      m+=2
    }
    else
      if (para.substr(m,3)=='{ס}')     
      {
        paraclean = paraclean + '&emsp;&emsp;&emsp;&emsp;';
        m+=2
      }
    else
      paraclean = paraclean + para.substr(m,1);
  }

  return paraclean;  
}

function userSeder(filtArray2, book, seder, verse){
    if (verse=='') verse= 'א'
        
    output = '<div class="seder-nav"></div>' + "<h3>"+escapeHtml(book)+" סדר " + escapeHtml(seder) + " " + PRINT_BUTTON + "</h3>";
    // marking the seder as learned (account.js shows the button)
    output += '<p class="seder-learn no-print"><button type="button" class="learn-seder" data-book="' + escapeHtml(book) +
        '" data-seder="' + escapeHtml(seder) + '" hidden></button></p>';
    output += summaryHtml(book, seder);
    
    for (let i = 0; i < filtArray2.length; i++) {
         if (filtArray2[i].verseseder==verse) output += "<mark>"
         output += verseHtml(filtArray2[i], i > 0);
         if (filtArray2[i].verseseder==verse) output += "</mark>"
    }
    output += '<div class="seder-nav"></div>';
    document.getElementById("result").innerHTML  = output;
    setCanonical(sederPageUrl(book, seder));
    fillSederNav(book, seder);
    return;
    }

// ~~~~~~~~ this week's parasha and the haftarah ~~~~~~~~
// calendar/parashot.json (build_calendar.py) has the parasha of every Shabbat by the Israel schedule;
// calendar/haftarot.json (build_haftarot.mjs) has the haftarah of every parasha, and of the Shabbatot
// that have a special one, by the Ashkenazi and the Sephardi / Edot HaMizrach custom.

// {name: 'לך לך' or 'ויקהל-פקודי', date: '2026-10-24'}: the coming Shabbat that has a parasha
// (a Shabbat that is a festival has none), by the date in Jerusalem
async function getWeeklyParasha() {
    const shabbatot = await loadJson('/calendar/parashot.json');
    if (!shabbatot) return null;
    const today = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Jerusalem'}).format(new Date());
    const date = Object.keys(shabbatot).sort().find(d => d >= today && shabbatot[d].length);
    return date ? {name: shabbatot[date].join('-'), date: date} : null;
}

const NUSACHIM = {ashkenazi: 'אשכנז', sephardi: 'ספרד ועדות המזרח'};

function getNusach() {
    let nusach = null;
    try { nusach = localStorage.getItem('nusach'); } catch (e) { }
    return NUSACHIM[nusach] ? nusach : 'ashkenazi';
}

async function haftarahHtml(parasha) {
    try {
        const data = await loadJson('/calendar/haftarot.json');
        if (!data) return '';
        // a parasha, or a special reading (Shekalim, a festival...) that has a haftarah
        let entry = data.parashot[parasha] || (data.readings && data.readings[parasha]);
        let reason = '';
        // this week's parasha: a special Shabbat (Rosh Chodesh, Shekalim...) has its own haftarah
        const week = await getWeeklyParasha();
        if (week && week.name == parasha && data.shabbatot[week.date]) {
            entry = data.shabbatot[week.date];
            reason = entry.reason;
        }
        if (!entry || !entry.ashkenazi) return '';
        const nusach = getNusach();
        const verses = await piecesVerses(entry[nusach] || entry.ashkenazi);
        let html = '<section class="haftarah" id="haftarah">' +
            '<h2>הפטרה <span class="nusach-name">לפי נוסח ' + NUSACHIM[nusach] + '</span></h2>' +
            '<label class="nusach no-print">נוסח: <select id="nusach">' +
            Object.entries(NUSACHIM).map(([key, name]) =>
                '<option value="' + key + '"' + (key == nusach ? ' selected' : '') + '>' + name + '</option>').join('') +
            '</select></label>';
        if (reason) html += '<p class="haftarah-note">' + escapeHtml(reason) + ': בשבת הקרובה מפטירים בהפטרה מיוחדת.</p>';
        return html + versesBySeder(verses) + '</section>';
    } catch (err) {
        return '';   // no haftarah is better than no parasha
    }
}

// choosing another custom shows its haftarah, and is remembered for next time
document.addEventListener('change', async function (event) {
    if (event.target.id != 'nusach') return;
    try { localStorage.setItem('nusach', event.target.value); } catch (e) { }
    const section = document.getElementById('haftarah');
    const parasha = document.getElementById('parasha').value;
    if (!section || !parasha) return;
    const html = await haftarahHtml(parasha);
    if (html) section.outerHTML = html;
    const select = document.getElementById('nusach');
    if (select) select.focus();
});

// ~~~~~~~~ previous / next seder ~~~~~~~~

function sederUrl(s) {
    return '?book=' + encodeURIComponent(addunderscore(s.book)) + '&seder=' + encodeURIComponent(s.seder) + '&verse=' + encodeURIComponent('א');
}

function sederNavLink(s, cls, label) {
    if (!s) return '<span></span>';
    const text = escapeHtml(s.book) + ' סדר ' + escapeHtml(s.seder);
    return '<a class="' + cls + '" href="' + sederUrl(s) + '" data-book="' + escapeHtml(s.book) + '" data-seder="' + escapeHtml(s.seder) + '">' +
        (cls == 'prev' ? '→ ' + label + ': ' + text : label + ': ' + text + ' ←') + '</a>';
}

async function fillSederNav(book, seder) {
    const order = await getSederIndex();
    const i = order.findIndex(s => s.book === book && s.seder === seder);
    if (i < 0) return;
    const html = sederNavLink(order[i - 1], 'prev', 'הסדר הקודם') + sederNavLink(order[i + 1], 'next', 'הסדר הבא');
    document.querySelectorAll('#result .seder-nav').forEach(nav => { nav.innerHTML = html; });
}

async function showSeder(book, seder) {
    const verses = await getSederVerses(book, seder);
    if (verses.length == 0) return;
    userSeder(verses, book, seder, 'א');
    document.title = " מסדירים בספר " + book + " סדר " + seder;
    setUrlLink(siteUrl(book, seder, 'א'));
    document.getElementById("sbook").value = book;
    document.getElementById("seder").value = seder;
    document.getElementById("sverse").value = 'א';
    history.pushState(null, '', sederUrl({book: book, seder: seder}));
    shownSearch = location.search;
    document.getElementById("result").scrollIntoView();
}

document.addEventListener('click', function (event) {
    const link = event.target.closest && event.target.closest('.seder-nav a');
    // the static pages' links (no data-book) are ordinary links to the next page
    if (!link || !link.dataset.book || event.ctrlKey || event.metaKey || event.shiftKey || event.button != 0) return;
    event.preventDefault();
    showSeder(link.dataset.book, link.dataset.seder);
});

// left arrow = next seder, right arrow = previous seder (as when turning pages of a Hebrew book)
document.addEventListener('keydown', function (event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest && event.target.closest('input, select, textarea')) return;
    const cls = event.key == 'ArrowLeft' ? 'next' : event.key == 'ArrowRight' ? 'prev' : null;
    const link = cls && document.querySelector('#result .seder-nav a.' + cls);
    if (link) {
        event.preventDefault();
        showSeder(link.dataset.book, link.dataset.seder);
    }
});

// back / forward between sedarim opened with the arrows. A click on a menu link (#about, #agree...)
// also fires popstate but changes only the hash: the text shown stays as it is
let shownSearch = location.search;
window.addEventListener('popstate', function () {
    if (location.search == shownSearch) return;
    shownSearch = location.search;
    start();
});

