import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join } from 'node:path';

export interface Project {
  id: string;
  name: string;
  root: string;
  imported: boolean;
  createdAt: string;
}

const LAYOUT = [
  'instructions',
  'requirements',
  'planning',
  'architecture',
  'design',
  'tasks',
  'agents',
  'source',
  'tests',
  'database',
  'api',
  'deployment',
  'environments',
  'assets',
  'reports',
  'history',
  'backups',
];

async function requireFolder(root: string): Promise<void> {
  if (!isAbsolute(root)) throw new Error('the project path must be absolute');
  const info = await stat(root).catch(() => null);
  if (!info?.isDirectory()) throw new Error('the project folder does not exist');
}

/** Known projects live in `<dataDir>/projects.json`. Imported folders are never written to. */
export class ProjectRegistry {
  private readonly file: string;

  constructor(private readonly dataDir: string) {
    this.file = join(dataDir, 'projects.json');
  }

  async list(): Promise<Project[]> {
    try {
      return JSON.parse(await readFile(this.file, 'utf8')) as Project[];
    } catch {
      return [];
    }
  }

  async import(root: string): Promise<Project> {
    await requireFolder(root);
    return this.add({ root, name: basename(root) || root, imported: true });
  }

  async create(root: string, name: string): Promise<Project> {
    if (!isAbsolute(root)) throw new Error('the project path must be absolute');
    await mkdir(root, { recursive: true });
    if ((await readdir(root)).length > 0) throw new Error('the folder is not empty');
    for (const folder of LAYOUT) await mkdir(join(root, folder));
    await writeFile(
      join(root, 'project.json'),
      JSON.stringify({ name, createdAt: new Date().toISOString() }, null, 2),
    );
    return this.add({ root, name, imported: false });
  }

  private async add(input: { root: string; name: string; imported: boolean }): Promise<Project> {
    const all = await this.list();
    const existing = all.find((p) => p.root === input.root);
    if (existing) return existing;
    const project: Project = { id: randomUUID(), createdAt: new Date().toISOString(), ...input };
    await mkdir(this.dataDir, { recursive: true });
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, JSON.stringify([...all, project], null, 2));
    await rename(tmp, this.file);
    return project;
  }
}
