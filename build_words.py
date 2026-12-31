#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Write API/words.json, for parparaot.html: the words that are found once in the Tanakh, and special verses.

    python3 build_words.py INDEX_JS

INDEX_JS: index.js of the npm package morphhb 2.0.2 (Open Scriptures Hebrew Bible, https://github.com/openscriptures/morphhb,
CC BY 4.0), which gives the dictionary entry of every word. Run it again only if the words of sdarim.json change;
build_api.py does not need it. The file (a verse is its place, from 0, in API/map.json and API/text.json):
    {"once": [[verse, word], ...], "alphabet": [verse, ...], "finals": [...], "shortest": [...], "longest": [...], "same": [...]}

once: words whose dictionary entry is found once. Left out: names, Aramaic, words that are written like a word of
another entry, and words that are not found exactly once in our text too. A ketiv is not counted in the special verses.
"""
import collections
import json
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
        if n > 1 or word[2].startswith('A') or re.match('N[pg]|Ag', e[2]) or len(spelled[e[1]]) > 1:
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
