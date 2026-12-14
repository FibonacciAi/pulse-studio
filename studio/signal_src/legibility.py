"""Mobile legibility floor shared by AI Signal renderers (owner request, October 16).

All values are pixels on the native 1080-wide (or 1920x1080) canvas. Captions
are about 18-20 percent larger than the October 16 baseline. Secondary text
(kicker, subtitle, small labels, source line) never goes below SECONDARY.
For 1:1, 4:5 and 16:9 that is about 3.5 percent of frame height. For 9:16 it
is 48 px (2.5 percent of 1920), because 3.5 percent there (67 px) would rival
the headline. Raise a value here to raise it for every renderer that reads it.
"""
CAPTION = {'shorts': 62, 'x-square': 52, 'x-feed': 54, 'yt-wide': 54}
CAPTION_BAR = {'shorts': 208, 'x-square': 158, 'x-feed': 162, 'yt-wide': 140}
SECONDARY = {'shorts': 48, 'x-square': 38, 'x-feed': 40, 'yt-wide': 38}
MASTHEAD = {'shorts': 32, 'x-square': 30, 'x-feed': 30, 'yt-wide': 32}
# Bottom band covered by platform UI (TikTok/Shorts caption + buttons, X controls).
UI_BOTTOM = {'shorts': 420, 'x-square': 70, 'x-feed': 70, 'yt-wide': 40}
# Right rail covered by TikTok/Shorts action buttons (portrait only).
UI_RIGHT_PORTRAIT = 150


def fmt_for(width, height):
    if width > height:
        return 'yt-wide'
    if height >= 1900:
        return 'shorts'
    if height >= 1300:
        return 'x-feed'
    return 'x-square'


def fit(d, text, size, max_width, font_fn, minimum=None):
    """Shrink text until it fits max_width (never below minimum, if given)."""
    minimum = minimum or max(18, int(size * 0.8))
    while size > minimum and d.textlength(text, font=font_fn(size)) > max_width:
        size -= 1
    return size

# Themes whose illustration labels were checked at the floor. New renderers opt in with
# ART_LABEL_FLOOR = True on the class (or "legibility_floor": true in edition.json).
ART_FLOOR_THEMES = {'film-muse'}
