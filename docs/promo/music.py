# Makes the promo's soundtrack from scratch (needs numpy): python music.py <out.wav>
import sys, wave
import numpy as np

R = 48000; L = 31.0; N = int(R * L)
rng = np.random.default_rng(4)
dry = np.zeros((N, 2)); wet = np.zeros((N, 2))
f = lambda m: 440 * 2 ** ((m - 69) / 12)
T = lambda d: np.arange(int(d * R)) / R


def put(sig, t, g=1, pan=0, send=.25):
    i = int(t * R)
    sig = sig[:N - i]
    st = np.stack([sig * np.cos((pan + 1) * np.pi / 4), sig * np.sin((pan + 1) * np.pi / 4)], 1) * g * 1.3
    dry[i:i + len(sig)] += st; wet[i:i + len(sig)] += st * send


def env(t, d, a, r): return np.clip(t / a, 0, 1) ** 1.5 * np.clip((d - t) / r, 0, 1) ** 1.5


def lp(x, fc):  # gentle low-pass in the frequency domain
    k = np.fft.rfftfreq(len(x), 1 / R)
    return np.fft.irfft(np.fft.rfft(x) / (1 + (k / fc) ** 4), len(x))


def pad(notes, t0, d, g, fc=900):
    t = T(d + .8)
    for n in notes:
        for j, det in enumerate((-.07, .06)):
            q = f(n + det)
            s = sum(np.sin(2 * np.pi * q * h * t + j + h) / h ** 1.3 for h in range(1, 9))
            put(lp(s, fc) * env(t, d + .8, .5, .9), t0, g, (-.6, .6)[j], .5)


def pluck(n, t0, g, pan=0):
    t = T(.9); q = f(n)
    s = (np.sin(2 * np.pi * q * t) + .35 * np.sin(4 * np.pi * q * t) * np.exp(-t * 9) + .12 * np.sin(8 * np.pi * q * t) * np.exp(-t * 20)) * np.exp(-t * 6) * np.clip(t / .004, 0, 1) * np.clip((.9 - t) / .1, 0, 1)
    put(s, t0, g, pan, .6); put(s, t0 + .375, g * .3, -pan, .6)


def kick(t0, g=.5):
    t = T(.34); put(np.sin(2 * np.pi * (46 * t + 2.2 * (1 - np.exp(-t * 32)))) * np.exp(-t * 11) * np.clip((.34 - t) / .05, 0, 1), t0, g, 0, .03)


def noise(d): return rng.standard_normal(int(d * R))


def hat(t0, g=.05):
    x = noise(.07); put((x - lp(x, 7000)) * np.exp(-T(.07) * 70), t0, g, .25, .1)


def clap(t0, g=.1):
    x = noise(.22); put((lp(x, 5000) - lp(x, 900)) * np.exp(-T(.22) * 24), t0, g, 0, .5)


def bass(n, t0, d, g=.2):
    t = T(d); q = f(n); put((np.sin(2 * np.pi * q * t) + .3 * np.sin(4 * np.pi * q * t)) * env(t, d, .012, .08), t0, g, 0, .02)


def whoosh(peak, d=.9, g=.16, hi=2600):
    x = noise(d); t = T(d); p = d * .6
    e = np.where(t < p, (t / p) ** 2.5, np.exp(-(t - p) * 9)); m = np.clip(t / p, 0, 1)
    y = lp(x, 500) * (1 - m) * 1.4 + (lp(x, hi) - lp(x, 300)) * m
    put(y * e * np.clip((d - t) / .08, 0, 1), max(0, peak - p), g, -.3, .5)


def boom(t0, g=.5):
    t = T(1.8); put(np.sin(2 * np.pi * (36 * t + 3 * (1 - np.exp(-t * 9)))) * np.exp(-t * 2.6) * np.clip(t / .004, 0, 1), t0, g, 0, .3)


def pop(t0, q=620, g=.16):
    t = T(.12); put(np.sin(2 * np.pi * (q * t + q * 2.4 * t * t)) * np.exp(-t * 38) * np.clip(t / .002, 0, 1), t0, g, .1, .35)


def bell(n, t0, g=.12):
    t = T(1.8); q = f(n)
    put((np.sin(2 * np.pi * q * t) + .4 * np.sin(2 * np.pi * q * 2.76 * t) * np.exp(-t * 6)) * np.exp(-t * 3.2) * np.clip(t / .003, 0, 1), t0, g, 0, .7)


C = {'D': (50, 57, 62, 66, 69), 'Bm': (47, 54, 62, 66, 71), 'G': (43, 55, 59, 62, 71), 'A': (45, 57, 61, 64, 69)}

# A warm start, then doubt, then the groove. 120 beats a minute.
pad(C['D'], 0, 2, .028); pad(C['G'], 2, 1.9, .028)
for i, n in enumerate((74, 78, 81, 78, 74, 78, 83, 81)): pluck(n, .25 + i * .5, .09, (-.3, .3)[i % 2])
pad((38, 50, 51), 4, 1.9, .03, 420); pad((35, 47, 54, 55), 6, 1.8, .032, 420)
for i in range(4): kick(4 + i, .28 + .05 * i)
for b in range(8, 26, 2):
    c = C[('Bm', 'G', 'D', 'A')[(b // 2) % 4]]; full = b >= 10
    pad(c, b, 2, .021 if full else .028, 1300)
    if full:
        for q in range(4):
            kick(b + q * .5, .42); hat(b + q * .5 + .25)
            if q % 2: clap(b + q * .5)
        for q in range(8): bass(c[0] - (12 if c[0] > 45 else 0) + (0, 0, 12, 0, 0, 12, 0, 7)[q], b + q * .25, .22, .16)
    for q in range(8):
        if full or q % 2 == 0: pluck((c[2], c[4], c[3], c[4] + 12, c[2] + 12, c[4], c[3] + 12, c[4] + 12)[q], b + q * .25, .055, (-.4, .4)[q % 2])
pad(C['G'], 26, 1.95, .03, 1500); pad(C['D'], 28, 2.6, .034, 1500)
for i, n in enumerate((67, 71, 74, 79)): pluck(n, 26 + i * .25, .08)
for i, n in enumerate((74, 78, 81, 86, 90)): pluck(n, 28 + i * .125, .08)

# Sounds that match the picture.
whoosh(.5, .8, .08); whoosh(4.2, 1.1, .2); whoosh(4.75, .9, .12, 5000); boom(4.95, .42); whoosh(8.0, 1, .16)
pop(8.62, 520); pop(8.68, 640); pop(9.8, 430); boom(10, .34); whoosh(12.0, 1.1, .16); pop(14.0, 480, .22)
for i in range(6): pop(14.45 + i * .2, 900 + i * 40, .035)
boom(15.92, .4); bell(65, 15.92, .12); bell(59, 15.92, .1); whoosh(17.6, 1.3, .09)
for t in (20, 22, 24, 26): whoosh(t, .9, .18)
for i in range(3): pop(22.76 + i * .14, 700 - i * 70, .12)
whoosh(24.9, .6, .12, 5000); boom(26.05, .4); pop(26.6, 520); pop(26.66, 640); boom(28, .3); bell(86, 28, .05)

# Room sound, then a soft limit and a fade.
n = int(R * 2.2); tt = np.arange(n) / R; out = dry.copy(); S = N + n
for ch in (0, 1):
    ir = lp(rng.standard_normal(n), 4500) * np.exp(-tt * 3.2); ir /= np.sqrt((ir ** 2).sum())
    out[:, ch] += np.fft.irfft(np.fft.rfft(wet[:, ch], S) * np.fft.rfft(ir, S), S)[:N] * .55
t = np.arange(N) / R
out *= (np.clip(t / .05, 0, 1) * np.clip((L - t) / 1.3, 0, 1) ** 1.4)[:, None]
out = np.tanh(out / np.abs(out).max() * 1.5); out *= .85 / np.abs(out).max()
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(R); w.writeframes((out * 32767).astype('<i2').tobytes())
print([round(20 * np.log10(np.sqrt((out[i * R:(i + 1) * R] ** 2).mean()) + 1e-9), 1) for i in range(31)])
