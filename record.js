// Draws the disc. The groove is one spiral per side; each bump in it is a commit at its place in the music.
const TAU = Math.PI * 2;
const OUTER = 0.955, INNER = 0.37;
export const NEEDLE = -0.42; // where the needle touches, in radians

export class Record {
  constructor(canvas) { this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.disc = document.createElement('canvas'); }

  load(tracks, colors) {
    this.tracks = tracks; this.colors = colors;
    this.total = tracks.reduce((a, t) => a + t.score.duration, 0);
    const gap = 0.016, usable = OUTER - INNER - gap * (tracks.length - 1);
    this.secondsPerTurn = this.total / 40;
    let r = OUTER, turns = 0;
    this.bands = tracks.map((t) => {
      const width = usable * (t.score.duration / this.total);
      const band = { outer: r, width, startTurn: turns, turns: t.score.duration / this.secondsPerTurn };
      r -= width + gap; turns += band.turns;
      return band;
    });
    this.resize();
  }

  // Place of a moment on the disc, before the disc is turned.
  at(k, time) {
    const b = this.bands[k], p = time / this.tracks[k].score.duration;
    return { r: b.outer - b.width * p, a: NEEDLE - (b.startTurn + b.turns * p) * TAU };
  }

  resize() {
    if (!this.tracks) return;
    const size = this.canvas.clientWidth, dpr = Math.min(2, devicePixelRatio || 1);
    if (!size) return;
    this.px = Math.round(size * dpr); this.canvas.width = this.canvas.height = this.px;
    this.R = this.px / 2;
    this.disc.width = this.disc.height = this.px;
    this.drawDisc();
  }

  drawDisc() {
    const c = this.disc.getContext('2d'), { R, colors } = this;
    c.translate(R, R);
    c.fillStyle = colors.vinyl; c.beginPath(); c.arc(0, 0, R * 0.995, 0, TAU); c.fill();
    this.tracks.forEach((t, k) => {
      const { duration, marks } = t.score;
      const pitch = (this.bands[k].width / this.bands[k].turns) * R;
      const n = Math.ceil(this.bands[k].turns * 260);
      let m = 0;
      c.strokeStyle = colors.groove; c.lineWidth = Math.max(0.7, R * 0.0022); c.beginPath();
      for (let i = 0; i <= n; i++) {
        const { r, a } = this.at(k, (i / n) * duration);
        c.lineTo(Math.cos(a) * r * R, Math.sin(a) * r * R);
      }
      c.stroke();
      for (; m < marks.length; m++) {
        const len = 0.2 + marks[m].size * 0.45;
        c.strokeStyle = t.events[marks[m].i].by === 'claude' ? colors.second : colors.mark;
        c.lineWidth = Math.max(1, R * 0.0042); c.lineJoin = 'round'; c.beginPath();
        for (let j = 0; j <= 28; j++) {
          const f = j / 28, { r, a } = this.at(k, Math.min(duration, marks[m].time + f * len));
          const rr = r * R + Math.sin(f * Math.PI * 7) * (1 - f) * Math.min(pitch * 0.95, R * 0.016) * (0.4 + marks[m].size);
          c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        c.stroke();
      }
    });
    c.fillStyle = colors.label; c.beginPath(); c.arc(0, 0, R * 0.32, 0, TAU); c.fill();
    c.fillStyle = colors.ink; c.textAlign = 'center';
    c.font = `${R * 0.15}px Shrikhand`; c.fillText('2026', 0, -R * 0.09);
    c.font = `500 ${R * 0.046}px Mukta`; c.fillText(`Side ${this.tracks[0].side}`, 0, R * 0.12);
    c.fillText(this.tracks[0].side === 'A' ? 'Committed' : 'Never committed', 0, R * 0.175);
    c.fillStyle = colors.field; c.beginPath(); c.arc(0, 0, R * 0.022, 0, TAU); c.fill();
  }

  draw(k, time, still) {
    if (!this.R) return;
    const { ctx: c, R, colors } = this, spot = this.at(k, time);
    this.turn = still ? 0 : NEEDLE - spot.a;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.px, this.px);
    c.translate(R, R); c.save(); c.rotate(this.turn); c.drawImage(this.disc, -R, -R); c.restore();
    const a = spot.a + this.turn, x = Math.cos(a) * spot.r * R, y = Math.sin(a) * spot.r * R;
    if (!still) { // tonearm, from the top right corner
      const px = R * 0.93, py = -R * 0.93;
      c.lineCap = 'round'; c.strokeStyle = colors.arm; c.lineWidth = R * 0.022;
      c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(R * 0.98, y - R * 0.12, x + R * 0.05, y - R * 0.035); c.stroke();
      c.lineWidth = R * 0.05; c.beginPath(); c.moveTo(x + R * 0.055, y - R * 0.038); c.lineTo(x + R * 0.008, y - R * 0.006); c.stroke();
      c.fillStyle = colors.arm; c.beginPath(); c.arc(px, py, R * 0.06, 0, TAU); c.fill();
      c.fillStyle = colors.field; c.beginPath(); c.arc(px, py, R * 0.022, 0, TAU); c.fill();
    }
    c.fillStyle = colors.mark; c.beginPath(); c.arc(x, y, R * 0.011, 0, TAU); c.fill();
  }

  // The track and moment under a click, or null off the grooves.
  hit(clientX, clientY) {
    const box = this.canvas.getBoundingClientRect();
    const x = ((clientX - box.left) / box.width) * 2 - 1, y = ((clientY - box.top) / box.height) * 2 - 1;
    const r = Math.hypot(x, y), a = Math.atan2(y, x) - this.turn;
    const k = this.bands.findIndex((b) => r <= b.outer + 0.004 && r >= b.outer - b.width - 0.004);
    if (k < 0) return null;
    const b = this.bands[k], near = b.startTurn + ((b.outer - r) / b.width) * b.turns;
    const frac = (NEEDLE - a) / TAU, turn = frac + Math.round(near - frac);
    const p = Math.min(0.999, Math.max(0, (turn - b.startTurn) / b.turns));
    return { k, time: p * this.tracks[k].score.duration };
  }
}
