import json, re, html, sys
path = sys.argv[1] if len(sys.argv) > 1 else 'quiz_u2post.json'
d = json.load(open(path, encoding='utf-8'))
def clean(s):
    return html.unescape(re.sub('<[^>]+>', '', s)).strip()
for i, q in enumerate(d, 1):
    ch = [clean(c['choice_text']) for c in q['choices']]
    print(f"{i}. {clean(q['question'])} || {' | '.join(ch)}")
