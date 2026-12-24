# Merge reviewed prompt slices from content/reviewed/ back into content/<cat>.json, by prompt id.
import json, glob, os, sys
os.chdir(os.path.dirname(os.path.abspath(__file__)) + '/..')
for f in sorted(glob.glob('content/reviewed/*.json')):
    cat = os.path.basename(f).rsplit('.', 1)[0].split('-')[0]
    orig_path = f'content/{cat}.json'
    orig = json.load(open(orig_path))
    rev = {p['id']: p for p in json.load(open(f))}
    before = sum(len(p['answers']) for p in orig)
    unknown = set(rev) - {p['id'] for p in orig}
    if unknown: print(f'{f}: ignoring unknown prompt ids {unknown}')
    merged = [rev.get(p['id'], p) for p in orig]
    after = sum(len(p['answers']) for p in merged)
    json.dump(merged, open(orig_path, 'w'), indent=1, ensure_ascii=False)
    print(f'{f} -> {orig_path}: {len(set(rev) & {p["id"] for p in orig})} prompts, answers {before} -> {after}')
