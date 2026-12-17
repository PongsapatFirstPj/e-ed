import json, re, html, sys
d = json.load(open('quiz_u2post.json', encoding='utf-8'))
def clean(s):
    return html.unescape(re.sub('<[^>]+>', '', s)).strip()
lines = []
for i, q in enumerate(d, 1):
    ch = [clean(c['choice_text']) for c in q['choices']]
    lines.append(f"{i}. {clean(q['question'])} || {' | '.join(ch)}")
open('parsed_u2post.txt', 'w', encoding='utf-8').write('\n'.join(lines))
print(f"wrote {len(lines)} to parsed_u2post.txt")