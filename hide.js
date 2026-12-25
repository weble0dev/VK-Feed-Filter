if (!location.hostname.endsWith('vk.com') && !location.hostname.endsWith('vk.ru')) {
  throw new Error('Not VK');
}

let settings = {
  enabled: true,
  hideVideos: true,
  hideUsers: false,
  showScrollTop: true,
  blockedGroups: [],
  keywords: []
};

let blockedSet = new Set();
let normalizedGroups = [];
let normalizedKeywords = [];
let settingsVersion = 0;
let cachedMyUserId = null;

function normalizeText(str) {
  return str
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase();
}

// Определяем ID текущего авторизованного пользователя по ссылке «Моя страница» в левом меню ВК
function getMyUserId() {
  if (cachedMyUserId) return cachedMyUserId;

  const myProfileLink = document.querySelector('#l_pr a[href]');
  if (myProfileLink) {
    const href = myProfileLink.getAttribute('href') || '';
    const match = href.match(/^\/id(\d+)/);
    if (match) {
      cachedMyUserId = match[1];
      return cachedMyUserId;
    }
  }
  return null;
}

function isFriendOrSubscribed(postContainer) {
  // Проверяем, есть ли в шапке поста кнопка «Подписаться» или «Добавить в друзья»
  const subscribeBtn = postContainer.querySelector('[data-post-action="subscribe"]');
  if (subscribeBtn) return false;

  const headerButtons = postContainer.querySelectorAll('button');
  for (let i = 0; i < headerButtons.length; i++) {
    const text = normalizeText(headerButtons[i].textContent);
    if (text === 'подписаться' || text === 'добавить в друзья') {
      return false;
    }
  }

  return true;
}

function rebuildMatchers() {
  settingsVersion++;
  blockedSet = new Set();
  normalizedGroups = [];

  for (const item of settings.blockedGroups) {
    const rawId = typeof item === 'string' ? item : item.id;
    const rawTitle = typeof item === 'string' ? item : (item.title || item.id);

    const normId = normalizeText(rawId || '');
    const normTitle = normalizeText(rawTitle || '');

    if (normId) {
      blockedSet.add(normId);
      normalizedGroups.push(normId);
    }
    if (normTitle && normTitle !== normId) {
      normalizedGroups.push(normTitle);
    }
  }

  normalizedKeywords = [];
  for (const kw of settings.keywords) {
    const norm = normalizeText(kw);
    if (norm) {
      normalizedKeywords.push(norm);
    }
  }
}

function getGroupInfo(postContainer) {
  const authorLinkEl = postContainer.querySelector('h3 a[href]');
  const authorTitleEl = postContainer.querySelector('h3');

  // Берём чистое имя из текста самой ссылки сообщества, а если её нет — из h3
  const rawTitle = authorLinkEl
    ? authorLinkEl.textContent.trim()
    : (authorTitleEl ? authorTitleEl.textContent.trim() : '');

  const name = normalizeText(rawTitle);
  let slug = '';

  if (authorLinkEl) {
    const href = authorLinkEl.getAttribute('href') || '';
    slug = href.split('?')[0].replace(/^\/+|\/+$/g, '').toLocaleLowerCase();
  }

  return { slug, name, rawTitle };
}

function shouldHidePost(postContainer) {
  if (!settings.enabled) return false;

  // 1. Проверка на видео / клип
  if (settings.hideVideos) {
    if (
      postContainer.matches('[data-post-track-code^="video_"]') ||
      postContainer.querySelector('a[href^="/clip"]') !== null
    ) {
      return true;
    }
  }

    // 1.5. Проверка: пост от личной страницы (положительный owner_id без минуса)
  if (settings.hideUsers) {
    const postId = postContainer.getAttribute('data-post-id') || '';
    const userMatch = postId.match(/^(\d+)_/);

    if (userMatch) {
      const authorId = userMatch[1];
      const myId = getMyUserId();

      // Оставляем свои собственные посты
      if (myId && authorId === myId) {
        return false;
      }

      // Оставляем посты друзей (у которых нет кнопки «Подписаться» в шапке)
      if (isFriendOrSubscribed(postContainer)) {
        return false;
      }

      return true;
    }
  }

  // 2. Проверка чёрного списка групп
  if (blockedSet.size > 0 || normalizedGroups.length > 0) {
    const { slug, name } = getGroupInfo(postContainer);

    if (slug && blockedSet.has(slug)) return true;

    if (name) {
      for (let i = 0; i < normalizedGroups.length; i++) {
        if (name.includes(normalizedGroups[i])) return true;
      }
    }
  }

  // 3. Проверка по ключевым словам
  if (normalizedKeywords.length > 0) {
    const authorEl = postContainer.querySelector('h3');
    const textEl = postContainer.querySelector('span[data-post-id]');

    const authorText = authorEl ? normalizeText(authorEl.textContent) : '';
    const postText = textEl ? normalizeText(textEl.textContent) : '';
    const combinedText = `${authorText} ${postText}`;

    for (let i = 0; i < normalizedKeywords.length; i++) {
      if (combinedText.includes(normalizedKeywords[i])) return true;
    }
  }

  return false;
}

function injectBlockButton(postContainer) {
  if (postContainer.dataset.btnInjected) return;

  const menuWrapper = postContainer.querySelector(
    '.SpaPostContextMenu__root--VT49u, [class*="PostContextMenu__wrapper"]'
  );
  const headerActions = menuWrapper ? menuWrapper.parentElement : null;
  if (!headerActions) return;

  const { slug, name, rawTitle } = getGroupInfo(postContainer);
  const id = slug || name;
  const displayTitle = rawTitle || slug;
  if (!id) return;

  postContainer.dataset.btnInjected = '1';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'vk-ext-block-group-btn';
  btn.textContent = 'Скрыть группу';
  btn.title = `Добавить «${displayTitle}» в чёрный список`;

  Object.assign(btn.style, {
    padding: '5px 10px',
    borderRadius: '8px',
    border: '1px solid rgba(128, 128, 128, 0.3)',
    background: 'transparent',
    color: 'inherit',
    fontSize: '12px',
    fontWeight: '500',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    opacity: '0.75',
    transition: 'opacity 0.15s, background 0.15s'
  });

  btn.addEventListener('mouseenter', () => {
    btn.style.opacity = '1';
    btn.style.background = 'rgba(255, 77, 77, 0.15)';
  });

  btn.addEventListener('mouseleave', () => {
    btn.style.opacity = '0.75';
    btn.style.background = 'transparent';
  });

  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();

    chrome.storage.local.get({ blockedGroups: [] }, (data) => {
      const list = data.blockedGroups;
      const exists = list.some((item) => {
        const itemId = typeof item === 'string' ? item.toLocaleLowerCase() : item.id;
        return itemId === id;
      });

      if (!exists) {
        list.unshift({ id, title: displayTitle });
        chrome.storage.local.set({ blockedGroups: list });
      }
    });
  });

  headerActions.insertBefore(btn, menuWrapper);
}

let scrollTopBtn = null;

function ensureScrollTopButton() {
  if (!scrollTopBtn) {
    scrollTopBtn = document.createElement('button');
    scrollTopBtn.type = 'button';
    scrollTopBtn.id = 'vk-ext-scroll-top-btn';
    scrollTopBtn.title = 'Вернуться наверх';
    scrollTopBtn.innerHTML = '↑ Наверх';

    Object.assign(scrollTopBtn.style, {
      position: 'fixed',
      right: '24px',
      bottom: '72px',
      zIndex: '9999',
      padding: '10px 14px',
      borderRadius: '12px',
      border: '1px solid rgba(128, 128, 128, 0.35)',
      background: 'rgba(34, 34, 34, 0.88)',
      color: '#ffffff',
      fontSize: '13px',
      fontWeight: '600',
      cursor: 'pointer',
      boxShadow: '0 4px 14px rgba(0, 0, 0, 0.28)',
      backdropFilter: 'blur(6px)',
      opacity: '0',
      pointerEvents: 'none',
      transform: 'translateY(10px)',
      transition: 'opacity 0.2s ease, transform 0.2s ease, background 0.15s ease'
    });

    scrollTopBtn.addEventListener('mouseenter', () => {
      scrollTopBtn.style.background = 'rgba(74, 144, 226, 0.95)';
    });

    scrollTopBtn.addEventListener('mouseleave', () => {
      scrollTopBtn.style.background = 'rgba(34, 34, 34, 0.88)';
    });

    scrollTopBtn.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      // На случай, если в конкретном разделе ВК скроллится внутренний контейнер
      document.documentElement.scrollTo({ top: 0, behavior: 'smooth' });
      document.body.scrollTo({ top: 0, behavior: 'smooth' });
    });

    (document.body || document.documentElement).appendChild(scrollTopBtn);
  }

  updateScrollTopButtonState();
}

function updateScrollTopButtonState() {
  if (!scrollTopBtn) return;

  if (!settings.showScrollTop) {
    scrollTopBtn.style.display = 'none';
    return;
  }

  scrollTopBtn.style.display = 'block';
  const scrollY = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;

  if (scrollY > 450) {
    scrollTopBtn.style.opacity = '1';
    scrollTopBtn.style.pointerEvents = 'auto';
    scrollTopBtn.style.transform = 'translateY(0)';
  } else {
    scrollTopBtn.style.opacity = '0';
    scrollTopBtn.style.pointerEvents = 'none';
    scrollTopBtn.style.transform = 'translateY(10px)';
  }
}

window.addEventListener('scroll', updateScrollTopButtonState, { passive: true });

function updatePostsVisibility() {
  const posts = document.querySelectorAll(
    'article > div[data-post-id], article > div[data-post-track-code]'
  );
  const ver = String(settingsVersion);

  for (let i = 0; i < posts.length; i++) {
    const postContainer = posts[i];
    injectBlockButton(postContainer);

    if (postContainer.dataset.checkedVer === ver) continue;
    postContainer.dataset.checkedVer = ver;

    if (shouldHidePost(postContainer)) {
      postContainer.dataset.hiddenByExt = '1';
      postContainer.style.setProperty('display', 'none', 'important');
      postContainer.querySelectorAll('video').forEach((v) => v.pause());
    } else if (postContainer.dataset.hiddenByExt) {
      delete postContainer.dataset.hiddenByExt;
      postContainer.style.removeProperty('display');
    }
  }
}

chrome.storage.local.get(
  { enabled: true, hideVideos: true, hideUsers: false, showScrollTop: true, blockedGroups: [], keywords: [] },
  (data) => {
    settings = data;
    rebuildMatchers();
    updatePostsVisibility();
    ensureScrollTopButton();
  }
);

chrome.storage.onChanged.addListener((changes) => {
  if (changes.enabled) settings.enabled = changes.enabled.newValue;
  if (changes.hideVideos) settings.hideVideos = changes.hideVideos.newValue;
  if (changes.hideUsers) settings.hideUsers = changes.hideUsers.newValue;
  if (changes.showScrollTop) {
    settings.showScrollTop = changes.showScrollTop.newValue;
    updateScrollTopButtonState();
  }
  if (changes.blockedGroups) settings.blockedGroups = changes.blockedGroups.newValue;
  if (changes.keywords) settings.keywords = changes.keywords.newValue;

  rebuildMatchers();
  updatePostsVisibility();
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.enabled) settings.enabled = changes.enabled.newValue;
  if (changes.hideVideos) settings.hideVideos = changes.hideVideos.newValue;
  if (changes.hideUsers) settings.hideUsers = changes.hideUsers.newValue;
  if (changes.blockedGroups) settings.blockedGroups = changes.blockedGroups.newValue;
  if (changes.keywords) settings.keywords = changes.keywords.newValue;

  rebuildMatchers();
  updatePostsVisibility();
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.enabled) settings.enabled = changes.enabled.newValue;
  if (changes.hideVideos) settings.hideVideos = changes.hideVideos.newValue;
  if (changes.blockedGroups) settings.blockedGroups = changes.blockedGroups.newValue;
  if (changes.keywords) settings.keywords = changes.keywords.newValue;

  rebuildMatchers();
  updatePostsVisibility();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === 'getStats') {
    const hiddenCount = document.querySelectorAll('[data-hidden-by-ext="1"]').length;
    sendResponse({ hiddenCount });
  }
});

let scheduled = false;
const observer = new MutationObserver(() => {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    updatePostsVisibility();
  });
});

observer.observe(document.body || document.documentElement, {
  childList: true,
  subtree: true
});
