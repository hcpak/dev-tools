import { expect, mock, test } from 'claude-code/testing'
import type { Engine, Mounted } from 'claude-code/testing'
import type { On } from 'claude-code'

const BAND = {
  hasSurvey: false,
  isWorking: false,
  maxRows: 12,
  bodyColumns: 100,
  scroll: { offset: 0, bodyRows: 12 },
  view: {},
}
const CONTEXT = 'todo: review draft\n#1 task https://x.test/1\n'

test('the band above the prompt shows the session, todos and pins', async ($, on) => {
  // Stands for the engine: an empty band, a home, a session and its context file.
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/Users/me', CONTEXT_PANEL_PIN_LABEL: '두레이', CONTEXT_PANEL_FOLDED: '' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('fs.read', (_$, e) =>
    e.path === '/Users/me/.claude/tasks/sess-1/.panel-context' ? { value: CONTEXT } : { deny: 'ENOENT' },
  )

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'context-pane', surface, component: 'AbovePrompt', props: BAND })
    expect(await ui.find({ type: 'Text', text: /^CONTEXT {2}할 일 1 {2}두레이 1 · sess-1 · \d\d:\d\d:\d\d$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /── 두레이 ──/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /review draft/ })).toBeDefined()
    expect(await ui.find({ type: 'Link', text: 'https://x.test/1' })).toBeDefined()
    await ui.unmount()
  }
})

test('the file section leaves out folders', async ($, on) => {
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/Users/me', CONTEXT_PANEL_FOLDED: '' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('fs.read', () => ({ deny: 'ENOENT' }))
  on('fs.stat', (_$, e) => ({
    value: { kind: e.path.endsWith('/work') ? 'dir' : 'file', size: 1, mtimeMs: 0 },
  }))
  on('tool.call', () => ({ result: 'ok' }))
  await $.tool.call({ tool: 'Bash', command: 'cp ~/x.md ~/work && echo > ~/work/out.md' } as never)

  const ui = await $.ui.mount({ plugin: 'context-pane', surface: 'terminal', component: 'AbovePrompt', props: BAND })
  expect(await ui.find({ type: 'Text', text: /파일 1/ })).toBeDefined()
  expect(await ui.find({ type: 'Link', text: /out\.md/ })).toBeDefined()
  await ui.unmount()
})

test('/ctx cycles the band: open, folded to the header line, hidden, open again', async ($, on) => {
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/Users/me', CONTEXT_PANEL_FOLDED: '' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('fs.read', () => ({ value: CONTEXT }))
  const mount = () => $.ui.mount({ plugin: 'context-pane', surface: 'terminal', component: 'AbovePrompt', props: BAND })

  const said: (string | undefined)[] = []
  for (const expectVisible of [
    { header: true, rows: false },
    { header: false, rows: false },
    { header: true, rows: true },
  ]) {
    said.push((await $.command.run({ command: 'ctx', args: '' } as never)).text)
    const ui = await mount()
    expect((await ui.find({ type: 'Text', text: /^CONTEXT/ })) !== undefined).toBe(expectVisible.header)
    expect((await ui.find({ type: 'Text', text: /review draft/ })) !== undefined).toBe(expectVisible.rows)
    await ui.unmount()
  }
  expect(said).toEqual(['Context band folded.', 'Context band hidden.', 'Context band shown.'])
})

test('the fold button at the start of the header folds the band and opens it again', async ($, on) => {
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/Users/me', CONTEXT_PANEL_FOLDED: '' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('fs.read', () => ({ value: CONTEXT }))

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'context-pane', surface, component: 'AbovePrompt', props: BAND })
    expect((await ui.find({ key: 'fold' }))?.text).toBe('▾ 접기')

    await ui.press({ key: 'fold' })
    expect(await ui.find({ type: 'Text', text: /^CONTEXT/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /review draft/ })).toBeUndefined()
    expect((await ui.find({ key: 'fold' }))?.text).toBe('▸ 펼치기')

    await ui.press({ key: 'fold' })
    expect(await ui.find({ type: 'Text', text: /review draft/ })).toBeDefined()
    await ui.unmount()
  }
})

test('another mod band (session-nav) stays above the panel, open or folded', async ($, on) => {
  // Stands for the next hook on the band: another mod that draws its own tree.
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box>
        <Text>SESSION NAV</Text>
      </Box>
    )
  })
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/Users/me', CONTEXT_PANEL_FOLDED: '' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('fs.read', () => ({ value: CONTEXT }))

  const ui = await $.ui.mount({ plugin: 'context-pane', surface: 'terminal', component: 'AbovePrompt', props: BAND })
  expect(await ui.find({ type: 'Text', text: 'SESSION NAV' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /review draft/ })).toBeDefined()

  await ui.press({ key: 'fold' })
  expect(await ui.find({ type: 'Text', text: 'SESSION NAV' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^CONTEXT/ })).toBeDefined()
  await ui.unmount()
})

const PICK_CONTEXT = '#1 task https://x.test/1\ntodo: review draft\ntodo: send reply\n'
const ARCHIVE = '2026-10-20 09:00\ttodo: old one\n2026-10-27 17:41\t삭제\tdraft https://x.test/2\n'

// The band over a context file and its archive, with context-add answered from memory.
function pickBand($: Engine, on: On) {
  const runs: string[][] = []
  const files = { context: PICK_CONTEXT, archive: ARCHIVE }
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/Users/me', CONTEXT_PANEL_FOLDED: '' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('fs.read', (_$, e) => ({ value: e.path.endsWith('.archive') ? files.archive : files.context }))
  on('process.run', (_$, e) => {
    runs.push([...(e as { argv: string[] }).argv.slice(1)])
    return { value: { exitCode: 0, stdout: 'ok\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const mount = () => $.ui.mount({ plugin: 'context-pane', surface: 'terminal', component: 'AbovePrompt', props: BAND })
  return { runs, mount, files }
}

const buttons = async (ui: Pick<Mounted, 'findAll'>, prefix: string) =>
  (await ui.findAll({ type: 'Button' })).filter(b => b.key?.startsWith(prefix))

test('a bare /done turns the band into a pick list of todos; a press finishes that one by its number', async ($, on) => {
  const { runs, mount } = pickBand($, on)

  await $.command.run({ command: 'done', args: '' } as never)
  const ui = await mount()
  expect(await ui.find({ type: 'Text', text: /할 일 고르기/ })).toBeDefined()
  expect(await buttons(ui, 'pick-')).toHaveLength(2)
  expect(await ui.find({ type: 'Text', text: /x\.test\/1/ })).toBeUndefined()

  await ui.press({ key: 'pick-3' })
  expect(runs.at(-1)).toEqual(['--done', '3'])
  await ui.unmount()
})

test('a bare /unpin picks among the pins and removes by number', async ($, on) => {
  const { runs, mount } = pickBand($, on)

  await $.command.run({ command: 'unpin', args: '' } as never)
  const ui = await mount()
  expect(await buttons(ui, 'pick-')).toHaveLength(1)

  await ui.press({ key: 'pick-1' })
  expect(runs.at(-1)).toEqual(['--rm', '1'])
  await ui.unmount()
})

test('the archive view lists removed lines newest first, and a press puts one back', async ($, on) => {
  const { runs, mount } = pickBand($, on)

  await $.command.run({ command: 'done', args: '' } as never)
  const ui = await mount()
  await ui.press({ key: 'archive' })
  const rows = await buttons(ui, 'restore-')
  expect(rows.map(r => r.text)).toEqual([expect.stringMatching(/10-27 17:41 삭제 .*draft/), expect.stringMatching(/10-20 09:00 밀려남 .*old one/)])

  // Keyed by the archive's own line, which only ever grows at the end.
  await ui.press({ key: 'restore-1' })
  expect(runs.at(-1)).toEqual(['--add', 'draft https://x.test/2'])
  await ui.press({ key: 'restore-0' })
  expect(runs.at(-1)).toEqual(['--todo', 'old one'])
  await ui.unmount()
})

test('닫기 leaves the pick list for the usual band', async ($, on) => {
  const { mount } = pickBand($, on)

  await $.command.run({ command: 'done', args: '' } as never)
  const ui = await mount()
  await ui.press({ key: 'close' })
  expect(await ui.find({ type: 'Text', text: /할 일 고르기/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /── 할 일 ──/ })).toBeDefined()
  await ui.unmount()
})

test('rows answer letter hotkeys, never digits: a bare digit in an empty prompt presses a band Button', async ($, on) => {
  const { mount } = pickBand($, on)

  await $.command.run({ command: 'done', args: '' } as never)
  const ui = await mount()
  expect((await buttons(ui, 'pick-')).map(b => b.props.hotkey)).toEqual(['a', 'b'])
  expect((await ui.find({ key: 'close' }))?.props.hotkey).toBe('x')
  expect((await ui.find({ key: 'archive' }))?.props.hotkey).toBe('z')
  await ui.press({ key: 'archive' })
  expect((await buttons(ui, 'restore-')).map(b => b.props.hotkey)).toEqual(['a', 'b'])
  await ui.unmount()
})

test('a press removes nothing when the line under that number changed since the list was drawn', async ($, on) => {
  const { runs, mount, files } = pickBand($, on)

  await $.command.run({ command: 'done', args: '' } as never)
  const ui = await mount()
  const before = runs.length
  files.context = '#1 task https://x.test/1\ntodo: send reply\n'
  await ui.press({ key: 'pick-3' })
  expect(runs.length).toBe(before)
  await ui.unmount()
})

test('/ctx while picking closes the pick list and leaves the band as it was', async ($, on) => {
  const { mount } = pickBand($, on)

  await $.command.run({ command: 'done', args: '' } as never)
  const said = await $.command.run({ command: 'ctx', args: '' } as never)
  const ui = await mount()
  expect(said.text).toBe('Pick list closed.')
  expect(await ui.find({ type: 'Text', text: /── 할 일 ──/ })).toBeDefined()
  await ui.unmount()
})

test('the now line is the 상황 section on top, folds like the others, and never counts as a pin', async ($, on) => {
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/Users/me', CONTEXT_PANEL_FOLDED: '' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('fs.read', () => ({ value: `${CONTEXT}now: writing tests\n` }))

  const ui = await $.ui.mount({ plugin: 'context-pane', surface: 'terminal', component: 'AbovePrompt', props: BAND })
  expect(await ui.find({ type: 'Text', text: /^CONTEXT {2}할 일 1 {2}핀 1 · sess-1 · \d\d:\d\d:\d\d$/ })).toBeDefined()
  expect((await ui.find({ key: 'fold-now' }))?.text).toBe('▾ ── 상황 ──')
  expect(await ui.find({ type: 'Text', text: /^▶ writing tests$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /now:/ })).toBeUndefined()

  // Folded, the section is its header alone: one line, so no count.
  await ui.press({ key: 'fold-now' })
  expect((await ui.find({ key: 'fold-now' }))?.text).toBe('▸ 상황')
  expect(await ui.find({ type: 'Text', text: /^▶ writing tests$/ })).toBeUndefined()
  await ui.press({ key: 'fold-now' })

  await ui.press({ key: 'fold' })
  expect(await ui.find({ type: 'Text', text: /^CONTEXT .* · \d\d:\d\d:\d\d · ▶ writing tests$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^▶ writing tests$/ })).toBeUndefined()
  await ui.unmount()
})

test('the 상황 section shows up to three lines in order, ▶ on the first', async ($, on) => {
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/Users/me', CONTEXT_PANEL_FOLDED: '' })
  on('session.id', () => ({ value: 'sess-1' }))
  const todos = Array.from({ length: 6 }, (_, i) => `todo: task ${i}`)
  on('fs.read', () => ({ value: `now: began A\nnow: then B\nnow: now C\n${todos.join('\n')}\n` }))

  // 11 rows: the band header, the 상황 header and its 3 lines, the todo header and 5 of the 6 todos.
  const ui = await $.ui.mount({ plugin: 'context-pane', surface: 'terminal', component: 'AbovePrompt', props: { ...BAND, maxRows: 11 } })
  expect(await ui.find({ type: 'Text', text: /^▶ began A$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^ {2}then B$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^ {2}now C$/ })).toBeDefined()
  expect((await ui.find({ key: 'fold-todo' }))?.text).toBe('▾ ── 할 일 5/6 ──')

  // The folded band header carries the first line only.
  await ui.press({ key: 'fold' })
  expect(await ui.find({ type: 'Text', text: /^CONTEXT .* · \d\d:\d\d:\d\d · ▶ began A$/ })).toBeDefined()
  await ui.unmount()
})

test('the 상황 section shares the rows like the others, so the band keeps its height', async ($, on) => {
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/Users/me', CONTEXT_PANEL_FOLDED: '' })
  on('session.id', () => ({ value: 'sess-1' }))
  const todos = Array.from({ length: 6 }, (_, i) => `todo: task ${i}`)
  on('fs.read', () => ({ value: `now: writing tests\n${todos.join('\n')}\n` }))

  // 9 rows: the band header, the 상황 header and its line, the todo header and 5 of the 6 todos.
  const ui = await $.ui.mount({ plugin: 'context-pane', surface: 'terminal', component: 'AbovePrompt', props: { ...BAND, maxRows: 9 } })
  expect((await ui.find({ key: 'fold-now' }))?.text).toBe('▾ ── 상황 ──')
  expect((await ui.find({ key: 'fold-todo' }))?.text).toBe('▾ ── 할 일 5/6 ──')
  await ui.unmount()
})

const SECTION_CONTEXT ='todo: review draft\n#1 task https://x.test/1\nnote https://x.test/2\n'

// The band over SECTION_CONTEXT, under another mod's band that draws SESSION NAV.
function sectionBand($: Engine, on: On) {
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box>
        <Text>SESSION NAV</Text>
      </Box>
    )
  })
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/Users/me', CONTEXT_PANEL_FOLDED: '' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('fs.read', () => ({ value: SECTION_CONTEXT }))
  return () => $.ui.mount({ plugin: 'context-pane', surface: 'terminal', component: 'AbovePrompt', props: BAND })
}

test('each section header is a fold button; a folded section is its header with a count', async ($, on) => {
  const mount = sectionBand($, on)

  const ui = await mount()
  expect((await ui.find({ key: 'fold-pin' }))?.text).toBe('▾ ── 핀 ──')
  expect((await ui.find({ key: 'fold-todo' }))?.text).toBe('▾ ── 할 일 ──')

  await ui.press({ key: 'fold-pin' })
  expect((await ui.find({ key: 'fold-pin' }))?.text).toBe('▸ 핀 (2)')
  expect(await ui.find({ type: 'Text', text: /x\.test\/1/ })).toBeUndefined()
  // The other sections and the other mod's band stay as they were.
  expect(await ui.find({ type: 'Text', text: /review draft/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'SESSION NAV' })).toBeDefined()

  await ui.press({ key: 'fold-pin' })
  expect(await ui.find({ type: 'Text', text: /x\.test\/1/ })).toBeDefined()
  await ui.unmount()
})

test('section fold buttons take no hotkey: a bare digit in an empty prompt presses a band Button', async ($, on) => {
  const mount = sectionBand($, on)

  const ui = await mount()
  for (const key of ['fold-todo', 'fold-pin']) {
    const button = await ui.find({ key })
    expect(button?.type).toBe('Button')
    expect(button?.props.hotkey).toBeUndefined()
  }
  await ui.unmount()
})

test('/ctx todo|pin|file folds or opens that section; a bare /ctx still steps the whole band', async ($, on) => {
  const mount = sectionBand($, on)

  const said = await $.command.run({ command: 'ctx', args: 'todo' } as never)
  let ui = await mount()
  expect(said.text).toBe('할 일 section folded.')
  expect((await ui.find({ key: 'fold-todo' }))?.text).toBe('▸ 할 일 (1)')
  expect(await ui.find({ type: 'Text', text: /x\.test\/1/ })).toBeDefined()
  await ui.unmount()

  expect((await $.command.run({ command: 'ctx', args: ' todo ' } as never)).text).toBe('할 일 section shown.')
  expect((await $.command.run({ command: 'ctx', args: 'file' } as never)).text).toBe('파일 section folded.')
  expect((await $.command.run({ command: 'ctx', args: 'now' } as never)).text).toBe('상황 section folded.')
  ui = await mount()
  expect(await ui.find({ type: 'Text', text: /review draft/ })).toBeDefined()
  await ui.unmount()

  expect((await $.command.run({ command: 'ctx', args: '' } as never)).text).toBe('Context band folded.')
})

test('/ctx with an unknown section says how to use it and changes nothing', async ($, on) => {
  const mount = sectionBand($, on)

  const said = await $.command.run({ command: 'ctx', args: 'nope' } as never)
  const ui = await mount()
  expect(said.text).toContain('/ctx [now|todo|pin|file]')
  expect((await ui.find({ key: 'fold-todo' }))?.text).toBe('▾ ── 할 일 ──')
  expect(await ui.find({ type: 'Text', text: /review draft/ })).toBeDefined()
  await ui.unmount()
})

test('a folded band shows only its header line, whatever each section is set to', async ($, on) => {
  const mount = sectionBand($, on)

  await $.command.run({ command: 'ctx', args: 'pin' } as never)
  const ui = await mount()
  await ui.press({ key: 'fold' })
  expect(await ui.find({ type: 'Text', text: /^CONTEXT/ })).toBeDefined()
  expect(await ui.find({ key: 'fold-pin' })).toBeUndefined()
  expect(await ui.find({ key: 'fold-todo' })).toBeUndefined()

  // Opening the band again brings back each section as it was left.
  await ui.press({ key: 'fold' })
  expect((await ui.find({ key: 'fold-pin' }))?.text).toBe('▸ 핀 (2)')
  expect(await ui.find({ type: 'Text', text: /review draft/ })).toBeDefined()
  await ui.unmount()
})

test('a folded section takes one row and leaves the rest to the open ones', async ($, on) => {
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/Users/me', CONTEXT_PANEL_FOLDED: '' })
  on('session.id', () => ({ value: 'sess-1' }))
  const todos = Array.from({ length: 6 }, (_, i) => `todo: task ${i}`)
  const pins = Array.from({ length: 6 }, (_, i) => `pin ${i}`)
  on('fs.read', () => ({ value: `${[...todos, ...pins].join('\n')}\n` }))
  const mount = () =>
    $.ui.mount({ plugin: 'context-pane', surface: 'terminal', component: 'AbovePrompt', props: { ...BAND, maxRows: 9 } })

  await $.command.run({ command: 'ctx', args: 'todo' } as never)
  const ui = await mount()
  // 9 rows: the band header, the folded todo header, the pin header and all 6 pins.
  expect((await ui.find({ key: 'fold-todo' }))?.text).toBe('▸ 할 일 (6)')
  expect((await ui.find({ key: 'fold-pin' }))?.text).toBe('▾ ── 핀 ──')
  expect(await ui.find({ type: 'Text', text: /pin 5/ })).toBeDefined()
  await ui.unmount()
})

test('a new band opens 상황 and 할 일 and starts with 핀 and 파일 folded', async ($, on) => {
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/Users/me' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('fs.read', () => ({ value: `now: writing tests\n${SECTION_CONTEXT}` }))

  const ui = await $.ui.mount({ plugin: 'context-pane', surface: 'terminal', component: 'AbovePrompt', props: BAND })
  expect((await ui.find({ key: 'fold-now' }))?.text).toBe('▾ ── 상황 ──')
  expect((await ui.find({ key: 'fold-todo' }))?.text).toBe('▾ ── 할 일 ──')
  expect((await ui.find({ key: 'fold-pin' }))?.text).toBe('▸ 핀 (2)')

  // Pressing a section that starts folded opens it, and /ctx says so.
  await ui.press({ key: 'fold-pin' })
  expect((await ui.find({ key: 'fold-pin' }))?.text).toBe('▾ ── 핀 ──')
  expect((await $.command.run({ command: 'ctx', args: 'pin' } as never)).text).toBe('핀 section folded.')
  expect((await $.command.run({ command: 'ctx', args: 'file' } as never)).text).toBe('파일 section shown.')
  await ui.unmount()
})

test('CONTEXT_PANEL_FOLDED names the sections a new band starts folded', async ($, on) => {
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/Users/me', CONTEXT_PANEL_FOLDED: 'todo, bogus' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('fs.read', () => ({ value: SECTION_CONTEXT }))

  const ui = await $.ui.mount({ plugin: 'context-pane', surface: 'terminal', component: 'AbovePrompt', props: BAND })
  expect((await ui.find({ key: 'fold-todo' }))?.text).toBe('▸ 할 일 (1)')
  expect((await ui.find({ key: 'fold-pin' }))?.text).toBe('▾ ── 핀 ──')
  await ui.unmount()
})

test('a band too short for the 상황 lines cuts them, so it never passes maxRows', async ($, on) => {
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME: '/Users/me', CONTEXT_PANEL_FOLDED: '' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('fs.read', () => ({ value: 'now: began A\nnow: then B\nnow: now C\ntodo: x\n' }))

  // 3 rows: the band header, the 상황 header and its first line; nothing is left for 할 일.
  const ui = await $.ui.mount({ plugin: 'context-pane', surface: 'terminal', component: 'AbovePrompt', props: { ...BAND, maxRows: 3 } })
  expect(await ui.find({ type: 'Text', text: /^▶ began A$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /then B/ })).toBeUndefined()
  await ui.unmount()
})
