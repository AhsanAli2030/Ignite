"""Rebuild bundle.merged.css (the published Kiln stylesheet) from parts/*.css, in cascade order (the batches as they were made), new parts after. Run: python3 kiln3/merge.py"""
import pathlib
K = pathlib.Path(__file__).parent
out = ["@import url('https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap');\n"]
ORDER = ['00-core', '01-cinder', 'conversation', 'brief', 'stage', 'navigation', 'home', 'technical']
parts = sorted((K / 'parts').glob('*.css'), key=lambda p: (ORDER.index(p.stem) if p.stem in ORDER else len(ORDER), p.stem))
for p in parts:
    out.append(f"\n/* ==================== {p.stem} ==================== */\n\n" + p.read_text())
(K / 'bundle.merged.css').write_text(''.join(out))
