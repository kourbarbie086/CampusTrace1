import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { chatsApi } from '../utils/api';
import { useRealtimeEvents } from '../utils/useRealtimeEvents';
import { formatDate, formatTime } from '../utils/helpers';
import './ChatPage.css';

const ChatPage = () => {
  const { user, isAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [chats, setChatsList] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [loadingChats, setLoadingChats] = useState(true);
  const [chatsError, setChatsError] = useState('');
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef(null);

  // Student directory modal ("New Direct Message")
  const [showDirectoryModal, setShowDirectoryModal] = useState(false);
  const [directorySearch, setDirectorySearch] = useState('');
  const [directoryUsers, setDirectoryUsers] = useState([]);
  const [loadingDirectory, setLoadingDirectory] = useState(false);
  const [startingChatRoll, setStartingChatRoll] = useState('');

  const loadChats = useCallback(async () => {
    setChatsError('');
    try {
      const res = await chatsApi.list();
      const allChats = res.chats || [];
      setChatsList(allChats);

      const chatIdParam = searchParams.get('chatId');
      if (chatIdParam && allChats.some((c) => c.id === chatIdParam)) {
        setActiveChatId(chatIdParam);
      } else if (allChats.length > 0) {
        setActiveChatId((prev) => (prev && allChats.some((c) => c.id === prev) ? prev : allChats[0].id));
      } else {
        setActiveChatId(null);
      }
    } catch (err) {
      setChatsList([]);
      setChatsError(err.message || 'Failed to load conversations.');
    } finally {
      setLoadingChats(false);
    }
  }, [searchParams]);

  useEffect(() => {
    loadChats();
  }, [loadChats]);

  const loadMessages = useCallback(
    async (chatId) => {
      if (!chatId) {
        setMessages([]);
        return;
      }
      try {
        const res = await chatsApi.getMessages(chatId);
        setMessages(res.messages || []);
        setChatsList((prev) =>
          prev.map((c) => (c.id === chatId ? { ...c, unread: false } : c))
        );
        window.dispatchEvent(new Event('campustrace:chats-updated'));
      } catch (err) {
        setMessages([]);
        toast.error(err.message || 'Failed to load messages.');
      }
    },
    []
  );

  useEffect(() => {
    loadMessages(activeChatId);
  }, [activeChatId, loadMessages]);

  useRealtimeEvents({
    'chat:message': (payload) => {
      if (!payload?.chatId || !payload?.message) return;
      if (payload.chatId === activeChatId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === payload.message.id)) return prev;
          return [...prev, payload.message];
        });
        if (payload.message.senderId !== user?.rollNumber) {
          chatsApi.getMessages(activeChatId).catch(() => {});
        }
      }
      setChatsList((prev) => {
        const exists = prev.some((c) => c.id === payload.chatId);
        if (!exists) {
          loadChats();
          return prev;
        }
        return prev
          .map((c) =>
            c.id === payload.chatId
              ? {
                  ...c,
                  lastMessage: payload.message.text,
                  lastMessageAt: payload.message.timestamp,
                  status: payload.resolved ? 'resolved' : c.status,
                  unread:
                    payload.chatId !== activeChatId &&
                    payload.message.senderId !== user?.rollNumber
                      ? true
                      : c.unread,
                }
              : c
          )
          .sort((a, b) => new Date(b.lastMessageAt) - new Date(a.lastMessageAt));
      });
    },
    'chat:updated': () => {
      loadChats();
    },
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const fetchDirectory = useCallback(async (q = '') => {
    setLoadingDirectory(true);
    try {
      const res = await chatsApi.directory(q);
      setDirectoryUsers(res.users || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load student directory.');
      setDirectoryUsers([]);
    } finally {
      setLoadingDirectory(false);
    }
  }, []);

  useEffect(() => {
    if (!showDirectoryModal) return;
    const timer = setTimeout(() => {
      fetchDirectory(directorySearch);
    }, 200);
    return () => clearTimeout(timer);
  }, [showDirectoryModal, directorySearch, fetchDirectory]);

  const handleStartDirectChat = async (recipientRollNumber) => {
    setStartingChatRoll(recipientRollNumber);
    try {
      const res = await chatsApi.startDirect(recipientRollNumber);
      const chat = res.chat;
      setShowDirectoryModal(false);
      setDirectorySearch('');
      setChatsList((prev) => {
        if (prev.some((c) => c.id === chat.id)) return prev;
        return [chat, ...prev];
      });
      setActiveChatId(chat.id);
      setSearchParams({ chatId: chat.id });
    } catch (err) {
      toast.error(err.message || 'Could not start conversation.');
    } finally {
      setStartingChatRoll('');
    }
  };

  const activeChat = chats.find((c) => c.id === activeChatId);
  const getOtherDisplay = (chat) => {
    if (!chat) return { id: null, name: '' };
    if (isAdmin) {
      return { id: chat.reporterId, name: chat.reporterName || chat.reporterId };
    }
    const isReporter = chat.reporterId === user?.rollNumber;
    return isReporter
      ? { id: chat.claimerId, name: chat.claimerName || chat.claimerId }
      : { id: chat.reporterId, name: chat.reporterName || chat.reporterId };
  };

  const otherPerson = getOtherDisplay(activeChat);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() || !activeChatId || sending) return;

    setSending(true);
    try {
      const res = await chatsApi.sendMessage(activeChatId, newMessage.trim());
      setMessages((prev) => {
        if (prev.some((m) => m.id === res.message.id)) return prev;
        return [...prev, res.message];
      });
      setNewMessage('');
      setChatsList((prev) =>
        prev.map((c) =>
          c.id === activeChatId
            ? { ...c, lastMessage: res.message.text, lastMessageAt: res.message.timestamp }
            : c
        )
      );
    } catch (err) {
      toast.error(err.message || 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const handleMarkReturned = async () => {
    if (!activeChat) return;
    try {
      const res = await chatsApi.resolve(activeChat.id);
      setChatsList((prev) =>
        prev.map((c) => (c.id === activeChat.id ? { ...c, status: 'resolved' } : c))
      );
      if (res.systemMessage) {
        setMessages((prev) => [...prev, res.systemMessage]);
      }
      toast.success('Item marked as returned!');
    } catch (err) {
      toast.error(err.message || 'Failed to mark item as returned.');
    }
  };

  const getChatSubjectBadge = (chat) => {
    if (chat.chatType === 'direct') {
      return '💬 Direct Message';
    }
    return `${chat.itemType === 'found' ? '🟢' : '🔴'} ${chat.itemTitle}`;
  };

  return (
    <div className="chat-page">
      <div className="page-header animate-fade-in">
        <div>
          <h1 className="page-title">💬 Messages</h1>
          <p className="page-subtitle">
            {isAdmin
              ? 'Monitor item handover conversations (private student DMs remain confidential)'
              : 'Message fellow students directly or coordinate lost & found handovers'}
          </p>
        </div>
        {!isAdmin && (
          <button
            type="button"
            className="btn-primary"
            onClick={() => setShowDirectoryModal(true)}
          >
            <span>+ New Message</span>
          </button>
        )}
      </div>

      {chatsError && (
        <div className="feed-error-banner glass-card">
          <span>⚠️ {chatsError}</span>
          <button type="button" className="btn-secondary" onClick={loadChats}>Retry</button>
        </div>
      )}

      <div className="chat-container glass-card animate-fade-in" style={{ animationDelay: '0.1s' }}>
        {/* Chat List */}
        <div className={`chat-list ${activeChatId ? 'hide-mobile' : ''}`}>
          <div className="chat-list-header">
            <h3>Conversations</h3>
            <span className="chat-count">{chats.length}</span>
          </div>
          {loadingChats ? (
            <div className="empty-state" style={{ padding: '2rem 1rem' }}>
              <p className="empty-state-text" style={{ fontSize: '0.82rem' }}>Loading conversations...</p>
            </div>
          ) : chats.length === 0 ? (
            <div className="empty-state" style={{ padding: '2rem 1rem' }}>
              <p className="empty-state-text" style={{ fontSize: '0.82rem' }}>
                {isAdmin
                  ? 'No active item handover conversations.'
                  : 'No conversations yet. Click "+ New Message" to find and message a student!'}
              </p>
            </div>
          ) : (
            <div className="chat-items">
              {chats.map((chat) => {
                const other = getOtherDisplay(chat);
                return (
                  <div
                    key={chat.id}
                    className={`chat-item ${activeChatId === chat.id ? 'active' : ''} ${chat.unread ? 'unread' : ''}`}
                    onClick={() => {
                      setActiveChatId(chat.id);
                      setSearchParams({ chatId: chat.id });
                    }}
                  >
                    <div className="chat-item-avatar">
                      {other.name ? other.name.charAt(0).toUpperCase() : '?'}
                    </div>
                    <div className="chat-item-info">
                      <div className="chat-item-top">
                        <span className="chat-item-name">
                          {other.name}
                          {other.id && other.name !== other.id ? ` (${other.id})` : ''}
                        </span>
                        <span className="chat-item-time">{formatDate(chat.lastMessageAt)}</span>
                      </div>
                      <span className="chat-item-subject">{getChatSubjectBadge(chat)}</span>
                      <span className="chat-item-preview">{chat.lastMessage || 'No messages yet'}</span>
                    </div>
                    {chat.unread && <div className="unread-dot" title="Unread messages" />}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Chat Window */}
        <div className={`chat-window ${!activeChatId ? 'hide-mobile' : ''}`}>
          {activeChat ? (
            <>
              <div className="chat-window-header">
                <button className="back-to-list" onClick={() => setActiveChatId(null)}>←</button>
                <div className="chat-window-avatar">
                  {otherPerson.name ? otherPerson.name.charAt(0).toUpperCase() : '?'}
                </div>
                <div className="chat-window-info">
                  <span className="chat-window-name">
                    {otherPerson.name}
                    {otherPerson.id && otherPerson.name !== otherPerson.id ? ` (${otherPerson.id})` : ''}
                  </span>
                  <span className="chat-window-item">{getChatSubjectBadge(activeChat)}</span>
                </div>
                {activeChat.chatType !== 'direct' && activeChat.status !== 'resolved' && !isAdmin && (
                  <button className="btn-success mark-returned-btn" onClick={handleMarkReturned}>
                    <span>✅ Mark Returned</span>
                  </button>
                )}
              </div>

              <div className="chat-messages">
                {messages.length === 0 ? (
                  <div className="no-chat-selected" style={{ padding: '2rem' }}>
                    <p>No messages yet. Say hello below!</p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isSystem = msg.senderId === 'system';
                    let bubbleClass = '';
                    let senderLabel = '';

                    if (isSystem) {
                      bubbleClass = 'system';
                    } else if (isAdmin) {
                      const isReporter = msg.senderId === activeChat.reporterId;
                      const isClaimer = msg.senderId === activeChat.claimerId;

                      if (isReporter) {
                        bubbleClass = 'reporter received';
                        const role = activeChat.itemType === 'found' ? 'Finder' : 'Reporter';
                        senderLabel = `${role}: ${activeChat.reporterName || activeChat.reporterId} (${activeChat.reporterId})`;
                      } else if (isClaimer) {
                        bubbleClass = 'claimer sent';
                        const role = activeChat.itemType === 'found' ? 'Claimer' : 'Finder';
                        senderLabel = `${role}: ${activeChat.claimerName || activeChat.claimerId} (${activeChat.claimerId})`;
                      } else {
                        bubbleClass = 'received';
                        senderLabel = msg.senderName || msg.senderId;
                      }
                    } else {
                      const isMine = msg.senderId === user?.rollNumber;
                      bubbleClass = isMine ? 'sent' : 'received';
                      senderLabel = isMine ? 'You' : (msg.senderName || otherPerson.name || msg.senderId);
                    }

                    return (
                      <div key={msg.id} className={`chat-bubble ${bubbleClass}`}>
                        {senderLabel && <span className="bubble-sender-label">{senderLabel}</span>}
                        <div className="bubble-content">
                          <p>{msg.text}</p>
                          <span className="bubble-time">{formatTime(msg.timestamp)}</span>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {activeChat.status !== 'resolved' && !isAdmin && (
                <form className="chat-input-area" onSubmit={handleSend}>
                  <input
                    type="text"
                    className="input-field chat-input"
                    placeholder="Type a message..."
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    autoFocus
                  />
                  <button type="submit" className="btn-primary send-btn" disabled={!newMessage.trim() || sending}>
                    <span>➤</span>
                  </button>
                </form>
              )}
            </>
          ) : (
            <div className="no-chat-selected">
              <div className="no-chat-icon">💬</div>
              <h3>Select a conversation</h3>
              <p>Choose a chat from the list or start a new student message</p>
            </div>
          )}
        </div>
      </div>

      {showDirectoryModal && createPortal(
        <div className="admin-modal-overlay" onClick={() => setShowDirectoryModal(false)}>
          <div className="admin-form-modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h3>💬 Find Authorized Student</h3>
              <button type="button" className="modal-close-btn" onClick={() => setShowDirectoryModal(false)}>
                ✕
              </button>
            </div>

            <div className="form-group" style={{ marginBottom: '0.85rem' }}>
              <input
                type="text"
                className="input-field"
                placeholder="Search by name, roll number, department, or hostel..."
                value={directorySearch}
                onChange={(e) => setDirectorySearch(e.target.value)}
                autoFocus
              />
            </div>

            <div style={{ maxHeight: '340px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              {loadingDirectory ? (
                <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1rem' }}>
                  Searching authorized students...
                </p>
              ) : directoryUsers.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1rem' }}>
                  No matching authorized users found.
                </p>
              ) : (
                directoryUsers.map((person) => (
                  <div
                    key={person.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.7rem 0.9rem',
                      borderRadius: '10px',
                      border: '1px solid var(--border-secondary)',
                      background: 'var(--bg-tertiary)',
                    }}
                  >
                    <div>
                      <strong style={{ display: 'block', color: 'var(--text-primary)' }}>
                        {person.name} <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>({person.rollNumber})</span>
                      </strong>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        {person.department || 'Campus'}
                        {person.year ? ` · ${person.year}` : ''}
                        {person.hostel ? ` · ${person.hostel}` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
                      disabled={startingChatRoll === person.rollNumber}
                      onClick={() => handleStartDirectChat(person.rollNumber)}
                    >
                      <span>{startingChatRoll === person.rollNumber ? 'Opening...' : 'Message'}</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default ChatPage;
