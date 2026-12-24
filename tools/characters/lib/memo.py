"""Disk cache for slow geometry steps, keyed by the arguments and the source of the function."""
import os, pickle, hashlib, functools, inspect
import numpy as np
ROOT = os.environ.get('CHAR_CACHE', '/tmp/claude-0/s/076306337769/scratchpad/characters/work/cache')


def _feed(h, a):
    if isinstance(a, np.ndarray): h.update(str((a.shape, a.dtype)).encode()); h.update(np.ascontiguousarray(a).tobytes())
    elif isinstance(a, (list, tuple)): [_feed(h, x) for x in a]
    elif isinstance(a, dict): [(_feed(h, k), _feed(h, v)) for k, v in a.items()]
    elif hasattr(a, 'memo_key'): _feed(h, a.memo_key())
    elif callable(a): h.update(a.__code__.co_code if hasattr(a, '__code__') else b'c')
    else: h.update(repr(a).encode())


def memo(fn):
    src = inspect.getsource(fn)
    @functools.wraps(fn)
    def g(*a, **k):
        h = hashlib.sha1(src.encode()); _feed(h, a); _feed(h, k); p = f'{ROOT}/{fn.__name__}_{h.hexdigest()}.pkl'
        if os.path.exists(p): return pickle.load(open(p, 'rb'))
        r = fn(*a, **k); os.makedirs(ROOT, exist_ok=True); pickle.dump(r, open(p + '.tmp', 'wb')); os.replace(p + '.tmp', p); return r
    return g
