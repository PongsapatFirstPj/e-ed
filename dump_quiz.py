import json, re, html, sys
inp = sys.argv[1]
outp = sys.argv[2]
d = json.load(open(inp, encoding='utf-8'))
def clean(s):
    return html.unescape(re.sub('<[^>]+>', '', s)).strip()
lines = []
for i, q in enumerate(d, 1):
    ch = [clean(c['choice_text']) for c in q['choices']]
    lines.append(f"{i}. {clean(q['question'])} || {' | '.join(ch)}")
open(outp, 'w', encoding='utf-8').write('\n'.join(lines))
print(f"wrote {len(lines)} to {outp}")
