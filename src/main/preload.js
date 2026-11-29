const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('darkgram', {
  connect: () => ipcRenderer.invoke('telegram:connect'),
  setPhone: phone => ipcRenderer.invoke('telegram:phone', phone),
  checkCode: code => ipcRenderer.invoke('telegram:code', code),
  checkPassword: password => ipcRenderer.invoke('telegram:password', password),
  getChats: () => ipcRenderer.invoke('telegram:chats'),
  getProfile: () => ipcRenderer.invoke('telegram:profile'),
  getHistory: chatId => ipcRenderer.invoke('telegram:history', chatId),
  markRead: (chatId, messageIds) => ipcRenderer.invoke('telegram:mark-read', { chatId, messageIds }),
  sendMessage: (chatId, text) => ipcRenderer.invoke('telegram:send', { chatId, text }),
  sendFile: chatId => ipcRenderer.invoke('telegram:send-file', chatId),
  sendVoice: (chatId, base64, mimeType, duration) => ipcRenderer.invoke('telegram:send-voice', { chatId, base64, mimeType, duration }),
  startCall: (userId, isVideo) => ipcRenderer.invoke('telegram:call-start', { userId, isVideo }),
  acceptCall: callId => ipcRenderer.invoke('telegram:call-accept', callId),
  sendCallSignalingData: (callId, data) => ipcRenderer.invoke('telegram:call-signaling', { callId, data }),
  endCall: (callId, isVideo, duration, connectionId = 0) => ipcRenderer.invoke('telegram:call-end', { callId, isVideo, duration, connectionId }),
  listAccounts: () => ipcRenderer.invoke('accounts:list'),
  addAccount: () => ipcRenderer.invoke('accounts:add'),
  switchAccount: id => ipcRenderer.invoke('accounts:switch', id),
  getPrivacySettings: () => ipcRenderer.invoke('privacy:get'),
  setPrivacySettings: settings => ipcRenderer.invoke('privacy:set', settings),
  saveMessageLocally: message => ipcRenderer.invoke('privacy:save-message', message),
  onEvent: callback => {
    const listener = (_, event) => callback(event);
    ipcRenderer.on('telegram:event', listener);
    return () => ipcRenderer.removeListener('telegram:event', listener);
  }
});
