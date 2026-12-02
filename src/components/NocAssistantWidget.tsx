import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { ActiveTab } from './Sidebar';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

interface NocAssistantWidgetProps {
  loggedIn: boolean;
  activeTab: ActiveTab;
  selectedNodeId: string;
  standaloneMode: boolean;
}

const INITIAL_ASSISTANT_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Halo Operator! Saya Asisten NetGuard NOC. Tanyakan kondisi ping pelanggan, penyebab gangguan ODP, tiket/struk pending, atau panduan penggunaan dasbor di sini.',
  createdAt: new Date().toISOString(),
};

function renderFormattedContent(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-[#090616] px-1 py-0.5 font-mono text-[11px] text-cyan-300"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function NocAssistantWidget({
  loggedIn,
  activeTab,
  selectedNodeId,
  standaloneMode,
}: NocAssistantWidgetProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_ASSISTANT_MESSAGE]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedInput, setLastFailedInput] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, loading, open]);

  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(timer);
    }
  }, [open]);

  const quickPrompts = loggedIn
    ? [
        'Ringkas gangguan aktif saat ini',
        'Kenapa Klinik Sehat Sentosa putus?',
        'Cara kerja auto-lapor CS',
      ]
    : [
        'Cara masuk ke dasbor NOC',
        'Apa fungsi NetGuard NOC?',
        'Bagaimana deteksi dini bekerja?',
      ];

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || loading) return;

    if (standaloneMode) {
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: trimmed,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setInput('');
      setError('Mode statis tanpa server backend aktif. Jalankan server Express agar Asisten AI dapat terhubung.');
      return;
    }

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setError(null);
    setLastFailedInput(null);
    setLoading(true);

    try {
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory
            .filter((m) => m.id !== 'welcome')
            .map((m) => ({ role: m.role, content: m.content })),
          context: {
            loggedIn,
            activeTab,
            selectedNodeId,
          },
        }),
      });

      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'Gagal mendapatkan respons dari Asisten NOC.');
      }

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Koneksi ke Asisten NOC terputus. Coba lagi.';
      setError(msg);
      setLastFailedInput(trimmed);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleResetChat = () => {
    setMessages([INITIAL_ASSISTANT_MESSAGE]);
    setError(null);
    setLastFailedInput(null);
  };

  const positionClass = loggedIn
    ? 'bottom-20 right-4 lg:bottom-6 lg:right-6'
    : 'bottom-5 right-4 sm:bottom-6 sm:right-6';

  return (
    <div className={`fixed ${positionClass} z-40 print:hidden flex flex-col items-end gap-3`}>
      {open && (
        <section
          aria-label="Asisten Chatbot NetGuard NOC"
          className="w-[calc(100vw-2rem)] sm:w-[376px] h-[470px] max-h-[76vh] flex flex-col rounded-2xl border border-[#3B2A6E] bg-[#0B0718] shadow-[0_20px_60px_rgba(5,3,10,0.92),0_0_28px_rgba(34,211,238,0.16)] overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[#241A47] bg-[#100A24] px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-400/40 bg-gradient-to-br from-cyan-500/20 to-fuchsia-500/25 text-cyan-300">
                <Bot className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-xs font-bold tracking-wide text-white truncate">
                  Asisten NetGuard NOC
                </h2>
                <p className="text-[10px] text-cyan-300/85 truncate">
                  Diagnosa Gangguan &amp; Panduan Operasional
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleResetChat}
                title="Bersihkan percakapan"
                aria-label="Bersihkan percakapan"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-[#1A1236] hover:text-cyan-300 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Tutup asisten"
                aria-label="Tutup asisten"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-[#1A1236] hover:text-white transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3 text-xs"
          >
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap ${
                      isUser
                        ? 'rounded-br-sm bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] text-white font-medium shadow-[0_4px_18px_rgba(217,70,239,0.28)]'
                        : 'rounded-bl-sm border border-[#2C2054] bg-[#140E2A] text-slate-200'
                    }`}
                  >
                    {isUser ? msg.content : renderFormattedContent(msg.content)}
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-[#2C2054] bg-[#140E2A] px-3.5 py-2.5 text-slate-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
                  <span>Menganalisis telemetri NOC...</span>
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 p-2.5 text-[11px] text-rose-200 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                  <span>{error}</span>
                </div>
                {lastFailedInput && (
                  <button
                    type="button"
                    onClick={() => void sendMessage(lastFailedInput)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-900/40 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-rose-800/60"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Coba Lagi</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Quick Prompts */}
          {messages.length <= 2 && !loading && (
            <div className="border-t border-[#201642] bg-[#0E0920] px-3 py-2 flex flex-wrap gap-1.5">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#32235C] bg-[#160F2E] px-2.5 py-1 text-[10px] font-medium text-cyan-200 hover:border-cyan-400/60 hover:text-white transition-colors"
                >
                  <Sparkles className="h-2.5 w-2.5 text-fuchsia-400 shrink-0" />
                  <span>{prompt}</span>
                </button>
              ))}
            </div>
          )}

          {/* Input Form */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-[#241A47] bg-[#080514] p-2.5 flex items-center gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Tanya status ping, gangguan ODP, atau bantuan..."
              disabled={loading}
              maxLength={1000}
              className="flex-1 rounded-xl border border-[#32235C] bg-[#120C27] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Kirim pesan"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-[#05030A] font-bold hover:brightness-110 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </form>
        </section>
      )}

      {/* Floating Corner Trigger */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Tutup Asisten NOC' : 'Buka Asisten NOC'}
        aria-expanded={open}
        className="group inline-flex items-center gap-2.5 rounded-full border border-cyan-400/45 bg-gradient-to-r from-[#130C2B] via-[#1B103D] to-[#261147] px-4 py-2.5 text-xs font-semibold text-white shadow-[0_10px_32px_rgba(5,3,10,0.85),0_0_24px_rgba(34,211,238,0.22)] hover:border-cyan-300 transition-all"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-fuchsia-500 text-[#05030A]">
          {open ? <X className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
        </span>
        <span className="hidden sm:inline tracking-wide">
          {open ? 'Tutup Asisten' : 'Asisten NOC'}
        </span>
      </button>
    </div>
  );
}
