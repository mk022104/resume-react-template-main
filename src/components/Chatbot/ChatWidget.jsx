import React, { useEffect, useRef, useState } from 'react';
import { getAssistantReply } from './portfolioKnowledge';
import './ChatWidget.css';
import { trackPortfolioEvent } from '../Analytics/plausibleAnalyticsUtils';
import { CHAT_WELCOME_MESSAGE } from '../../constants';

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([
    { id: 1, role: 'bot', text: CHAT_WELCOME_MESSAGE },
  ]);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, open, loading]);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  const sendMessage = async (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;

    const userMsg = { id: Date.now(), role: 'user', text };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const reply = await getAssistantReply(text);
      trackPortfolioEvent('chatbot_message_sent', {
        result: 'success',
      });
      setMessages((prev) => [
        ...prev,
        { id: Date.now() + 1, role: 'bot', text: reply },
      ]);
    } catch (err) {
      trackPortfolioEvent('chatbot_message_sent', {
        result: 'failure',
      });
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          role: 'bot',
          text: 'Something went wrong answering that. Please try again.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="chat-fab"
        onClick={() => {
          setOpen((v) => !v);
          trackPortfolioEvent('chatbot_opened', {
            action: open ? 'close' : 'open',
          });
        }}
        aria-label={open ? 'Close chat' : 'Open chat'}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M4 6a3 3 0 013-3h10a3 3 0 013 3v8a3 3 0 01-3 3H9l-4 3v-3a3 3 0 01-3-3V6z"
            fill="white"
          />
        </svg>
        <span className="chat-fab-label">Chat assistant</span>
      </button>

      {open && (
        <div className="chat-panel" role="dialog" aria-label="Portfolio chatbot">
          <div className="chat-header">
            <div className="chat-header-copy">
              <span className="chat-header-kicker">Portfolio guide</span>
              <div className="chat-title">Chat assistant</div>
              <div className="chat-subtitle">Madhukar + general (ChatGPT-style)</div>
            </div>
            <span className="chat-online-status">
              <span aria-hidden="true" /> Online
            </span>
            <button
              type="button"
              className="chat-close"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
            >
              &times;
            </button>
          </div>

          <div className="chat-messages" ref={listRef}>
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={
                  msg.role === 'user'
                    ? 'chat-bubble chat-bubble-user'
                    : 'chat-bubble chat-bubble-bot'
                }
              >
                {msg.text}
              </div>
            ))}
            {loading && (
              <div className="chat-bubble chat-bubble-bot chat-typing">
                Thinking…
              </div>
            )}
          </div>

          <form className="chat-form" onSubmit={sendMessage}>
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask anything like ChatGPT…"
              className="chat-input"
              maxLength={500}
              autoComplete="off"
              disabled={loading}
            />
            <button type="submit" className="chat-send" disabled={loading}>
              <span>Send</span>
              <span className="chat-send-icon" aria-hidden="true">↗</span>
            </button>
          </form>
        </div>
      )}
    </>
  );
}
