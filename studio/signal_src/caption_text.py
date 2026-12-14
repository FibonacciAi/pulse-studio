"""Phrase-aware caption chunking and line breaking (owner request, October 17).

Burned-in captions are the only caption source on X and TikTok, so a cue or a
line must never stop mid-phrase ("every part of / a generated video"). Two
entry points share one break-quality score:

* ``phrase_chunks(words, limit)``: split a spoken sentence into display cues of
  at most ``limit`` words, using as few cues as the word limit allows unless a
  much better phrase boundary justifies one more.
* ``phrase_lines(words, measure, width, lines)``: choose break points for an
  exact line count (the greedy wrap's count, so callers' fit checks, the
  legibility floors and the safe areas are unchanged) with every line within
  ``width``.

Breaks are preferred after sentence/clause punctuation and before clause
starters; a cue or line never ends on a function word (article, preposition,
conjunction, auxiliary, determiner) when any alternative exists; proper-noun
runs, initialisms, numbers with their units and month + date stay together.
This only changes display grouping; speech text and provider timing are kept.
"""
import math
import re

ARTICLES = {'a', 'an', 'the'}
PREPOSITIONS = {
    'of', 'to', 'in', 'on', 'at', 'by', 'for', 'with', 'from', 'into', 'onto', 'over',
    'under', 'about', 'as', 'than', 'via', 'per', 'through', 'across', 'after', 'before',
    'between', 'during', 'without', 'within', 'against', 'among', 'around', 'behind',
    'beyond', 'toward', 'towards', 'upon', 'like', 'off', 'up', 'out', 'down', 'near',
    'since', 'until', 'along', 'beside', 'besides', 'despite', 'inside', 'outside',
}
CONJUNCTIONS = {
    'and', 'or', 'but', 'nor', 'yet', 'so', 'if', 'because', 'while', 'when', 'where',
    'whether', 'although', 'though', 'unless', 'once', 'that', 'which', 'who', 'whom',
    'whose', 'what', 'how', 'why', 'then', 'plus', 'whereas',
}
AUXILIARIES = {
    'is', 'are', 'was', 'were', 'be', 'been', 'being', 'am', 'has', 'have', 'had', 'do',
    'does', 'did', 'will', 'would', 'can', 'could', 'should', 'may', 'might', 'must',
    'shall', 'not', "isn't", "aren't", "wasn't", "weren't", "don't", "doesn't", "didn't",
    "won't", "can't", "couldn't", "shouldn't", "it's", "that's", "there's", "here's",
    "what's", "it’s", "that’s", "there’s", "here’s", "what’s", "let's", "let’s",
}
DETERMINERS = {
    'its', 'their', 'our', 'your', 'my', 'his', 'her', 'this', 'these', 'those', 'each',
    'every', 'some', 'any', 'no', 'all', 'both', 'either', 'neither', 'another', 'such',
    'more', 'most', 'less', 'least', 'very', 'much', 'many', 'few', 'several', 'own',
    'other', 'same', 'too', 'just', 'only', 'also', 'even', 'still',
}
FUNCTION_WORDS = ARTICLES | PREPOSITIONS | CONJUNCTIONS | AUXILIARIES | DETERMINERS
# Words that open a new clause or phrase: a break just before them reads naturally.
CLAUSE_STARTERS = (PREPOSITIONS | CONJUNCTIONS) - {'as', 'than', 'up', 'out', 'off', 'down'}
NUMBER_WORDS = {
    'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
    'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
    'eighteen', 'nineteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy',
    'eighty', 'ninety', 'hundred', 'thousand', 'million', 'billion', 'trillion', 'point',
    'half', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth',
    'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth',
    'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth', 'thirtieth',
}
UNITS = {
    'percent', '%', 'x', 'times', 'ms', 'milliseconds', 'second', 'seconds', 'minute',
    'minutes', 'hour', 'hours', 'day', 'days', 'week', 'weeks', 'month', 'months',
    'year', 'years', 'tokens', 'token', 'parameters', 'parameter', 'params', 'gb', 'tb',
    'mb', 'kb', 'gpus', 'gpu', 'b', 'k', 'm', 'fps', 'hz', 'khz', 'dollars', 'cents',
    'usd', 'points', 'pixels', 'px', 'bits', 'bit', 'bytes', 'layers', 'steps',
}
MONTHS = {
    'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
    'september', 'october', 'november', 'december', 'jan', 'feb', 'mar', 'apr', 'jun',
    'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
}
# Two full-size caption lines (62 px bold in the 892 px shorts bar) hold about
# 50 characters; longer cues force a third line or a smaller font, so avoid them.
MAX_CUE_CHARS = 50
_STRIP = '.,;:!?"\'“”‘’()[]—–-…'


def _bare(word):
    return word.strip(_STRIP).lower()


def _is_numberish(word):
    b = _bare(word)
    return bool(b) and (b in NUMBER_WORDS or bool(re.fullmatch(r'[$€£]?\d[\d.,]*[%x]?(st|nd|rd|th|s|b|k|m)?', b)))


def _is_capitalized(word):
    w = word.strip(_STRIP)
    return bool(w) and (w[0].isupper() or w[0].isdigit()) and not w.lower() in FUNCTION_WORDS


def is_function_word(word):
    return _bare(word) in FUNCTION_WORDS


def break_cost(prev, nxt, prev2=None):
    """Cost of breaking between ``prev`` and ``nxt`` (lower is better)."""
    tail = prev.rstrip('"\'”’)]')
    if tail.endswith(('.', '?', '!', '…')):
        return -6.0
    if tail.endswith((':', ';', '—', '–')):
        return -4.5
    if tail.endswith(','):
        return -3.5
    p, n = _bare(prev), _bare(nxt)
    cost = 0.0
    if p in FUNCTION_WORDS:
        cost += 12.0  # never end a line or cue on a function word
        if p in ARTICLES or p in DETERMINERS:
            cost += 2.0
    # Keep numbers with their units, number phrases, and month + date together.
    if _is_numberish(prev) and (_is_numberish(nxt) or n in UNITS):
        cost += 9.0
    if p in MONTHS and _is_numberish(nxt):
        cost += 9.0
    if n == 'per' and (p in UNITS or _is_numberish(prev)):
        cost += 8.0  # "tokens per second", "$2 per million"
    # Proper-noun / brand runs ("Speculative Forcing", "Extra High", "GPT-6.1 Sol").
    if _is_capitalized(prev) and _is_capitalized(nxt):
        sentence_start = prev2 is None or prev2.rstrip('"\'”’)]').endswith(('.', '?', '!'))
        cost += 3.0 if sentence_start else 7.0
    if n in CLAUSE_STARTERS and p not in FUNCTION_WORDS:
        cost -= 2.5  # e.g. "every part / of a generated video"
    elif n not in FUNCTION_WORDS and p not in FUNCTION_WORDS:
        cost += 2.0  # two content words: may be adjective + noun or verb + object
    return cost


def _costs(words):
    return [break_cost(words[i], words[i + 1], words[i - 1] if i else None) for i in range(len(words) - 1)]


def phrase_chunks(words, limit=7, extra_cue_cost=7.0):
    """Split ``words`` into cues of at most ``limit`` words at phrase boundaries."""
    words = list(words)
    n = len(words)
    if n <= limit:
        return [words] if words else []
    costs = _costs(words)
    minimum = math.ceil(n / limit)
    target = sum(len(w) + 1 for w in words) / minimum
    # dp[i] = best (cost, cut list) covering words[:i]
    dp = [None] * (n + 1)
    dp[0] = (0.0, [])
    for end in range(1, n + 1):
        for start in range(max(0, end - limit), end):
            if dp[start] is None:
                continue
            size = end - start
            if size == 1 and n > 1:
                continue  # never flash a single orphan word
            chars = sum(len(w) + 1 for w in words[start:end])
            c = dp[start][0] + extra_cue_cost + ((chars - target) / 14.0) ** 2
            if chars > MAX_CUE_CHARS:
                c += (chars - MAX_CUE_CHARS) * 0.8  # would need a third line or a smaller font
            if size == 2 and n > 3:
                c += 3.0
            if end < n:
                c += costs[end - 1]
            if dp[end] is None or c < dp[end][0]:
                dp[end] = (c, dp[start][1] + [end])
    if dp[n] is None:  # pathological: fall back to the old even split
        size, extra = divmod(n, minimum)
        cuts, at = [], 0
        for i in range(minimum):
            at += size + (i < extra); cuts.append(at)
    else:
        cuts = dp[n][1]
    result, at = [], 0
    for cut in cuts:
        result.append(words[at:cut]); at = cut
    return result


def phrase_lines(words, measure, width, lines):
    """Break ``words`` into exactly ``lines`` lines, each ``measure`` <= width.

    Returns None when no such layout exists (caller keeps its greedy result).
    """
    words = list(words)
    n = len(words)
    if lines <= 1 or n < lines:
        return None
    costs = _costs(words)
    span = {}

    def w(a, b):
        if (a, b) not in span:
            span[(a, b)] = measure(' '.join(words[a:b]))
        return span[(a, b)]

    total = w(0, n)
    ideal = total / lines
    INF = float('inf')
    dp = [[INF] * (n + 1) for _ in range(lines + 1)]
    back = [[-1] * (n + 1) for _ in range(lines + 1)]
    dp[0][0] = 0.0
    for k in range(1, lines + 1):
        for end in range(k, n + 1):
            if k == lines and end != n:
                continue
            for start in range(k - 1, end):
                if dp[k - 1][start] == INF:
                    continue
                lw = w(start, end)
                if lw > width:
                    continue
                c = dp[k - 1][start] + 4.0 * ((lw - ideal) / max(width, 1)) ** 2 * 10
                if end - start == 1 and n > lines:
                    c += 4.0  # avoid a lone word on a line
                if end < n:
                    c += costs[end - 1]
                if c < dp[k][end]:
                    dp[k][end] = c; back[k][end] = start
    if dp[lines][n] == INF:
        return None
    cuts, end = [], n
    for k in range(lines, 0, -1):
        start = back[k][end]; cuts.append((start, end)); end = start
    return [' '.join(words[a:b]) for a, b in reversed(cuts)]


def spoken_weight(text):
    """Approximate speaking time of display text (syllable-ish units)."""
    total = 0.0
    for word in text.split():
        bare = word.strip(_STRIP)
        if not bare:
            continue
        if re.fullmatch(r'[A-Z]{2,5}s?', bare):  # spoken initialism: one beat per letter
            total += len(bare.rstrip('s'))
            continue
        digits = sum(ch.isdigit() for ch in bare)
        letters = re.sub(r'[^a-zA-Z]', '', bare).lower()
        groups = len(re.findall(r'[aeiouy]+', letters))
        if letters.endswith('e') and groups > 1 and not letters.endswith(('le', 'ee')):
            groups -= 1
        total += max(1, groups) if letters else 0
        total += 1.4 * digits + (1 if '.' in bare.strip('.') and digits else 0)
        total += 0.35  # small per-word articulation gap
        if word.rstrip('"\'”’)]').endswith((',', ';', ':', '—', '.', '?', '!')):
            total += 0.6  # pause after punctuation
    return max(total, 0.5)


def timed_cues(chunks, start, end):
    """Spread a provider-timed span over its cues in proportion to speaking time.

    The first cue starts exactly at ``start`` and the last ends exactly at
    ``end``, so sentence boundaries stay sample-exact with the audio.
    """
    if not chunks:
        return []
    weights = [spoken_weight(c) for c in chunks]
    total = sum(weights)
    cues, acc = [], 0.0
    for i, (text, wt) in enumerate(zip(chunks, weights)):
        a = start + (end - start) * acc / total
        acc += wt
        b = end if i == len(chunks) - 1 else start + (end - start) * acc / total
        cues.append({'start': a, 'end': b, 'text': text})
    return cues
