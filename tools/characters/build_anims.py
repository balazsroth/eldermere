"""Retargets the CC0 Mesh2Motion / Quaternius Universal Animation Library clips to compact binary clips.

Every bone stores its rotation relative to the T-pose, so one set of clips drives every race. Output: anims.bin + anims.json
"""
import sys, os, json, glob
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'lib'))
import numpy as np
from scipy.ndimage import gaussian_filter1d
from glb import *
import skel
from races import BONES, PARENT
B = skel.B; FPS = 30
OUT = os.path.join(os.path.dirname(__file__), '../../public/assets/characters')

LOOPS = {'idle': 'idle-subtle', 'idleAlt': 'idle-a', 'idleSword': 'one-hand-weapon-idle', 'idleShield': 'idle-shield', 'idleDual': 'fighting-idle', 'idleStaff': 'polearm-idle', 'idleHurt': 'idle-hurt', 'idleArms': 'idle-foldarms',
         'walk': 'walk-relaxed', 'walkM': 'walk', 'walkF': 'walk-female', 'walkLarge': 'walk-large', 'run': 'jog', 'runF': 'run-female', 'runStaff': 'polearm-run', 'sprint': 'sprint', 'walkBack': 'walk-backwards', 'strafeL': 'strafe-left', 'strafeR': 'strafe-right',
         'fall': 'jump-air', 'swim': 'swim-fwd', 'swimIdle': 'swim-idle', 'crouchIdle': 'crouch-idle', 'crouchWalk': 'crouch-walk', 'bowAim': 'bow-pull-hold', 'channel': 'spell-simple-idle', 'talk': 'idle-talking', 'talk2': 'idle-listening', 'sit': 'sitting-idle', 'sitTalk': 'sitting-talking',
         'zombieIdle': 'zombie-idle', 'zombieWalk': 'zombie-walk-2', 'zombieWalkB': 'zombie-walk', 'zombieRun': 'zombie-run', 'levitate': 'levitate-idle', 'hammering': 'hammering', 'fishing': 'fishing-reel', 'pray': 'pray', 'lantern': 'idle-lantern'}
SHOTS = {'jump': 'jump-start', 'land': 'jump-land', 'roll': 'roll', 'dodgeB': 'dodge-back', 'dodgeL': 'dodge-left', 'dodgeR': 'dodge-right', 'slashA': 'sword-regular-a', 'slashArec': 'sword-regular-a-rec', 'slashB': 'sword-regular-b', 'slashBrec': 'sword-regular-b-rec', 'slashC': 'sword-regular-c',
         'swordAttack': 'sword-attack', 'overhead': 'two-handed-overhead-slam', 'swing2h': 'two-handed-horizontal-swing', 'oneHandCombo': 'one-hand-slash-combo', 'stab': 'dagger-stab', 'dualCross': 'dual-wield-cross-slash', 'dualCombo': 'dual-wield-combo', 'staffSpin': 'staff-spin', 'staffCombo': 'staff-combo',
         'block': 'sword-block', 'weaponBlock': 'weapon-block', 'defend': 'defend', 'shieldBreak': 'idle-shield-break', 'shieldOne': 'shield-oneshot', 'bowPull': 'bow-pull', 'bowRelease': 'bow-release', 'castShoot': 'spell-simple-shoot', 'castEnter': 'spell-simple-enter', 'castExit': 'spell-simple-exit', 'blast2h': 'two-hand-blast',
         'powerUp': 'power-up', 'powerBurst': 'power-burst', 'groundPound': 'attack-ground-pound', 'throw': 'overhandthrow', 'jumpAttack': 'jump-attack', 'hitChest': 'hit-chest', 'hitHead': 'hit-head', 'knockback': 'hit-knockback', 'getUp': 'laytoidle', 'deathA': 'death-a', 'deathB': 'death-b', 'deathC': 'death-c', 'deathD': 'death-d',
         'interact': 'interact', 'pickup': 'pick-up', 'pickupTable': 'pickup-table', 'cheer': 'cheer-two-arms', 'drink': 'consume', 'angry': 'angry', 'yell': 'zombie-yell', 'scratch': 'zombie-scratch', 'zombieRise': 'zombie-rise', 'punch': 'punch-cross', 'hook': 'melee-hook', 'yes': 'yes', 'no': 'reject', 'bowDown': 'bow', 'draw': 'weapon-draw', 'spearThrust': 'spear-thrust'}
LOCO = ('walk', 'walkM', 'walkF', 'walkLarge', 'run', 'runF', 'runStaff', 'sprint', 'walkBack', 'strafeL', 'strafeR', 'crouchWalk', 'zombieWalk', 'zombieWalkB', 'zombieRun')


def sample(g, an, t):
    fr = {}
    for ch in an['channels']:
        s = an['samplers'][ch['sampler']]; T = g.acc(s['input'])[:, 0]; V = g.acc(s['output']); path = ch['target']['path']
        i = np.clip(np.searchsorted(T, t) - 1, 0, max(len(T) - 2, 0)); f = 0 if len(T) < 2 else np.clip((t - T[i]) / max(T[i + 1] - T[i], 1e-9), 0, 1)
        a = V[i]; b = V[min(i + 1, len(V) - 1)]
        fr.setdefault(ch['target']['node'], {})[path] = slerp(a, b, np.array(f)) if path == 'rotation' else a * (1 - f) + b * f
    return fr


def convert(file):
    g = Glb(f'{skel.M2M}/human/animations/{file}.glb'); an = g.j['animations'][0]; dur = max(g.acc(s['input'])[-1, 0] for s in an['samplers'])
    n = max(2, int(round(dur * FPS)) + 1); Pr, Qr = skel.source_rest(); Q = np.zeros((n, len(BONES), 4)); P = np.zeros((n, 3)); feet = np.zeros((n, 4, 3))
    for k in range(n):
        Pw, Qw = skel.world(g, sample(g, an, k * dur / (n - 1))); D = np.array([qmul(Qw[b], qinv(Qr[b])) for b in BONES])
        for b, i in B.items(): Q[k, i] = D[i] if PARENT[b] is None else qmul(qinv(D[B[PARENT[b]]]), D[i])
        P[k] = (Pw['pelvis'] - Pr['pelvis']) / Pr['pelvis'][1]; feet[k] = [Pw[x] for x in ('foot_l', 'ball_l', 'foot_r', 'ball_r')]
    for i in range(len(BONES)):
        for k in range(1, n):
            if Q[k, i] @ Q[k - 1, i] < 0: Q[k, i] *= -1
    return qnorm(Q), P, feet / Pr['pelvis'][1], dur


def main():
    data = bytearray(); clips = {}; rp = skel.source_rest()[0]; ra, rb = rp['foot_l'][1] / rp['pelvis'][1], rp['ball_l'][1] / rp['pelvis'][1]
    for name, file in {**LOOPS, **SHOTS}.items():
        Q, P, feet, dur = convert(file); n = len(Q); loop = name in LOOPS; c = {}
        if name in LOCO:
            d = np.gradient(feet, axis=0) * (n - 1) / dur; axis = 0 if name.startswith('strafe') else 2
            stance = np.concatenate([d[feet[:, k, 1] < feet[:, k, 1].min() + .02, k, axis] for k in (1, 3)])
            c['speed'] = round(float(abs(np.median(stance))), 4)
            # start every cycle at the left foot's farthest reach in the travel direction
            ff = np.abs(np.fft.rfft(feet[:-1, 0, axis] - feet[:-1, 2, axis])); c['cycles'] = int(ff[1:5].argmax() + 1); sg = {'walkBack': -1, 'strafeR': -1}.get(name, 1); rel = (feet[:-1, 0, axis] - (feet[:-1, 0, axis] + feet[:-1, 2, axis]) / 2) * sg; k = int(rel.argmax())
            Q = np.concatenate([Q[k:-1], Q[:k + 1]]); P = np.concatenate([P[k:-1], P[:k + 1]]); feet = np.concatenate([feet[k:-1], feet[:k + 1]])
            for i in range(len(BONES)):
                for q in range(1, n):
                    if Q[q, i] @ Q[q - 1, i] < 0: Q[q, i] *= -1
        # height of the lowest sole point above the ground: keeps contact on bodies with other proportions
        clear = np.minimum(np.minimum(feet[:, 0, 1], feet[:, 2, 1]) - ra, np.minimum(feet[:, 1, 1], feet[:, 3, 1]) - rb)
        c.update(frames=n, dur=round(float(dur), 4), loop=loop, offset=len(data)); clips[name] = c
        rec = np.concatenate([np.round(Q.reshape(n, -1) * 32767), np.round(np.clip(np.concatenate([P, clear[:, None]], 1), -3.9, 3.9) * 8191)], 1).astype('<i2'); data += rec.tobytes()
    os.makedirs(OUT, exist_ok=True); open(OUT + '/anims.bin', 'wb').write(data)
    json.dump(dict(bones=BONES, parents=[B[PARENT[b]] if PARENT[b] else -1 for b in BONES], stride=len(BONES) * 4 + 4, clips=clips), open(OUT + '/anims.json', 'w'), separators=(',', ':'))
    print(len(clips), 'clips', len(data) // 1024, 'KB', {k: (c['speed'], c['cycles'], c['dur']) for k, c in clips.items() if 'speed' in c})


if __name__ == '__main__': main()
