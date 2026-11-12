/**
 * Which Claude model each part of Studio runs on, and how hard it thinks. Nothing is chosen in code: a role reads
 * STUDIO_MODEL_<ROLE> and an effort group reads STUDIO_EFFORT_<GROUP>, set in studio/api/.env (the API passes them
 * on to every run). A run that finds one empty says which, and stops before it spends anything.
 */
export type ModelRole = 'INTERVIEW' | 'PLAN' | 'BUILD' | 'FIX' | 'CHANGE' | 'JUDGE';
/** INTERVIEW: the interview's questions. GENERATE: the agents that make an app or a site. SMALL: the quick one-turn calls (naming, rating a family). */
export type EffortGroup = 'INTERVIEW' | 'GENERATE' | 'SMALL';
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

const EFFORTS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max'];

/** A model or effort the person has not set (or set wrongly); its message says which variable and where to fix it. */
export class ModelUnset extends Error {}

const read = (name: string): string => {
  const v = process.env[name]?.trim();
  if (!v) throw new ModelUnset(`${name} is not set. Put it in studio/api/.env (see .env.example).`);
  return v;
};

/** The model id for a role. Read when it is needed, never at import, so a file can be loaded without the variables. */
export const model = (role: ModelRole): string => read(`STUDIO_MODEL_${role}`);

/** The effort for a group of agents: one of low, medium, high, xhigh, max. */
export function effort(group: EffortGroup): Effort {
  const name = `STUDIO_EFFORT_${group}`;
  const v = read(name);
  if (!EFFORTS.includes(v)) throw new ModelUnset(`${name} is "${v}", which is not one of ${EFFORTS.join(', ')}. Fix it in studio/api/.env.`);
  return v as Effort;
}

/** A model id as people read it: its family and version, capitalised and dotted. An id this cannot read comes back as it is. */
export function modelLabel(id: string): string {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)$/.exec(id);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : id;
}

/** What is wrong with the models and efforts a run uses, or null: the first one missing, as a sentence for the person. */
export function modelProblem(roles: ModelRole[], efforts: EffortGroup[]): string | null {
  try {
    roles.forEach(model);
    efforts.forEach(effort);
    return null;
  } catch (e) {
    if (e instanceof ModelUnset) return e.message;
    throw e;
  }
}
