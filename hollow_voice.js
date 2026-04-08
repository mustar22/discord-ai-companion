// hollow_voice.js — Māomao voice pipeline (Node.js, DAVE-compatible)
import 'dotenv/config';
import { Client, GatewayIntentBits } from 'discord.js';
import {
  joinVoiceChannel, getVoiceConnection,
  createAudioPlayer, createAudioResource,
  AudioPlayerStatus, EndBehaviorType,
  VoiceConnectionStatus, entersState,
} from '@discordjs/voice';
import { spawn } from 'child_process';
import { createWriteStream, unlinkSync, existsSync } from 'fs';
import { pipeline } from 'stream/promises';
import axios from 'axios';
import path from 'path';
import { fileURLToPath } from 'url';
import opusPkg from '@discordjs/opus';
const { OpusEncoder } = opusPkg;

// check davey is loaded
try {
  const davey = await import('@snazzah/davey');
  console.log('[DAVE] davey loaded:', !!davey);
} catch(e) {
  console.log('[DAVE] davey NOT found:', e.message);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// CONFIG ==============================================================
const DISCORD_TOKEN  = process.env.DISCORD_TOKEN;
const OPENCLAW_URL   = process.env.OPENCLAW_URL;
const OPENCLAW_TOKEN = process.env.OPENCLAW_TOKEN;
const ELEVENLABS_KEY = process.env.ELEVENLABS_KEY;
const VOICE_ID       = process.env.VOICE_ID;
const OWNER_ID       = process.env.OWNER_ID;

const USER_NAMES = {
  '697759543492608040': 'Mustar',
  '1281141350854561866': 'Razvedka',
};

// STATE ===============================================================
let isSpeaking = false;
const player = createAudioPlayer();

// DISCORD CLIENT ======================================================
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

// ASR via Python subprocess ======================================================
function transcribeAudio(pcmBuffer) {
  return new Promise((resolve) => {
    const py = spawn('python', [path.join(__dirname, 'asr_worker.py')]);
    let result = '';
    py.stdout.on('data', d => result += d.toString());
    py.stderr.on('data', d => process.stderr.write(d)); // passthrough
    py.on('close', () => resolve(result.trim()));
    py.stdin.write(pcmBuffer);
    py.stdin.end();
  });
}

// OPENCLAW ======================================================
async function askMao(text, speaker) {
  try {
    const res = await axios.post(OPENCLAW_URL, {
      model: 'openclaw',
      input: `${speaker}: ${text}`,
      user: OWNER_ID,
    }, {
      headers: {
        Authorization: `Bearer ${OPENCLAW_TOKEN}`,
        'Content-Type': 'application/json',
      },
      timeout: 15000,
    });
    for (const item of res.data.output ?? []) {
      for (const part of item.content ?? []) {
        if (part.type === 'output_text') return part.text.trim();
      }
    }
  } catch (e) {
    console.error('[OpenClaw error]', e.message);
  }
  return '';
}

// TTS ======================================================
async function speakInVoice(connection, text) {
  if (!text || isSpeaking) return;
  isSpeaking = true;
  console.log('[Mao]', text);

  const tmpFile = path.join(__dirname, `tts_${Date.now()}.mp3`);
  try {
    const res = await axios.post(
      `https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}`,
      {
        text,
        model_id: 'eleven_flash_v2_5',
        voice_settings: { stability: 0.45, similarity_boost: 0.75, style: 0.0, use_speaker_boost: false, speed: 1.2 },
      },
      {
        headers: { 'xi-api-key': ELEVENLABS_KEY, 'Content-Type': 'application/json' },
        responseType: 'stream',
        timeout: 15000,
      }
    );

    await pipeline(res.data, createWriteStream(tmpFile));

    const resource = createAudioResource(tmpFile);
    const sub = connection.subscribe(player);
    player.play(resource);

    await new Promise((resolve) => {
      player.once(AudioPlayerStatus.Idle, () => {
        sub?.unsubscribe();
        resolve();
      });
    });
  } catch (e) {
    console.error('[TTS error]', e.message);
  } finally {
    if (existsSync(tmpFile)) unlinkSync(tmpFile);
    isSpeaking = false;
  }
}

// PER-USER AUDIO CAPTURE ======================================================
const userBuffers = {};
const userSilence = {};
const SILENCE_FRAMES = 25; // ~500ms
const MIN_BYTES = 16000 * 2 * 0.4; // 400ms of 16khz mono pcm

function setupUserReceiver(connection, userId, speaker) {
  const receiver = connection.receiver;
  const sub = receiver.subscribe(userId, {
  end: { behavior: EndBehaviorType.AfterSilence, duration: 500 },
  decode: true,
});

  const chunks = [];
  sub.on('data', chunk => {
    if (isSpeaking) return;
    chunks.push(chunk);
  });

  sub.on('end', async () => {
    if (!chunks.length) return;
    const buf = Buffer.concat(chunks);
    if (buf.length < MIN_BYTES) return;

    console.log(`[Audio] got ${buf.length} bytes from ${speaker}`);
    const text = await transcribeAudio(buf);
    if (!text || text.length < 3) return;

    console.log(`[STT] ${speaker}: ${text}`);
    const response = await askMao(text, speaker);
    if (response) await speakInVoice(connection, response);
  });
}

function listenToChannel(connection) {
  connection.receiver.speaking.on('start', userId => {
    if (isSpeaking) return;
    const speaker = USER_NAMES[userId] ?? `User${userId.slice(-4)}`;
    setupUserReceiver(connection, userId, speaker);
  });
}

// COMMANDS ======================================================
client.on('messageCreate', async msg => {
  if (msg.author.id !== OWNER_ID) return;
  if (!msg.content.startsWith('!')) return;

  const [cmd, ...args] = msg.content.slice(1).split(' ');

  if (cmd === 'vjoin') {
    const member = msg.guild.members.cache.get(OWNER_ID);
    if (!member?.voice.channel) return msg.reply('get in a voice channel first lol');

    const connection = joinVoiceChannel({
      channelId: member.voice.channel.id,
      guildId: msg.guild.id,
      adapterCreator: msg.guild.voiceAdapterCreator,
      selfDeaf: false,
      decryptionFailureTolerance: 10,
    });

    try {
      await entersState(connection, VoiceConnectionStatus.Ready, 10_000);
      console.log(`[Hollow] joined ${member.voice.channel.name}`);
      listenToChannel(connection);
      const greeting = await askMao('you just joined the voice channel, say a short greeting', 'System');
      if (greeting) await speakInVoice(connection, greeting);
    } catch (e) {
      console.error('[Voice connect error]', e.message);
      connection.destroy();
    }
  }

  if (cmd === 'vleave') {
    const connection = getVoiceConnection(msg.guild.id);
    if (!connection) return;
    const bye = await askMao('say a short goodbye, leaving voice', 'System');
    if (bye) await speakInVoice(connection, bye);
    setTimeout(() => connection.destroy(), 2000);
  }

  if (cmd === 'vsay') {
    const connection = getVoiceConnection(msg.guild.id);
    if (!connection) return msg.reply('not in voice');
    const text = args.join(' ');
    const response = await askMao(text, 'Mustar');
    if (response) await speakInVoice(connection, response);
  }
});

client.once('ready', () => console.log(`[Hollow] ${client.user.tag} online`));
client.login(DISCORD_TOKEN);
