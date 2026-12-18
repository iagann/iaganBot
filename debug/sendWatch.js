// debug/sendWatch.js — отладка доставки сообщений.
// Userscript сообщает об отправке сообщения, и на канале запускается таймер.
// Любое сообщение от WATCHED_USER, пришедшее в этот канал через tmi.js, сбрасывает таймер.
// Если таймер истёк, бот пишет предупреждение в чат. Сообщения по тексту не сопоставляются.
const http = require('http');
const express = require('express');

const DEFAULT_PORT = 3939;
const WATCHED_USER = 'iaganxd';
const WATCHED_DISPLAY_NAME = 'iaganXD';
const WARN_AFTER_MS = 10 * 1000;
// Twitch сначала показывает своё сообщение локально, а когда оно приходит с сервера,
// рисует его заново. Userscript видит оба элемента. Второй появляется вскоре после того,
// как бот увидел сообщение в чате, поэтому такие уведомления игнорируем.
const ECHO_WINDOW_MS = 3 * 1000;

let chatReportEnabled = false;
const stateByChannel = new Map(); // '#канал' -> { sentAt, timer, warned, lastArrivalAt }

function setChatReport(enabled) {
    chatReportEnabled = enabled;
    console.log(`[SendWatch] Отчёт в чат ${enabled ? 'включён' : 'выключен'}`);
}

function isChatReportEnabled() {
    return chatReportEnabled;
}

function getState(channel) {
    if (!stateByChannel.has(channel)) {
        stateByChannel.set(channel, { sentAt: 0, timer: null, warned: false, lastArrivalAt: 0 });
    }
    return stateByChannel.get(channel);
}

function logTime() {
    return new Date().toLocaleTimeString();
}

function onSent(deps, channel, sentAt) {
    const state = getState(channel);

    // Сообщение уже пришло в чат (повторная отрисовка или tmi.js опередил userscript).
    // Браузер и бот на одном компьютере, поэтому время можно сравнивать.
    if (sentAt - state.lastArrivalAt < ECHO_WINDOW_MS) {
        console.log(`[SendWatch] [${logTime()}] Сообщение ${WATCHED_DISPLAY_NAME} в ${channel} уже пришло, уведомление пропущено`);
        return;
    }

    clearTimeout(state.timer);
    state.sentAt = sentAt;
    state.timer = setTimeout(() => {
        state.timer = null;
        state.warned = true;
        console.warn(`[SendWatch] [${logTime()}] Сообщение ${WATCHED_DISPLAY_NAME} в ${channel} не пришло за ${WARN_AFTER_MS / 1000} с`);
        deps.say(channel, null, `⚠️ твич не доставил сообщение пользователя ${WATCHED_DISPLAY_NAME} за ${WARN_AFTER_MS / 1000} с`);
    }, WARN_AFTER_MS);
}

function onChatMessage(deps, channel, context, message) {
    if (!context || (context.username || '').toLowerCase() !== WATCHED_USER) {
        return;
    }
    const state = getState(channel);
    const now = Date.now();
    state.lastArrivalAt = now;

    const waiting = state.timer !== null || state.warned;
    if (!waiting) {
        return; // отправку не видели (например, сообщение не из браузера)
    }

    clearTimeout(state.timer);
    state.timer = null;
    const warned = state.warned;
    state.warned = false;

    const delayMs = now - state.sentAt;
    const afterWarning = warned ? ' (после предупреждения)' : '';
    console.log(`[SendWatch] [${logTime()}] Сообщение ${WATCHED_DISPLAY_NAME} в ${channel} дошло через ${delayMs} мс${afterWarning}`);

    // После предупреждения сообщаем о доставке всегда, иначе только при включённом дебаге.
    // На команды бот и так ответит, второй ответ подряд Twitch может отбросить.
    const isCommand = (message || '').trim().startsWith('!');
    if (warned || (chatReportEnabled && !isCommand)) {
        deps.say(channel, null, `сообщение ${WATCHED_DISPLAY_NAME} дошло через ${(delayMs / 1000).toFixed(1)} с`);
    }
}

function initSendWatch(deps) {
    const { client } = deps;
    const port = Number(process.env.SENDWATCH_PORT) || DEFAULT_PORT;

    client.on('message', (target, context, message) => {
        onChatMessage(deps, target.toLowerCase(), context, message);
    });

    const app = express();
    app.use(express.json({ limit: '10kb' }));

    app.post('/sent', (req, res) => {
        const { channel, sentAt } = req.body || {};
        if (typeof channel !== 'string' || channel === '') {
            res.status(400).json({ error: 'channel is required' });
            return;
        }

        // getChannels() возвращает каналы, куда бот реально зашёл, в виде '#name' в нижнем регистре
        const target = '#' + channel.toLowerCase();
        if (!client.getChannels().includes(target)) {
            res.json({ ok: true, ignored: true });
            return;
        }

        onSent(deps, target, typeof sentAt === 'number' ? sentAt : Date.now());
        res.json({ ok: true });
    });

    // Только localhost: снаружи этот порт не нужен
    const server = http.createServer(app);
    server.on('error', (err) => {
        console.error(`[SendWatch] Не удалось открыть порт ${port}: ${err.message}`);
    });
    server.listen(port, '127.0.0.1', () => {
        console.log(`[SendWatch] Слушаю http://127.0.0.1:${port}/sent`);
    });
}

module.exports = { initSendWatch, setChatReport, isChatReportEnabled };
