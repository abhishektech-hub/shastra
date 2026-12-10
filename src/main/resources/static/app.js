const messages = document.getElementById('messages');
const chatHistory = document.getElementById('chatHistory');
const CHAT_LIST_KEY = 'shastraChatList';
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

function getChats() {
  try {
    const chats = JSON.parse(localStorage.getItem(CHAT_LIST_KEY) || '[]');
    return Array.isArray(chats) ? chats : [];
  } catch {
    return [];
  }
}

function saveChats(chats) {
  localStorage.setItem(CHAT_LIST_KEY, JSON.stringify(chats));
}

function renderChatList() {
  const chats = getChats().sort((a, b) => b.updatedAt - a.updatedAt);
  chatHistory.innerHTML = '';
  if (!chats.length) {
    const empty = document.createElement('p');
    empty.className = 'history-empty';
    empty.textContent = 'Your conversations will appear here.';
    chatHistory.appendChild(empty);
    return;
  }

  chats.forEach(chat => {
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

function addBubble(text, who) {
  const el = document.createElement('div');
  el.className = 'bubble ' + who;
  el.textContent = text;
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

async function ask(text) {
  lastQuestion = text;
  const welcome = messages.querySelector('.welcome');
  if (welcome) welcome.remove();
  addBubble(text, 'user');
  const wait = document.createElement('div');
  wait.className = 'bubble bot';
  wait.textContent = 'Thinking…';
  messages.appendChild(wait);
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({message: text, branchId, conversationId})
    });
    if (!response.ok) throw new Error('Chat request failed');
    const data = await response.json();
    lastAnswer = data.answer || 'No answer returned.';
    conversationId = data.conversationId;
    rememberChat(conversationId, text);
    wait.textContent = lastAnswer;
  } catch (error) {
    wait.textContent = 'Could not connect to the backend or database. Please try again.';
    console.error('Chat request failed:', error);
  }
  messages.scrollTop = messages.scrollHeight;
}

document.getElementById('chatForm').addEventListener('submit', event => {
  event.preventDefault();
  const input = document.getElementById('message');
  const text = input.value.trim();
  if (text) {
    input.value = '';
    ask(text);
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
    conversationId,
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
    if (!response.ok) throw new Error('Feedback request failed');
    const data = await response.json();
    document.getElementById('feedbackStatus').textContent = data.message || 'Feedback received.';
  } catch (error) {
    document.getElementById('feedbackStatus').textContent =
      'Could not save feedback. Check the backend and database connection.';
  }
});

// Keep the previous conversation available in the sidebar, but always open a fresh chat.
const previousConversation = localStorage.getItem('shastraConversationId');
if (previousConversation) {
  rememberChat(previousConversation, 'Previous chat');
  localStorage.removeItem('shastraConversationId');
}
renderChatList();
startNewChat();
