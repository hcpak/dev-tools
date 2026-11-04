export type WrittenFile = { path: string; made: boolean }

// /ctx steps through these in order.
export type BandView = 'open' | 'folded' | 'hidden'

// A bare /done or /unpin turns the band into a list to press; 'archive' shows what left.
export type BandPick = 'none' | 'todo' | 'pin' | 'archive'

// The band's sections, each folded on its own by its header button or /ctx <section>.
// folds is kept with a shape tag (Shaped<BandSection[]> written out: this file may not import).
export type BandSection = 'now' | 'todo' | 'pin' | 'file'

declare module 'claude-code' {
  interface PluginState {
    'context-pane': { files: WrittenFile[]; view: BandView; pick: BandPick; folds: { shape: string; value: BandSection[] } }
  }
}
