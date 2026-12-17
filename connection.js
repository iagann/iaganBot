// connection.js
const tmi = require('tmi.js');
require('dotenv').config();

const opts = {
    identity: {
        username: 'iaganbot',
        password: process.env.TWITCH_OAUTH_TOKEN
    },
    channels: ['iaganxd', 'tekkenking64', 'yanva___', 'GAS_3T', 'yanirin']
};

const client = new tmi.client(opts);

module.exports = { client, opts };