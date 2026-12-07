import { cardViews } from '../config/cards';
import type { Card } from '../types/care';
import type { ChatReply, Message } from '../types/chat';

export function isChatReply(value: unknown): value is ChatReply {
  return (
    !!value &&
    typeof value === 'object' &&
    'reply' in value &&
    typeof value.reply === 'string' &&
    'results' in value &&
    Array.isArray(value.results)
  );
}

export function presentReply(data: ChatReply) {
  const notes = new Map<string, string>();
  const signals = new Map<string, { text: string; priority: number }>();
  let card: Card | undefined;
  for (const {
    tool,
    structuredContent: result,
    is_error: isError,
  } of data.results) {
    if (isError)
      notes.set(
        `error:${tool}`,
        result?.error?.message ||
          'A care-record operation could not be completed.',
      );
    if (!result) continue;
    for (const flag of result.red_flags ?? []) {
      if (typeof flag.recommended_wording !== 'string') continue;
      const priority =
        flag.level === 'emergency' ? 3 : flag.level === 'urgent' ? 2 : 1;
      signals.set(flag.rule_id, { text: flag.recommended_wording, priority });
    }
    for (const follow of result.follow_up ?? []) {
      if (typeof follow.question === 'string')
        notes.set(`question:${follow.field}`, follow.question);
    }
    if (result.includes_sample_data)
      notes.set('sample', 'Includes sample data for demo');
    switch (result.notification_status?.state) {
      case 'sent':
        notes.set(
          'notification',
          'Notification accepted by the provider. Delivery and reading are unconfirmed.',
        );
        break;
      case 'failed':
      case 'uncertain':
        notes.set(
          'notification',
          'Family notification is not confirmed. Do not assume anyone was notified.',
        );
        break;
      case 'queued':
        notes.set(
          'notification',
          'Notification queued; sending is not yet confirmed.',
        );
        break;
    }
    if (Object.hasOwn(cardViews, tool) && result.schema_version === '1.0') {
      card = { tool: tool as Card['tool'], result };
    }
  }
  const followUp = Array.isArray(data.follow_up)
    ? data.follow_up
    : data.follow_up?.questions;
  for (const follow of followUp ?? []) {
    if (typeof follow.question === 'string')
      notes.set(`question:${follow.field}`, follow.question);
  }
  let firstQuestionSeen = false;
  for (const [key, question] of notes) {
    if (!key.startsWith('question:')) continue;
    if (firstQuestionSeen || data.reply.includes(question)) notes.delete(key);
    firstQuestionSeen = true;
  }
  const sortedSignals = [...signals.values()]
    .sort((a, b) => b.priority - a.priority)
    .map((signal) => signal.text);
  const signalText = [...new Set(sortedSignals)];
  const message: Message = {
    role: 'assistant',
    text: data.reply
      .split('\n')
      .filter((line) => !signalText.includes(line.trim()))
      .join('\n')
      .trim(),
    signals: signalText,
    notes: [...notes.values()],
  };
  return { message, card };
}
