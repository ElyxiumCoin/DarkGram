const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { TelegramService } = require('./telegram');

let win;
let telegram;
const services = new Map();
let activeAccountId = 'default';
const accountsPath = () => path.join(app.getPath('userData'), 'accounts.json');

function readAccounts() {
  try {
    const data = JSON.parse(fs.readFileSync(accountsPath(), 'utf8'));
    return Array.isArray(data) && data.length ? data : [{ id: 'default', label: 'Аккаунт 1' }];
  } catch (_) {
    return [{ id: 'default', label: 'Аккаунт 1' }];
  }
}
let accounts = readAccounts();

function persistAccounts() {
  fs.mkdirSync(path.dirname(accountsPath()), { recursive: true });
  fs.writeFileSync(accountsPath(), JSON.stringify(accounts, null, 2), 'utf8');
}
function getService(id = activeAccountId) {
  if (!services.has(id)) {
    services.set(id, new TelegramService((event, data) => {
      if (win && !win.isDestroyed()) win.webContents.send(event, { ...data, accountId: id });
    }, id));
  }
  return services.get(id);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1380, height: 900, minWidth: 1050, minHeight: 680,
    backgroundColor: '#080910',
    title: 'DarkGram',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
}

app.whenReady().then(() => {
  telegram = getService(activeAccountId);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('before-quit', async () => {
  await Promise.all([...services.values()].map(service => service.close()));
});

ipcMain.handle('telegram:connect', async () => getService().connect());
ipcMain.handle('telegram:phone', async (_, phone) => getService().setPhone(phone));
ipcMain.handle('telegram:code', async (_, code) => getService().checkCode(code));
ipcMain.handle('telegram:password', async (_, password) => getService().checkPassword(password));
ipcMain.handle('telegram:chats', async () => getService().getChats());
ipcMain.handle('telegram:profile', async () => getService().getProfile());
ipcMain.handle('telegram:history', async (_, chatId) => getService().getHistory(chatId));
ipcMain.handle('telegram:mark-read', async (_, payload) => getService().markRead(payload.chatId, payload.messageIds));
ipcMain.handle('telegram:send', async (_, payload) => getService().sendMessage(payload.chatId, payload.text));
ipcMain.handle('telegram:send-file', async (_, chatId) => {
  const result = await dialog.showOpenDialog(win, { properties: ['openFile'] });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  return getService().sendFile(chatId, result.filePaths[0]);
});
ipcMain.handle('telegram:send-voice', async (_, payload) => {
  const bytes = Buffer.from(payload.base64, 'base64');
  const ext = payload.mimeType && payload.mimeType.includes('ogg') ? 'ogg' : 'webm';
  const tempPath = path.join(os.tmpdir(), `darkgram-voice-${Date.now()}.${ext}`);
  fs.writeFileSync(tempPath, bytes);
  try {
    return await getService().sendVoice(payload.chatId, tempPath, payload.duration);
  } finally {
    setTimeout(() => { try { fs.unlinkSync(tempPath); } catch (_) {} }, 60000);
  }
});
ipcMain.handle('accounts:list', async () => ({ accounts, activeAccountId }));
ipcMain.handle('accounts:add', async () => {
  const id = `account-${Date.now()}`;
  accounts.push({ id, label: `Аккаунт ${accounts.length + 1}` });
  persistAccounts();
  activeAccountId = id;
  telegram = getService(id);
  return { accounts, activeAccountId };
});
ipcMain.handle('accounts:switch', async (_, id) => {
  if (!accounts.some(account => account.id === id)) throw new Error('Аккаунт не найден.');
  activeAccountId = id;
  telegram = getService(id);
  return { accounts, activeAccountId };
});
ipcMain.handle('privacy:get', async () => getService().getPrivacySettings());
ipcMain.handle('privacy:set', async (_, settings) => getService().setPrivacySettings(settings));
ipcMain.handle('privacy:save-message', async (_, message) => getService().saveMessageLocally(message));

ipcMain.handle('telegram:call-start', async (_, payload) => getService().startCall(payload.userId, payload.isVideo));
ipcMain.handle('telegram:call-accept', async (_, callId) => getService().acceptCall(callId));
ipcMain.handle('telegram:call-signaling', async (_, payload) => getService().sendCallSignalingData(payload.callId, payload.data));
ipcMain.handle('telegram:call-end', async (_, payload) => getService().endCall(payload.callId, payload.isVideo, payload.duration, payload.connectionId));
