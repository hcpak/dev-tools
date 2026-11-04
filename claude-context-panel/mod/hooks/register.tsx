import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { BandPick, BandSection, BandView, WrittenFile } from '../types'

import { allocate, harvestCall, orderFiles } from './files'
import { handleForPane } from './orca'
import { linkify, listingFor, numberedContext, parseArchive, parseContext, shortPath } from './parse'
import type { NumberedLine } from './parse'

const files = atom({ plugin: 'context-pane', key: 'files' } as const, [] as WrittenFile[])
const view = atom({ plugin: 'context-pane', key: 'view' } as const, 'open' as BandView)
const pick = atom({ plugin: 'context-pane', key: 'pick' } as const, 'none' as BandPick)
// The sections pressed away from how a new band starts (CONTEXT_PANEL_FOLDED, default 핀 and 파일 folded).
// The shape tag declines what an earlier build kept under this key (the folded list, not presses).
const folds = atom({ plugin: 'context-pane', key: 'folds' } as const, [] as BandSection[], { shape: 'presses' })
const DEFAULT_FOLDED = 'pin,file'

const SECTIONS: readonly BandSection[] = ['now', 'todo', 'pin', 'file']
const isSection = (s: string): s is BandSection => (SECTIONS as readonly string[]).includes(s)
const toggled = (was: BandSection[], s: BandSection) => (was.includes(s) ? was.filter(x => x !== s) : [...was, s])

// The sections folded now: those that start folded, flipped by each press.
async function foldedSections($: EngineInterface, presses: BandSection[]): Promise<BandSection[]> {
  const start = ((await $.env.get('CONTEXT_PANEL_FOLDED')) ?? DEFAULT_FOLDED).split(',').map(x => x.trim()).filter(isSection)
  return SECTIONS.filter(s => start.includes(s) !== presses.includes(s))
}

const RENAME_TOOL = 'mcp__context-pane__rename_session'
// The 상황 section: at most this many now lines.
const MAX_NOW = 3
const CONTEXT_TOOL = 'mcp__context-pane__context_add'
const MAX_TITLE = 120
// What a press on a picked row runs, and the keys that press rows while the band has the focus.
// Letters only: a bare digit typed into an empty prompt presses a band Button.
const PICK_ACTION = { todo: 'done', pin: 'unpin' } as const
const HOTKEYS = 'abcdefghijkl'

const pad = (n: number) => String(n).padStart(2, '0')

// HH:MM:SS in the panel's zone (CONTEXT_PANEL_UTC_OFFSET, KST by default).
function clockText(now: number, offsetHours: number): string {
  const t = new Date(now + offsetHours * 3_600_000)
  return `${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())}`
}

// Each /ctx steps to the next view.
const NEXT_VIEW: Record<BandView, BandView> = { open: 'folded', folded: 'hidden', hidden: 'open' }
const VIEW_TEXT: Record<BandView, string> = {
  open: 'Context band shown.',
  folded: 'Context band folded.',
  hidden: 'Context band hidden.',
}

// The slash commands and the context_add tool's actions, as context-add flags.
const FLAGS = { todo: '--todo', done: '--done', pin: '--add', unpin: '--rm', now: '--now' } as const
type Action = keyof typeof FLAGS
const COMMANDS: { name: Action; description: string; argumentHint: string }[] = [
  { name: 'todo', description: 'Add a todo to the context band', argumentHint: '<text>' },
  { name: 'done', description: 'Remove a finished todo (bare: list numbers)', argumentHint: '[number | text]' },
  { name: 'pin', description: 'Pin a line (link, path) to the context band', argumentHint: '<text>' },
  { name: 'unpin', description: 'Remove a line by number or text (bare: list numbers)', argumentHint: '[number | text]' },
  { name: 'now', description: 'Set what this session is doing as one line (replaces the 상황 lines; bare: show them)', argumentHint: '[text]' },
]

// One run at a time from this plugin: presses, commands and the tool do not wait for each other.
let chain: Promise<unknown> = Promise.resolve()
function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = chain.then(job, job)
  chain = run.catch(() => undefined)
  return run
}

// Runs the bundled context-add, so the CLI stays the one writer of .panel-context.
// No action lists the numbered lines; no text passes the flag alone (a bare --now shows the value).
function contextAdd($: EngineInterface, action: Action | undefined, text: string | string[] | undefined) {
  return serial(() => runCli($, action, text))
}

async function runCli($: EngineInterface, action: Action | undefined, text: string | string[] | undefined) {
  const value = text === undefined ? [] : typeof text === 'string' ? [text] : text
  // One line per entry: a line break would add a second line, or widen a removal's match.
  if (value.some(v => /[\r\n]/.test(v))) return { ok: false, text: 'text must not contain a line break' }
  const argv = [`${$.plugin.root}/bin/context-add`, ...(action ? [FLAGS[action], ...value] : [])]
  const env = { CLAUDE_CODE_SESSION_ID: await $.session.id() }
  let ran
  try {
    ran = await $.process.run(argv, { env })
  } catch (err) {
    // A thrown hook is skipped silently; say why instead.
    return { ok: false, text: `context-add did not run: ${err instanceof Error ? err.message : String(err)}` }
  }
  $.ui.invalidate('ui.render')
  return { ok: ran.exitCode === 0, text: `${ran.stdout}${ran.stderr}`.trim() }
}

const pinLabelOf = async ($: EngineInterface) => (await $.env.get('CONTEXT_PANEL_PIN_LABEL')) ?? '핀'

// A section's name as its header shows it.
async function sectionLabel($: EngineInterface, s: BandSection): Promise<string> {
  return s === 'now' ? '상황' : s === 'todo' ? '할 일' : s === 'pin' ? pinLabelOf($) : '파일'
}

// Orca's tab title is its own; set it too so the tab matches the session name.
async function renameOrcaTab($: EngineInterface, title: string): Promise<void> {
  const listed = await $.process.run(['orca', 'terminal', 'list', '--json'])
  const handle = handleForPane(listed.stdout, await $.env.get('ORCA_PANE_KEY'))
  if (handle) await $.process.run(['orca', 'terminal', 'rename', '--terminal', handle, '--title', title])
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'ctx',
      description: 'Fold, hide or show the context band; with now, todo, pin or file, fold or open that section',
      argumentHint: '[now|todo|pin|file]',
    })
    // One refused name (another plugin's) must not cost the rest.
    for (const c of COMMANDS) await $.command.register(c).catch(() => undefined)
    await $.tool.register({
      name: 'context_add',
      description:
        'Write to the context band above the prompt. action "todo" adds a todo (an approval, ' +
        'a reply or a deadline to wait for), "pin" adds a reference line (a tracker task as ' +
        '"#number title URL", a PR link, a file the person should open), "done" and "unpin" ' +
        'remove one line (todo or pin) by a piece of its text that matches only that line, "now" ' +
        'sets what the session is doing as up to three short lines, one per line of text, read ' +
        'together as the story so far (replacing the earlier ones; empty text clears them), "list" ' +
        'shows the lines. A number alone is refused for removal: numbers shift after each removal.',
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['todo', 'pin', 'done', 'unpin', 'now', 'list'] },
          text: {
            type: 'string',
            description: 'The line to add, the now lines (up to three, one per line), or a unique piece of the text of the line to remove',
          },
        },
        required: ['action'],
      },
    })
    await $.tool.register({
      name: 'rename_session',
      description:
        'Rename the current Claude Code session (same as the person typing /rename). ' +
        'Use right after identifying the tracker task a session works on, with the title ' +
        'format "[module] short summary (#task-number)". The rename applies once the turn ends.',
      inputSchema: {
        type: 'object',
        properties: { title: { type: 'string', description: 'The new session title' } },
        required: ['title'],
      },
    })
    // Rebuild the file list from the transcript, so a resumed session keeps its files.
    const home = (await $.env.get('HOME')) ?? ''
    let list: WrittenFile[] = []
    for (const message of await $.session.messages()) {
      if (message.role !== 'assistant') continue
      for (const use of message.toolUses) list = harvestCall(list, use.tool, use.input, home)
    }
    await update($, files, () => list)
    // context-add also runs outside tool calls (hooks, another shell).
    $.clock.every(10_000, () => $.ui.invalidate('ui.render'))

    return next(e)
  })

  on('command.run', { command: 'ctx' }, async ($, e) => {
    const arg = e.args.trim()
    if (arg !== '' && !isSection(arg)) return { text: 'Usage: /ctx [now|todo|pin|file]' }
    // An open pick list is what /ctx closes first; the band stays as it was.
    if ((await read($, pick)) !== 'none') {
      await update($, pick, () => 'none')
      return { text: 'Pick list closed.' }
    }
    if (isSection(arg)) {
      const folded = (await foldedSections($, await update($, folds, was => toggled(was, arg)))).includes(arg)
      return { text: `${await sectionLabel($, arg)} section ${folded ? 'folded' : 'shown'}.` }
    }
    const now = await update($, view, was => NEXT_VIEW[was] ?? 'open')

    return { text: VIEW_TEXT[now] }
  })

  for (const c of COMMANDS) {
    on('command.run', { command: c.name }, async ($, e) => {
      const text = e.args.trim()
      const bare = text === '' && (c.name === 'done' || c.name === 'unpin')
      if (bare) {
        await update($, pick, () => (c.name === 'done' ? 'todo' : 'pin'))
      }
      // A bare /now shows the value (--now alone); the other bare commands list the lines.
      const ran = c.name === 'now'
        ? await contextAdd($, 'now', text === '' ? undefined : text)
        : await contextAdd($, text === '' ? undefined : c.name, text)

      return { text: bare && ran.ok ? listingFor(c.name === 'done' ? 'todo' : 'pin', ran.text) : ran.text }
    })
  }

  on('tool.call', { tool: CONTEXT_TOOL }, async ($, e) => {
    // A live session passes the arguments at the top level; MCP-style calls carry them under `input`.
    type Args = { action?: unknown; text?: unknown }
    const call = e as Args & { input?: Args }
    const input = call.input ?? call
    const action = input.action
    const text = typeof input.text === 'string' ? input.text.trim() : ''
    const refuse = (reason: string) => ({ result: reason, text: reason, isError: true as const })
    if (action !== 'list' && !(typeof action === 'string' && Object.hasOwn(FLAGS, action))) {
      return refuse('action must be one of todo, pin, done, unpin, now, list')
    }
    // Empty text clears the now line.
    if (action !== 'list' && action !== 'now' && text === '') return refuse(`action "${action}" needs text`)
    // A number seen in one list points at another line after a removal; the model removes by text.
    if ((action === 'done' || action === 'unpin') && /^\d+$/.test(text)) {
      return refuse(`action "${action}" takes a piece of the line's text, not its number`)
    }
    let value: string | string[] = text
    if (action === 'now') {
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l !== '')
      if (lines.length > MAX_NOW) return refuse(`action "now" takes at most ${MAX_NOW} lines`)
      value = lines.length === 0 ? '' : lines
    }
    const ran = await contextAdd($, action === 'list' ? undefined : (action as Action), value)
    const out = ran.text || '(no output)'

    return ran.ok ? { result: out, text: out } : refuse(out)
  })

  on('tool.call', { tool: RENAME_TOOL }, ($, e) => {
    // MCP-style tools carry their arguments under `input`.
    const call = e as { title?: unknown; input?: { title?: unknown } }
    const raw = call.input?.title ?? call.title
    const title = typeof raw === 'string' ? raw.trim() : ''
    if (title === '' || title.length > MAX_TITLE) {
      const reason = `title must be 1-${MAX_TITLE} characters`
      return { result: reason, text: reason, isError: true }
    }
    // /rename cannot run inside a hook the turn waits on; queue it for when the session is idle.
    $.clock.after(0, () => {
      void $.command.run({ command: 'rename', args: title }).catch(() => undefined)
      void renameOrcaTab($, title).catch(() => undefined)
    })
    const done = `Session will be renamed to "${title}" when this turn ends.`
    return { result: done, text: done }
  })

  on('tool.call', async ($, e, next) => {
    const ran = await next(e)
    // The main session only: a subagent's files are its own work, as in the terminal panel.
    if (e.agentId === undefined) {
      const home = (await $.env.get('HOME')) ?? ''
      const { tool, ...input } = e as { tool: string } & Record<string, unknown>
      const before = await read($, files)
      const after = harvestCall(before, tool, input, home)
      if (after !== before) await update($, files, () => after)
    }
    $.ui.invalidate('ui.render')

    return ran
  }).catch(($, e, next) => next(e)) // a failure here must never cost the tool call

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const mode = await read($, view)
    const picking = await read($, pick)
    // A pick list was asked for by a command, so it shows even over a folded or hidden band.
    if (e.props.hasSurvey || (mode === 'hidden' && picking === 'none')) return next(e)

    const { Box, Text, Link, Button } = $.ui.resolve(e)
    const home = await $.env.get('HOME')
    const pinLabel = await pinLabelOf($)
    const offset = Number((await $.env.get('CONTEXT_PANEL_UTC_OFFSET')) ?? 9)
    const session = await $.session.id()
    const contextFile = `${home}/.claude/tasks/${session}/.panel-context`
    const readText = (path: string) => $.fs.read(path).then(t => (typeof t === 'string' ? t : ''), () => '')
    const raw = await readText(contextFile)

    if (picking !== 'none') {
      const close = <Button key="close" label="닫기" hotkey="x" onPress={() => update($, pick, () => 'none')} />
      if (picking === 'archive') {
        const gone = parseArchive(await readText(`${contextFile}.archive`)).slice(0, HOTKEYS.length)
        const rows = gone.map((g, i) => (
          <Button
            key={`restore-${g.line}`}
            plain
            hotkey={HOTKEYS[i]}
            onPress={async () => {
              const ran = await contextAdd($, g.todo ? 'todo' : 'pin', g.text)
              $.ui.toast(ran.text)
            }}
          >
            <Text wrap="truncate-end">{`${g.at.slice(5)} ${g.how} ${g.todo ? '☐' : '▸'} ${g.text}`}</Text>
          </Button>
        ))
        return (
          <Box flexDirection="column">
            <Box flexDirection="row" gap={1}>
              <Text color="cyan" bold>── 지운 것 (누르면 되살림) ──</Text>
              {close}
            </Box>
            {rows.length > 0 ? rows : <Text dimColor>(지운 것 없음)</Text>}
          </Box>
        )
      }
      const kind = picking === 'todo' ? 'todos' : 'pins'
      const lines = numberedContext(raw)[kind].slice(0, HOTKEYS.length)
      // Numbers shift when a line leaves; remove only if that number still holds the line drawn.
      const finish = (l: NumberedLine) =>
        serial(async () => {
          const now = numberedContext(await readText(contextFile))[kind].find(x => x.n === l.n)
          const ran = now?.text === l.text
            ? await runCli($, PICK_ACTION[picking], String(l.n))
            : { text: '목록이 바뀌었습니다 — 다시 고르세요' }
          $.ui.invalidate('ui.render')
          $.ui.toast(ran.text)
        })
      const rows = lines.map((l, i) => (
        <Button key={`pick-${l.n}`} plain hotkey={HOTKEYS[i]} onPress={() => finish(l)}>
          <Text wrap="truncate-end">{`${picking === 'todo' ? '☐' : '▸'} ${l.text}`}</Text>
        </Button>
      ))
      const title = picking === 'todo' ? '── 할 일 고르기 (누르면 완료) ──' : `── ${pinLabel} 고르기 (누르면 삭제) ──`
      return (
        <Box flexDirection="column">
          <Box flexDirection="row" gap={1}>
            <Text color="cyan" bold>{title}</Text>
            <Button key="archive" label="지운 것" hotkey="z" onPress={() => update($, pick, () => 'archive')} />
            {close}
          </Box>
          {rows.length > 0 ? rows : <Text dimColor>{picking === 'todo' ? '(남은 할 일 없음)' : `(남은 ${pinLabel} 없음)`}</Text>}
        </Box>
      )
    }

    const { todos, pins, now } = parseContext(raw)
    const list = await read($, files)
    const exists = new Set<string>()
    // Files only: a folder named as a destination is not a deliverable.
    for (const hit of list) {
      const stat = await $.fs.stat(hit.path).catch(() => undefined)
      if (stat?.kind === 'file') exists.add(hit.path)
    }
    const shown = orderFiles(list, exists)

    let header = 'CONTEXT'
    if (todos.length > 0) header += `  할 일 ${todos.length}`
    header += `  ${pinLabel} ${pins.length}`
    if (shown.length > 0) header += ` · 파일 ${shown.length}`
    header += ` · ${session} · ${clockText(await $.clock.now(), offset)}`

    const linked = (line: string) =>
      linkify(line).map(seg =>
        'href' in seg ? <Link href={seg.href}>{seg.label}</Link> : seg.text,
      )
    const sections = [
      { id: 'todo' as const, label: '할 일', color: 'yellow', rows: todos.map(t => <Text wrap="truncate-end"><Text color="yellow">☐</Text> {linked(t)}</Text>) },
      { id: 'pin' as const, label: pinLabel, color: 'magenta', rows: pins.map(p => <Text wrap="truncate-end"><Text color="magenta">▸</Text> {linked(p)}</Text>) },
      {
        id: 'file' as const,
        label: '파일',
        color: 'green',
        rows: shown.map(f => (
          <Text wrap="truncate-end">
            {f.made ? <Text color="green">✎</Text> : <Text dimColor>👁</Text>}{' '}
            <Link href={`file://${f.path}`}>{shortPath(f.path)}</Link>
          </Text>
        )),
      },
    ].filter(s => s.rows.length > 0)

    // The engine's [-] hides the band whole; this one keeps the header line.
    const fold = (
      <Button
        key="fold"
        plain
        label={mode === 'folded' ? '▸ 펼치기' : '▾ 접기'}
        onPress={() => update($, view, was => (was === 'folded' ? 'open' : 'folded'))}
      />
    )
    // The band holds one tree, so draw the next hook's (session-nav's list) above ours instead of hiding it.
    const other = await next(e)
    const out = [
      other,
      <Box flexDirection="row" gap={1}>
        {fold}
        <Text color="cyan" bold wrap="truncate-end">{mode === 'folded' && now ? `${header} · ▶ ${now[0]}` : header}</Text>
      </Box>,
    ]
    if (mode === 'folded') return <Box flexDirection="column">{out}</Box>
    const folded = await foldedSections($, await read($, folds))
    const sectionHeader = (s: { id: BandSection; color: string }, title: string) => (
      <Button key={`fold-${s.id}`} plain onPress={() => update($, folds, was => toggled(was, s.id))}>
        <Text color={s.color} bold>{title}</Text>
      </Button>
    )
    // What the session is doing: on top, before the sections get their share. Its header and as
    // many of its lines as the room holds (the header alone folded) come off the sections below.
    let nowRows = 0
    const room = e.props.maxRows - 1
    if (now && room > 0) {
      const s = { id: 'now' as const, color: 'cyan' }
      if (folded.includes('now')) {
        out.push(sectionHeader(s, '▸ 상황'))
        nowRows = 1
      } else {
        out.push(
          sectionHeader(s, '▾ ── 상황 ──'),
          ...now.slice(0, room - 1).map((line, i) => (
            <Text wrap="truncate-end">
              {i === 0 ? <Text color="cyan" bold>▶</Text> : ' '} {linked(line)}
            </Text>
          )),
        )
        nowRows = 1 + Math.min(now.length, room - 1)
      }
    }
    if (sections.length === 0) out.push(<Text dimColor>(기록된 것 없음)</Text>)
    // A folded section is its header line alone; the open ones share the rows left.
    const open = sections.filter(s => !folded.includes(s.id))
    const { rule, counts } = allocate(open.map(s => s.rows.length), e.props.maxRows - 1 - nowRows - (sections.length - open.length))
    for (const s of sections) {
      if (folded.includes(s.id)) {
        out.push(sectionHeader(s, `▸ ${s.label} (${s.rows.length})`))
        continue
      }
      const count = counts[open.indexOf(s)]
      if (count === undefined) continue
      if (rule) {
        const title = count >= s.rows.length ? s.label : `${s.label} ${count}/${s.rows.length}`
        out.push(sectionHeader(s, `▾ ── ${title} ──`))
      }
      out.push(...s.rows.slice(0, count))
    }

    return <Box flexDirection="column">{out}</Box>
  })
}
