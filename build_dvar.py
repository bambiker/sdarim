# -*- coding: utf-8 -*-
"""
The pages of dvar/: for every parasha (and every double one), what helps to prepare a dvar Torah: numbers, the sedarim,
the leading words, the words found once in the Tanakh, special verses and letters, gematria, and the words shared
with the haftarah. Only facts counted from the text, no commentary. build_api.py writes them with the other pages.

The data: sdarim.json, API/words.json and API/dvar.json (build_words.py), API/letters.json, API/sections.json.
"""
import json
import os
import re
from collections import Counter, OrderedDict
from urllib.parse import quote

import build_pages as bp
from build_words import KETIV, words
from build_pages import esc, href

ROOT = os.path.dirname(os.path.abspath(__file__))
FINALS = str.maketrans('ךםןףץ', 'כמנפצ')
VALUES = {c: n for c, n in zip('אבגדהוזחטיכלמנסעפצקרשת', [*range(1, 10), *range(10, 100, 10), 100, 200, 300, 400])}
CREDIT = ('<a href="https://github.com/openscriptures/morphhb" target="_blank" rel="noopener">Open Scriptures Hebrew Bible</a>, '
          'ברישיון <a href="https://creativecommons.org/licenses/by/4.0/deed.he" target="_blank" rel="noopener">CC BY 4.0</a>, '
          'בעיבוד מסדירים')
KINDS = {'big': 'גדולה', 'small': 'קטנה', 'raised': 'מוגבהת'}


def load(name):
    with open(os.path.join(ROOT, 'API', name), encoding='utf-8') as f:
        return json.load(f)


def dvar_path(parasha):
    return f'dvar/{bp.slug(parasha)}.html'


def value(text):
    return sum(VALUES.get(c, 0) for c in text.translate(FINALS))


def dvar_pages(verses):
    special, extra = load('words.json'), load('dvar.json')
    text = [bp.plain(v).split() for v in verses]
    read = [words(KETIV.sub(r'\1 ', v['versenikud'])) for v in verses]   # without the ketiv
    size = [len(''.join(r)) for r in read]
    ranges = OrderedDict()
    for i, v in enumerate(verses):
        if v.get('parasha'):
            ranges.setdefault(v['parasha'], []).append(i)
    singles = list(ranges)
    count = lambda name: {'verses': len(ranges[name]), 'words': sum(len(text[i]) for i in ranges[name]),  # noqa: E731
                          'letters': sum(len(re.sub('[^א-ת]', '', ''.join(text[i]))) for i in ranges[name])}
    counts = {name: count(name) for name in singles}
    doubles = [name for name in extra if '-' in name]

    def where(i):
        v = verses[i]
        book = v['bookseder'] if v['bookseder'] != 'תרי עשר' else f'תרי עשר ({v["bookchapter"]})'
        return (f'<a href="{href(bp.seder_path(v["bookseder"], v["seder"]))}#{quote(v["verseseder"])}">'
                f'{esc(book)} סדר {esc(v["seder"])} פסוק {esc(v["verseseder"])}</a>')

    def quoted(i, marks=()):
        return ('<div class="parparaot-text">' + ' '.join(
            f'<mark>{esc(w)}</mark>' if w in marks else esc(w) for w in text[i]) + '</div>')

    def item(i, marks=(), before=''):
        return f'<li>{before}{where(i)}{quoted(i, marks)}</li>'

    def part(title, hint, content):
        return (f'    <section class="parparaot-part"><h2>{esc(title)}</h2>\n'
                + (f'    <p class="hint">{hint}</p>\n' if hint else '') + f'    {content}\n    </section>\n') if content else ''

    def listed(items):
        return '<ol>' + ''.join(items) + '</ol>' if items else ''

    def one(name):
        names = name.split('-')
        inside = [i for n in names for i in ranges[n]]
        chosen = set(inside)
        total = {k: sum(counts[n][k] for n in names) for k in ('verses', 'words', 'letters')}
        out = ''

        # numbers
        rows = [('פסוקים', 'verses'), ('מילים', 'words'), ('אותיות', 'letters')]
        head = '<tr><th></th><th>בפרשה</th><th>ממוצע לפרשה</th>' + ('<th>מקום באורך</th>' if len(names) == 1 else '') + '</tr>'
        body = ''
        for title, key in rows:
            body += f'<tr><th>{title}</th><td>{total[key]:,}</td><td>{sum(c[key] for c in counts.values()) / len(counts):,.0f}</td>'
            if len(names) == 1:
                body += f'<td>{1 + sum(c[key] > total[key] for c in counts.values())} מתוך {len(counts)}</td>'
            body += '</tr>'
        ends = Counter(bp.SECTIONS.get(f"{verses[i]['bookchapter']}|{verses[i]['chapter']}|{verses[i]['versechapter']}") for i in inside)
        body_tail = (f'<p>פרשיות שמסתיימות בפרשה: {ends["פ"]} פתוחות ו-{ends["ס"]} סתומות.</p>')
        out += part('הפרשה במספרים', '', f'<div class="stats-scroll"><table class="stats-table"><thead>{head}</thead><tbody>{body}</tbody></table></div>{body_tail}')

        # sedarim
        sedarim = OrderedDict()
        for i in inside:
            sedarim.setdefault((verses[i]['bookseder'], verses[i]['seder']), []).append(i)
        items = []
        for (book, seder), at in sedarim.items():
            first, last = verses[at[0]]['verseseder'], verses[at[-1]]['verseseder']
            verses_in = f'פסוק {esc(first)}' if first == last else f'פסוקים {esc(first)}–{esc(last)}'
            items.append(f'<li><a href="{href(bp.seder_path(book, seder))}">{esc(book)} סדר {esc(seder)}</a> ({verses_in})'
                         f'<div class="parparaot-text">{esc(" ".join(text[at[0]][:9]))}...</div></li>')
        out += part('הסדרים בפרשה', 'איפה נפתח כל סדר, ובאילו מילים. החלוקה לסדרים יכולה להאיר נושא שמתחיל או נגמר באמצע הפרשה.', listed(items))

        # leading words
        items = [f'<li><b>{esc(forms[0][0])}</b>: {a} פעמים בפרשה, מתוך {b} בכל התורה'
                 f'<div class="parparaot-text">{" · ".join(esc(w) + (f" ({n})" if n > 1 else "") for w, n in forms)}</div></li>'
                 for a, b, forms in extra[name]['leading']]
        out += part('מילים מנחות', 'מילים שחוזרות בפרשה הרבה יותר מאשר בשאר התורה, על כל הנטיות שלהן, בלי שמות. '
                                   f'מילה שחוזרת יכולה לרמוז על נושא מרכזי. ערכי המילון: {CREDIT}.', listed(items))

        # words found once
        items = [item(i, (w,), f'<b>{esc(w)}</b>: ') for i, w in special['once'] if i in chosen]
        out += part('מילים שמופיעות פעם אחת בתנ"ך', 'לפי המילון. הרשימה לא כוללת שמות ומילים שנכתבות כמו מילה אחרת, ולכן אינה מלאה. '
                                                   'כדאי לבדוק איך המפרשים מסבירים אותן.', listed(items))

        # special verses
        items = []
        add = lambda title, at: items.extend(item(i, (), f'<b>{title}</b>: ') for i in at)  # noqa: E731
        add('הפסוק הראשון', inside[:1])
        add('הפסוק האחרון', inside[-1:])
        longest, shortest = max(size[i] for i in inside), min(size[i] for i in inside)
        add('הפסוק הארוך בפרשה', [i for i in inside if size[i] == longest])
        add('הפסוק הקצר בפרשה', [i for i in inside if size[i] == shortest])
        add('יש בו את כל אותיות האל"ף-בי"ת', [i for i in special['alphabet'] if i in chosen])
        add('מתחיל ומסתיים באותה מילה', [i for i in special['same'] if i in chosen])
        out += part('פסוקים מיוחדים', '', listed(items))

        # letters
        items = []
        for i in inside:
            v = verses[i]
            for at, n, kind in bp.LETTERS.get(f"{v['bookchapter']}|{v['chapter']}|{v['versechapter']}", []):
                word = re.sub('[^א-ת]', '', v['versenikud'].split(' ')[at])
                items.append(item(i, (word,), f'<b>{esc(word[n])} {KINDS[kind]}</b> במילה "{esc(word)}": '))
        out += part('אותיות גדולות וקטנות', 'אותיות שנכתבות בספר התורה בגודל שונה.', listed(items))

        # gematria and first letters of the name
        letters = re.sub('[^א-ת]', '', name)
        number = value(letters)
        if len(names) == 1:
            same = Counter(w for i in inside for w in read[i] if value(w) == number and w != letters)
            content = f'<p>הגימטריה של "{esc(name)}" היא <b>{number}</b>. '
            content += ('מילים בפרשה עם אותה גימטריה: ' + ' · '.join(esc(w) + (f' ({n})' if n > 1 else '') for w, n in same.most_common(12)) + '.'
                        if same else 'אין בפרשה מילה אחרת עם אותה גימטריה.')
            content += f' <a class="no-print" href="/parparaot.html?g={quote(name)}">בכל התנ"ך</a></p>'
            if len(letters) > 2:
                run = [(w, i) for i in inside for w in text[i]]
                firsts = ''.join(w[0] for w, _ in run).translate(FINALS)
                target = letters.translate(FINALS)
                found = [k for k in range(len(firsts)) if firsts.startswith(target, k)]
                if found:
                    content += (f'<p>"{esc(name)}" בראשי התיבות של מילים בפרשה:</p><ol>' + ''.join(
                        f'<li>{where(run[k][1])}<div class="parparaot-text">'
                        + ' '.join(f'<b>{esc(w[0])}</b>{esc(w[1:])}' for w, _ in run[k:k + len(target)]) + '</div></li>' for k in found[:5]) + '</ol>')
            out += part('גימטריה וראשי תיבות', '', content)

        # haftarah
        custom = {'': '', 'ashkenazi': ' (בהפטרה לפי נוסח אשכנז)', 'sephardi': ' (בהפטרה לפי נוסח ספרד ועדות המזרח)'}
        items = [f'<li><b>{esc(a)}</b>: {n} פעמים בכל התנ"ך'
                 f'<div>בפרשה: {where(i)}{quoted(i, (a,))}</div><div>בהפטרה: {where(j)}{custom[c]}{quoted(j, (b,))}</div></li>'
                 for n, a, i, b, j, c in extra[name]['haftarah']]
        out += part('קשר בין הפרשה להפטרה', 'מילים נדירות יחסית (עד 30 פעמים בתנ"ך) שנמצאות גם בפרשה וגם בהפטרה הרגילה שלה. בשבת מיוחדת קוראים הפטרה אחרת.', listed(items))
        return out

    pages = OrderedDict()
    order = []
    for n in singles:
        order.append(n)
        order += [d for d in doubles if d.endswith('-' + n)]
    for name in order:
        names = name.split('-')
        at = singles.index(names[0]), singles.index(names[-1])
        prev = singles[at[0] - 1] if at[0] else None
        nxt = singles[at[1] + 1] if at[1] + 1 < len(singles) else None
        navs = bp.nav(prev and (dvar_path(prev), f'הפרשה הקודמת: {prev}'), nxt and (dvar_path(nxt), f'הפרשה הבאה: {nxt}'))
        text_links = ' · '.join(f'<a href="{href(bp.parasha_path(n))}">פרשת {esc(n)}: הטקסט והפירושים</a>' for n in names)
        body = (navs + f'    <h1>הכנת דבר תורה לפרשת {esc(name)}</h1>\n'
                '    <p class="seder-info">נתונים מתוך הטקסט שיכולים לתת רעיון לדבר תורה. אלה עובדות ולא פירוש: את המשמעות כדאי לחפש אצל חז"ל והמפרשים.</p>\n'
                f'    <p class="seder-tools no-print">{text_links} · <a href="/dvar/">כל הפרשות</a> · {bp.print_button()}</p>\n'
                f'    <div class="parparaot parparaot-group">\n{one(name)}    </div>\n' + navs)
        desc = (f'חומר להכנת דבר תורה לפרשת {name}: מילים מנחות, מילים שמופיעות פעם אחת בתנ"ך, פסוקים מיוחדים, גימטריה, '
                'נתונים על הפרשה וקשר להפטרה.')
        pages[dvar_path(name)] = bp.page(dvar_path(name), f'דבר תורה לפרשת {name}: רעיונות ונתונים להכנה | מסדירים', desc, body,
                                         [('הכנת דבר תורה', 'dvar/'), (f'פרשת {name}', dvar_path(name))])

    body = '    <h1>הכנת דבר תורה לפי פרשה</h1>\n'
    body += ('    <p class="seder-info">בוחרים פרשה ומקבלים במקום אחד: מילים מנחות, מילים שמופיעות פעם אחת בתנ"ך, פסוקים מיוחדים, '
             'אותיות גדולות וקטנות, גימטריה, נתונים על הפרשה, הסדרים שבה וקשר להפטרה.</p>\n')
    body += '    <p id="dvar-week" hidden><a class="btn btn-gold" href="/dvar/">פרשת השבוע</a></p>\n'
    for book in bp.TORAH:
        body += f'    <h2>{book}</h2>\n    <p class="index-list">' + ' · '.join(
            f'<a href="{href(dvar_path(n))}">{esc(n)}</a>' for n in order if verses[ranges[n.split("-")[0]][0]]['bookseder'] == book) + '</p>\n'
    body += '''    <script>
      // this week's parasha (getWeeklyParasha is in sdarim.js)
      document.addEventListener('DOMContentLoaded', () => getWeeklyParasha().then(week => {
          if (!week) return;
          const p = document.getElementById('dvar-week'), a = p.querySelector('a');
          a.href = '/dvar/' + encodeURIComponent(week.name.replace(/ /g, '_')) + '.html';
          a.textContent = 'פרשת השבוע: ' + week.name;
          p.hidden = false;
      }).catch(() => { }));
    </script>
'''
    pages['dvar/index.html'] = bp.page('dvar/', 'הכנת דבר תורה לפרשת השבוע: רעיונות ונתונים | מסדירים',
                                       'חומר להכנת דבר תורה לכל פרשה: מילים מנחות, מילים יחידאיות, פסוקים מיוחדים, גימטריה וקשר להפטרה.',
                                       body, [('הכנת דבר תורה', 'dvar/')])
    return pages
