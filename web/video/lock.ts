/** One run at a time in a folder: two would each leave a plan without what the other made. */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import process from 'node:process';

/** Whether the process `pid` is still there. */
function runs(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Somebody else's process is one too.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * Takes `file` for this process, or throws when another one that still runs has it. One left by a
 * run that died is taken over. Gives back what lets go of it.
 */
export function hold(file: string): () => void {
  for (let go = 0; ; go++) {
    try {
      writeFileSync(file, String(process.pid), { flag: 'wx' });
      return () => {
        rmSync(file, { force: true });
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const pid = Number(readFileSync(file, 'utf8'));
      if (go > 0 || !Number.isInteger(pid) || pid <= 0 || runs(pid)) {
        throw new Error(
          `another run is at work in this folder (process ${String(pid)}): let it finish, then run ` +
            `the same command again. If there is none, delete ${file}`,
          { cause: error },
        );
      }
      rmSync(file, { force: true });
    }
  }
}
