// Is a path on a spinning hard disk? ComfyUI streams model weights from disk (mmap), which is very slow on HDDs.
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

export function mediaType(path) {
  try {
    const p = resolve(path);
    if (process.platform === 'win32') {
      const letter = p[0].toUpperCase();
      const r = spawnSync(
        'powershell',
        [
          '-NoProfile',
          '-Command',
          `$n=(Get-Partition -DriveLetter ${letter}).DiskNumber; (Get-PhysicalDisk | Where-Object DeviceId -eq "$n").MediaType`,
        ],
        { encoding: 'utf8', timeout: 8000 },
      );
      const t = (r.stdout || '').trim().toUpperCase();
      return t.includes('HDD') ? 'HDD' : t.includes('SSD') ? 'SSD' : 'unknown';
    }
    if (process.platform === 'linux') {
      const dev = statSync(existsSync(p) ? p : resolve(p, '..')).dev,
        major = Math.floor(dev / 256);
      const r = spawnSync(
        'sh',
        ['-c', `cat /sys/dev/block/${major}:0/queue/rotational 2>/dev/null`],
        { encoding: 'utf8' },
      );
      return r.stdout.trim() === '1' ? 'HDD' : r.stdout.trim() === '0' ? 'SSD' : 'unknown';
    }
    return 'unknown'; // macOS machines ship with SSDs
  } catch {
    return 'unknown';
  }
}
