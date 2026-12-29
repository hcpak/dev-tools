import { plan, GROUP_TITLE } from './group.js';

// Serialize work so two tabs marked at once do not create two groups.
let queue = Promise.resolve();
const enqueue = (fn) => (queue = queue.then(fn).catch((e) => console.warn('agent-tab-group', e)));

async function place(tabId) {
  let tab;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    return; // closed meanwhile
  }
  const groups = await chrome.tabGroups.query({ windowId: tab.windowId });
  const siblings = await chrome.tabs.query({ windowId: tab.windowId });
  const p = plan(tab, groups, undefined, siblings.length);
  if (p.action === 'join') {
    await chrome.tabs.group({ groupId: p.groupId, tabIds: [tab.id] });
  } else if (p.action === 'create') {
    const groupId = await chrome.tabs.group({ tabIds: [tab.id], createProperties: { windowId: tab.windowId } });
    await chrome.tabGroups.update(groupId, { title: GROUP_TITLE, color: 'purple' });
  }
}

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.title) enqueue(() => place(tabId));
});

async function sweep() {
  for (const tab of await chrome.tabs.query({})) enqueue(() => place(tab.id));
}
chrome.runtime.onStartup.addListener(sweep);
chrome.runtime.onInstalled.addListener(sweep);
