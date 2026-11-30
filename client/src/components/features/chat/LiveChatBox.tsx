import { useState } from 'react';
import { Send, Smile } from 'lucide-react';
import { Button, Input, ScrollArea } from '@/components/ui';
import { MockChatMessage } from '@/types/ui';

export interface LiveChatBoxProps {
  messages: MockChatMessage[];
  onSendMessage: (content: string) => void;
}

export function LiveChatBox({ messages, onSendMessage }: LiveChatBoxProps) {
  const [text, setText] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setText('');
  };

  return (
    <div className="flex h-full flex-col min-h-0">
      {/* Messages Stream */}
      <ScrollArea className="flex-1 p-3 space-y-2.5">
        {messages.map((msg) => {
          if (msg.type === 'SYSTEM') {
            return (
              <div key={msg.id} className="flex justify-center py-0.5">
                <span className="rounded-full bg-surface-elevated/90 border border-border px-3 py-0.5 text-[11px] text-text-muted text-center">
                  {msg.content}
                </span>
              </div>
            );
          }

          return (
            <div
              key={msg.id}
              className="rounded-lg bg-background/45 border border-border/60 px-3 py-2 space-y-0.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-primary-hover">@{msg.username}</span>
                <span className="font-mono text-[10px] text-text-subtle">{msg.timestamp}</span>
              </div>
              <p className="text-xs leading-relaxed text-text-secondary break-words">
                {msg.content}
              </p>
            </div>
          );
        })}
      </ScrollArea>

      {/* Message Input */}
      <form onSubmit={handleSubmit} className="border-t border-border p-3 space-y-1.5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Nhắn tin hoặc @username..."
              aria-label="Nhập tin nhắn"
              maxLength={300}
              className="h-9 pr-8 text-xs"
            />
            <button
              type="button"
              onClick={() => setText((prev) => `${prev} 🎧`.trimStart())}
              aria-label="Chèn biểu cảm"
              className="absolute right-2.5 top-2.5 text-text-subtle hover:text-accent cursor-pointer"
            >
              <Smile className="h-4 w-4" />
            </button>
          </div>
          <Button type="submit" variant="primary" size="icon" aria-label="Gửi tin nhắn" className="h-9 w-9 shrink-0">
            <Send className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-[10px] text-text-subtle">Hỗ trợ nhắc tên @username • Giới hạn 5 tin / 10s</p>
      </form>
    </div>
  );
}
