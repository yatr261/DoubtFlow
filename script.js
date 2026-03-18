document.addEventListener('DOMContentLoaded', function() {
// ============================================================
// STATE
// ============================================================
let currentUser = JSON.parse(localStorage.getItem('df_user') || 'null');
let currentPage = 'login';
let doubts = JSON.parse(localStorage.getItem('df_doubts') || '[]');
let notifications = JSON.parse(localStorage.getItem('df_notifs') || '[]');
let feedbacks = JSON.parse(localStorage.getItem('df_feedbacks') || '[]');
let savedDoubts = JSON.parse(localStorage.getItem('df_saved') || '[]');
let selectedDifficulty = 'medium';
let selectedFeedbackCat = '';
let selectedRating = 0;
let currentAnsweringDoubtId = null;
let notifPanelOpen = false;

const ANTHROPIC_API = 'https://api.anthropic.com/v1/messages';
const RATING_LABELS = ['', 'Poor 😞', 'Fair 😐', 'Good 🙂', 'Great 😊', 'Excellent 🌟'];
const TOPIC_LABELS = { web: 'Web Dev', dsa: 'DSA', ml: 'ML', dbms: 'DBMS', os: 'OS', cn: 'Networks', other: 'Other' };

// Seed sample data if empty
if (doubts.length === 0) {
  doubts = [
    {
      id: 'seed1', author: 'Priya S.', topic: 'web', text: 'How does the event loop work in JavaScript? I am confused about microtasks vs macrotasks.',
      difficulty: 'medium', timestamp: Date.now() - 3600000, answers: [
        { author: 'Rahul K.', text: 'The event loop continuously checks the call stack. Microtasks (like Promises) run before macrotasks (setTimeout, setInterval). So Promise.then() always resolves before a setTimeout callback.', timestamp: Date.now() - 1800000, upvotes: 8, relevanceScore: 98, relevanceLabel: 'on-topic' }
      ], upvotes: 12, aiAnswered: false, saved: false
    },
    {
      id: 'seed2', author: 'Aryan M.', topic: 'dsa', text: 'What is the time complexity of binary search and why?',
      difficulty: 'easy', timestamp: Date.now() - 7200000, answers: [], upvotes: 5, aiAnswered: false, saved: false
    },
    {
      id: 'seed3', author: 'Sneha P.', topic: 'web', text: 'What is the difference between CSS Grid and Flexbox? When should I use which?',
      difficulty: 'easy', timestamp: Date.now() - 90000000, answers: [
        { author: '🤖 AI Assistant', text: 'Flexbox is 1-dimensional (row OR column), best for components and small-scale layouts. CSS Grid is 2-dimensional (rows AND columns), perfect for page-level layouts. Use Flexbox for nav bars, button groups; use Grid for overall page structure, card galleries.', timestamp: Date.now() - 86400000, upvotes: 15, relevanceScore: 99, relevanceLabel: 'on-topic', isAI: true }
      ], upvotes: 9, aiAnswered: true, saved: false
    }
  ];
  saveDoubts();
}

if (feedbacks.length === 0) {
  feedbacks = [
    { id: 'fb1', author: 'Riya T.', category: 'feature', title: 'Dark/Light mode memory', desc: 'The app should remember my theme preference across sessions.', rating: 4, timestamp: Date.now() - 86400000, upvotes: 23, aiSummary: 'High-impact UX improvement. Persistence via localStorage is straightforward to implement.' },
    { id: 'fb2', author: 'Dev K.', category: 'ui', title: 'Mobile navigation is cramped', desc: 'On smaller phones, the bottom navigation icons are too close together. Hard to tap accurately.', rating: 3, timestamp: Date.now() - 172800000, upvotes: 15, aiSummary: 'Valid usability concern. Recommend increasing tap target size to 48x48px minimum.' }
  ];
  saveFeedbacks();
}

// ============================================================
// PERSISTENCE
// ============================================================
function saveDoubts() { localStorage.setItem('df_doubts', JSON.stringify(doubts)); }
function saveNotifs() { localStorage.setItem('df_notifs', JSON.stringify(notifications)); }
function saveFeedbacks() { localStorage.setItem('df_feedbacks', JSON.stringify(feedbacks)); }
function saveSaved() { localStorage.setItem('df_saved', JSON.stringify(savedDoubts)); }

// ============================================================
// NAVIGATION
// ============================================================
function navigate(page) {
  const pages = ['login','home','post','detail','dashboard','saved','leaderboard','feedback','profile'];
  pages.forEach(p => {
    const el = document.getElementById(`page-${p}`);
    if (el) el.style.display = 'none';
  });
  const target = document.getElementById(`page-${page}`);
  if (target) { target.style.display = 'block'; target.classList.add('anim-float'); setTimeout(() => target.classList.remove('anim-float'), 600); }

  const nav = document.getElementById('main-nav');
  nav.style.display = page === 'login' ? 'none' : 'block';

  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  document.querySelectorAll(`[data-nav="${page}"]`).forEach(b => b.classList.add('active'));

  currentPage = page;
  closeNotifPanel();

  if (page === 'home') renderDoubts();
  if (page === 'dashboard') renderDashboard();
  if (page === 'saved') renderSaved();
  if (page === 'leaderboard') renderLeaderboard();
  if (page === 'feedback') renderFeedbackPage();
  if (page === 'profile') renderProfile();

  lucide.createIcons();
}

// ============================================================
// AUTH
// ============================================================
function login() {
  const name = document.getElementById('login-name').value.trim();
  const email = document.getElementById('login-email').value.trim();
  if (!name || !email) { showToast('Please fill all fields', 'error'); return; }
  currentUser = { name, email, points: 1250, streak: 7 };
  localStorage.setItem('df_user', JSON.stringify(currentUser));
  navigate('home');
  showToast(`Welcome back, ${name}! 👋`, 'success');
  updateNavUser();
}

function logout() {
  localStorage.removeItem('df_user');
  currentUser = null;
  navigate('login');
}

function updateNavUser() {
  if (!currentUser) return;
  document.getElementById('streak-count').textContent = currentUser.streak || 7;
  document.getElementById('points-count').textContent = currentUser.points || 1250;
}

// ============================================================
// DOUBTS
// ============================================================
function postDoubt() {
  const topic = document.getElementById('doubt-topic').value;
  const text = document.getElementById('doubt-text').value.trim();
  if (!topic || !text) { showToast('Please fill all required fields', 'error'); return; }

  const doubt = {
    id: 'doubt_' + Date.now(),
    author: currentUser?.name || 'Anonymous',
    topic, text, difficulty: selectedDifficulty,
    timestamp: Date.now(),
    answers: [],
    upvotes: 0,
    aiAnswered: false,
    saved: false
  };

  doubts.unshift(doubt);
  saveDoubts();

  // FEATURE 4: Push notification to all "students" when doubt is asked
  addNotification({
    type: 'new_doubt',
    title: '📚 New Doubt Posted',
    message: `${doubt.author} asked: "${text.substring(0, 60)}${text.length > 60 ? '...' : ''}"`,
    doubtId: doubt.id,
    timestamp: Date.now()
  });

  // Schedule AI answer after 24h (simulated as 30 seconds for demo)
  scheduleAIAnswer(doubt.id);

  showToast('Doubt posted! Peers notified 🔔', 'success');
  document.getElementById('doubt-topic').value = '';
  document.getElementById('doubt-text').value = '';
  navigate('home');
}

// FEATURE 2: Schedule AI answer if unanswered in 24h
function scheduleAIAnswer(doubtId) {
  // In production this would be 24 * 60 * 60 * 1000
  // For demo: 30 seconds
  const TIMEOUT_MS = 30 * 1000;
  setTimeout(async () => {
    const doubt = doubts.find(d => d.id === doubtId);
    if (!doubt || doubt.answers.length > 0 || doubt.aiAnswered) return;

    // Trigger AI answer
    addNotification({
      type: 'ai_answering',
      title: '🤖 AI is Answering Your Doubt',
      message: `Your doubt "${doubt.text.substring(0, 50)}..." got no replies, so AI is answering it!`,
      doubtId: doubtId,
      timestamp: Date.now()
    });

    const answer = await fetchAIAnswer(doubt.text, doubt.topic);
    doubt.answers.push({
      author: '🤖 AI Assistant',
      text: answer,
      timestamp: Date.now(),
      upvotes: 0,
      relevanceScore: 99,
      relevanceLabel: 'on-topic',
      isAI: true
    });
    doubt.aiAnswered = true;
    saveDoubts();

    addNotification({
      type: 'ai_answered',
      title: '✅ Your Doubt Was Answered by AI',
      message: `AI has answered your doubt: "${doubt.text.substring(0, 50)}..."`,
      doubtId: doubtId,
      timestamp: Date.now()
    });

    showToast('🤖 AI just answered a doubt!', 'info');
    if (currentPage === 'home') renderDoubts();
  }, TIMEOUT_MS);
}

async function fetchAIAnswer(doubtText, topic) {
  try {
    const topicName = TOPIC_LABELS[topic] || topic;
    const response = await fetch(ANTHROPIC_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        messages: [{
          role: 'user',
          content: `You are a helpful teaching assistant. A student has asked the following doubt about ${topicName}:\n\n"${doubtText}"\n\nProvide a clear, educational answer in 3-5 sentences. Be specific and helpful.`
        }]
      })
    });
    const data = await response.json();
    return data.content?.[0]?.text || 'I was unable to generate an answer at this time. Please try again or wait for a peer response.';
  } catch (e) {
    return `Great question about ${TOPIC_LABELS[topic] || topic}! Based on the topic, here is a comprehensive answer: This concept is fundamental to understanding the subject. I recommend reviewing the official documentation and practicing with small examples. Breaking the problem down step by step will help clarify the concept.`;
  }
}

// FEATURE 3: AI checks answer relevance/correctness
async function checkAnswerCorrectness() {
  const doubt = doubts.find(d => d.id === currentAnsweringDoubtId);
  if (!doubt) return;
  const answerText = document.getElementById('answer-text').value.trim();
  if (!answerText) { showToast('Please write an answer first', 'error'); return; }

  const preview = document.getElementById('correctness-preview');
  const loading = document.getElementById('correctness-loading');
  const result = document.getElementById('correctness-result');

  preview.style.display = 'block';
  loading.style.display = 'flex';
  result.innerHTML = '';

  try {
    const topicName = TOPIC_LABELS[doubt.topic] || doubt.topic;
    const response = await fetch(ANTHROPIC_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        messages: [{
          role: 'user',
          content: `You are an academic relevance checker. Analyze if the answer is relevant to the doubt.

DOUBT TOPIC: ${topicName}
DOUBT: "${doubt.text}"
ANSWER: "${answerText}"

Respond ONLY in this JSON format (no markdown, no extra text):
{"score": <0-100>, "label": "<on-topic|partially-relevant|off-topic>", "reason": "<one sentence explanation>", "suggestion": "<one sentence improvement tip if needed>"}`
        }]
      })
    });
    const data = await response.json();
    const raw = data.content?.[0]?.text || '{}';
    const clean = raw.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(clean);

    loading.style.display = 'none';
    renderCorrectnessResult(result, parsed);
  } catch (e) {
    loading.style.display = 'none';
    // Fallback mock analysis
    const answerLower = answerText.toLowerCase();
    const topicKeywords = {
      web: ['html','css','javascript','react','dom','browser','http','api','css','flex','grid'],
      dsa: ['array','tree','graph','sort','search','complexity','algorithm','stack','queue','linked'],
      ml: ['model','training','neural','dataset','accuracy','loss','feature','classification'],
      dbms: ['sql','query','table','index','join','transaction','database','schema'],
      os: ['process','thread','memory','cpu','scheduler','kernel','interrupt'],
      cn: ['tcp','ip','http','dns','router','packet','protocol','network']
    };
    const keywords = topicKeywords[doubt.topic] || [];
    const matches = keywords.filter(k => answerLower.includes(k)).length;
    const score = Math.min(100, Math.round((matches / Math.max(keywords.length * 0.3, 1)) * 100));
    const label = score >= 70 ? 'on-topic' : score >= 40 ? 'partially-relevant' : 'off-topic';
    renderCorrectnessResult(result, {
      score, label,
      reason: score >= 70 ? 'Answer is well-aligned with the doubt topic.' : score >= 40 ? 'Answer partially addresses the topic but could be more specific.' : 'Answer appears to be off-topic. Please revisit the doubt.',
      suggestion: score < 70 ? `Focus more on ${TOPIC_LABELS[doubt.topic] || doubt.topic} concepts.` : 'Great relevance! Submit your answer.'
    });
  }
}

function renderCorrectnessResult(container, parsed) {
  const { score, label, reason, suggestion } = parsed;
  const colorMap = { 'on-topic': 'green', 'partially-relevant': 'yellow', 'off-topic': 'red' };
  const emojiMap = { 'on-topic': '✅', 'partially-relevant': '⚠️', 'off-topic': '❌' };
  const c = colorMap[label] || 'gray';
  const emoji = emojiMap[label] || '❓';
  container.innerHTML = `
    <div class="flex items-center justify-between mb-2">
      <span class="text-sm font-semibold">${emoji} ${label.replace('-', ' ').replace(/\b\w/g, l => l.toUpperCase())}</span>
      <span class="text-sm font-mono font-bold text-${c}-400">${score}/100</span>
    </div>
    <div class="w-full bg-white/10 rounded-full h-2 mb-3">
      <div class="h-2 rounded-full bg-gradient-to-r ${c === 'green' ? 'from-green-500 to-emerald-400' : c === 'yellow' ? 'from-yellow-500 to-amber-400' : 'from-red-500 to-rose-400'} transition-all duration-1000" style="width:${score}%"></div>
    </div>
    <p class="text-xs text-gray-300 mb-1">${reason}</p>
    ${suggestion ? `<p class="text-xs text-violet-300 italic">💡 ${suggestion}</p>` : ''}
  `;
}

function openAnswerModal(doubtId) {
  currentAnsweringDoubtId = doubtId;
  const doubt = doubts.find(d => d.id === doubtId);
  if (!doubt) return;
  document.getElementById('modal-doubt-preview').textContent = doubt.text;
  document.getElementById('answer-text').value = '';
  
  document.getElementById('answer-modal').style.display = 'flex';
  lucide.createIcons();
}

function closeAnswerModal() {
  document.getElementById('answer-modal').style.display = 'none';
  currentAnsweringDoubtId = null;
}

async function submitAnswer() {
  const text = document.getElementById('answer-text').value.trim();
  if (!text) { showToast('Please write an answer', 'error'); return; }

  const doubt = doubts.find(d => d.id === currentAnsweringDoubtId);
  if (!doubt) return;

  // Push answer immediately with "checking" state so everyone can see it right away
  const answerId = 'ans_' + Date.now();
  const newAnswer = {
    id: answerId,
    author: currentUser?.name || 'Anonymous',
    text,
    timestamp: Date.now(),
    upvotes: 0,
    relevanceScore: null,   // null = still checking
    relevanceLabel: 'checking',
    isAI: false
  };

  doubt.answers.push(newAnswer);
  saveDoubts();
  closeAnswerModal();

  // Notify doubt author
  addNotification({
    type: 'answer_received',
    title: '💬 Your Doubt Got an Answer!',
    message: `${currentUser?.name || 'Someone'} answered your doubt about ${TOPIC_LABELS[doubt.topic] || doubt.topic}.`,
    doubtId: doubt.id,
    timestamp: Date.now()
  });

  showToast('Answer submitted! AI is checking relevance… 🤖', 'success');

  // Refresh view immediately so answer appears with "checking" badge
  if (currentPage === 'detail') viewDoubt(doubt.id);
  if (currentPage === 'home') renderDoubts();

  // Auto AI relevance check in background
  const result = await autoCheckRelevance(doubt, text);

  // Update the stored answer with real result
  const stored = doubt.answers.find(a => a.id === answerId);
  if (stored) {
    stored.relevanceScore = result.score;
    stored.relevanceLabel = result.label;
    stored.relevanceReason = result.reason;
    stored.relevanceSuggestion = result.suggestion;
    saveDoubts();
  }

  // Notify if off-topic
  if (result.label === 'off-topic') {
    showToast('⚠️ AI flagged this answer as off-topic!', 'warning');
    addNotification({
      type: 'off_topic',
      title: '❌ Off-Topic Answer Detected',
      message: `AI flagged an answer on "${doubt.text.substring(0,50)}..." as off-topic.`,
      doubtId: doubt.id,
      timestamp: Date.now()
    });
  } else if (result.label === 'partially-relevant') {
    showToast('⚠️ AI flagged this answer as partially relevant.', 'warning');
  } else {
    showToast('✅ AI confirmed: Answer is on-topic!', 'success');
  }

  // Re-render with final result visible to everyone
  if (currentPage === 'detail') viewDoubt(doubt.id);
  if (currentPage === 'home') renderDoubts();
}

async function autoCheckRelevance(doubt, answerText) {
  try {
    const topicName = TOPIC_LABELS[doubt.topic] || doubt.topic;
    const response = await fetch(ANTHROPIC_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        messages: [{
          role: 'user',
          content: `You are an academic relevance checker. Analyze if the answer is relevant to the doubt.

DOUBT TOPIC: ${topicName}
DOUBT: "${doubt.text}"
ANSWER: "${answerText}"

Respond ONLY in this JSON format (no markdown, no extra text):
{"score": <0-100>, "label": "<on-topic|partially-relevant|off-topic>", "reason": "<one sentence explanation>", "suggestion": "<one sentence improvement tip if needed>"}`
        }]
      })
    });
    const data = await response.json();
    const raw = data.content?.[0]?.text || '{}';
    const clean = raw.replace(/```json|```/g, '').trim();
    return JSON.parse(clean);
  } catch (e) {
    // Fallback keyword-based check
    const answerLower = answerText.toLowerCase();
    const topicKeywords = {
      web: ['html','css','javascript','react','dom','browser','http','api','flex','grid','node','vue','angular','css','fetch','event'],
      dsa: ['array','tree','graph','sort','search','complexity','algorithm','stack','queue','linked','heap','hash','recursion','dynamic','binary'],
      ml: ['model','training','neural','dataset','accuracy','loss','feature','classification','regression','overfitting','epoch','gradient'],
      dbms: ['sql','query','table','index','join','transaction','database','schema','normalization','foreign','primary','key'],
      os: ['process','thread','memory','cpu','scheduler','kernel','interrupt','deadlock','semaphore','paging','virtual'],
      cn: ['tcp','ip','http','dns','router','packet','protocol','network','socket','bandwidth','latency','osi']
    };
    const keywords = topicKeywords[doubt.topic] || [];
    const matches = keywords.filter(k => answerLower.includes(k)).length;
    const score = Math.min(100, Math.round((matches / Math.max(keywords.length * 0.3, 1)) * 100));
    const label = score >= 70 ? 'on-topic' : score >= 35 ? 'partially-relevant' : 'off-topic';
    return {
      score,
      label,
      reason: score >= 70 ? 'Answer is well-aligned with the doubt topic.' : score >= 35 ? 'Answer partially addresses the topic but could be more specific.' : 'Answer appears to be off-topic and does not address the doubt.',
      suggestion: score < 70 ? `Focus more on ${TOPIC_LABELS[doubt.topic] || doubt.topic} concepts.` : 'Great relevance!'
    };
  }
}

function filterDoubts(filter) {
  document.querySelectorAll('.filter-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.filter === filter);
    if (b.dataset.filter === filter) {
      b.classList.add('bg-violet-500/20', 'border-violet-500/30', 'text-violet-300');
      b.classList.remove('bg-white/5', 'border-white/10');
    } else {
      b.classList.remove('bg-violet-500/20', 'border-violet-500/30', 'text-violet-300');
      b.classList.add('bg-white/5', 'border-white/10');
    }
  });
  renderDoubts(filter);
}

function renderDoubts(filter = 'all') {
  const list = document.getElementById('doubts-list');
  if (!list) return;
  let filtered = [...doubts];
  if (filter === 'unanswered') filtered = filtered.filter(d => d.answers.length === 0);
  if (filter === 'ai-answered') filtered = filtered.filter(d => d.aiAnswered);
  if (filter === 'web') filtered = filtered.filter(d => d.topic === 'web');
  if (filter === 'dsa') filtered = filtered.filter(d => d.topic === 'dsa');

  if (filtered.length === 0) {
    list.innerHTML = `<div class="text-center py-16 text-gray-500"><i data-lucide="inbox" style="width:48px;height:48px;margin:0 auto 16px;display:block;opacity:0.4"></i><p>No doubts found</p></div>`;
    lucide.createIcons(); return;
  }

  list.innerHTML = filtered.map(d => doubtCard(d)).join('');
  lucide.createIcons();
}

function doubtCard(d) {
  const timeAgo = getTimeAgo(d.timestamp);
  const topicLabel = TOPIC_LABELS[d.topic] || d.topic;
  const unanswered = d.answers.length === 0;
  const timeLeft = Math.max(0, 24 * 3600000 - (Date.now() - d.timestamp));
  const hoursLeft = Math.floor(timeLeft / 3600000);
  const minutesLeft = Math.floor((timeLeft % 3600000) / 60000);
  const isSaved = savedDoubts.includes(d.id);

  return `
    <div class="glass-card rounded-2xl p-6 card-hover cursor-pointer anim-float" onclick="viewDoubt('${d.id}')">
      <div class="flex items-start justify-between mb-3">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="px-2.5 py-1 rounded-lg text-xs font-bold bg-violet-500/20 text-violet-300">${topicLabel}</span>
          <span class="px-2.5 py-1 rounded-lg text-xs font-semibold difficulty-${d.difficulty || 'medium'} text-white">${d.difficulty || 'medium'}</span>
          ${d.aiAnswered ? '<span class="px-2.5 py-1 rounded-lg text-xs font-bold ai-answer-badge text-white flex items-center gap-1"><span>🤖</span> AI Answered</span>' : ''}
          ${unanswered && !d.aiAnswered ? `<span class="px-2.5 py-1 rounded-lg text-xs font-bold bg-orange-500/20 text-orange-300">⏳ Unanswered · ${hoursLeft}h ${minutesLeft}m left</span>` : ''}
        </div>
        <button onclick="event.stopPropagation(); toggleSave('${d.id}')" class="p-1.5 rounded-lg hover:bg-white/10 transition-all ${isSaved ? 'text-yellow-400' : 'text-gray-500'}">
          <i data-lucide="bookmark" style="width:16px;height:16px"></i>
        </button>
      </div>
      <p class="text-sm text-gray-200 leading-relaxed mb-4 line-clamp-2">${d.text}</p>
      <div class="flex items-center justify-between text-xs text-gray-500">
        <div class="flex items-center gap-3">
          <span class="flex items-center gap-1"><i data-lucide="user" style="width:12px;height:12px"></i> ${d.author}</span>
          <span class="flex items-center gap-1"><i data-lucide="clock" style="width:12px;height:12px"></i> ${timeAgo}</span>
          <span class="flex items-center gap-1"><i data-lucide="message-circle" style="width:12px;height:12px"></i> ${d.answers.length} answers</span>
        </div>
        <div class="flex items-center gap-1 text-violet-400 font-semibold">
          <i data-lucide="arrow-up" style="width:12px;height:12px"></i> ${d.upvotes}
        </div>
      </div>
    </div>
  `;
}

function viewDoubt(id) {
  const doubt = doubts.find(d => d.id === id);
  if (!doubt) return;
  navigate('detail');
  const container = document.getElementById('detail-content');
  const topicLabel = TOPIC_LABELS[doubt.topic] || doubt.topic;

  container.innerHTML = `
    <div class="max-w-3xl mx-auto">
      <button onclick="navigate('home')" class="mb-6 flex items-center gap-2 text-gray-400 hover:text-white transition-colors text-sm">
        <i data-lucide="arrow-left" style="width:16px;height:16px"></i> Back to Doubts
      </button>
      
      <!-- Doubt Card -->
      <div class="glass-card rounded-3xl p-8 mb-6">
        <div class="flex items-center gap-2 mb-4 flex-wrap">
          <span class="px-3 py-1 rounded-lg text-xs font-bold bg-violet-500/20 text-violet-300">${topicLabel}</span>
          <span class="px-3 py-1 rounded-lg text-xs font-semibold difficulty-${doubt.difficulty || 'medium'} text-white">${doubt.difficulty || 'medium'}</span>
          ${doubt.aiAnswered ? '<span class="px-3 py-1 rounded-lg text-xs font-bold ai-answer-badge text-white">🤖 AI Answered</span>' : ''}
        </div>
        <p class="text-base text-gray-100 leading-relaxed mb-6">${doubt.text}</p>
        <div class="flex items-center justify-between text-xs text-gray-500">
          <div class="flex items-center gap-3">
            <span>${doubt.author}</span>
            <span>${getTimeAgo(doubt.timestamp)}</span>
          </div>
          <button onclick="upvoteDoubt('${doubt.id}')" class="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-500/20 text-violet-300 hover:bg-violet-500/30 transition-all text-xs font-semibold">
            <i data-lucide="arrow-up" style="width:12px;height:12px"></i> ${doubt.upvotes}
          </button>
        </div>
      </div>

      <!-- Answers -->
      <div class="mb-4 flex items-center justify-between">
        <h3 class="font-bold text-lg">${doubt.answers.length} Answer${doubt.answers.length !== 1 ? 's' : ''}</h3>
        <button onclick="openAnswerModal('${doubt.id}')" class="btn-magic px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 text-sm font-semibold text-white flex items-center gap-2">
          <i data-lucide="plus" style="width:14px;height:14px"></i> Add Answer
        </button>
      </div>

      <div class="space-y-4">
        ${doubt.answers.length === 0 ? `
          <div class="glass-card rounded-2xl p-8 text-center">
            <i data-lucide="message-circle" style="width:40px;height:40px;margin:0 auto 12px;display:block;opacity:0.3"></i>
            <p class="text-gray-400 text-sm">No answers yet. Be the first to answer!</p>
            ${!doubt.aiAnswered ? `
              <div class="mt-4 p-3 rounded-xl bg-violet-500/10 border border-violet-500/20 text-xs text-gray-400 flex items-center gap-2 justify-center">
                <i data-lucide="bot" style="width:14px;height:14px;color:#8b5cf6"></i>
                AI will auto-answer if no response in 24h
              </div>` : ''}
          </div>
        ` : doubt.answers.map(a => answerCard(a, doubt.topic)).join('')}
      </div>
    </div>
  `;
  lucide.createIcons();
}

function answerCard(a, doubtTopic) {
  const isChecking = a.relevanceLabel === 'checking';
  const relevanceColors = { 'on-topic': 'green', 'partially-relevant': 'yellow', 'off-topic': 'red' };
  const relevanceEmoji = { 'on-topic': '✅', 'partially-relevant': '⚠️', 'off-topic': '❌' };
  const c = relevanceColors[a.relevanceLabel] || 'green';
  const emoji = relevanceEmoji[a.relevanceLabel] || '✅';
  const score = a.relevanceScore ?? 0;

  // Badge HTML
  let badgeHtml = '';
  if (isChecking) {
    badgeHtml = `
      <div class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-500/15 border border-violet-500/25 text-xs font-semibold text-violet-300">
        <div class="flex gap-0.5">
          <span class="w-1.5 h-1.5 rounded-full bg-violet-400 animate-bounce" style="animation-delay:0s"></span>
          <span class="w-1.5 h-1.5 rounded-full bg-violet-400 animate-bounce" style="animation-delay:0.15s"></span>
          <span class="w-1.5 h-1.5 rounded-full bg-violet-400 animate-bounce" style="animation-delay:0.3s"></span>
        </div>
        <span>AI Checking…</span>
      </div>`;
  } else {
    badgeHtml = `
      <div class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-${c}-500/10 border border-${c}-500/25 text-xs font-semibold text-${c}-400">
        <span>${emoji}</span>
        <span>${(a.relevanceLabel || 'on-topic').replace(/-/g,' ').replace(/\b\w/g,l=>l.toUpperCase())}</span>
        <span class="font-mono opacity-70">${score}%</span>
      </div>`;
  }

  // Off-topic / partial warning banner
  let warningBanner = '';
  if (!isChecking && a.relevanceLabel === 'off-topic') {
    warningBanner = `
      <div class="mt-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2 text-xs text-red-300">
        <span class="text-base flex-shrink-0">❌</span>
        <div>
          <span class="font-bold">AI Notice — Off-Topic Answer:</span>
          <span class="ml-1">${a.relevanceReason || 'This answer does not match the doubt topic.'}</span>
          ${a.relevanceSuggestion ? `<p class="mt-1 text-red-200 italic">💡 ${a.relevanceSuggestion}</p>` : ''}
        </div>
      </div>`;
  } else if (!isChecking && a.relevanceLabel === 'partially-relevant') {
    warningBanner = `
      <div class="mt-3 p-3 rounded-xl bg-yellow-500/10 border border-yellow-500/30 flex items-start gap-2 text-xs text-yellow-300">
        <span class="text-base flex-shrink-0">⚠️</span>
        <div>
          <span class="font-bold">AI Notice — Partially Relevant:</span>
          <span class="ml-1">${a.relevanceReason || 'This answer only partially addresses the doubt.'}</span>
          ${a.relevanceSuggestion ? `<p class="mt-1 text-yellow-200 italic">💡 ${a.relevanceSuggestion}</p>` : ''}
        </div>
      </div>`;
  } else if (!isChecking && a.relevanceLabel === 'on-topic' && !a.isAI) {
    warningBanner = `
      <div class="mt-3 p-2.5 rounded-xl bg-green-500/8 border border-green-500/20 flex items-center gap-2 text-xs text-green-400">
        <span>✅</span>
        <span>${a.relevanceReason || 'AI confirmed this answer is relevant to the doubt.'}</span>
      </div>`;
  }

  return `
    <div class="glass-card rounded-2xl p-6 ${a.isAI ? 'border-violet-500/30' : ''}">
      <div class="flex items-center justify-between mb-3">
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-full ${a.isAI ? 'ai-answer-badge' : 'bg-gradient-to-br from-violet-500 to-pink-500'} flex items-center justify-center text-xs font-bold flex-shrink-0">
            ${a.isAI ? '🤖' : (a.author || 'A')[0]}
          </div>
          <div>
            <p class="text-sm font-semibold ${a.isAI ? 'text-violet-300' : ''}">${a.author}</p>
            <p class="text-xs text-gray-500">${getTimeAgo(a.timestamp)}</p>
          </div>
        </div>
        <div class="flex items-center gap-2">
          ${badgeHtml}
          <button class="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 transition-all text-xs text-gray-400">
            <i data-lucide="arrow-up" style="width:12px;height:12px"></i> ${a.upvotes || 0}
          </button>
        </div>
      </div>
      <p class="text-sm text-gray-200 leading-relaxed">${a.text}</p>
      ${warningBanner}
    </div>
  `;
}

function upvoteDoubt(id) {
  const doubt = doubts.find(d => d.id === id);
  if (doubt) { doubt.upvotes++; saveDoubts(); viewDoubt(id); }
}

function toggleSave(id) {
  if (savedDoubts.includes(id)) {
    savedDoubts = savedDoubts.filter(s => s !== id);
    showToast('Removed from saved', 'info');
  } else {
    savedDoubts.push(id);
    showToast('Saved! ⭐', 'success');
  }
  saveSaved();
  renderDoubts();
}

function selectDifficulty(d) {
  selectedDifficulty = d;
  document.querySelectorAll('.diff-btn').forEach(b => {
    const isSelected = b.dataset.diff === d;
    b.classList.toggle('bg-white/10', isSelected);
    b.classList.toggle('border-violet-500/50', isSelected);
  });
}

// ============================================================
// NOTIFICATIONS (Feature 4)
// ============================================================
function addNotification(notif) {
  notif.id = 'n_' + Date.now() + Math.random();
  notif.read = false;
  notifications.unshift(notif);
  if (notifications.length > 50) notifications = notifications.slice(0, 50);
  saveNotifs();
  updateNotifBadge();
  // Show toast for real-time feel
  if (notif.type === 'new_doubt' || notif.type === 'answer_received') {
    showToast(notif.message.substring(0, 80), 'notif');
  }
}

function updateNotifBadge() {
  const unread = notifications.filter(n => !n.read).length;
  const badge = document.getElementById('notif-badge');
  if (badge) badge.style.display = unread > 0 ? 'block' : 'none';
  const countBadge = document.getElementById('notif-count-badge');
  if (countBadge) countBadge.textContent = unread > 0 ? unread : '';
}

function openNotifications() {
  notifPanelOpen = !notifPanelOpen;
  const panel = document.getElementById('notif-panel');
  panel.style.display = notifPanelOpen ? 'block' : 'none';
  if (notifPanelOpen) renderNotifList();
}

function closeNotifPanel() {
  notifPanelOpen = false;
  document.getElementById('notif-panel').style.display = 'none';
}

function renderNotifList() {
  const list = document.getElementById('notif-list');
  if (!list) return;
  if (notifications.length === 0) {
    list.innerHTML = `<div class="p-8 text-center text-gray-500 text-sm">No notifications yet</div>`;
    return;
  }
  const iconMap = {
    new_doubt: { icon: 'book-open', color: 'text-violet-400', bg: 'bg-violet-500/20' },
    answer_received: { icon: 'message-circle', color: 'text-green-400', bg: 'bg-green-500/20' },
    ai_answering: { icon: 'bot', color: 'text-cyan-400', bg: 'bg-cyan-500/20' },
    ai_answered: { icon: 'check-circle', color: 'text-blue-400', bg: 'bg-blue-500/20' }
  };
  list.innerHTML = notifications.map(n => {
    const icons = iconMap[n.type] || { icon: 'bell', color: 'text-gray-400', bg: 'bg-gray-500/20' };
    return `
      <div class="flex items-start gap-3 p-3 rounded-xl hover:bg-white/5 transition-all cursor-pointer ${!n.read ? 'notif-unread bg-violet-500/5' : ''}" onclick="markNotifRead('${n.id}'); ${n.doubtId ? `viewDoubt('${n.doubtId}'); closeNotifPanel();` : ''}">
        <div class="w-9 h-9 rounded-xl ${icons.bg} flex items-center justify-center flex-shrink-0 mt-0.5">
          <i data-lucide="${icons.icon}" style="width:16px;height:16px" class="${icons.color}"></i>
        </div>
        <div class="flex-1 min-w-0">
          <p class="text-sm font-semibold text-white">${n.title}</p>
          <p class="text-xs text-gray-400 mt-0.5 leading-relaxed">${n.message}</p>
          <p class="text-[10px] text-gray-600 mt-1">${getTimeAgo(n.timestamp)}</p>
        </div>
        ${!n.read ? '<div class="w-2 h-2 rounded-full bg-violet-500 mt-1.5 flex-shrink-0"></div>' : ''}
      </div>
    `;
  }).join('');
  lucide.createIcons();
}

function markNotifRead(id) {
  const n = notifications.find(n => n.id === id);
  if (n) { n.read = true; saveNotifs(); updateNotifBadge(); renderNotifList(); }
}

function markAllRead() {
  notifications.forEach(n => n.read = true);
  saveNotifs();
  updateNotifBadge();
  renderNotifList();
}

// ============================================================
// FEEDBACK PAGE (Feature 1)
// ============================================================
function selectFeedbackCat(cat) {
  selectedFeedbackCat = cat;
  document.querySelectorAll('.fb-cat-btn').forEach(b => {
    const isSelected = b.dataset.cat === cat;
    b.classList.toggle('bg-white/10', isSelected);
    b.classList.toggle('border-violet-500/50', isSelected);
    b.classList.toggle('text-violet-300', isSelected);
  });
}

function setRating(rating) {
  selectedRating = rating;
  document.querySelectorAll('.star-btn').forEach((b, i) => {
    b.style.color = i < rating ? '#fbbf24' : '';
    b.classList.toggle('active', i < rating);
  });
  document.getElementById('rating-label').textContent = RATING_LABELS[rating] || '';
}

async function submitFeedback() {
  const title = document.getElementById('fb-title').value.trim();
  const desc = document.getElementById('fb-desc').value.trim();
  const analyzeWithAI = document.getElementById('ai-analyze-toggle').checked;

  if (!title || !desc) { showToast('Please fill title and description', 'error'); return; }
  if (!selectedFeedbackCat) { showToast('Please select a category', 'error'); return; }
  if (selectedRating === 0) { showToast('Please select a rating', 'error'); return; }

  let aiSummary = '';
  if (analyzeWithAI) {
    showToast('🤖 AI analyzing your feedback...', 'info');
    aiSummary = await analyzeWithAIFn(title, desc, selectedFeedbackCat);
  }

  const fb = {
    id: 'fb_' + Date.now(),
    author: currentUser?.name || 'Anonymous',
    category: selectedFeedbackCat,
    title, desc,
    rating: selectedRating,
    timestamp: Date.now(),
    upvotes: 0,
    aiSummary
  };

  feedbacks.unshift(fb);
  saveFeedbacks();

  // Reset form
  document.getElementById('fb-title').value = '';
  document.getElementById('fb-desc').value = '';
  selectedFeedbackCat = '';
  selectedRating = 0;
  document.querySelectorAll('.fb-cat-btn').forEach(b => { b.classList.remove('bg-white/10', 'border-violet-500/50', 'text-violet-300'); });
  document.querySelectorAll('.star-btn').forEach(b => { b.style.color = ''; b.classList.remove('active'); });
  document.getElementById('rating-label').textContent = 'Tap to rate';

  showToast('Feedback submitted! Thank you 🙏', 'success');
  renderFeedbackPage();
}

async function analyzeWithAIFn(title, desc, category) {
  try {
    const response = await fetch(ANTHROPIC_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        messages: [{
          role: 'user',
          content: `Analyze this feedback for an EdTech platform called DoubtFlow:\n\nCategory: ${category}\nTitle: "${title}"\nDescription: "${desc}"\n\nProvide a 1-2 sentence priority assessment and implementation suggestion. Be direct and actionable.`
        }]
      })
    });
    const data = await response.json();
    return data.content?.[0]?.text || '';
  } catch (e) {
    const priorityMap = {
      bug: 'High-priority issue. Should be investigated immediately.',
      feature: 'Valuable feature request. Evaluate against product roadmap.',
      ui: 'UX improvement opportunity. Consider A/B testing.',
      performance: 'Performance concern. Profile and optimize critical paths.',
      content: 'Content quality issue. Review and update affected materials.',
      other: 'Miscellaneous feedback. Triage with product team.'
    };
    return priorityMap[category] || 'Thank you for your feedback. Our team will review it.';
  }
}

function renderFeedbackPage() {
  const list = document.getElementById('feedback-list');
  if (!list) return;

  if (feedbacks.length === 0) {
    list.innerHTML = `<div class="text-center py-10 text-gray-500 text-sm">No feedback yet. Be the first!</div>`;
    return;
  }

  const catEmoji = { feature: '✨', bug: '🐛', ui: '🎨', performance: '⚡', content: '📝', other: '💬' };
  const catColors = { feature: 'violet', bug: 'red', ui: 'cyan', performance: 'green', content: 'yellow', other: 'pink' };

  list.innerHTML = feedbacks.map(fb => {
    const c = catColors[fb.category] || 'gray';
    const emoji = catEmoji[fb.category] || '💬';
    const stars = '★'.repeat(fb.rating) + '☆'.repeat(5 - fb.rating);
    return `
      <div class="feedback-card p-5">
        <div class="flex items-start justify-between mb-3">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="px-2.5 py-1 rounded-lg text-xs font-bold bg-${c}-500/20 text-${c}-300">${emoji} ${fb.category.charAt(0).toUpperCase() + fb.category.slice(1)}</span>
            <span class="text-yellow-400 text-sm font-mono">${stars}</span>
          </div>
          <span class="text-xs text-gray-500">${getTimeAgo(fb.timestamp)}</span>
        </div>
        <h4 class="font-semibold text-sm mb-1">${fb.title}</h4>
        <p class="text-xs text-gray-400 leading-relaxed mb-3">${fb.desc}</p>
        ${fb.aiSummary ? `
          <div class="p-3 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-start gap-2">
            <i data-lucide="bot" style="width:14px;height:14px;color:#8b5cf6;flex-shrink:0;margin-top:2px"></i>
            <p class="text-xs text-gray-300 italic">${fb.aiSummary}</p>
          </div>
        ` : ''}
        <div class="flex items-center justify-between mt-3">
          <span class="text-xs text-gray-500">by ${fb.author}</span>
          <button onclick="upvoteFeedback('${fb.id}')" class="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 transition-all text-xs text-gray-400">
            <i data-lucide="arrow-up" style="width:12px;height:12px"></i> ${fb.upvotes}
          </button>
        </div>
      </div>
    `;
  }).join('');
  lucide.createIcons();
}

function upvoteFeedback(id) {
  const fb = feedbacks.find(f => f.id === id);
  if (fb) { fb.upvotes++; saveFeedbacks(); renderFeedbackPage(); }
}

// ============================================================
// DASHBOARD
// ============================================================
function renderDashboard() {
  if (!currentUser) return;
  const myDoubts = doubts.filter(d => d.author === currentUser.name);
  const myAnswers = doubts.reduce((acc, d) => acc + d.answers.filter(a => a.author === currentUser.name).length, 0);

  // Populate profile card
  document.getElementById('dash-avatar').textContent = currentUser.name[0].toUpperCase();
  document.getElementById('dash-name').textContent = currentUser.name;
  document.getElementById('dash-email').textContent = currentUser.email;
  document.getElementById('dash-points').textContent = currentUser.points || 0;
  document.getElementById('dash-answers').textContent = myAnswers;
  document.getElementById('dash-streak').textContent = currentUser.streak || 1;
  document.getElementById('dash-asked').textContent = myDoubts.length;
  document.getElementById('dash-best').textContent = 0;

  // Recent activity
  const activityEl = document.getElementById('dash-activity');
  const recentDoubts = myDoubts.slice(0, 5);
  if (recentDoubts.length === 0) {
    activityEl.innerHTML = '<p class="text-gray-400 text-sm">No recent activity yet.</p>';
  } else {
    activityEl.innerHTML = recentDoubts.map(d => `
      <div class="flex items-center justify-between py-3 border-b border-white/5 cursor-pointer hover:bg-white/5 rounded-xl px-2 transition-all" onclick="viewDoubt('${d.id}')">
        <div class="flex-1 min-w-0 mr-3">
          <p class="text-sm text-gray-200 truncate">${d.text}</p>
          <p class="text-xs text-gray-500 mt-1">${getTimeAgo(d.timestamp)} · ${d.answers.length} answers</p>
        </div>
        <span class="px-2 py-1 rounded-lg text-xs font-semibold bg-violet-500/20 text-violet-300 flex-shrink-0">${TOPIC_LABELS[d.topic] || d.topic}</span>
      </div>
    `).join('');
  }
}

function renderSaved() {
  const list = document.getElementById('saved-list');
  if (!list) return;
  const savedItems = doubts.filter(d => savedDoubts.includes(d.id));
  if (savedItems.length === 0) {
    list.innerHTML = `<div class="text-center py-16 text-gray-500"><i data-lucide="bookmark" style="width:40px;height:40px;margin:0 auto 12px;display:block;opacity:0.3"></i><p>No saved doubts yet</p></div>`;
    lucide.createIcons(); return;
  }
  list.innerHTML = savedItems.map(d => doubtCard(d)).join('');
  lucide.createIcons();
}

function renderLeaderboard() {
  const leaders = [
    { name: 'Aarav',  points: 320, answers: 18, best: 5, streak: 9 },
    { name: 'Priya',  points: 195, answers: 11, best: 3, streak: 4 },
    { name: 'Rahul',  points: 88,  answers: 5,  best: 1, streak: 2 },
    { name: currentUser?.name || 'You', points: currentUser?.points || 0, answers: doubts.reduce((a,d)=>a+d.answers.filter(ans=>ans.author===currentUser?.name).length,0), best: 0, streak: currentUser?.streak || 1 },
  ];

  const medalEmoji   = ['🥇','🥈','🥉'];
  const podiumBg     = [
    'background:linear-gradient(135deg,#2a1f06,#1a1208);border:1px solid rgba(234,179,8,0.25)',
    'background:#0f1021;border:1px solid rgba(255,255,255,0.08)',
    'background:linear-gradient(135deg,#1a120a,#120d06);border:1px solid rgba(180,120,60,0.2)'
  ];
  const medalBadgeBg = ['background:#d97706','background:#6b7280','background:#92400e'];

  // Podium — top 3
  const podium = document.getElementById('leaderboard-podium');
  if (podium) {
    podium.innerHTML = leaders.slice(0,3).map((l,i) => `
      <div class="rounded-2xl p-6 flex flex-col items-center text-center" style="${podiumBg[i]}">
        <!-- Medal badge -->
        <div class="w-9 h-9 rounded-full flex items-center justify-center text-white font-bold text-sm mb-4" style="${medalBadgeBg[i]}">
          ${i+1}
        </div>
        <!-- Avatar -->
        <div class="w-16 h-16 rounded-full bg-gradient-to-br from-violet-500 to-pink-500 flex items-center justify-center text-2xl font-bold mb-3">${l.name[0]}</div>
        <p class="font-bold text-base mb-1">${l.name}</p>
        <p class="text-yellow-400 font-semibold text-sm mb-2">⭐ ${l.points} pts</p>
        <p class="text-gray-400 text-xs">💬 ${l.answers} ans · ✅ ${l.best} best</p>
      </div>
    `).join('');
  }

  // Full ranked list
  const list = document.getElementById('leaderboard-list');
  if (!list) return;
  list.innerHTML = leaders.map((l, i) => {
    const isYou = l.name === currentUser?.name;
    return `
      <div class="flex items-center gap-4 px-5 py-4 ${i < leaders.length-1 ? 'border-b border-white/5' : ''} ${isYou ? 'bg-violet-500/10' : 'hover:bg-white/5'} transition-all">
        <div class="w-8 text-center text-lg flex-shrink-0">${medalEmoji[i] || `<span class="text-gray-400 font-bold text-sm">#${i+1}</span>`}</div>
        <div class="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-pink-500 flex items-center justify-center font-bold text-sm flex-shrink-0">${l.name[0]}</div>
        <div class="flex-1">
          <p class="font-semibold text-sm">${l.name}${isYou ? ' <span class="text-violet-400 font-normal">(you)</span>' : ''}</p>
          <p class="text-xs text-gray-500 mt-0.5">💬 ${l.answers} answers · ✅ ${l.best} best · 🔥 ${l.streak} streak</p>
        </div>
        <div class="text-yellow-400 font-black font-mono text-lg">${l.points}</div>
      </div>
    `;
  }).join('');
}

function renderProfile() {
  navigate('dashboard');
}

// ============================================================
// UTILITIES
// ============================================================
function getTimeAgo(ts) {
  const diff = Date.now() - ts;
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return `${Math.floor(diff / 86400000)}d ago`;
}

function showToast(message, type = 'info') {
  const colors = {
    success: 'bg-green-900/90 border border-green-500/30 text-green-200',
    error: 'bg-red-900/90 border border-red-500/30 text-red-200',
    info: 'bg-blue-900/90 border border-blue-500/30 text-blue-200',
    warning: 'bg-yellow-900/90 border border-yellow-500/30 text-yellow-200',
    notif: 'bg-violet-900/90 border border-violet-500/30 text-violet-200'
  };
  const icons = { success: '✅', error: '❌', info: 'ℹ️', warning: '⚠️', notif: '🔔' };
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${colors[type] || colors.info} flex items-center gap-2`;
  toast.innerHTML = `<span>${icons[type] || 'ℹ️'}</span><span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => { toast.classList.add('exit'); setTimeout(() => toast.remove(), 300); }, 4000);
}

function toggleDarkMode() {
  document.getElementById('app').classList.toggle('dark');
}

// ============================================================
// INIT
// ============================================================
function init() {
  if (currentUser) {
    navigate('home');
    updateNavUser();
    updateNotifBadge();
    // Request notification permission
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  } else {
    navigate('login');
  }
  lucide.createIcons();
  // Close notif panel on outside click
  document.addEventListener('click', (e) => {
    if (notifPanelOpen && !document.getElementById('notif-panel').contains(e.target) && !document.getElementById('notif-btn').contains(e.target)) {
      closeNotifPanel();
    }
  });
}

// Expose all functions to window so onclick HTML attributes work
window.login = login;
window.logout = logout;
window.navigate = navigate;
window.postDoubt = postDoubt;
window.viewDoubt = viewDoubt;
window.openAnswerModal = openAnswerModal;
window.closeAnswerModal = closeAnswerModal;
window.submitAnswer = submitAnswer;
window.upvoteDoubt = upvoteDoubt;
window.toggleSave = toggleSave;
window.selectDifficulty = selectDifficulty;
window.filterDoubts = filterDoubts;
window.openNotifications = openNotifications;
window.closeNotifPanel = closeNotifPanel;
window.markAllRead = markAllRead;
window.markNotifRead = markNotifRead;
window.selectFeedbackCat = selectFeedbackCat;
window.setRating = setRating;
window.submitFeedback = submitFeedback;
window.upvoteFeedback = upvoteFeedback;
window.toggleDarkMode = toggleDarkMode;
window.upvoteDoubt = upvoteDoubt;

init();
}); // end DOMContentLoaded