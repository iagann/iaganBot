// debug.js — !дебаг 0/1: отчёт о задержке доставки сообщений прямо в чат
const sendWatch = require('../debug/sendWatch');

module.exports = {
    '!дебаг': {
        public: true,
        admin: true,
        execute: (deps, target, context, args) => {

            const value = args[0];
            if (value !== '0' && value !== '1') {
                const state = sendWatch.isChatReportEnabled() ? 'включён' : 'выключен';
                deps.say(target, context, `!дебаг 0/1, сейчас ${state}`);
                return;
            }

            sendWatch.setChatReport(value === '1');
            deps.say(target, context, value === '1' ? 'режим дебага включён' : 'режим дебага выключен');
        }
    }
};
