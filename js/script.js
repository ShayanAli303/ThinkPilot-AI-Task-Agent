/* ThinkPilot - AI Task Agent by Shainat Solutions
   Real task-executing agent. 100% client-side, vanilla JS, no network calls.
   Tools: extractive summariser, keyword extractor, email drafter,
   checklist generator, Shainat Q&A (verified facts only). */
'use strict';

/* ============ Pure tools (also testable in Node) ============ */

var STOPWORDS = new Set(('a,an,the,and,or,but,if,then,else,when,at,by,for,with,about,against,between,into,through,during,before,after,above,below,to,from,up,down,in,out,on,off,over,under,again,further,once,here,there,all,any,both,each,few,more,most,other,some,such,no,nor,not,only,own,same,so,than,too,very,can,will,just,should,now,i,me,my,we,our,you,your,he,him,his,she,her,it,its,they,them,their,this,that,these,those,am,is,are,was,were,be,been,being,have,has,had,having,do,does,did,doing,would,could,shall,may,might,must,as,of,also,one,two,get,make,makes,made,like,well,many,much,every,without,within,across,among,via,use,used,using,uses').split(','));

function splitSentences(text) {
  var cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  var matches = cleaned.match(/[^.!?]+[.!?]+["')\]]*|\S[^.!?]*$/g);
  if (!matches) return [cleaned];
  return matches.map(function (s) { return s.trim(); }).filter(function (s) { return s.length > 0; });
}

function tokenizeWords(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter(function (w) { return w.length > 0; });
}

function summarizeText(text) {
  var sentences = splitSentences(text);
  var words = tokenizeWords(text);
  var freq = {};
  words.forEach(function (w) { if (!STOPWORDS.has(w) && w.length > 2) freq[w] = (freq[w] || 0) + 1; });
  var scored = sentences.map(function (sentence, idx) {
    var sw = tokenizeWords(sentence).filter(function (w) { return !STOPWORDS.has(w) && w.length > 2; });
    var sum = sw.reduce(function (acc, w) { return acc + (freq[w] || 0); }, 0);
    var score = sw.length ? sum / Math.sqrt(sw.length) : 0;
    return { sentence: sentence, index: idx, score: score };
  });
  if (sentences.length < 3) {
    var best = scored.slice().sort(function (a, b) { return b.score - a.score; })[0] || null;
    return { sentences: sentences, scored: scored, isShort: true, keySentence: best ? best.sentence : (sentences[0] || ''), summarySentences: [], keyPoints: [], wordCount: words.length };
  }
  var take = sentences.length >= 5 ? 3 : 2;
  var top = scored.slice().sort(function (a, b) { return b.score - a.score; }).slice(0, take);
  var summarySentences = top.slice().sort(function (a, b) { return a.index - b.index; }).map(function (s) { return s.sentence; });
  var ranked = scored.slice().sort(function (a, b) { return b.score - a.score; });
  var keyPoints = ranked.slice(0, 4).map(function (s) {
    var p = s.sentence.replace(/\s+/g, ' ').trim();
    if (p.length > 120) p = p.slice(0, 117).trim() + '…';
    return p;
  });
  return { sentences: sentences, scored: scored, isShort: false, keySentence: '', summarySentences: summarySentences, keyPoints: keyPoints, wordCount: words.length };
}

function extractKeywords(text, limit) {
  limit = limit || 10;
  var tokens = tokenizeWords(text);
  var content = tokens.filter(function (w) { return !STOPWORDS.has(w) && w.length > 2; });
  var uni = {};
  content.forEach(function (w) { uni[w] = (uni[w] || 0) + 1; });
  var bi = {};
  for (var i = 0; i < tokens.length - 1; i++) {
    var a = tokens[i], b = tokens[i + 1];
    if (STOPWORDS.has(a) || STOPWORDS.has(b) || a.length < 3 || b.length < 3) continue;
    var phrase = a + ' ' + b;
    bi[phrase] = (bi[phrase] || 0) + 1;
  }
  var items = Object.keys(uni).map(function (k) { return { term: k, count: uni[k], type: 'word' }; });
  Object.keys(bi).forEach(function (k) { if (bi[k] >= 2) items.push({ term: k, count: bi[k], type: 'phrase' }); });
  items.sort(function (x, y) { return y.count - x.count || y.term.length - x.term.length || (x.term < y.term ? -1 : 1); });
  // Prefer keeping strong phrases, then fill with words; avoid a word fully duplicating a kept phrase's both parts
  var picked = [], usedWords = new Set();
  items.forEach(function (it) {
    if (picked.length >= limit) return;
    if (it.type === 'phrase') { picked.push(it); it.term.split(' ').forEach(function (w) { usedWords.add(w); }); }
  });
  items.forEach(function (it) {
    if (picked.length >= limit) return;
    if (it.type === 'word' && !picked.some(function (p) { return p.term === it.term; })) picked.push(it);
  });
  picked.sort(function (x, y) { return y.count - x.count || (x.term < y.term ? -1 : 1); });
  return picked.slice(0, Math.max(8, Math.min(12, limit === 10 ? 10 : limit)));
}

function detectEmailPurpose(lower) {
  if (/(follow[\s-]?up|pending|remind|reminder|invoice|payment|overdue|chase)/.test(lower)) return 'follow-up';
  if (/(meeting|schedule|call|discuss|appointment|meet\b)/.test(lower)) return 'meeting';
  if (/(thank|thanks|appreciat)/.test(lower)) return 'thank-you';
  if (/(quote|quotation|price|pricing|estimate|cost)/.test(lower)) return 'quotation';
  if (/(sorry|apolog|delay)/.test(lower)) return 'apology';
  return 'generic';
}

function extractRecipientName(instruction) {
  var m = String(instruction || '').match(/\bto\s+([A-Za-z]+(?:\s+[A-Z][a-z]+)?)/);
  if (!m) return null;
  var name = m[1].trim();
  var blocked = ['follow','write','send','draft','ask','request','inquire','enquire','confirm','check','discuss','schedule','thank','apologize','apologise','remind','inform','update','get','give','the','a','an','my','our','your','his','her','their'];
  if (blocked.indexOf(name.split(' ')[0].toLowerCase()) !== -1) return null;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function extractTopic(instruction, purpose) {
  var s = String(instruction || '').trim().replace(/[.!?]+$/, '');
  s = s.replace(/^please\s+/i, '');
  s = s.replace(/^(write|draft|compose|create|send)\s+(an?\s+)?(e-?mail|mail|letter)\s*/i, '');
  var about = s.match(/\b(?:about|regarding|concerning)\s+(.+)$/i);
  if (about) return about[1].trim();
  if (purpose === 'thank-you') {
    var tf = s.match(/\bfor\s+(.+)$/i); if (tf) return tf[1].trim().replace(/^(her|his|their)\s+/i, 'your ');
    return 'your support';
  }
  if (purpose === 'quotation') {
    var qf = s.match(/\bfor\s+(.+)$/i); if (qf) return qf[1].trim();
    var qr = s.replace(/^(request|ask for|get)\s+(a\s+)?(quotation|quote|pricing|estimate)\s*/i, '').trim(); if (qr && qr.toLowerCase() !== s.toLowerCase()) return qr;
    return 'the requested work';
  }
  if (purpose === 'meeting') {
    var md = s.match(/\b(?:discuss|about)\s+(.+)$/i); if (md) return md[1].trim();
    var mr = s.replace(/^(request|schedule|arrange|set up|book)\s+(a\s+)?(meeting|call|appointment)\s*/i, '').replace(/^(to|with)\s+\S+\s*/i, '').trim(); if (mr) return mr;
    return 'our upcoming project';
  }
  if (purpose === 'follow-up') {
    var cleaned = s.replace(/^follow[\s-]?up\s+(to|with)\s+[A-Za-z]+(\s+[A-Za-z]+)?\s*/i, '').trim();
    if (cleaned) return cleaned;
    return 'the pending matter';
  }
  if (purpose === 'apology') {
    var af = s.match(/\bfor\s+(.+)$/i); if (af) return af[1].trim();
    var ar = s.replace(/^(apologise|apologize|sorry)\s*(for\s*)?/i, '').trim(); if (ar) return ar;
    return 'the recent delay';
  }
  var generic = s.replace(/^(follow[\s-]?up|request|ask)\s+/i, '').replace(/^(to|with)\s+[A-Za-z]+\s+/i, '').trim();
  return generic || s;
}
function cleanInstructionCore(instruction) {
  var purpose = detectEmailPurpose(String(instruction || '').toLowerCase());
  var topic = extractTopic(instruction, purpose);
  return topic.charAt(0).toUpperCase() + topic.slice(1);
}

function draftEmail(instruction, tone) {
  tone = tone || 'Professional';
  var lower = String(instruction || '').toLowerCase();
  var purpose = detectEmailPurpose(lower);
  var name = extractRecipientName(instruction);
  var greeting = name ? 'Dear ' + name + ',' : 'Dear Sir/Madam,';
  var topic = extractTopic(instruction, purpose);
  var core = topic.charAt(0).toUpperCase() + topic.slice(1);
  var coreLower = topic.charAt(0).toLowerCase() + topic.slice(1).replace(/[.!?]+$/, '');
  var subjects = {
    'follow-up': 'Follow-Up: ' + core,
    'meeting': 'Meeting Request: ' + core,
    'thank-you': 'Thank You',
    'quotation': 'Quotation Request: ' + core,
    'apology': 'Our Apologies: ' + core,
    'generic': core
  };
  var subject = subjects[purpose] || core;
  if (subject.length > 90) subject = subject.slice(0, 87).trim() + '…';
  var openers = {
    Professional: 'I hope you are well.',
    Friendly: 'Hope you are doing well!',
    Formal: 'I hope this message finds you well.'
  };
  var bodies = {
    'follow-up': {
      Professional: ['I am writing to follow up regarding ' + coreLower + '.', 'I would be grateful if you could share an update at your earliest convenience, as it will help us plan the next steps.', 'Thank you for your time, and I look forward to your reply.'],
      Friendly: ['Just a quick, friendly follow-up about ' + coreLower + '.', 'Whenever you get a moment, an update would be really helpful so we can keep everything moving.', 'Thanks a lot - looking forward to hearing from you!'],
      Formal: ['I am writing to respectfully follow up regarding ' + coreLower + '.', 'May I kindly request an update at your earliest convenience, so that we may proceed accordingly.', 'Thank you for your attention to this matter. I look forward to your response.']
    },
    'meeting': {
      Professional: ['I would like to request a meeting to discuss ' + coreLower + '.', 'Please let me know a time that suits you, and I will make myself available accordingly.', 'I look forward to speaking with you.'],
      Friendly: ['I would love to set up a quick meeting about ' + coreLower + '.', 'Just let me know a time that works for you and I will fit around your schedule.', 'Looking forward to chatting soon!'],
      Formal: ['I am writing to formally request a meeting to discuss ' + coreLower + '.', 'Kindly advise a suitable date and time, and I shall confirm my availability promptly.', 'I look forward to the opportunity to discuss this with you.']
    },
    'thank-you': {
      Professional: ['Thank you sincerely for ' + coreLower + '.', 'Your support is genuinely appreciated, and it has made a real difference.', 'I look forward to working with you again.'],
      Friendly: ['Thank you so much for ' + coreLower + '!', 'I really appreciate it - it truly means a lot.', 'Hope we get to work together again soon!'],
      Formal: ['I wish to express my sincere gratitude for ' + coreLower + '.', 'Your assistance is greatly appreciated and is held in the highest regard.', 'I remain grateful and look forward to future cooperation.']
    },
    'quotation': {
      Professional: ['I am writing to request a quotation regarding ' + coreLower + '.', 'Could you please share your pricing, timeline and any relevant terms at your convenience?', 'Thank you - I look forward to your response so we can move forward.'],
      Friendly: ['Could you please share a quotation for ' + coreLower + '?', 'If you could include pricing and how long it would take, that would be perfect.', 'Thanks in advance - looking forward to your reply!'],
      Formal: ['I am writing to formally request a quotation regarding ' + coreLower + '.', 'Kindly include detailed pricing, delivery timelines and applicable terms in your response.', 'Thank you for your time. I look forward to receiving your quotation.']
    },
    'apology': {
      Professional: ['Please accept my sincere apologies regarding ' + coreLower + '.', 'I understand the inconvenience this may have caused, and I am taking steps to ensure it does not happen again.', 'Thank you for your understanding, and I appreciate your patience.'],
      Friendly: ['I am really sorry about ' + coreLower + '.', 'I completely understand the inconvenience, and I am working to make sure it does not happen again.', 'Thanks so much for bearing with me - I appreciate it.'],
      Formal: ['Please accept my formal apologies regarding ' + coreLower + '.', 'I fully understand the inconvenience caused and sincerely regret it; corrective steps are being taken.', 'Thank you for your understanding in this matter.']
    },
    'generic': {
      Professional: ['I am writing regarding ' + coreLower + '.', 'Please let me know if you need any further information from my side, and I will be happy to provide it.', 'Thank you for your time, and I look forward to your reply.'],
      Friendly: ['I am writing about ' + coreLower + '.', 'If you need anything else from me, just let me know - happy to help!', 'Thanks, and looking forward to hearing from you!'],
      Formal: ['I am writing regarding ' + coreLower + '.', 'Should you require any additional information, please do not hesitate to contact me.', 'Thank you for your attention. I look forward to your response.']
    }
  };
  var toneKey = (tone === 'Friendly' || tone === 'Formal') ? tone : 'Professional';
  var bodyLines = bodies[purpose][toneKey];
  var body = greeting + '\n\n' + openers[toneKey] + ' ' + bodyLines.join(' ') + '\n\nBest regards,\nShainat Solutions';
  var fullText = 'Subject: ' + subject + '\n\n' + body;
  return { subject: subject, greeting: greeting, body: body, fullText: fullText, purpose: purpose, recipient: name, tone: toneKey };
}

function generateChecklist(goal) {
  var raw = String(goal || '').trim();
  var parts = raw.split(/\s*,\s*|\s+and\s+/i).map(function (s) { return s.trim(); }).filter(function (s) { return s.length > 2; });
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  if (parts.length >= 3) {
    var steps = parts.slice(0, 6).map(function (p) { return cap(p.replace(/[.!?]+$/, '')); });
    if (steps.length < 5) { steps.push('Review progress and fix anything missing'); steps.push('Share / launch and collect feedback'); }
    return steps.slice(0, 7);
  }
  var keywords = tokenizeWords(raw).filter(function (w) { return !STOPWORDS.has(w) && w.length > 2; }).slice(0, 4).join(' ');
  var topic = keywords || 'your goal';
  var subject = raw.replace(/[.!?]+$/, '');
  return [
    'Research & plan: define the goal, audience and timeline for ' + subject,
    'Set up essentials: prepare accounts, tools and materials for ' + topic,
    'Create content / materials: build the first drafts for ' + topic,
    'Launch: publish / start ' + subject + ' and check everything works',
    'Promote: share it with your audience and invite feedback on ' + topic,
    'Review & improve: measure results, fix gaps and plan the next iteration'
  ];
}

var SHAINAT_FACTS = {
  services: ['Business Websites & Landing Pages', 'E-Commerce Stores', 'WhatsApp Chatbots', 'Business Automation', 'AI Agents', 'Graphic Designing'],
  email: 'shayan.ali.dev11@gmail.com',
  whatsapp: 'via the contact section at shainat-solutions.netlify.app',
  instagram: '@shainat_solutions',
  process: 'Discover → Demo → Build → Launch & Support',
  founder: 'Shayan Ali, full-stack developer and BS Software Engineering student at SSUET Karachi'
};

function getFaqAnswer(question) {
  var q = String(question || '').toLowerCase();
  if (/(price|pricing|cost|how much|charge|fee|rate)/.test(q)) {
    return 'Pricing depends on the project scope - what is being built, its features and timeline - so Shainat Solutions does not quote a fixed price without understanding the project.\n\nFor an accurate quote, please message on WhatsApp at ' + SHAINAT_FACTS.whatsapp + ' with a short description of what you need.';
  }
  if (/(certif|qualification|credential|course|training)/.test(q)) {
    return 'Shainat Solutions holds 5 certifications:\n• ' + SHAINAT_FACTS.certifications.join('\n• ') + '\n\nThese cover web development, front-end libraries, agile project management and freelancing.';
  }
  if (/(contact|whatsapp|email|instagram|phone|reach|number)/.test(q)) {
    return 'You can contact Shainat Solutions here:\n• Email: ' + SHAINAT_FACTS.email + '\n• WhatsApp: ' + SHAINAT_FACTS.whatsapp + '\n• Instagram: ' + SHAINAT_FACTS.instagram + '\n\nWhatsApp is usually the fastest way to get a reply.';
  }
  if (/(process|how (does|do) (it|you) work|how it works|steps|demo|timeline)/.test(q)) {
    return 'The Shainat Solutions process is: ' + SHAINAT_FACTS.process + '.\n\nIn practice: they first discover what your business needs, then show you a working demo before building, then build the full solution, and finally launch it with ongoing support.';
  }
  if (/(who|founder|owner|run|behind|shayan)/.test(q)) {
    return 'Shainat Solutions is run by its founder, ' + SHAINAT_FACTS.founder + '.\n\nYou can reach the team at ' + SHAINAT_FACTS.email + ' or on WhatsApp at ' + SHAINAT_FACTS.whatsapp + '.';
  }
  if (/(service|offer|build|website|chatbot|automation|agent|landing|e-?commerce|store|graphic|design|what can)/.test(q)) {
    return 'Shainat Solutions is a digital agency. It builds:\n• ' + SHAINAT_FACTS.services.join('\n• ') + '\n\nProcess: ' + SHAINAT_FACTS.process + ' - they show a working demo before building.\n\nTo start, message on WhatsApp: ' + SHAINAT_FACTS.whatsapp + ' or email ' + SHAINAT_FACTS.email + '.';
  }
  return 'Shainat Solutions is a digital agency offering: ' + SHAINAT_FACTS.services.join(', ') + '.\n\nProcess: ' + SHAINAT_FACTS.process + '. Contact: ' + SHAINAT_FACTS.email + ' · WhatsApp ' + SHAINAT_FACTS.whatsapp + ' · Instagram ' + SHAINAT_FACTS.instagram + '.\n\nAsk me about services, contact details, the process, certifications or pricing and I will answer from those facts.';
}

function detectIntent(text) {
  var raw = String(text || '');
  var lower = raw.toLowerCase();
  var words = raw.trim().split(/\s+/).filter(Boolean).length;
  if (/(keyword|key words|key phrases|extract.*topic|main topics)/.test(lower)) return 'keywords';
  if (/(summar|summary|shorten|tldr|tl;dr)/.test(lower)) return 'summarize';
  if (/(checklist|task list|to-?do list|steps to|plan for|planning)/.test(lower)) return 'checklist';
  if (/(e-?mail|draft|write to|letter to)/.test(lower)) return 'email';
  // A long pasted text wins over generic nouns (website/whatsapp/automation) that may appear inside it.
  // Short, question-like inputs about Shainat still route to FAQ below.
  if (words >= 55 || raw.length >= 340) return 'longtext';
  if (/(shainat|service|offer|website|chatbot|automation|landing|e-?commerce|graphic|contact|whatsapp|instagram|price|pricing|cost|certif|process|founder|who (runs|is|owns))/.test(lower)) return 'faq';
  if (/(checklist|task)/.test(lower)) return 'checklist';
  return 'unknown';
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { splitSentences: splitSentences, summarizeText: summarizeText, extractKeywords: extractKeywords, draftEmail: draftEmail, generateChecklist: generateChecklist, getFaqAnswer: getFaqAnswer, detectIntent: detectIntent, SHAINAT_FACTS: SHAINAT_FACTS };
}

/* ============ Browser UI ============ */
if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () {
    var messagesEl = document.getElementById('messages');
    var chipsEl = document.getElementById('chips');
    var form = document.getElementById('chatForm');
    var input = document.getElementById('chatInput');
    var state = 'idle'; // idle | awaiting_summary | awaiting_keywords | awaiting_email_instruction | awaiting_email_tone | awaiting_checklist | awaiting_faq
    var pendingEmail = null;
    var isExecuting = false;

    var observer = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('visible'); observer.unobserve(e.target); } });
    }, { threshold: 0.08 }) : null;
    document.querySelectorAll('.reveal').forEach(function (el) { if (observer) observer.observe(el); else el.classList.add('visible'); });

    function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function scrollBottom() { requestAnimationFrame(function () { messagesEl.scrollTop = messagesEl.scrollHeight; }); }
    function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

    function addUserMessage(text) {
      var row = el('div', 'msg-row user');
      var bubble = el('div', 'bubble'); bubble.textContent = text; // textContent = escaped by design
      row.appendChild(bubble); messagesEl.appendChild(row); scrollBottom();
    }
    function addAgentRow() {
      var row = el('div', 'msg-row agent');
      row.appendChild(el('div', 'msg-avatar', 'S'));
      var bubble = el('div', 'bubble'); row.appendChild(bubble);
      messagesEl.appendChild(row); scrollBottom();
      return bubble;
    }
    function showTyping() {
      var row = el('div', 'typing-row'); row.id = 'typingRow';
      row.appendChild(el('div', 'msg-avatar', 'S'));
      var b = el('div', 'typing-bubble'); b.appendChild(el('span')); b.appendChild(el('span')); b.appendChild(el('span'));
      row.appendChild(b); messagesEl.appendChild(row); scrollBottom(); return row;
    }
    function hideTyping() { var t = document.getElementById('typingRow'); if (t) t.remove(); }

    // Typing effect: reveal in chunks, fast, click skips
    function typeText(bubble, text) {
      return new Promise(function (resolve) {
        var i = 0, done = false, chunk = 14;
        bubble.textContent = '';
        function finish() { if (done) return; done = true; bubble.textContent = text; bubble.removeEventListener('click', finish); scrollBottom(); resolve(); }
        bubble.addEventListener('click', finish);
        (function step() {
          if (done) return;
          i = Math.min(text.length, i + chunk);
          bubble.textContent = text.slice(0, i); scrollBottom();
          if (i < text.length) setTimeout(step, 14); else finish();
        })();
      });
    }
    async function agentSay(text) {
      var t = showTyping(); await wait(420); hideTyping();
      var bubble = addAgentRow(); await typeText(bubble, text); scrollBottom();
    }

    /* ----- chips ----- */
    var MAIN_CHIPS = [
      { label: '📝 Summarize a text', action: 'summarize' },
      { label: '🔑 Extract keywords', action: 'keywords' },
      { label: '✉️ Draft an email', action: 'email' },
      { label: '✅ Build a task checklist', action: 'checklist' },
      { label: '💬 Ask about Shainat Solutions', action: 'faq' }
    ];
    function clearChips() { chipsEl.innerHTML = ''; }
    function showMainChips() {
      clearChips();
      MAIN_CHIPS.forEach(function (c) {
        var b = el('button', 'chip', c.label); b.type = 'button';
        b.addEventListener('click', function () { onChip(c.action); });
        chipsEl.appendChild(b);
      });
    }
    function showToneChips() {
      clearChips();
      ['Professional', 'Friendly', 'Formal'].forEach(function (tone) {
        var b = el('button', 'chip tone', tone); b.type = 'button';
        b.addEventListener('click', function () { if (pendingEmail) { addUserMessage(tone); runEmailPlan(pendingEmail, tone); } });
        chipsEl.appendChild(b);
      });
    }
    async function onChip(action) {
      if (isExecuting) return;
      clearChips();
      if (action === 'summarize') { addUserMessage('Summarize a text'); state = 'awaiting_summary'; await agentSay('Sure - paste any text below: a paragraph, an article, meeting notes, anything. I will split it into sentences, score them by word frequency, and return a summary with key points.'); input.focus(); }
      else if (action === 'keywords') { addUserMessage('Extract keywords'); state = 'awaiting_keywords'; await agentSay('Paste the text you want keywords from, and I will tokenise it, remove common stopwords, count words and phrases, and return the top keywords with counts.'); input.focus(); }
      else if (action === 'email') { addUserMessage('Draft an email'); state = 'awaiting_email_instruction'; await agentSay('Tell me in one line what the email should do. For example: “follow up with a client about the pending invoice” or “request a meeting to Ahmed to discuss the new website”. If you include “to <Name>”, I will address it to them.'); input.focus(); }
      else if (action === 'checklist') { addUserMessage('Build a task checklist'); state = 'awaiting_checklist'; await agentSay('What is your goal? For example: “launch my bakery’s Instagram page”. I will break it into 5-7 tickable steps.'); input.focus(); }
      else if (action === 'faq') { addUserMessage('Ask about Shainat Solutions'); state = 'awaiting_faq'; await agentSay('Ask me anything about Shainat Solutions - services, contact details, how the process works, certifications, or pricing. I answer only from verified Shainat facts. Or just type your question now.'); showMainChips(); input.focus(); }
    }

    /* ----- plan + trace executor ----- */
    async function executePlan(title, steps, ctx) {
      isExecuting = true; clearChips();
      // Plan card
      var planRow = el('div', 'msg-row agent'); planRow.appendChild(el('div', 'msg-avatar', 'S'));
      var planCard = el('div', 'plan-card');
      planCard.appendChild(el('div', 'plan-head', '🧭 Plan - ' + title));
      var ol = el('ol', 'plan-list');
      steps.forEach(function (s) { ol.appendChild(el('li', null, s.label)); });
      planCard.appendChild(ol); planRow.appendChild(planCard); messagesEl.appendChild(planRow); scrollBottom();
      await wait(650);
      // Trace card
      var traceRow = el('div', 'msg-row agent'); traceRow.appendChild(el('div', 'msg-avatar', 'S'));
      var traceCard = el('div', 'trace-card');
      traceCard.appendChild(el('div', 'trace-head', '⚙️ Execution trace'));
      var list = el('div', 'trace-list');
      var stepEls = steps.map(function (s) {
        var rowEl = el('div', 'trace-step pending');
        var icon = el('div', 'trace-icon', '·');
        var main = el('div', 'trace-main');
        main.appendChild(el('div', 'trace-name', s.label));
        var note = el('div', 'trace-note', 'Waiting…'); main.appendChild(note);
        rowEl.appendChild(icon); rowEl.appendChild(main); list.appendChild(rowEl);
        return { rowEl: rowEl, icon: icon, note: note };
      });
      traceCard.appendChild(list); traceRow.appendChild(traceCard); messagesEl.appendChild(traceRow); scrollBottom();
      // Execute sequentially - each run() does the real work for that step
      for (var idx = 0; idx < steps.length; idx++) {
        var ui = stepEls[idx];
        ui.rowEl.classList.remove('pending'); ui.rowEl.classList.add('running');
        ui.icon.innerHTML = ''; ui.icon.appendChild(el('div', 'spinner'));
        ui.note.textContent = 'Running…'; scrollBottom();
        await wait(400 + Math.floor(Math.random() * 300)); // 400-700ms per step
        var noteText = '';
        try { noteText = steps[idx].run ? (steps[idx].run(ctx) || 'Done.') : 'Done.'; } catch (e) { noteText = 'Step hit a problem, continuing with what I have.'; }
        ui.rowEl.classList.remove('running'); ui.rowEl.classList.add('done');
        ui.icon.textContent = '✓'; ui.note.textContent = noteText; scrollBottom();
        await wait(180);
      }
      isExecuting = false;
    }

    async function askWhatNext() { await wait(250); await agentSay('Done. What next? Pick a tool below, paste a new text, or type a fresh task.'); showMainChips(); state = 'idle'; }

    /* ----- tool runners ----- */
    async function runSummarizePlan(text) {
      var ctx = {};
      await executePlan('Summarise text', [
        { label: 'Split text into sentences', run: function (c) { c.result = summarizeText(text); c.part = { sentences: c.result.sentences }; return 'Found ' + c.result.sentences.length + ' sentence' + (c.result.sentences.length === 1 ? '' : 's') + ' · ' + c.result.wordCount + ' words.'; } },
        { label: 'Score sentences by word frequency (stopwords removed)', run: function (c) { var top = c.result.scored.slice().sort(function (a, b) { return b.score - a.score; })[0]; return top ? 'Top-scoring sentence identified (score ' + top.score.toFixed(1) + '). Frequencies counted on your text only.' : 'No scorable sentences found.'; } },
        { label: 'Select top sentences & build key points', run: function (c) { return c.result.isShort ? 'Text is already short - selecting its key sentence instead of forcing a summary.' : 'Selected ' + c.result.summarySentences.length + ' summary sentences · ' + c.result.keyPoints.length + ' key points.'; } }
      ], ctx);
      var bubble = addAgentRow(); bubble.classList.add('result-card');
      var r = ctx.result;
      if (!r || r.sentences.length === 0) { bubble.textContent = 'I could not find any readable sentences in that text. Please paste a paragraph with at least a sentence or two and try again.'; }
      else if (r.isShort) {
        bubble.appendChild(el('div', 'section-label', 'Already concise'));
        var p = el('p', null, 'That text is already short (' + r.sentences.length + ' sentence' + (r.sentences.length === 1 ? '' : 's') + '), so a shorter summary would lose meaning. Here is its key sentence:'); bubble.appendChild(p);
        var q = el('p'); var strong = el('strong', null, r.keySentence); q.appendChild(strong); bubble.appendChild(q);
      } else {
        bubble.appendChild(el('div', 'section-label', 'Summary'));
        r.summarySentences.forEach(function (s) { bubble.appendChild(el('p', null, s)); });
        bubble.appendChild(el('div', 'section-label', 'Key points'));
        var ul = el('ul'); r.keyPoints.forEach(function (pt) { ul.appendChild(el('li', null, pt)); }); bubble.appendChild(ul);
      }
      scrollBottom(); await askWhatNext();
    }

    async function runKeywordsPlan(text) {
      var ctx = {};
      await executePlan('Extract keywords', [
        { label: 'Tokenise & clean the text', run: function (c) { c.tokens = tokenizeWords(text); c.kws = null; return 'Processed ' + c.tokens.length + ' tokens after lower-casing and removing punctuation.'; } },
        { label: 'Remove stopwords & count words + phrases', run: function (c) { c.kws = extractKeywords(text, 10); return 'Counted single words and two-word phrases (phrases need 2+ occurrences).'; } },
        { label: 'Rank the top keywords', run: function (c) { return c.kws.length ? 'Top keyword: “' + c.kws[0].term + '” ×' + c.kws[0].count + ' · returning ' + c.kws.length + ' keywords.' : 'No strong keywords found in that text.'; } }
      ], ctx);
      var bubble = addAgentRow(); bubble.classList.add('result-card');
      if (!ctx.kws || ctx.kws.length === 0) { bubble.textContent = 'I could not extract meaningful keywords from that - it may be too short or made only of common words. Try a fuller paragraph.'; }
      else {
        bubble.appendChild(el('div', 'section-label', 'Top keywords'));
        bubble.appendChild(el('p', null, 'From your text, counted on-device:'));
        var wrap = el('div', 'kw-wrap');
        ctx.kws.forEach(function (k) { var chip = el('span', 'kw-chip'); chip.appendChild(document.createTextNode(k.term)); var cnt = el('span', 'kw-count', '×' + k.count); chip.appendChild(cnt); wrap.appendChild(chip); });
        bubble.appendChild(wrap);
      }
      scrollBottom(); await askWhatNext();
    }

    async function runEmailPlan(instruction, tone) {
      state = 'idle'; pendingEmail = null;
      var ctx = {};
      await executePlan('Draft email · ' + tone + ' tone', [
        { label: 'Detect purpose & recipient', run: function (c) { c.mail = draftEmail(instruction, tone); return 'Purpose: ' + c.mail.purpose + (c.mail.recipient ? ' · Recipient: ' + c.mail.recipient : ' · No named recipient, using Sir/Madam') + ' · Tone: ' + c.mail.tone + '.'; } },
        { label: 'Draft subject line & greeting', run: function (c) { return 'Subject set · Greeting: ' + c.mail.greeting; } },
        { label: 'Write body & sign-off', run: function (c) { return 'Body written for a ' + c.mail.purpose + ' email, signed off as Shainat Solutions.'; } }
      ], ctx);
      var bubble = addAgentRow(); bubble.classList.add('result-card');
      bubble.appendChild(el('div', 'section-label', 'Your email - ready to copy'));
      var card = el('div', 'email-card');
      card.appendChild(el('div', 'email-subject', 'Subject: ' + ctx.mail.subject));
      card.appendChild(el('div', 'email-body', ctx.mail.body));
      var copyBtn = el('button', 'copy-btn', '📋 Copy email'); copyBtn.type = 'button';
      copyBtn.addEventListener('click', function () {
        function done() { copyBtn.textContent = '✓ Copied!'; setTimeout(function () { copyBtn.textContent = '📋 Copy email'; }, 1800); }
        if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(ctx.mail.fullText).then(done).catch(function () { fallbackCopy(ctx.mail.fullText); done(); }); }
        else { fallbackCopy(ctx.mail.fullText); done(); }
      });
      card.appendChild(copyBtn); bubble.appendChild(card); scrollBottom(); await askWhatNext();
    }
    function fallbackCopy(text) { var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} ta.remove(); }

    async function runChecklistPlan(goal) {
      var ctx = {};
      await executePlan('Build task checklist', [
        { label: 'Analyse the goal', run: function (c) { c.steps = generateChecklist(goal); return 'Goal understood: “' + (goal.length > 70 ? goal.slice(0, 67) + '…' : goal) + '”'; } },
        { label: 'Break the goal into phases', run: function (c) { return 'Split into research, setup, creation, launch, promotion and review phases (or your own sub-tasks where you listed them).'; } },
        { label: 'Build your tickable checklist', run: function (c) { return 'Created ' + c.steps.length + ' actionable steps with live progress tracking.'; } }
      ], ctx);
      var bubble = addAgentRow(); bubble.classList.add('result-card');
      bubble.appendChild(el('div', 'section-label', 'Your checklist'));
      var listWrap = el('div', 'checklist');
      var boxes = [];
      ctx.steps.forEach(function (stepText) {
        var label = el('label', 'check-item');
        var box = document.createElement('input'); box.type = 'checkbox';
        var span = el('span', null, stepText);
        label.appendChild(box); label.appendChild(span); listWrap.appendChild(label); boxes.push({ box: box, label: label });
      });
      bubble.appendChild(listWrap);
      var progress = el('div', 'progress-line', '0 of ' + ctx.steps.length + ' done');
      var bar = el('div', 'progress-bar'); var fill = el('div', 'progress-fill'); bar.appendChild(fill);
      bubble.appendChild(progress); bubble.appendChild(bar);
      boxes.forEach(function (item) {
        item.box.addEventListener('change', function () {
          item.label.classList.toggle('done', item.box.checked);
          var doneCount = boxes.filter(function (b) { return b.box.checked; }).length;
          progress.textContent = doneCount + ' of ' + boxes.length + ' done';
          fill.style.width = (boxes.length ? (doneCount / boxes.length) * 100 : 0) + '%';
        });
      });
      scrollBottom(); await askWhatNext();
    }

    async function runFaqPlan(question) {
      var ctx = {};
      await executePlan('Answer about Shainat Solutions', [
        { label: 'Match your question to the knowledge base', run: function (c) { c.answer = getFaqAnswer(question); return 'Matched against verified Shainat facts only - services, contact, process, certifications and pricing policy.'; } },
        { label: 'Compose the answer from verified facts', run: function () { return 'Answer composed without inventing prices or details.'; } }
      ], ctx);
      var bubble = addAgentRow(); bubble.classList.add('result-card');
      bubble.textContent = ctx.answer; scrollBottom(); await askWhatNext();
    }

    /* ----- routing ----- */
    function extractAfterKeyword(text) {
      var parts = text.split(/:\s*/); if (parts.length > 1 && parts.slice(1).join(': ').trim().length > 20) return parts.slice(1).join(': ').trim();
      return text;
    }
    async function handleInput(rawText) {
      var text = rawText.trim(); if (!text || isExecuting) return;
      addUserMessage(text); clearChips();

      if (state === 'awaiting_summary') { state = 'idle'; await runSummarizePlan(text); return; }
      if (state === 'awaiting_keywords') { state = 'idle'; await runKeywordsPlan(text); return; }
      if (state === 'awaiting_checklist') { state = 'idle'; await runChecklistPlan(text); return; }
      if (state === 'awaiting_email_instruction') { pendingEmail = text; state = 'awaiting_email_tone'; await agentSay('Got it. Which tone should I use for this email? Tap one, or type Professional, Friendly or Formal.'); showToneChips(); input.focus(); return; }
      if (state === 'awaiting_email_tone') {
        var toneMatch = text.match(/professional|friendly|formal/i);
        var tone = toneMatch ? (toneMatch[0].charAt(0).toUpperCase() + toneMatch[0].slice(1).toLowerCase()) : 'Professional';
        state = 'idle'; await runEmailPlan(pendingEmail || text, tone); return;
      }
      if (state === 'awaiting_faq') { state = 'idle'; await runFaqPlan(text); return; }

      var intent = detectIntent(text);
      var wordCount = text.split(/\s+/).filter(Boolean).length;
      if (intent === 'summarize') {
        if (wordCount >= 25) await runSummarizePlan(extractAfterKeyword(text)); else { state = 'awaiting_summary'; await agentSay('Happy to summarise - paste the text below and I will run the summariser on it.'); }
        return;
      }
      if (intent === 'keywords') {
        if (wordCount >= 25) await runKeywordsPlan(extractAfterKeyword(text)); else { state = 'awaiting_keywords'; await agentSay('Paste the text below and I will extract its top keywords with counts.'); }
        return;
      }
      if (intent === 'email') { pendingEmail = text; state = 'awaiting_email_tone'; await agentSay('Got your email brief. Which tone should I use? Tap one, or type Professional, Friendly or Formal.'); showToneChips(); return; }
      if (intent === 'checklist') {
        var goal = text.replace(/^(please\s+)?(build|make|create)\s+(a\s+)?(task\s+)?checklist\s*(for\s+|to\s+)?/i, '').trim();
        if (goal.length >= 8 && wordCount >= 4) await runChecklistPlan(goal.charAt(0).toUpperCase() + goal.slice(1)); else { state = 'awaiting_checklist'; await agentSay('What goal should the checklist be for? Tell me in one line - for example, “launch my bakery’s Instagram page”.'); }
        return;
      }
      if (intent === 'faq') { await runFaqPlan(text); return; }
      if (intent === 'longtext') { await agentSay('That looks like a full text, so I will run the summariser on it. If you wanted keywords instead, tap “Extract keywords” next time and paste it again.'); await runSummarizePlan(text); return; }

      // Unknown
      await agentSay('I can genuinely do 5 things with real on-device tools:\n\n📝 Summarize a text - paste any paragraph\n🔑 Extract keywords - top words & phrases with counts\n✉️ Draft an email - you pick the tone\n✅ Build a task checklist - tickable steps for any goal\n💬 Ask about Shainat Solutions - services, contact, process, certifications & pricing policy\n\nTap one below, paste a long text, or describe an email / goal in your own words.');
      showMainChips(); state = 'idle';
    }

    form.addEventListener('submit', function (e) { e.preventDefault(); var v = input.value; input.value = ''; handleInput(v); });

    // Greeting
    (async function init() {
      var t = showTyping(); await wait(550); hideTyping();
      var bubble = addAgentRow();
      await typeText(bubble, 'Hi, I am ThinkPilot 👋 - the AI task agent by Shainat Solutions.\n\nI am not a canned chatbot - give me a task and I will first show you a plan, then execute real tools step by step in your browser:\n\n📝 Summarize a text\n🔑 Extract keywords\n✉️ Draft an email (Professional / Friendly / Formal)\n✅ Build a task checklist\n💬 Answer questions about Shainat Solutions\n\nRuns 100% in your browser - no data leaves your device. Tap a tool below or just type your task.');
      showMainChips();
    })();
  });
}

/* Shainat design refresh - scroll reveal for .rv (appended only; no existing logic changed) */
(function () {
  function initRv() {
    try {
      var els = document.querySelectorAll(".rv");
      if (!els || !els.length) return;
      if (!("IntersectionObserver" in window)) {
        els.forEach(function (el) { el.classList.add("in"); });
        return;
      }
      var rvObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) { entry.target.classList.add("in"); rvObserver.unobserve(entry.target); }
        });
      }, { threshold: 0.12 });
      els.forEach(function (el) { rvObserver.observe(el); });
    } catch (e) { /* reveal is decorative only */ }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initRv);
  else initRv();
})();