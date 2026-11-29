const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2];
if (!root) throw new Error('Project directory argument is required.');

function edit(relative, transform) {
  const file = path.join(root, relative);
  let source = fs.readFileSync(file, 'utf8');
  const updated = transform(source);
  if (updated === source) throw new Error('Patch did not change ' + relative + '; source archive may have changed.');
  fs.writeFileSync(file, updated, 'utf8');
  console.log('Patched ' + relative);
}

edit('src/main/telegram.js', source => {
  let s = source;
  s = s.replace(
    "      return { ok: false, error: 'Укажи TELEGRAM_API_ID и TELEGRAM_API_HASH в файле .env (инструкция в README).' };",
    "      return { ok: false, error: 'Не найдены корректные TELEGRAM_API_ID и TELEGRAM_API_HASH. Проверь переменные Windows и полностью перезапусти DarkGram.' };"
  );
  s = s.replace(
    "    const dataDir = this.dataDir;\n    fs.mkdirSync(dataDir, { recursive: true });",
    "    try {\n      const dataDir = this.dataDir;\n      fs.mkdirSync(dataDir, { recursive: true });"
  );
  s = s.replace(
    "    this.client.on('update', update => {",
    "    this.client.on('error', error => {\n      this.emit('telegram:event', { type: 'connectionError', error: error && error.message ? error.message : String(error) });\n    });\n\n    this.client.on('update', update => {"
  );
  s = s.replace(
    "    await this.client.connect();\n    return { ok: true, state: this.authorizationState };\n  }\n\n  async setPhone(phone) {",
    "      await this.client.connect();\n      return { ok: true, state: this.authorizationState };\n    } catch (error) {\n      const failedClient = this.client;\n      this.client = null;\n      this.authorizationState = null;\n      if (failedClient) { try { await failedClient.close(); } catch (_) {} }\n      const message = error && error.message ? error.message : String(error);\n      return { ok: false, error: 'Не удалось запустить TDLib: ' + message };\n    }\n  }\n\n  async setPhone(phone) {"
  );
  s = s.replace(
    "    if (!this.client) throw new Error('Сначала подключи TDLib.');",
    "    if (!this.client) throw new Error('TDLib ещё не подключена. Нажми «Подключить Telegram» и проверь сообщение об ошибке подключения.');"
  );
  return s;
});

edit('src/renderer/renderer.js', source => {
  let s = source;
  s = s.replace(
    "$('start-btn').addEventListener('click', async () => {\n  const result = await window.darkgram.connect();\n  if (!result.ok) { $('auth-error').textContent = result.error; }\n  dialog.showModal();\n});",
    "$('start-btn').addEventListener('click', async () => {\n  dialog.showModal();\n  $('auth-error').textContent = 'Запускаю TDLib…';\n  const button = $('start-btn');\n  button.disabled = true;\n  try {\n    const result = await window.darkgram.connect();\n    if (!result || !result.ok) {\n      $('auth-error').textContent = result && result.error ? result.error : 'TDLib не запустилась. Проверь настройки и попробуй ещё раз.';\n    } else {\n      $('auth-error').textContent = 'TDLib запущена. Ожидаю состояние авторизации…';\n      if (result.state && result.state['@type'] === 'authorizationStateWaitCode') setAuthStep('code');\n      if (result.state && result.state['@type'] === 'authorizationStateWaitPassword') setAuthStep('password');\n      if (result.state && result.state['@type'] === 'authorizationStateReady') {\n        dialog.close();\n        $('connection-label').textContent = 'Подключён';\n        $('connection-label').previousElementSibling.style.background = '#4de5a4';\n        await loadChats();\n      }\n    }\n  } catch (err) {\n    $('auth-error').textContent = 'Ошибка запуска TDLib: ' + (err.message || err);\n  } finally {\n    button.disabled = false;\n  }\n});"
  );
  s = s.replace(
    "  if (event.type === 'newMessage' && selectedChat && event.message.chat_id === selectedChat.id) addMessage(event.message);",
    "  if (event.type === 'connectionError') $('auth-error').textContent = 'Ошибка TDLib: ' + event.error;\n  if (event.type === 'newMessage' && selectedChat && event.message.chat_id === selectedChat.id) addMessage(event.message);"
  );
  return s;
});

const packagePath = path.join(root, 'package.json');
const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
pkg.version = '0.5.1';
fs.writeFileSync(packagePath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
console.log('Set package version 0.5.1');
