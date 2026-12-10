const messages = document.getElementById('messages');
let lastQuestion = '', lastAnswer = '', branchId = 'main';
let conversationId = localStorage.getItem('shastraConversationId') || '';

function addBubble(text, who) {
  const el = document.createElement('div');
  el.className = 'bubble ' + who;
  el.textContent = text;
  messages.appendChild(el);
  messages.scrollTop = messages.scrollHeight;
}

async function loadHistory() {
  if (!conversationId) return;
  try {
    const response = await fetch('/api/history/' + encodeURIComponent(conversationId));
    if (!response.ok) throw new Error('History request failed');
    const data = await response.json();
    messages.innerHTML = '';
    data.messages.forEach(message => {
      addBubble(message.content, message.role === 'user' ? 'user' : 'bot');
    });
  } catch (error) {
    console.error('Could not load chat history:', error);
  }
}

async function ask(text) {
  lastQuestion = text;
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
    localStorage.setItem('shastraConversationId', conversationId);
    wait.textContent = lastAnswer;
  } catch (error) {
    wait.textContent = 'Could not connect to the backend or database. Check the Spring Boot app and MySQL settings.';
  }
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

document.querySelectorAll('.chips button').forEach(button =>
  button.addEventListener('click', () => ask(button.textContent))
);

document.getElementById('newChat').addEventListener('click', () => {
  messages.innerHTML = '';
  conversationId = '';
  branchId = 'main';
  localStorage.removeItem('shastraConversationId');
  addBubble('New chat started. What would you like to explore?', 'bot');
});

document.getElementById('newBranch').addEventListener('click', () => {
  messages.innerHTML = '';
  conversationId = '';
  branchId = 'branch-' + Date.now();
  localStorage.removeItem('shastraConversationId');
  addBubble('A separate branch chat has started.', 'bot');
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

loadHistory();
