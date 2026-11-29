const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app } = require('electron');
const { Client } = require('tdl');
const { getTdjson } = require('tdl-tdlib-addon');

class TelegramService {
  constructor(emit, accountId = 'default') {
    this.emit = emit;
    this.client = null;
    this.authorizationState = null;
    this.chatIds = [];
    this.activeCall = null;
    this.callMediaState = new Map();
    this.accountId = accountId;
    this.dataDir = path.join(appDataPath(), 'DarkGram', 'accounts', accountId);
    this.privacyPath = path.join(this.dataDir, 'privacy-settings.json');
    this.archivePath = path.join(this.dataDir, 'saved-disappearing-messages.json');
  }

  getPrivacySettings() {
    try {
      return JSON.parse(fs.readFileSync(this.privacyPath, 'utf8'));
    } catch (_) {
      return { stealthRead: true, saveDisappearing: true };
    }
  }

  setPrivacySettings(settings) {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const safe = {
      stealthRead: Boolean(settings.stealthRead),
      saveDisappearing: Boolean(settings.saveDisappearing)
    };
    fs.writeFileSync(this.privacyPath, JSON.stringify(safe, null, 2), 'utf8');
    return safe;
  }

  saveMessageLocally(message) {
    if (!this.getPrivacySettings().saveDisappearing) {
      throw new Error('Сохранение исчезающих сообщений выключено в настройках приватности.');
    }
    if (!message || typeof message !== 'object' || !message.id || !message.chat_id) {
      throw new Error('Не удалось определить сообщение для сохранения.');
    }
    const content = message.content || {};
    const text = content.text && content.text.text
      ? content.text.text
      : content.caption && content.caption.text
        ? content.caption.text
        : '[Медиафайл — локальная копия содержимого не поддерживается этим прототипом]';
    const record = {
      chatId: message.chat_id,
      messageId: message.id,
      savedAt: new Date().toISOString(),
      text,
      contentType: content['@type'] || 'unknown',
      note: 'Локальная копия, сохранённая пользователем в DarkGram.'
    };
    fs.mkdirSync(this.dataDir, { recursive: true });
    let records = [];
    try { records = JSON.parse(fs.readFileSync(this.archivePath, 'utf8')); } catch (_) {}
    if (!records.some(x => x.chatId === record.chatId && x.messageId === record.messageId)) records.push(record);
    fs.writeFileSync(this.archivePath, JSON.stringify(records, null, 2), 'utf8');
    return { ok: true, savedAt: record.savedAt };
  }

  async connect() {
    if (this.client) return { ok: true, state: this.authorizationState };
    const apiId = Number(process.env.TELEGRAM_API_ID);
    const apiHash = process.env.TELEGRAM_API_HASH;
    if (!apiId || !apiHash) {
      return { ok: false, error: 'Укажи TELEGRAM_API_ID и TELEGRAM_API_HASH в файле .env (инструкция в README).' };
    }

    const dataDir = this.dataDir;
    fs.mkdirSync(dataDir, { recursive: true });

    this.client = new Client({
      apiId,
      apiHash,
      tdlib: getTdjson(),
      databaseDirectory: path.join(dataDir, 'database'),
      filesDirectory: path.join(dataDir, 'files'),
      useMessageDatabase: true,
      useFileDatabase: true,
      databaseEncryptionKey: process.env.TELEGRAM_DB_KEY || ''
    });

    this.client.on('update', update => {
      if (update['@type'] === 'updateAuthorizationState') {
        this.authorizationState = update.authorization_state;
        this.emit('telegram:event', { type: 'authorization', state: update.authorization_state });
      }
      if (update['@type'] === 'updateNewChat') {
        const id = update.chat.id;
        if (!this.chatIds.includes(id)) this.chatIds.push(id);
        this.emit('telegram:event', { type: 'chatUpdate', chat: update.chat });
      }
      if (update['@type'] === 'updateNewMessage') {
        this.emit('telegram:event', { type: 'newMessage', message: update.message });
      }
      if (update['@type'] === 'updateCall') {
        const call = update.call;
        this.activeCall = call;
        const state = call && call.call_state ? call.call_state : {};
        const callId = call && Number(call.id);
        if (state['@type'] === 'callStateReady' && Number.isSafeInteger(callId)) {
          // Keep key material and server credentials in the main process only.
          this.callMediaState.set(callId, {
            protocol: state.protocol,
            servers: state.servers || [],
            config: state.config || '{}',
            encryptionKey: state.encryption_key,
            emojis: state.emojis || [],
            allowP2p: Boolean(state.allow_p2p),
            customParameters: state.custom_parameters || '{}'
          });
          this.emit('telegram:event', {
            type: 'callMediaReady', callId,
            serverCount: (state.servers || []).length,
            allowP2p: Boolean(state.allow_p2p),
            engineConnected: false
          });
        }
        if (state['@type'] === 'callStateDiscarded' || state['@type'] === 'callStateError') {
          if (Number.isSafeInteger(callId)) this.callMediaState.delete(callId);
          if (this.activeCall && Number(this.activeCall.id) === callId) this.activeCall = null;
        }
        this.emit('telegram:event', { type: 'callUpdate', call });
      }
      if (update['@type'] === 'updateNewCallSignalingData') {
        // TDLib bytes are Base64 in its JSON interface. Do not log or decode them here.
        this.emit('telegram:event', { type: 'callSignaling', data: update });
      }
      if (update['@type'] === 'updateChatTitle' || update['@type'] === 'updateChatLastMessage') {
        this.emit('telegram:event', { type: 'chatUpdate', update });
      }
    });

    await this.client.connect();
    return { ok: true, state: this.authorizationState };
  }

  async setPhone(phone) {
    return this.invoke({ '@type': 'setAuthenticationPhoneNumber', phone_number: phone.trim() });
  }
  async checkCode(code) {
    return this.invoke({ '@type': 'checkAuthenticationCode', code: code.trim() });
  }
  async checkPassword(password) {
    return this.invoke({ '@type': 'checkAuthenticationPassword', password });
  }
  async getProfile() {
    return this.invoke({ '@type': 'getMe' });
  }

  async getChats() {
    await this.invoke({ '@type': 'loadChats', limit: 100 }).catch(() => null);
    const chats = [];
    for (const id of this.chatIds.slice(0, 100)) {
      const item = await this.invoke({ '@type': 'getChat', chat_id: id }).catch(() => null);
      if (item) chats.push(item);
    }
    return chats;
  }
  async getHistory(chatId) {
    const result = await this.invoke({
      '@type': 'getChatHistory', chat_id: Number(chatId),
      from_message_id: 0, offset: 0, limit: 40, only_local: false
    });
    return result.messages || [];
  }
  async markRead(chatId, messageIds) {
    if (this.getPrivacySettings().stealthRead) return { skipped: true };
    return this.invoke({
      '@type': 'viewMessages',
      chat_id: Number(chatId),
      message_ids: messageIds.map(Number),
      force_read: true
    });
  }

  async sendMessage(chatId, text) {
    return this.invoke({
      '@type': 'sendMessage', chat_id: Number(chatId),
      input_message_content: {
        '@type': 'inputMessageText',
        text: { '@type': 'formattedText', text }
      }
    });
  }

  async sendFile(chatId, filePath) {
    return this.invoke({
      '@type': 'sendMessage',
      chat_id: Number(chatId),
      input_message_content: {
        '@type': 'inputMessageDocument',
        document: { '@type': 'inputFileLocal', path: filePath },
        caption: { '@type': 'formattedText', text: '' }
      }
    });
  }

  getCallLibraryVersions() {
    const raw = process.env.TELEGRAM_CALL_LIBRARY_VERSIONS || '';
    return [...new Set(raw.split(',').map(value => value.trim()).filter(Boolean))];
  }

  getCallProtocol() {
    return {
      '@type': 'callProtocol',
      udp_p2p: true,
      udp_reflector: true,
      min_layer: 65,
      max_layer: 92,
      library_versions: this.getCallLibraryVersions()
    };
  }

  assertCallProtocolReady() {
    if (!this.getCallLibraryVersions().length) {
      throw new Error('Звонки не запущены: не подключён VoIP-движок и не задан его TELEGRAM_CALL_LIBRARY_VERSIONS.');
    }
  }

  async startCall(userId, isVideo = false) {
    this.assertCallProtocolReady();
    if (!userId) throw new Error('В этом чате не найден ID пользователя для звонка.');
    const result = await this.invoke({
      '@type': 'createCall',
      user_id: Number(userId),
      protocol: this.getCallProtocol(),
      is_video: Boolean(isVideo)
    });
    return result;
  }

  async acceptCall(callId) {
    this.assertCallProtocolReady();
    return this.invoke({
      '@type': 'acceptCall',
      call_id: Number(callId),
      protocol: this.getCallProtocol()
    });
  }

  async sendCallSignalingData(callId, base64Data) {
    const id = Number(callId);
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Некорректный ID звонка.');
    if (!this.callMediaState.has(id)) throw new Error('Сигнализацию можно отправлять только после перехода TDLib в callStateReady.');
    if (typeof base64Data !== 'string' || !base64Data.length || base64Data.length > 90000 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64Data)) {
      throw new Error('Сигнальные данные должны быть корректной строкой Base64 (до 64 КБ).');
    }
    const bytes = Buffer.from(base64Data, 'base64');
    if (!bytes.length || bytes.length > 65536 || bytes.toString('base64') !== base64Data) {
      throw new Error('Некорректный размер или формат сигнальных данных.');
    }
    return this.invoke({
      '@type': 'sendCallSignalingData',
      call_id: id,
      data: base64Data
    });
  }

  async endCall(callId, isVideo = false, duration = 0, connectionId = 0) {
    const id = Number(callId);
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Некорректный ID звонка.');
    const result = await this.invoke({
      '@type': 'discardCall',
      call_id: id,
      is_disconnected: false,
      invite_link: '',
      duration: Math.max(0, Math.round(duration)),
      is_video: Boolean(isVideo),
      connection_id: Number.isSafeInteger(Number(connectionId)) && Number(connectionId) >= 0 ? Number(connectionId) : 0
    });
    this.callMediaState.delete(id);
    if (this.activeCall && Number(this.activeCall.id) === id) this.activeCall = null;
    return result;
  }

  async sendVoice(chatId, filePath, duration = 0) {
    return this.invoke({
      '@type': 'sendMessage',
      chat_id: Number(chatId),
      input_message_content: {
        '@type': 'inputMessageVoiceNote',
        voice_note: { '@type': 'inputFileLocal', path: filePath },
        duration: Math.max(0, Math.round(duration)),
        waveform: []
      }
    });
  }
  async invoke(query) {
    if (!this.client) throw new Error('Сначала подключи TDLib.');
    return this.client.invoke(query);
  }
  async close() {
    if (this.client) {
      try { await this.client.close(); } catch (_) {}
      this.client = null;
    }
  }
}
function appDataPath() {
  return process.env.APPDATA || path.join(os.homedir(), '.config');
}
module.exports = { TelegramService };
