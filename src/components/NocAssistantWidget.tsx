import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  GripVertical,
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

interface Point {
  x: number;
  y: number;
}

const POS_STORAGE_KEY = 'netguard_assistant_pos_v3';
const TRIGGER_W = 68;
const TRIGGER_H = 34;
const EDGE_PAD = 12;

const INITIAL_ASSISTANT_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Halo Operator! Saya Asisten NetGuard NOC. Tanyakan kondisi ping pelanggan, gangguan ODP, tiket pending, atau panduan dasbor. Geser tombol ini ke mana saja jika perlu.',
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

function clampPoint(p: Point, w = TRIGGER_W, h = TRIGGER_H): Point {
  if (typeof window === 'undefined') return p;
  const maxX = Math.max(EDGE_PAD, window.innerWidth - w - EDGE_PAD);
  const maxY = Math.max(EDGE_PAD, window.innerHeight - h - EDGE_PAD);
  return {
    x: Math.min(maxX, Math.max(EDGE_PAD, p.x)),
    y: Math.min(maxY, Math.max(EDGE_PAD, p.y)),
  };
}

function getDefaultPosition(loggedIn: boolean): Point {
  if (typeof window === 'undefined') return { x: 20, y: 20 };
  if (!loggedIn) {
    // Login screen: compact bottom-right corner
    return clampPoint({
      x: window.innerWidth - TRIGGER_W - 18,
      y: window.innerHeight - TRIGGER_H - 18,
    });
  }
  // Dashboard: bottom-left of workspace so it never covers bottom-right "Kirim WA" or action buttons
  const isDesktop = window.innerWidth >= 1024;
  return clampPoint({
    x: isDesktop ? 274 : 14,
    y: isDesktop ? window.innerHeight - TRIGGER_H - 16 : window.innerHeight - TRIGGER_H - 72,
  });
}

export function NocAssistantWidget({
  loggedIn,
  activeTab,
  selectedNodeId,
  standaloneMode: _standaloneMode,
}: NocAssistantWidgetProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_ASSISTANT_MESSAGE]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedInput, setLastFailedInput] = useState<string | null>(null);

  const [hasCustomPos, setHasCustomPos] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(POS_STORAGE_KEY));
    } catch {
      return false;
    }
  });

  const [pos, setPos] = useState<Point>(() => {
    try {
      const saved = localStorage.getItem(POS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Point;
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return clampPoint(parsed);
        }
      }
    } catch {
      // ignore storage failure
    }
    return getDefaultPosition(loggedIn);
  });

  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startPointerX: number;
    startPointerY: number;
    startPosX: number;
    startPosY: number;
  }>({
    active: false,
    moved: false,
    startPointerX: 0,
    startPointerY: 0,
    startPosX: 0,
    startPosY: 0,
  });

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Re-apply smart default when switching login/dashboard unless user dragged manually
  useEffect(() => {
    if (!hasCustomPos) {
      setPos(getDefaultPosition(loggedIn));
    }
  }, [loggedIn, hasCustomPos]);

  // Keep inside viewport on window resize
  useEffect(() => {
    const onResize = () => {
      setPos((prev) => (hasCustomPos ? clampPoint(prev) : getDefaultPosition(loggedIn)));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [hasCustomPos, loggedIn]);

  // Global pointer drag listeners
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const d = dragStateRef.current;
      if (!d.active) return;
      const dx = e.clientX - d.startPointerX;
      const dy = e.clientY - d.startPointerY;
      if (!d.moved && Math.hypot(dx, dy) >= 5) {
        d.moved = true;
        setIsDragging(true);
      }
      if (d.moved) {
        const next = clampPoint({ x: d.startPosX + dx, y: d.startPosY + dy });
        setPos(next);
      }
    };

    const onPointerUp = () => {
      const d = dragStateRef.current;
      if (!d.active) return;
      d.active = false;
      if (d.moved) {
        setIsDragging(false);
        setHasCustomPos(true);
        setPos((latest) => {
          try {
            localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(latest));
          } catch {
            // ignore storage failure
          }
          return latest;
        });
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const startDrag = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      dragStateRef.current = {
        active: true,
        moved: false,
        startPointerX: e.clientX,
        startPointerY: e.clientY,
        startPosX: pos.x,
        startPosY: pos.y,
      };
    },
    [pos]
  );

  const handleTriggerClick = () => {
    if (dragStateRef.current.moved) {
      dragStateRef.current.moved = false;
      return;
    }
    setOpen((v) => !v);
  };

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

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          'Server backend Express tidak merespons API asisten. Pastikan server aktif lalu klik Coba Lagi.'
        );
      }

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

  // Compute safe panel position anchored near the trigger without clipping off-screen
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 720;
  const panelW = Math.min(352, viewportW - EDGE_PAD * 2);
  const panelH = Math.min(430, Math.round(viewportH * 0.72));
  const openAbove = pos.y > panelH + 24;
  const panelLeft = Math.min(
    Math.max(EDGE_PAD, pos.x),
    Math.max(EDGE_PAD, viewportW - panelW - EDGE_PAD)
  );
  const panelTop = openAbove
    ? Math.max(EDGE_PAD, pos.y - panelH - 10)
    : Math.min(viewportH - panelH - EDGE_PAD, pos.y + TRIGGER_H + 10);

  return (
    <>
      {open && (
        <section
          aria-label="Asisten Chatbot NetGuard NOC"
          style={{
            left: `${panelLeft}px`,
            top: `${panelTop}px`,
            width: `${panelW}px`,
            height: `${panelH}px`,
          }}
          className="fixed z-40 print:hidden flex flex-col rounded-2xl border border-[#3B2A6E] bg-[#0B0718] shadow-[0_20px_60px_rgba(5,3,10,0.92),0_0_28px_rgba(34,211,238,0.16)] overflow-hidden"
        >
          {/* Draggable Header */}
          <div
            onPointerDown={startDrag}
            title="Seret untuk memindahkan posisi asisten"
            className="flex items-center justify-between gap-2 border-b border-[#241A47] bg-[#100A24] px-3.5 py-2.5 cursor-grab active:cursor-grabbing select-none touch-none"
          >
            <div className="flex items-center gap-2 min-w-0">
              <GripVertical className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-cyan-400/40 bg-gradient-to-br from-cyan-500/20 to-fuchsia-500/25 text-cyan-300">
                <Bot className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-xs font-bold tracking-wide text-white truncate">
                  Asisten NetGuard NOC
                </h2>
                <p className="text-[10px] text-cyan-300/85 truncate">
                  Seret header untuk geser posisi
                </p>
              </div>
            </div>
            <div
              className="flex items-center gap-1"
              onPointerDown={(e) => e.stopPropagation()}
            >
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
            className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2.5 text-xs"
          >
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[86%] rounded-2xl px-3 py-2 leading-relaxed whitespace-pre-wrap ${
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
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-[#2C2054] bg-[#140E2A] px-3 py-2 text-slate-300">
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
            <div className="border-t border-[#201642] bg-[#0E0920] px-2.5 py-1.5 flex flex-wrap gap-1.5">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#32235C] bg-[#160F2E] px-2 py-1 text-[10px] font-medium text-cyan-200 hover:border-cyan-400/60 hover:text-white transition-colors"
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
            className="border-t border-[#241A47] bg-[#080514] p-2 flex items-center gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Tanya ping, ODP, atau bantuan..."
              disabled={loading}
              maxLength={1000}
              className="flex-1 rounded-xl border border-[#32235C] bg-[#120C27] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Kirim pesan"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-[#05030A] font-bold hover:brightness-110 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
            </button>
          </form>
        </section>
      )}

      {/* Compact Draggable Floating Trigger */}
      <button
        type="button"
        onPointerDown={startDrag}
        onClick={handleTriggerClick}
        aria-label={open ? 'Tutup Asisten AI' : 'Buka Asisten AI (bisa digeser)'}
        aria-expanded={open}
        title="Klik untuk buka Asisten AI · Seret untuk memindahkan posisi"
        style={{ left: `${pos.x}px`, top: `${pos.y}px`, height: `${TRIGGER_H}px` }}
        className={`fixed z-40 print:hidden inline-flex items-center gap-1 rounded-full border border-cyan-400/45 bg-[#120B29] pl-1 pr-2 text-[10px] font-semibold text-white shadow-[0_8px_22px_rgba(5,3,10,0.85),0_0_14px_rgba(34,211,238,0.18)] hover:border-cyan-300 select-none touch-none ${
          isDragging ? 'cursor-grabbing scale-105 border-fuchsia-400' : 'cursor-grab transition-colors'
        }`}
      >
        <span className="pointer-events-none flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-fuchsia-500 text-[#05030A] shrink-0">
          {open ? <X className="h-3 w-3" /> : <Bot className="h-3 w-3" />}
        </span>
        <span className="pointer-events-none tracking-wide">{open ? 'Tutup' : 'AI'}</span>
        <GripVertical className="pointer-events-none h-3 w-3 text-slate-400 shrink-0" />
      </button>
    </>
  );
}
