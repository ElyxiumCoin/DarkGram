const $ = id => document.getElementById(id);
const dialog = $('auth-dialog');
let authStep = 'phone';
let selectedChat = null;

$('start-btn').addEventListener('click', async () => {
  const result = await window.darkgram.connect();
  if (!result.ok) { $('auth-error').textContent = result.error; }
  dialog.showModal();
});
$('close-dialog').onclick = () => dialog.close();

const privacyDialog = $('privacy-dialog');
const profileDialog = $('profile-dialog');
const accountsDialog = $('accounts-dialog');
let mediaRecorder = null;
let voiceChunks = [];
let voiceStartedAt = 0;
const callDialog = $('call-dialog');
let currentCall = null;
let callStartedAt = 0;
let callIsVideo = false;

async function showProfile() {
  try {
    const me = await window.darkgram.getProfile();
    const first = me.first_name || '';
    const last = me.last_name || '';
    const full = (first + ' ' + last).trim() || 'Мой профиль';
    $('profile-name').textContent = full;
    $('profile-username').textContent = me.usernames && me.usernames.active_usernames && me.usernames.active_usernames.length
      ? '@' + me.usernames.active_usernames[0] : (me.username ? '@' + me.username : 'Имя пользователя не задано');
    $('profile-phone').textContent = me.phone_number || 'Не указан';
    $('profile-id').textContent = me.id || '—';
    $('profile-avatar').textContent = (first[0] || 'D') + (last[0] || 'G');
    $('profile-open').textContent = (first[0] || 'D') + (last[0] || 'G');
  } catch (err) {
    $('profile-name').textContent = 'Профиль недоступен';
    $('profile-username').textContent = 'Сначала подключи Telegram';
  }
  profileDialog.showModal();
}
$('profile-open').addEventListener('click', showProfile);
$('close-profile').onclick = () => profileDialog.close();
$('privacy-open').addEventListener('click', () => $('settings-btn').click());

$('settings-btn').addEventListener('click', async () => {
  const settings = await window.darkgram.getPrivacySettings();
  $('stealth-read').checked = settings.stealthRead;
  $('save-disappearing').checked = settings.saveDisappearing;
  $('privacy-status').textContent = '';
  privacyDialog.showModal();
});
$('close-privacy').onclick = () => privacyDialog.close();
$('save-privacy').addEventListener('click', async () => {
  try {
    await window.darkgram.setPrivacySettings({
      stealthRead: $('stealth-read').checked,
      saveDisappearing: $('save-disappearing').checked
    });
    $('privacy-status').textContent = 'Настройки сохранены на этом компьютере.';
  } catch (err) { $('privacy-status').textContent = err.message; }
});

function setAuthStep(step) {
  authStep = step;
  $('auth-error').textContent = '';
  const config = {
    phone: ['Подключение аккаунта','Введи номер телефона в международном формате.','+371...','Продолжить →'],
    code: ['Код подтверждения','Введи код, который Telegram отправил тебе.','Код из Telegram','Подтвердить →'],
    password: ['Облачный пароль','Введи пароль двухэтапной аутентификации.','Пароль','Войти →']
  }[step];
  $('auth-title').textContent = config[0];
  $('auth-description').textContent = config[1];
  $('auth-input').placeholder = config[2];
  $('auth-input').value = '';
  $('auth-form button').textContent = config[3];
  $('auth-input').type = step === 'password' ? 'password' : 'text';
}
$('auth-form').addEventListener('submit', async e => {
  e.preventDefault();
  const value = $('auth-input').value.trim();
  try {
    let result;
    if (authStep === 'phone') { result = await window.darkgram.setPhone(value); setAuthStep('code'); }
    else if (authStep === 'code') { result = await window.darkgram.checkCode(value); await loadChats(); }
    else { result = await window.darkgram.checkPassword(value); await loadChats(); }
  } catch (err) {
    const message = String(err.message || err);
    if (message.toLowerCase().includes('password')) setAuthStep('password');
    else $('auth-error').textContent = message;
  }
});
window.darkgram.onEvent(event => {
  if (event.type === 'authorization') {
    const state = event.state && event.state['@type'];
    if (state === 'authorizationStateWaitCode') setAuthStep('code');
    if (state === 'authorizationStateWaitPassword') setAuthStep('password');
    if (state === 'authorizationStateReady') {
      dialog.close(); $('connection-label').textContent = 'Подключён'; $('connection-label').previousElementSibling.style.background = '#4de5a4';
      loadChats();
    }
  }
  if (event.type === 'newMessage' && selectedChat && event.message.chat_id === selectedChat.id) addMessage(event.message);
});
async function loadChats() {
  try {
    const result = await window.darkgram.getChats();
    renderChats(result || []);
    $('welcome').classList.add('hidden');
  } catch (err) { $('auth-error').textContent = err.message; }
}
function renderChats(chats) {
  $('chat-list').innerHTML = '';
  chats.forEach(chat => {
    const node = document.createElement('div'); node.className = 'chat-item';
    const title = chat.title || 'Диалог';
    node.innerHTML = `<div class="chat-avatar">${escapeHtml(title.slice(0,1).toUpperCase())}</div><div class="chat-meta"><b>${escapeHtml(title)}</b><p>Открыть переписку</p></div>`;
    node.onclick = () => {
      document.querySelectorAll('.chat-item').forEach(item => item.classList.remove('active'));
      node.classList.add('active');
      openChat(chat);
    };
    $('chat-list').appendChild(node);
  });
}
async function openChat(chat) {
  selectedChat = chat; $('current-title').textContent = chat.title || 'Чат';
  $('welcome').classList.add('hidden'); $('chat-view').classList.remove('hidden');
  $('chat-view').classList.remove('view-enter'); void $('chat-view').offsetWidth; $('chat-view').classList.add('view-enter');
  $('messages').innerHTML = '';
  const messages = await window.darkgram.getHistory(chat.id);
  messages.slice().reverse().forEach(addMessage);
  const privacy = await window.darkgram.getPrivacySettings();
  if (!privacy.stealthRead && messages.length) {
    await window.darkgram.markRead(chat.id, messages.map(m => m.id));
  }
}
function addMessage(message) {
  const text = message.content && message.content.text && message.content.text.text || '[Медиафайл]';
  const bubble = document.createElement('div'); bubble.className = 'bubble';
  const body = document.createElement('div');
  body.textContent = text;
  bubble.appendChild(body);
  const save = document.createElement('button');
  save.className = 'save-message';
  save.type = 'button';
  save.textContent = 'Сохранить локально';
  save.addEventListener('click', async () => {
    try {
      await window.darkgram.saveMessageLocally(message);
      save.textContent = 'Сохранено на этом ПК ✓';
      save.disabled = true;
    } catch (err) { save.textContent = err.message; }
  });
  bubble.appendChild(save);
  $('messages').appendChild(bubble);
  $('messages').scrollTop = $('messages').scrollHeight;
}
$('send-form').addEventListener('submit', async e => {
  e.preventDefault(); const text = $('message-input').value.trim();
  if (!text || !selectedChat) return;
  await window.darkgram.sendMessage(selectedChat.id, text);
  $('message-input').value = '';
});
$('search').addEventListener('input', e => {
  const q = e.target.value.toLowerCase();
  document.querySelectorAll('.chat-item').forEach(item => item.style.display = item.textContent.toLowerCase().includes(q) ? '' : 'none');
});
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }


// TDLib call signalling and call-state UI.
function privateUserId(chat) {
  return chat && chat.type && chat.type['@type'] === 'chatTypePrivate'
    ? chat.type.user_id : null;
}
function showCall(call, incoming = false) {
  currentCall = call;
  callIsVideo = Boolean(call.is_video);
  $('call-kind').textContent = callIsVideo ? 'DARKGRAM VIDEO CALL' : 'DARKGRAM AUDIO CALL';
  $('call-title').textContent = incoming ? 'Входящий звонок' : (call.is_outgoing ? 'Исходящий звонок' : 'Звонок');
  $('call-subtitle').textContent = selectedChat ? selectedChat.title : 'Контакт Telegram';
  const state = call.call_state || {};
  const stateType = state['@type'] || 'callStatePending';
  const descriptions = {
    callStatePending: incoming ? 'Вам звонят' : 'Вызов отправлен',
    callStateExchangingKeys: 'Защищённое соединение…',
    callStateReady: 'TDLib установила соединение. Медиадвижок не подключён.',
    callStateError: 'Ошибка соединения',
    callStateHangingUp: 'Завершение…',
    callStateDiscarded: 'Звонок завершён'
  };
  $('call-status').textContent = descriptions[stateType] || 'Обновление состояния звонка';
  $('accept-call').classList.toggle('hidden', !(incoming && stateType === 'callStatePending'));
  if (stateType === 'callStateDiscarded') {
    $('call-status').textContent = 'Звонок завершён';
    setTimeout(() => { if (callDialog.open) callDialog.close(); }, 900);
    currentCall = null;
  } else if (!callDialog.open) {
    callDialog.showModal();
  }
}
async function placeCall(video) {
  if (!selectedChat) return;
  const userId = privateUserId(selectedChat);
  if (!userId) {
    $('media-status').textContent = 'Звонки доступны только в личных чатах с пользователями.';
    return;
  }
  try {
    callIsVideo = video;
    $('call-kind').textContent = video ? 'DARKGRAM VIDEO CALL' : 'DARKGRAM AUDIO CALL';
    $('call-title').textContent = video ? 'Видеозвонок' : 'Аудиозвонок';
    $('call-subtitle').textContent = selectedChat.title;
    $('call-status').textContent = 'Отправляем вызов…';
    $('accept-call').classList.add('hidden');
    callDialog.showModal();
    const result = await window.darkgram.startCall(userId, video);
    callStartedAt = Date.now();
    currentCall = { id: result.id, is_video: video, is_outgoing: true };
    $('call-status').textContent = 'Вызов отправлен. Ожидание ответа…';
  } catch (err) {
    $('call-status').textContent = `Не удалось начать звонок: ${err.message}`;
  }
}
$('audio-call').addEventListener('click', () => placeCall(false));
$('video-call').addEventListener('click', () => placeCall(true));
$('accept-call').addEventListener('click', async () => {
  if (!currentCall) return;
  try {
    await window.darkgram.acceptCall(currentCall.id);
    $('call-status').textContent = 'Вызов принят. Ожидание медиасоединения…';
    $('accept-call').classList.add('hidden');
  } catch (err) { $('call-status').textContent = `Не удалось принять: ${err.message}`; }
});
$('end-call').addEventListener('click', async () => {
  if (!currentCall) { callDialog.close(); return; }
  const call = currentCall;
  try {
    await window.darkgram.endCall(call.id, call.is_video, callStartedAt ? (Date.now() - callStartedAt) / 1000 : 0);
  } catch (err) {
    $('call-status').textContent = `Ошибка завершения: ${err.message}`;
  }
  currentCall = null;
  callDialog.close();
});
window.darkgram.onEvent(event => {
  if (event.type === 'callMediaReady') {
    $('call-status').textContent = `TDLib готова · серверов: ${event.serverCount}. Звук/видео ожидают VoIP-движок.`;
  }
  if (event.type === 'callSignaling') {
    $('call-status').textContent = 'Получен пакет сигнализации. Он ожидает обработки совместимым VoIP-движком.';
  }
  if (event.type === 'callUpdate' && event.call) {
    const incoming = !event.call.is_outgoing &&
      event.call.call_state && event.call.call_state['@type'] === 'callStatePending';
    if (incoming) {
      currentCall = event.call;
      callStartedAt = Date.now();
    }
    showCall(event.call, incoming);
  }
});

// Appearance: three local themes, independent of Telegram settings.
const themes = ['neon', 'violet', 'ice'];
let themeIndex = Math.max(0, themes.indexOf(localStorage.getItem('darkgram-theme') || 'neon'));
function applyTheme() {
  document.documentElement.dataset.theme = themes[themeIndex];
  localStorage.setItem('darkgram-theme', themes[themeIndex]);
  $('theme-toggle').textContent = ['◐', '✦', '❄'][themeIndex];
}
applyTheme();
$('theme-toggle').addEventListener('click', () => {
  themeIndex = (themeIndex + 1) % themes.length;
  applyTheme();
});

// Multi-account manager. A new slot gets its own TDLib database and auth flow.
async function refreshAccounts() {
  const state = await window.darkgram.listAccounts();
  $('accounts-list').innerHTML = '';
  state.accounts.forEach((account, index) => {
    const item = document.createElement('button');
    item.className = 'account-choice' + (account.id === state.activeAccountId ? ' active' : '');
    item.innerHTML = `<span class="account-avatar">${index + 1}</span><span><b>${escapeHtml(account.label)}</b><small>${account.id === state.activeAccountId ? 'Текущий аккаунт' : 'Переключить'}</small></span><span class="account-check">${account.id === state.activeAccountId ? '✓' : '→'}</span>`;
    item.addEventListener('click', async () => {
      if (account.id === state.activeAccountId) return;
      await window.darkgram.switchAccount(account.id);
      selectedChat = null;
      $('chat-view').classList.add('hidden');
      $('welcome').classList.remove('hidden');
      $('chat-list').innerHTML = '<div class="empty">Подключи выбранный аккаунт,<br>чтобы загрузить чаты.</div>';
      $('connection-label').textContent = 'Не подключён';
      accountsDialog.close();
      dialog.showModal();
      const connection = await window.darkgram.connect();
      if (connection && connection.state && connection.state['@type'] === 'authorizationStateReady') {
        $('connection-label').textContent = 'Подключён';
        $('connection-label').previousElementSibling.style.background = '#4de5a4';
        await loadChats();
      }
    });
    $('accounts-list').appendChild(item);
  });
}
$('accounts-open').addEventListener('click', async () => {
  await refreshAccounts();
  accountsDialog.showModal();
});
$('close-accounts').onclick = () => accountsDialog.close();
$('add-account').addEventListener('click', async () => {
  await window.darkgram.addAccount();
  await refreshAccounts();
  accountsDialog.close();
  setAuthStep('phone');
  $('auth-error').textContent = 'Новый профиль создан. Введи номер второго аккаунта.';
  dialog.showModal();
  await window.darkgram.connect();
});

// Send any file through TDLib's local-file input.
$('attach-btn').addEventListener('click', async () => {
  if (!selectedChat) return;
  $('media-status').textContent = 'Выбери файл…';
  try {
    const result = await window.darkgram.sendFile(selectedChat.id);
    $('media-status').textContent = result && result.canceled ? '' : 'Файл отправлен';
  } catch (err) {
    $('media-status').textContent = `Не удалось отправить файл: ${err.message}`;
  }
});

// Record a voice note with the browser microphone and pass the recording to the main process.
$('voice-btn').addEventListener('click', async () => {
  if (!selectedChat) return;
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    mediaRecorder.stop();
    $('voice-btn').classList.remove('recording');
    $('media-status').textContent = 'Обрабатываю голосовое…';
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const preferred = MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
      ? 'audio/ogg;codecs=opus' : 'audio/webm;codecs=opus';
    mediaRecorder = new MediaRecorder(stream, { mimeType: preferred });
    voiceChunks = [];
    voiceStartedAt = Date.now();
    mediaRecorder.ondataavailable = event => { if (event.data.size) voiceChunks.push(event.data); };
    mediaRecorder.onstop = async () => {
      stream.getTracks().forEach(track => track.stop());
      try {
        const blob = new Blob(voiceChunks, { type: mediaRecorder.mimeType });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = '';
        bytes.forEach(byte => { binary += String.fromCharCode(byte); });
        const base64 = btoa(binary);
        await window.darkgram.sendVoice(selectedChat.id, base64, blob.type, (Date.now() - voiceStartedAt) / 1000);
        $('media-status').textContent = 'Голосовое отправлено';
      } catch (err) {
        $('media-status').textContent = `Ошибка голосового: ${err.message}`;
      }
    };
    mediaRecorder.start();
    $('voice-btn').classList.add('recording');
    $('media-status').textContent = 'Идёт запись… Нажми ● ещё раз, чтобы отправить';
  } catch (err) {
    $('media-status').textContent = `Нет доступа к микрофону: ${err.message}`;
  }
});
