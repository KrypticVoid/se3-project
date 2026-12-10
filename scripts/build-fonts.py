# Makes public/fonts from the Google Fonts files in scripts/font-sources (python3 scripts/build-fonts.py,
# with `pip install fonttools brotli`); never edit the outputs by hand.
#
# - Each weight axis is cut to the range its @font-face declares (src/styles/app.css): DM Sans ships
#   100-1000 but ORORA uses 400-800, and the masters outside that range are most of its size.
# - JetBrains Mono loses its code ligatures (calt): it only ever shows emails, recovery codes, ids and keys.
import io
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / 'scripts' / 'font-sources'
OUTPUT = ROOT / 'public' / 'fonts'

FAMILIES = {
    'dm-sans': {'weights': (400, 800)},
    'space-grotesk': {'weights': (400, 700)},
    'jetbrains-mono': {'weights': (400, 700), 'features': ['ccmp', 'locl', 'frac']},
}


def build(source: Path, weights, features):
    font = TTFont(source, lazy=False)
    if features:
        options = subset.Options()
        options.layout_features = features
        options.name_IDs = ['*']
        options.name_languages = ['*']
        options.notdef_outline = True
        options.hinting = True
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=font.getBestCmap().keys())
        subsetter.subset(font)
    font = instancer.instantiateVariableFont(font, {'wght': weights})
    font.flavor = 'woff2'
    buffer = io.BytesIO()
    font.save(buffer)
    return buffer.getvalue()


for family, settings in FAMILIES.items():
    for source in sorted(SOURCES.glob(f'{family}-*.woff2')):
        made = build(source, settings['weights'], settings.get('features'))
        (OUTPUT / source.name).write_bytes(made)
        print(f'{source.name:42} {source.stat().st_size / 1024:6.1f} KB -> {len(made) / 1024:6.1f} KB')
