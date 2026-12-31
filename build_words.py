#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Write API/words.json, for parparaot.html: the words that are found once in the Tanakh, and special verses;
and API/dvar.json, for the pages of dvar/ (build_dvar.py): the leading words of every parasha, and the rare words
it shares with its haftarah.

    python3 build_words.py INDEX_JS

INDEX_JS: index.js of the npm package morphhb 2.0.2 (Open Scriptures Hebrew Bible, https://github.com/openscriptures/morphhb,
CC BY 4.0), which gives the dictionary entry of every word. Run it again only if the words of sdarim.json change;
build_api.py does not need it. The file (a verse is its place, from 0, in API/map.json and API/text.json):
    {"once": [[verse, word], ...], "alphabet": [verse, ...], "finals": [...], "shortest": [...], "longest": [...], "same": [...]}

once: words whose dictionary entry is found once. Left out: names, Aramaic, words that are written like a word of
another entry, and words that are not found exactly once in our text too. A ketiv is not counted in the special verses.

API/dvar.json: {"<parasha>": {"leading": [[times in the parasha, times in the Torah, [[form, times], ...]], ...],
"haftarah": [[times in the Tanakh, form, verse in the parasha, form, verse in the haftarah, custom], ...]}, ...}
leading: dictionary entries (not names) much more frequent in the parasha than in the rest of the Torah,
without the most common ones ("said");
custom: "" when the verse is in the haftarah of both customs, else "ashkenazi" or "sephardi".
"""
import collections
import json
import math
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_pages as bp  # noqa: E402

ROOT = os.path.dirname(os.path.abspath(__file__))
FINALS = str.maketrans('ךםןףץ', 'כמנפצ')
KETIV = re.compile(r'(^|\s)([\u05D0-\u05EA]{2,}(?:\s+[\u05D0-\u05EA]{2,})*)(?=[\s\u05BE]|$)')


def letters(s):
    return re.sub('[^א-ת]', '', s)


def words(text):
    text = re.sub(r'\{.*?\}|<[^>]*>|&\w+;', ' ', text)
    return [w for w in map(letters, re.split(r'[\s\u05BE]+', text)) if w]


def entry(word):
    """(dictionary number, letters, parsing) of the main part of a word, without its prefixes and suffixes"""
    if len(word) < 3:
        return None
    parts, numbers, tags = (x.split('/') for x in word[:3])
    at = [i for i, n in enumerate(numbers) if re.search(r'\d', n)]
    if not at:
        return None
    i = at[-1]
    return (re.search(r'\d+', numbers[i]).group(), letters(parts[min(i, len(parts) - 1)]).translate(FINALS),
            tags[min(i, len(tags) - 1)])


def aramaic(word):
    # the parsing of an Aramaic word starts with A and a capital (ANcmsa); Aa... is a Hebrew adjective
    return re.match('A[A-Z]', word[2]) is not None


def once(verses, source):
    names = {**bp.CHAPTER_BOOKS_EN, 'שיר השירים': 'Song of Solomon'}
    text = [words(v['versenikud']) for v in verses]
    written = collections.Counter(w.translate(FINALS) for t in text for w in t)
    chapters = collections.defaultdict(list)
    for i, v in enumerate(verses):
        chapters[names[v['bookchapter']], bp.number(v['chapter'])].append(i)
    count, spelled, where = collections.Counter(), collections.defaultdict(set), {}
    for book, chs in source.items():
        for c, vs in enumerate(chs, 1):
            for word in (w for v in vs for w in v):
                e = entry(word)
                if e:
                    count[e[0]] += 1
                    spelled[e[1]].add(e[0])
                    where[e[0]] = (book, c, word, e)
    found = []
    for number, n in count.items():
        book, c, word, e = where[number]
        if n > 1 or aramaic(word) or re.match('N[pg]|Ag', e[2]) or len(spelled[e[1]]) > 1:
            continue
        w = letters(word[0]).translate(FINALS)
        at = [(i, x) for i in chapters[book, c] for x in text[i] if x.translate(FINALS) == w]
        if written[w] == 1 and len(at) == 1:
            found.append(at[0])
    return sorted(found)


def special(verses):
    text = [words(KETIV.sub(r'\1 ', v['versenikud'])) for v in verses]
    joined = [''.join(t) for t in text]
    size = [len(j) for j in joined]
    pick = lambda test: [i for i in range(len(verses)) if test(i)]  # noqa: E731
    return {'alphabet': pick(lambda i: len(set(joined[i].translate(FINALS))) == 22),
            'finals': pick(lambda i: len(set(joined[i])) == 27),
            'shortest': pick(lambda i: size[i] == min(size)),
            'longest': pick(lambda i: size[i] == max(size)),
            'same': pick(lambda i: len(text[i]) > 1 and text[i][0] == text[i][-1])}


def entries_by_verse(verses, source):
    """for every verse of ours: [(dictionary number, the word as written)], without names, Aramaic and particles"""
    names = {**bp.CHAPTER_BOOKS_EN, 'שיר השירים': 'Song of Solomon'}
    out = []
    for v in verses:
        chapter = source[names[v['bookchapter']]]
        c, n = bp.number(v['chapter']) - 1, bp.number(v['versechapter']) - 1
        found = []
        for word in (chapter[c][n] if c < len(chapter) and n < len(chapter[c]) else []):
            e = entry(word)
            if e and not aramaic(word) and re.match('N[^pg]|V|A[^cog]', e[2]):
                found.append((e[0], letters(word[0])))
        out.append(found)
    return out


def dvar(verses, source):
    entries = entries_by_verse(verses, source)
    ours = [set(words(v['versenikud'])) for v in verses]
    tanakh = collections.Counter(n for e in entries for n, _ in e)
    ranges = {}
    for i, v in enumerate(verses):
        if v.get('parasha'):
            ranges.setdefault(v['parasha'], []).append(i)
    torah = collections.Counter(n for r in ranges.values() for i in r for n, _ in entries[i])
    size = sum(torah.values())
    chapters = collections.defaultdict(list)
    for i, v in enumerate(verses):
        chapters[v['bookchapter'], v['chapter']].append(i)
    with open(os.path.join(ROOT, 'calendar', 'haftarot.json'), encoding='utf-8') as f:
        haftarot = json.load(f)['parashot']
    result = {}
    for name in list(ranges) + [h for h in haftarot if h not in ranges]:
        inside = [i for part in name.split('-') for i in ranges[part]]
        here = collections.Counter(n for i in inside for n, _ in entries[i])
        total = sum(here.values())
        scored = []
        for n, a in here.items():
            b = torah[n] - a
            if a < 4 or torah[n] > 1000 or a / total < 2 * b / (size - total):
                continue
            ea, eb = total * (a + b) / size, (size - total) * (a + b) / size   # log-likelihood
            scored.append((a * math.log(a / ea) + (b * math.log(b / eb) if b else 0), n))
        leading = []
        for _, n in sorted(scored, reverse=True)[:8]:
            forms = collections.Counter(w for i in inside for m, w in entries[i] if m == n)
            leading.append([here[n], torah[n], [list(x) for x in forms.most_common(6)]])
        # a word found in at most thirty places in the Tanakh, in the parasha and in its haftarah
        customs = {k: [i for book, c, first, last in haftarot.get(name, {}).get(k, []) for i in chapters[book, c][first - 1:last]]
                   for k in ('ashkenazi', 'sephardi')}
        both = set(customs['ashkenazi']) & set(customs['sephardi'])
        shared = {}
        for custom, places in customs.items():
            for j in places:
                for n, w in entries[j]:
                    if tanakh[n] > 30 or n not in here or w not in ours[j] or (n in shared and (shared[n][5] == '' or j not in both)):
                        continue
                    at = next(((i, x) for i in inside for m, x in entries[i] if m == n and x in ours[i]), None)
                    if at:
                        shared[n] = [tanakh[n], at[1], at[0], w, j, '' if j in both else custom]
        result[name] = {'leading': leading, 'haftarah': sorted(shared.values())[:6]}
    return result


if __name__ == '__main__':
    with open(os.path.join(ROOT, 'sdarim.json'), encoding='utf-8-sig') as f:
        verses = json.load(f)['seder']
    with open(sys.argv[1], encoding='utf-8') as f:
        raw = f.read()
    source = json.JSONDecoder().raw_decode(raw[raw.index('{'):])[0]
    data = {'once': once(verses, source), **special(verses)}
    with open(os.path.join(ROOT, 'API', 'words.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print({k: len(v) for k, v in data.items()})
    with open(os.path.join(ROOT, 'API', 'dvar.json'), 'w', encoding='utf-8') as f:
        json.dump(dvar(verses, source), f, ensure_ascii=False, separators=(',', ':'))
