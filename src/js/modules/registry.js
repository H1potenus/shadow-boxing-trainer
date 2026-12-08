// Module registry. Every module shares the same structure: timer engine + program + skeleton animation.
// To add a module: put moves.json, combos.json, program.json under src/data/<id>/ and add an entry here.

export const MODULES = [
  {
    id: 'boxing',
    title: 'Boxing',
    desc: 'Shadow boxing · 10 rounds · two-angle animation',
    glyph: '🥊',
    enabled: true,
    primary: true,
    dataPath: 'data/boxing',
  },
  { id: 'kickboxing', title: 'Kickboxing', desc: 'Combinations with kicks', glyph: '🦵', enabled: false },
  { id: 'jumprope', title: 'Jump rope', desc: 'Interval rope program', glyph: '⏱', enabled: false },
  { id: 'warmup', title: 'Warm-up', desc: 'Joint and muscle warm-up', glyph: '🔥', enabled: false },
];

/** Loads module data (JSON). */
export async function loadModuleData(mod) {
  const get = (f) => fetch(`${mod.dataPath}/${f}`).then((r) => {
    if (!r.ok) throw new Error(`${f} could not be loaded (${r.status})`);
    return r.json();
  });
  const [moves, combos, program] = await Promise.all([get('moves.json'), get('combos.json'), get('program.json')]);
  return { moves, combos: combos.combos, program };
}
