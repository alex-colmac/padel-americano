import { formatDate } from '../domain/dates';
import { fmtAverage, fmtDiff, type LeaderboardRow } from '../domain/leaderboard';

/** Share text via the share sheet (WhatsApp etc.), falling back to copying. */
export async function shareText(text: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}

/** Share a ready-made image file, or download it if sharing files isn't supported. */
export async function shareFile(file: File): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}

/** Draw a clean leaderboard card as a PNG. */
export async function leaderboardImage(
  event: { name: string; date: string },
  rows: LeaderboardRow[],
  roundsPlayed: number,
): Promise<File> {
  const W = 1080;
  const pad = 64;
  const rowH = 84;
  const headH = 250;
  const tableHead = 64;
  const H = headH + tableHead + rows.length * rowH + 110;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const font = (w: number, s: number) => `${w} ${s}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;

  g.fillStyle = '#f3f5f2';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#0d3b2e';
  g.fillRect(0, 0, W, headH);
  g.fillStyle = '#d7f25a';
  g.fillRect(0, headH - 10, W, 10);

  g.fillStyle = '#d7f25a';
  g.font = font(800, 26);
  g.fillText('AMERICANO · LEADERBOARD', pad, 84);
  g.fillStyle = '#ffffff';
  g.font = font(800, 58);
  g.fillText(fit(g, event.name, W - pad * 2), pad, 156);
  g.font = font(500, 32);
  g.fillStyle = 'rgba(255,255,255,.8)';
  g.fillText(`${formatDate(event.date)} · ${roundsPlayed} round${roundsPlayed === 1 ? '' : 's'}`, pad, 206);

  const cols = [
    { x: pad, label: '#', align: 'left' as const },
    { x: pad + 90, label: 'PLAYER', align: 'left' as const },
    { x: 650, label: 'P', align: 'right' as const },
    { x: 780, label: 'PTS', align: 'right' as const },
    { x: 905, label: 'AVG', align: 'right' as const },
    { x: W - pad, label: '+/−', align: 'right' as const },
  ];
  let y = headH + 50;
  g.font = font(700, 24);
  g.fillStyle = '#5b6b64';
  for (const col of cols) {
    g.textAlign = col.align;
    g.fillText(col.label, col.x, y);
  }
  y = headH + tableHead;
  rows.forEach((r, i) => {
    if (r.rank === 1) {
      g.fillStyle = '#f5fbe0';
      g.fillRect(0, y, W, rowH);
    } else if (i % 2 === 1) {
      g.fillStyle = '#ffffff';
      g.fillRect(0, y, W, rowH);
    }
    const base = y + rowH / 2 + 12;
    const cells = [r.rankLabel, r.name, String(r.played), String(r.total), fmtAverage(r.average), fmtDiff(r.diffPerMatch)];
    cells.forEach((text, k) => {
      const col = cols[k];
      g.textAlign = col.align;
      g.fillStyle = k === 2 ? '#5b6b64' : '#0f1c17';
      g.font = font(k === 0 || k === 4 ? 800 : k === 1 ? 650 : 500, 34);
      g.fillText(k === 1 ? fit(g, text, 650 - 70 - col.x) : text, col.x, base);
    });
    y += rowH;
  });

  g.textAlign = 'left';
  g.font = font(500, 24);
  g.fillStyle = '#5b6b64';
  g.fillText('Ranked by average points per match, then +/− per match, then total points', pad, H - 46);

  const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
  const safe = event.name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'leaderboard';
  return new File([blob], `${safe}-${event.date}.png`, { type: 'image/png' });
}

function fit(g: CanvasRenderingContext2D, text: string, max: number): string {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}
