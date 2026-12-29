// Pure decision logic, shared by the service worker and the node tests.
export const MARK = '🤖 Claude | ';
export const GROUP_TITLE = 'Claude';

const NO_GROUP = -1; // chrome.tabGroups.TAB_GROUP_ID_NONE

// Decide what to do with one tab, given the tab groups that exist now.
// A tab the person grouped themselves, or pinned, is never moved.
// A tab alone in its window is left ungrouped: Chrome keeps the group saved on the
// bookmarks bar when a window closes, and extensions cannot delete saved groups.
export function plan(tab, groups, mark = MARK, tabsInWindow = Infinity) {
  if (tab.pinned || typeof tab.title !== 'string' || !tab.title.startsWith(mark)) {
    return { action: 'skip' };
  }
  const own = groups.find((g) => g.windowId === tab.windowId && g.title === GROUP_TITLE);
  const grouped = tab.groupId !== undefined && tab.groupId !== NO_GROUP;
  if (grouped) return { action: 'skip' };
  if (tabsInWindow === 1) return { action: 'skip' };
  return own ? { action: 'join', groupId: own.id } : { action: 'create' };
}
