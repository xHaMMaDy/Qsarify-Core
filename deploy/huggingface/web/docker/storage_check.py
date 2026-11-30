from pathlib import Path


path = Path('/data') / 'qsarify-storage-smoke.txt'
expected = 'qsarify-staging-volume-v1\n'
if path.exists():
    if path.read_text(encoding='utf-8') != expected:
        raise RuntimeError('Unexpected staging volume contents')
    print('QSARIFY_STORAGE persisted', flush=True)
else:
    path.write_text(expected, encoding='utf-8')
    print('QSARIFY_STORAGE initialized', flush=True)
