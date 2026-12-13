// A project is one folder under projects/<name>/ holding every artefact of one map:
//
//   story.md            the source text (normalised to plain text on import)
//   01-digest.json      what the language model extracted from the story
//   02-geography.md     the human-readable geography design (editable)
//   world.json          the map geometry: the single source of truth for every later stage
//   validation.txt      the last validation report
//   sketch/  art/  final/
//   project.json        pipeline state (aspect, style, painted seeds, chosen variant...)
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  readdirSync,
  unlinkSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, loadConfig } from './config.mjs';
import { readStory } from './story.mjs';

export const PROJECTS_DIR = process.env.WMB_PROJECTS || resolve(ROOT, 'projects');

/** "Crônicas de Ébano!" -> "cronicas-de-ebano" (safe as a folder name and in URLs). */
export const slug = text =>
  String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // strip accents
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'world';

const STORY_FILE = /^story\./;

/**
 * JSON.stringify with 2-space indent, except that points and short point lists stay on one
 * line: a polygon reads as `[[10, 14], [14, 9], ...]` instead of three lines per vertex.
 */
export function worldJson(world) {
  const flat = v => Array.isArray(v) && v.every(x => typeof x === 'number');
  const inline = v => flat(v) || (Array.isArray(v) && v.length > 0 && v.every(flat));
  const MARK = '~inline~';
  const json = JSON.stringify(
    world,
    (_key, value) => (inline(value) ? MARK + JSON.stringify(value) + MARK : value),
    2,
  );
  // The marked strings hold only numbers, brackets and commas, so no unescaping is needed.
  const marked = new RegExp(`"${MARK}(.*?)${MARK}"`, 'g');
  return json.replace(marked, (_, raw) => raw.replace(/,/g, ', ')) + '\n';
}

export class Project {
  constructor(name) {
    this.name = name;
    this.dir = resolve(PROJECTS_DIR, name);
    this.cfg = loadConfig();
  }

  static exists(name) {
    return existsSync(resolve(PROJECTS_DIR, name, 'project.json'));
  }

  static list() {
    return existsSync(PROJECTS_DIR) ? readdirSync(PROJECTS_DIR).filter(Project.exists) : [];
  }

  /** Creates the project folder if needed (idempotent) and returns it. */
  static create(name) {
    const project = new Project(slug(name));
    mkdirSync(project.dir, { recursive: true });
    if (!existsSync(project.file('project.json')))
      writeFileSync(
        project.file('project.json'),
        JSON.stringify({ name: project.name, created: new Date().toISOString() }, null, 2),
      );
    return project;
  }

  static open(name) {
    if (!Project.exists(name))
      throw new Error(
        `Project "${name}" not found in ${PROJECTS_DIR}. Create it with: wmb new <name> --story <file>`,
      );
    return new Project(name);
  }

  /** Absolute path of a file inside the project. */
  file(...parts) {
    return resolve(this.dir, ...parts);
  }

  // ---- pipeline state (project.json) ----

  state() {
    return JSON.parse(readFileSync(this.file('project.json'), 'utf8'));
  }

  update(patch) {
    const next = { ...this.state(), ...patch, updated: new Date().toISOString() };
    writeFileSync(this.file('project.json'), JSON.stringify(next, null, 2));
  }

  // ---- story ----

  /**
   * Converts any supported story file (.md .txt .html .docx) to plain text and stores it as story.md,
   * so every later stage reads the same normalised text.
   * @returns {number} characters imported
   */
  importStory(sourcePath) {
    const text = readStory(sourcePath);
    for (const f of readdirSync(this.dir)) if (STORY_FILE.test(f)) unlinkSync(this.file(f));
    writeFileSync(this.file('story.md'), text);
    return text.length;
  }

  storyFile() {
    return readdirSync(this.dir).find(f => STORY_FILE.test(f));
  }

  story() {
    const f = this.storyFile();
    if (!f) throw new Error('This project has no story file.');
    return readFileSync(this.file(f), 'utf8');
  }

  // ---- world.json ----

  hasWorld() {
    return existsSync(this.file('world.json'));
  }

  world() {
    return JSON.parse(readFileSync(this.file('world.json'), 'utf8'));
  }

  saveWorld(world) {
    writeFileSync(this.file('world.json'), worldJson(world));
  }

  // ---- art ----

  draftFile(seed) {
    return this.file('art', `draft-s${seed}.png`);
  }

  /** The painting to compose on: the refined image if it is current, else the chosen draft, else none. */
  bestArt() {
    const state = this.state();
    const refined = this.file('art', 'refined.png');
    if (state.refined && existsSync(refined)) return refined;
    const seed = state.chosen ?? state.drafts?.[0];
    if (seed == null) return null;
    return existsSync(this.draftFile(seed)) ? this.draftFile(seed) : null;
  }
}
