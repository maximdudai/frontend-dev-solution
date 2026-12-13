import { readFile } from 'node:fs/promises';

export default async function setup(project) {
  const configPath = new URL('../../runtime-config/forms.json', import.meta.url);
  project.provide('formConfiguration', await readFile(configPath, 'utf8'));
}
