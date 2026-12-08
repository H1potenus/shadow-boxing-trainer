// Settings drawer: builds the form from a schema.

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export const SCHEMA = [
  {
    group: 'Program',
    fields: [
      { key: 'rounds', label: 'Number of rounds', type: 'range', min: 1, max: 20, step: 1, fmt: (v) => `${v}` },
      { key: 'roundSec', label: 'Round length', type: 'range', min: 30, max: 600, step: 15, fmt: mmss },
      { key: 'restSec', label: 'Rest length', type: 'range', min: 0, max: 300, step: 5, fmt: mmss },
      { key: 'prepSec', label: 'Get-ready time', type: 'range', min: 0, max: 60, step: 1, fmt: (v) => `${v} s` },
      { key: 'mixRounds', label: 'Mixed rounds', type: 'range', min: 0, max: 20, step: 1, fmt: (v) => `${v}`,
        desc: 'Rounds with random combinations at the end of the program.' },
      { key: 'mixDifficulty', label: 'Mixed difficulty', type: 'select',
        options: [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']] },
    ],
  },
  {
    group: 'Tempo',
    fields: [
      { key: 'speed', label: 'Punch speed', type: 'range', min: 0.3, max: 1.6, step: 0.05, fmt: (v) => `${v.toFixed(2)}×` },
      { key: 'comboGap', label: 'Pause between combos', type: 'range', min: 0.5, max: 8, step: 0.25, fmt: (v) => `${v.toFixed(2)} s` },
    ],
  },
  {
    group: 'Sound',
    fields: [
      { key: 'bellOn', label: 'Bell and alerts', type: 'checkbox' },
      { key: 'volume', label: 'Volume', type: 'range', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'voiceOn', label: 'Voice commands', type: 'checkbox' },
      { key: 'voiceURI', label: 'Command voice', type: 'select', options: [['auto', 'Automatic']], dynamic: 'voices' },
      { key: 'voiceRate', label: 'Speech rate', type: 'range', min: 0.7, max: 1.5, step: 0.05, fmt: (v) => `${v.toFixed(2)}×` },
    ],
  },
  {
    group: 'Display',
    fields: [
      { key: 'stance', label: 'Stance', type: 'select', options: [['orthodox', 'Orthodox (left foot forward)'], ['southpaw', 'Southpaw (right foot forward)']] },
      { key: 'view', label: 'Animation', type: 'select', options: [['both', 'Both'], ['fpv', 'First person only'], ['side', 'Side view only']] },
      { key: 'theme', label: 'Theme', type: 'select', options: [['dark', 'Dark'], ['light', 'Light']] },
      { key: 'alwaysOnTop', label: 'Window always on top', type: 'checkbox' },
    ],
  },
];

/**
 * @param {HTMLFormElement} form
 * @param {() => object} getSettings
 * @param {(key:string, value:any) => void} onChange
 * @param {{voices: () => {value:string,label:string}[], voiceNote: () => string}} dyn
 */
export function buildSettingsForm(form, getSettings, onChange, dyn) {
  const render = () => {
    const s = getSettings();
    form.innerHTML = '';
    for (const group of SCHEMA) {
      const fs = document.createElement('fieldset');
      const lg = document.createElement('legend');
      lg.textContent = group.group;
      fs.appendChild(lg);
      for (const f of group.fields) fs.appendChild(fieldEl(f, s));
      form.appendChild(fs);
    }
  };

  const fieldEl = (f, s) => {
    const row = document.createElement('div');
    row.className = 'field';
    const id = `set-${f.key}`;
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = f.label;
    row.appendChild(label);
    if (f.type === 'range') {
      const val = document.createElement('span');
      val.className = 'val';
      const max = f.key === 'mixRounds' ? s.rounds : f.max;
      const input = Object.assign(document.createElement('input'), { type: 'range', id, min: f.min, max, step: f.step });
      input.value = s[f.key];
      val.textContent = f.fmt(Number(input.value));
      input.addEventListener('input', () => {
        val.textContent = f.fmt(Number(input.value));
        onChange(f.key, Number(input.value));
      });
      row.append(val, input);
    } else if (f.type === 'select') {
      const sel = document.createElement('select');
      sel.id = id;
      const opts = f.dynamic === 'voices' ? [['auto', 'Automatic'], ...dyn.voices().map((v) => [v.value, v.label])] : f.options;
      for (const [v, t] of opts) {
        const o = document.createElement('option');
        o.value = v;
        o.textContent = t;
        sel.appendChild(o);
      }
      sel.value = s[f.key];
      if (sel.value !== String(s[f.key])) sel.value = opts[0][0];
      sel.addEventListener('change', () => onChange(f.key, sel.value));
      row.appendChild(sel);
    } else if (f.type === 'checkbox') {
      const cb = Object.assign(document.createElement('input'), { type: 'checkbox', id });
      cb.checked = !!s[f.key];
      cb.addEventListener('change', () => onChange(f.key, cb.checked));
      row.appendChild(cb);
    }
    const descText = f.dynamic === 'voices' ? dyn.voiceNote() : f.desc;
    if (descText) {
      const d = document.createElement('div');
      d.className = 'desc';
      d.textContent = descText;
      row.appendChild(d);
    }
    return row;
  };

  render();
  return { render };
}
