import { useEffect, useRef, useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  Clock3,
  MessageSquare,
  Phone,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import advisorOrb from "@/assets/sales-advisor-orb.png.asset.json";
import advisorRobot from "@/assets/sales-advisor-robot.png.asset.json";
import { askSalesAdvisor } from "@/lib/sales-advisor.functions";
import {
  advisorNumber,
  advisorQuestions,
  type AdvisorAnswer,
  type AdvisorSource,
} from "@/lib/sales-advisor-model";
import "./sales-advisor.css";

type Turn = { id: string; question: string; result?: AdvisorAnswer; starred: boolean };
type View = "home" | "chat" | "voice";

function SourceLink({ source, onFollow }: { source: AdvisorSource; onFollow: () => void }) {
  const label =
    source.label === "Unified Inbox" && source.reference ? "Open conversation" : source.label;
  if (source.module === "social-media")
    return (
      <Link to="/social-media" onClick={onFollow} className="advisor-source">
        {label}
        <ArrowUpRight size={12} />
      </Link>
    );
  return (
    <Link
      to="/modules/$module"
      params={{ module: source.module }}
      search={source.reference ? { q: source.reference } : {}}
      onClick={onFollow}
      className="advisor-source"
    >
      {label}
      <ArrowUpRight size={12} />
    </Link>
  );
}

function AdvisorOrb({ className }: { className: string }) {
  return (
    <img
      className={className}
      src={advisorOrb.url}
      alt=""
      width={736}
      height={736}
      aria-hidden="true"
    />
  );
}

export default function SalesAdvisor({ staffName }: { staffName: string }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("home");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [highlight, setHighlight] = useState<string>();
  const pending = useRef(false);
  const messages = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const ask = useServerFn(askSalesAdvisor);
  const firstName = staffName.trim().split(/\s+/, 1)[0];

  useEffect(() => {
    if (!open || view !== "chat") return;
    const target = highlight && document.getElementById(`advisor-turn-${highlight}`);
    if (target) target.scrollIntoView({ block: "nearest" });
    else messages.current?.scrollTo({ top: messages.current.scrollHeight });
  }, [open, view, highlight, turns]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = question.trim();
    if (!text || pending.current) return;
    pending.current = true;
    setBusy(true);
    setHighlight(undefined);
    setQuestion("");
    const id = crypto.randomUUID();
    setTurns((current) => [...current.slice(-29), { id, question: text, starred: false }]);
    let result: AdvisorAnswer;
    try {
      result = await ask({
        data: {
          question: text,
          previousQuestions: turns
            .filter((turn) => turn.result?.ok)
            .slice(-5)
            .map((turn) => turn.question),
        },
      });
    } catch {
      result = {
        ok: false,
        error: "Could not reach the Sales Advisor. Check your staff session and try again.",
      };
    }
    setTurns((current) => current.map((turn) => (turn.id === id ? { ...turn, result } : turn)));
    pending.current = false;
    setBusy(false);
  }

  function startChat(text?: string) {
    setHighlight(undefined);
    if (text) setQuestion(text);
    setView("chat");
    requestAnimationFrame(() => input.current?.focus());
  }

  function showTurn(id: string) {
    setHighlight(id);
    setView("chat");
  }

  const recent = [...turns]
    .reverse()
    .sort((a, b) => Number(b.starred) - Number(a.starred))
    .slice(0, 4);
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(visible) => {
        setOpen(visible);
        if (!visible) setView("home");
      }}
    >
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="advisor-launcher"
          aria-label="Open Sales Advisor"
          aria-describedby="advisor-launcher-greeting"
        >
          <span id="advisor-launcher-greeting" className="advisor-launcher-greeting">
            Hi, How can I help?
          </span>
          <img
            className="advisor-launcher-orb"
            src={advisorRobot.url}
            alt=""
            width={512}
            height={512}
            aria-hidden="true"
          />
          <span className="advisor-launcher-status" aria-hidden="true" />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="advisor-backdrop" />
        <Dialog.Content className="advisor-popover">
          <header className="advisor-header">
            {view !== "home" && (
              <button
                type="button"
                className="advisor-icon-button"
                aria-label="Back to advisor home"
                onClick={() => setView("home")}
              >
                <ArrowLeft size={18} />
              </button>
            )}
            <div className="advisor-avatar">
              <AdvisorOrb className="advisor-avatar-image" />
            </div>
            <div className="advisor-heading">
              <Dialog.Title>Sales Advisor</Dialog.Title>
              <Dialog.Description>
                <span className="advisor-online-dot" aria-hidden="true" />
                Online · Staff assistant
              </Dialog.Description>
            </div>
            <Dialog.Close
              className="advisor-icon-button advisor-close"
              aria-label="Close Sales Advisor"
            >
              <X size={19} />
            </Dialog.Close>
          </header>

          {view === "home" && (
            <div className="advisor-home">
              <div className="advisor-home-intro">
                <span className="advisor-eyebrow">
                  <Sparkles size={13} /> PERSONAL AI ASSISTANT
                </span>
                <h2>
                  How may I help
                  <br />
                  you today?
                </h2>
                <p>
                  {firstName ? `Hi ${firstName}, ` : ""}get clear answers from your Command Centre.
                </p>
              </div>
              <div className="advisor-mode-grid">
                <button
                  type="button"
                  className="advisor-mode advisor-mode-chat"
                  onClick={() => startChat()}
                >
                  <span className="advisor-mode-icon">
                    <MessageSquare size={20} />
                  </span>
                  <ArrowUpRight className="advisor-mode-arrow" size={17} />
                  <span className="advisor-mode-title">
                    Chat with
                    <br />
                    Advisor
                  </span>
                  <span className="advisor-mode-caption">Workspace answers</span>
                </button>
                <div className="advisor-mode-side">
                  <button
                    type="button"
                    className="advisor-mode advisor-mode-talk"
                    onClick={() => setView("voice")}
                  >
                    <span className="advisor-mode-icon">
                      <Phone size={17} />
                    </span>
                    <ArrowUpRight className="advisor-mode-arrow" size={15} />
                    <span className="advisor-mode-title">Talk with Advisor</span>
                    <span className="advisor-mode-caption">Voice support</span>
                  </button>
                  <button
                    type="button"
                    className="advisor-mode advisor-mode-insights"
                    onClick={() => startChat("Summarize our sales pipeline and open enquiries.")}
                  >
                    <span className="advisor-mode-icon">
                      <BarChart3 size={17} />
                    </span>
                    <ArrowUpRight className="advisor-mode-arrow" size={15} />
                    <span className="advisor-mode-title">Sales snapshot</span>
                    <span className="advisor-mode-caption">Pipeline overview</span>
                  </button>
                </div>
              </div>
              <section className="advisor-section" aria-label="Suggested questions">
                <div className="advisor-section-head">
                  <h3>Try asking</h3>
                  <span>Quick prompts</span>
                </div>
                {advisorQuestions.map((text) => (
                  <button
                    className="advisor-list-item"
                    type="button"
                    key={text}
                    onClick={() => startChat(text)}
                  >
                    <MessageSquare size={15} />
                    <span>{text}</span>
                    <ArrowUpRight size={13} />
                  </button>
                ))}
              </section>
              <section className="advisor-section" aria-label="Message history">
                <div className="advisor-section-head">
                  <h3>Recent conversations</h3>
                  {turns.length > 0 && (
                    <button type="button" onClick={() => startChat()}>
                      View chat
                    </button>
                  )}
                </div>
                {recent.length === 0 && (
                  <p className="advisor-empty">Your questions appear here during this session.</p>
                )}
                {recent.map((turn) => (
                  <button
                    className="advisor-list-item"
                    type="button"
                    key={turn.id}
                    onClick={() => showTurn(turn.id)}
                  >
                    {turn.starred ? (
                      <Star size={15} className="advisor-starred" />
                    ) : (
                      <Clock3 size={15} />
                    )}
                    <span>{turn.question}</span>
                    <ArrowUpRight size={13} />
                  </button>
                ))}
              </section>
            </div>
          )}

          {view === "chat" && (
            <>
              <div
                ref={messages}
                className="advisor-messages"
                role="log"
                aria-label="Advisor conversation"
                aria-live="polite"
                aria-busy={busy}
              >
                {!turns.length && (
                  <div className="advisor-chat-empty">
                    <AdvisorOrb className="advisor-chat-empty-orb" />
                    <h3>What would you like to know?</h3>
                    <p>
                      Ask about enquiries, customers, quotes, follow-ups or your sales pipeline.
                    </p>
                    <div className="advisor-prompt-list">
                      {advisorQuestions.slice(0, 2).map((text) => (
                        <button
                          type="button"
                          className="advisor-prompt-chip"
                          key={text}
                          onClick={() => startChat(text)}
                        >
                          <span>{text}</span>
                          <ArrowUpRight size={13} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {turns.map((turn) => (
                  <article id={`advisor-turn-${turn.id}`} key={turn.id} className="advisor-turn">
                    <div className="advisor-question">
                      <span>{turn.question}</span>
                      <button
                        type="button"
                        className={`advisor-icon-button ${turn.starred ? "advisor-starred" : ""}`}
                        aria-label={turn.starred ? "Unstar question" : "Star question"}
                        aria-pressed={turn.starred}
                        onClick={() =>
                          setTurns((current) =>
                            current.map((item) =>
                              item.id === turn.id ? { ...item, starred: !item.starred } : item,
                            ),
                          )
                        }
                      >
                        <Star size={15} fill={turn.starred ? "currentColor" : "none"} />
                      </button>
                    </div>
                    <div className="advisor-response">
                      <AdvisorOrb className="advisor-response-avatar" />
                      {turn.result ? (
                        <div className="advisor-answer">
                          <span className="advisor-answer-label">Sales Advisor</span>
                          <p>{turn.result.ok ? turn.result.answer : turn.result.error}</p>
                          {turn.result.ok && turn.result.sources.length > 0 && (
                            <div className="advisor-sources" aria-label="Command Centre sources">
                              {turn.result.sources.map((source) => (
                                <SourceLink
                                  key={`${source.module}:${source.reference ?? ""}`}
                                  source={source}
                                  onFollow={() => {
                                    setOpen(false);
                                    setView("home");
                                  }}
                                />
                              ))}
                            </div>
                          )}
                          {!turn.result.ok && (
                            <button
                              type="button"
                              className="advisor-retry"
                              onClick={() => startChat(turn.question)}
                            >
                              Use this question again
                            </button>
                          )}
                        </div>
                      ) : (
                        <div
                          className="advisor-typing"
                          role="status"
                          aria-label="Sales Advisor is typing"
                        >
                          <span>Sales Advisor is typing</span>
                          <span className="advisor-typing-dots" aria-hidden="true">
                            <i />
                            <i />
                            <i />
                          </span>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
              <form className="advisor-composer" onSubmit={(event) => void send(event)}>
                <div className="advisor-composer-box">
                  <textarea
                    ref={input}
                    value={question}
                    rows={2}
                    aria-label="Ask the Sales Advisor"
                    placeholder="Ask Sales360 AI anything…"
                    maxLength={1500}
                    onChange={(event) => setQuestion(event.target.value)}
                  />
                  <button
                    type="submit"
                    aria-label="Send question"
                    disabled={busy || !question.trim()}
                  >
                    <ArrowUp size={19} />
                  </button>
                </div>
                <p>Answers use only your permitted workspace data.</p>
              </form>
            </>
          )}

          {view === "voice" && (
            <div className="advisor-voice">
              <div className="advisor-voice-icon">
                <AdvisorOrb className="advisor-voice-orb" />
                <span>
                  <Phone size={19} strokeWidth={1.8} />
                </span>
              </div>
              <span className="advisor-eyebrow">VOICE ASSISTANT</span>
              <h2>Talk with your Sales Advisor</h2>
              <p className="advisor-number">+91 80 6427 8700</p>
              <a className="advisor-dial" href={`tel:${advisorNumber}`}>
                <Phone size={17} />
                Open phone dialer
              </a>
              <p className="advisor-empty">
                For lead lookups, follow the staff verification instructions during the call.
              </p>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
