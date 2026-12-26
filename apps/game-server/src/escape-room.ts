import { type Client, CloseCode, ErrorCode, Room, ServerError } from '@colyseus/core';
import { z } from 'zod';
import { chatText, ESCAPE_CHAT, escapeAction, EscapeGame } from '@ai-tutor/content-schema';
import { checkText } from '@ai-tutor/content-schema/text-filter';
import { api } from './api.ts';
import { newCode } from './battle-room.ts';
import { timing } from './config.ts';
import { type Player, verifyToken } from './token.ts';

const chatReport = z.object({
  id: z.number().int(),
  reason: z.string().min(1).max(20),
  note: z.string().max(1000).default(''),
});
const options = z.object({ room: z.string().min(1).max(40) });
const idOf = (client: Client) => (client.auth as Player).sub;

/**
 * One co-op escape. The rules live in EscapeGame; this class adds connections and the clock.
 * Every change sends each player their own `state`, which holds only the clues that player may see.
 * A finished run is reported to the API once. A run that is cut off by a server restart is lost.
 */
export class EscapeRoom extends Room {
  patchRate = null; // no synced state: views differ per player
  maxMessagesPerSecond = 10;
  protected game!: EscapeGame;
  protected clients_ = new Map<string, Client>();
  private reported = false;

  static onAuth = verifyToken;

  async onCreate(raw: unknown) {
    const p = options.safeParse(raw);
    if (!p.success) throw new ServerError(ErrorCode.APPLICATION_ERROR, 'bad room');
    const room = await api.escape(p.data.room).catch((e: Error) => {
      throw new ServerError(ErrorCode.APPLICATION_ERROR, e.message);
    });
    this.roomId = await newCode();
    this.game = new EscapeGame(room);
    this.onMessage('action', (client, msg) => this.action(client, msg));
    this.clock.setInterval(() => this.game.tick(Date.now()) && this.show(), 500);
  }

  private action(client: Client, raw: unknown) {
    const a = escapeAction.safeParse(raw);
    if (!a.success || !this.game.act(idOf(client), a.data, Date.now())) return;
    if (a.data.type === 'start') void this.setPrivate(true); // from now on only with the code
    this.show();
  }

  protected show() {
    if (this.game.over && !this.reported) {
      this.reported = true;
      api
        .escapeRun({ id: crypto.randomUUID(), ...this.game.result() })
        .catch((e: Error) => console.error('escape run not stored:', e.message));
    }
    for (const [id, client] of this.clients_) client.send('state', this.game.view(id, Date.now()));
  }

  onJoin(client: Client) {
    const id = idOf(client);
    if (this.clients_.has(id)) throw new ServerError(ErrorCode.APPLICATION_ERROR, 'self');
    if (!this.game.join(id)) throw new ServerError(ErrorCode.APPLICATION_ERROR, 'full');
    this.clients_.set(id, client);
    this.clock.setTimeout(() => this.show(), 50); // after the join handshake, or the client drops the message
  }

  onDrop(client: Client) {
    const id = idOf(client);
    this.clients_.delete(id);
    this.game.away(id);
    this.show();
    // A phone drops the connection while its owner is in another app, sending the code to friends.
    const wait = this.game.phase === 'lobby' ? timing.friendWait : timing.reconnect;
    this.allowReconnection(client, wait / 1000).catch(() => {}); // then onLeave
  }

  onReconnect(client: Client) {
    const id = idOf(client);
    this.clients_.set(id, client);
    this.game.join(id);
    this.clock.setTimeout(() => this.show(), 50);
  }

  onLeave(client: Client) {
    const id = idOf(client);
    // the same player may have come back with the code on a new connection
    if (this.clients_.has(id) && this.clients_.get(id) !== client) return;
    this.clients_.delete(id);
    this.game.leave(id);
    this.show();
    if (this.game.empty) void this.disconnect(CloseCode.CONSENTED).catch(() => {});
  }
}

/**
 * The same game for a team of friends: never offered to strangers, reachable by code only.
 * Only here may players write free text, and only community members send or see it.
 */
export class PrivateEscapeRoom extends EscapeRoom {
  private readonly run = crypto.randomUUID();
  private lines: { id: number; by: string; at: number; text: string }[] = [];
  private lastLine = 0;

  async onCreate(raw: unknown) {
    await super.onCreate(raw);
    void this.setPrivate(true);
    this.onMessage('chat', (client, msg) => this.chat(client, msg));
    this.onMessage('chat-report', (client, msg) => this.report(client, msg));
  }

  protected show() {
    super.show();
    this.showChat(); // numbers in the team change in the lobby, and who comes back needs the lines
  }

  private showChat() {
    const lines = this.lines.map(({ id, by, text }) => ({ id, n: this.game.numberOf(by), text }));
    for (const client of this.clients_.values())
      if ((client.auth as Player).chat) client.send('chat', lines);
  }

  private chat(client: Client, raw: unknown) {
    const text = chatText.safeParse(raw);
    if (!(client.auth as Player).chat || !text.success) return;
    const by = idOf(client);
    const now = Date.now();
    if (
      this.lines.filter((l) => l.by === by && now - l.at < 10_000).length >=
      ESCAPE_CHAT.perTenSeconds
    )
      return client.send('chat-refused', ['limit']);
    // As in private messages: doubtful text is refused, a cry for help is delivered and moderators see it.
    const { reasons } = checkText(text.data);
    const refused = reasons.filter((r) => r !== 'distress');
    if (refused.length) return client.send('chat-refused', refused);
    const line = { id: ++this.lastLine, by, at: now, text: text.data };
    this.lines = [...this.lines, line].slice(-ESCAPE_CHAT.keep);
    if (reasons.length) {
      client.send('chat-help', true);
      this.tell(line, null, 'distress', '');
    }
    this.showChat();
  }

  private report(client: Client, raw: unknown) {
    const p = chatReport.safeParse(raw);
    const line = p.success && this.lines.find((l) => l.id === p.data.id);
    if (!line || !(client.auth as Player).chat || line.by === idOf(client)) return;
    this.tell(line, idOf(client), p.data.reason, p.data.note);
  }

  private tell(
    line: { id: number; by: string; text: string },
    reporter: string | null,
    reason: string,
    note: string,
  ) {
    api
      .chatReport({
        target: `${this.run}:${line.id}`,
        ...{ author: line.by, reporter, reason, note, quote: line.text },
      })
      .catch((e: Error) => console.error('chat report not stored:', e.message));
  }
}
