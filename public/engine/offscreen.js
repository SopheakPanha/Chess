// Chess Coach engine page (offscreen document).
// Runs Stockfish in a Web Worker and answers ENGINE_ANALYZE / ENGINE_STOP
// requests that the background worker sends over a port. Plain JavaScript on purpose: it is
// copied as-is into the extension, so it works the same in dev and production.
// Message shapes are typed in src/shared/messages.ts.

class StockfishEngine {
  constructor(scriptUrl) {
    this.worker = new Worker(scriptUrl);
    this.queue = [];
    this.current = null;
    this.multipv = 1;
    this.worker.onmessage = (event) => this.onLine(String(event.data));
    this.ready = new Promise((resolve) => {
      const onReady = (event) => {
        if (String(event.data) === 'readyok') {
          this.worker.removeEventListener('message', onReady);
          resolve();
        }
      };
      this.worker.addEventListener('message', onReady);
    });
    this.send('uci');
    this.send('setoption name Hash value 32');
    this.send('isready');
  }

  /** Queues a search. Resolves with { analysis, cancelled }. */
  analyze(id, fen, movetimeMs, multipv) {
    return new Promise((resolve) => {
      this.queue.push({ id, fen, movetimeMs, multipv, cancelled: false, lines: new Map(), resolve });
      this.pump();
    });
  }

  stop(id) {
    const index = this.queue.findIndex((job) => job.id === id);
    if (index >= 0) {
      const [job] = this.queue.splice(index, 1);
      job.resolve({ analysis: this.toAnalysis(job), cancelled: true });
    } else if (this.current && this.current.id === id) {
      this.current.cancelled = true;
      this.send('stop');
    }
  }

  async pump() {
    if (this.current || this.queue.length === 0) return;
    await this.ready;
    if (this.current || this.queue.length === 0) return;
    const job = this.queue.shift();
    this.current = job;
    if (job.multipv !== this.multipv) {
      this.send(`setoption name MultiPV value ${job.multipv}`);
      this.multipv = job.multipv;
    }
    this.send(`position fen ${job.fen}`);
    this.send(`go movetime ${job.movetimeMs}`);
  }

  onLine(line) {
    const job = this.current;
    if (!job) return;
    if (line.startsWith('info') && line.includes(' pv ')) {
      const parsed = parseInfo(line);
      if (parsed) job.lines.set(parsed.multipv, parsed);
    } else if (line.startsWith('bestmove')) {
      this.current = null;
      job.resolve({ analysis: this.toAnalysis(job), cancelled: job.cancelled });
      this.pump();
    }
  }

  toAnalysis(job) {
    const lines = [...job.lines.values()].sort((a, b) => a.multipv - b.multipv);
    return { fen: job.fen, depth: lines[0] ? lines[0].depth : 0, movetimeMs: job.movetimeMs, lines };
  }

  send(command) {
    this.worker.postMessage(command);
  }
}

/** Parses "info depth 14 ... multipv 2 score cp -31 ... pv e7e5 g1f3". */
function parseInfo(line) {
  if (line.includes('lowerbound') || line.includes('upperbound')) return null;
  const tokens = line.split(' ');
  const get = (key) => {
    const i = tokens.indexOf(key);
    return i >= 0 ? tokens[i + 1] : undefined;
  };
  const scoreIndex = tokens.indexOf('score');
  const pvIndex = tokens.indexOf('pv');
  if (scoreIndex < 0 || pvIndex < 0) return null;
  const kind = tokens[scoreIndex + 1];
  const value = Number(tokens[scoreIndex + 2]);
  return {
    multipv: Number(get('multipv') || 1),
    depth: Number(get('depth') || 0),
    cp: kind === 'cp' ? value : null,
    mate: kind === 'mate' ? value : null,
    pv: tokens.slice(pvIndex + 1).filter(Boolean),
  };
}

const engine = new StockfishEngine(chrome.runtime.getURL('stockfish/stockfish.js'));

// Talk to the background worker over a long-lived port. If the worker
// restarts (Chrome stops idle workers), reconnect.
let port = null;

function onMessage(message) {
  if (!message || message.target !== 'offscreen') return;
  if (message.type === 'ENGINE_ANALYZE') {
    engine
      .analyze(message.jobId, message.fen, message.movetimeMs, message.multipv)
      .then(({ analysis, cancelled }) => reply(message.jobId, { ok: true, analysis, cancelled }))
      .catch((error) => reply(message.jobId, { ok: false, error: String(error) }));
  } else if (message.type === 'ENGINE_STOP') {
    engine.stop(message.jobId);
  }
}

function reply(jobId, response) {
  try {
    port.postMessage({ jobId, response });
  } catch {
    // The worker restarted mid-search; it will ask again.
  }
}

function connect() {
  port = chrome.runtime.connect({ name: 'engine' });
  port.onMessage.addListener(onMessage);
  port.onDisconnect.addListener(() => setTimeout(connect, 200));
}

connect();
