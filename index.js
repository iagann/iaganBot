// index.js
let { client } = require('./connection');
let { loadCommands } = require('./commands'); // Импорт загрузчика
let { commandWrapper } = require('./wrappers');
let config = require('./config');
let { initTerminal } = require('./terminal');
const { initSendWatch } = require('./debug/sendWatch');
//let chat = require('./commands/chat');
const repoLogOverlay = require('./repoOverlays/repoLog');
const repoСooldownOverlay = require('./repoOverlays/cooldownOverlay');
const repoDeathOverlay = require('./repoOverlays/deathOverlay');
// require('./neuroSync/neuroSync');

// Инициализируем команды
let commands = loadCommands();

const reloadAll = () => {
    delete require.cache[require.resolve('./config')];
    delete require.cache[require.resolve('./wrappers')];
    
    config = require('./config');
    commandWrapper = require('./wrappers').commandWrapper;
    
    // Перезагружаем все файлы команд из папки
    commands = loadCommands();
    
    deps.config = config;
    console.log(">>> Система полностью обновлена");
};

const deps = { 
    client, 
    config, 
    reloadAll,
    getCommands: () => commands,
    // Создаем безопасную функцию отправки сообщений
    say: async (target, context, message) => {
        console.log(`Отвечаю: ${message}`);

        if (config.replyEnabled === false)
            return;

        const myChannel = '#iaganxd';
        const myName = myChannel.replace('#', '');
        const isMyChannel = target.toLowerCase() === myChannel;
        const isSentByMe = context && context.username.toLowerCase() === myName;
        const isSentByTekken = context && context.username.toLowerCase() === "tekkenking64";
        const isSentByAnyone = true;
        
        if (isMyChannel || isSentByMe || isSentByTekken || isSentByAnyone) {
            const maxAttempts = 5;
            for (let i = 1; i <= maxAttempts; i++) {
                try {
                    // Пытаемся отправить сообщение через tmi.js
                    await client.say(target, message);
                    return; // Успех, выходим из цикла
                } catch (err) {
                   const time = new Date().toLocaleTimeString();
                    console.error(`[${time}] [Retry ${i}/${maxAttempts}] Ошибка в ${target}: ${err}`);
                    
                    if (i === maxAttempts) {
                        console.error(`[Twitch Error] Финальный сбой после 5 попыток в ${target}`);
                        return;
                    }

                    // Пауза перед следующей попыткой (1с, 2с, 3с...) для эффективности
                    await new Promise(res => setTimeout(res, 1000 * i));
                }
            }
        } else {
            console.log(`[Shield] Игнорирую ответ для ${context?.username} в чужом чате ${target}`);
        }
    }
};

initTerminal(deps, commandWrapper);
initSendWatch(deps);

// --- "её зовут Аня" на любое упоминание Яны в yanva___ ---
const NAME_CHANNEL = '#yanva___';
const NAME_COOLDOWN_MS = 30 * 1000; // не чаще раза в 30 сек на канал
let nameLastReply = 0;

// Яна, Яны, Яне, Яну, Яной, Яною + Янка, Яночка, Янчик (только целым словом)
const NAME_REGEX = /(?<![а-яё])ян(?:а|ы|е|у|ой|ою|к[аиеуо]й?|очк[аиеуо]й?|чик)(?![а-яё])/iu;

function checkName(target, context, msg) {
    if (target.toLowerCase() !== NAME_CHANNEL) return;
    if (msg.trim().startsWith('!')) return; // команды не трогаем
    if (!NAME_REGEX.test(msg)) return;

    const now = Date.now();
    if (now - nameLastReply < NAME_COOLDOWN_MS) return;
    nameLastReply = now;

    deps.say(target, context, `@${context['display-name'] || context.username}, её зовут Аня`);
}

client.on('message', (target, context, msg, self) => {
    if (self) return;

    checkName(target, context, msg);

    //chat.addMessage(target, context.username, msg);

    const parts = msg.trim().split(/\s+/);
    const commandName = parts[0].toLowerCase();
    const args = parts.slice(1);
    const currentCommands = commands; // Твой объект со всеми командами

    if (currentCommands[commandName]) {
        const cmd = currentCommands[commandName];
        const isMyChannel = target.toLowerCase() === '#iaganxd';

        if (context.username != "iaganxd" && cmd.admin === true) {
            console.log(`[Shield] Отказано в доступе к ${commandName} для ${context.username}`);
            return;
        }

        // Логика: выполняем если это мой канал ИЛИ если команда публичная
        if (isMyChannel || cmd.public === true) {
            // Добавили commandName в конце!
            commandWrapper(deps, () => cmd.execute(deps, target, context, args), context, commandName);
        }
    }
});

// --- Периодическое "ууффф" в yanva___ (только пока стрим онлайн) ---
const UFF_CHANNEL = 'yanva___';
const UFF_INTERVAL_MS = 30 * 60 * 1000; // полчаса
let uffInterval = null;

// Возвращает аптайм в минутах или null, если стрим оффлайн
async function getUptimeMinutes(channel) {
    const response = await fetch(`https://decapi.me/twitch/uptime/${channel}`);
    const text = (await response.text()).toLowerCase();

    // Онлайн: "2 hours, 15 minutes, 3 seconds". Оффлайн: "yanva___ is offline"
    if (!/\d+\s*(day|hour|minute|second)/.test(text)) return null;

    const num = (unit) => {
        const m = text.match(new RegExp(`(\\d+)\\s*${unit}`));
        return m ? parseInt(m[1], 10) : 0;
    };
    return num('day') * 1440 + num('hour') * 60 + num('minute');
}

async function sendUff() {
    try {
        const minutes = await getUptimeMinutes(UFF_CHANNEL);
        if (minutes === null) return; // оффлайн — молчим

        const dots = '.'.repeat(Math.floor(minutes / 30));
        deps.say('#' + UFF_CHANNEL, null, 'ууффф' + dots);
    } catch (err) {
        console.error(`[Uff] Ошибка проверки стрима ${UFF_CHANNEL}: ${err.message}`);
    }
}

function startUffTimer() {
    if (uffInterval) return; // защита от повторного запуска
    sendUff();
    uffInterval = setInterval(sendUff, UFF_INTERVAL_MS);
}

// --- Периодическое "аф аф аф" в yanva___ и yanirin (только пока стрим онлайн) ---
const AF_CHANNELS = ['yanva___', 'yanirin'];
const AF_INTERVAL_MS = 30 * 60 * 1000; // полчаса, как у "ууффф"
const AF_OFFSET_MS = AF_INTERVAL_MS / 2; // сдвиг на 15 минут, чтобы не совпадать с "ууффф"
let afTimeout = null;
let afInterval = null;

async function sendAf() {
    for (const channel of AF_CHANNELS) {
        try {
            const minutes = await getUptimeMinutes(channel);
            if (minutes === null) continue; // оффлайн — молчим в этом канале

            deps.say('#' + channel, null, 'аф аф аф');
        } catch (err) {
            console.error(`[Af] Ошибка проверки стрима ${channel}: ${err.message}`);
        }
    }
}

function startAfTimer() {
    if (afTimeout || afInterval) return; // защита от повторного запуска
    afTimeout = setTimeout(() => {
        sendAf();
        afInterval = setInterval(sendAf, AF_INTERVAL_MS);
    }, AF_OFFSET_MS);
}

client.on('reconnect', () => {
    console.log('[Twitch] Попытка переподключения...');
});

let connected = false;
const CONNECT_INTERVAL = 5000;
(async () => {
    let connected = false;

    while (!connected) {
        try {
            console.log('[Twitch] Попытка подключения...');
            await client.connect(); 
            console.log('[Twitch] Успешно подключено!');
            connected = true;
            startUffTimer();
            startAfTimer();
        } catch (err) {
            console.error(`[Ошибка] Не удалось зайти: ${err.message || err}`);
            console.log(`[Twitch] Следующая попытка через ${CONNECT_INTERVAL / 1000} сек...`);
            
            // Явное определение промиса для паузы
            await new Promise((resolve) => {
                setTimeout(() => {
                    resolve(); // Вызываем resolve, когда таймер истек
                }, CONNECT_INTERVAL);
            });
        }
    }
})();

if (config.repoEnabled) {
    console.log("[SYSTEM] Мод REPO включен в конфиге. Запускаю мониторинг логов...");
    repoLogOverlay.init();
    repoСooldownOverlay.init();
    repoDeathOverlay.init();
} else {
    console.log("[SYSTEM] Мод REPO выключен.");
}