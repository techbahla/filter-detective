const a = chart(),
  ctx = $('view').getContext('2d');
let state,
  tab = 'detect',
  view = 'A',
  pair = 'before',
  dirty = false,
  busy = false,
  toastTimer,
  confirmAction;
function toast(text, error = false, stay = false) {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  $('toast').className = error ? 'error' : '';
  $('toast').hidden = false;
  if (!stay) toastTimer = setTimeout(() => ($('toast').hidden = true), error ? 8500 : 4200);
}
function setText(id, text) {
  $(id).textContent = text;
}
function visible(id, on) {
  $(id).hidden = !on;
}
function pressed(id, on) {
  $(id).setAttribute('aria-pressed', String(on));
}
function setDisabled(ids, on) {
  for (const id of ids) $(id).disabled = !!on;
}
function whenFree(action) {
  if (busy || pending) {
    toast('Finish the current operation first.');
    return;
  }
  return action();
}
async function perform(action, notice) {
  if (busy || pending) {
    toast('Please wait for the current operation.');
    return;
  }
  busy = true;
  try {
    if (notice) {
      toast(notice, false, true);
      await pause();
    }
    await action();
    if (notice && !pending && $('toast').textContent === notice) visible('toast', false);
  } catch (e) {
    toast(e.message || 'Unable to finish. Check the selected file.', true);
  } finally {
    busy = false;
  }
}
function pick(accept, fn, multiple = false) {
  const input = $('picker');
  input.value = '';
  input.accept = accept;
  input.multiple = multiple;
  input.onchange = () => {
    const files = [...input.files];
    if (files.length) perform(() => fn(multiple ? files : files[0]), 'Reading local files…');
  };
  input.click();
}
function replacing(action) {
  if (!dirty) return action();
  confirmAction = action;
  visible('confirm', true);
  $('cancel').focus();
}
function closeConfirm() {
  visible('confirm', false);
  confirmAction = null;
}
$('cancel').onclick = closeConfirm;
$('replace').onclick = () => {
  const f = confirmAction;
  closeConfirm();
  f?.();
};
document.addEventListener('keydown', (e) => {
  if (!$('confirm').hidden) {
    if (e.key === 'Escape') closeConfirm();
    if (e.key === 'Tab') {
      e.preventDefault();
      (document.activeElement === $('cancel') ? $('replace') : $('cancel')).focus();
    }
  }
});
function fresh(mode) {
  return {
    mode,
    table: null,
    report: null,
    fa: null,
    b: null,
    fb: null,
    photo: null,
    reference: null,
    photoName: '',
    refName: '',
    strength: 100,
    useDetail: false,
    full: null,
    result: null,
    error: null,
    heat: null,
  };
}
function learnA(img) {
  const { table, report } = learn(img);
  state = fresh('own');
  Object.assign(state, { fa: img, table, report, b: probe(report.worst_rgb) });
  view = 'A';
  pair = 'before';
  dirty = true;
}
function learnB(img) {
  state.fb = img;
  Object.assign(state.report, context(img), { detail: fitDetail(img) });
  state.useDetail = false;
  view = 'B';
  dirty = true;
  invalidate();
}
function start(mode) {
  visible('toast', false);
  if (mode === 'own') state = fresh(mode);
  else {
    learnA(example(a, mode === 'soft'));
    learnB(example(state.b, mode === 'soft'));
    state.mode = mode;
  }
  view = mode === 'soft' ? 'B' : 'A';
  pair = 'before';
  dirty = false;
  tab = 'detect';
  $('split').value = 50;
  refresh();
}
function invalidate(all = true) {
  if (all) state.full = null;
  state.result = state.heat = state.error = null;
}
function activeDetail() {
  return state.useDetail ? state.report?.detail : null;
}
function source() {
  return state.photo || state.b || a;
}
function reference() {
  return state.photo ? state.reference : state.fb;
}
function processed() {
  if (!state.full) state.full = renderLook(source(), state.table, activeDetail());
  if (!state.result) state.result = mixImages(source(), state.full, state.strength);
  return state.result;
}
function measurement(heat = false) {
  if (!reference()) return null;
  if (!state.error || (heat && !state.heat)) {
    const { image, ...scores } = comparePixels(reference(), processed(), heat);
    state.error = scores;
    state.heat = image;
  }
  return state.error;
}
function chooseTab(name) {
  if (name !== 'detect' && !state.table) return;
  if (name === 'detect' && state.mode === 'cube') return;
  tab = name;
  refresh();
}
function renderCanvas(left, right, labelA, labelB, caption) {
  const canvas = $('view'),
    w = left.width,
    h = left.height;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.putImageData(left, 0, 0);
  if (right) {
    const x = Math.floor((w * Number($('split').value)) / 100);
    if (x < w) ctx.putImageData(right, 0, 0, x, 0, w - x, h);
    if (x > 0 && x < w) {
      ctx.fillStyle = 'white';
      ctx.fillRect(x, 0, Math.max(1, w / 600), h);
    }
  }
  visible('right', right);
  visible('split', right);
  setText('left', labelA);
  setText('right', labelB);
  setText('size', w + ' × ' + h);
  setText('caption', caption);
}
function draw() {
  if (tab === 'detect') {
    if (view === 'A') {
      renderCanvas(
        a,
        state.fa,
        'Original A',
        'Filtered A',
        '4,913 colours build the table. The final 271 test predictions on new colours.',
      );
    } else {
      const left = state.fb
        ? (state.predB ||= probe(state.report.worst_rgb, state.table))
        : state.b;
      renderCanvas(
        left,
        state.fb,
        state.fb ? 'LUT only' : 'Original B',
        'Filtered B',
        'Wide patches give reference values. Stripe widths decrease to 2 pixels. The preview is scaled.',
      );
    }
  } else if (tab === 'apply') {
    if (!reference()) pair = 'before';
    for (const name of ['before', 'match', 'heat']) pressed(name, pair === name);
    if (pair === 'heat') {
      measurement(true);
      renderCanvas(
        state.heat,
        null,
        'Absolute error',
        '',
        'Orange marks larger differences. The scale saturates at 32 levels of mean RGB error.',
      );
    } else if (pair === 'match') {
      renderCanvas(
        reference(),
        processed(),
        'Reference',
        'Prediction',
        'Compare your reference against the predicted output. This view uses the current strength and detail settings.',
      );
    } else {
      renderCanvas(
        source(),
        processed(),
        'Original',
        'Processed',
        'Drag the divider to inspect the effect. Saving a PNG exports the full processed frame.',
      );
    }
  }
}
function updateReport() {
  const r = state.report,
    checked = r?.context_peak != null;
  let title = 'Ready for chart A',
    note =
      'Save A, apply the effect in your editor and load the result to measure its colour changes.';
  if (r && !checked) {
    title = 'Colour table ready';
    note = 'Save B and process it with the same effect to check fine detail.';
  } else if (checked && r.context_peak > 2) {
    title = 'Fine detail changed';
    note =
      'The colour table may miss part of the effect. Check the ungraded pipeline for scaling or unwanted processing.';
  } else if (checked && r.color_mae > 2) {
    title = 'Inspect the colours';
    note =
      'Check colour management, clipping and strong tone curves. Try another image to gauge the mismatch.';
  } else if (checked) {
    title = 'Close on both tests';
    note =
      'Verify on a separate photo. A good match here cannot rule out selective or scene-dependent effects.';
  }
  setText('verdict', title);
  setText('advice', note);
  setText('color', r ? r.color_mae.toFixed(2) : '—');
  setText('peak', checked ? r.context_peak.toFixed(2) : '—');
  visible('patch', r);
  visible('chartDetails', checked);
  visible('candidate', checked && r.detail.kind !== 'none');
  if (r) {
    $('swatch').style.background = 'rgb(' + r.worst_rgb.join(',') + ')';
    setText('rgb', 'Hardest patch · RGB ' + r.worst_rgb.join(', '));
  }
  if (checked) {
    $('bars').replaceChildren();
    for (const w of widths.slice(1)) {
      const el = document.createElement('div');
      el.className = 'bar';
      const l = document.createElement('span'),
        t = document.createElement('span'),
        i = document.createElement('i'),
        v = document.createElement('span');
      l.textContent = w + ' px';
      t.className = 'track';
      t.append(i);
      i.style.width = (r.stripe_mae[w] / 255) * 100 + '%';
      v.textContent = r.stripe_mae[w].toFixed(2);
      el.append(l, t, v);
      $('bars').append(el);
    }
    setText('candidate', 'Possible match · ' + detailLabel(r.detail) + '. Try it in Apply.');
  }
}
function updatePreview() {
  const ref = reference(),
    d = state.report?.detail;
  setText('sourceName', state.photoName || (state.b ? 'Stripe chart B' : 'Colour chart A'));
  setText(
    'sourceNote',
    state.photo
      ? 'Use an aligned target of the same size to measure the fit.'
      : 'This is a test chart. Open your own photo to validate the look.',
  );
  setDisabled(['target'], !state.photo);
  setDisabled(['match', 'heat'], !ref);
  $('strength').value = state.strength;
  setText('amount', state.strength + '%');
  visible('kernelSwitch', d && d.kind !== 'none');
  $('detail').checked = state.useDetail;
  setText('kernelName', 'Try ' + detailLabel(d));
  const scores = measurement();
  setText(
    'diffInfo',
    ref
      ? 'Mean error ' + scores.mae.toFixed(3) + ' · Worst pixel ' + scores.peak.toFixed(2)
      : 'Compare with a reference to measure errors in RGB levels.',
  );
  setText(
    'referenceName',
    ref
      ? 'Reference · ' + (state.refName || 'Filtered B (calibration only)')
      : 'PNG or JPEG · Up to 16 megapixels',
  );
}
function refresh() {
  const mine = ['own', 'project'].includes(state.mode);
  for (const t of ['detect', 'apply', 'export']) pressed(t, tab === t);
  for (const m of ['warm', 'soft', 'own']) pressed(m, m === 'own' ? mine : state.mode === m);
  setText(
    'eyebrow',
    {
      warm: 'DEMO  /  WARM GRADE',
      soft: 'DEMO  /  WARM + BLUR',
      own: 'CUSTOM TEST',
      project: 'SAVED TEST',
      cube: 'IMPORTED TABLE',
    }[state.mode],
  );
  setText(
    'heading',
    { detect: 'Recover a look', apply: 'Test your look', export: 'Save your work' }[tab],
  );
  setDisabled(['apply', 'export', 'try', 'quick', 'saveProject'], !state.table);
  setDisabled(['detect'], state.mode === 'cube');
  setDisabled(['viewB', 'getB', 'putB'], !state.b);
  visible('workflow', mine && tab === 'detect');
  visible('lab', tab !== 'export');
  visible('files', tab === 'export');
  for (const id of ['chartTabs', 'findings']) visible(id, tab === 'detect');
  for (const id of ['photoTabs', 'adjust']) visible(id, tab === 'apply');
  pressed('viewA', view === 'A');
  pressed('viewB', view === 'B');
  if (tab === 'detect') {
    setText(
      'status',
      state.mode === 'project' ? 'RESTORED SCORES · ORIGINAL CHARTS ONLY' : 'ANALYSIS',
    );
    updateReport();
  } else if (tab === 'apply') updatePreview();
  else {
    const n = sizeOf(state.table);
    setText(
      'summary',
      n +
        ' × ' +
        n +
        ' × ' +
        n +
        ' table · ' +
        state.strength +
        '% strength · ' +
        detailLabel(activeDetail()) +
        '. Photos stay local.',
    );
  }
  draw();
}
function project() {
  return {
    format: 'filter-detective/2',
    cube: cubeText(state.table),
    report: state.report,
    strength: state.strength,
    useDetail: state.useDetail,
  };
}
async function reopen(file) {
  if (file.size > 24 * 1024 * 1024) throw Error('Choose a project or table under 24 MiB.');
  const text = await file.text();
  const record = file.name.toLowerCase().endsWith('.cube')
    ? { table: parseCube(text) }
    : validateProject(JSON.parse(text));
  state = Object.assign(fresh(record.report ? 'project' : 'cube'), record);
  if (record.report) state.b = probe(record.report.worst_rgb);
  dirty = false;
  pair = 'before';
  view = 'A';
  chooseTab('apply');
  toast('Opened ' + file.name + '. Load a photo to test it.');
}
async function batch(files) {
  if (files.length > 20) throw Error('Choose at most 20 photos.');
  const items = [];
  let total = 0;
  for (const [index, file] of files.entries()) {
    toast('Processing ' + (index + 1) + ' of ' + files.length + ' · ' + file.name, false, true);
    await pause();
    const img = await readImage(file);
    const png = await toPNG(
      mixImages(img, renderLook(img, state.table, activeDetail()), state.strength),
    );
    total += png.size;
    if (total > 100 * 1024 * 1024 - 4096)
      throw Error('Batch is over 100 MiB. Choose fewer photos.');
    const base = file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 52);
    const name = String(index + 1).padStart(2, '0') + '-' + (base || 'image') + '.png';
    items.push({ name, data: new Uint8Array(await png.arrayBuffer()) });
  }
  visible('toast', false);
  await save(zipFiles(items), 'processed.zip');
}
function on(ids, fn) {
  for (const id of ids.split(' ')) $(id).onclick = () => whenFree(fn);
}
for (const t of ['detect', 'apply', 'export']) on(t, () => chooseTab(t));
for (const m of ['warm', 'soft', 'own'])
  on(m, () => {
    if (state.mode !== m) replacing(() => start(m));
  });
on('new', () => replacing(() => start('own')));
on('open', () => replacing(() => pick('.cube,.json', reopen)));
on('try', () => chooseTab('apply'));
on('more', () => chooseTab('export'));
for (const v of ['A', 'B']) {
  on('view' + v, () => {
    view = v;
    refresh();
  });
  on('get' + v, () =>
    perform(async () =>
      save(await toPNG(v === 'A' ? a : state.b), v === 'A' ? 'chart-A.png' : 'probe-B.png'),
    ),
  );
  on('put' + v, () => {
    const load = () =>
      pick('image/png', async (file) => {
        const img = await readImage(file, true);
        if (v === 'A') learnA(img);
        else learnB(img);
        refresh();
        toast(
          'Loaded ' +
            file.name +
            (v === 'A' ? '. Save the new B next.' : '. Review the scores below.'),
        );
      });
    if (v === 'A' && dirty) replacing(load);
    else load();
  });
}
on('photo', () =>
  pick('image/png,image/jpeg', async (file) => {
    const img = await readImage(file);
    Object.assign(state, { photo: img, photoName: file.name, reference: null, refName: '' });
    pair = 'before';
    invalidate();
    refresh();
  }),
);
on('target', () =>
  pick('image/png,image/jpeg', async (file) => {
    const img = await readImage(file);
    if (img.width !== source().width || img.height !== source().height)
      throw Error('Your reference dimensions must match the original.');
    state.reference = img;
    state.refName = file.name;
    pair = 'match';
    invalidate(false);
    refresh();
  }),
);
for (const mode of ['before', 'match', 'heat'])
  on(mode, () => {
    pair = mode;
    draw();
  });
$('split').oninput = draw;
let frameId = 0;
$('strength').oninput = () => {
  if (busy || pending) {
    $('strength').value = state.strength;
    return;
  }
  state.strength = Number($('strength').value);
  setText('amount', state.strength + '%');
  invalidate(false);
  dirty = true;
  cancelAnimationFrame(frameId);
  frameId = requestAnimationFrame(refresh);
};
$('detail').onchange = () => {
  if (busy || pending) {
    $('detail').checked = state.useDetail;
    return;
  }
  state.useDetail = $('detail').checked;
  dirty = true;
  invalidate();
  refresh();
};
on('quick outCube', () =>
  perform(() => save(asText(cubeText(state.table, state.strength)), 'look.cube')),
);
on('saveProject outProject', () =>
  perform(async () => {
    await save(asJSON(project()), 'look.fd.json');
    if (!pending) dirty = false;
  }),
);
on('outReport', () =>
  perform(() =>
    save(
      asJSON({
        version: '2.0.0',
        grid: sizeOf(state.table),
        analysis: state.report,
        strength: state.strength,
        detailEnabled: state.useDetail,
        reference: reference()
          ? { type: state.photo ? 'photo' : 'test chart', ...measurement() }
          : null,
      }),
      'report.json',
    ),
  ),
);
on('outPy', () =>
  perform(async () =>
    save(asText(await pythonFilter(state.table, activeDetail(), state.strength)), 'filter.py'),
  ),
);
on('png outPng', () =>
  perform(async () => save(await toPNG(processed()), 'processed.png'), 'Rendering full image…'),
);
on('batch outBatch', () => pick('image/png,image/jpeg', batch, true));
setText('host', macBridge ? 'Mac' : winBridge ? 'Windows' : 'Browser');
start('warm');
