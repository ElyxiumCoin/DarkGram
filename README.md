# DarkGram — Windows Telegram Desktop (starter)

DarkGram is an unofficial desktop client prototype built with Electron and TDLib.
It is not affiliated with Telegram.

## Requirements

- Windows 10/11 x64
- Node.js 20+ (LTS)
- Telegram API credentials from https://my.telegram.org
- A working native TDLib build supported by `tdl-tdlib-addon`

## Setup

1. Install Node.js.
2. Copy `.env.example` to `.env`.
3. Get your own `api_id` and `api_hash` at https://my.telegram.org/apps and put them in `.env`.
4. Install dependencies: `npm install`.
5. Start: `npm start`.

**Important:** this starter expects environment variables to be loaded by your shell. For local development, set them before starting PowerShell:

```powershell
$env:TELEGRAM_API_ID="123456"
$env:TELEGRAM_API_HASH="your_api_hash"
$env:TELEGRAM_DB_KEY="a-long-random-secret"
npm start
```

Do not commit `.env`, API credentials, login codes, or your Telegram password to GitHub.
Do not send your login code or 2FA password to anyone.

## Build installer

```powershell
npm run dist
```

The installer should be written to `release/` after native dependencies and TDLib are correctly installed for the target Windows architecture.

## Current prototype scope

- Neon DarkGram desktop shell
- Isolated Electron renderer/preload boundary
- TDLib service adapter and authentication IPC endpoints
- Basic chat/history/message UI wiring

## Important development notes

This is a starter project, not yet a production-ready client. Native TDLib packaging is platform- and ABI-sensitive. The TDLib addon may require a compatible prebuilt binary or local native build. The initial adapter also needs a production pass for TDLib authorization-state edge cases, chat-list pagination/caching, message formatting/media, errors, and secure secret storage.

The chat list adapter is intentionally a first integration point: implement/update `updateNewChat` and `updateChatPosition` handling to maintain the ordered chat IDs before treating it as production-ready. Never expose TDLib credentials or session files to the renderer.


## Privacy prototype (added)

- Privacy settings dialog with a "do not automatically mark read" preference. This starter does not invoke TDLib's `viewMessages` call when opening history, so it avoids explicitly sending read acknowledgements from this UI. This is not a universal stealth guarantee: Telegram may mark some content viewed through other client/server flows, and behavior differs by chat type.
- Optional local text archive: the user can explicitly save a message before it disappears. Records are stored under the local DarkGram application-data folder in `saved-disappearing-messages.json`.
- The archive currently stores text/captions and metadata only. It does not retrieve already-expired messages, bypass server-side restrictions, or copy protected media. Respect the sender's expectations and Telegram's rules.


## Обновление 0.2.0

- Отправка файлов через системный диалог выбора файла и TDLib `inputMessageDocument`.
- Запись голосового сообщения с микрофона и отправка через TDLib `inputMessageVoiceNote` (поддержка формата зависит от сборки TDLib).
- Несколько локальных аккаунтов: отдельные каталоги баз TDLib, переключение сессий и добавление нового аккаунта.
- Три локальные цветовые темы: Neon, Violet и Ice.

### Важные ограничения

- Вызовы пока не реализованы как полноценная аудио/видеосвязь: для этого нужен отдельный VoIP/media слой и тестирование протокола Telegram. В этой версии кнопка звонка не добавляется, чтобы не выдавать заглушку за работающую функцию.
- Отправка голосовых зависит от кодека/контейнера, который принимает используемая сборка TDLib. На Windows следует проверить OGG/Opus; браузер может записывать WebM/Opus.
- Новый аккаунт получает отдельную папку TDLib и требует повторной авторизации. Учётные данные не сохраняются в исходниках.
- Проект остаётся прототипом: native TDLib addon, npm install и Windows-сборка в этой среде не проверялись.


## Обновление 0.3.0 — звонки (сигнализация)

- Добавлены действия TDLib `createCall`, `acceptCall` и `discardCall`.
- Обрабатываются `updateCall` и `updateNewCallSignalingData`.
- Добавлен неоновый экран исходящего/входящего звонка, принятие и завершение.
- UI звонков доступен в личных чатах; после обновления 0.4.0 отправка/принятие вызова дополнительно требует настроенной версии реально подключённого VoIP-движка.

**Ограничение:** это слой управления вызовом/сигнализации, не готовая VoIP-связь. Для передачи голоса и видео необходимо реализовать совместимый WebRTC/нативный media transport с обменом ключами, ICE/UDP соединениями и обработкой `sendCallSignalingData`. До интеграции такого движка экран честно показывает состояние вызова, но не обещает работающий звук/видео.


## Обновление 0.4.0 — подготовка VoIP-интеграции

- Добавлен IPC/API-метод `sendCallSignalingData` для передачи бинарных сигналов TDLib в Base64 с проверкой формата и ограничения размера.
- `callProtocol` теперь передаёт `library_versions`, как требует актуальная схема TDLib.
- Запуск и принятие вызова блокируются, если не указана версия реального совместимого VoIP-движка: это предотвращает отправку заведомо неполного протокола.
- Для конфигурации после подключения совместимого движка задайте `TELEGRAM_CALL_LIBRARY_VERSIONS` — список его официально поддерживаемых версий через запятую. Не подставляйте случайные значения: версия должна соответствовать реально подключённой библиотеке.

**Важно:** в проекте по-прежнему нет медиадвижка, который выполняет обмен ключами, ICE/UDP/WebRTC и кодирование/декодирование аудио/видео. Поэтому 0.4.0 не является рабочим аудио-/видеозвонком. Новый метод сигнализации — только транспортный интерфейс для будущего адаптера. `connection_id` при завершении также должен передаваться медиадвижком; значение `0` оставлено только как безопасный fallback прототипа.


## Обновление 0.5.0 — управление состоянием вызова

- TDLib `callStateReady` теперь сохраняет параметры медиасессии в основном процессе приложения; ключ шифрования и параметры серверов не передаются в renderer и не записываются в журнал.
- При завершении или ошибке вызова очищается локальное состояние медиасессии.
- Отправка `sendCallSignalingData` разрешается только после того, как TDLib сообщила `callStateReady`.
- Интерфейс различает готовность TDLib и готовность реального аудио-/видеодвижка; получение сигнального пакета больше не отображается как установленный медиаканал.
- `discardCall` использует поля TDLib `call_id`, `is_disconnected`, `invite_link`, `duration`, `is_video` и `connection_id`.

**Ограничение:** адаптер `tgcalls`/NTgCalls пока не подключён. Параметры медиасессии только подготовлены и удерживаются в main process; реальный звук, видео, ICE и обработка сигнальных пакетов всё ещё не работают. Для следующего этапа потребуется интеграция и тестирование нативного Node.js VoIP-модуля под Windows x64.


## Сборка установщика Windows

Для получения `DarkGram-Setup-0.5.0.exe` нужен компьютер с Windows 10/11 x64 и интернетом.

1. Установи Node.js 20 или 22 LTS: https://nodejs.org/
2. Распакуй весь архив в обычную папку (не запускай сборку прямо из ZIP).
3. Дважды нажми `BUILD-WINDOWS.bat`.
4. Дождись завершения установки npm-пакетов и сборки.
5. Готовый установщик появится в папке `release`.

Сборка использует Electron Builder и NSIS. Нативная TDLib-библиотека должна установиться под Windows во время `npm install`; если сборка остановится на `tdl-tdlib-addon`, смотри сообщение npm — может потребоваться совместимый Windows x64 prebuild или инструменты Visual Studio Build Tools.

### Настройка Telegram API

Для подключения нужны собственные `TELEGRAM_API_ID` и `TELEGRAM_API_HASH` из https://my.telegram.org. Не публикуй их и не отправляй в чат. В текущей версии приложение читает эти значения из переменных окружения Windows. Перед запуском клиента задай их в PowerShell:

```powershell
[Environment]::SetEnvironmentVariable("TELEGRAM_API_ID", "ТВОЙ_API_ID", "User")
[Environment]::SetEnvironmentVariable("TELEGRAM_API_HASH", "ТВОЙ_API_HASH", "User")
```

После этого полностью закрой и заново открой DarkGram.

**Важно:** этот архив содержит исходники и сценарий сборки, а не готовый EXE. Звонки пока не имеют подключённого VoIP-медиадвижка; это не полноценные аудио-/видеозвонки.


## Автоматическая сборка EXE через GitHub Actions

В репозитории GitHub открой вкладку **Actions** и выбери workflow **Build DarkGram for Windows**, затем нажми **Run workflow**. После завершения успешного запуска открой страницу запуска workflow, прокрути до **Artifacts** и скачай `DarkGram-Windows-Installer`. Внутри будет Windows установщик `.exe`.

Workflow запускается на Windows runner GitHub Actions и не требует собирать приложение на Linux. При первом запуске может потребоваться разрешить Actions в настройках репозитория.
