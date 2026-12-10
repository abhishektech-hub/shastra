const messages = document.getElementById('messages');
const chatHistory = document.getElementById('chatHistory');
let currentUser = null;
function chatListKey() { return 'shastraChatList:' + currentUser.id; }
const THEME_KEY = 'shastraTheme';
const themeToggle = document.getElementById('themeToggle');

function applyTheme(theme) {
  const selected = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = selected;
  themeToggle.textContent = selected === 'dark' ? '☀️ Light' : '🌙 Dark';
  themeToggle.setAttribute('aria-label', selected === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
}

applyTheme(localStorage.getItem(THEME_KEY) || 'dark');
themeToggle.addEventListener('click', () => {
  const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem(THEME_KEY, nextTheme);
  applyTheme(nextTheme);
});
let lastQuestion = '', lastAnswer = '', branchId = 'main';
let conversationId = '';
let selectedPhoto = null;

function getChats() {
  try {
    const chats = JSON.parse(localStorage.getItem(chatListKey()) || '[]');
    return Array.isArray(chats) ? chats : [];
  } catch {
    return [];
  }
}

function saveChats(chats) {
  localStorage.setItem(chatListKey(), JSON.stringify(chats));
}

async function renderChatList() {
  let chats = getChats();
  try {
    const response = await fetch('/api/conversations');
    if (!response.ok) throw new Error('Could not load account conversations');
    chats = await response.json();
    saveChats(chats);
  } catch (error) {
    console.error('Could not sync chat list:', error);
  }
  chats.sort((a, b) => b.updatedAt - a.updatedAt);
  chatHistory.innerHTML = '';
  if (!chats.length) {
    const empty = document.createElement('p');
    empty.className = 'history-empty';
    empty.textContent = 'Your conversations will appear here.';
    chatHistory.appendChild(empty);
    return;
  }

  chats.slice(0, 5).forEach(chat => {
    const button = document.createElement('button');
    button.className = 'history-item' + (chat.id === conversationId ? ' active' : '');
    button.textContent = chat.title || 'New conversation';
    button.title = chat.title || 'New conversation';
    button.addEventListener('click', () => openChat(chat.id));
    chatHistory.appendChild(button);
  });
}

function rememberChat(id, title) {
  if (!id) return;
  const chats = getChats();
  const existing = chats.find(chat => chat.id === id);
  if (existing) {
    existing.updatedAt = Date.now();
    if ((!existing.title || existing.title === 'Previous chat') && title) {
      existing.title = title.slice(0, 42);
    }
  } else {
    chats.push({id, title: (title || 'New conversation').slice(0, 42), updatedAt: Date.now()});
  }
  saveChats(chats);
  renderChatList();
}

function appendInlineMarkdown(parent, value) {
  const text = String(value || '');
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*/g;
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > cursor) parent.appendChild(document.createTextNode(text.slice(cursor, match.index)));
    const isCode = match[1] !== undefined;
    const node = document.createElement(isCode ? 'code' : (match[2] !== undefined || match[3] !== undefined ? 'strong' : 'em'));
    node.textContent = isCode ? match[1] : (match[2] ?? match[3] ?? match[4]);
    parent.appendChild(node);
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) parent.appendChild(document.createTextNode(text.slice(cursor)));
}

function cleanHeadingText(value) {
  return String(value || '').replace(/#{1,6}\s*/g, '').replace(/\*\*|__|\*|_/g, '').trim();
}

function renderAssistantMarkdown(container, markdown) {
  const lines = String(markdown || '').replace(/\r/g, '').split('\n');
  let list = null;
  let codeBlock = null;
  let codeLines = [];

  const closeList = () => { list = null; };
  const flushCode = () => {
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.textContent = codeLines.join('\n');
    pre.appendChild(code);
    container.appendChild(pre);
    codeLines = [];
    codeBlock = null;
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      closeList();
      if (codeBlock) flushCode();
      else codeBlock = true;
      continue;
    }
    if (codeBlock) { codeLines.push(line); continue; }
    if (!line.trim()) { closeList(); continue; }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    const boldLine = line.match(/^\s*\*\*(.+)\*\*\s*$/);
    const bullet = line.match(/^\s*[-*•]\s+(.+)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (heading || boldLine) {
      closeList();
      const isSubheading = heading && heading[1].length === 2;
      const h = document.createElement(isSubheading ? 'em' : 'strong');
      h.className = isSubheading ? 'answer-subheading' : 'answer-heading';
      h.textContent = cleanHeadingText(heading ? heading[2] : boldLine[1]);
      container.appendChild(h);
    } else if (bullet || numbered) {
      const type = bullet ? 'ul' : 'ol';
      if (!list || list.tagName.toLowerCase() !== type) {
        closeList();
        list = document.createElement(type);
        container.appendChild(list);
      }
      const item = document.createElement('li');
      appendInlineMarkdown(item, (bullet || numbered)[1]);
      list.appendChild(item);
    } else if (/^\s*[-*_]{3,}\s*$/.test(line)) {
      closeList();
      container.appendChild(document.createElement('hr'));
    } else {
      closeList();
      const paragraph = document.createElement('p');
      appendInlineMarkdown(paragraph, line);
      container.appendChild(paragraph);
    }
  }
  if (codeBlock) flushCode();
}

function addCopyButton(container, text) {
  const button = document.createElement('button');
  button.className = 'copy-answer';
  button.type = 'button';
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"></rect><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"></path></svg>';
  button.title = 'Copy answer';
  button.setAttribute('aria-label', 'Copy answer');
  button.addEventListener('click', async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(String(text || ''));
      } else {
        const area = document.createElement('textarea');
        area.value = String(text || '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const copied = document.execCommand('copy');
        area.remove();
        if (!copied) throw new Error('Copy failed');
      }
      button.innerHTML = '✓';
      button.title = 'Copied';
      button.setAttribute('aria-label', 'Copied');
      setTimeout(() => {
        button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"></rect><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"></path></svg>';
        button.title = 'Copy answer';
        button.setAttribute('aria-label', 'Copy answer');
      }, 1600);
    } catch (error) {
      button.textContent = '!';
      button.title = 'Could not copy';
    }
  });
  container.appendChild(button);
}

function renderBotBubble(container, text) {
  container.innerHTML = '';
  renderAssistantMarkdown(container, text);
  addCopyButton(container, text);
}

function addBubble(text, who) {
  const el = document.createElement('div');
  el.className = 'bubble ' + who;
  if (who === 'bot') renderBotBubble(el, text);
  else el.textContent = text;
  messages.appendChild(el);
  messages.scrollTop = messages.scrollHeight;
}
function showWelcome() {
  messages.innerHTML = '<div class="welcome"><div class="welcome-icon">✦</div><h2>New chat</h2><p>Hi! I\'m Shastra. What would you like to explore today?</p></div>';
}

async function openChat(id) {
  conversationId = id;
  branchId = 'main';
  lastQuestion = '';
  lastAnswer = '';
  messages.innerHTML = '<div class="loading-history">Loading conversation…</div>';
  renderChatList();
  try {
    const response = await fetch('/api/history/' + encodeURIComponent(id));
    if (!response.ok) throw new Error('History request failed');
    const data = await response.json();
    messages.innerHTML = '';
    data.messages.forEach(message => {
      addBubble(message.content, message.role === 'user' ? 'user' : 'bot');
      if (message.role === 'user') lastQuestion = message.content;
      if (message.role === 'assistant') lastAnswer = message.content;
    });
    if (!data.messages.length) showWelcome();
  } catch (error) {
    messages.innerHTML = '';
    addBubble('Could not load this conversation. Please try again.', 'bot');
    console.error('Could not load chat history:', error);
  }
}

function startNewChat() {
  conversationId = '';
  branchId = 'main';
  lastQuestion = '';
  lastAnswer = '';
  showWelcome();
  renderChatList();
  document.getElementById('message').focus();
}

async function ask(text, photo = null) {
  lastQuestion = text;
  const welcome = messages.querySelector('.welcome');
  if (welcome) welcome.remove();
  addBubble(text + (photo ? '\\n[Photo attached: ' + photo.name + ']' : ''), 'user');
  const wait = document.createElement('div');
  wait.className = 'bubble bot';
  wait.textContent = 'Thinking…';
  messages.appendChild(wait);
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        message: text,
        branchId,
        conversationId,
        imageData: photo ? await imageAsDataUrl(photo) : null,
        imageMimeType: photo ? photo.type : null
      })
    });
    if (!response.ok) throw new Error('Chat request failed');
    const data = await response.json();
    lastAnswer = data.answer || 'No answer returned.';
    conversationId = data.conversationId;
    rememberChat(conversationId, text);
    renderBotBubble(wait, lastAnswer);
  } catch (error) {
    wait.textContent = 'Could not connect to the backend or database. Please try again.';
    console.error('Chat request failed:', error);
  }
  messages.scrollTop = messages.scrollHeight;
}

const photoInput = document.getElementById('photoInput');
const cameraInput = document.getElementById('cameraInput');
const browseImageInput = document.getElementById('browseImageInput');
const attachMenu = document.getElementById('attachMenu');
const attachButton = document.getElementById('attachPhoto');
const photoPreview = document.getElementById('photoPreview');
const photoPreviewImage = document.getElementById('photoPreviewImage');
const photoFileName = document.getElementById('photoFileName');

attachButton.addEventListener('click', event => {
  event.stopPropagation();
  attachMenu.hidden = !attachMenu.hidden;
  attachButton.setAttribute('aria-expanded', String(!attachMenu.hidden));
});
attachMenu.addEventListener('click', event => {
  const option = event.target.closest('[data-photo-source]');
  if (!option) return;
  attachMenu.hidden = true;
  attachButton.setAttribute('aria-expanded', 'false');
  const source = option.dataset.photoSource;
  if (source === 'gallery') photoInput.click();
  if (source === 'camera') cameraInput.click();
  if (source === 'files') browseImageInput.click();
});
document.addEventListener('click', event => {
  if (!event.target.closest('.attach-wrap')) {
    attachMenu.hidden = true;
    attachButton.setAttribute('aria-expanded', 'false');
  }
});
function handlePhotoSelection(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    alert('Please choose an image file.');
    photoInput.value = '';
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    alert('Please choose an image smaller than 5 MB.');
    photoInput.value = '';
    return;
  }
  selectedPhoto = file;
  photoPreviewImage.src = URL.createObjectURL(file);
  photoFileName.textContent = file.name;
  photoPreview.hidden = false;
}
[photoInput, cameraInput, browseImageInput].forEach(input => {
  input.addEventListener('change', handlePhotoSelection);
});
document.getElementById('removePhoto').addEventListener('click', () => {
  selectedPhoto = null;
  photoInput.value = '';
  cameraInput.value = '';
  browseImageInput.value = '';
  photoPreviewImage.removeAttribute('src');
  photoPreview.hidden = true;
});

async function imageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read selected image.'));
    reader.readAsDataURL(file);
  });
}

document.getElementById('chatForm').addEventListener('submit', event => {
  event.preventDefault();
  const input = document.getElementById('message');
  const text = input.value.trim();
  if (text || selectedPhoto) {
    input.value = '';
    const photo = selectedPhoto;
    selectedPhoto = null;
    photoInput.value = '';
    cameraInput.value = '';
    browseImageInput.value = '';
    photoPreviewImage.removeAttribute('src');
    photoPreview.hidden = true;
    ask(text || 'Please describe this image.', photo);
  }
});

// Enter sends the message; Shift+Enter inserts a new line.
document.getElementById('message').addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    document.getElementById('chatForm').requestSubmit();
  }
});

document.querySelectorAll('.chips button').forEach(button =>
  button.addEventListener('click', () => ask(button.textContent))
);

document.getElementById('newChat').addEventListener('click', startNewChat);

document.getElementById('newBranch').addEventListener('click', () => {
  startNewChat();
  branchId = 'branch-' + Date.now();
});

document.getElementById('codingPrompt').addEventListener('click', () => {
  document.getElementById('message').value =
    'Give me a beginner Java coding exercise about arrays, with hints but not the solution first.';
  document.getElementById('message').focus();
});

document.getElementById('feedbackForm').addEventListener('submit', async event => {
  event.preventDefault();
  const payload = {
    conversationId: conversationId || null,
    rating: document.getElementById('rating').value,
    comment: document.getElementById('comment').value,
    question: lastQuestion,
    answer: lastAnswer
  };
  try {
    const response = await fetch('/api/feedback', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || data.error || 'Feedback request failed (' + response.status + ')');
    document.getElementById('feedbackStatus').textContent = data.message || 'Feedback received.';
    document.getElementById('comment').value = '';
  } catch (error) {
    document.getElementById('feedbackStatus').textContent = error.message || 'Could not save feedback.';
    console.error('Feedback request failed:', error);
  }
});

document.querySelectorAll('.password-toggle').forEach(button => {
  button.addEventListener('click', () => {
    const input = document.getElementById(button.dataset.passwordTarget);
    const showing = input.type === 'password';
    input.type = showing ? 'text' : 'password';
    button.innerHTML = showing
      ? '<svg class="eye-icon eye-closed" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"></path><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"></path><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5 0 8.5 4.5 9.5 7-.4 1-1.2 2.2-2.3 3.2"></path><path d="M6.2 6.2C3.9 7.7 2.8 10 2.5 12c1 2.5 4.5 7 9.5 7 1.1 0 2.1-.2 3-.6"></path></svg>'
      : '<svg class="eye-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
    button.setAttribute('aria-label', showing ? 'Hide password' : 'Show password');
    button.title = showing ? 'Hide password' : 'Show password';
  });
});

function showAuth() {
  currentUser = null;
  document.getElementById('appLayout').hidden = true;
  document.getElementById('authScreen').hidden = false;
  document.getElementById('loginForm').hidden = false;
  document.getElementById('signupForm').hidden = true;
  document.getElementById('authTitle').textContent = 'Welcome back';
  document.getElementById('authSubtitle').textContent = 'Log in to continue to your study companion.';
  document.getElementById('authError').textContent = '';
}

function showApp(user) {
  currentUser = user;
  document.getElementById('authScreen').hidden = true;
  document.getElementById('appLayout').hidden = false;
  document.getElementById('accountName').textContent = 'Signed in as ' + user.name;
  document.getElementById('accountEmail').textContent = user.email || '';
  renderChatList();
  startNewChat();
}

async function submitAuth(endpoint, payload) {
  const error = document.getElementById('authError');
  error.textContent = '';
  try {
    const response = await fetch('/api/auth/' + endpoint, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Authentication failed.');
    showApp(data);
  } catch (err) {
    error.textContent = err.message || 'Could not connect. Please try again.';
  }
}

document.getElementById('showSignup').addEventListener('click', () => {
  document.getElementById('loginForm').hidden = true;
  document.getElementById('signupForm').hidden = false;
  document.getElementById('authTitle').textContent = 'Create your account';
  document.getElementById('authSubtitle').textContent = 'Your chats will be saved to your account.';
  document.getElementById('authError').textContent = '';
});
document.getElementById('showLogin').addEventListener('click', () => {
  document.getElementById('loginForm').hidden = false;
  document.getElementById('signupForm').hidden = true;
  document.getElementById('authTitle').textContent = 'Welcome back';
  document.getElementById('authSubtitle').textContent = 'Log in to continue to your study companion.';
  document.getElementById('authError').textContent = '';
});
document.getElementById('loginForm').addEventListener('submit', event => {
  event.preventDefault();
  submitAuth('login', {
    email: document.getElementById('loginEmail').value,
    password: document.getElementById('loginPassword').value,
    rememberMe: document.getElementById('rememberMe').checked
  });
});
document.getElementById('signupForm').addEventListener('submit', event => {
  event.preventDefault();
  submitAuth('register', {
    name: document.getElementById('signupName').value,
    email: document.getElementById('signupEmail').value,
    password: document.getElementById('signupPassword').value
  });
});
document.getElementById('logoutButton').addEventListener('click', async () => {
  try { await fetch('/api/auth/logout', {method: 'POST'}); } catch (error) {}
  showAuth();
});

async function checkAuth() {
  try {
    const response = await fetch('/api/auth/me');
    if (!response.ok) throw new Error('Not logged in');
    const user = await response.json();
    showApp(user);
  } catch (error) {
    showAuth();
  }
}

checkAuth();
