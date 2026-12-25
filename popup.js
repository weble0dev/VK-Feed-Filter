const toggle = document.getElementById('toggle');
const hideVideosToggle = document.getElementById('hideVideos');
const groupInput = document.getElementById('groupInput');
const addGroupBtn = document.getElementById('addGroupBtn');
const groupsList = document.getElementById('groupsList');
const groupsCountEl = document.getElementById('groupsCount');
const keywordInput = document.getElementById('keywordInput');
const addKeywordBtn = document.getElementById('addKeywordBtn');
const keywordsList = document.getElementById('keywordsList');
const keywordsCountEl = document.getElementById('keywordsCount');
const countEl = document.getElementById('count');
const hideUsersToggle = document.getElementById('hideUsers');
const showScrollTopToggle = document.getElementById('showScrollTop');

const BATCH_SIZE = 30;

function parseGroupInput(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isUrl = /^(https?:\/\/)?(m\.|www\.)?(vk\.com|vk\.ru)\//i.test(trimmed);
  if (isUrl) {
    const slug = trimmed
      .replace(/^https?:\/\/(m\.|www\.)?(vk\.com|vk\.ru)\//i, '')
      .split('?')[0]
      .split('#')[0]
      .replace(/^\/+|\/+$/g, '')
      .toLocaleLowerCase();
    return slug ? { id: slug, title: slug } : null;
  }

  return { id: trimmed.toLocaleLowerCase(), title: trimmed };
}

function getItemKey(item) {
  return typeof item === 'string' ? item.toLocaleLowerCase() : item.id;
}

function getItemLabel(item) {
  return typeof item === 'string' ? item : (item.title || item.id);
}

function createPaginatedList(container, countBadge, storageKey) {
  let items = [];
  let renderedCount = 0;

  function createTagElement(item) {
    const tag = document.createElement('span');
    tag.className = 'tag';

    const label = getItemLabel(item);
    const key = getItemKey(item);

    const text = document.createElement('span');
    text.textContent = label;
    if (label.toLocaleLowerCase() !== key) {
      text.title = `ID: ${key}`;
    }

    const delBtn = document.createElement('button');
    delBtn.textContent = '×';
    delBtn.title = 'Удалить из списка';
    delBtn.addEventListener('click', () => {
      const idx = items.findIndex((el) => getItemKey(el) === key);
      if (idx !== -1) {
        items.splice(idx, 1);
        chrome.storage.local.set({ [storageKey]: items });
        tag.remove();
        renderedCount = Math.max(0, renderedCount - 1);
        countBadge.textContent = items.length;
        if (renderedCount < items.length && container.scrollHeight <= container.clientHeight + 20) {
          renderNextBatch();
        }
      }
    });

    tag.appendChild(text);
    tag.appendChild(delBtn);
    return tag;
  }

  function renderNextBatch() {
    if (renderedCount >= items.length) return;

    const nextLimit = Math.min(renderedCount + BATCH_SIZE, items.length);
    const fragment = document.createDocumentFragment();

    for (let i = renderedCount; i < nextLimit; i++) {
      fragment.appendChild(createTagElement(items[i]));
    }

    container.appendChild(fragment);
    renderedCount = nextLimit;
  }

  container.addEventListener('scroll', () => {
    if (container.scrollTop + container.clientHeight >= container.scrollHeight - 25) {
      renderNextBatch();
    }
  });

  return {
    setItems(newItems) {
      items = newItems;
      renderedCount = 0;
      container.innerHTML = '';
      countBadge.textContent = items.length;
      renderNextBatch();
    },
    addItem(newItem) {
      if (!newItem) return;
      const newKey = getItemKey(newItem);
      if (!newKey || items.some((el) => getItemKey(el) === newKey)) return;

      items.unshift(newItem);
      chrome.storage.local.set({ [storageKey]: items });
      countBadge.textContent = items.length;

      container.prepend(createTagElement(newItem));
      renderedCount++;
    }
  };
}

const groupsManager = createPaginatedList(groupsList, groupsCountEl, 'blockedGroups');
const keywordsManager = createPaginatedList(keywordsList, keywordsCountEl, 'keywords');

function handleAddGroup() {
  const parsed = parseGroupInput(groupInput.value);
  if (parsed) {
    groupsManager.addItem(parsed);
  }
  groupInput.value = '';
}

function handleAddKeyword() {
  const value = keywordInput.value.trim().toLocaleLowerCase();
  if (value) {
    keywordsManager.addItem(value);
  }
  keywordInput.value = '';
}

addGroupBtn.addEventListener('click', handleAddGroup);
groupInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleAddGroup();
});

addKeywordBtn.addEventListener('click', handleAddKeyword);
keywordInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleAddKeyword();
});

showScrollTopToggle.addEventListener('change', () => {
  chrome.storage.local.set({ showScrollTop: showScrollTopToggle.checked });
});

chrome.storage.local.get(
  { enabled: true, hideVideos: true, hideUsers: false, showScrollTop: true, blockedGroups: [], keywords: [] },
  (data) => {
    toggle.checked = data.enabled;
    hideVideosToggle.checked = data.hideVideos;
    hideUsersToggle.checked = data.hideUsers;
    showScrollTopToggle.checked = data.showScrollTop;
    groupsManager.setItems(data.blockedGroups);
    keywordsManager.setItems(data.keywords);
  }
);

toggle.addEventListener('change', () => {
  chrome.storage.local.set({ enabled: toggle.checked });
});

hideVideosToggle.addEventListener('change', () => {
  chrome.storage.local.set({ hideVideos: hideVideosToggle.checked });
});

hideUsersToggle.addEventListener('change', () => {
  chrome.storage.local.set({ hideUsers: hideUsersToggle.checked });
});

chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  if (!tabs[0]?.id) return;
  chrome.tabs.sendMessage(tabs[0].id, { action: 'getStats' }, (response) => {
    if (chrome.runtime.lastError) return;
    if (response && typeof response.hiddenCount === 'number') {
      countEl.textContent = response.hiddenCount;
    }
  });
});
